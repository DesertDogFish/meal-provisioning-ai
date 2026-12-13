/**
 * k2268: «Done только с итерацией» (вариант A).
 *
 * Перевод карточки в Done и закрытие итерации - одна операция. Guard различает
 * НОВЫЙ долг и старый: карточка, ставшая Done после даты внедрения правила и без
 * записи в журнале метрик, - проблема; всё, что закрыто раньше, - legacy.
 */

/** Дата внедрения правила (граница «нового» долга). */
export const DONE_ITERATION_RULE_DATE = '2026-12-13';

/**
 * Разделить Done-карточки без итерации на новые и legacy.
 * «Есть итерация» = id карточки встречается в журнале метрик.
 * Дата карточки: completedAt, иначе createdAt; без даты - legacy (не обвиняем).
 */
/** Начало даты правила в ЛОКАЛЬНОМ времени: граница - локальные сутки, не UTC-строка. */
export function ruleBoundary(ruleDate = DONE_ITERATION_RULE_DATE) {
  const [y, m, d] = ruleDate.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

/** Есть ли итерация в журнале: id целиком - k20 не должен совпадать с k200. */
export function hasIteration(metricsText, id) {
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- id - номер итерации
  return new RegExp('\\b' + String(id) + '\\b').test(String(metricsText ?? ''));
}

export function splitDoneWithoutIteration(doneCards, metricsText, ruleDate = DONE_ITERATION_RULE_DATE) {
  const boundary = ruleBoundary(ruleDate);
  const without = (doneCards ?? []).filter((c) => !hasIteration(metricsText, c.id));
  const fresh = [];
  const legacy = [];
  for (const card of without) {
    const at = String(card.completedAt ?? card.createdAt ?? '');
    const ts = at ? Date.parse(at) : NaN;
    if (Number.isFinite(ts) && ts >= boundary) fresh.push(card);
    else legacy.push(card);
  }
  return { without, fresh, legacy };
}
