/**
 * process-14.12: настройки сессии в tmp/ читаются ОДИН раз и одинаково для всех деревьев.
 *
 * Причина (14.12.2026): tmp/ в .gitignore, а guard/spawn-guard/next-card/dashboard/реестр
 * открывали tmp/coder-pool.json и tmp/worker-settings.json относительно cwd. В worktree
 * этих файлов нет вообще (git worktree add их не копирует), поэтому там молча жили
 * дефолты: пул 2 вместо объявленных 3, reviewWipLimit 2 вместо 3. Оркестратор видел
 * одну конфигурацию, кодер в worktree — другую.
 *
 * Решение: если файла нет в cwd, берём его из ГЛАВНОГО checkout (каталог, где лежит
 * общий .git). Настройки сессии остаются локальными (не коммитятся), но становятся
 * общими для всех worktree.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

/** Корень главного checkout: для linked worktree — первый worktree из git worktree list, иначе родитель общего .git. */
export function mainCheckoutRoot(cwd = process.cwd()) {
  try {
    const list = execFileSync('git', ['worktree', 'list', '--porcelain'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const first = list.split(/\r?\n/).find((l) => l.startsWith('worktree '));
    if (first) {
      const root = path.resolve(first.slice('worktree '.length).trim());
      if (root && fs.existsSync(root)) return root;
    }
  } catch {
    /* дальше пробуем через git-common-dir */
  }
  try {
    const common = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (!common) return cwd;
    const root = path.dirname(path.resolve(cwd, common));
    return root && fs.existsSync(root) ? root : cwd;
  } catch {
    return cwd;
  }
}

/**
 * Путь к файлу сессии: сначала cwd, затем главный checkout. Возвращает
 * { path, rel, shared } — shared=true значит файл взят из другого дерева.
 */
export function resolveSessionFile(rel, { cwd = process.cwd() } = {}) {
  const local = path.resolve(cwd, rel);
  if (fs.existsSync(local)) return { path: local, rel, shared: false };
  const root = mainCheckoutRoot(cwd);
  const shared = path.resolve(root, rel);
  if (shared !== local && fs.existsSync(shared)) return { path: shared, rel, shared: true };
  return { path: local, rel, shared: false };
}

/** Текст файла сессии или null (нет файла/битый — вызывающий решает, это не падение). */
export function readSessionFile(rel, opts = {}) {
  try {
    return fs.readFileSync(resolveSessionFile(rel, opts).path, 'utf8');
  } catch {
    return null;
  }
}

/** Подпись источника для отчётов: обычный путь или явная пометка «из главного checkout». */
export function sessionFileLabel(rel, opts = {}) {
  const r = resolveSessionFile(rel, opts);
  return r.shared ? `${rel} (общий из главного checkout)` : rel;
}
