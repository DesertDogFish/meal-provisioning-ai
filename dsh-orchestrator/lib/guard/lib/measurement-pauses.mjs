// k5930: состояние открытых замеров store для guard/spawn-guard/drift.
//
// Замер - один на карточку+роль(+агент) на всю работу: стоп агента закрывает сегмент
// (пауза), но замер остаётся открытым до Done. Guard/drift читают это из store
// (источник правды) и не красят паузу в мёртвый старт, а spawn-guard видит
// авто-замер спавна, даже когда ручного agent-timer start больше нет.
//
// Чтение ТОЛЬКО read-only: guard не мигрирует store и ничего в нём не меняет;
// другая версия схемы - пустое состояние (судим по журналу, как раньше).

import { DatabaseSync } from 'node:sqlite';

import { DEFAULT_BUSY_TIMEOUT_MS, SCHEMA_VERSION, resolveDbPath, schemaVersion } from '../../store/db.mjs';
import { mainCheckoutRoot } from '../../session-files.mjs';
import { measurementFromRow } from '../../store/measurements.mjs';
import { isPaused, openSegmentIndex } from '../../measurement-segments.mjs';
import { projectFs, projectRoot } from '../context.mjs';

/** Роль по префиксу имени агента: coder-/review-/test-. */
export function roleOfAgentName(agent) {
  const name = String(agent ?? '').toLowerCase();
  if (name.startsWith('review')) return 'reviewer';
  if (name.startsWith('test')) return 'tester';
  return 'coder';
}

/** Последняя активность сегментов: старт открытого, иначе конец последнего (пауза). */
export function lastSegmentActivity(measurement) {
  const segments = Array.isArray(measurement?.segments) ? measurement.segments : [];
  if (!segments.length) return measurement?.startTs ?? null;
  const index = openSegmentIndex(segments);
  return index >= 0 ? segments[index].startTs : (segments[segments.length - 1]?.endTs ?? measurement.startTs);
}

/**
 * Открытые замеры store по агентам (самый свежий на агента) плюс множества:
 * activeAgents - идёт сегмент, pausedAgents - стоп без Done, openCards - карточки в работе.
 * Store нет/не открылся/другая схема - пусто.
 */
export function readMeasurementStates() {
  const result = { activeAgents: new Set(), pausedAgents: new Set(), openCards: new Set(), openByAgent: new Map(), open: 0 };
  try {
    // Store один на проект и живёт в главном checkout: из worktree корень сводится к нему,
    // иначе guard не видит открытые замеры и красит живой старт в мёртвый (k5882/k5944).
    const file = resolveDbPath({ root: mainCheckoutRoot(projectRoot()) });
    if (!projectFs.existsSync(file)) return result;
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      db.exec('PRAGMA busy_timeout = ' + DEFAULT_BUSY_TIMEOUT_MS);
      if (schemaVersion(db) !== SCHEMA_VERSION) return result;
      const rows = db.prepare('SELECT * FROM measurements WHERE finish_ts IS NULL').all();
      for (const row of rows) {
        const measurement = measurementFromRow(row);
        if (!measurement.agent) continue;
        result.open += 1;
        if (measurement.cardId) result.openCards.add(measurement.cardId);
        const previous = result.openByAgent.get(measurement.agent);
        if (!previous || String(measurement.startTs) > String(previous.startTs)) {
          result.openByAgent.set(measurement.agent, measurement);
        }
      }
      for (const [agent, measurement] of result.openByAgent) {
        if (isPaused(measurement)) result.pausedAgents.add(agent);
        else result.activeAgents.add(agent);
      }
    } finally {
      db.close();
    }
  } catch { /* store недоступен - живость судит журнал */ }
  return result;
}
