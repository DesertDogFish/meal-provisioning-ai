// k4757: сервис назначения потока (O.5) - решение по данным БД и настройкам, без LLM.
//
// Спавн-решение отдельно от исполнения: chooseForStage возвращает assigned|idle и одной
// транзакцией пишет событие, карточку и агента. Кто поднимает сабагента - хост (App L.4),
// не этот модуль. Свободные слоты считаются по моделям (имена агентов - метки, k3670).
import { nextAgentName } from '../agent-lifecycle.mjs';
import { cardClosedAt, closedColumnIds, isClosedCard } from '../card-closure.mjs';
import { openMeasurementForAssignment } from './measurement-lifecycle.mjs';
import { hasPrevOverride } from './manual-override.mjs';
import { readEstimate } from '../estimate.mjs';
import { presetNameFor } from '../flow-engine/flow-defaults.mjs';
import { attributionContext, effectiveSettings } from '../experiments/effective-settings.mjs';
import { AGENT_LIVE_TTL_MIN, freshLiveAgents, roleOfAgentName } from './agent-live.mjs';
import {
  availabilityForModel, cooldownDetail, recordProviderFailure, recordProviderSuccess,
} from '../process/model-availability.mjs';

/** Причины простоя спавна: enum O.5 (порядок - порядок проверок алгоритма). */
export const SPAWN_IDLE_REASONS = Object.freeze([
  'stop', 'not_found', 'wrong_column', 'suspended', 'blocked', 'done', 'failed',
  'prev_wait', 'review_wip', 'error_budget', 'no_slots', 'empty_queue',
]);

/** Роли, для которых решается этап: кодер, ревьюер, тестировщик. */
export const SPAWN_ROLES = Object.freeze(['coder', 'reviewer', 'tester']);

/** События, из которых считается бюджет ошибок (O.5 шаг 8). */
// k5939: guard_hit (диагностика guard_check) не провал карточки/агента — бюджет только по реальным красным.
export const ERROR_BUDGET_RED_KINDS = Object.freeze(['ci_red', 'integrate_refusal', 'agent_fail']);

/** Колонки, допустимые для роли: кодер стартует из todo и дорабатывает в in_progress. */
const ALLOWED_COLUMNS = Object.freeze({
  coder: Object.freeze(['todo', 'in_progress']),
  reviewer: Object.freeze(['review']),
  tester: Object.freeze(['testing']),
});

/** Боковые статусы карточки, при которых спавн ждёт (O.5 шаг 5). */
const WAITING_STATUSES = Object.freeze(['suspended', 'blocked', 'done', 'failed']);

/** Префикс имени агента по роли: он же основа base_name. */
const ROLE_PREFIX = Object.freeze({ coder: 'coder', reviewer: 'review', tester: 'test' });

const toDate = (now) => (now instanceof Date ? now : new Date(now));
const iso = (now) => toDate(now).toISOString();

/** Настройки: репозиторий (all) или готовый объект key -> value. */
function settingsOf(settings) {
  if (!settings) return {};
  return typeof settings.all === 'function' ? settings.all() : settings;
}

/** Значение настройки: null/undefined - дефолт (в реестре null значит «не задано»). */
function value(settings, key, fallback) {
  const found = settings?.[key];
  return found === undefined || found === null ? fallback : found;
}

/**
 * Эффективные настройки карточки (§15.5) и атрибуция A/B для её событий: эксперименты
 * берутся из store, если он их отдаёт. У события без карточки руки нет - только rulesVersion.
 */
function effectiveFor(card, { settings, store }) {
  const base = settingsOf(settings ?? store?.settings);
  const experiments = store?.settings?.experiments?.list?.() ?? [];
  const effective = card?.id
    ? effectiveSettings({ settings: base, experiments, cardId: card.id, cardType: card.type ?? null })
    : base;
  return { effective, attribution: attributionContext(base, { experiments, cardId: card?.id ?? null }) };
}

/** Роль агента по base_name: префикс имени - единственная метка роли (coder-/review-/test-). */
export function roleOfBaseName(baseName) {
  const prefix = String(baseName ?? '').split('-')[0];
  return Object.entries(ROLE_PREFIX).find(([, p]) => p === prefix)?.[0] ?? null;
}

/** Модель без провайдера: короткая метка слота и имени агента. */
export function modelShort(model) {
  return String(model).split('/').pop() || String(model);
}

/** Проверенный пул моделей: count - потолок потоков модели, maxWorkers - потолок кодеров. */
export function normalizePool(pool) {
  const models = Array.isArray(pool) ? pool : (Array.isArray(pool?.models) ? pool.models : []);
  return models.map((entry, index) => {
    if (!entry || typeof entry.model !== 'string' || !entry.model.trim()) {
      throw new TypeError('pool.models[' + index + '].model: непустая строка обязательна');
    }
    if (!Number.isInteger(entry.count) || entry.count < 0) {
      throw new TypeError('pool.models[' + index + '].count: целое число >= 0 обязательно');
    }
    const maxWorkers = entry.maxWorkers === undefined || entry.maxWorkers === null ? entry.count : entry.maxWorkers;
    if (!Number.isInteger(maxWorkers) || maxWorkers < 0) {
      throw new TypeError('pool.models[' + index + '].maxWorkers: целое число >= 0');
    }
    // k5947: count 0 - модель выключена: слотов не даёт, поэтому и заявленный
    // maxWorkers не действует (при включении обратно сохранённое значение вернётся).
    return {
      model: entry.model,
      count: entry.count,
      maxWorkers: entry.count === 0 ? 0 : maxWorkers,
      supportsImages: Boolean(entry.supportsImages),
      index,
    };
  });
}

/**
 * Занятые агенты по данным БД: карточка со status running на агенте или открытый замер.
 * agents.status в слое хранилища ещё не пишется (agents.recordLive - контракт §7.2),
 * поэтому «занят» выводится из карточки и замера, а не из кэша статуса.
 */
export function busyAgents(store, { now = new Date(), ttlMin = AGENT_LIVE_TTL_MIN } = {}) {
  const active = store.agents.listActive();
  const byName = new Map(active.map((agent) => [agent.name, agent]));
  const closedIds = closedColumnIds(store);
  const busy = new Map();
  for (const card of store.cards.list()) {
    if (isClosedCard(card, closedIds)) continue;
    if (card.currentAgent && card.status === 'running' && byName.has(card.currentAgent)) {
      busy.set(card.currentAgent, byName.get(card.currentAgent));
    }
  }
  if (store.measurements) {
    for (const agent of active) {
      const measurement = store.measurements.activeFor(agent.name);
      if (!measurement) continue;
      // k5891: открытый замер карточки в Done/Archive не держит слот (Done сбрасывает агента).
      const measuredCard = measurement.cardId ? store.cards.get(measurement.cardId) : null;
      if (measuredCard && isClosedCard(measuredCard, closedIds)) continue;
      busy.set(agent.name, agent);
    }
  }
  // k5932: живой heartbeat другой сессии того же проекта тоже занимает слот - busy
  // считается по тому же источнику liveness, что и экран «Агенты».
  for (const row of freshLiveAgents({ store, now, ttlMin })) {
    if (row.status !== 'running' || busy.has(row.name)) continue;
    if (store.agents.get(row.name)?.retiredAt) continue;
    const registered = byName.get(row.name);
    busy.set(row.name, registered
      ? { ...registered, liveRole: row.role ?? null }
      : { name: row.name, model: row.model ?? null, baseName: null, liveRole: row.role ?? null });
  }
  return [...busy.values()].map((agent) => ({
    name: agent.name,
    model: agent.model ?? null,
    role: roleOfBaseName(agent.baseName) ?? agent.liveRole ?? roleOfAgentName(agent.name) ?? 'coder',
  }));
}

/**
 * Свободные слоты по моделям (O.5 шаг 9).
 * exclusive [Q1]: count - потолок потоков модели любого типа, поэтому кодер ограничен
 * и maxWorkers, и общим свободным числом; pair: count - число пар, кодер только maxWorkers.
 * Особый случай §13.1: сумма maxWorkers = 0 при непустом пуле даёт потолок кодеров 1.
 */
export function poolSlots({ pool, busy = [], semantics = 'exclusive' } = {}) {
  const models = normalizePool(pool);
  const totalMax = models.reduce((sum, model) => sum + model.maxWorkers, 0);
  const coderCap = models.length > 0 && totalMax === 0 ? 1 : Infinity;
  const busyCodersTotal = busy.filter((agent) => agent.role === 'coder').length;
  return models.map((model) => {
    const onModel = busy.filter((agent) => agent.model === model.model);
    const busyCoders = onModel.filter((agent) => agent.role === 'coder').length;
    const busyReviewers = onModel.filter((agent) => agent.role === 'reviewer').length;
    const busyTesters = onModel.filter((agent) => agent.role === 'tester').length;
    const freeAll = semantics === 'exclusive'
      ? model.count - (busyCoders + busyReviewers + busyTesters)
      : model.count - busyReviewers - busyTesters;
    let freeCoders = model.maxWorkers - busyCoders;
    if (semantics === 'exclusive') freeCoders = Math.min(freeCoders, freeAll);
    // Особый случай §13.1: при сумме maxWorkers=0 потолок кодеров - один на весь пул.
    if (coderCap !== Infinity) freeCoders = Math.min(coderCap - busyCodersTotal, freeAll);
    return {
      model: model.model,
      images: model.supportsImages,
      index: model.index,
      count: model.count,
      maxWorkers: model.maxWorkers,
      freeCoders: Math.max(0, freeCoders),
      freeAll: Math.max(0, freeAll),
    };
  });
}

/** Категория карточки для бюджета ошибок (O.5): явный тег, тип, иначе продукт. */
export function spawnCategory(card) {
  if (Array.isArray(card?.tags) && card.tags.includes('ci-red')) return 'ci-red';
  if (['process', 'ci', 'docs'].includes(card?.type)) return 'process';
  return 'product';
}

/**
 * Бюджет ошибок за окно последних N карточек: красные события / карточек окна.
 * Знаменатель - карточки окна (одна карточка считается один раз), не число событий.
 */
export function errorBudget(store, { windowCards = 20 } = {}) {
  const all = store.cards.list();
  const size = Math.max(1, windowCards);
  const window = all.slice(-size);
  const closedIds = closedColumnIds(store);
  // Одна карточка считается один раз, сколько бы red-событий (guard_hit и др.) у неё ни было.
  let redEvents = 0;
  for (const card of window) {
    const events = store.events.list({ cardId: card.id, limit: 1000 });
    const red = events.some((event) => {
      if (!ERROR_BUDGET_RED_KINDS.includes(event.kind)) return false;
      if (!isClosedCard(card, closedIds)) return true;
      // k5946: после закрытия карточки её red-события - история (агент упал уже после
      // сдачи). Момент закрытия неизвестен (легаси) - событие не доказуемо до закрытия,
      // поэтому бюджет его не считает: бюджет гейтит новую работу, а не аудит прошлого.
      const closedAt = cardClosedAt(card, events, closedIds);
      return closedAt !== null && Date.parse(String(event.ts)) <= closedAt;
    });
    if (red) redEvents += 1;
  }
  const redPct = window.length ? (redEvents / window.length) * 100 : 0;
  return { redPct, redEvents, cards: window.length, windowCards: size };
}

/** Возраст агента в минутах от первого start-замера; нет замеров - от создания (§13.2). */
function agentAgeMinutes(store, agent, now) {
  const starts = store.measurements
    .list({ agent: agent.name, limit: 1000 })
    .map((measurement) => Date.parse(measurement.startTs))
    .filter(Number.isFinite);
  const since = starts.length ? Math.min(...starts) : Date.parse(agent.createdAt);
  return Number.isFinite(since) ? Math.max(0, Math.floor((now.getTime() - since) / 60000)) : 0;
}

/** Агент на той же карточке и роли в пределах TTL/контекста - переиспользуем его (O.5 шаг 11). */
function reusableAgent({ store, card, role, model, maxSessionMinutes, maxContextTokens, contextTokens, now }) {
  if (!card.currentAgent) return null;
  const agent = store.agents.get(card.currentAgent);
  if (!agent || agent.retiredAt) return null;
  if (agent.model !== model || roleOfBaseName(agent.baseName) !== role) return null;
  if (agentAgeMinutes(store, agent, now) > maxSessionMinutes) return null;
  if (maxContextTokens > 0) {
    const tokens = typeof contextTokens === 'function' ? contextTokens(agent.name) : contextTokens?.[agent.name];
    if (!(Number.isFinite(tokens) && tokens <= maxContextTokens)) return null;
  }
  return agent;
}

/** Имя нового агента: <роль-префикс>-<номер слота><инициал модели>, жизнь - суффиксом. */
export function agentBaseName(role, model, slotNumber) {
  const prefix = ROLE_PREFIX[role];
  const initial = /[a-z0-9]/i.exec(modelShort(model))?.[0]?.toLowerCase() ?? 'x';
  return prefix + '-' + slotNumber + initial;
}

/** Запись решения «простой»: каждая idle-ветка пишет spawn_idle с причиной (O.5). */
function spawnIdle(store, card, reason, detail, at, attribution) {
  if (!SPAWN_IDLE_REASONS.includes(reason)) throw new TypeError('spawn_idle.reason: неизвестная причина «' + reason + '»');
  store.events.append({
    kind: 'spawn_idle',
    ts: iso(at),
    cardId: card?.id ?? null,
    ...attribution,
    payload: detail ? { reason, detail } : { reason },
  });
  return { idle: detail ? { reason, detail } : { reason } };
}

/** Непрочитанные requires_ack для брифа нового или переиспользуемого агента (§10.5). */
export function pendingAckFor({ store, cardId, agent }) {
  return store.cards.listUnacked(agent, cardId).map((comment) => comment.id);
}

/** Шаги 4-6 O.5: колонка роли, боковой статус, prev в Pre-release или manual_override. */
function cardGate({ store, card, role, at, attribution }) {
  const allowed = ALLOWED_COLUMNS[role];
  if (!allowed.includes(card.columnId)) {
    return spawnIdle(store, card, 'wrong_column', 'колонка ' + card.columnId + ', ждём ' + allowed.join('|'), at, attribution);
  }
  if (WAITING_STATUSES.includes(card.status)) return spawnIdle(store, card, card.status, null, at, attribution);
  if (!card.prevId) return null;
  const prev = store.cards.get(card.prevId);
  const lastEnter = store.events.list({ cardId: card.id, kind: 'column_enter', limit: 1 })[0] ?? null;
  // k6004: override действует только после последнего входа в колонку и только от user/lead.
  const overridden = hasPrevOverride(store, card.id, { afterEventId: lastEnter?.id ?? 0 });
  if (prev?.columnId === 'pre_release' || overridden) return null;
  const detail = prev ? 'prev ' + prev.id + ' в ' + prev.columnId : 'prev ' + card.prevId + ' не найден';
  return spawnIdle(store, card, 'prev_wait', detail, at, attribution);
}

/** Шаг 8 O.5: WIP ревью и бюджет ошибок (бюджет - для всех ролей). */
function limitsGate({ store, card, role, settings, at, attribution }) {
  if (role === 'reviewer') {
    const inReview = store.cards.listByColumn('review').filter((item) => item.status !== 'done').length;
    const wipLimit = value(settings, 'review.wipLimit', value(settings, 'pool.reviewWipLimit', 3));
    if (inReview >= wipLimit) return spawnIdle(store, card, 'review_wip', inReview + ' >= ' + wipLimit, at, attribution);
  }
  const budget = errorBudget(store, { windowCards: value(settings, 'automation.errorBudgetWindowCards', 20) });
  const maxRedPct = value(settings, 'automation.errorBudgetMaxRedPct', 30);
  if (budget.redPct >= maxRedPct && !['ci-red', 'process'].includes(spawnCategory(card))) {
    return spawnIdle(store, card, 'error_budget', budget.redEvents + '/' + budget.cards + ' = ' + budget.redPct.toFixed(1) + '%', at, attribution);
  }
  return null;
}

/**
 * Шаги 9-10 O.5: свободные слоты и модель (картинки - приоритет, не требование).
 * k5935: модель в активном cooldown (лимит провайдера) слот не получает - выбирается
 * другая доступная; если свободные слоты есть, но все модели в cooldown, причина простоя
 * содержит до какого времени/окно/причину.
 */
function pickSlot({ store, card, role, settings, pool, now = new Date(), resumeAgent = null }) {
  const models = normalizePool(pool ?? value(settings, 'pool.models', []));
  if (!models.length) return { idle: true, detail: 'пул моделей пуст' };
  // k5947: записи с count 0 остаются в пуле как выключенные - причина простоя честная.
  if (models.every((model) => model.count === 0)) return { idle: true, detail: 'все модели пула выключены (count 0)' };
  const busyAll = busyAgents(store, { now });
  // k5958: агент этой же карточки с открытым замером уже занимает слот (handover его
  // продолжил), но сессия могла быть потеряна. Его собственный слот не считаем чужим.
  const resumeSlot = resumeAgent ? models.some((model) => model.model === resumeAgent.model) : false;
  const busy = resumeSlot ? busyAll.filter((agent) => agent.name !== resumeAgent.name) : busyAll;
  const slots = poolSlots({ pool: models, busy, semantics: value(settings, 'pool.slotSemantics', 'exclusive') });
  let freeSlots = slots.filter((slot) => (role === 'coder' ? slot.freeCoders > 0 : slot.freeAll > 0));
  if (resumeSlot) freeSlots = freeSlots.filter((slot) => slot.model === resumeAgent.model);
  if (!freeSlots.length) return { idle: true, detail: null };
  const availability = new Map(slots.map((slot) => [slot.model, availabilityForModel({ store, model: slot.model, now })]));
  const candidates = freeSlots.filter((slot) => availability.get(slot.model)?.available !== false);
  if (!candidates.length) {
    const blocked = freeSlots.map((slot) => {
      const info = availability.get(slot.model);
      const why = cooldownDetail(info, now) ?? 'cooldown';
      return slot.model + ' (' + why + ')';
    });
    return { idle: true, detail: 'все подходящие модели в cooldown: ' + blocked.join('; ') };
  }
  const slot = candidates.find((candidate) => !card.needsImages || candidate.images) ?? candidates[0];
  const slotNumber = busy.filter((agent) => agent.model === slot.model).length + 1;
  return { slot, slotNumber, slotLabel: modelShort(slot.model) + '#' + slotNumber };
}

/**
 * k5958: агент этой карточки, которого можно возобновить, а не назначать заново.
 * Открытый замер на карточке уже держит слот; после handover/рестарта сессии нет,
 * поэтому spawn_request должен поднять её тем же агентом в том же worktree.
 */
function resumableCardAgent({ store, card, role, settings, now }) {
  if (value(settings, 'agent.reuse', true) === false) return null;
  if (!card?.currentAgent) return null;
  const agent = store.agents?.get?.(card.currentAgent);
  if (!agent || agent.retiredAt) return null;
  if (roleOfBaseName(agent.baseName) !== role) return null;
  // reuse с контекстным лимитом сервис не умеет (нужен contextTokens) - не рискуем.
  if (value(settings, 'agents.maxContextTokens', 0) > 0) return null;
  const ageMin = agentAgeMinutes(store, agent, now);
  if (ageMin > value(settings, 'agents.maxSessionMinutes', 60)) return null;
  const active = store.measurements?.activeFor?.(agent.name) ?? null;
  if (!active || active.cardId !== card.id) return null;
  return agent;
}

/** Шаг 11 O.5: тот же агент на карточке+роли или новое имя в том же worktree. */
function resolveAgent({ store, card, role, slot, slotNumber, settings, contextTokens, now }) {
  // k5954: agent.reuse=false - всегда новый агент; по умолчанию живой агент переиспользуется.
  const reuse = value(settings, 'agent.reuse', true) === false ? null : reusableAgent({
    store, card, role, model: slot.model,
    maxSessionMinutes: value(settings, 'agents.maxSessionMinutes', 60),
    maxContextTokens: value(settings, 'agents.maxContextTokens', 0),
    contextTokens, now,
  });
  if (reuse) return { name: reuse.name, baseName: reuse.baseName, reused: true };
  const baseName = agentBaseName(role, slot.model, slotNumber);
  const existing = store.agents.list().map((agent) => agent.name);
  return { name: existing.includes(baseName) ? nextAgentName(baseName, existing) : baseName, baseName, reused: false };
}

/** Шаг 11 O.5 applyAssignment: карточка, агент и spawn_assigned одной транзакцией. */
function applyAssignment({ store, card, role, slot, slotLabel, choice, worktree, at, attribution }) {
  store.transaction(() => {
    if (card.columnId === 'todo' && role === 'coder') {
      // Пара колонок пишется здесь, а не events.columnMove: он открывает свою транзакцию,
      // а withTransaction не поддерживает вложенность (тот же приём - flow-runner.mjs).
      store.cards.move(card.id, 'in_progress');
      const ts = iso(at);
      const payload = { from: 'todo', to: 'in_progress', reason: 'spawn' };
      store.events.append({ kind: 'column_leave', ts, cardId: card.id, agent: choice.name, ...attribution, payload });
      store.events.append({ kind: 'column_enter', ts, cardId: card.id, agent: choice.name, ...attribution, payload });
      // k5907: перенос сервисом тоже фиксируется во флоу-журнале (manual_move), иначе реплей
      // этапа расходится с фактической колонкой карточки.
      store.events.append({
        kind: 'flow_transition',
        ts,
        cardId: card.id,
        agent: choice.name,
        actor: 'system',
        ...attribution,
        payload: {
          from: 'todo', to: 'in_progress', event: 'manual_move', decision: null, reason: 'spawn', actor: 'system',
          preset: presetNameFor(card, store.settings.all()),
        },
      });
    }
    store.cards.update(card.id, { currentAgent: choice.name, currentModel: slot.model, status: 'running' });
    if (!choice.reused) store.agents.register({ name: choice.name, baseName: choice.baseName, model: slot.model, createdAt: iso(at) });
    store.events.append({
      kind: 'spawn_assigned',
      ts: iso(at),
      cardId: card.id,
      agent: choice.name,
      ...attribution,
      payload: { agent: choice.name, model: slot.model, role, worktree, slot: slotLabel },
    });
    // k5891/k5930: замер открывается сервисом при назначении (spawn_assigned), а не
    // ручным agent-timer start; завершение субагента - пауза, закрытие - по Done карточки.
    // Оценка и сложность - из карточки (поля, затем note-конвенция): авто-замер не пустой.
    if (store.measurements?.add) {
      const estimate = readEstimate(card);
      openMeasurementForAssignment({
        store, cardId: card.id, agent: choice.name, model: slot.model,
        startTs: iso(at), estimateMin: estimate?.minutes ?? null, complexity: estimate?.complexity ?? null,
      });
    }
  });
  return {
    assigned: {
      cardId: card.id,
      agent: choice.name,
      model: slot.model,
      role,
      worktree,
      slot: slotLabel,
      pendingAck: pendingAckFor({ store, cardId: card.id, agent: choice.name }),
      reused: choice.reused,
    },
  };
}

/**
 * Канонический контракт спавна (O.5): назначить этап или сказать причину простоя.
 *
 * @param {object|null} card карточка из store.cards (null - not_found)
 * @param {'coder'|'reviewer'|'tester'} role роль этапа
 * @param {{store: object, pool?: object|Array, settings?: object, now?: Date|string,
 *   worktree?: string|null, contextTokens?: object|Function,
 *   allocateWorktree?: (info: {card: object, role: string, model: string, slot: object,
 *     slotLabel: string, choice: {name: string, baseName: string, reused: boolean}}
 *   ) => string|null}} options
 *   allocateWorktree (k5904) - синхронное выделение worktree+lease под выбранного агента
 *   ДО транзакции назначения: путь попадает в spawn_assigned; отказ не оставляет
 *   полуназначенную карточку.
 * @returns {{assigned: {cardId: string, agent: string, model: string, role: string,
 *   worktree: string|null, slot: string, pendingAck: string[], reused: boolean}}
 *   | {idle: {reason: string, detail?: string}}}
 */
export function chooseForStage(card, role, options = {}) {
  const {
    store, pool, settings, now = new Date(), worktree = null, contextTokens = null,
    allocateWorktree = null,
  } = options;
  if (!SPAWN_ROLES.includes(role)) {
    throw new TypeError('chooseForStage.role: одно из ' + SPAWN_ROLES.join('|') + ', получено «' + role + '»');
  }
  if (!store) throw new TypeError('chooseForStage.store: хранилище обязательно');
  const at = toDate(now);
  const { effective, attribution } = effectiveFor(card, { settings, store });

  if (value(effective, 'board.stop', false)) return spawnIdle(store, card, 'stop', null, at, attribution);
  if (!card) return spawnIdle(store, null, 'not_found', null, at, attribution);
  const cardRefused = cardGate({ store, card, role, at, attribution });
  if (cardRefused) return cardRefused;
  const limitsRefused = limitsGate({ store, card, role, settings: effective, at, attribution });
  if (limitsRefused) return limitsRefused;

  const picked = pickSlot({ store, card, role, settings: effective, pool, now: at, resumeAgent: resumableCardAgent({ store, card, role, settings: effective, now: at }) });
  if (picked.idle) return spawnIdle(store, card, 'no_slots', picked.detail, at, attribution);
  const choice = resolveAgent({ store, card, role, slot: picked.slot, slotNumber: picked.slotNumber, settings: effective, contextTokens, now: at });
  let workspace = worktree;
  if (typeof allocateWorktree === 'function') {
    const allocated = allocateWorktree({
      card, role, model: picked.slot.model, slot: picked.slot,
      slotLabel: picked.slotLabel, choice,
    });
    if (allocated !== undefined && allocated !== null) workspace = allocated;
  }
  return applyAssignment({ store, card, role, slot: picked.slot, slotLabel: picked.slotLabel, choice, worktree: workspace, at, attribution });
}

// --- Сбои провайдера при спавне (§13.4) --------------------------------------
// Провайдер LLM отвечает 429/401/5xx или таймаутом: поток не теряется, попытка
// повторяется с паузой, а замер агента остаётся открытым (его закрывает сдача этапа).
// Смена модели - только решение владельца (automation.failoverModels), иначе карточка
// встаёт с шаблонным сообщением; guard от сбоя провайдера не краснеет.

/** Классы сбоя провайдера LLM: 429 - rate_limit, 401/403 - auth, 5xx/408/timeout - server. */
export const PROVIDER_ERROR_KINDS = Object.freeze(['rate_limit', 'auth', 'server', 'unknown']);

/** Пауза между повторами по умолчанию, сек (§13.4); настройка retry.backoff её переопределяет. */
export const PROVIDER_RETRY_DELAYS = Object.freeze([10, 30, 60]);

const PROVIDER_KIND_TEXT = Object.freeze({
  rate_limit: 'лимит частоты запросов (429)',
  auth: 'отказ доступа (401/403)',
  server: 'сбой или таймаут сервера (5xx/408)',
  unknown: 'неизвестная ошибка провайдера',
});

const PROVIDER_KIND_HINT = Object.freeze({
  rate_limit: 'подождать лимит или уменьшить параллельность пула',
  auth: 'проверить токен и настройки провайдера',
  server: 'проверить состояние провайдера и повторить позже',
  unknown: 'посмотреть ошибку в событии provider_error и лог провайдера',
});

const RATE_LIMIT_SIGNAL = /rate.?limit|too many requests|\b429\b/i;
const AUTH_SIGNAL = /unauthor|forbidden|invalid.?api.?key|authentication|\b401\b|\b403\b/i;
const SERVER_SIGNAL = /timeout|timed out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|socket hang up|network|overload|unavailable|bad gateway|\b(408|500|502|503|504)\b/i;

/** Числовой HTTP-статус из ошибки: поле ответа, код или текст сообщения. */
function providerStatus(error) {
  for (const raw of [error?.statusCode, error?.status, error?.response?.status, error?.code, error?.cause?.statusCode]) {
    const status = Number(raw);
    if (Number.isInteger(status) && status >= 100 && status <= 599) return status;
  }
  const match = /\b([45]\d\d)\b/.exec(String(error?.message ?? ''));
  return match ? Number(match[1]) : null;
}

/** Текст ошибки для классификации: имя, код, сообщение и ответ провайдера. */
function errorSignals(error) {
  return [error?.name, error?.code, error?.message, error?.cause?.message, error?.response?.data?.message]
    .filter((part) => typeof part === 'string')
    .join(' ');
}

/** Retry-After провайдера в секундах: число секунд или HTTP-дата; мусор - null. */
function retryAfterSeconds(error) {
  const raw = error?.retryAfterSec ?? error?.retryAfter
    ?? error?.headers?.['retry-after'] ?? error?.response?.headers?.['retry-after'];
  if (raw === undefined || raw === null || raw === '') return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, Math.ceil(seconds));
  const at = Date.parse(String(raw));
  return Number.isFinite(at) ? Math.max(0, Math.ceil((at - Date.now()) / 1000)) : null;
}

/**
 * Класс сбоя провайдера LLM (§13.4): 429 - rate_limit, 401/403 - auth,
 * 5xx/408/timeout - server, остальное - unknown. retryAfterSec - подсказка
 * провайдера (Retry-After), если он её прислал.
 */
export function classifyProviderError(error) {
  const status = providerStatus(error);
  const signals = errorSignals(error);
  let kind = 'unknown';
  if (status === 429) kind = 'rate_limit';
  else if (status === 401 || status === 403) kind = 'auth';
  else if (status === 408 || (status !== null && status >= 500)) kind = 'server';
  else if (RATE_LIMIT_SIGNAL.test(signals)) kind = 'rate_limit';
  else if (AUTH_SIGNAL.test(signals)) kind = 'auth';
  else if (SERVER_SIGNAL.test(signals)) kind = 'server';
  return { kind, retryAfterSec: retryAfterSeconds(error) };
}

/** Расписание повторов из retry.backoff (§15, рычаг 5): одно место правды - настройка. */
export function providerRetryDelays(settings) {
  const raw = value(settingsOf(settings), 'retry.backoff', PROVIDER_RETRY_DELAYS.join('/'));
  const delays = String(raw).split('/').map((part) => Number(part.trim()));
  if (!delays.length || delays.some((sec) => !Number.isInteger(sec) || sec < 0)) {
    throw new TypeError('retry.backoff: расписание вида 10/30/60, получено «' + raw + '»');
  }
  return delays;
}

/** Следующая модель пула после текущей: одна, без карусели по кругу. */
function nextPoolModel({ pool, settings, model }) {
  const models = normalizePool(pool ?? value(settings, 'pool.models', []))
    .filter((entry) => entry.count > 0)
    .map((entry) => entry.model);
  const index = models.indexOf(model);
  if (index === -1) return models.find((candidate) => candidate !== model) ?? null;
  return models[index + 1] ?? null;
}

/** Модели попытки: текущая, а при automation.failoverModels=true - ещё и следующая из пула. */
function providerModels({ model, pool, settings }) {
  if (!value(settings, 'automation.failoverModels', false)) return [model];
  const next = nextPoolModel({ pool, settings, model });
  return next ? [model, next] : [model];
}

/** Секунды между двумя моментами для durationSec события. */
function elapsedSec(start, end) {
  return Math.max(0, Math.round((toDate(end).getTime() - toDate(start).getTime()) / 1000));
}

/** Событие провайдера в журнал: cls/model/retries - поля контракта O.2. */
function appendProviderEvent(store, kind, { cardId, agent, model, cls, retries, durationSec = null, at }) {
  const payload = { cls, model, retries };
  if (durationSec !== null) payload.durationSec = durationSec;
  store.events.append({ kind, ts: iso(at), cardId, agent, model, payload });
}

/**
 * Шаблонный пинок (§13.4, P16): причина и что делать. Чистая строка без
 * генерации модели - её можно записать в карточку и уведомление даже тогда,
 * когда провайдер недоступен.
 */
export function providerFailureText({ kind, model, retries } = {}) {
  const cls = PROVIDER_ERROR_KINDS.includes(kind) ? kind : 'unknown';
  const label = typeof model === 'string' && model.trim() ? model : 'модель';
  const count = Number.isInteger(retries) ? retries : 0;
  return '[provider] ' + label + ': ' + PROVIDER_KIND_TEXT[cls] + '. Повторы исчерпаны (' + count + '). '
    + 'Что делать: ' + PROVIDER_KIND_HINT[cls] + '; после починки вернуть карточку в работу.';
}

/** Повторы исчерпаны: карточка blocked с причиной, владельцу уведомление и шаблонный пинок. */
function blockProviderFlow({ store, cardId, model, kind, retries, at }) {
  const kick = providerFailureText({ kind, model, retries });
  store.cards.update(cardId, { status: 'blocked', statusReason: 'manual', blockedReason: kick });
  const notification = store.notifications.create({
    kind: 'provider_error',
    cardId,
    payload: { text: kick, model, cls: kind, retries },
    createdAt: iso(at),
  });
  return { reason: 'provider_error', kind, model, retries, kick, notificationId: notification.id };
}

/** Границы входа цикла: карточка, модель и попытка обязательны, store - с нужными репозиториями. */
function requireProviderRun({ store, cardId, model, attempt }) {
  if (typeof cardId !== 'string' || !cardId.trim()) throw new TypeError('runWithProviderRetry.cardId: id карточки обязателен');
  if (typeof model !== 'string' || !model.trim()) throw new TypeError('runWithProviderRetry.model: непустая строка обязательна');
  if (typeof attempt !== 'function') throw new TypeError('runWithProviderRetry.attempt: функция попытки обязательна');
  for (const [repo, method] of [['events', 'append'], ['cards', 'update'], ['notifications', 'create']]) {
    if (typeof store?.[repo]?.[method] !== 'function') {
      throw new TypeError('runWithProviderRetry.store: нужен store с ' + repo + '.' + method);
    }
  }
}

const defaultSleep = (seconds) => new Promise((resolve) => { setTimeout(resolve, seconds * 1000); });

/**
 * Провести спавн через сбои провайдера (§13.4): до трёх повторов с паузой 10/30/60,
 * при automation.failoverModels=true - ещё цикл на следующей модели пула, иначе
 * карточка встаёт с сообщением владельцу. Замер агента не закрывается: измерение
 * ведёт таймер агента, а не цикл повторов, поэтому функция measurements не трогает.
 *
 * @param {{store: object, cardId: string, agent?: string|null, model: string,
 *   pool?: object|Array, settings?: object, attempt: function,
 *   sleep?: function, now?: function}} options
 *   attempt({model, attempt}) - одна попытка спавна; её сбой классифицируется.
 *   sleep(seconds) и now() подменяются в тестах.
 * @returns {{ok: true, model: string, retries: number, durationSec: number}
 *   | {ok: false, blocked: {reason: string, kind: string, model: string, retries: number,
 *     kick: string, notificationId: string}}}
 */
export async function runWithProviderRetry({
  store, cardId, agent = null, model, pool, settings, attempt,
  sleep = defaultSleep, now = () => new Date(),
} = {}) {
  requireProviderRun({ store, cardId, model, attempt });
  const config = settingsOf(settings ?? store.settings);
  const delays = providerRetryDelays(config);
  const startedAt = toDate(now());
  const models = providerModels({ model, pool, settings: config });
  let retries = 0;
  let kind = 'unknown';
  for (const [index, current] of models.entries()) {
    for (let step = 0; step <= delays.length; step += 1) {
      try {
        await attempt({ model: current, attempt: retries + 1 });
        try {
          recordProviderSuccess({
            store, model: current, now: now(), source: 'auto',
            evidence: { cardId, agent, model: current, attempt: retries + 1 },
          });
        } catch { /* учёт доступности не должен ломать успешный спавн */ }
        const durationSec = elapsedSec(startedAt, now());
        if (retries > 0) {
          appendProviderEvent(store, 'provider_recovered', {
            cardId, agent, model: current, cls: kind, retries, durationSec, at: now(),
          });
        }
        return { ok: true, model: current, retries, durationSec };
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        kind = classifyProviderError(error).kind;
        try {
          recordProviderFailure({
            store, model: current, error, now: now(), source: 'auto',
            evidence: { cardId, agent, model: current, attempt: retries + 1, cls: kind },
          });
        } catch { /* учёт доступности не должен ломать политику повторов */ }
        if (step === delays.length) break;
        retries += 1;
        appendProviderEvent(store, 'provider_error', {
          cardId, agent, model: current, cls: kind, retries, at: now(),
        });
        await sleep(delays[step]);
      }
    }
    if (index === models.length - 1) {
      return { ok: false, blocked: blockProviderFlow({ store, cardId, model: current, kind, retries, at: now() }) };
    }
  }
}
