/**
 * Журнал сноса worktree: общий git-каталог, append-only JSONL.
 * Нужен тик-отчёту (k3879), чтобы показать удалённые за итерацию деревья без догадок.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const WORKTREE_REMOVALS_FILE = 'worktree-removals.jsonl';

export function gitCommonDir(cwd = process.cwd()) {
  try {
    const out = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return out ? path.resolve(cwd, out) : null;
  } catch {
    return null;
  }
}

export function removalJournalPath(cwd = process.cwd()) {
  const common = gitCommonDir(cwd);
  return common ? path.join(common, WORKTREE_REMOVALS_FILE) : null;
}

export function appendRemoval(cwd, { worktree, branch = '', at = new Date().toISOString() } = {}) {
  const file = removalJournalPath(cwd);
  if (!file) return false;
  fs.appendFileSync(file, JSON.stringify({ worktree: String(worktree ?? ''), branch: String(branch ?? ''), at }) + '\n', 'utf8');
  return true;
}

export function readRemovals(file) {
  if (!file) return [];
  try {
    return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => {
      try { return JSON.parse(l); } catch { return null; }
    }).filter(Boolean);
  } catch {
    return [];
  }
}

export function removalsSince(records = [], sinceIso = null) {
  const since = Date.parse(String(sinceIso ?? ''));
  if (!Number.isFinite(since)) return [];
  return records.filter((r) => Number.isFinite(Date.parse(r?.at)) && Date.parse(r.at) >= since);
}
