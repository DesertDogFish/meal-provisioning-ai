/**
 * k5905: нужны ли пушу продуктовые проверки или он везёт только процессные/бандловые правки.
 *
 * Правило продукта то же, что у pre-commit (k5889): product.sourcePrefixes (k5980)
 * через isProductPath из staged-scope.mjs. Всё остальное - процесс и бандл (dsh-orchestrator/, tasks/, docs/,
 * skills/, scripts/, конфиги): pre-push гоняет только guard --strict --ci, без продуктового
 * lint/тестов/покрытия и CI-гейта продукта (решение владельца 19.12.2026: CI продукта пока
 * не интересует, а процессные пуши не должны требовать --no-verify).
 *
 * Диапазон берётся из stdin pre-push (`<local ref> <local sha> <remote ref> <remote sha>`);
 * без refs (ручной запуск) - upstream текущей ветки..HEAD. Диапазон не определился
 * (нет истории, чужой remote, git не ответил) - продуктовые проверки как раньше: пропуск
 * только по доказанному «в диапазоне нет продуктовых путей».
 *
 * CLI (его зовёт sh-хук): node .../push-scope.mjs < refs  → печатает `process` или `product`.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import { isProductPath } from '../../process/staged-scope.mjs';

const lines = (text) => String(text ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
const isZeroSha = (sha) => /^0+$/.test(String(sha ?? ''));

/** Строки stdin pre-push: `<local ref> <local sha> <remote ref> <remote sha>` (формат описан и в ci-status.mjs). */
export function parseRefs(input = '') {
  return lines(input)
    .map((line) => line.split(/\s+/))
    .filter((parts) => parts.length === 4)
    .map(([localRef, localSha, remoteRef, remoteSha]) => ({ localRef, localSha, remoteRef, remoteSha }));
}

/** git в каталоге: stdout строкой; отказ - null (решение остаётся мягким, как у guard). */
function git(cwd, args) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

/** Пути одного ref-а пуша; null - диапазон не определился. */
function refPaths(ref, cwd) {
  if (!isZeroSha(ref.remoteSha)) {
    const out = git(cwd, ['diff', '--name-only', `${ref.remoteSha}..${ref.localSha}`]);
    return out == null ? null : lines(out);
  }
  // Новая ветка: база - общий предок с origin/<ветка назначения>, если он известен.
  const branch = String(ref.remoteRef ?? '').replace(/^refs\/heads\//, '');
  const base = branch ? git(cwd, ['merge-base', ref.localSha, 'origin/' + branch]) : null;
  if (base) {
    const out = git(cwd, ['diff', '--name-only', `${base}..${ref.localSha}`]);
    return out == null ? null : lines(out);
  }
  // Remote-tracking нет: все коммиты, которых ещё нет на удалённых ветках.
  const commits = git(cwd, ['rev-list', ref.localSha, '--not', '--remotes']);
  if (commits == null) return null;
  const paths = [];
  for (const commit of lines(commits)) {
    const out = git(cwd, ['diff-tree', '--no-commit-id', '--name-only', '-r', '-m', commit]);
    if (out == null) return null;
    paths.push(...lines(out));
  }
  return paths;
}

/** Пути пуш-диапазона: { paths, known }. known=false - диапазон не определился. */
export function pushChangedPaths({ refsInput = '', cwd = process.cwd() } = {}) {
  const refs = parseRefs(refsInput).filter((ref) => !isZeroSha(ref.localSha));
  if (!refs.length) {
    const upstream = git(cwd, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{push}'])
      ?? git(cwd, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}']);
    if (!upstream) return { paths: [], known: false };
    const out = git(cwd, ['diff', '--name-only', `${upstream}..HEAD`]);
    return out == null ? { paths: [], known: false } : { paths: lines(out), known: true };
  }
  const paths = [];
  let known = true;
  for (const ref of refs) {
    const changed = refPaths(ref, cwd);
    if (changed == null) known = false;
    else paths.push(...changed);
  }
  return { paths: [...new Set(paths)], known };
}

/**
 * Продуктовые проверки нужны: в диапазоне есть продуктовый путь или диапазон не доказан.
 * sourcePrefixes - явный список для теста; не задан - product.sourcePrefixes store.
 */
export function needsProductChecks(paths = [], { known = true, sourcePrefixes } = {}) {
  if (!known) return true;
  return (paths ?? []).some((file) => isProductPath(String(file).replace(/\\/g, '/'), { sourcePrefixes }));
}

/** Итог для хука: { paths, known, product }. */
export function pushScope(options = {}) {
  const range = pushChangedPaths(options);
  return { ...range, product: needsProductChecks(range.paths, { known: range.known, sourcePrefixes: options.sourcePrefixes }) };
}

function main() {
  let refsInput = '';
  if (!process.stdin.isTTY) {
    try {
      refsInput = fs.readFileSync(0, 'utf8');
    } catch {
      refsInput = '';
    }
  }
  process.stdout.write((pushScope({ refsInput }).product ? 'product' : 'process') + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
