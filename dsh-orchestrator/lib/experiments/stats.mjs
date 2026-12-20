// k5672: статистика A/B-экспериментов - 1:1 из scripts/lib/metrics/queries.mjs.
//
// evaluate.mjs нужен только кластерный bootstrap по карточкам: детерминированный PRNG,
// квантиль и свёртка замеров карточки в одно значение. Полный queries.mjs тянет SQL
// и store, поэтому в пакет перенесены ровно эти три функции (без изменения поведения).

/** Детерминированный PRNG (mulberry32): bootstrap воспроизводим по seed. */
export function mulberry32(seed) {
  let state = Number(seed) >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Квантиль по отсортированному массиву (линейная интерполяция, как у numpy). */
export function percentile(sorted, q) {
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * Math.min(1, Math.max(0, q));
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return lower === upper ? sorted[lower] : sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

/** Одно значение на карточку: несколько замеров карточки усредняются до кластера. */
export function clusterValues(samples) {
  const byCard = new Map();
  for (const sample of samples) {
    const value = typeof sample === 'number' ? sample : sample?.value;
    if (!Number.isFinite(value)) continue;
    const cardId = typeof sample === 'object' && sample?.cardId !== undefined && sample?.cardId !== null
      ? String(sample.cardId)
      : 'system';
    if (!byCard.has(cardId)) byCard.set(cardId, []);
    byCard.get(cardId).push(value);
  }
  return [...byCard.values()].map((values) => mean(values));
}
