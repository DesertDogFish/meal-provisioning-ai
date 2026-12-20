#!/usr/bin/env node
/**
 * Read-only снимок ревью: ревьюер работает в отдельном каталоге, а не в worktree кодера.
 *
 *   node scripts/review-checkout.mjs create --card k3806 --commit <sha> --reviewer review-1 [--from <worktree>] [--dir <каталог>]
 *   node scripts/review-checkout.mjs verify --card k3806 --commit <sha> [--dir <каталог>]
 *   node scripts/review-checkout.mjs remove [--dir <каталог>]
 *
 * create делает копию ровно одного коммита без .git (коммитить некуда), запечатывает дерево
 * (файлы 0444, каталоги 0555) и пишет .review-manifest.json с хэшем дерева. verify сверяет
 * карточку, коммит, хэш и отсутствие права записи/коммита. review-record не примет approve
 * без зелёного verify - это и есть механическое ограничение вместо текста в брифе.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import {
  defaultReviewDir, sealTree, unsealTree, verifyReviewDir, writeReviewManifest,
} from '../process/review-readonly.mjs';
import { mainCheckoutRoot } from '../session-files.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0] || 'verify';
const arg = (n, d = '') => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};
const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function fail(message) {
  console.error('✗ ' + message);
  process.exit(1);
}

if (cmd === 'create') {
  const card = arg('card');
  const commitArg = arg('commit');
  const reviewer = arg('reviewer');
  const source = path.resolve(arg('from', process.cwd()));
  if (!card || !commitArg || !reviewer) fail('нужно --card <id> --commit <sha> --reviewer <имя>');
  let commit;
  try { commit = git(source, ['rev-parse', '--verify', commitArg + '^{commit}']); } catch { fail('коммит ' + commitArg + ' не найден в ' + source); }
  // Чистое дерево обязательно только у worktree кодера: в главном checkout коммит доски и
  // правки других потоков сдвигают HEAD и дерево, а снимок фиксирует ровно --commit (k4614).
  const main = mainCheckoutRoot(source);
  const isMainCheckout = path.resolve(main).toLowerCase() === path.resolve(source).toLowerCase();
  if (!isMainCheckout) {
    const dirty = git(source, ['status', '--porcelain=v1']);
    if (dirty) fail('в worktree кодера есть незакоммиченные правки (' + dirty.split('\n').length + ' строк) - срез для ревью не зафиксирован: пусть кодер закоммитит');
  }
  const dir = path.resolve(arg('dir', defaultReviewDir({ source, card })));
  if (fs.existsSync(dir)) fail('каталог снимка уже существует: ' + dir + ' (сначала remove или укажи другой --dir)');
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  git(source, ['worktree', 'add', '--detach', dir, commit]);
  // Убираем .git: снимок - копия дерева, а не ветка. Без него ревьюер физически не коммитит.
  fs.rmSync(path.join(dir, '.git'), { force: true });
  try { git(source, ['worktree', 'prune']); } catch { /* запись worktree уже не нужна */ }
  const nm = path.join(dir, 'node_modules');
  if (!fs.existsSync(nm) && fs.existsSync(path.join(source, 'node_modules'))) {
    try { fs.symlinkSync(path.join(source, 'node_modules'), nm, process.platform === 'win32' ? 'junction' : 'dir'); } catch { /* зависимости не обязательны для чтения кода */ }
  }
  const env = path.join(dir, '.env');
  if (!fs.existsSync(env) && fs.existsSync(path.join(source, '.env'))) fs.copyFileSync(path.join(source, '.env'), env);
  const manifest = writeReviewManifest(dir, { card, commit, reviewer, source });
  const sealed = sealTree(dir);
  const check = verifyReviewDir(dir, { card, commit });
  if (!check.ok) fail('снимок собран, но verify красный: ' + check.problems.join('; '));
  console.log('✓ read-only снимок ревью: ' + dir);
  console.log('  карточка ' + card + ' · коммит ' + commit.slice(0, 10) + ' · файлов ' + manifest.files + ' · запечатано ' + sealed);
  console.log('  хэш дерева ' + manifest.treeHash.slice(0, 16) + ' · .git нет · запись закрыта');
  console.log('  вердикт: node scripts/review-record.mjs --card ' + card + ' --reviewer ' + reviewer + ' --verdict approve --commit ' + commit.slice(0, 10) + ' --review-dir "' + dir + '"');
  // Снимок запечатан (0444/0555): тесты и запись в нём падают EPERM (k4046), а два падения
  // ревьюера без вердикта - сигнал оркестратору, а не переспавн (k4544).
  console.log('  тесты - в writable worktree: node scripts/review-tests.mjs --card ' + card + ' --commit ' + commit.slice(0, 10) + ' --from <worktree кодера>; снимок - только чтение кода');
  console.log('  два падения ревьюера без вердикта - ревью проводит оркестратор с evidence (скил бандла dsh-orchestrator)');
} else if (cmd === 'verify') {
  const card = arg('card');
  const commit = arg('commit');
  const dir = path.resolve(arg('dir', defaultReviewDir({ source: process.cwd(), card })));
  const r = verifyReviewDir(dir, { card, commit });
  if (!r.ok) {
    console.error('✗ снимок ревью не прошёл verify: ' + dir);
    for (const p of r.problems) console.error('  - ' + p);
    process.exit(1);
  }
  console.log('✓ снимок ревью цел: ' + dir + ' (' + r.digest.files + ' файлов, хэш ' + r.digest.hash.slice(0, 16) + ', .git нет)');
} else if (cmd === 'remove') {
  const dir = path.resolve(arg('dir', defaultReviewDir({ source: process.cwd(), card: arg('card') })));
  if (!fs.existsSync(dir)) fail('каталога снимка нет: ' + dir);
  unsealTree(dir);
  const nm = path.join(dir, 'node_modules');
  try { if (fs.lstatSync(nm).isSymbolicLink()) fs.unlinkSync(nm); } catch { /* нет ссылки */ }
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('снимок ревью удалён: ' + dir);
} else {
  fail('команды: create | verify | remove');
}
