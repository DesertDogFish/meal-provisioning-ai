// k5893: сигналы процесса - авто-наблюдения с числами из журнала событий store
// (§14.1 «Метрики», §15.1 «Метрики, влияющие на выбор рычага»).
//
// Сигнал - агрегат окна над событиями одного смысла:
//   n     - размер выборки (события/карточки/визиты, по которым считали),
//   value - главное число (доля, штуки, минуты),
//   share - доля затронутых карточек от знаменателя,
//   trend - сравнение с предыдущим окном той же длины по значению.
// Наблюдение пишет сервис (lib/services/signals.mjs), а не человек: у каждого числа
// есть evidence - id событий, из которых оно получено.
//
// Порог повторяемости (threshold + minN) превращает наблюдение в кандидат улучшения:
// сигнал не просто случился, а повторился достаточно, чтобы с ним работала петля §15.
//
// Почему агрегаты считаются здесь, а не одним SQL-запросом: store не отдаёт соединение
// наружу (см. tools/metrics.mjs), а агрегирующая выборка теряет id событий - evidence.
// Журнал читается SQL-запросом events.list, агрегаты окна сводятся в этом модуле.

import { median } from './queries.mjs';

/** Окно по умолчанию - как у остальных метрик §14.1 (30 дней). */
export const DEFAULT_WINDOW_DAYS = 30;
/** Ошибка факт vs оценка, после которой итерация считается выбросом (%). */
export const ESTIMATE_ERROR_PCT = 30;
/** Визит в очередь дольше этого - «застрял» (мин). */
export const STUCK_VISIT_MIN = 60;
/** Колонки, время в которых - очередь (§14.2 queue_time). */
export const QUEUE_COLUMNS = Object.freeze(['review', 'testing', 'pre_release']);
/** Потолок evidence на сигнал: строка наблюдения не растёт вместе с журналом. */
export const EVIDENCE_LIMIT = 20;

const DAY_MS = 86400000;
const SIGNAL_TRENDS = Object.freeze(['up', 'down', 'flat']);

const round = (value, digits = 2) => {
  const number = Number(value);
  if (value === null || value === undefined || !Number.isFinite(number)) return null;
  const factor = 10 ** digits;
  return Math.round(number * factor) / factor;
};
const round1 = (value) => round(value, 1);

/** Время события строкой: у сырой строки БД ts, у объекта журнала - тоже ts. */
const tsOf = (event) => String(event?.ts ?? '');
/** Карточка события: у сырой строки card_id, у объекта store - cardId. */
const cardOf = (event) => {
  const value = event?.cardId ?? event?.card_id ?? null;
  return value === null || value === undefined || value === '' ? 'system' : String(value);
};
const agentOf = (event) => {
  const value = event?.agent;
  return typeof value === 'string' && value.trim() ? value.trim() : null;
};
const idOf = (event) => Number(event?.id);

/** payload события: объект журнала, сырая JSON-строка БД или отсутствие. */
function payloadOf(event) {
  const raw = event?.payload ?? event?.payload_json;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

/** id событий без дыр и повторов - ссылки evidence. */
function idsOf(events) {
  const seen = new Set();
  const ids = [];
  for (const event of events) {
    const id = idOf(event);
    if (!Number.isFinite(id) || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

const cardsOf = (events) => new Set(events.map(cardOf));

/** Доля затронутых карточек от знаменателя; пустой знаменатель - честный null. */
function shareOf(affected, universe) {
  return universe.size ? round(affected.size / universe.size) : null;
}

/** Распределение ключ -> число вхождений, по убыванию (для detail наблюдения). */
function countBy(items, keyOf) {
  const counts = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (key === null || key === undefined || key === '') continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Object.fromEntries([...counts.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))));
}

const isColumnEvent = (event) => event?.kind === 'column_enter' || event?.kind === 'column_leave';

/**
 * Определения сигналов: карточка k5893 перечисляет ровно эти источники.
 * detect(events, { until }) получает события одного окна и возвращает
 * { n, value, share, evidence, detail } или null - «сигнала в окне нет».
 */
const SIGNAL_DEFS = Object.freeze([
  {
    id: 'rework',
    title: 'Возвраты с ревью',
    unit: 'ratio',
    threshold: 0.2,
    minN: 5,
    kinds: ['review_return', 'review_verdict', 'ready_for_accept', 'column_enter'],
    detect(events) {
      // Возврат - явное событие review_return или переход Review -> In Progress.
      const returns = events.filter((event) => event.kind === 'review_return'
        || (event.kind === 'column_enter' && payloadOf(event).from === 'review' && payloadOf(event).to === 'in_progress'));
      // Знаменатель - карточки, дошедшие до ревью: вердикт, сдача или вход в колонку.
      const reviews = events.filter((event) => event.kind === 'review_verdict' || event.kind === 'ready_for_accept'
        || (event.kind === 'column_enter' && payloadOf(event).to === 'review'));
      const reviewed = cardsOf(reviews);
      if (!reviewed.size) return null;
      const returned = cardsOf(returns);
      return {
        n: reviewed.size,
        value: round(returned.size / reviewed.size),
        share: shareOf(returned, reviewed),
        evidence: idsOf(returns),
      };
    },
  },
  {
    id: 'respawn',
    title: 'Переспавны агентов',
    unit: 'events',
    threshold: 3,
    minN: 1,
    kinds: ['agent_respawn', 'spawn_assigned'],
    detect(events) {
      const hits = events.filter((event) => event.kind === 'agent_respawn');
      if (!hits.length) return null;
      const spawned = cardsOf(events.filter((event) => event.kind === 'spawn_assigned'));
      return {
        n: hits.length,
        value: hits.length,
        share: shareOf(cardsOf(hits), spawned.size ? spawned : cardsOf(events)),
        evidence: idsOf(hits),
      };
    },
  },
  {
    id: 'test_failure',
    title: 'Провалы тестов и гейтов',
    unit: 'ratio',
    threshold: 0.25,
    minN: 5,
    kinds: ['test_run', 'gate_failed', 'test_verdict'],
    detect(events) {
      const runs = events.filter((event) => event.kind === 'test_run');
      const gates = events.filter((event) => event.kind === 'gate_failed');
      const failedRuns = runs.filter((event) => Number(payloadOf(event).failed) > 0);
      const failedVerdicts = events.filter((event) => event.kind === 'test_verdict' && payloadOf(event).verdict === 'fail');
      const n = runs.length + gates.length + failedVerdicts.length;
      if (!n) return null;
      const failed = failedRuns.length + gates.length + failedVerdicts.length;
      return {
        n,
        value: round(failed / n),
        share: shareOf(cardsOf([...failedRuns, ...gates, ...failedVerdicts]), cardsOf(events)),
        evidence: idsOf([...failedRuns, ...gates, ...failedVerdicts]),
        detail: { runs: runs.length, failedRuns: failedRuns.length, gates: gates.length, failedVerdicts: failedVerdicts.length },
      };
    },
  },
  {
    id: 'guard_hit',
    title: 'Попадания guard',
    unit: 'events',
    threshold: 5,
    minN: 1,
    kinds: ['guard_hit'],
    detect(events) {
      const hits = events.filter((event) => event.kind === 'guard_hit');
      if (!hits.length) return null;
      return {
        n: hits.length,
        value: hits.length,
        share: shareOf(cardsOf(hits), cardsOf(events)),
        evidence: idsOf(hits),
        detail: { byRule: countBy(hits, (event) => payloadOf(event).rule) },
      };
    },
  },
  {
    id: 'integrate_refusal',
    title: 'Отказы интеграции',
    unit: 'ratio',
    threshold: 0.2,
    minN: 5,
    kinds: ['integrate_attempt', 'integrate_ok', 'integrate_refusal'],
    detect(events) {
      const attempts = events.filter((event) => ['integrate_attempt', 'integrate_ok', 'integrate_refusal'].includes(event.kind));
      if (!attempts.length) return null;
      const refusals = attempts.filter((event) => event.kind === 'integrate_refusal');
      return {
        n: attempts.length,
        value: round(refusals.length / attempts.length),
        share: shareOf(cardsOf(refusals), cardsOf(attempts)),
        evidence: idsOf(refusals),
        detail: { byReason: countBy(refusals, (event) => payloadOf(event).reason) },
      };
    },
  },
  {
    id: 'provider_error',
    title: 'Ошибки провайдера',
    unit: 'events',
    threshold: 3,
    minN: 1,
    kinds: ['provider_error'],
    detect(events) {
      const hits = events.filter((event) => event.kind === 'provider_error');
      if (!hits.length) return null;
      const agents = new Set(events.map(agentOf).filter(Boolean));
      const affectedAgents = new Set(hits.map(agentOf).filter(Boolean));
      return {
        n: hits.length,
        value: hits.length,
        share: agents.size ? round(affectedAgents.size / agents.size) : null,
        evidence: idsOf(hits),
        detail: { byClass: countBy(hits, (event) => payloadOf(event).cls), byModel: countBy(hits, (event) => payloadOf(event).model) },
      };
    },
  },
  {
    id: 'estimate_error',
    title: 'Ошибка факт vs оценка',
    unit: 'pct',
    threshold: ESTIMATE_ERROR_PCT,
    minN: 5,
    kinds: ['iteration_closed'],
    detect(events) {
      const closed = events.filter((event) => event.kind === 'iteration_closed'
        && Number.isFinite(Number(payloadOf(event).errorPct)));
      if (!closed.length) return null;
      const errors = closed.map((event) => Math.abs(Number(payloadOf(event).errorPct)));
      const over = closed.filter((event) => Math.abs(Number(payloadOf(event).errorPct)) > ESTIMATE_ERROR_PCT);
      return {
        n: closed.length,
        value: round1(median(errors)),
        share: round(over.length / closed.length),
        evidence: idsOf(over.length ? over : closed),
        detail: { overThreshold: over.length, maxPct: round1(Math.max(...errors)), signedMedian: round1(median(closed.map((event) => Number(payloadOf(event).errorPct)))) },
      };
    },
  },
  {
    id: 'queue_stuck',
    title: 'Зависание в очереди',
    unit: 'min',
    threshold: STUCK_VISIT_MIN,
    minN: 5,
    kinds: ['column_enter', 'column_leave', 'stage'],
    detect(events, { until }) {
      const untilMs = Date.parse(until);
      const rows = events.filter(isColumnEvent)
        .slice()
        .sort((a, b) => tsOf(a).localeCompare(tsOf(b)) || idOf(a) - idOf(b));
      const open = new Map();
      const visits = [];
      for (const event of rows) {
        const payload = payloadOf(event);
        const card = cardOf(event);
        if (event.kind === 'column_enter') {
          if (QUEUE_COLUMNS.includes(payload.to)) open.set(card + '\u0000' + payload.to, event);
          continue;
        }
        const key = card + '\u0000' + payload.from;
        const entered = open.get(key);
        if (!entered) continue;
        open.delete(key);
        const minutes = (Date.parse(tsOf(event)) - Date.parse(tsOf(entered))) / 60000;
        if (Number.isFinite(minutes) && minutes >= 0) visits.push({ minutes, column: payload.from, ids: [idOf(entered), idOf(event)] });
      }
      // Незакрытый визит меряется до конца окна: ожидание уже случилось, но ещё не закрылось.
      for (const [key, entered] of open) {
        const minutes = (untilMs - Date.parse(tsOf(entered))) / 60000;
        if (!Number.isFinite(minutes) || minutes < 0) continue;
        visits.push({ minutes, column: key.split('\u0000')[1], ids: [idOf(entered)], open: true });
      }
      // Этапы blocked - то же ожидание, но в минутах замера (sec / 60).
      for (const event of events) {
        if (event.kind !== 'stage' || payloadOf(event).name !== 'blocked') continue;
        const minutes = Number(payloadOf(event).sec) / 60;
        if (Number.isFinite(minutes) && minutes > 0) visits.push({ minutes, column: 'stage:blocked', ids: [idOf(event)] });
      }
      if (!visits.length) return null;
      const values = visits.map((visit) => visit.minutes);
      const stuck = visits.filter((visit) => visit.minutes >= STUCK_VISIT_MIN);
      return {
        n: visits.length,
        value: round1(median(values)),
        share: round(stuck.length / visits.length),
        evidence: stuck.flatMap((visit) => visit.ids),
        detail: {
          stuckVisits: stuck.length,
          maxMin: round1(Math.max(...values)),
          openVisits: visits.filter((visit) => visit.open).length,
          byColumn: countBy(visits, (visit) => visit.column),
        },
      };
    },
  },
  {
    id: 'spawn_idle',
    title: 'Простой слотов',
    unit: 'events',
    threshold: 5,
    minN: 1,
    kinds: ['spawn_idle'],
    detect(events) {
      const hits = events.filter((event) => event.kind === 'spawn_idle');
      if (!hits.length) return null;
      const cards = cardsOf(hits);
      return {
        n: hits.length,
        value: hits.length,
        share: cards.size === 1 && cards.has('system') ? null : shareOf(cards, cardsOf(events)),
        evidence: idsOf(hits),
        detail: { byReason: countBy(hits, (event) => payloadOf(event).reason) },
      };
    },
  },
  {
    id: 'agent_silence',
    title: 'Срывы и молчание агентов',
    unit: 'events',
    threshold: 3,
    minN: 1,
    kinds: ['agent_fail', 'agent_ttl'],
    detect(events) {
      const hits = events.filter((event) => event.kind === 'agent_fail' || event.kind === 'agent_ttl');
      if (!hits.length) return null;
      const agents = new Set(events.map(agentOf).filter(Boolean));
      const affected = new Set(hits.map(agentOf).filter(Boolean));
      return {
        n: hits.length,
        value: hits.length,
        share: agents.size ? round(affected.size / agents.size) : null,
        evidence: idsOf(hits),
        detail: { byKind: countBy(hits, (event) => event.kind) },
      };
    },
  },
]);

/** Каталог сигналов без детекторов: id, заголовок, единица, порог и minN. */
export const SIGNALS = Object.freeze(SIGNAL_DEFS.map(({ detect, ...meta }) => Object.freeze(meta)));

/** Окно сигналов: текущее [since, until] и предыдущее той же длины для тренда. */
export function signalWindow({ now = new Date().toISOString(), days = DEFAULT_WINDOW_DAYS } = {}) {
  const untilMs = Date.parse(now);
  if (!Number.isFinite(untilMs)) throw new TypeError('signals.now: дата ISO-8601');
  if (!Number.isFinite(days) || days <= 0) throw new RangeError('signals.days: положительное число дней');
  const sinceMs = untilMs - days * DAY_MS;
  return {
    since: new Date(sinceMs).toISOString(),
    until: new Date(untilMs).toISOString(),
    previousSince: new Date(sinceMs - days * DAY_MS).toISOString(),
  };
}

/** Начало предыдущего окна той же длины: [previous, since) перед [since, until]. */
export function previousWindowStart(since, until) {
  const sinceMs = Date.parse(since);
  const untilMs = Date.parse(until);
  if (!Number.isFinite(sinceMs) || !Number.isFinite(untilMs) || untilMs < sinceMs) {
    throw new TypeError('signals.window: since/until - даты ISO-8601, until не раньше since');
  }
  return new Date(sinceMs - (untilMs - sinceMs)).toISOString();
}

/** Тренд по значению: относительное изменение меньше 10% - «плоско». */
export function trendOf(current, previous) {
  if (current === null || current === undefined || previous === null || previous === undefined) return null;
  const delta = Number(current) - Number(previous);
  if (!Number.isFinite(delta)) return null;
  const scale = Math.abs(Number(previous)) || Math.abs(Number(current)) || 1;
  if (Math.abs(delta) / scale < 0.1) return 'flat';
  return delta > 0 ? 'up' : 'down';
}

const EMPTY = Object.freeze({ n: 0, value: null, share: null, evidence: [], detail: {} });

/**
 * Агрегаты всех сигналов за окно.
 *
 * @param {object[]} events события журнала (объекты store или сырые строки с payload_json)
 * @param {{since: string, until: string, previousSince?: string|null}} options окно и предыдущее окно
 * @returns {object[]} по сигналу: {id, title, unit, n, value, share, trend, delta, threshold, minN, repeatable, evidence, detail}
 */
export function computeSignals(events, { since, until, previousSince = null } = {}) {
  if (!Array.isArray(events)) throw new TypeError('signals.events: массив событий обязателен');
  const sinceMs = Date.parse(since);
  const untilMs = Date.parse(until);
  if (!Number.isFinite(sinceMs) || !Number.isFinite(untilMs) || untilMs < sinceMs) {
    throw new TypeError('signals.window: since/until - даты ISO-8601, until не раньше since');
  }
  let previousMs = null;
  if (previousSince !== null && previousSince !== undefined) {
    previousMs = Date.parse(previousSince);
    if (!Number.isFinite(previousMs) || previousMs > sinceMs) {
      throw new TypeError('signals.previousSince: дата ISO-8601 не позже since');
    }
  }
  const current = events.filter((event) => {
    const ms = Date.parse(tsOf(event));
    return Number.isFinite(ms) && ms >= sinceMs && ms <= untilMs;
  });
  const previous = previousMs === null ? [] : events.filter((event) => {
    const ms = Date.parse(tsOf(event));
    return Number.isFinite(ms) && ms >= previousMs && ms < sinceMs;
  });

  return SIGNAL_DEFS.map((def) => {
    const nowResult = def.detect(current, { since, until }) ?? EMPTY;
    const prevResult = previousMs === null ? null : def.detect(previous, { since: previousSince, until: since });
    const prevValue = prevResult?.value ?? null;
    const repeatable = nowResult.value !== null && nowResult.n >= def.minN && nowResult.value >= def.threshold;
    return {
      id: def.id,
      title: def.title,
      unit: def.unit,
      n: nowResult.n,
      value: nowResult.value,
      share: nowResult.share,
      trend: trendOf(nowResult.value, prevValue),
      delta: nowResult.value !== null && prevValue !== null ? round(nowResult.value - prevValue) : null,
      threshold: def.threshold,
      minN: def.minN,
      repeatable,
      evidence: (nowResult.evidence ?? []).slice(0, EVIDENCE_LIMIT),
      detail: nowResult.detail ?? {},
    };
  });
}

/** Кандидаты улучшения: сигналы, перешагнувшие порог повторяемости. */
export function improvementCandidates(signals = []) {
  return signals.filter((signal) => signal?.repeatable === true).map((signal) => ({
    signal: signal.id,
    title: signal.title,
    value: signal.value,
    n: signal.n,
    threshold: signal.threshold,
    evidence: signal.evidence ?? [],
    detail: signal.detail ?? {},
  }));
}

/** Одна строка сигнала для отчёта: «id: value unit (n, доля, тренд)». */
export function formatSignal(signal) {
  const value = signal?.value === null || signal?.value === undefined
    ? 'нет данных'
    : String(signal.value) + (signal.unit ? ' ' + signal.unit : '');
  const extras = [];
  if (signal?.share !== null && signal?.share !== undefined) extras.push('доля ' + signal.share);
  if (signal?.trend) extras.push('тренд ' + signal.trend);
  return String(signal?.id ?? '?') + ': ' + value + ' (n=' + (signal?.n ?? 0)
    + (extras.length ? ', ' + extras.join(', ') : '') + ')';
}

export { SIGNAL_TRENDS };
