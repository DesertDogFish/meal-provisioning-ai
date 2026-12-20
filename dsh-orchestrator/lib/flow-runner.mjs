/**
 * k4687/k4765: событие двигает карточку через движок флоу и store.
 *
 * applyEvent - единственная точка записи перехода: состояние флоу восстанавливается
 * реплеем flow_transition (O.7), решение принимает движок (nextState/needsOwner),
 * проверки этапа исполняет evaluateChecks (§8.4/O.4), а запись идёт одной транзакцией
 * с receipt (§6.4): колонка карточки, status, пара column_leave/column_enter и
 * flow_transition. Receipt защищает от гонки двух одинаковых вызовов, а сверка с
 * последним переходом - от повтора после ответа (O.7).
 *
 * Флоу карточки - эффективный: пресет её типа из flow.types[] (§O.6), рука
 * эксперимента (§15.5) и трансформация manualMode (§8.3). attention в пресетах
 * базово auto; owner появляется только ручным режимом.
 */
import {
  DEFAULT_EVENT, FAIL_EVENT, RETURN_EVENT, needsOwner, nextState, stageByColumn,
} from './flow-engine/engine.mjs';
import { applyManualMode, preset } from './flow-engine/presets.mjs';
import { presetNameFor, withFlowDefaults } from './flow-engine/flow-defaults.mjs';
import { attributionContext, effectiveSettings } from './experiments/effective-settings.mjs';
import { LEGACY_COLUMN_IDS } from './store/db.mjs';
import { EVENT_ACTORS } from './store/events.mjs';

/** Решения на owner-этапе: вперёд / назад / пометка blocked. */
export const DECISIONS = Object.freeze(['accept', 'return', 'block']);
/** Вид события журнала, в котором живёт история флоу карточки. */
export const FLOW_EVENT = 'flow_transition';
/** Ручной перенос карточки: flow_transition с event='manual_move' (§9.3, O.7). */
export const MANUAL_MOVE = 'manual_move';
/** Боковое состояние карточки: status_change (O.2). */
export const STATUS_EVENT = 'status_change';
/** Акторы записи (§6.1, O.2) - тот же перечень, что у журнала событий. */
export const ACTORS = EVENT_ACTORS;

const JOURNAL_LIMIT = 1000;
const RECEIPT_TOOL = 'flow_event';

const isFilled = (value) => typeof value === 'string' && value.trim().length > 0;

/** Настройки: объект ключей или репозиторий store.settings (all). */
function settingsMap(settings) {
  if (!settings) return {};
  if (typeof settings.all === 'function') return settings.all();
  if (typeof settings === 'object' && !Array.isArray(settings)) return settings;
  throw new TypeError('flow.settings: объект ключей или репозиторий с all()');
}

/**
 * Эффективные настройки карточки (§15.5): глобальные значения плюс рука running-
 * эксперимента; явный manualMode важнее настройки. Готовый объект настроек
 * (тесты, сервис) задаёт глобальную базу, но руку не отменяет: рука per-card,
 * поэтому эксперименты читаются из store всегда - иначе A/B молча умирает,
 * когда хост передаёт настройки аргументом.
 */
function effectiveFor(store, card, { settings, manualMode } = {}) {
  // Дефолты флоу (k5990) - часть эффективных правил: одинаковый флоу даёт одинаковый
  // rulesVersion и до материализации дефолтов в store, и после неё.
  const global = withFlowDefaults(settingsMap(settings ?? store.settings));
  const experiments = store.settings?.experiments?.list?.() ?? [];
  const effective = experiments.length
    ? effectiveSettings({ settings: global, experiments, cardId: card.id, cardType: card.type })
    : { ...global };
  const mode = manualMode ?? effective['flow.manualMode'];
  return {
    effective: { ...effective, 'flow.manualMode': mode === true },
    // Атрибуция - от эффективных настроек без рантайм-переопределения manualMode:
    // rules_version хэширует значения правил, а не аргумент вызова (§15.5).
    attribution: attributionContext(global, { experiments, cardId: card.id }),
  };
}

/**
 * Флоу карточки: пресет типа из flow.types[] (реестр пресетов - flow.presets[]),
 * деградация full → standard при testing=false (O.3), затем трансформация manualMode.
 * Незаданный или пустой flow.types[] - дефолты пакета (flow-defaults.mjs, k5990):
 * feat идёт full с testing, а не standard у всех. Неизвестный тип или пресет - standard:
 * валидатор настроек предупреждает, флоу живёт.
 */
export function flowForCard(card, settings = {}, manualMode) {
  const map = withFlowDefaults(settingsMap(settings));
  const mode = manualMode ?? map['flow.manualMode'];
  return applyManualMode(preset(presetNameFor(card, map)), mode === true);
}

/** Журнал флоу карточки, свежие события первыми. */
function journalOf(store, cardId) {
  return store.events.list({ cardId, kind: FLOW_EVENT, limit: JOURNAL_LIMIT });
}

/**
 * Состояние флоу по журналу (O.7): реплей от start; manual_move сбрасывает базу на
 * этап колонки, обычное событие идёт по таблице (или default). Нет журнала - этап
 * по текущей колонке карточки (миграция mid-flow), иначе start.
 */
export function restoreState(flow, journalDesc = [], card = null) {
  let state = { stage: flow.start };
  const journal = [...journalDesc].reverse();
  for (const record of journal) {
    const payload = record.payload ?? {};
    if (payload.event === MANUAL_MOVE) {
      const byColumn = stageByColumn(flow, payload.to);
      if (byColumn) state = { stage: byColumn };
      continue;
    }
    // Старые записи до O.3 хранили решение без имени события: return - провал, accept - default.
    const event = payload.event ?? (payload.decision === 'return' ? FAIL_EVENT : null);
    if (event === FAIL_EVENT) {
      state = nextState(flow, state, FAIL_EVENT);
      continue;
    }
    const transitions = flow.stages[state.stage]?.transitions ?? {};
    const target = transitions[event] ?? transitions[DEFAULT_EVENT];
    if (typeof target === 'string' && flow.stages[target]) state = { stage: target };
  }
  // Колонка карточки - durable-артефакт (O.7): журнал мог быть написан под другим пресетом
  // (тип карточки сменили на ходу) или карточку перенёс сервис без flow-события. Если реплей
  // ушёл в чужую колонку - верим колонке, а не устаревшей истории; колонка вне флоу
  // (Triage/Archive) - карточка припаркована, флоу начинается заново, а не продолжается.
  if (card) {
    const byColumn = stageByColumn(flow, card.columnId);
    // Достигнутый финал не откатываем: архив закрытой карточки не оживает от чужой колонки.
    if (!byColumn) {
      if (!flow.stages[state.stage]?.final) state = { stage: flow.start };
    } else if (flow.stages[state.stage]?.column !== card.columnId) {
      state = { stage: byColumn };
    }
  }
  return state;
}

/**
 * Карточка припаркована вне флоу: её колонка - не этап текущего пресета (Triage, Archive,
 * pre_release). События флоу её не двигают: сначала карточку переносят в этап (card_move),
 * иначе старый журнал продолжит чужой путь после возврата в Triage.
 */
export function parkedReason(flow, card) {
  if (typeof card?.columnId !== 'string' || !card.columnId) return null;
  if (stageByColumn(flow, card.columnId)) return null;
  return 'карточка «' + card.id + '» вне флоу: колонка «' + card.columnId + '» не этап пресета «' + flow.id + '»';
}

/** Одно решение поверх состояния, без записи: block - не переход (им занимается status). */
export function advance(flow, state, { event, decision } = {}) {
  if (decision === 'block') return state;
  return nextState(flow, state, event);
}

/** Время последнего входа в этап: column_enter колонки или flow_transition на этап. */
function enterTime(events, stageId, column) {
  for (const event of events) {
    if (event.kind === 'column_enter' && event.payload?.to === column) return event.ts;
    if (event.kind === FLOW_EVENT && event.payload?.to === stageId) return event.ts;
  }
  return null;
}

/**
 * Ключ receipt для идемпотентности (O.7): id последнего перехода. Если журнал разошёлся
 * с фактической колонкой карточки (сервис вернул её в Todo без flow-события, сменился
 * пресет), старый ключ вернул бы сохранённый результат чужого перехода - добавляем этап,
 * чтобы вызов выполнился заново. У настоящего повтора журнал сходится, ключ прежний.
 */
export function receiptIdemKey(journalDesc = [], state = {}) {
  const last = journalDesc[0];
  const base = String(last?.id ?? 0);
  const to = last?.payload?.to;
  if (typeof to !== 'string' || last?.payload?.event === MANUAL_MOVE) return base;
  return to === state.stage ? base : base + '@' + String(state.stage);
}

const sameCommit = (left, right) => {
  if (left == null || right == null) return left === right;
  const a = String(left);
  const b = String(right);
  return a === b || a.startsWith(b) || b.startsWith(a);
};

function checkReportNumbers({ events, card }) {
  const ready = events.find((event) => event.kind === 'ready_for_accept');
  if (!ready) return { ok: false, detail: 'нет ready_for_accept после входа в этап' };
  const payload = ready.payload ?? {};
  const numbers = payload.numbers ?? {};
  const artifacts = Array.isArray(payload.artifacts) ? payload.artifacts : [];
  if (numbers.failed !== 0) return { ok: false, detail: 'numbers.failed=' + String(numbers.failed ?? 'нет') };
  if (!artifacts.length) return { ok: false, detail: 'artifacts пуст' };
  if (card.commitRef && !sameCommit(payload.commitRef, card.commitRef)) {
    return { ok: false, detail: 'commitRef ' + String(payload.commitRef ?? 'нет') + ' не равен срезу ' + card.commitRef };
  }
  return { ok: true, detail: 'passed=' + String(numbers.passed ?? 0) + ', failed=0' };
}

function checkReviewApprove({ events }) {
  const ready = events.find((event) => event.kind === 'ready_for_accept');
  const verdict = events.find((event) => event.kind === 'review_verdict');
  if (!verdict) return { ok: false, detail: 'нет review_verdict' };
  const payload = verdict.payload ?? {};
  if (payload.verdict !== 'approve') return { ok: false, detail: 'verdict=' + String(payload.verdict ?? 'нет') };
  if (!ready) return { ok: false, detail: 'нет ready_for_accept для сверки commitRef' };
  if (!sameCommit(payload.commitRef, ready.payload?.commitRef)) {
    return { ok: false, detail: 'commitRef не совпадает с ready_for_accept' };
  }
  if (!verdict.agent || !ready.agent || verdict.agent === ready.agent) {
    return { ok: false, detail: 'ревьюер совпадает с автором среза' };
  }
  return { ok: true, detail: 'approve ' + verdict.agent };
}

function checkTestsPass({ events, settings }) {
  const ready = events.find((event) => event.kind === 'ready_for_accept');
  const verdict = events.find((event) => event.kind === 'test_verdict');
  if (verdict && verdict.payload?.verdict === 'ok'
      && sameCommit(verdict.payload?.commitRef, ready?.payload?.commitRef)) {
    return { ok: true, detail: 'test_verdict ok' };
  }
  const names = (Array.isArray(settings['release.checks']) ? settings['release.checks'] : [])
    .map((check) => check?.name).filter(Boolean);
  const gate = events.find((event) => event.kind === 'gate_run'
    && event.payload?.ok === true && names.includes(event.payload?.name));
  if (gate) return { ok: true, detail: 'gate_run ' + gate.payload.name + ' ok' };
  return { ok: false, detail: verdict ? 'test_verdict не ok или чужой commitRef' : 'нет test_verdict и зелёного gate_run' };
}

/** Последний ci_green/ci_red по условию: красное после зелёного - не зелёное. */
function lastCi(events, predicate) {
  return events.find((event) => (event.kind === 'ci_green' || event.kind === 'ci_red') && predicate(event)) ?? null;
}

function checkCiGreenDev({ events, settings }) {
  const branch = settings['release.sourceBranch'] ?? 'dev';
  const event = lastCi(events, (e) => e.payload?.branch === branch);
  if (!event) return { ok: false, detail: 'нет ci_green/ci_red по ветке ' + branch };
  return event.kind === 'ci_green'
    ? { ok: true, detail: 'CI ' + branch + ' зелёный на ' + String(event.payload?.sha ?? 'sha?') }
    : { ok: false, detail: 'CI ' + branch + ' красный' };
}

function checkCiGreenPr({ events, release }) {
  const prUrl = release?.prUrl;
  if (!prUrl) return { ok: false, detail: 'у карточки нет ПР релиза' };
  const event = lastCi(events, (e) => e.payload?.prUrl === prUrl);
  if (!event) return { ok: false, detail: 'нет ci_green/ci_red по ПР' };
  return event.kind === 'ci_green'
    ? { ok: true, detail: 'CI ПР зелёный' }
    : { ok: false, detail: 'CI ПР красный' };
}

function checkPrMerged({ events, release }) {
  const prUrl = release?.prUrl;
  if (!prUrl) return { ok: false, detail: 'у карточки нет ПР релиза' };
  const mergedIndex = events.findIndex((e) => e.kind === 'pr_merged' && e.payload?.prUrl === prUrl);
  if (mergedIndex < 0) return { ok: false, detail: 'ПР не смержен' };
  const greenIndex = events.findIndex((e) => e.kind === 'ci_green' && e.payload?.prUrl === prUrl);
  if (greenIndex < 0 || mergedIndex > greenIndex) {
    return { ok: false, detail: 'merge раньше зелёного CI ПР' };
  }
  return { ok: true, detail: 'ПР смержен' };
}

function checkReleaseChecks({ store, card, settings }) {
  const release = card.releaseId ? store.cards?.releases?.get?.(card.releaseId) : null;
  if (!release) return { ok: false, detail: 'карточка не в релизе' };
  const required = (Array.isArray(settings['release.checks']) ? settings['release.checks'] : [])
    .filter((check) => check?.required && check?.name);
  const runs = store.cards.releases.listCheckRuns(release.id);
  const bad = [];
  for (const check of required) {
    const latest = runs.filter((run) => run.name === check.name).at(-1);
    const afterLock = !release.scopeLockedAt || (latest && latest.ts >= release.scopeLockedAt);
    if (!latest || !latest.ok || !afterLock) bad.push(check.name);
  }
  if (bad.length) return { ok: false, detail: 'не зелёные: ' + bad.join(', ') };
  return { ok: true, detail: 'обязательных проверок ' + required.length };
}

function checkGuardClean({ events }) {
  const gate = events.find((event) => event.kind === 'gate_run' && event.payload?.name === 'guard');
  if (!gate) return { ok: false, detail: 'нет gate_run guard' };
  return gate.payload?.ok === true
    ? { ok: true, detail: 'guard чист' }
    : { ok: false, detail: 'guard красный' };
}

/** Один check по каталогу §8.4/O.4; неизвестный id - честный провал, а не пропуск. */
function checkOne(id, context) {
  switch (id) {
    case 'report-numbers': return checkReportNumbers(context);
    case 'review-approve': return checkReviewApprove(context);
    case 'tests-pass': return checkTestsPass(context);
    case 'ci-green-dev': return checkCiGreenDev(context);
    case 'ci-green-pr': return checkCiGreenPr(context);
    case 'pr-merged': return checkPrMerged(context);
    case 'release-checks': return checkReleaseChecks(context);
    case 'guard-clean': return checkGuardClean(context);
    default: return { ok: false, detail: 'неизвестная проверка' };
  }
}

/**
 * Исполнить checks этапа (§8.4/O.4): [{id, ok, detail}] по свежим событиям карточки.
 * Свежесть - событие не старше входа в этап; источники истины - события O.4 и релиз.
 */
export function evaluateChecks({ store, card, flow, state, settings = {} } = {}) {
  const stage = flow?.stages?.[state?.stage];
  const ids = Array.isArray(stage?.checks) ? stage.checks : [];
  if (!ids.length) return [];
  const events = store.events.list({ cardId: card.id, limit: JOURNAL_LIMIT });
  const after = enterTime(events, state.stage, stage.column);
  const fresh = after ? events.filter((event) => event.ts >= after) : events;
  const release = card.releaseId ? store.cards?.releases?.get?.(card.releaseId) ?? null : null;
  const context = { events: fresh, card, release, settings, store };
  return ids.map((id) => ({ id, ...checkOne(id, context) }));
}

/** Настройки и события флоу карточки: общее для applyEvent и manualMove. */
function flowContext(store, cardId, { settings, manualMode } = {}) {
  const card = store.cards.get(cardId);
  if (!card) return null;
  const { effective, attribution } = effectiveFor(store, card, { settings, manualMode });
  const flow = flowForCard(card, effective);
  const journal = journalOf(store, cardId);
  const state = restoreState(flow, journal, card);
  return { card, effective, attribution, flow, journal, state, idemKey: receiptIdemKey(journal, state) };
}

/**
 * Receipt мутации (O.7): ключ - hash(flow_event|cardId|event|decision|idemKey).
 * Реализация receiptKey добавляет актора и стабильную сериализацию, семантика та же:
 * повтор с тем же idemKey (id последнего перехода, receiptIdemKey) возвращает сохранённый
 * результат без записей, а новый переход делает ключ новым (легальный accept после return
 * не глушится).
 */
function receiptOnce(store, { cardId, event, decision, actor, idemKey, reason, execute }) {
  if (!store.receipts?.once) throw new TypeError('flow.store.receipts: репозиторий receipt обязателен (§6.4)');
  return store.receipts.once({
    tool: RECEIPT_TOOL,
    // Причина входит в args: повтор с новой причиной - новое намерение, а не повтор.
    args: { cardId, event: event ?? null, decision: decision ?? null, ...(reason === undefined ? {} : { reason }) },
    actor,
    idemKey: String(idemKey ?? ''),
    execute,
  }).receipt.result;
}

/** k5891/k5907: карточка в Done не держит открытый замер (слот пула свободен). */
function closeOpenMeasurements(store, cardId, ts) {
  if (!store.measurements?.list || !store.measurements?.finish) return;
  for (const measurement of store.measurements.list({ cardId, open: true })) {
    store.measurements.finish(measurement.id, { finishTs: ts });
  }
}

/** Смысл колонки: семантический id (§6.2, легаси c1..c4) или человеческий заголовок. */
const IN_PROGRESS_TITLES = new Set(['in progress', 'doing', 'в работе']);
const TRIAGE_TITLES = new Set(['triage']);
const columnTitle = (value) => String(value ?? '').toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
const columnIs = (column, semanticId, titles) => Boolean(column)
  && ((LEGACY_COLUMN_IDS[column.id] ?? column.id) === semanticId || titles.has(columnTitle(column.title)));

/**
 * k6019: слот пула после ухода из In Progress на не-финальный этап освобождается так же,
 * как у card_move (k6005): агент и модель сняты, в Triage карточка подвешена, иначе ждёт.
 * null - занятость не меняется (колонка та же или осталась In Progress).
 */
export function slotReleasePatch(store, fromColumnId, toColumnId) {
  const from = store.columns?.get?.(fromColumnId) ?? { id: fromColumnId };
  const to = store.columns?.get?.(toColumnId) ?? { id: toColumnId };
  if (!columnIs(from, 'in_progress', IN_PROGRESS_TITLES) || columnIs(to, 'in_progress', IN_PROGRESS_TITLES)) return null;
  return {
    status: columnIs(to, 'triage', TRIAGE_TITLES) ? 'suspended' : 'waiting',
    statusReason: null,
    blockedReason: null,
    currentAgent: null,
    currentModel: null,
  };
}

/** Запись перехода одной транзакцией: колонка + status + пара колонок + flow_transition. */
function persistTransition(store, { card, state, next, flow, actor, event, decision, checks, idemKey, attribution }) {
  const fromColumn = card.columnId;
  const toColumn = flow.stages[next.stage].column;
  const ts = new Date().toISOString();
  const reason = 'флоу: ' + state.stage + ' → ' + next.stage + (event ? ' (' + event + ')' : '');
  return receiptOnce(store, {
    cardId: card.id, event, decision, actor, idemKey,
    execute: () => {
      if (toColumn !== fromColumn) {
        store.cards.move(card.id, toColumn);
        store.events.columnMove({ cardId: card.id, from: fromColumn, to: toColumn, reason, actor, ts, ...attribution });
      }
      const final = Boolean(flow.stages[next.stage].final);
      // k6019: уход из In Progress освобождает слот пула так же, как card_move (k6005).
      const release = final ? null : slotReleasePatch(store, fromColumn, toColumn);
      if (final) {
        store.cards.update(card.id, {
          status: 'done', statusReason: null, blockedReason: null, doneAt: ts, currentAgent: null, currentModel: null,
        });
        closeOpenMeasurements(store, card.id, ts);
        store.events.append({ kind: 'done', ts, cardId: card.id, actor, ...attribution, payload: {} });
      } else if (release) {
        store.cards.update(card.id, release);
        closeOpenMeasurements(store, card.id, ts);
      } else {
        store.cards.update(card.id, { status: 'waiting', statusReason: null, blockedReason: null });
      }
      store.events.append({
        kind: FLOW_EVENT,
        ts,
        cardId: card.id,
        actor,
        ...attribution,
        payload: { from: state.stage, to: next.stage, event: event ?? null, decision: decision ?? null, actor, preset: flow.id },
      });
      if (release && card.status !== release.status) {
        store.events.append({
          kind: STATUS_EVENT, ts, cardId: card.id, actor, ...attribution,
          payload: { from: card.status, to: release.status, reason: null },
        });
      }
      return {
        ok: true, moved: true, state: next, from: state.stage, to: next.stage,
        column: { from: fromColumn, to: toColumn }, checks,
      };
    },
  });
}

/** block - не переход: status=blocked + blocked_reason, колонка та же, пишется status_change. */
function persistBlocked(store, { card, state, actor, reason, checks, idemKey, attribution }) {
  return receiptOnce(store, {
    cardId: card.id, event: 'block', decision: 'block', actor, idemKey, reason,
    execute: () => {
      store.cards.update(card.id, { status: 'blocked', statusReason: 'manual', blockedReason: reason });
      store.events.append({
        kind: STATUS_EVENT, cardId: card.id, actor, ...attribution, payload: { from: card.status, to: 'blocked', reason: 'manual' },
      });
      return { ok: true, moved: false, blocked: true, state, reason, checks };
    },
  });
}

function assertApplyInputs(store, cardId, decision, actor) {
  if (!store) throw new TypeError('applyEvent.store: хранилище обязательно');
  if (!isFilled(cardId)) throw new TypeError('applyEvent.cardId: непустая строка обязательна');
  if (decision != null && !DECISIONS.includes(decision)) {
    throw new TypeError('applyEvent.decision: неизвестное решение «' + decision + '» (есть: ' + DECISIONS.join(', ') + ')');
  }
  if (!ACTORS.includes(actor)) {
    throw new TypeError('applyEvent.actor: одно из ' + ACTORS.join('|') + ', получено «' + actor + '»');
  }
}

/** Имя события, которое реально применяется: decision=return - return этапа или fail. */
function resolveEvent(flow, state, event, decision) {
  if (decision !== 'return') return event ?? null;
  const transitions = flow.stages[state.stage]?.transitions ?? {};
  return Object.hasOwn(transitions, RETURN_EVENT) ? RETURN_EVENT : FAIL_EVENT;
}

/** Опечатка в имени события: движок такое состояние не двигает, а мы говорим об этом явно. */
function unknownEventReason(flow, state, event) {
  if (event == null || event === FAIL_EVENT) return null;
  const transitions = flow.stages[state.stage]?.transitions ?? {};
  if (Object.hasOwn(transitions, event)) return null;
  return 'неизвестное событие «' + event + '» на этапе «' + state.stage + '»';
}

/** Последнее событие - это же действие? Тогда повтор не двигает карточку второй раз (O.7). */
function isRepeat(last, event, decision, stage) {
  if (!last?.payload || last.payload.to !== stage) return false;
  return (last.payload.event ?? null) === (event ?? null)
    && (last.payload.decision ?? null) === (decision ?? null);
}

/**
 * Применить событие флоу к карточке.
 *
 * owner-этап без decision ничего не меняет и возвращает {ok:false}; auto-этап двигается
 * только при зелёных checks (кроме manual_override актора user/lead); block ставит
 * status=blocked. Переход пишется в store одной транзакцией и только один раз.
 *
 * @param {{store: object, cardId: string, event?: string, decision?: 'accept'|'return'|'block',
 *   actor?: 'user'|'lead'|'agent'|'system', reason?: string, settings?: object,
 *   manualMode?: boolean}} params
 * @returns {{ok: true, moved: boolean, state: object, checks?: object[]} |
 *   {ok: false, reason: string, state: object|null, checks?: object[]}}
 */
export function applyEvent({ store, cardId, event, decision, actor = 'system', reason, settings, manualMode } = {}) {
  assertApplyInputs(store, cardId, decision, actor);
  const context = flowContext(store, cardId, { settings, manualMode });
  if (!context) return { ok: false, reason: 'карточка «' + cardId + '» не найдена', state: null };
  const { card, effective, attribution, flow, journal, state, idemKey } = context;
  const parked = parkedReason(flow, card);
  if (parked) return { ok: false, reason: parked, state };
  const stage = flow.stages[state.stage];
  if (stage?.final) return { ok: false, reason: 'карточка завершена', state };
  const checks = evaluateChecks({ store, card, flow, state, settings: effective });
  // block - не переход: status=blocked применяется всегда, в том числе на owner-этапе (§9.5, O.3).
  if (decision === 'block' || event === 'block') {
    const blockedReason = isFilled(reason) ? reason : 'block';
    return persistBlocked(store, { card, state, actor, reason: blockedReason, checks, idemKey, attribution });
  }
  if (needsOwner(flow, state) && decision == null) {
    return { ok: false, reason: 'нужно решение оркестратора', state, checks };
  }
  const override = decision != null && (actor === 'user' || actor === 'lead');
  // Форсировать движение на auto-этапе может только manual_override актора user|lead.
  if (stage?.attention === 'auto' && decision === 'accept' && !override) {
    return { ok: false, reason: 'decision accept на auto-этапе разрешён только manual_override актора user|lead', state, checks };
  }
  const resolved = resolveEvent(flow, state, event, decision);
  // k5907: повтор идемпотентен, только если событие уже не описано на текущем этапе;
  // одно и то же имя (accept) законно ведёт coding → review → done.
  if (isRepeat(journal[0], resolved, decision, state.stage)
    && !Object.hasOwn(flow.stages[state.stage]?.transitions ?? {}, resolved)) {
    return { ok: true, moved: false, reason: 'событие уже применено', state, checks };
  }
  const unknown = unknownEventReason(flow, state, resolved);
  if (unknown) return { ok: false, reason: unknown, state, checks };

  let transitionEvent = resolved;
  let next = advance(flow, state, { event: resolved, decision });
  const forward = decision !== 'return' && resolved !== RETURN_EVENT;
  if (stage?.attention === 'auto' && !override && forward) {
    const failed = checks.filter((check) => !check.ok);
    if (failed.length) {
      const names = failed.map((check) => check.id).join(', ');
      if (stage.onFail !== 'back') {
        return persistBlocked(store, { card, state, actor, reason: 'проверки не пройдены: ' + names, checks, idemKey });
      }
      transitionEvent = FAIL_EVENT;
      next = nextState(flow, state, FAIL_EVENT);
      if (next.stage === state.stage) return { ok: false, reason: 'проверки не пройдены: ' + names, state, checks };
    }
  }
  if (next.stage === state.stage) {
    return { ok: true, moved: false, reason: 'переход не найден', state, checks };
  }
  return persistTransition(store, {
    card, state, next, flow, actor, event: transitionEvent, decision, checks, idemKey, attribution,
  });
}

/**
 * Ручной перенос владельца (§9.3): пишет manual_move + flow_transition, двигает колонку
 * и status. Реплей O.7 сбрасывает состояние на этап целевой колонки - это новая база.
 */
export function manualMove({ store, cardId, toColumn, actor = 'user', reason = null, settings, manualMode } = {}) {
  assertApplyInputs(store, cardId, null, actor);
  if (!isFilled(toColumn)) throw new TypeError('manualMove.toColumn: непустая строка обязательна');
  if (store.columns?.get && !store.columns.get(toColumn)) {
    return { ok: false, reason: 'колонка «' + toColumn + '» не найдена' };
  }
  const context = flowContext(store, cardId, { settings, manualMode });
  if (!context) return { ok: false, reason: 'карточка «' + cardId + '» не найдена' };
  const { card, attribution, flow, state, idemKey } = context;
  if (card.columnId === toColumn) {
    return { ok: true, moved: false, reason: 'карточка уже в колонке «' + toColumn + '»', state };
  }
  const target = stageByColumn(flow, toColumn) ?? state.stage;
  const ts = new Date().toISOString();
  return receiptOnce(store, {
    cardId, event: MANUAL_MOVE, decision: null, actor, idemKey,
    execute: () => {
      store.cards.move(cardId, toColumn);
      store.events.columnMove({ cardId, from: card.columnId, to: toColumn, reason, actor, ts, ...attribution });
      // k6019: ручной перенос из In Progress освобождает слот так же, как card_move (k6005).
      const release = toColumn === 'done' ? null : slotReleasePatch(store, card.columnId, toColumn);
      if (toColumn === 'done') {
        store.cards.complete(cardId, ts);
        store.cards.update(cardId, { statusReason: null, blockedReason: null, currentAgent: null, currentModel: null });
        closeOpenMeasurements(store, cardId, ts);
        store.events.append({ kind: 'done', ts, cardId, actor, ...attribution, payload: {} });
      } else if (release) {
        store.cards.update(cardId, release);
        closeOpenMeasurements(store, cardId, ts);
      } else {
        store.cards.update(cardId, { status: 'waiting', statusReason: null, blockedReason: null, doneAt: null });
      }
      store.events.append({
        kind: FLOW_EVENT,
        ts,
        cardId,
        actor,
        ...attribution,
        payload: { from: state.stage, to: toColumn, stage: target, event: MANUAL_MOVE, decision: null, actor, reason, preset: flow.id },
      });
      if (release && card.status !== release.status) {
        store.events.append({
          kind: STATUS_EVENT, ts, cardId, actor, ...attribution,
          payload: { from: card.status, to: release.status, reason: null },
        });
      }
      return { ok: true, moved: true, from: state.stage, to: target, column: { from: card.columnId, to: toColumn } };
    },
  });
}
