// k5893: сервис сигналов - сам копит наблюдения с числами из событий store (§14.1/§15).
//
// Наблюдение - не ручная запись «по H» с карточки, а агрегат окна:
//   collectSignals   - пересчитать окно, записать наблюдения и открыть кандидатов;
//   collectSignalsOnce - тот же сбор, но не чаще одного раза на bucket (тик);
//   listSignals      - только чтение для guard/UX: числа окна и открытые кандидаты.
//
// Bucket - час ISO: тик ходит каждую минуту, а окно за час не меняется настолько,
// чтобы писать его снова; наблюдения при этом остаются историей, а не перезаписью.
import {
  DEFAULT_WINDOW_DAYS, computeSignals, improvementCandidates, signalWindow,
} from '../process/metrics/signals.mjs';

/** Bucket наблюдения: час ISO-8601 UTC (YYYY-MM-DDTHH). */
export function signalBucket(now = new Date()) {
  const at = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(at.getTime())) throw new TypeError('signals.bucket: не разбирается как дата');
  return at.toISOString().slice(0, 13);
}

const asDate = (now) => {
  const at = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(at.getTime())) throw new TypeError('signals.now: не разбирается как дата');
  return at;
};

/** Окно сигналов и события текущего + предыдущего окна одним чтением журнала. */
function readWindow({ store, now, days }) {
  const { since, until, previousSince } = signalWindow({ now: now.toISOString(), days });
  const events = store.events.list({ since: previousSince, until, afterId: 0 });
  return { since, until, previousSince, events };
}

/**
 * Сбор сигналов за окно: наблюдение на сигнал (идемпотентно по bucket) и кандидат
 * улучшения, если сигнал перешагнул порог повторяемости. Сигналы без данных
 * не пишутся: «нет событий» - это отсутствие наблюдения, а не нулевое наблюдение.
 *
 * @param {{store: object, now?: Date|string, days?: number, bucket?: string}} params
 * @returns {{bucket: string, window: object, signals: object[], observations: object[], candidates: object[]}}
 */
export function collectSignals({ store, now = new Date(), days = DEFAULT_WINDOW_DAYS, bucket = null } = {}) {
  if (!store?.events?.list) throw new TypeError('collectSignals.store: нужен открытый store с журналом событий');
  if (typeof store?.signals?.addObservation !== 'function' || typeof store?.signals?.openCandidate !== 'function') {
    throw new TypeError('collectSignals.store: нужен store.signals (наблюдения и кандидаты)');
  }
  const at = asDate(now);
  const key = bucket ?? signalBucket(at);
  const { since, until, previousSince, events } = readWindow({ store, now: at, days });
  const signals = computeSignals(events, { since, until, previousSince });
  const observations = [];
  const candidates = [];
  for (const signal of signals) {
    if (!signal.n || signal.value === null) continue;
    const saved = store.signals.addObservation({
      signal: signal.id,
      bucket: key,
      windowFrom: since,
      windowTo: until,
      n: signal.n,
      value: signal.value,
      share: signal.share,
      trend: signal.trend,
      unit: signal.unit,
      evidence: signal.evidence,
      detail: signal.detail,
      repeatable: signal.repeatable,
      createdAt: at.toISOString(),
    });
    if (saved.created) observations.push(saved.row);
    if (!signal.repeatable) continue;
    const candidate = store.signals.openCandidate({
      signal: signal.id,
      observationId: saved.row.id,
      title: signal.title,
      value: signal.value,
      n: signal.n,
      threshold: signal.threshold,
      evidence: signal.evidence,
      createdAt: at.toISOString(),
    });
    if (candidate.created) candidates.push(candidate.row);
  }
  return { bucket: key, window: { since, until, previousSince }, signals, observations, candidates };
}

/**
 * Сбор не чаще одного раза на bucket: отметка прохода ставится и при пустом окне,
 * иначе тик сканировал бы журнал каждую минуту впустую.
 * @returns {{bucket: string, skipped: boolean} & object}
 */
export function collectSignalsOnce({ store, now = new Date(), days = DEFAULT_WINDOW_DAYS } = {}) {
  const at = asDate(now);
  const bucket = signalBucket(at);
  if (typeof store?.signals?.hasRun === 'function' && store.signals.hasRun(bucket)) {
    return { bucket, skipped: true, signals: [], observations: [], candidates: [] };
  }
  const result = collectSignals({ store, now: at, days, bucket });
  if (typeof store?.signals?.markRun === 'function') store.signals.markRun(bucket, at.toISOString());
  return { ...result, skipped: false };
}

/**
 * Только чтение: сигналы окна с числами, открытые кандидаты и предложения к улучшению.
 * Ничего не пишет - этим пользуются guard и UX.
 */
export function listSignals({ store, now = new Date(), days = DEFAULT_WINDOW_DAYS } = {}) {
  if (!store?.events?.list) throw new TypeError('listSignals.store: нужен открытый store с журналом событий');
  const at = asDate(now);
  const { since, until, previousSince, events } = readWindow({ store, now: at, days });
  const signals = computeSignals(events, { since, until, previousSince });
  return {
    window: { since, until, previousSince },
    signals,
    suggested: improvementCandidates(signals),
    candidates: typeof store.signals?.listCandidates === 'function'
      ? store.signals.listCandidates({ status: 'open', limit: 50 })
      : [],
  };
}
