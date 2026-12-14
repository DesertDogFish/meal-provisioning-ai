/**
 * process-14.12 (P2): «первый слот пула — на красный CI», но без внешнего gh
 * проверка не должна парализовать локальную работу. Статус приходит machine-readable
 * файлом tmp/ci-status.json (его пишет сборщик статуса): { red, jobs, sha, at }.
 * Нет файла, старше суток или от другого коммита (sha ≠ currentSha) — решение мягкое
 * (не блокируем): старый красный статус блокировал старт к3172 по прогону трёхчасовой
 * давности (14.12.2026). Красный + не-ci-fix карточка — блок; починку CI блокировка не держит
 * (processCard=true — процессная ИЛИ ci-red по cardCategory, решает вызывающий).
 */
export function ciRedDecision({ status = null, processCard = false, now = new Date(), currentSha = null } = {}) {
  const at = status ? Date.parse(String(status.at || '')) : NaN;
  if (!Number.isFinite(at)) return { block: false, reason: 'нет свежего статуса CI — проверка не блокирует' };
  if (now.getTime() - at > 86400000) return { block: false, reason: 'статус CI старше суток — пересобери tmp/ci-status.json' };
  const sha = String(status.sha || status.headSha || '');
  // Статус без sha (старый формат) зелёным не считается: он мог быть снят с другого
  // прогона (Docker Stack Smoke вместо CI) и маскировать красный CI (14.12.2026).
  if (currentSha && !sha) {
    return { block: false, reason: 'статус CI без sha — зелёным не считается, пересобери: node scripts/ci-status.mjs' };
  }
  if (currentSha && sha && sha.toLowerCase() !== String(currentSha).toLowerCase()) {
    return { block: false, reason: 'статус CI от другого коммита — пересобери: node scripts/ci-status.mjs' };
  }
  if (!status.red) {
    if (/in_progress|queued|pending/i.test(String(status.conclusion || status.status || ''))) {
      return { block: false, reason: 'CI ещё бежит — статус не финальный, проверка не блокирует' };
    }
    return { block: false, reason: 'CI зелёный' };
  }
  if (processCard) return { block: false, reason: 'красный CI: первый слот отдан починке CI' };
  return { block: true, reason: `красный CI (${(status.jobs || []).join(', ') || 'job-ы не перечислены'}): первый слот пула — на починку, продуктовая карточка не стартует` };
}
