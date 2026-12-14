/**
 * process-14.12 (P2): «первый слот пула — на красный CI», но без внешнего gh
 * проверка не должна парализовать локальную работу. Статус приходит machine-readable
 * файлом tmp/ci-status.json (его пишет сборщик статуса): { red: true, jobs: [...], at: ISO }.
 * Нет файла или старше суток — решение мягкое (не блокируем); красный + продуктовая
 * карточка — блок; процессную починку красного CI блокировка не держит.
 */
export function ciRedDecision({ status = null, processCard = false, now = new Date() } = {}) {
  const at = status ? Date.parse(String(status.at || '')) : NaN;
  if (!Number.isFinite(at)) return { block: false, reason: 'нет свежего статуса CI — проверка не блокирует' };
  if (now.getTime() - at > 86400000) return { block: false, reason: 'статус CI старше суток — пересобери tmp/ci-status.json' };
  if (!status.red) return { block: false, reason: 'CI зелёный' };
  if (processCard) return { block: false, reason: 'красный CI: первый слот отдан процессной починке' };
  return { block: true, reason: `красный CI (${(status.jobs || []).join(', ') || 'job-ы не перечислены'}): первый слот пула — на починку, продуктовая карточка не стартует` };
}
