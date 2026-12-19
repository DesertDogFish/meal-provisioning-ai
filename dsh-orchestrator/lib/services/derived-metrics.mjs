// k5912: производные метрики §14.2 из store (events + measurements + cards + iterations).
//
// Сервис читает store через репозитории (соединение SQLite наружу не отдаётся):
// существующие SQL-метрики петли (rework_rate, ci_red+MTTR, agent_churn) берутся из
// store.metrics.query (lib/process/metrics/queries.mjs), остальные считаются по
// событиям/замерам/карточкам окна. Окно по умолчанию - 30 дней, как у metric_show.
//
// Контракт метрики §14.2:
//   { id, title, status: 'ok'|'no-data'|'not-applicable', value, unit, n, reason, formula, source, detail }
// value - число или null; при недостатке данных status != 'ok' и reason называет причину
// (а не выдуманный ноль). n - число наблюдений/карточек, на которых посчитано значение.
import { QUEUE_COLUMNS, median, percentile } from '../process/metrics/queries.mjs';

export const DERIVED_WINDOW_DAYS = 30;

const DAY_MS = 86400000;
const round1 = (value) => Math.round(value * 10) / 10;
const round2 = (value) => Math.round(value * 100) / 100;
const round3 = (value) => Math.round(value * 1000) / 1000;

const toMs = (value) => {
  const ms = Date.parse(String(value ?? ''));
  return Number.isFinite(ms) ? ms : null;
};

const sortedPercentile = (values, q) => {
  const sorted = [...values].sort((a, b) => a - b);
  return percentile(sorted, q);
};

const entry = (id, title, fields) => ({
  id, title, status: 'ok', value: null, unit: '', n: 0, reason: null, formula: '', source: '', detail: {}, ...fields,
});

const noData = (id, title, reason, fields = {}) => entry(id, title, {
  status: 'no-data', value: null, reason, ...fields,
});

/** Первое событие входа в колонку у карточки (по возрастанию ts). */
function firstEnterInto(events, cardId, column) {
  let best = null;
  for (const event of events) {
    if (event.cardId !== cardId || event.kind !== 'column_enter') continue;
    if (event.payload?.to !== column) continue;
    const ts = toMs(event.ts);
    if (ts === null) continue;
    if (best === null || ts < best) best = ts;
  }
  return best;
}

/** Момент Done карточки: done_at, иначе первое событие done/column_enter в done. */
function doneTimeOf(card, events) {
  const own = toMs(card.doneAt);
  if (own !== null) return own;
  let best = null;
  for (const event of events) {
    if (event.cardId !== card.id) continue;
    const hit = event.kind === 'done'
      || (event.kind === 'column_enter' && event.payload?.to === 'done');
    if (!hit) continue;
    const ts = toMs(event.ts);
    if (ts === null) continue;
    if (best === null || ts < best) best = ts;
  }
  return best;
}

const eventTs = (event) => toMs(event.ts);

/** События, отсортированные по времени и id: порядок вычислений не зависит от порядка записи. */
function chronological(events) {
  return [...events].sort((a, b) => (toMs(a.ts) ?? 0) - (toMs(b.ts) ?? 0) || (a.id ?? 0) - (b.id ?? 0));
}

const windowEvents = (events, fromMs, toMsBound) => events.filter((event) => {
  const ts = eventTs(event);
  return ts !== null && ts >= fromMs && ts <= toMsBound;
});

/**
 * Производные метрики §14.2 за окно.
 * @param {object} store результат openStore (cards/events/measurements/metrics/journals)
 * @param {{from?: string, to?: string, days?: number, now?: string}} options
 * @returns {{window: {from: string, to: string}, metrics: Record<string, object>}}
 */
export function derivedMetrics(store, options = {}) {
  if (!store || typeof store.cards?.list !== 'function' || typeof store.events?.list !== 'function'
    || typeof store.measurements?.list !== 'function' || typeof store.metrics?.query !== 'function') {
    throw new TypeError('derivedMetrics.store: нужен открытый store (cards, events, measurements, metrics)');
  }
  const toMsBound = toMs(options.to ?? options.now ?? new Date().toISOString());
  if (toMsBound === null) throw new TypeError('derivedMetrics.to: дата ISO-8601 обязательна');
  const days = options.days ?? DERIVED_WINDOW_DAYS;
  if (!Number.isFinite(days) || days <= 0) throw new RangeError('derivedMetrics.days: положительное число дней');
  const fromMs = options.from !== undefined && options.from !== null
    ? toMs(options.from)
    : toMsBound - days * DAY_MS;
  if (fromMs === null) throw new TypeError('derivedMetrics.from: дата ISO-8601 обязательна');
  if (fromMs > toMsBound) throw new RangeError('derivedMetrics: from не может быть позже to');
  const from = new Date(fromMs).toISOString();
  const to = new Date(toMsBound).toISOString();
  const windowDays = (toMsBound - fromMs) / DAY_MS;

  const cards = store.cards.list();
  const allEvents = chronological(store.events.list({ afterId: 0 }));
  const measurements = store.measurements.list({ limit: 1_000_000 })
    .filter((row) => row.collapsedInto === null || row.collapsedInto === undefined);
  const iterations = typeof store.journals?.iterations?.list === 'function' ? store.journals.iterations.list() : [];
  const eventsInWindow = windowEvents(allEvents, fromMs, toMsBound);
  const byCard = new Map();
  for (const event of allEvents) {
    if (!event.cardId) continue;
    if (!byCard.has(event.cardId)) byCard.set(event.cardId, []);
    byCard.get(event.cardId).push(event);
  }
  const doneCards = cards
    .map((card) => ({ card, doneMs: doneTimeOf(card, byCard.get(card.id) ?? []) }))
    .filter((item) => item.doneMs !== null && item.doneMs >= fromMs && item.doneMs <= toMsBound);
  const query = (name) => store.metrics.query(name, { since: from, until: to });

  /* 1. Flow efficiency: Σ активных stage-минут / время in_progress→done. */
  let flow = (() => {
    const rows = [];
    for (const { card, doneMs } of doneCards) {
      const startedMs = firstEnterInto(byCard.get(card.id) ?? [], card.id, 'in_progress');
      if (startedMs === null || doneMs <= startedMs) continue;
      const cycleMin = (doneMs - startedMs) / 60000;
      let activeSec = 0;
      for (const row of measurements) {
        if (row.cardId !== card.id) continue;
        const startMs = toMs(row.startTs);
        if (startMs === null || startMs > doneMs) continue;
        for (const stage of Array.isArray(row.stages) ? row.stages : []) {
          if (!stage || stage.name === 'blocked') continue;
          const sec = Number(stage.sec);
          if (Number.isFinite(sec) && sec > 0) activeSec += sec;
        }
      }
      if (activeSec <= 0) continue;
      rows.push({ card: card.id, activeMin: activeSec / 60, cycleMin });
    }
    if (!rows.length) {
      return noData('flowEfficiency', 'Flow efficiency',
        'нет Done-карточек окна с переходом in_progress и stage-минутами в замерах',
        { unit: '%', formula: 'Σ активных stage-минут (без blocked) / время in_progress→done', source: 'measurements.stages + column_enter(in_progress) + cards.done_at' });
    }
    const activeMin = rows.reduce((sum, row) => sum + row.activeMin, 0);
    const cycleMin = rows.reduce((sum, row) => sum + row.cycleMin, 0);
    return entry('flowEfficiency', 'Flow efficiency', {
      value: round1((activeMin / cycleMin) * 100), unit: '%', n: rows.length,
      formula: 'Σ активных stage-минут (без blocked) / Σ времени in_progress→done',
      source: 'measurements.stages + column_enter(in_progress) + cards.done_at',
      detail: { activeMin: round1(activeMin), cycleMin: round1(cycleMin), cards: rows },
    });
  })();

  /* 2. Lead time p50/p85/p95: created_at→done_at по Done-карточкам окна. */
  const lead = (() => {
    const values = doneCards
      .map(({ card, doneMs }) => {
        const createdMs = toMs(card.createdAt);
        return createdMs === null ? null : (doneMs - createdMs) / 60000;
      })
      .filter((value) => value !== null && value >= 0);
    if (!values.length) {
      return noData('leadTime', 'Lead time p50/p85/p95', 'нет Done-карточек с created_at и done_at в окне',
        { unit: 'min', formula: 'перцентили created_at→done_at', source: 'cards.created_at, cards.done_at' });
    }
    const p50 = sortedPercentile(values, 0.5);
    const p85 = sortedPercentile(values, 0.85);
    const p95 = sortedPercentile(values, 0.95);
    return entry('leadTime', 'Lead time p50/p85/p95', {
      value: round1(p50), unit: 'min', n: values.length,
      formula: 'перцентили created_at→done_at по Done-карточкам окна',
      source: 'cards.created_at, cards.done_at',
      detail: { p50: round1(p50), p85: round1(p85), p95: round1(p95) },
    });
  })();

  /* 3. Cycle time stability: IQR и CV cycle time (in_progress→done). */
  const stability = (() => {
    const values = [];
    for (const { card, doneMs } of doneCards) {
      const startedMs = firstEnterInto(byCard.get(card.id) ?? [], card.id, 'in_progress');
      if (startedMs === null || doneMs <= startedMs) continue;
      values.push((doneMs - startedMs) / 60000);
    }
    if (values.length < 2) {
      return noData('cycleTimeStability', 'Cycle time stability', 'меньше 2 Done-карточек с переходом in_progress и done_at в окне',
        { unit: 'ratio', formula: 'CV = σ/μ и IQR cycle time (in_progress→done)', source: 'column_enter(in_progress) + cards.done_at' });
    }
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
    const stddev = Math.sqrt(variance);
    const p25 = sortedPercentile(values, 0.25);
    const p50 = sortedPercentile(values, 0.5);
    const p75 = sortedPercentile(values, 0.75);
    const iqr = p75 - p25;
    const cv = mean > 0 ? stddev / mean : null;
    if (cv === null) {
      return noData('cycleTimeStability', 'Cycle time stability', 'среднее cycle time = 0: CV не определён',
        { unit: 'ratio', formula: 'CV = σ/μ и IQR cycle time (in_progress→done)', source: 'column_enter(in_progress) + cards.done_at' });
    }
    return entry('cycleTimeStability', 'Cycle time stability', {
      value: round2(cv), unit: 'ratio', n: values.length,
      formula: 'CV = σ/μ и IQR cycle time (in_progress→done)',
      source: 'column_enter(in_progress) + cards.done_at',
      detail: { cv: round2(cv), iqrMin: round1(iqr), p25: round1(p25), p50: round1(p50), p75: round1(p75), mean: round1(mean), stddev: round1(stddev) },
    });
  })();

  /* 4. WIP-aging: возраст текущих карточек по колонкам, топ-3. */
  const wip = (() => {
    const columns = typeof store.columns?.list === 'function'
      ? store.columns.list().map((column) => column.id)
      : [];
    const active = cards.filter((card) => !['done', 'archive'].includes(card.columnId));
    if (!active.length) {
      return noData('wipAging', 'WIP-aging', 'нет карточек в работе (все в done/archive)',
        { unit: 'min', formula: 'now − max(created_at, последний column_enter)', source: 'cards + events.column_enter' });
    }
    const rows = active.map((card) => {
      let last = toMs(card.createdAt) ?? 0;
      for (const event of byCard.get(card.id) ?? []) {
        if (event.kind !== 'column_enter') continue;
        const ts = eventTs(event);
        if (ts !== null && ts <= toMsBound && ts > last) last = ts;
      }
      return { card: card.id, title: card.title ?? '', column: card.columnId, ageMin: round1(Math.max(0, (toMsBound - last) / 60000)) };
    }).sort((a, b) => b.ageMin - a.ageMin);
    const order = [...new Set([...columns, ...rows.map((row) => row.column)])];
    const byColumn = order
      .map((column) => {
        const list = rows.filter((row) => row.column === column).sort((a, b) => b.ageMin - a.ageMin);
        if (!list.length) return null;
        return { column, count: list.length, top3: list.slice(0, 3), maxAgeMin: list[0].ageMin };
      })
      .filter(Boolean);
    return entry('wipAging', 'WIP-aging', {
      value: rows[0].ageMin, unit: 'min', n: rows.length,
      formula: 'возраст текущих карточек по колонкам, топ-3',
      source: 'cards (не done/archive) + events.column_enter',
      detail: { byColumn, top3: rows.slice(0, 3) },
    });
  })();

  /* 5. Handoff count: число смен current_agent по карточке. */
  const handoff = (() => {
    const assignedCards = new Set();
    const handoffsByCard = new Map();
    let total = 0;
    for (const card of cards) {
      let previous = null;
      for (const event of byCard.get(card.id) ?? []) {
        let nextAgent = null;
        if (event.kind === 'spawn_assigned') nextAgent = event.payload?.agent ?? event.agent ?? null;
        else if (event.kind === 'agent_handover') nextAgent = event.payload?.toAgent ?? null;
        else if (event.kind === 'card_updated') {
          const changes = event.payload?.changes ?? {};
          nextAgent = changes.currentAgent ?? changes.agent ?? null;
        } else continue;
        if (typeof nextAgent !== 'string' || !nextAgent.trim()) continue;
        if (eventTs(event) !== null && eventTs(event) >= fromMs && eventTs(event) <= toMsBound) {
          assignedCards.add(card.id);
          if (previous !== null && previous !== nextAgent) {
            total += 1;
            handoffsByCard.set(card.id, (handoffsByCard.get(card.id) ?? 0) + 1);
          }
        }
        if (previous === null || previous !== nextAgent) previous = nextAgent;
      }
    }
    if (!assignedCards.size) {
      return noData('handoffCount', 'Handoff count', 'нет событий назначения/смены агента в окне (spawn_assigned/agent_handover/card_updated)',
        { unit: 'count', formula: 'число смен current_agent (разные непустые агенты) на карточку', source: 'spawn_assigned, agent_handover, card_updated.changes.currentAgent' });
    }
    return entry('handoffCount', 'Handoff count', {
      value: total, unit: 'count', n: assignedCards.size,
      formula: 'число смен current_agent (разные непустые агенты) на карточку',
      source: 'spawn_assigned, agent_handover, card_updated.changes.currentAgent',
      detail: {
        mean: round2(total / assignedCards.size),
        byCard: [...handoffsByCard.entries()].map(([card, count]) => ({ card, handoffs: count })).sort((a, b) => b.handoffs - a.handoffs || a.card.localeCompare(b.card)),
      },
    });
  })();

  /* SQL-метрики петли из queries.mjs: один владелец формулы. */
  const sqlMetric = (name, id, title, unit, formula, source, emptyReason, mapper = (value) => value) => {
    const result = query(name, id);
    if (!result || !result.n || result.value === null || result.value === undefined) {
      return noData(id, title, emptyReason, { unit, formula, source });
    }
    return entry(id, title, {
      value: mapper(result.value), unit, n: result.n, formula, source,
      detail: { ci: result.ci ?? null, metric: result.metric ?? name },
    });
  };

  /* 6. Rework rate: доля карточек с возвратом / все ready_for_accept. */
  const rework = sqlMetric('rework_rate', 'reworkRate', 'Rework rate', 'ratio',
    'карточки с review_return или test_verdict fail / карточки с ready_for_accept',
    'ready_for_accept, review_return, test_verdict',
    'нет карточек с ready_for_accept в окне', round3);

  /* 7. Escaped defects: красный CI/откат/повторное открытие после Done за окно. */
  const escaped = (() => {
    if (!doneCards.length) {
      return noData('escapedDefects', 'Escaped defects', 'нет Done-карточек в окне',
        { unit: 'count', formula: 'Done-карточки окна с board_rollback/уходом из done/ci_red после done_at', source: 'cards.done_at + events после Done' });
    }
    const defects = [];
    for (const { card, doneMs } of doneCards) {
      const reasons = [];
      for (const event of byCard.get(card.id) ?? []) {
        const ts = eventTs(event);
        if (ts === null || ts <= doneMs || ts > toMsBound) continue;
        if (event.kind === 'board_rollback') reasons.push('board_rollback');
        else if (event.kind === 'ci_red') reasons.push('ci_red');
        else if ((event.kind === 'column_leave' || event.kind === 'manual_move')
          && event.payload?.from === 'done' && event.payload?.to !== 'archive') reasons.push('reopened');
      }
      if (reasons.length) defects.push({ card: card.id, doneAt: new Date(doneMs).toISOString(), reasons: [...new Set(reasons)] });
    }
    return entry('escapedDefects', 'Escaped defects', {
      value: defects.length, unit: 'count', n: doneCards.length,
      formula: 'Done-карточки окна с board_rollback / уходом из done / ci_red после done_at',
      source: 'cards.done_at + events board_rollback, column_leave(done), manual_move(done), ci_red',
      detail: { rate: round3(defects.length / doneCards.length), cards: defects },
    });
  })();

  /* 8. Change failure rate: пуши с ci_red / все пуши окна. */
  const cfr = (() => {
    const pushes = eventsInWindow.filter((event) => event.kind === 'push');
    if (!pushes.length) {
      return noData('changeFailureRate', 'Change failure rate', 'нет событий push в окне (продюсер push не эмитит)',
        { unit: 'ratio', formula: 'пуши с ci_red по той же ветке/sha / все push', source: 'events push + ci_red' });
    }
    const reds = eventsInWindow.filter((event) => event.kind === 'ci_red');
    const failed = [];
    for (const push of pushes) {
      const branch = push.payload?.branch ?? null;
      const sha = push.payload?.sha ?? null;
      const pushMs = eventTs(push);
      const nextSame = pushes
        .map(eventTs)
        .filter((ts) => ts !== null && ts > pushMs)
        .sort((a, b) => a - b)[0] ?? null;
      const branchNext = pushes
        .filter((event) => event.payload?.branch === branch && eventTs(event) > pushMs)
        .map(eventTs)
        .sort((a, b) => a - b)[0] ?? null;
      const hit = reds.some((red) => {
        const redMs = eventTs(red);
        if (redMs === null || redMs < pushMs || redMs > toMsBound) return false;
        const redBranch = red.payload?.branch ?? null;
        const redSha = red.payload?.sha ?? null;
        if (sha && redSha && sha === redSha) return true;
        if (redBranch !== branch) return false;
        if (branchNext !== null && redMs >= branchNext) return false;
        return true;
      });
      if (hit) failed.push({ branch, sha, ts: push.ts });
      void nextSame;
    }
    return entry('changeFailureRate', 'Change failure rate', {
      value: round3(failed.length / pushes.length), unit: 'ratio', n: pushes.length,
      formula: 'пуши с ci_red по той же ветке/sha после пуша / все push окна',
      source: 'events push + ci_red (ветка/sha)',
      detail: { pushes: pushes.length, failed: failed.length, failedPushes: failed },
    });
  })();

  /* 9. MTTR: ci_red→ci_green по ветке, медиана. */
  const mttr = (() => {
    const result = query('ci_red', 'mttr');
    const stats = result?.mttr;
    if (!stats || !stats.n || stats.value === null || stats.value === undefined) {
      return noData('mttr', 'MTTR', 'нет пар ci_red→ci_green в окне',
        { unit: 'min', formula: 'медиана минут от ci_red до ci_green по ветке', source: 'events ci_red, ci_green.payload.branch' });
    }
    return entry('mttr', 'MTTR', {
      value: round1(stats.value), unit: 'min', n: stats.n,
      formula: 'медиана минут от ci_red до ci_green по ветке',
      source: 'events ci_red, ci_green.payload.branch',
      detail: {
        ci: stats.ci ?? null,
        ciRedRatio: result.value === null || result.value === undefined ? null : round3(result.value),
        ciRedN: result.n ?? 0,
      },
    });
  })();

  /* 10. Throughput: Done-карточек в день/неделю. */
  const throughput = (() => {
    const count = doneCards.length;
    const perDay = windowDays > 0 ? count / windowDays : 0;
    return entry('throughput', 'Throughput', {
      value: round2(perDay), unit: 'cards/day', n: count,
      formula: 'число Done-карточек окна / дни окна (и ×7 за неделю)',
      source: 'cards.done_at',
      detail: { doneCards: count, days: round2(windowDays), perDay: round2(perDay), perWeek: round2(perDay * 7), cards: doneCards.map(({ card }) => card.id) },
    });
  })();

  /* 11. Queue time per stage: Σ времени в review/testing/pre_release по колонкам. */
  const queue = (() => {
    const open = new Map();
    const perColumn = new Map(QUEUE_COLUMNS.map((column) => [column, { byCard: new Map(), intervals: 0 }]));
    for (const event of eventsInWindow) {
      if (event.kind !== 'column_enter' && event.kind !== 'column_leave') continue;
      if (!event.cardId) continue;
      const column = event.kind === 'column_enter' ? event.payload?.to : event.payload?.from;
      if (!QUEUE_COLUMNS.includes(column)) continue;
      const key = event.cardId + '\u0000' + column;
      const ts = eventTs(event);
      if (ts === null) continue;
      if (event.kind === 'column_enter') {
        if (!open.has(key)) open.set(key, ts);
      } else {
        const entered = open.get(key);
        if (entered === undefined) continue;
        open.delete(key);
        const minutes = (ts - entered) / 60000;
        if (!Number.isFinite(minutes) || minutes < 0) continue;
        const bucket = perColumn.get(column);
        bucket.intervals += 1;
        bucket.byCard.set(event.cardId, (bucket.byCard.get(event.cardId) ?? 0) + minutes);
      }
    }
    const byColumn = {};
    let totalIntervals = 0;
    const cardsInQueue = new Set();
    let totalMin = 0;
    for (const column of QUEUE_COLUMNS) {
      const bucket = perColumn.get(column);
      const values = [...bucket.byCard.values()];
      totalIntervals += bucket.intervals;
      totalMin += values.reduce((sum, value) => sum + value, 0);
      for (const cardId of bucket.byCard.keys()) cardsInQueue.add(cardId);
      byColumn[column] = {
        totalMin: round1(values.reduce((sum, value) => sum + value, 0)),
        medianMin: values.length ? round1(median(values)) : null,
        n: values.length,
        intervals: bucket.intervals,
      };
    }
    if (!totalIntervals) {
      return noData('queueTimePerStage', 'Queue time per stage', 'нет завершённых переходов через review/testing/pre_release в окне',
        { unit: 'min', formula: 'Σ времени в review/testing/pre_release по колонкам', source: 'events column_enter/column_leave' });
    }
    const bottleneck = QUEUE_COLUMNS
      .map((column) => ({ column, totalMin: byColumn[column].totalMin }))
      .sort((a, b) => b.totalMin - a.totalMin || a.column.localeCompare(b.column))[0];
    return entry('queueTimePerStage', 'Queue time per stage', {
      value: round1(totalMin), unit: 'min', n: cardsInQueue.size,
      formula: 'Σ времени в review/testing/pre_release по колонкам',
      source: 'events column_enter/column_leave',
      detail: { byColumn, bottleneck },
    });
  })();

  /* 12. Review depth: замечаний на 100 строк среза и время до первого review_verdict. */
  const review = (() => {
    const reviews = eventsInWindow.filter((event) => event.kind === 'review_verdict' || event.kind === 'review_return');
    if (!reviews.length) {
      return noData('reviewDepth', 'Review depth', 'нет событий review_verdict/review_return в окне',
        { unit: 'remarks/100 lines', formula: 'Σ remarksCount / строки среза × 100; медиана времени до первого review_verdict', source: 'review_verdict/review_return + iterations.note [объём: N строк] + ready_for_accept/column_enter(review)' });
    }
    const linesByCard = new Map();
    for (const row of iterations) {
      const match = /\[объём:\s*(\d+(?:[.,]\d+)?)\s*строк\]/.exec(String(row.note ?? ''));
      if (!match) continue;
      const lines = Number(match[1].replace(',', '.'));
      if (Number.isFinite(lines) && lines > 0) linesByCard.set(row.card, lines);
    }
    // Карточка события ревью: card_id, а для мигрированных записей - payload.card.
    const reviewCardOf = (event) => event.cardId
      ?? (typeof event.payload?.card === 'string' && event.payload.card ? event.payload.card : null);
    const eventsByReviewCard = new Map();
    for (const event of allEvents) {
      const cardId = reviewCardOf(event);
      if (!cardId) continue;
      if (!eventsByReviewCard.has(cardId)) eventsByReviewCard.set(cardId, []);
      eventsByReviewCard.get(cardId).push(event);
    }
    const verdictCards = new Set(reviews.filter((event) => event.kind === 'review_verdict').map(reviewCardOf).filter(Boolean));
    let remarksTotal = 0;
    let remarksEvents = 0;
    for (const event of reviews) {
      const raw = event.payload?.remarksCount ?? event.payload?.numbers?.remarksCount ?? event.payload?.numbers?.remarks;
      const count = Number(raw);
      if (raw !== undefined && raw !== null && Number.isInteger(count) && count >= 0) {
        remarksTotal += count;
        remarksEvents += 1;
      }
    }
    const reviewedWithLines = [...verdictCards].filter((card) => linesByCard.has(card));
    const linesTotal = reviewedWithLines.reduce((sum, card) => sum + linesByCard.get(card), 0);

    const latencies = [];
    for (const cardId of verdictCards) {
      const cardEvents = eventsByReviewCard.get(cardId) ?? [];
      const verdict = cardEvents.find((event) => event.kind === 'review_verdict' && eventTs(event) !== null && eventTs(event) >= fromMs && eventTs(event) <= toMsBound)
        ?? cardEvents.find((event) => event.kind === 'review_verdict');
      const verdictMs = verdict ? eventTs(verdict) : null;
      if (verdictMs === null) continue;
      let startMs = null;
      for (const event of cardEvents) {
        const ts = eventTs(event);
        if (ts === null || ts > verdictMs) continue;
        const isStart = event.kind === 'ready_for_accept'
          || (event.kind === 'column_enter' && event.payload?.to === 'review');
        if (!isStart) continue;
        if (startMs === null || ts < startMs) startMs = ts;
      }
      if (startMs !== null && verdictMs >= startMs) latencies.push((verdictMs - startMs) / 60000);
    }
    const latencyMedian = latencies.length ? round1(median(latencies)) : null;
    const baseDetail = {
      timeToFirstVerdictMin: latencyMedian,
      timeToFirstVerdictN: latencies.length,
      remarksTotal,
      remarksEvents,
      linesTotal: round1(linesTotal),
      cardsWithLines: reviewedWithLines.length,
    };
    if (!remarksEvents) {
      return noData('reviewDepth', 'Review depth', 'в событиях ревью нет remarksCount',
        { unit: 'remarks/100 lines', formula: 'Σ remarksCount / строки среза × 100; медиана времени до первого review_verdict', source: 'review_verdict/review_return + iterations.note + ready_for_accept', detail: baseDetail });
    }
    if (!linesTotal) {
      return noData('reviewDepth', 'Review depth', 'нет объёма среза в строках (в итерациях нет [объём: N строк])',
        { unit: 'remarks/100 lines', formula: 'Σ remarksCount / строки среза × 100; медиана времени до первого review_verdict', source: 'review_verdict/review_return + iterations.note + ready_for_accept', detail: baseDetail });
    }
    return entry('reviewDepth', 'Review depth', {
      value: round2((remarksTotal / linesTotal) * 100), unit: 'remarks/100 lines', n: reviewedWithLines.length,
      formula: 'Σ remarksCount / строки среза × 100; медиана времени до первого review_verdict',
      source: 'review_verdict/review_return + iterations.note [объём: N строк] + ready_for_accept/column_enter(review)',
      detail: baseDetail,
    });
  })();

  /* 13. Test signal quality: доля красных test_run, за которыми на карточке был зелёный. */
  const testSignal = (() => {
    const runs = eventsInWindow.filter((event) => event.kind === 'test_run');
    if (!runs.length) {
      return noData('testSignalQuality', 'Test signal quality', 'нет событий test_run в окне',
        { unit: 'ratio', formula: 'fail→pass циклы / красные прогоны test_run', source: 'events test_run (payload failed/passed)' });
    }
    const byCardRuns = new Map();
    for (const run of runs) {
      const key = run.cardId ?? 'system';
      if (!byCardRuns.has(key)) byCardRuns.set(key, []);
      byCardRuns.get(key).push(run);
    }
    let redRuns = 0;
    let greenRuns = 0;
    let cycles = 0;
    for (const list of byCardRuns.values()) {
      let previousRed = false;
      for (const run of list) {
        const failed = Number(run.payload?.failed);
        if (!Number.isFinite(failed)) continue;
        const red = failed > 0;
        if (red) redRuns += 1;
        else greenRuns += 1;
        if (!red && previousRed) cycles += 1;
        previousRed = red;
      }
    }
    if (!redRuns) {
      return noData('testSignalQuality', 'Test signal quality', 'нет красных прогонов test_run в окне',
        { unit: 'ratio', formula: 'fail→pass циклы / красные прогоны test_run', source: 'events test_run (payload failed/passed)',
          detail: { testRuns: runs.length, redRuns, greenRuns, cycles } });
    }
    return entry('testSignalQuality', 'Test signal quality', {
      value: round3(cycles / redRuns), unit: 'ratio', n: redRuns,
      formula: 'fail→pass циклы / красные прогоны test_run (зелёный после красного на той же карточке)',
      source: 'events test_run (payload failed/passed)',
      detail: { testRuns: runs.length, redRuns, greenRuns, cycles },
    });
  })();

  /* 14. Agent churn: agent_fail+agent_respawn+agent_ttl на 10 карточек. */
  const churn = (() => {
    const result = query('agent_churn', 'agentChurn');
    if (!result || !result.n || result.value === null || result.value === undefined) {
      return noData('agentChurn', 'Agent churn', 'нет карточек с событиями в окне',
        { unit: 'events/10 cards', formula: '(agent_fail+agent_respawn+agent_ttl) × 10 на карточку', source: 'events agent_fail, agent_respawn, agent_ttl' });
    }
    return entry('agentChurn', 'Agent churn', {
      value: round2(result.value), unit: 'events/10 cards', n: result.n,
      formula: '(agent_fail+agent_respawn+agent_ttl) × 10 на карточку',
      source: 'events agent_fail, agent_respawn, agent_ttl',
      detail: { ci: result.ci ?? null },
    });
  })();

  /* 15. Context growth: токены замеров карточки к концу (если usage есть). */
  const context = (() => {
    const seriesByCard = new Map();
    const inWindow = measurements
      .filter((row) => {
        const ts = toMs(row.startTs);
        return ts !== null && ts >= fromMs && ts <= toMsBound;
      })
      .sort((a, b) => (toMs(a.startTs) ?? 0) - (toMs(b.startTs) ?? 0) || (a.id ?? 0) - (b.id ?? 0));
    for (const row of inWindow) {
      const hasUsage = row.tokensIn !== null && row.tokensIn !== undefined
        || row.tokensOut !== null && row.tokensOut !== undefined;
      if (!hasUsage || !row.cardId) continue;
      const tokens = (Number(row.tokensIn) || 0) + (Number(row.tokensOut) || 0);
      if (!seriesByCard.has(row.cardId)) seriesByCard.set(row.cardId, []);
      seriesByCard.get(row.cardId).push(tokens);
    }
    if (!seriesByCard.size) {
      return noData('contextGrowth', 'Context growth', 'runtime не отдаёт usage: tokens_in/tokens_out пусты у замеров окна',
        { unit: 'tokens', formula: 'токены (in+out) по замерам карточки от первого к последнему; медиана суммы', source: 'measurements.tokens_in/tokens_out',
          status: 'not-applicable' });
    }
    const cardsSeries = [...seriesByCard.entries()].map(([card, values]) => {
      const total = values.reduce((sum, value) => sum + value, 0);
      const first = values[0];
      const last = values[values.length - 1];
      const growth = last - first;
      return {
        card, measurements: values.length, first, last, total, growth,
        ratio: first > 0 ? round2(last / first) : null,
        growthPct: first > 0 ? round1((growth / first) * 100) : null,
      };
    }).sort((a, b) => a.card.localeCompare(b.card));
    const totals = cardsSeries.map((row) => row.total);
    const growths = cardsSeries.map((row) => row.growth);
    return entry('contextGrowth', 'Context growth', {
      value: round1(median(totals)), unit: 'tokens', n: cardsSeries.length,
      formula: 'токены (in+out) по замерам карточки от первого к последнему; медиана суммы на карточку',
      source: 'measurements.tokens_in/tokens_out',
      detail: {
        totalTokens: totals.reduce((sum, value) => sum + value, 0),
        medianPerCard: round1(median(totals)),
        medianGrowth: round1(median(growths)),
        cards: cardsSeries,
      },
    });
  })();

  /* 16. k5970: доля автоматически собранных данных замера - этапы hooks/mixed, usage,
     tool_calls/rounds/retries из session-событий DSH, без ручного self-report. */
  const autoCollected = (() => {
    const rows = measurements.filter((row) => {
      const ts = toMs(row.startTs);
      return ts !== null && ts >= fromMs && ts <= toMsBound;
    });
    if (!rows.length) {
      return noData('autoCollectedShare', 'Auto-collected telemetry share', 'нет замеров в окне',
        { unit: 'ratio', formula: 'замеры с авто-данными / все замеры окна', source: 'measurements.stages_source, tokens_in/out, tool_calls, retries, rounds' });
    }
    const has = (row, field) => row[field] !== null && row[field] !== undefined;
    const autoRows = rows.filter((row) => ['hooks', 'mixed'].includes(row.stagesSource)
      || has(row, 'tokensIn') || has(row, 'tokensOut') || has(row, 'toolCalls') || has(row, 'retries') || has(row, 'rounds'));
    const countBy = (predicate) => rows.filter(predicate).length;
    const detail = {
      measurements: rows.length,
      autoMeasurements: autoRows.length,
      stagesHooks: countBy((row) => row.stagesSource === 'hooks'),
      stagesMixed: countBy((row) => row.stagesSource === 'mixed'),
      stagesAgent: countBy((row) => row.stagesSource === 'agent'),
      withTokens: countBy((row) => has(row, 'tokensIn') || has(row, 'tokensOut')),
      withToolCalls: countBy((row) => has(row, 'toolCalls')),
      withRetries: countBy((row) => has(row, 'retries')),
      withRounds: countBy((row) => has(row, 'rounds')),
    };
    return entry('autoCollectedShare', 'Auto-collected telemetry share', {
      value: round3(autoRows.length / rows.length), unit: 'ratio', n: rows.length,
      formula: 'замеры с авто-данными (этапы hooks/mixed или usage/tool_calls/retries/rounds из session-событий) / все замеры окна',
      source: 'measurements.stages_source, tokens_in/out, tool_calls, retries, rounds',
      detail,
    });
  })();

  const contextFinal = context.status === 'no-data' && context.reason?.startsWith('runtime не отдаёт usage')
    ? { ...context, status: 'not-applicable' }
    : context;

  return {
    window: { from, to },
    metrics: {
      flowEfficiency: flow,
      leadTime: lead,
      cycleTimeStability: stability,
      wipAging: wip,
      handoffCount: handoff,
      reworkRate: rework,
      escapedDefects: escaped,
      changeFailureRate: cfr,
      mttr,
      throughput,
      queueTimePerStage: queue,
      reviewDepth: review,
      testSignalQuality: testSignal,
      agentChurn: churn,
      contextGrowth: contextFinal,
      autoCollectedShare: autoCollected,
    },
  };
}
