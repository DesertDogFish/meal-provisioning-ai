/**
 * metric_show / log_tail: числа из store за окно и хвост журнала (App K, §14, O.2).
 *
 * Слой не пишет SQL: агрегаты собираются из репозиториев store (cards, events,
 * measurements), хвост журнала отдаёт events.tail (курсор по id, фильтры kind/cardId).
 * Инструменты read-only: событий не пишут, actor проверяется по реестру акторов O.2.
 *
 * scripts/lib/metrics/queries.mjs не переиспользуется: он работает по сырому
 * соединению SQLite (db.prepare), а store наружу соединение не отдаёт - общий код
 * возможен только после агрегатного метода в store.
 */
import { EVENT_ACTORS } from '../store/events.mjs';
import { workMinutes } from '../measurement-segments.mjs';
import { computeSignals, improvementCandidates, previousWindowStart } from '../process/metrics/signals.mjs';

/** Окно metric_show по умолчанию: последние 30 дней до момента вызова. */
export const DEFAULT_WINDOW_DAYS = 30;
/** Размер страницы log_tail по умолчанию - как у events.tail. */
export const DEFAULT_TAIL_LIMIT = 100;
/**
 * Имена агрегатов metric_show: фильтр metrics выбирает их, ответ повторяет имена
 * группами (cards.byColumn -> metrics.cards.byColumn).
 */
export const AGGREGATES = Object.freeze([
  'cards.byColumn',
  'cards.byStatus',
  'events.byKind',
  'signals',
  'measurements.count',
  'measurements.totalMin',
]);

export const ERROR_CODES = Object.freeze({
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  CONFIG: 'CONFIG',
});

export class MetricToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'MetricToolError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new MetricToolError(code, message);
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Необязательная непустая строка: null/undefined - «не задано». */
const optionalText = (value, name) => {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || !value.trim()) {
    fail(ERROR_CODES.INVALID_ARGUMENT, name + ': непустая строка обязательна');
  }
  return value.trim();
};

/** Необязательная дата ISO-8601 -> миллисекунды (null - «не задано»). */
const optionalTime = (value, name) => {
  if (value === null || value === undefined) return null;
  const ms = typeof value === 'string' && value.trim() ? Date.parse(value) : NaN;
  if (!Number.isFinite(ms)) {
    fail(ERROR_CODES.INVALID_ARGUMENT, name + ': дата ISO-8601 обязательна, получено «' + String(value) + '»');
  }
  return ms;
};

/** Необязательный boolean (null/undefined - «не задано»). */
const optionalBoolean = (value, name) => {
  if (value === null || value === undefined) return false;
  if (typeof value !== 'boolean') fail(ERROR_CODES.INVALID_ARGUMENT, name + ': true или false обязательно');
  return value;
};

/** Необязательное целое >= min (null - «не задано»). */
const optionalInteger = (value, name, min) => {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || value < min) {
    fail(ERROR_CODES.INVALID_ARGUMENT, name + ': целое число >= ' + min + ' обязательно');
  }
  return value;
};

/**
 * Окно запроса: явные from/to, иначе последние DEFAULT_WINDOW_DAYS дней до now.
 * Границы включительные и нормализуются в ISO-8601: ответ говорит ровно то,
 * по какому диапазону посчитаны числа.
 */
function windowOf({ from, to }) {
  const fromMs = optionalTime(from, 'metric_show.from');
  const toMs = optionalTime(to, 'metric_show.to');
  const end = toMs ?? Date.now();
  const start = fromMs ?? end - DEFAULT_WINDOW_DAYS * 86400000;
  if (start > end) fail(ERROR_CODES.INVALID_ARGUMENT, 'metric_show: from не может быть позже to');
  return { fromMs: start, toMs: end, from: new Date(start).toISOString(), to: new Date(end).toISOString() };
}

/** Выбранные агрегаты: опущенный или пустой фильтр - все, неизвестное имя - ошибка. */
function selectedAggregates(metrics) {
  if (metrics === null || metrics === undefined || (Array.isArray(metrics) && metrics.length === 0)) {
    return new Set(AGGREGATES);
  }
  if (!Array.isArray(metrics)) {
    fail(ERROR_CODES.INVALID_ARGUMENT, 'metric_show.metrics: массив имён агрегатов');
  }
  const selected = new Set();
  for (const name of metrics) {
    if (typeof name !== 'string' || !AGGREGATES.includes(name)) {
      fail(ERROR_CODES.INVALID_ARGUMENT,
        'metric_show.metrics: неизвестный агрегат «' + String(name) + '» (есть: ' + AGGREGATES.join(', ') + ')');
    }
    selected.add(name);
  }
  return selected;
}

/** Время записи внутри окна (включительно); неразобранное время в окно не попадает. */
const inWindow = (ts, fromMs, toMs) => {
  const ms = Date.parse(ts);
  return Number.isFinite(ms) && ms >= fromMs && ms <= toMs;
};

/** Ключ -> число вхождений. */
function countBy(items, keyOf) {
  const counts = new Map();
  for (const item of items) {
    const key = keyOf(item);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/** Распределение ответа: нули не выводятся, ключи по алфавиту - ответ не зависит от порядка чтения. */
const toDistribution = (counts) => Object.fromEntries(
  [...counts.entries()].filter(([, count]) => count > 0).sort(([a], [b]) => a.localeCompare(b)),
);

/** Минуты замера; открытый и битый замер минут не дают (финиш неизвестен), но в count входят. */
function minutesOf(measurement) {
  const start = Date.parse(measurement.startTs);
  const finish = measurement.finishTs === null ? NaN : Date.parse(measurement.finishTs);
  if (!Number.isFinite(start) || !Number.isFinite(finish) || finish < start) return 0;
  // k5930: минуты работы - сумма сегментов; паузы между запусками не входят.
  return workMinutes(measurement, measurement.finishTs);
}

const round1 = (value) => Math.round(value * 10) / 10;

/**
 * Потолок выборки замеров окна: measurements.list не отдаёт count и не имеет курсора,
 * а дефолтная страница - 100 строк. Миллион - потолок выборки, а не бизнес-лимит;
 * настоящий count в store - отдельный follow-up.
 */
const WINDOW_ROWS_LIMIT = 1_000_000;

/**
 * Инструменты метрик и журнала над одним хранилищем.
 *
 * @param {{store: object, actor?: 'user'|'lead'|'agent'|'system'}} params
 *   store - результат openStore; actor - кто вызывает (§16.1, реестр O.2).
 *   Инструменты read-only, поэтому actor ничего не разрешает сверх чтения, но
 *   проверяется: неизвестный актор - ошибка вызова, а не тихий дефолт.
 */
export function createMetricTools({ store, actor = 'lead' } = {}) {
  if (!store || typeof store.cards?.list !== 'function' || typeof store.events?.list !== 'function'
    || typeof store.events?.tail !== 'function' || typeof store.measurements?.list !== 'function') {
    throw new MetricToolError(ERROR_CODES.CONFIG,
      'createMetricTools.store: нужен открытый store (cards, events, measurements)');
  }
  if (!EVENT_ACTORS.includes(actor)) {
    throw new MetricToolError(ERROR_CODES.INVALID_ARGUMENT,
      'createMetricTools.actor: один из ' + EVENT_ACTORS.join(', '));
  }

  /**
   * metric_show: агрегаты окна. Карточки входят в окно по createdAt (колонка и статус -
   * текущие), события - по ts, замеры - по startTs. Фильтр metrics выбирает агрегаты
   * по имени из AGGREGATES; пустой фильтр - все.
   */
  const metricShow = (args = {}) => {
    if (!isPlainObject(args)) fail(ERROR_CODES.INVALID_ARGUMENT, 'metric_show: аргументы - объект');
    const window = windowOf(args);
    const selected = selectedAggregates(args.metrics);
    const metrics = {};

    const cardNames = ['cards.byColumn', 'cards.byStatus'].filter((name) => selected.has(name));
    if (cardNames.length) {
      const cards = store.cards.list().filter((card) => inWindow(card.createdAt, window.fromMs, window.toMs));
      metrics.cards = {};
      if (selected.has('cards.byColumn')) {
        metrics.cards.byColumn = toDistribution(countBy(cards, (card) => card.columnId));
      }
      if (selected.has('cards.byStatus')) {
        metrics.cards.byStatus = toDistribution(countBy(cards, (card) => card.status));
      }
    }

    const needSignals = selected.has('signals');
    if (selected.has('events.byKind') || needSignals) {
      // Окно сигналов начинается раньше: тренд сравнивает с предыдущим окном той же длины.
      const previousSince = needSignals ? previousWindowStart(window.from, window.to) : null;
      // afterId: 0 снимает дефолтную страницу list (100 событий): окно читается целиком.
      const events = store.events.list({ since: previousSince ?? window.from, until: window.to, afterId: 0 });
      if (selected.has('events.byKind')) {
        const current = events.filter((event) => inWindow(event.ts, window.fromMs, window.toMs));
        metrics.events = { byKind: toDistribution(countBy(current, (event) => event.kind)) };
      }
      // k5893: сигналы - только чтение: числа окна из событий и открытые кандидаты store.
      if (needSignals) {
        const signals = computeSignals(events, { since: window.from, until: window.to, previousSince });
        metrics.signals = {
          list: signals,
          suggested: improvementCandidates(signals),
          candidates: typeof store.signals?.listCandidates === 'function'
            ? store.signals.listCandidates({ status: 'open', limit: 20 })
            : [],
        };
      }
    }

    if (selected.has('measurements.count') || selected.has('measurements.totalMin')) {
      const rows = store.measurements.list({ since: window.from, until: window.to, limit: WINDOW_ROWS_LIMIT });
      metrics.measurements = {};
      if (selected.has('measurements.count')) metrics.measurements.count = rows.length;
      if (selected.has('measurements.totalMin')) {
        metrics.measurements.totalMin = round1(rows.reduce((sum, row) => sum + minutesOf(row), 0));
      }
    }

    return { ok: true, window: { from: window.from, to: window.to }, metrics };
  };

  /**
   * log_tail: страница журнала. since - вперёд от курсора (id последнего применённого
   * события), latest - последняя страница журнала, before - страница старее id.
   * kind, card и actor - точное совпадение. cursor - id последнего события страницы
   * (для live since), oldest - id первого (курсор «старее»), hasMore - есть ли ещё
   * страницы в ту же сторону. Пустая страница не откатывает курсор.
   */
  const logTail = (args = {}) => {
    if (!isPlainObject(args)) fail(ERROR_CODES.INVALID_ARGUMENT, 'log_tail: аргументы - объект');
    const kind = optionalText(args.kind, 'log_tail.kind');
    const card = optionalText(args.card, 'log_tail.card');
    const actor = optionalText(args.actor, 'log_tail.actor');
    const since = optionalInteger(args.since, 'log_tail.since', 0);
    const before = optionalInteger(args.before, 'log_tail.before', 1);
    const latest = optionalBoolean(args.latest, 'log_tail.latest');
    const limit = optionalInteger(args.limit, 'log_tail.limit', 1);
    if (latest && before !== null) fail(ERROR_CODES.INVALID_ARGUMENT, 'log_tail: latest и before взаимоисключающие');
    const page = store.events.tail({
      since: since ?? 0,
      limit: limit ?? DEFAULT_TAIL_LIMIT,
      ...(before === null ? {} : { before }),
      ...(latest ? { latest } : {}),
      ...(kind === null ? {} : { kind }),
      ...(actor === null ? {} : { actor }),
      ...(card === null ? {} : { cardId: card }),
    });
    return { ok: true, events: page.events, cursor: page.cursor, oldest: page.oldest, hasMore: page.hasMore };
  };

  return Object.freeze({ metricShow, logTail });
}
