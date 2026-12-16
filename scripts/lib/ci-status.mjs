/**
 * k4373: общие части ворот «пуш при красном CI запрещён, пропуск - только с CI-фиксом».
 *
 * Здесь ЧИСТЫЕ правила (тестируются без git и без файлов) и чтение источников:
 *   - parsePushRefs: строки stdin pre-push → ссылки пушей хука;
 *   - hasCiFixMarker / ciFixCommits: маркер CI-фикса в сообщении коммита;
 *   - prePushDecision: статус CI + свежесть по sha + анти-дедлок → { block, reason };
 *   - poolBranch: ветка цикла из scripts/process-config.json (не хардкод main);
 *   - readCiStatus: tmp/ci-status.json (в worktree - общий файл главного checkout).
 *
 * Сами git-вызовы и exit-коды хука - в scripts/pre-push.mjs.
 */
import { ciRedDecision } from './ci-red.mjs';
import { readSessionFile } from './session-files.mjs';
import { loadProcessConfig } from './session-settings.mjs';
import { cycleBranch } from './slice-cycle.mjs';

export const CI_STATUS_FILE = 'tmp/ci-status.json';
/** Маркер CI-фикса: «ci-red» в заголовке или теле коммита (простой вариант из карточки k4373). */
export const CI_FIX_MARKER = /\bci-red\b/i;

/** Ветка цикла: pool.branch из process-config.json; нет настройки - дефолт cycleBranch. */
export function poolBranch(config = loadProcessConfig()) {
  return cycleBranch(config?.pool?.branch);
}

/** Адрес списка прогонов GitHub Actions по ветке (ветка - из pool-конфига, k4373). */
export function ciRunsUrl(repo, branch, perPage = 10) {
  return `https://api.github.com/repos/${repo}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=${perPage}`;
}

/** tmp/ci-status.json или null: нет файла/битый JSON - не падение, гейт остаётся мягким. */
export function readCiStatus(rel = CI_STATUS_FILE) {
  const text = readSessionFile(rel);
  if (text == null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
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
