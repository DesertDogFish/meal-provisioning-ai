/**
 * k4711, k4808: фоновый тик оркестратора - обслуживание состояния без участия модели.
 *
 * tick({ store, now, config }) проходит фиксированный список проверок:
 *  - доска: карточка в In Progress без открытого замера возвращается в Todo;
 *  - замеры: открытый замер без карточки закрывается;
 *  - live-status: статус агентов из инфраструктуры пишется в agents; завис - шаблонный
 *    пинг (без модели), мёртв - agent_fail и retired;
 *  - TTL агентов: от первого start-замера дольше agents.maxSessionMinutes - agent_ttl
 *    (пересоздание делает спавн, а не тик);
 *  - хвост пуша: ветка цикла впереди origin дольше gates.unpushedMainMinutes - push_overdue;
 *  - напоминания: suspended(manual) дольше suspended.remindMin (120),
 *    suspended(release_block) дольше release.blockRemindMin (60).
 *
 * Виды событий - только из канонического реестра O.2: своих kind тик не вводит.
 * Каждая проверка изолирована: её ошибка становится событием tick_error с текстом,
 * остальные проверки продолжаются. Каждое событие пишется в журнал events
 * (kind, payload; actor и rules_version - колонки события, не payload) и возвращается вызывающему.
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
import { DEFAULT_STALE_PING_MIN, applyLiveStatus, collectAgentStatus } from './services/live-status.mjs';

/** Виды событий тика из канонического реестра O.2 (Приложение O.2 спеки). */
export const TICK_KINDS = Object.freeze({
  boardRollback: 'board_rollback',
  statusChange: 'status_change',
  agentTtl: 'agent_ttl',
  pushOverdue: 'push_overdue',
  tickError: 'tick_error',
});

/** Версия набора правил в колонке events.rules_version (для A/B и атрибуции метрик). */
export const DEFAULT_RULES_VERSION = 'v1';
/** Дефолты O.6: release.blockRemindMin = 60, suspended.remindMin = 120. */
export const DEFAULT_SUSPENDED_REMIND_MIN = 120;
export const DEFAULT_RELEASE_BLOCK_REMIND_MIN = 60;

/** Страховка запроса к журналу событий: окна напоминаний короткие, событий в них мало. */
const JOURNAL_SCAN_LIMIT = 1000;
/**
 * Страница журнала замеров. Для open-фильтра лимит безопасен: условие finish_ts IS NULL
 * применяется в SQL до LIMIT. Для первого start-замера лимит - запас: одна строка на
 * заход агента, 1000 перекрывает жизнь агента с большим запасом.
 */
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
  return store.measurements.list({ ...filter, open: true });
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
    const event = store.events.append({ kind, ts, cardId, agent, actor: 'system', rulesVersion, payload });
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

/** Карточка в In Progress без открытого замера - вернуть в Todo и записать board_rollback. */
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
        kind: TICK_KINDS.boardRollback,
        cardId: card.id,
        payload: {
          source: 'tick',
          detail: 'карточка ' + card.id + ' возвращена в ' + todo.id + ': в ' + inProgress.id + ' нет открытого замера',
          from: inProgress.id,
          to: todo.id,
        },
      });
    });
  }
}

/** Открытый замер без карточки - закрыть его и записать board_rollback. */
function reconcileMeasurements({ store, ts, emit }) {
  for (const measurement of openMeasurements(store)) {
    if (measurement.cardId !== null && store.cards.get(measurement.cardId)) continue;
    const reason = measurement.cardId === null ? 'у замера нет карточки' : 'карточки ' + measurement.cardId + ' нет на доске';
    store.transaction(() => {
      store.measurements.finish(measurement.id, { finishTs: ts });
      emit({
        kind: TICK_KINDS.boardRollback,
        // Карточки уже нет: FK events.card_id обязывает null, id остаётся в payload.
        cardId: null,
        agent: measurement.agent,
        payload: {
          source: 'tick',
          detail: 'закрыт замер ' + measurement.id + ': ' + reason,
          measurementId: measurement.id,
          action: 'close',
          startTs: measurement.startTs,
          finishTs: ts,
          reason,
        },
      });
    });
  }
}

/**
 * Live-status агентов (§13.6, App B шаг 2): collectAgentStatus по инфраструктуре →
 * applyLiveStatus с writer-портом store.agents.recordLive.
 *
 * Пороги - настройки агентов: agents.stalePingMin (нет действий дольше - завис) и
 * agents.maxSessionMinutes (нет контакта дольше - мёртв по TTL). Инфраструктурный снимок
 * и порты - config.liveStatus: leases/leaseFile (heartbeat worktree), sessions
 * (runtime-статусы сабагентов, если хост их отдаёт), sendPing (доставка шаблонного пинга:
 * текст фиксированный, ответ агента разбирается регуляркой - модели нет; без порта пинг
 * только готовится), eventLimit (окно чтения журнала).
 *
 * Живой/завис/мёртв различает сервис: статус и последние контакты пишутся в agents,
 * мёртвому - событие agent_fail и retired (пересоздание задания - забота spawn).
 * agent_fail пишет сам сервис, поэтому шаг добирает новые события из журнала по id:
 * возвращаемые события тика остаются полными.
 */
function checkLiveStatus({ store, nowMs, config, emitted }) {
  const live = config?.liveStatus ?? {};
  const at = new Date(nowMs);
  const report = collectAgentStatus({
    store,
    now: at,
    stalePingMin: positiveOr(config?.agents?.stalePingMin, DEFAULT_STALE_PING_MIN),
    ttlMin: maxSessionMinutes(config),
    leases: Array.isArray(live.leases) ? live.leases : [],
    leaseFile: typeof live.leaseFile === 'string' && live.leaseFile ? live.leaseFile : null,
    sessions: live.sessions && typeof live.sessions === 'object' ? live.sessions : {},
    ...(Number.isInteger(live.eventLimit) && live.eventLimit > 0 ? { eventLimit: live.eventLimit } : {}),
  });
  const afterId = store.events.list({ limit: 1 })[0]?.id ?? 0;
  applyLiveStatus({
    store,
    report,
    now: at,
    recordLive: store.agents?.recordLive,
    sendPing: typeof live.sendPing === 'function' ? live.sendPing : null,
  });
  emitted.push(...store.events.list({ afterId }));
}

/**
 * Возраст агента в минутах от ПЕРВОГО start-замера (§13.2), а не от регистрации в реестре.
 * Нет start-замеров - возраст от created_at: агент без замеров ещё не работал
 * (то же правило в spawn-сервисе). Пересоздание - не здесь.
 */
function agentAgeMin(store, agent, nowMs) {
  const starts = store.measurements
    .list({ agent: agent.name, limit: MEASUREMENTS_SCAN_LIMIT })
    .map((measurement) => Date.parse(measurement.startTs))
    .filter(Number.isFinite);
  const since = starts.length ? new Date(Math.min(...starts)).toISOString() : agent.createdAt;
  return minutesSince(since, nowMs);
}

function checkAgentTtl({ store, nowMs, config, emit, hasRecent }) {
  const maxMinutes = maxSessionMinutes(config);
  for (const agent of store.agents.listActive()) {
    const ageMin = agentAgeMin(store, agent, nowMs);
    if (!shouldRecreate({ ageMin, maxMinutes })) continue;
    if (hasRecent(TICK_KINDS.agentTtl, maxMinutes, (event) => event.agent === agent.name)) continue;
    emit({
      kind: TICK_KINDS.agentTtl,
      agent: agent.name,
      payload: { agent: agent.name, model: agent.model, ageMin, reason: 'time', maxMinutes },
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

/**
 * Когда карточка вошла в текущий статус: последнее status_change с to = cards.status.
 * Статус - факт колонки cards.status; событие нужно только для времени. Нет события
 * (миграция, прямая запись) - updated_at карточки как честное приближение.
 */
function statusSince(store, card) {
  const [entry] = store.events
    .list({ cardId: card.id, kind: TICK_KINDS.statusChange, limit: JOURNAL_SCAN_LIMIT })
    .filter((event) => event.payload?.reminder !== true && event.payload?.to === card.status);
  return entry?.ts ?? card.updatedAt;
}

/**
 * Напоминания по подвешенным карточкам: suspended(manual) и suspended(release_block)
 * живут по своим порогам. Статус и причина - из cards.status/status_reason.
 * Отдельного reminder-kind в O.2 нет, поэтому напоминание - status_change без смены
 * статуса (from = to) с признаком reminder: панель строит уведомление по нему.
 */
function checkSuspendedReminders({ store, nowMs, config, emit, hasRecent }) {
  const remindMin = suspendedRemindMinOf(config);
  const blockRemindMin = releaseBlockRemindMinOf(config);
  for (const card of store.cards.list()) {
    if (card.doneAt || card.status !== 'suspended') continue;
    const reason = card.statusReason === 'manual' ? 'manual' : card.statusReason === 'release_block' ? 'release-block' : null;
    if (!reason) continue;
    const suspendedMin = minutesSince(statusSince(store, card), nowMs);
    if (suspendedMin === null) continue;
    const threshold = reason === 'manual' ? remindMin : blockRemindMin;
    if (suspendedMin < threshold) continue;
    if (hasRecent(TICK_KINDS.statusChange, threshold, (event) => event.cardId === card.id && event.payload?.reminder === true)) continue;
    emit({
      kind: TICK_KINDS.statusChange,
      cardId: card.id,
      payload: {
        from: card.status,
        to: card.status,
        reason: card.statusReason,
        reminder: true,
        suspendedMin,
        remindMin: threshold,
      },
    });
  }
}

/** Проверки тика в порядке событий: имя нужно для tick_error. */
export const TICK_CHECKS = Object.freeze([
  ['reconcile_board', reconcileBoard],
  ['reconcile_measurements', reconcileMeasurements],
  ['live_status', checkLiveStatus],
  ['agent_ttl', checkAgentTtl],
  ['push_tail', checkPushTail],
  ['suspended_remind', checkSuspendedReminders],
]);

/**
 * Один проход тика.
 *
 * @param {{store: object, now?: Date|string, config?: object}} params
 *   store - репозитории openStore; config - настройки процесса (agents.maxSessionMinutes,
 *   agents.stalePingMin, gates.unpushedMainMinutes, suspended.remindMin, release.blockRemindMin,
 *   rulesVersion, git-снимок, liveStatus: leases/leaseFile, sessions, sendPing, eventLimit).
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
        payload: { step: name, message: error instanceof Error ? error.message : String(error) },
      });
    }
  }
  return ctx.emitted;
}
