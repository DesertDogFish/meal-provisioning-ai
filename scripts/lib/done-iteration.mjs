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
export function splitDoneWithoutIteration(doneCards, metricsText, ruleDate = DONE_ITERATION_RULE_DATE) {
  const without = (doneCards ?? []).filter((c) => !String(metricsText ?? '').includes(c.id));
  const fresh = [];
  const legacy = [];
  for (const card of without) {
    const at = String(card.completedAt ?? card.createdAt ?? '');
    if (at && at >= ruleDate) fresh.push(card);
    else legacy.push(card);
  }
  return { without, fresh, legacy };
}
