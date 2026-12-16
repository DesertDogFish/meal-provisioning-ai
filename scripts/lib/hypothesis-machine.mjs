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

/** Порог вердикта: наблюдений для вердикта (единый для guard/brief/hypotheses/iteration-close). */
export const VERDICT_N = 4;
/** Потолок открытых гипотез: больше - ротация за DEADLINE_ROUNDS не успевает проверить их все. */
export const OPEN_HYPOTHESES_MAX = 5;
/** Раундов на вердикт по дедлайну и период большого ретро/ревизии инжекта. */
export const DEADLINE_ROUNDS = 5;
/** Старше скольких итераций без наблюдений открытая гипотеза «буксует» (дефолт CLI --stale). */
export const HYPOTHESIS_STALE_AFTER = 3;

/**
 * Состояние гипотезы по числу наблюдений и статусу.
 * verdict - вердикт уже записан; over-observed - пятое наблюдение (запрещено).
 */
export function observationState(n, status = '') {
  if (/подтверждена|опровергнута|отброшена|снята|недостаточно данных/i.test(String(status))) return 'verdict';
  if (n <= 0) return 'new';
  if (n < VERDICT_N) return 'observed';
  if (n === VERDICT_N) return 'ready-for-verdict';
  return 'over-observed';
}
