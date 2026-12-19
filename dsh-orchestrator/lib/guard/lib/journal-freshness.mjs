/**
 * process-14.12 (анти-заморозка журналов): финиш агента без закрытой итерации.
 * Guard раньше проверял только Done-карточки доски; после сжатия доски (Done=0)
 * заморозка retro/metrics была невидима при живых финишах в metrics-raw.
 * Правило: финиш старше порога, после последнего закрытого финиша, без строки метрики.
 * Синтетические закрытия (осиротевший старт или замер вместе с итерацией) итерации не требуют.
 */

/**
 * Карточки из строк журнала метрик. Метка lite-замеров - служебная (lite-<агент>), но это
 * такая же итерация: без неё финиш lite навсегда остаётся «без закрытой итерации».
 */
export function metricCards(metricsText) {
  return new Set([...String(metricsText ?? '').matchAll(/^\|\s*\d{4}-\d{2}-\d{2}\s*\|\s*([^\s|]+)/gm)].map((m) => m[1]));
}

function requiresIteration(finish) {
  if (finish.closed_by === 'orphan' || finish.closed_by === 'iteration') return false;
  if (!finish.closed_by && finish.outcome === 'закрыто итерацией (просроченный замер)') return false;
  return true;
}

/**
 * Финиши (coder/reviewer) после последнего закрытого финиша, без строки метрики,
 * старше olderThanMin. Возвращает [{card, ts, agent, role}] — по последнему финишу карточки.
 */
export function finishedWithoutMetric(records, metricsText, { now = new Date(), olderThanMin = 120 } = {}) {
  const closed = metricCards(metricsText);
  const finishes = (records ?? []).filter((r) =>
    r.kind === 'finish' && r.card && Number.isFinite(Date.parse(r.ts ?? '')) && requiresIteration(r));
  let lastClosedTs = 0;
  for (const f of finishes) {
    if (closed.has(f.card)) lastClosedTs = Math.max(lastClosedTs, Date.parse(f.ts));
  }
  const byCard = new Map();
  for (const f of finishes) {
    if (closed.has(f.card)) continue;
    const ts = Date.parse(f.ts);
    if (ts <= lastClosedTs) continue;
    if (now.getTime() - ts < olderThanMin * 60000) continue;
    byCard.set(f.card, { card: f.card, ts: f.ts, agent: f.agent ?? '', role: f.role ?? '' });
  }
  return [...byCard.values()].sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
}
