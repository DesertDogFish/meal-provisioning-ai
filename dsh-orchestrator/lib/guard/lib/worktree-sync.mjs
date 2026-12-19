/**
 * k4191: worktree, срезанный со старого коммита, читает устаревшие журналы и доску -
 * guard красит чужим долгом, кодер не может закоммитить. Здесь чистые части:
 * разбор `git worktree list --porcelain` и тексты диагностики; git-вызовы остаются
 * у guard.mjs и worktree.mjs, чтобы правило можно было проверить без репозитория.
 */
import path from 'node:path';

import { isLeaseLive, normalizeWorktree } from '../../worktree-lease.mjs';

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

/* ---------- k4413: уборка (prune) ---------- */

/** TTL активности: lease и замер считаются живыми одинаково (30 мин, как LEASE_TTL_MIN). */
export const ACTIVITY_TTL_MIN = 30;

/** Шаблон файлов tmp/, которые можно убирать: брифы, dispatch, планы, отчёты. */
export const TMP_PRUNE_PATTERN = /^(dispatch|brief|plan|report)-.*\.(json|md)$/;

/** Возраст в днях; null - времени нет или оно не разобрано. */
export function ageDays(timeMs = null, now = Date.now()) {
  const t = typeof timeMs === 'number' ? timeMs : Date.parse(String(timeMs ?? ''));
  if (!Number.isFinite(t)) return null;
  return Math.max(0, (now - t) / 86400000);
}

/** Живой замер: последнее движение (или старт) не старше TTL. */
export function isTimerLive(timer = {}, now = new Date(), ttlMin = ACTIVITY_TTL_MIN) {
  const moved = Math.max(Date.parse(String(timer?.lastMove ?? '')), Date.parse(String(timer?.ts ?? '')));
  return Number.isFinite(moved) && new Date(now).getTime() - moved < ttlMin * 60000;
}

/**
 * Активность на каталоге: живой lease (реестр worktree-lease) или живой замер агента.
 * timers - открытые замеры [{ agent, worktree, ts, lastMove }]; name - имя агента по каталогу.
 */
export function worktreeActivity({ dir = '', name = '', leases = [], timers = [], now = new Date(), ttlMin = ACTIVITY_TTL_MIN } = {}) {
  const target = normalizeWorktree(dir);
  const lease = (leases ?? []).find((l) => normalizeWorktree(l?.worktree) === target && isLeaseLive(l, now, ttlMin));
  if (lease) return { active: true, reason: `живой lease ${lease.owner || '?'}` };
  const timer = (timers ?? []).find((t) => isTimerLive(t, now, ttlMin)
    && ((t.worktree && normalizeWorktree(t.worktree) === target) || (name && t.agent === name)));
  if (timer) return { active: true, reason: `живой замер ${timer.agent || '?'}` };
  return { active: false, reason: '' };
}

/**
 * Можно ли удалить каталог wt-*: незарегистрированный - только если похож на worktree агента
 * (.git-файл или junction node_modules); зарегистрированный - если ветка влита и дерево чистое.
 * activity (worktreeActivity) защищает дерево в любом случае.
 */
export function classifyWorktreeDir({ registered = false, registeredBranch = null, merged = false, dirty = false, activity = null, hasGitFile = false, hasJunction = false } = {}) {
  if (activity?.active) return { action: 'keep', reason: activity.reason };
  if (registered) {
    if (!registeredBranch) return { action: 'keep', reason: 'зарегистрирован без ветки (detached)' };
    if (!merged) return { action: 'keep', reason: `ветка ${registeredBranch} не влита` };
    if (dirty) return { action: 'keep', reason: 'в дереве незакоммиченные правки' };
    return { action: 'prune', reason: `ветка ${registeredBranch} влита, активности нет` };
  }
  if (!hasGitFile && !hasJunction) return { action: 'keep', reason: 'не похоже на worktree агента: нет .git и junction' };
  return { action: 'prune', reason: hasJunction ? 'не зарегистрирован, есть junction node_modules' : 'не зарегистрирован, битый .git' };
}

/** Снимок ревью: удалять по возрасту (дни), свежий - нет. */
export function classifyReviewSnapshot({ age = null, days = 3 } = {}) {
  if (age == null) return { action: 'keep', reason: 'возраст неизвестен' };
  if (age < days) return { action: 'keep', reason: `свежий: ${age.toFixed(1)} дн < ${days}` };
  return { action: 'prune', reason: `${age.toFixed(1)} дн ≥ ${days}` };
}

/**
 * План чистки tmp/: файлы шаблона старше days, кроме защищённых (protectedNames:
 * файлы живых замеров и те, на которые ссылается flow открытых карточек).
 */
export function tmpPrunePlan({ files = [], now = Date.now(), days = 3, protectedNames = [] } = {}) {
  const protect = new Set(protectedNames);
  const remove = [];
  const keep = [];
  for (const file of files ?? []) {
    const name = String(typeof file === 'string' ? file : file?.name ?? '');
    const age = ageDays(typeof file === 'string' ? null : file?.mtimeMs, now);
    if (!TMP_PRUNE_PATTERN.test(name)) keep.push({ name, reason: 'не шаблон tmp' });
    else if (protect.has(name)) keep.push({ name, reason: 'защищён живым замером/flow' });
    else if (age == null) keep.push({ name, reason: 'возраст неизвестен' });
    else if (age < days) keep.push({ name, reason: `свежий: ${age.toFixed(1)} дн < ${days}` });
    else remove.push({ name, ageDays: Math.round(age * 10) / 10 });
  }
  return { remove, keep };
}
