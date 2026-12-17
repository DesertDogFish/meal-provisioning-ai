/**
 * k4711: фоновый тик оркестратора - обслуживание состояния без участия модели.
 *
 * tick({ store, now, config }) проходит фиксированный список проверок:
 *  - доска: карточка в In Progress без открытого замера возвращается в Todo;
 *  - замеры: открытый замер без карточки закрывается;
 *  - TTL агентов: агент живёт дольше agents.maxSessionMinutes - событие agent_ttl
 *    (пересоздание делает спавн, а не тик);
 *  - хвост пуша: ветка цикла впереди origin дольше gates.unpushedMainMinutes - push_overdue;
 *  - напоминания: suspended manual дольше suspended.remindMin - suspended_long,
 *    release-block дольше release.blockRemindMin - release_block_long.
 *
 * Каждая проверка изолирована: её ошибка становится событием tick_error с текстом,
 * остальные проверки продолжаются. Каждое событие пишется в журнал events
 * (kind, payload вместе с rules_version) и возвращается вызывающему.
 *
 * Идемпотентность по окну: пока окно напоминания не истекло, то же событие по тому же
 * предмету не пишется второй раз. Окно - порог проверки (TTL, хвост пуша, remindMin);
 * reconcile идемпотентен состоянием: починенное состояние второй раз не находится.
 *
 * Тик ничего не запускает и не пересоздаёт: он только наблюдает, чинит расхождения
 * доски и замеров и пишет события. Решение о спавне/пересоздании агента - за сервисом пула.
 */
import { maxSessionMinutes, shouldRecreate } from './agent-lifecycle.mjs';
import { pushGateProblems, unpushedMainMinutesOf } from './push-gate.mjs';

/** Виды событий тика: по ним панель строит уведомления, а журнал - метрики. */
export const TICK_KINDS = Object.freeze({
  cardReconcile: 'card_reconcile',
  measureReconcile: 'measure_reconcile',
  agentTtl: 'agent_ttl',
  pushOverdue: 'push_overdue',
  suspendedLong: 'suspended_long',
  releaseBlockLong: 'release_block_long',
  tickError: 'tick_error',
});

/**
 * Статус карточки живёт событием: последнее card_status на карточку - её текущий статус,
 * payload { status: 'running'|'suspended', reason: 'manual'|'release-block'|null }.
 * Так напоминания работают без отдельной колонки статуса в текущей схеме.
 */
export const CARD_STATUS_EVENT = 'card_status';
export const SUSPEND_REASONS = Object.freeze(['manual', 'release-block']);

/** Версия набора правил в payload каждого события (для A/B и атрибуции метрик). */
export const DEFAULT_RULES_VERSION = 'v1';
export const DEFAULT_SUSPENDED_REMIND_MIN = 30;
export const DEFAULT_RELEASE_BLOCK_REMIND_MIN = 30;

/** Страховка запроса к журналу: окна напоминаний короткие, событий в них мало. */
const JOURNAL_SCAN_LIMIT = 1000;
/** Замеры отдаются свежими первыми, открытые всегда в начале - лимит не отрежет их. */
const MEASUREMENTS_SCAN_LIMIT = 1000;
/** Пол нулевого окна: иначе порог 0 напоминал бы на каждый тик. */
const DEDUPE_FLOOR_MIN = 1;

/** Как искать колонки доски по смыслу: id или заголовок, нормализованные. */
const COLUMN_ALIASES = Object.freeze({
  todo: ['todo', 'backlog', 'к выполнению'],
  inProgress: ['in progress', 'doing', 'в работе'],
});

const normalize = (value) => String(value ?? '').toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Колонка по смыслу: точный id важнее заголовка, нет такой - null. */
function findColumn(store, role) {
  const aliases = COLUMN_ALIASES[role];
  const columns = store.columns.list();
  return columns.find((column) => aliases.includes(normalize(column.id)))
    ?? columns.find((column) => aliases.includes(normalize(column.title)))
    ?? null;
}

/** Полных минут от ISO-момента до nowMs; null - момент не разобран, 0 - момент в будущем. */
function minutesSince(isoTs, nowMs) {
  const ms = Date.parse(String(isoTs ?? ''));
  return Number.isFinite(ms) ? Math.max(0, Math.floor((nowMs - ms) / 60000)) : null;
}

function rulesVersionOf(config) {
  const value = config?.rulesVersion;
  return typeof value === 'string' && value.trim() ? value.trim() : DEFAULT_RULES_VERSION;
}

function positiveOr(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

const suspendedRemindMinOf = (config) => positiveOr(config?.suspended?.remindMin, DEFAULT_SUSPENDED_REMIND_MIN);
const releaseBlockRemindMinOf = (config) => positiveOr(config?.release?.blockRemindMin, DEFAULT_RELEASE_BLOCK_REMIND_MIN);

/** Открытые замеры (без finish); cardId фильтрует по карточке. */
function openMeasurements(store, cardId) {
  const filter = cardId === undefined ? {} : { cardId };
  return store.measurements.list({ ...filter, limit: MEASUREMENTS_SCAN_LIMIT }).filter((m) => m.finishTs === null);
}

/** Контекст одного тика: время, конфиг, общий журнал записей и дедупликация по окну. */
function createContext({ store, now, config }) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const nowMs = nowDate.getTime();
  if (Number.isNaN(nowMs)) throw new TypeError('tick.now: не разбирается как дата');
  const ts = nowDate.toISOString();
  const rulesVersion = rulesVersionOf(config);
  const emitted = [];

  const emit = ({ kind, cardId = null, agent = null, payload = {} }) => {
    const event = store.events.append({ kind, ts, cardId, agent, payload: { ...payload, rules_version: rulesVersion } });
    emitted.push(event);
    return event;
  };

  /** Уже было такое событие в окне windowMin минут? match уточняет предмет. */
  const hasRecent = (kind, windowMin, match) => {
    const since = new Date(nowMs - Math.max(windowMin, DEDUPE_FLOOR_MIN) * 60000).toISOString();
    return store.events.list({ kind, since, limit: JOURNAL_SCAN_LIMIT }).some((event) => match(event));
  };

  return { store, nowMs, ts, config, emitted, emit, hasRecent };
}

/** Карточка в In Progress без открытого замера - вернуть в Todo и записать событие. */
function reconcileBoard({ store, emit }) {
  const inProgress = findColumn(store, 'inProgress');
  if (!inProgress) return;
  const todo = findColumn(store, 'todo');
  for (const card of store.cards.listByColumn(inProgress.id)) {
    if (openMeasurements(store, card.id).length) continue;
    if (!todo) throw new Error('колонка Todo не найдена - карточку ' + card.id + ' некуда вернуть');
    store.transaction(() => {
      store.cards.move(card.id, todo.id);
      emit({
        kind: TICK_KINDS.cardReconcile,
        cardId: card.id,
        payload: { action: 'return_to_todo', from: inProgress.id, to: todo.id, reason: 'нет открытого замера' },
      });
    });
  }
}

/** Открытый замер без карточки - закрыть его и записать событие. */
function reconcileMeasurements({ store, ts, emit }) {
  for (const measurement of openMeasurements(store)) {
    const card = measurement.cardId === null ? null : store.cards.get(measurement.cardId);
    if (card) continue;
    const reason = measurement.cardId === null ? 'у замера нет карточки' : 'карточки ' + measurement.cardId + ' нет на доске';
    store.transaction(() => {
      store.measurements.finish(measurement.id, { finishTs: ts });
      emit({
        kind: TICK_KINDS.measureReconcile,
        // Карточки уже нет: FK events.card_id обязывает null, id остаётся в payload.
        cardId: card ? measurement.cardId : null,
        agent: measurement.agent,
        payload: { measurementId: measurement.id, action: 'close', startTs: measurement.startTs, reason },
      });
    });
  }
}

/**
 * TTL агента: возраст от регистрации в реестре (created_at - прямой факт жизни агента;
 * первый start-замер из спеки §13.2 был прокси в мире без реестра). Пересоздание - не здесь.
 */
function checkAgentTtl({ store, nowMs, config, emit, hasRecent }) {
  const maxMinutes = maxSessionMinutes(config);
  for (const agent of store.agents.listActive()) {
    const ageMin = minutesSince(agent.createdAt, nowMs);
    if (!shouldRecreate({ ageMin, maxMinutes })) continue;
    if (hasRecent(TICK_KINDS.agentTtl, maxMinutes, (event) => event.agent === agent.name)) continue;
    emit({
      kind: TICK_KINDS.agentTtl,
      agent: agent.name,
      payload: { agent: agent.name, model: agent.model, ageMin, maxMinutes },
    });
  }
}

/**
 * Хвост пуша. Снимок git (branch, aheadCommits [{sha, at}] с at в мс - контракт push-gate,
 * approveCommits) передаёт сервис в config.git: тик сам git не вызывает, правило - чистое
 * pushGateProblems.
 */
function checkPushTail({ config, nowMs, emit, hasRecent }) {
  const maxMinutes = unpushedMainMinutesOf(config?.gates);
  const git = config?.git ?? {};
  const aheadCommits = Array.isArray(git.aheadCommits) ? git.aheadCommits : [];
  if (!aheadCommits.length) return;
  const branch = typeof git.branch === 'string' && git.branch ? git.branch : (config?.pool?.branch ?? 'main');
  const problems = pushGateProblems({
    branch,
    aheadCommits,
    approveCommits: Array.isArray(git.approveCommits) ? git.approveCommits : [],
    now: new Date(nowMs),
    maxMinutes,
  });
  if (!problems.length) return;
  if (hasRecent(TICK_KINDS.pushOverdue, maxMinutes, (event) => event.payload?.branch === branch)) return;
  emit({
    kind: TICK_KINDS.pushOverdue,
    payload: { branch, maxMinutes, problems: problems.map(({ rule, text, fix }) => ({ rule, text, fix })) },
  });
}

/** Напоминания по подвешенным карточкам: manual и release-block живут по своим порогам. */
function checkSuspendedReminders({ store, nowMs, config, emit, hasRecent }) {
  const remindMin = suspendedRemindMinOf(config);
  const blockRemindMin = releaseBlockRemindMinOf(config);
  for (const card of store.cards.list()) {
    if (card.doneAt) continue;
    const [last] = store.events.list({ cardId: card.id, kind: CARD_STATUS_EVENT, limit: 1 });
    if (last?.payload?.status !== 'suspended') continue;
    const reason = last.payload.reason === 'release-block' ? 'release-block' : 'manual';
    const suspendedMin = minutesSince(last.ts, nowMs);
    if (suspendedMin === null) continue;
    const threshold = reason === 'manual' ? remindMin : blockRemindMin;
    if (suspendedMin < threshold) continue;
    const kind = reason === 'manual' ? TICK_KINDS.suspendedLong : TICK_KINDS.releaseBlockLong;
    if (hasRecent(kind, threshold, (event) => event.cardId === card.id)) continue;
    emit({
      kind,
      cardId: card.id,
      payload: reason === 'manual'
        ? { reason, since: last.ts, suspendedMin, remindMin }
        : { reason, since: last.ts, blockedMin: suspendedMin, remindMin: blockRemindMin },
    });
  }
}

/** Проверки тика в порядке событий: имя нужно для tick_error. */
export const TICK_CHECKS = Object.freeze([
  ['board_reconcile', reconcileBoard],
  ['measure_reconcile', reconcileMeasurements],
  ['agent_ttl', checkAgentTtl],
  ['push_tail', checkPushTail],
  ['suspended_remind', checkSuspendedReminders],
]);

/**
 * Один проход тика.
 *
 * @param {{store: object, now?: Date|string, config?: object}} params
 *   store - репозитории openStore; config - настройки процесса (agents.maxSessionMinutes,
 *   gates.unpushedMainMinutes, suspended.remindMin, release.blockRemindMin, rulesVersion, git-снимок).
 * @returns {object[]} записанные события тика в порядке проверок.
 */
export function tick({ store, now = new Date(), config = {} } = {}) {
  if (!store) throw new TypeError('tick.store: хранилище обязательно');
  const ctx = createContext({ store, now, config });
  for (const [name, check] of TICK_CHECKS) {
    try {
      check(ctx);
    } catch (error) {
      ctx.emit({
        kind: TICK_KINDS.tickError,
        payload: { check: name, error: error instanceof Error ? error.message : String(error) },
      });
    }
  }
  return ctx.emitted;
}
