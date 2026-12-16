/**
 * k4191: worktree, срезанный со старого коммита, читает устаревшие журналы и доску -
 * guard красит чужим долгом, кодер не может закоммитить. Здесь чистые части:
 * разбор `git worktree list --porcelain` и тексты диагностики; git-вызовы остаются
 * у guard.mjs и worktree.mjs, чтобы правило можно было проверить без репозитория.
 */
import path from 'node:path';

/** Склонение: 1 коммит, 2 коммита, 5 коммитов. */
export function commitsWord(n) {
  const num = Math.abs(Number(n) || 0);
  const m10 = num % 10;
  const m100 = num % 100;
  if (m10 === 1 && m100 !== 11) return 'коммит';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'коммита';
  return 'коммитов';
}

/** Разбор `git worktree list --porcelain`: [{ path, head, branch }]; branch - короткое имя или null. */
export function parseWorktrees(text = '') {
  const out = [];
  let cur = null;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (line.startsWith('worktree ')) {
      cur = { path: line.slice('worktree '.length).trim(), head: null, branch: null };
      out.push(cur);
    } else if (cur && line.startsWith('HEAD ')) {
      cur.head = line.slice('HEAD '.length).trim();
    } else if (cur && line.startsWith('branch ')) {
      cur.branch = line.slice('branch '.length).trim().replace(/^refs\/heads\//, '');
    }
  }
  return out;
}

/** Имя агента по пути worktree: `.../wt-coder-25` -> `coder-25`; прочее - basename. */
export function worktreeName(dir = '') {
  const base = path.basename(String(dir ?? '').replace(/\\/g, '/'));
  return base.startsWith('wt-') ? base.slice(3) : base;
}

/** Ветка для сравнения: origin/main приоритетнее main; null - сравнивать не с чем. */
export function pickUpstream({ originMain = false, main = false } = {}) {
  if (originMain) return 'origin/main';
  return main ? 'main' : null;
}

/** Строка «worktree отстал от main» с числом коммитов и командой sync; null - не отстал. */
export function staleWorktreeNotice({ behind = 0, name = '' } = {}) {
  const n = Number(behind) || 0;
  if (n <= 0) return null;
  return `worktree отстал от main на ${n} ${commitsWord(n)} - guard читает устаревшие журналы и доску: node scripts/worktree.mjs sync ${name || '<имя>'}`;
}

/** Подсказка к тексту починки проблемы: правило не отменяет, а объясняет возможный чужой долг. */
export function withStaleHint(fix = '', { behind = 0, name = '' } = {}) {
  const notice = staleWorktreeNotice({ behind, name });
  if (!notice) return fix ?? '';
  return `${fix ? fix + ' · ' : ''}возможно, это чужой долг: ${notice}`;
}
