/**
 * k4373: общие части ворот «пуш при красном CI запрещён, пропуск - только с CI-фиксом».
 *
 * Здесь ЧИСТЫЕ правила (тестируются без git и без файлов) и доступ к источнику статуса:
 *   - parsePushRefs: строки stdin pre-push → ссылки пушей хука;
 *   - hasCiFixMarker / ciFixCommits: маркер CI-фикса в сообщении коммита;
 *   - prePushDecision: статус CI + свежесть по sha + анти-дедлок → { block, reason };
 *   - poolBranch: ветка цикла из scripts/process-config.json (не хардкод main);
 *   - readCiStatus/writeCiStatus: статус CI в store главного checkout (k5843);
 *     tmp/ci-status.json - только явный экспорт для внешних инструментов (--out).
 *
 * Сами git-вызовы и exit-коды хука - в scripts/pre-push.mjs.
 */
import { ciRedDecision } from './ci-red.mjs';
import { readCiStatus as readStoreCiStatus, writeCiStatus as writeStoreCiStatus } from '../../dsh-orchestrator/lib/store/ci-status.mjs';
import { poolBranch } from './session-settings.mjs';

export { poolBranch };

/** Маркер CI-фикса: «ci-red» в заголовке или теле коммита (простой вариант из карточки k4373). */
export const CI_FIX_MARKER = /\bci-red\b/i;

/** Адрес списка прогонов GitHub Actions по ветке (ветка - из pool-конфига, k4373). */
export function ciRunsUrl(repo, branch, perPage = 10) {
  return `https://api.github.com/repos/${repo}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=${perPage}`;
}

/**
 * Статус CI ветки цикла из store (k5843): нет БД/строки - null, гейт остаётся мягким.
 * Опции store (storeFile/root) нужны тестам и cutover-check; боевой путь - главный checkout.
 */
export function readCiStatus({ branch = poolBranch(), ...options } = {}) {
  return readStoreCiStatus({ branch, ...options });
}

/** Записать статус CI в store; ветка по умолчанию - ветка цикла. */
export function writeCiStatus(status, options = {}) {
  return writeStoreCiStatus({ ...status, branch: status?.branch || poolBranch() }, options);
}

/** Строки stdin pre-push: `<local ref> <local sha> <remote ref> <remote sha>`. */
export function parsePushRefs(input = '') {
  const refs = [];
  for (const line of String(input ?? '').split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length !== 4) continue;
    const [localRef, localSha, remoteRef, remoteSha] = parts;
    refs.push({ localRef, localSha, remoteRef, remoteSha });
  }
  return refs;
}

/** Все нули - удаление ветки или новый ref: содержимого пуш не везёт. */
export function isZeroSha(sha) {
  return /^0+$/.test(String(sha ?? ''));
}

/** Пуши в ветку цикла: чужие ветки и удаления пропускаются. */
export function poolPushRefs(refs = [], branch = 'main') {
  const want = `refs/heads/${branch}`;
  return (refs ?? []).filter((r) => r && r.remoteRef === want && !isZeroSha(r.localSha));
}

/** Маркер CI-фикса в сообщении коммита. */
export function hasCiFixMarker(message = '') {
  return CI_FIX_MARKER.test(String(message ?? ''));
}

/** Из коммитов диапазона [{ sha, message }] - те, что везут CI-фикс. */
export function ciFixCommits(commits = []) {
  return (commits ?? []).filter((c) => c && hasCiFixMarker(c.message));
}

/**
 * Решение гейта.
 * Нет удалённого коммита - судить нечего (CI по нему не мог идти).
 * Дальше свежесть/краснота/возраст - из ci-red.mjs (одно правило на процесс, без второй копии):
 * красный по этому sha без CI-фикса блокирует; с фиксом - пропускает (анти-дедлок);
 * зелёный/нет данных/чужой sha/старый статус - не блокирует.
 */
export function prePushDecision({ status = null, branch = 'main', remoteSha = null, hasCiFix = false, now = new Date() } = {}) {
  if (!remoteSha || isZeroSha(remoteSha)) {
    return { block: false, reason: `нет удалённого коммита ${branch} - CI по нему не мог идти, пуш не блокируется` };
  }
  const base = ciRedDecision({ status, processCard: hasCiFix, now, currentSha: remoteSha });
  const sha = String(status?.sha ?? '');
  const freshRed = Boolean(status?.red) && sha && sha.toLowerCase() === String(remoteSha).toLowerCase();
  if (freshRed && hasCiFix && !base.block) {
    return { block: false, reason: `красный CI на ${branch}, но пуш везёт CI-фикс (маркер «ci-red») - разрешено` };
  }
  if (!base.block) return { block: false, reason: base.reason };
  const jobs = (status?.jobs ?? []).join(', ');
  return {
    block: true,
    reason: `красный CI на ${branch} (${jobs || 'job-ы не перечислены'}): пуш запрещён. `
      + 'Сначала почини CI (карточка ci-red) или вези фикс: маркер «ci-red» в сообщении коммита. '
      + 'Обновить статус: node scripts/ci-status.mjs',
  };
}
