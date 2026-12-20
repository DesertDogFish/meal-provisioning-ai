// k6003: пинг доски - короткое сообщение оркестратору, что ждёт обработки и сколько
// слотов пула свободно.
//
// Раз в everyTicks тиков (по умолчанию каждый 5-й при интервале 60 с) сервис считает
// сводку доски и пула и отдаёт её через порт доставки (в плагине - agent.followup
// корневого агента). Тик остаётся дешёвым: только store, без git и инфраструктуры.
//
// Политика шума: при quietWhenUnchanged пинг идёт, когда есть что делать (карточки
// ждут и слоты свободны), числа изменились с прошлого пинга или прошёл heartbeatMin
// минут (напоминание при простое). quietWhenUnchanged=false - строго каждый
// everyTicks-й тик.
//
// Ритм (счётчик тиков, время и подпись прошлого пинга) хранится рядом с БД в
// board-ping.json, а не в settings: настройка входит в хэш rules_version каждого
// события, и счётчик, меняющийся каждый тик, обесценил бы версию правил. Файл общий
// на store: несколько одновременных сессий проекта двигают один счётчик (в одном
// процессе проходы тика последовательны, поэтому пинг не дублируется).
import fs from 'node:fs';
import path from 'node:path';

import { closedColumnIds, isClosedCard } from '../card-closure.mjs';
import { availabilityForModel } from '../process/model-availability.mjs';
import { busyAgents, modelShort, normalizePool } from './spawn.mjs';

/** Дефолты пинга доски: включён, каждый 5-й тик, дедуп простоя и heartbeat 30 мин. */
export const BOARD_PING_DEFAULTS = Object.freeze({
  enabled: true,
  everyTicks: 5,
  quietWhenUnchanged: true,
  heartbeatMin: 30,
});

/** Файл ритма рядом с orchestrator.db: общий для всех сессий и worktree проекта. */
export const BOARD_PING_STATE_FILE = 'board-ping.json';

/** Ключи реестра settings, которые читает пинг (описания - в экране настроек). */
export const BOARD_PING_SETTING_KEYS = Object.freeze({
  enabled: 'boardPing.enabled',
  everyTicks: 'boardPing.everyTicks',
  quietWhenUnchanged: 'boardPing.quietWhenUnchanged',
  heartbeatMin: 'boardPing.heartbeatMin',
});

/** Потолок выборки открытых замеров: открытых строк не больше, чем живых агентов. */
const OPEN_MEASUREMENTS_LIMIT = 1_000_000;

/** Смысл колонки доски: id колонки важнее заголовка, сравнение - нормализованное. */
const COLUMN_ALIASES = Object.freeze({
  triage: ['triage', 'триаж'],
  todo: ['todo', 'backlog', 'к выполнению'],
  inProgress: ['in progress', 'doing', 'в работе'],
  review: ['review', 'ревью'],
  testing: ['testing', 'тестирование'],
  preRelease: ['pre release', 'prerelease', 'предрелиз'],
});

/** Колонки, карточки которых ждут решения оркестратора: считаются целиком. */
const DECISION_ALIASES = Object.freeze(['review', 'testing', 'preRelease']);

/** Статусы карточки в Todo, которые ещё ждут обработки (blocked/suspended - нет). */
const TODO_WAITING_STATUSES = Object.freeze(['waiting', 'running']);

/** Статусы агента, при которых замер-владелец не живой. */
const DEAD_AGENT_STATUSES = Object.freeze(['stale', 'dead', 'retired']);

const DEFAULT_STATE = Object.freeze({ ticks: 0, lastPingAt: null, lastSignature: null });

/** Ритм in-memory store (без файла БД) живёт в памяти процесса до перезапуска. */
const memoryStates = new WeakMap();

const normalize = (value) => String(value ?? '').toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Значение настройки с дефолтом: битое или отсутствующее не выключает пинг молча. */
function settingOf(settings, key, fallback) {
  try {
    const value = settings?.get?.(key, fallback);
    return value === null || value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function positiveInt(value, fallback) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}

function nonNegativeInt(value, fallback) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : fallback;
}

/**
 * Настройки пинга из store: четыре ключа реестра §6.6 с дефолтами BOARD_PING_DEFAULTS.
 * @param {{ get?: (key: string, fallback?: unknown) => unknown }} settings - store.settings или его подобие.
 */
export function boardPingSettings(settings) {
  const { enabled, everyTicks, quietWhenUnchanged, heartbeatMin } = BOARD_PING_SETTING_KEYS;
  const enabledRaw = settingOf(settings, enabled, BOARD_PING_DEFAULTS.enabled);
  const quietRaw = settingOf(settings, quietWhenUnchanged, BOARD_PING_DEFAULTS.quietWhenUnchanged);
  return {
    enabled: enabledRaw !== false,
    everyTicks: positiveInt(settingOf(settings, everyTicks, BOARD_PING_DEFAULTS.everyTicks), BOARD_PING_DEFAULTS.everyTicks),
    quietWhenUnchanged: quietRaw !== false,
    heartbeatMin: nonNegativeInt(settingOf(settings, heartbeatMin, BOARD_PING_DEFAULTS.heartbeatMin), BOARD_PING_DEFAULTS.heartbeatMin),
  };
}

/** Карта id колонки -> смысл (triage/todo/inProgress/review/testing/preRelease). */
function columnRoles(columns) {
  const roles = new Map();
  for (const [role, aliases] of Object.entries(COLUMN_ALIASES)) {
    const byId = columns.find((column) => aliases.includes(normalize(column.id)));
    const column = byId ?? columns.find((entry) => aliases.includes(normalize(entry.title)));
    if (column) roles.set(column.id, role);
  }
  return roles;
}

/** Открытые замеры по карточкам: у одной карточки может быть несколько строк-дублей. */
function openMeasurementsByCard(store) {
  const map = new Map();
  if (typeof store.measurements?.list !== 'function') return map;
  for (const measurement of store.measurements.list({ open: true, limit: OPEN_MEASUREMENTS_LIMIT })) {
    if (!measurement.cardId) continue;
    const bucket = map.get(measurement.cardId);
    if (bucket) bucket.push(measurement);
    else map.set(measurement.cardId, [measurement]);
  }
  return map;
}

/** Живой ли владелец замера: строка агента есть, он не ушедший и не stale/dead. */
function liveOwner(store, measurement) {
  const name = measurement?.agent;
  if (!name) return false;
  const agent = store.agents?.get?.(name);
  if (!agent || agent.retiredAt) return false;
  return !DEAD_AGENT_STATUSES.includes(agent.status);
}

/**
 * Карточка In Progress с проблемой: упала, нет открытого замера или замер без живого владельца.
 * suspended/blocked - осознанно припаркованы, это не проблема агента.
 */
function inProgressProblem(store, card, openMeasurements) {
  if (card.status === 'failed') return true;
  if (card.status === 'suspended' || card.status === 'blocked') return false;
  if (!openMeasurements.length) return true;
  return !openMeasurements.some((measurement) => liveOwner(store, measurement));
}

/** Занятость по моделям: агенты с открытым замером, живым heartbeat или running-карточкой. */
function busyByModel(store, now) {
  const busy = new Map();
  for (const agent of busyAgents(store, { now })) {
    const model = typeof agent?.model === 'string' ? agent.model.trim() : '';
    if (model) busy.set(model, (busy.get(model) ?? 0) + 1);
  }
  return busy;
}

/** Свободные места в дереве субагентов: {running, limit} от сервиса или null, если не отдан. */
function subagentFree(capacity) {
  if (!capacity || typeof capacity !== 'object') return null;
  const running = Number(capacity.running);
  const limit = Number(capacity.limit);
  if (!Number.isFinite(running) || !Number.isFinite(limit)) return null;
  return Math.max(0, limit - running);
}

/**
 * Сводка пула: свободные слоты только у доступных моделей, cooldown - отдельным списком.
 * Модель в cooldown не даёт слота, иначе пинг обещал бы слот, который не запустится.
 */
export function summarizePool(store, { now = new Date(), subagentCapacity = null } = {}) {
  const raw = store.settings?.get?.('pool.models', []);
  const models = normalizePool(Array.isArray(raw) ? raw : []);
  const busy = busyByModel(store, now);
  const rows = models.map((entry) => {
    const availability = availabilityForModel({ store, model: entry.model, now });
    const available = availability?.available !== false;
    // k5947: count 0 - модель выключена; maxWorkers ограничивает кодеров сверх count.
    const capacity = entry.count === 0 ? 0 : Math.min(entry.count, entry.maxWorkers);
    const busyCount = busy.get(entry.model) ?? 0;
    return {
      model: entry.model,
      short: modelShort(entry.model),
      capacity,
      busy: busyCount,
      free: available ? Math.max(0, capacity - busyCount) : 0,
      available,
      cooldownUntil: availability?.until ?? null,
      cooldownReason: availability?.reason ?? '',
    };
  });
  const poolFree = rows.reduce((sum, row) => sum + row.free, 0);
  const subFree = subagentFree(subagentCapacity);
  return {
    free: subFree === null ? poolFree : Math.min(poolFree, subFree),
    poolFree,
    subFree,
    models: rows,
    cooldown: rows.filter((row) => !row.available).map(({ model, short, capacity }) => ({ model, short, slots: capacity })),
  };
}

/**
 * Сводка доски и пула для пинга: разбивка по колонкам, очередь ожидания и слоты.
 *
 * Считаем: Triage (все), Todo (waiting/running, не blocked/suspended), Review/Testing/
 * Pre-release (ждут решения), In Progress (все + внимание: агент stale/dead/retired,
 * нет живого замер-владельца или карточка failed). Дети эпиков - обычные карточки.
 *
 * @param {object} store - открытый store (columns, cards, agents, measurements, settings, modelAvailability).
 * @param {{ now?: Date, subagentCapacity?: {running: number, limit: number}|null }} [options]
 */
export function summarizeBoard(store, { now = new Date(), subagentCapacity = null } = {}) {
  if (!store || typeof store.cards?.list !== 'function' || typeof store.columns?.list !== 'function') {
    throw new TypeError('summarizeBoard.store: нужен открытый store (columns, cards)');
  }
  const columns = store.columns.list();
  const roles = columnRoles(columns);
  const closedIds = closedColumnIds(store);
  const openByCard = openMeasurementsByCard(store);
  const counts = { triage: 0, todo: 0, review: 0, testing: 0, preRelease: 0, inProgress: 0, attention: 0 };
  for (const card of store.cards.list()) {
    if (isClosedCard(card, closedIds)) continue;
    const role = roles.get(card.columnId) ?? null;
    if (role === 'triage') counts.triage += 1;
    else if (role === 'todo') {
      if (TODO_WAITING_STATUSES.includes(card.status)) counts.todo += 1;
    } else if (DECISION_ALIASES.includes(role)) {
      counts[role] += 1;
    } else if (role === 'inProgress') {
      counts.inProgress += 1;
      if (inProgressProblem(store, card, openByCard.get(card.id) ?? [])) counts.attention += 1;
    }
  }
  const waiting = counts.triage + counts.todo + counts.review + counts.testing + counts.preRelease + counts.attention;
  const pool = summarizePool(store, { now, subagentCapacity });
  return { columns: counts, waiting, pool };
}

/** Подпись чисел сводки: смена колонок, свободных слотов или cooldown - повод пинга. */
export function signatureOf(summary) {
  return JSON.stringify({
    columns: summary.columns,
    free: summary.pool.free,
    cooldown: summary.pool.cooldown.map((row) => row.model).sort(),
  });
}

/**
 * Решение о пинге на границе everyTicks (чистая функция, состояние не пишет).
 * work - есть карточки и слоты; changed - подпись отличается; heartbeat - пора напомнить.
 * quietWhenUnchanged: work || changed || heartbeat, иначе всегда.
 */
export function pingDecision({ summary, state = DEFAULT_STATE, settings = BOARD_PING_DEFAULTS, now = new Date() } = {}) {
  const signature = signatureOf(summary);
  if (settings.quietWhenUnchanged === false) return { shouldPing: true, signature, reason: 'always' };
  const work = summary.waiting > 0 && summary.pool.free > 0;
  const changed = state.lastSignature !== signature;
  const lastMs = Date.parse(String(state.lastPingAt ?? ''));
  const heartbeatMs = Math.max(0, Number(settings.heartbeatMin) || 0) * 60000;
  const heartbeat = !Number.isFinite(lastMs) || now.getTime() - lastMs >= heartbeatMs;
  const reason = work ? 'work' : changed ? 'changed' : heartbeat ? 'heartbeat' : null;
  return { shouldPing: reason !== null, signature, reason };
}

/** Текст пинга: разбивка по колонкам, слоты пула, cooldown и просьба ответить строкой. */
export function formatPing(summary) {
  const counts = summary.columns;
  const pool = summary.pool;
  const parts = [
    'Triage ' + counts.triage,
    'Todo ' + counts.todo,
    'Review ' + counts.review,
    'Testing ' + counts.testing,
    'Pre-release ' + counts.preRelease,
    'In Progress ' + counts.inProgress + ' (внимание ' + counts.attention + ')',
  ];
  let text = '[доска] ждут обработки: ' + parts.join(' · ');
  text += ' · свободно слотов пула: ' + pool.free + (pool.subFree === null ? '' : ' (sub ' + pool.subFree + ')');
  if (pool.cooldown.length) text += ' · в cooldown: ' + pool.cooldown.map((row) => row.short + ' ' + row.slots).join(', ');
  return text + '. Проверь доску и запусти воркеров; если делать нечего - ответь одной строкой.';
}

/** Файл ритма рядом с БД; null - store без файла (in-memory: ритм в памяти процесса). */
export function boardPingStatePath(store) {
  const file = typeof store?.file === 'string' ? store.file : '';
  if (!file || file === ':memory:') return null;
  return path.join(path.dirname(file), BOARD_PING_STATE_FILE);
}

/** Состояние ритма из файла: битый файл не выключает пинг, а начинает ритм заново. */
function readState(store) {
  const file = boardPingStatePath(store);
  if (!file) return { ...(memoryStates.get(store) ?? DEFAULT_STATE) };
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      ticks: Number.isInteger(raw?.ticks) && raw.ticks >= 0 ? raw.ticks : 0,
      lastPingAt: typeof raw?.lastPingAt === 'string' && raw.lastPingAt ? raw.lastPingAt : null,
      lastSignature: typeof raw?.lastSignature === 'string' ? raw.lastSignature : null,
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

/** Атомарная запись ритма (tmp + rename): читатель не увидит половину JSON. */
function writeState(store, state) {
  const file = boardPingStatePath(store);
  if (!file) {
    memoryStates.set(store, state);
    return;
  }
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}

/**
 * Один шаг пинга из тика: счётчик тиков, на границе everyTicks - сводка, решение и доставка.
 *
 * @param {{ store: object, now?: Date|string, deliver?: ((text: string) => boolean|void)|null,
 *   subagentCapacity?: {running: number, limit: number}|null }} params
 *   deliver - порт доставки (followup корневого агента); вернул false - пинг не считается доставленным.
 * @returns {{text: string, summary: object, reason: string}|null} отправленный пинг или null.
 */
export function runBoardPing({ store, now = new Date(), deliver = null, subagentCapacity = null } = {}) {
  if (!store) throw new TypeError('boardPing.store: хранилище обязательно');
  const at = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(at.getTime())) throw new TypeError('boardPing.now: не разбирается как дата');
  const settings = boardPingSettings(store.settings);
  if (!settings.enabled) return null;
  const state = readState(store);
  const ticks = state.ticks + 1;
  if (ticks % settings.everyTicks !== 0) {
    writeState(store, { ...state, ticks });
    return null;
  }
  const summary = summarizeBoard(store, { now: at, subagentCapacity });
  const decision = pingDecision({ summary, state, settings, now: at });
  if (!decision.shouldPing || typeof deliver !== 'function') {
    writeState(store, { ...state, ticks });
    return null;
  }
  const text = formatPing(summary);
  // Счётчик фиксируем до доставки: сбой followup не должен съедать тик молча.
  writeState(store, { ...state, ticks });
  const delivered = deliver(text) !== false;
  if (!delivered) return null;
  writeState(store, { ticks, lastPingAt: at.toISOString(), lastSignature: decision.signature });
  return { text, summary, reason: decision.reason };
}