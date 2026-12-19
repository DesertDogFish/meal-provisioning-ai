// k5933: здоровье разбивки этапов закрытого замера для guard/spawn-guard.
// Именованные рабочие этапы (study/implement/tests/gates/...) - факт калибровки;
// замер только с auto-other или пустой разбивкой - work_unknown, его провал должен быть виден.
import { hasNamedWorkStages } from './stages.mjs';

/** Закрытые несхлопнутые замеры карточки (по возрастанию старта). */
export function closedMeasurementsOfCard(store, cardId) {
  if (!store?.measurements?.list) return [];
  const rows = store.measurements.list({ cardId, limit: 1_000_000 });
  return rows
    .filter((row) => row && row.collapsedInto === null && row.finishTs !== null && row.finishTs !== undefined)
    .sort((a, b) => String(a.startTs).localeCompare(String(b.startTs)) || a.id - b.id);
}

/**
 * Покрытие закрытых замеров карточки именованными этапами:
 * { total, named, missing } - missing > 0 значит разбивки нет (other/пусто).
 */
export function closedStageCoverage(store, cardId) {
  const rows = closedMeasurementsOfCard(store, cardId);
  const named = rows.filter((row) => hasNamedWorkStages(row.stages)).length;
  return { total: rows.length, named, missing: rows.length - named };
}
