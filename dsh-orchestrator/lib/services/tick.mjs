/**
 * k4711, k4808: фоновый тик оркестратора - обслуживание состояния без участия модели.
 *
 * tick({ store, now, config }) проходит фиксированный список проверок:
 *  - доска: карточка в In Progress без открытого замера возвращается в Todo;
 *  - замеры: открытый замер без карточки закрывается;
 *  - live-status: статус агентов из инфраструктуры пишется в agents; завис - шаблонный
 *    пинг (без модели), мёртв с открытым замером на живой карточке - agent_fail и retired,
 *    мёртв без работы - тихий retired (k5946, история закрытых карточек не портит бюджет);
 *  - зависшие замеры: у мёртвого агента (retired/dead) активность старше stalePingMin -
 *    замер закрывается (auto:agent-gone, finish = последняя активность, не now); замер
 *    старше TTL без продления - auto:ttl; займ пула освобождается в этом же тике;
 *  - TTL агентов: от первого start-замера дольше agents.maxSessionMinutes - agent_ttl,
 *    но только для открытых замеров (k5946; пересоздание делает спавн, а не тик);
 *  - хвост пуша: ветка цикла впереди origin дольше gates.unpushedMainMinutes - push_overdue;
 *  - напоминания: suspended(manual) дольше suspended.remindMin (120),
 *    suspended(release_block) дольше release.blockRemindMin (60);
 *  - пинг доски (k6003): раз в everyTicks тиков - короткое сообщение оркестратору
 *    через порт доставки (followup корневого агента): сколько карточек ждёт и сколько
 *    слотов пула свободно; без порта или при выключенном boardPing.enabled молчит;
 *  - журналы: размер сверх journalKb бюджета process-budget.json - штатная ротация
 *    с архивом (rotate-journal); пока идёт итерация (открытый замер), не режем.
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
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { maxSessionMinutes, shouldRecreate } from '../agent-lifecycle.mjs';
import { attributionContext } from '../experiments/effective-settings.mjs';
import { pushGateProblems, unpushedMainMinutesOf } from '../push-gate.mjs';
import { closedColumnIds, isClosedCard } from '../card-closure.mjs';
import { DEFAULT_STALE_PING_MIN, applyLiveStatus, collectAgentStatus } from './live-status.mjs';
import { detectStalled, resolveLeaseFile } from './handover.mjs';
import { checkGuard, projectRootOfStore } from './guard.mjs';
import { collectSignalsOnce } from './signals.mjs';
import { archiveStaleInjects } from '../inject-rules.mjs';

import { sweepImprovements } from './improvements.mjs';
import { autoCloseIterations } from './auto-iteration.mjs';
import { bundleArgs } from '../runtime-paths.mjs';
import { runBoardPing } from './board-ping.mjs';


/** Виды событий тика из канонического реестра O.2 (Приложение O.2 спеки). */
export const TICK_KINDS = Object.freeze({
  boardRollback: 'board_rollback',
  agentStall: 'agent_stall',
  statusChange: 'status_change',
  agentTtl: 'agent_ttl',
  pushOverdue: 'push_overdue',
  pruneRun: 'prune_run',
  guardHit: 'guard_hit',
  tickError: 'tick_error',
});

/**
 * Причины автозакрытия зависшего замера. Отдельного вида события в O.2 нет: закрытие
 * замера пишется board_rollback с action='close' (тот же вид у reconcile осиротевших
 * замеров), причина - в payload.reason.
 */
export const AUTO_CLOSE_REASONS = Object.freeze({
  agentGone: 'auto:agent-gone',
  ttl: 'auto:ttl',
});

/** Дефолты O.6: release.blockRemindMin = 60, suspended.remindMin = 120. */
export const DEFAULT_SUSPENDED_REMIND_MIN = 120;
export const DEFAULT_RELEASE_BLOCK_REMIND_MIN = 60;
/** k5103: окно ротации журналов, если process-budget.json не задал journalKeepIterations. */
export const DEFAULT_JOURNAL_KEEP_ITERATIONS = 60;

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

/**
 * Явное переопределение rules_version для служебных контекстов (backup/restore): там
 * версия правил задаётся снаружи. По умолчанию - хэш эффективных настроек (§15.5).
 */
function rulesVersionOf(config, fallback) {
  const value = config?.rulesVersion;
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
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

/**
 * k5950: агенты с возобновляемой inactive-сессией DSH (config.recovery.resumable /
 * config.liveStatus.resumable). Их тик не считает мёртвыми: не пишет agent_fail,
 * не выводит в retired, не закрывает замер по TTL и не шлёт agent_stall/agent_ttl.
 */
function resumableOf(config) {
  const raw = config?.recovery?.resumable ?? config?.liveStatus?.resumable ?? [];
  return new Set(Array.isArray(raw) || raw instanceof Set ? raw : []);
}

/** Контекст одного тика: время, конфиг, общий журнал записей и дедупликация по окну. */
function createContext({ store, now, config }) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const nowMs = nowDate.getTime();
  if (Number.isNaN(nowMs)) throw new TypeError('tick.now: не разбирается как дата');
  const ts = nowDate.toISOString();
  // Настройки и эксперименты для атрибуции A/B (§15.5): репозиторий store или готовые значения.
  const settings = config?.settings ?? store.settings ?? {};
  const experiments = config?.experiments ?? store.settings?.experiments?.list?.() ?? [];
  const emitted = [];

  const emit = ({ kind, cardId = null, agent = null, payload = {} }) => {
    const attribution = attributionContext(settings, { experiments, cardId });
    const rulesVersion = rulesVersionOf(config, attribution.rulesVersion);
    const event = store.events.append({ kind, ts, cardId, agent, actor: 'system', ...attribution, rulesVersion, payload });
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
    resumable: resumableOf(config),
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
 * k5931: зависший агент (agents.stallMin) - событие agent_stall раз в окно порога.
 * Detection - handover.detectStalled: карточка running, нет событий/замера/файлов
 * worktree дольше порога; пауза/стоп и retired/dead не считаются зависанием.
 */
function checkStalls({ store, nowMs, config, emit, hasRecent }) {
  if (typeof store.agents?.listActive !== 'function' || typeof store.cards?.list !== 'function') return;
  const live = config?.liveStatus ?? {};
  const leaseFile = typeof live.leaseFile === 'string' && live.leaseFile
    ? live.leaseFile
    : (typeof config?.root === 'string' && config.root ? resolveLeaseFile(config.root) : null);
  const stalls = detectStalled({
    store,
    now: new Date(nowMs),
    settings: config?.settings ?? null,
    leases: Array.isArray(live.leases) ? live.leases : null,
    leaseFile,
  });
  const resumable = resumableOf(config);
  for (const stall of stalls) {
    if (resumable.has(stall.agent)) continue;
    if (hasRecent(TICK_KINDS.agentStall, stall.stallMin, (event) => event.agent === stall.agent && event.cardId === stall.cardId)) continue;
    emit({
      kind: TICK_KINDS.agentStall,
      cardId: stall.cardId,
      agent: stall.agent,
      payload: {
        agent: stall.agent,
        cardId: stall.cardId,
        stallMin: stall.stallMin,
        minutes: stall.minutes,
        lastActivityAt: stall.lastActivityAt,
        lastFileChangeAt: stall.lastFileChangeAt,
        worktree: stall.worktree,
        files: stall.files,
        reason: stall.reason,
      },
    });
  }
}

/** Агент мёртв по live-status: retired терминален, dead - до retire того же тика. */
const agentIsGone = (agent) => Boolean(agent)
  && (Boolean(agent.retiredAt) || agent.status === 'retired' || agent.status === 'dead');

/** Последняя активность: действие важнее контакта, у агента без записей - старт замера. */
function activityAtOf(agent, measurement) {
  const value = agent?.lastActionAt ?? agent?.lastSeenAt ?? measurement.startTs;
  const ms = Date.parse(String(value ?? ''));
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/**
 * Решение по одному открытому замеру или null.
 * agent-gone: агент мёртв, а активности нет дольше stalePingMin (окно прощения: мёртвый
 * агент мог оставить хвост в полёте); ttl: замер старше maxSessionMinutes и с тех пор
 * не продлевался активностью. finishTs - последняя активность, а не now: тик не раздувает факт.
 */
function autoCloseDecision({ agent, measurement, nowMs, stalePingMin, ttlMin }) {
  const activityAt = activityAtOf(agent, measurement);
  const idleMin = minutesSince(activityAt, nowMs);
  if (idleMin === null) return null;
  const startMs = Date.parse(measurement.startTs);
  const finishTs = Number.isFinite(startMs) && Date.parse(activityAt) < startMs ? measurement.startTs : activityAt;
  if (agentIsGone(agent) && idleMin > stalePingMin) return { reason: AUTO_CLOSE_REASONS.agentGone, finishTs };
  const ageMin = minutesSince(measurement.startTs, nowMs);
  if (ageMin !== null && ageMin >= ttlMin && idleMin >= ttlMin) return { reason: AUTO_CLOSE_REASONS.ttl, finishTs };
  return null;
}

/**
 * Зависшие замеры: закрыть замеры мёртвых агентов и пережившие TTL. Займ пула - это
 * открытый замер (pool_show считает занятость по ним), поэтому закрытие в том же тике
 * освобождает слот. Идемпотентность - состоянием: закрытый замер больше не открыт.
 */
function autoCloseMeasurements({ store, nowMs, config, emit }) {
  const stalePingMin = positiveOr(config?.agents?.stalePingMin, DEFAULT_STALE_PING_MIN);
  const ttlMin = maxSessionMinutes(config);
  const resumable = resumableOf(config);
  for (const measurement of openMeasurements(store)) {
    if (measurement.agent && resumable.has(measurement.agent)) continue;
    const agent = measurement.agent ? store.agents.get(measurement.agent) : null;
    const decision = autoCloseDecision({ agent, measurement, nowMs, stalePingMin, ttlMin });
    if (!decision) continue;
    const cardId = measurement.cardId && store.cards.get(measurement.cardId) ? measurement.cardId : null;
    const who = measurement.agent ?? 'без агента';
    store.transaction(() => {
      store.measurements.finish(measurement.id, { finishTs: decision.finishTs });
      emit({
        kind: TICK_KINDS.boardRollback,
        cardId,
        agent: measurement.agent,
        payload: {
          source: 'tick',
          detail: 'закрыт замер ' + measurement.id + ' (' + who + '): ' + decision.reason,
          measurementId: measurement.id,
          action: 'close',
          startTs: measurement.startTs,
          finishTs: decision.finishTs,
          reason: decision.reason,
        },
      });
    });
  }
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

/**
 * TTL считается только для открытых замеров (k5946): закрытый замер - работа сдана,
 * агент не «пережил сессию», а просто остался в реестре. Иначе тик после рестарта хоста
 * хоронит исторических агентов событием agent_ttl. Карточка в Done/Archive тоже не
 * повод: её замер закрывает шаг автозакрытия выше.
 */
function checkAgentTtl({ store, nowMs, config, emit, hasRecent }) {
  const maxMinutes = maxSessionMinutes(config);
  const closedIds = closedColumnIds(store);
  const resumable = resumableOf(config);
  const seen = new Set();
  for (const measurement of openMeasurements(store)) {
    const agent = measurement.agent ? store.agents.get(measurement.agent) : null;
    if (!agent || agent.retiredAt || resumable.has(agent.name) || seen.has(agent.name)) continue;
    const card = measurement.cardId ? store.cards.get(measurement.cardId) : null;
    if (card && isClosedCard(card, closedIds)) continue;
    seen.add(agent.name);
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

/**
 * Штатная ротация одного журнала через rotate-journal.mjs (k5103). Сначала dry-run --json:
 * чистый JSON плана (границы записей, имя архива и объёмы считает инструмент), затем --apply
 * с теми же аргументами. Два вызова, а не один: --apply --json печатает JSON вместе с
 * человекочитаемым хвостом.
 */
function rotateJournalCli({ root, file, keep }) {
  const args = bundleArgs('services/journal-rotation', ['--file', file, '--keep', String(keep)]);
  const run = (extra) => execFileSync(process.execPath, [...args, ...extra], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const plan = JSON.parse(run(['--json']));
  if (plan.changed) run(['--apply']);
  return plan;
}

/**
 * Настройки шага ротации - config.journalRotation:
 *   root   - каталог репозитория с журналами и scripts/ (обязателен; в работе - основной checkout,
 *            потому что журналы пишет agent-timer туда, а не в worktree);
 *   budget - содержимое process-budget.json (по умолчанию читается из <root>/scripts/);
 *   sizeKb - порт размера журнала в КБ (по умолчанию файловая система);
 *   rotate - порт штатной ротации (по умолчанию rotate-journal.mjs).
 * Журналы берутся из journalKb бюджета: потолок - и есть триггер ротации.
 * null - шаг не настроен и молчит: без root тик файлы по своему усмотрению не трогает.
 */
function journalRotationSettings(config) {
  const rotation = config?.journalRotation;
  if (!rotation) return null;
  const root = typeof rotation.root === 'string' && rotation.root.trim() ? path.resolve(rotation.root) : '';
  if (!root) throw new Error('journalRotation.root: каталог репозитория обязателен');
  const budget = rotation.budget ?? JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'process-budget.json'), 'utf8'));
  const caps = budget?.journalKb && typeof budget.journalKb === 'object' ? budget.journalKb : {};
  const journals = Object.entries(caps)
    .map(([file, kb]) => ({ file, budgetKb: Number(kb) }))
    .filter(({ budgetKb }) => Number.isFinite(budgetKb));
  if (!journals.length) return null;
  return {
    root,
    journals,
    keep: positiveOr(budget.journalKeepIterations, DEFAULT_JOURNAL_KEEP_ITERATIONS),
    sizeKb: typeof rotation.sizeKb === 'function' ? rotation.sizeKb : (file) => fs.statSync(path.join(root, file)).size / 1024,
    rotate: typeof rotation.rotate === 'function' ? rotation.rotate : (file, keep) => rotateJournalCli({ root, file, keep }),
  };
}

/**
 * Пропуск ротации на время итерации (k5103): граница окна могла бы разрезать запись.
 * Причина пишется один раз на замер, а не каждый тик: guard_hit из O.2 - правило бюджета
 * сработало, починка отложена (card_id у него допустим null).
 */
function emitRotationSkip({ store, emit, open, journals }) {
  const since = open.map((measurement) => measurement.startTs).sort()[0];
  const recorded = store.events
    .list({ kind: TICK_KINDS.guardHit, since, limit: JOURNAL_SCAN_LIMIT })
    .some((event) => event.payload?.rule === 'journal_budget' && event.payload?.reason === 'open_measurement');
  if (recorded) return;
  const [measurement] = open;
  emit({
    kind: TICK_KINDS.guardHit,
    cardId: measurement.cardId ?? null,
    agent: measurement.agent ?? null,
    payload: {
      rule: 'journal_budget',
      reason: 'open_measurement',
      measurementId: measurement.id,
      files: journals.map((journal) => journal.file),
      detail: 'ротация журналов отложена: идёт итерация (открытый замер ' + measurement.id + ')',
    },
  });
}

/**
 * Один журнал: сверх потолка - ротация и prune_run (сколько записей и куда перенесено);
 * ошибка журнала - tick_error с файлом, остальные журналы шаг продолжает.
 */
function rotateOneJournal({ journal, rotation, emit }) {
  try {
    const beforeKb = Number(rotation.sizeKb(journal.file));
    if (!Number.isFinite(beforeKb) || beforeKb <= journal.budgetKb) return;
    const plan = rotation.rotate(journal.file, rotation.keep) ?? {};
    if (plan.changed === false) return;
    emit({
      kind: TICK_KINDS.pruneRun,
      payload: {
        file: journal.file,
        keep: rotation.keep,
        removedRows: Number.isInteger(plan.moved?.count) ? plan.moved.count : 0,
        path: plan.archive ?? null,
        sizeBytesBefore: Math.round(beforeKb * 1024),
        sizeBytesAfter: Number.isFinite(plan.liveBytes) ? plan.liveBytes : null,
      },
    });
  } catch (error) {
    emit({
      kind: TICK_KINDS.tickError,
      payload: {
        step: 'rotate_journals',
        file: journal.file,
        message: error instanceof Error ? error.message : String(error),
      },
    });
  }
}

/**
 * k5103: журналы процесса - ротация по бюджету (process-budget.json → journalKb),
 * окно - journalKeepIterations. Пока идёт итерация (открытый замер), шаг пропускает
 * ротацию с причиной: резать журнал в середине записи нельзя.
 */
function rotateJournals({ store, config, emit }) {
  const rotation = journalRotationSettings(config);
  if (!rotation) return;
  const open = openMeasurements(store);
  if (open.length) {
    emitRotationSkip({ store, emit, open, journals: rotation.journals });
    return;
  }
  for (const journal of rotation.journals) rotateOneJournal({ journal, rotation, emit });
}

/**
 * k5893: авто-наблюдения сигналов из журнала событий. Сбор не чаще раза в час
 * (collectSignalsOnce): наблюдения и кандидаты пишутся в свои таблицы, событий тик
 * не добавляет, поэтому журнал не засоряется. Ошибка сбора - обычный tick_error.
 */
function collectSignalObservations({ store, nowMs }) {
  if (typeof store.signals?.hasRun !== 'function') return;
  collectSignalsOnce({ store, now: new Date(nowMs) });
}

/**
 * k5895: замер эффекта продолжается у включённых; нет эффекта за окно -> правило в архив,
 * бюджет освобождается. Смотрим только записи с includedAt (включённые бюджетным механизмом).
 */
function archiveStaleInjectRules({ store, nowMs }) {
  if (!store.injects?.list) return;
  const raw = store.settings?.get?.('inject.effectWindowDays', undefined);
  const windowDays = Number.isFinite(Number(raw)) && Number(raw) > 0 ? Number(raw) : 14;
  archiveStaleInjects(store, { now: new Date(nowMs), windowDays });

}

/**
 * k5894: жизненный цикл улучшения (§15.6) - открыть кандидатов из свежих сигналов,
 * оценить истёкшие окна эффекта, архивировать мёртвое. Шаг идемпотентен по состоянию:
 * события решений пишет сервис, тик их не дублирует.
 */
function sweepImprovementCandidates({ store, nowMs }) {
  if (typeof store.improvements?.list !== 'function' || typeof store.signals?.listCandidates !== 'function') return;
  sweepImprovements({ store, now: new Date(nowMs) });

}

/**
 * k5935: история сбоев/проб доступности моделей хранится 60 дней. Шаг тихий (событий
 * не пишет); фоновая проба запускается из тикового цикла плагина (index.js), а не тут,
 * потому что она асинхронная и ходит к провайдеру.
 */
function pruneModelAvailabilityHistory({ store, nowMs }) {
  if (typeof store.modelAvailability?.prune !== 'function') return;
  store.modelAvailability.prune({ now: new Date(nowMs), days: 60 });
}

/**
 * k5970: автоматическое закрытие итераций Done-карточек из фактов (замеры, test_run,
 * git-объём) - без ручного вызова iteration_close агентом. Шаг согласован только явным
 * config.autoIteration.enabled:true: на каждую карточку он синхронно запускает git-скан,
 * metrics-report и полный guard, поэтому по умолчанию не должен блокировать тик.
 * config.autoIteration = { enabled:true, guard, scan, dryRun, limit } - порты для тестов
 * и выключатель. Ошибка шага изолируется общим циклом тика (tick_error).
 */
function autoCloseDoneIterations({ store, config, nowMs }) {
  const options = config?.autoIteration ?? {};
  if (options.enabled !== true) return;
  const root = options.root ?? config?.root ?? projectRootOfStore(store);
  if (!root) return;
  // Событие iteration_closed по каждой закрытой карточке пишет сам closeIteration;
  // тик только запускает шаг. Красный guard откатывает записи - повтор на следующем тике.
  autoCloseIterations({
    store,
    root,
    guard: options.guard,
    scan: options.scan,
    dryRun: options.dryRun === true,
    limit: options.limit,
    now: new Date(nowMs),
  });
}

/**
 * k6003: пинг доски и пула оркестратору. Всё состояние (настройки, доска, пул) - из store;
 * единственный внешний порт - config.boardPing.deliver (followup корневого агента) и
 * необязательная ёмкость дерева субагентов. Ошибка доставки - обычный tick_error.
 */
function boardPing({ store, nowMs, config }) {
  const port = config?.boardPing ?? {};
  runBoardPing({
    store,
    now: new Date(nowMs),
    deliver: typeof port.deliver === 'function' ? port.deliver : null,
    subagentCapacity: port.subagentCapacity ?? null,
  });
}

/** Проверки тика в порядке событий: имя нужно для tick_error. */
export const TICK_CHECKS = Object.freeze([
  ['reconcile_board', reconcileBoard],
  ['reconcile_measurements', reconcileMeasurements],
  ['live_status', checkLiveStatus],
  ['stall_detect', checkStalls],
  ['auto_close_measurements', autoCloseMeasurements],
  ['agent_ttl', checkAgentTtl],
  ['push_tail', checkPushTail],
  ['suspended_remind', checkSuspendedReminders],
  ['board_ping', boardPing],
  ['rotate_journals', rotateJournals],
  ['collect_signals', collectSignalObservations],
  ['inject_effect', archiveStaleInjectRules],

  ['sweep_improvements', sweepImprovementCandidates],
  ['prune_model_availability', pruneModelAvailabilityHistory],
  ['auto_close_iterations', autoCloseDoneIterations],

  ['guard', checkGuard],
]);

/**
 * Один проход тика.
 *
 * @param {{store: object, now?: Date|string, config?: object}} params
 *   store - репозитории openStore; config - настройки процесса (agents.maxSessionMinutes,
 *   agents.stalePingMin, gates.unpushedMainMinutes, suspended.remindMin, release.blockRemindMin,
 *   settings/experiments для атрибуции A/B (по умолчанию store), rulesVersion - явное
 *   переопределение для служебных контекстов, git-снимок, liveStatus: leases/leaseFile,
 *   sessions, sendPing, eventLimit, journalRotation: root/budget/порты ротации журналов).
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
