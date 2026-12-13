/**
 * k2163: реестр гипотез как машина состояний.
 *
 * Состояния: new (заведена) → observed(n) → verdict. Пятое наблюдение запрещено:
 * при n=4 следующий шаг - только вердикт. Номер H выдаёт hypotheses.mjs next-id;
 * ручная запись номера ловится дублем (guard).
 */

/** Следующий свободный номер: максимум по известным id + 1. */
export function nextHypothesisId(ids, prefix = 'H') {
  const max = (ids ?? []).reduce((m, id) => {
    const n = Number(String(id).replace(/\D/g, ''));
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
  return prefix + (max + 1);
}

/** Задублированные номера - признак ручной записи H-номера. */
export function duplicateNumbers(ids) {
  const seen = new Set();
  const dup = new Set();
  for (const id of ids ?? []) {
    if (seen.has(id)) dup.add(id);
    seen.add(id);
  }
  return [...dup];
}

/**
 * Состояние гипотезы по числу наблюдений и статусу.
 * verdict - вердикт уже записан; over-observed - пятое наблюдение (запрещено).
 */
export function observationState(n, status = '') {
  if (/подтверждена|опровергнута|отброшена|снята|недостаточно данных/i.test(String(status))) return 'verdict';
  if (n <= 0) return 'new';
  if (n < 4) return 'observed';
  if (n === 4) return 'ready-for-verdict';
  return 'over-observed';
}
