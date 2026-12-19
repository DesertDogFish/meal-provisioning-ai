/**
 * k5914: инструменты worktree/lease - универсальные, без привязки к проекту.
 *
 * Работают с любым git-репозиторием, где установлен бандл: корень проекта приходит
 * из store/workspace, ветка цикла - из store.settings 'pool.branch' или аргумента,
 * lease - реестр общего git-каталога (worktree-leases.json), как у spawn-guard и
 * guard. Никаких scripts/* и проектных путей здесь нет.
 *
 * Права: user/lead управляют всеми деревьями; agent - только своим (lease owner,
 * имя каталога wt-<agent> или ветка <agent>). Живой чужой lease и грязное дерево -
 * отказ, а не тихая потеря работы.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import { mainCheckoutRoot } from '../session-files.mjs';
import {
  acquireLease, isLeaseLive, leaseFileIn, normalizeWorktree, readLeases, releaseLease,
} from '../worktree-lease.mjs';

export const ERROR_CODES = Object.freeze({
  CONFIG: 'CONFIG',
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  FORBIDDEN: 'WORKTREE_FORBIDDEN',
  BUSY: 'WORKTREE_BUSY',
  DIRTY: 'WORKTREE_DIRTY',
  NOT_FOUND: 'WORKTREE_NOT_FOUND',
  PATH_EXISTS: 'WORKTREE_PATH_EXISTS',
  MAIN: 'WORKTREE_MAIN',
  GIT_FAILED: 'WORKTREE_GIT_FAILED',
  MERGE_CONFLICT: 'WORKTREE_MERGE_CONFLICT',
  BASE_NOT_FOUND: 'WORKTREE_BASE_NOT_FOUND',
});

export class WorktreeToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'WorktreeToolError';
    this.code = code;
  }
}

const ACTORS = Object.freeze(['user', 'lead', 'agent']);
const fail = (code, message) => {
  throw new WorktreeToolError(code, message);
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value.trim();
};

const optionalText = (value, name) => {
  if (value === undefined || value === null) return null;
  return requireText(value, name);
};

const optionalBoolean = (value, name) => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'boolean') throw new TypeError(name + ': true или false обязательно');
  return value;
};

const samePath = (left, right) => normalizeWorktree(left) === normalizeWorktree(right);
const firstLine = (text) => String(text ?? '').trim().split(/\r?\n/).find(Boolean) ?? '';
const firstLines = (text, count = 3) => String(text ?? '').trim().split(/\r?\n/).filter(Boolean).slice(0, count).join(' · ');

function gitRun(args, cwd) {
  try {
    const stdout = execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { ok: true, status: 0, stdout: stdout ?? '', stderr: '' };
  } catch (error) {
    return {
      ok: false,
      status: Number.isInteger(error?.status) ? error.status : 1,
      stdout: String(error?.stdout ?? ''),
      stderr: String(error?.stderr ?? ''),
      message: String(error?.message ?? error),
    };
  }
}

function gitText(args, cwd) {
  const result = gitRun(args, cwd);
  return result.ok ? result.stdout.trim() : '';
}

function repoContext(root) {
  const main = path.resolve(mainCheckoutRoot(root));
  const common = gitRun(['rev-parse', '--git-common-dir'], main);
  if (!common.ok || !common.stdout.trim()) {
    fail(ERROR_CODES.CONFIG, 'worktree: не git-репозиторий: ' + root);
  }
  const commonDir = path.resolve(main, common.stdout.trim());
  return { main, commonDir, leaseFile: leaseFileIn(commonDir) };
}

/** Разбор `git worktree list --porcelain`: путь, голова, ветка, bare/detached/locked/prunable. */
export function parseWorktreesPorcelain(text = '') {
  const out = [];
  let current = null;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    if (raw.startsWith('worktree ')) {
      if (current) out.push(current);
      current = {
        path: raw.slice('worktree '.length).trim(), head: null, branch: null,
        bare: false, detached: false, locked: false, prunable: false,
      };
    } else if (!current) {
      continue;
    } else if (raw.startsWith('HEAD ')) {
      current.head = raw.slice('HEAD '.length).trim();
    } else if (raw.startsWith('branch ')) {
      current.branch = raw.slice('branch '.length).trim().replace(/^refs\/heads\//, '');
    } else if (raw === 'bare') {
      current.bare = true;
    } else if (raw === 'detached') {
      current.detached = true;
    } else if (raw === 'locked' || raw.startsWith('locked ')) {
      current.locked = true;
    } else if (raw === 'prunable' || raw.startsWith('prunable ')) {
      current.prunable = true;
    }
  }
  if (current) out.push(current);
  return out.filter((entry) => entry.path);
}

function readRegistered(ctx) {
  const result = gitRun(['worktree', 'list', '--porcelain'], ctx.main);
  if (!result.ok) fail(ERROR_CODES.GIT_FAILED, 'git worktree list: ' + firstLine(result.stderr || result.message));
  return parseWorktreesPorcelain(result.stdout);
}

function leaseFor(leases, worktreePath) {
  const target = normalizeWorktree(worktreePath);
  for (let i = leases.length - 1; i >= 0; i -= 1) {
    if (normalizeWorktree(leases[i]?.worktree) === target) return leases[i];
  }
  return null;
}

function leaseView(lease, now) {
  if (!lease) return null;
  return {
    owner: lease.owner ?? '',
    card: lease.card ?? '',
    heartbeat: lease.heartbeat ?? null,
    live: isLeaseLive(lease, now),
    ...(lease.forced ? { forced: lease.forced } : {}),
  };
}

function localWorktreeName(worktreePath) {
  const base = path.basename(String(worktreePath ?? '').replace(/\\/g, '/'));
  return base.startsWith('wt-') ? base.slice(3) : base;
}

function isOwnedBy(entry, leases, self) {
  const lease = leaseFor(leases, entry.path);
  if (lease) return lease.owner === self;
  const base = path.basename(String(entry.path ?? '').replace(/\\/g, '/'));
  return base === 'wt-' + self || base === self || entry.branch === self;
}

function assertAgentOwns(entry, leases, self, action) {
  if (isOwnedBy(entry, leases, self)) return;
  const lease = leaseFor(leases, entry.path);
  fail(ERROR_CODES.FORBIDDEN,
    action + ': агент ' + self + ' может управлять только своим worktree; ' + entry.path
    + ' принадлежит ' + (lease?.owner || 'другому владельцу'));
}

function busyMessage(target, conflict) {
  return 'worktree ' + target + ' занят писателем ' + (conflict?.owner || '?')
    + ' (карточка ' + (conflict?.card || '-') + ', heartbeat ' + (conflict?.heartbeat || '?') + ')';
}

function validateBranchName(ctx, branch) {
  if (/^-/.test(branch) || /[\s\x00-\x1f]/.test(branch)) {
    fail(ERROR_CODES.INVALID_ARGUMENT, 'worktree: недопустимое имя ветки «' + branch + '»');
  }
  if (!gitRun(['check-ref-format', '--branch', branch], ctx.main).ok) {
    fail(ERROR_CODES.INVALID_ARGUMENT, 'worktree: git не принимает имя ветки «' + branch + '»');
  }
}

function validateSlug(slug) {
  if (/[\\/\0]/.test(slug) || slug === '.' || slug === '..' || slug.trim() !== slug) {
    fail(ERROR_CODES.INVALID_ARGUMENT, 'worktree: недопустимое имя worktree «' + slug + '»');
  }
}

function refExists(ctx, ref, cwd = ctx.main) {
  return gitRun(['rev-parse', '--verify', '--quiet', ref + '^{commit}'], cwd).ok;
}

function branchExists(ctx, branch) {
  return gitRun(['rev-parse', '--verify', '--quiet', 'refs/heads/' + branch], ctx.main).ok;
}

function isAncestor(ctx, ancestor, descendant) {
  return gitRun(['merge-base', '--is-ancestor', ancestor, descendant], ctx.main).ok;
}

function resolveBaseRef(ctx, explicitBase) {
  const candidates = [];
  if (explicitBase) {
    return (['refs/heads/' + explicitBase, 'origin/' + explicitBase, explicitBase].find((ref) => refExists(ctx, ref)) || '');
  }
  const setting = ctx.poolBranch;
  for (const ref of ['refs/heads/' + setting, 'origin/' + setting, setting]) if (refExists(ctx, ref)) return ref;
  return refExists(ctx, 'HEAD') ? 'HEAD' : '';
}

function lstatExists(file) {
  try {
    fs.lstatSync(file);
    return true;
  } catch {
    return false;
  }
}

/** node_modules главного checkout - junction/симлинк; .env - копия. Ошибки не валят add, а идут в warnings. */
function ensureWorktreeExtras(ctx, target, args = {}) {
  const warnings = [];
  let linkedNodeModules = false;
  let copiedEnv = false;
  const linkNodeModules = args.linkNodeModules !== false;
  const copyEnv = args.copyEnv !== false;
  if (linkNodeModules) {
    const source = path.join(ctx.main, 'node_modules');
    const dest = path.join(target, 'node_modules');
    if (fs.existsSync(source) && !lstatExists(dest)) {
      try {
        fs.symlinkSync(source, dest, process.platform === 'win32' ? 'junction' : 'dir');
        linkedNodeModules = true;
      } catch (error) {
        warnings.push('node_modules не слинкован: ' + firstLine(error?.message || error));
      }
    }
  }
  if (copyEnv) {
    const source = path.join(ctx.main, '.env');
    const dest = path.join(target, '.env');
    if (fs.existsSync(source) && !fs.existsSync(dest)) {
      try {
        fs.copyFileSync(source, dest);
        copiedEnv = true;
      } catch (error) {
        warnings.push('.env не скопирован: ' + firstLine(error?.message || error));
      }
    }
  }
  return { linkedNodeModules, copiedEnv, warnings };
}

function unlinkNodeModules(dir) {
  const nm = path.join(dir, 'node_modules');
  let stat;
  try {
    stat = fs.lstatSync(nm);
  } catch {
    return;
  }
  if (!stat.isSymbolicLink()) return;
  if (process.platform === 'win32') {
    execFileSync('cmd', ['/c', 'rmdir', nm], { stdio: ['ignore', 'pipe', 'pipe'] });
  } else {
    fs.unlinkSync(nm);
  }
}

function removeCopiedEnv(dir) {
  const env = path.join(dir, '.env');
  if (!fs.existsSync(env)) return;
  const tracked = gitRun(['ls-files', '--error-unmatch', '.env'], dir).ok;
  if (tracked) return;
  try {
    fs.rmSync(env, { force: true });
  } catch {
    /* git worktree remove --force доберёт */
  }
}

function cleanupCreatedWorktree(ctx, target, branch, freshBranch) {
  try {
    unlinkNodeModules(target);
  } catch { /* уже нет */ }
  try {
    removeCopiedEnv(target);
  } catch { /* уже нет */ }
  const remove = gitRun(['worktree', 'remove', '--force', target], ctx.main);
  if (!remove.ok) {
    try { fs.rmSync(target, { recursive: true, force: true, maxRetries: 3 }); } catch { /* best effort */ }
    gitRun(['worktree', 'prune'], ctx.main);
  }
  if (freshBranch && branch) gitRun(['branch', '-D', branch], ctx.main);
}

function readStatusEntries(dir) {
  const result = gitRun(['status', '--porcelain=v1', '-z'], dir);
  if (!result.ok) fail(ERROR_CODES.GIT_FAILED, 'git status в ' + dir + ': ' + firstLine(result.stderr || result.message));
  return result.stdout.split('\0').filter(Boolean);
}

function entryByPath(list, target) {
  return list.find((entry) => samePath(entry.path, target)) || null;
}

function resolveTarget(ctx, registered, leases, args, action) {
  const pathArg = optionalText(args.path, action + '.path');
  if (pathArg) {
    const target = path.resolve(ctx.main, pathArg);
    const entry = entryByPath(registered, target);
    if (!entry) fail(ERROR_CODES.NOT_FOUND, action + ': worktree не найден: ' + target);
    return entry;
  }
  const nameArg = optionalText(args.agent, action + '.agent') ?? optionalText(args.name, action + '.name');
  const requested = nameArg ?? (ctx.actor === 'agent' ? ctx.self : null);
  if (!requested) throw new TypeError(action + ': укажи path или agent');
  const matches = registered.filter((entry) => {
    const lease = leaseFor(leases, entry.path);
    const base = path.basename(String(entry.path).replace(/\\/g, '/'));
    return base === 'wt-' + requested || base === requested || entry.branch === requested || lease?.owner === requested;
  });
  const nonMain = matches.filter((entry) => !samePath(entry.path, ctx.main));
  if (!nonMain.length) fail(ERROR_CODES.NOT_FOUND, action + ': worktree не найден: ' + requested);
  if (nonMain.length > 1) {
    fail(ERROR_CODES.INVALID_ARGUMENT, action + ': по «' + requested + '» найдено несколько worktree - укажи path: '
      + nonMain.map((entry) => entry.path).join(', '));
  }
  return nonMain[0];
}

/**
 * Создать инструменты worktree над конкретным корнем/store.
 *
 * @param {{root: string, store?: object, actor?: 'user'|'lead'|'agent', agent?: string|null,
 *          now?: () => Date}} params
 *   root - корень проекта (главный checkout, вычисляется вызывающим); store - store с настройкой
 *   pool.branch; actor/agent - актор вызова (§16.1); now - часы для тестов lease.
 */
export function createWorktreeTools({ root, store = null, actor = 'lead', agent = null, now = () => new Date() } = {}) {
  if (typeof root !== 'string' || !root.trim()) throw new TypeError('createWorktreeTools.root: путь к проекту обязателен');
  if (!ACTORS.includes(actor)) throw new TypeError('createWorktreeTools.actor: один из ' + ACTORS.join(', '));
  if (agent !== null && (typeof agent !== 'string' || !agent.trim())) throw new TypeError('createWorktreeTools.agent: непустая строка или null');
  if (actor === 'agent' && agent === null) throw new TypeError('createWorktreeTools.agent: для actor=agent имя агента обязательно');
  if (typeof now !== 'function') throw new TypeError('createWorktreeTools.now: функция часов обязательна');

  const self = actor === 'agent' ? agent.trim() : null;
  const poolBranch = () => {
    const value = store?.settings?.get?.('pool.branch', 'main');
    return typeof value === 'string' && value.trim() ? value.trim() : 'main';
  };
  const context = () => {
    const base = repoContext(root);
    return { ...base, actor, self, poolBranch: poolBranch() };
  };

  /** worktree_list: зарегистрированные деревья с веткой, путём и lease; агент видит только своё. */
  function worktreeList(args = {}) {
    if (!isPlainObject(args)) throw new TypeError('worktree_list: аргументы - объект');
    const ctx = context();
    const nowDate = new Date(now());
    const leases = readLeases(ctx.leaseFile);
    const filterAgent = optionalText(args.agent, 'worktree_list.agent');
    if (self !== null && filterAgent !== null && filterAgent !== self) {
      fail(ERROR_CODES.FORBIDDEN, 'worktree_list: агент ' + self + ' видит только свои worktree');
    }
    const wanted = self ?? filterAgent;
    const registered = readRegistered(ctx);
    let items = registered.map((entry) => {
      const lease = leaseFor(leases, entry.path);
      return {
        path: path.resolve(entry.path),
        name: localWorktreeName(entry.path),
        branch: entry.branch ?? null,
        head: entry.head ?? null,
        main: samePath(entry.path, ctx.main),
        bare: entry.bare === true,
        detached: entry.detached === true,
        locked: entry.locked === true,
        prunable: entry.prunable === true,
        owner: lease?.owner ?? null,
        lease: leaseView(lease, nowDate),
      };
    });
    if (wanted !== null) {
      items = items.filter((item) => {
        if (self !== null) return isOwnedBy(item, leases, self);
        return item.lease?.owner === wanted || item.name === wanted || item.branch === wanted;
      });
    }
    const known = new Set(registered.map((entry) => normalizeWorktree(entry.path)));
    const orphanLeases = leases
      .filter((lease) => lease?.worktree && !known.has(normalizeWorktree(lease.worktree)))
      .filter((lease) => wanted === null || lease.owner === wanted)
      .map((lease) => ({ worktree: lease.worktree, ...leaseView(lease, nowDate) }));
    return {
      ok: true,
      count: items.length,
      worktrees: items,
      ...(orphanLeases.length ? { orphanLeases } : {}),
    };
  }

  /** worktree_add: git worktree + lease (+ node_modules/.env), отказ на чужой живой lease. */
  function worktreeAdd(args = {}) {
    if (!isPlainObject(args)) throw new TypeError('worktree_add: аргументы - объект');
    const ctx = context();
    const nowDate = new Date(now());
    const argAgent = optionalText(args.agent, 'worktree_add.agent');
    let owner = argAgent;
    if (owner === null) owner = self;
    if (owner === null) throw new TypeError('worktree_add.agent: имя агента-владельца обязательно');
    if (self !== null && owner !== self) {
      fail(ERROR_CODES.FORBIDDEN, 'worktree_add: агент ' + self + ' может создать worktree только для себя (запрошен ' + owner + ')');
    }
    let name = optionalText(args.name, 'worktree_add.name');
    if (name === null) name = owner;
    if (self !== null && name !== self) {
      fail(ERROR_CODES.FORBIDDEN, 'worktree_add: агент ' + self + ' может создать только свой worktree (запрошено имя ' + name + ')');
    }
    validateSlug(name);
    const card = optionalText(args.card, 'worktree_add.card') ?? '';
    const branchArg = optionalText(args.branch, 'worktree_add.branch');
    let branch = branchArg ?? name;
    validateBranchName(ctx, branch);
    const explicitPath = optionalText(args.path, 'worktree_add.path');
    const baseDirArg = optionalText(args.baseDir, 'worktree_add.baseDir');
    if (explicitPath !== null && baseDirArg !== null) {
      throw new TypeError('worktree_add: path и baseDir взаимоисключающие');
    }
    let target;
    if (explicitPath !== null) {
      target = path.resolve(ctx.main, explicitPath);
    } else {
      const baseDir = baseDirArg === null ? path.dirname(ctx.main) : path.resolve(ctx.main, baseDirArg);
      target = path.join(baseDir, 'wt-' + name);
    }
    if (samePath(target, ctx.main)) fail(ERROR_CODES.MAIN, 'worktree_add: главный checkout не создаётся как worktree');
    const registered = readRegistered(ctx);
    const existingEntry = entryByPath(registered, target);
    const leases = readLeases(ctx.leaseFile);
    const existingLease = leaseFor(leases, target);
    if (existingEntry) {
      const actualBranch = existingEntry.branch ?? null;
      if (branchArg !== null && actualBranch !== null && actualBranch !== branch) {
        fail(ERROR_CODES.PATH_EXISTS, 'worktree_add: ' + target + ' уже существует с веткой ' + actualBranch);
      }
      if (branchArg !== null && existingEntry.detached) {
        fail(ERROR_CODES.PATH_EXISTS, 'worktree_add: ' + target + ' уже существует в detached-состоянии');
      }
      if (existingLease && isLeaseLive(existingLease, nowDate) && existingLease.owner !== owner) {
        fail(ERROR_CODES.BUSY, busyMessage(target, existingLease));
      }
      if (actualBranch !== null) branch = actualBranch;
      const acquired = acquireLease({ file: ctx.leaseFile, worktree: target, owner, card, now: nowDate });
      if (!acquired.ok) fail(ERROR_CODES.BUSY, busyMessage(target, acquired.conflict));
      const extras = ensureWorktreeExtras(ctx, target, args);
      const lease = leaseFor(readLeases(ctx.leaseFile), target) ?? acquired.lease;
      return {
        ok: true,
        created: false,
        existing: true,
        path: target,
        name: localWorktreeName(target),
        branch,
        agent: owner,
        card: lease.card ?? '',
        lease: leaseView(lease, nowDate),
        linkedNodeModules: extras.linkedNodeModules,
        copiedEnv: extras.copiedEnv,
        warnings: extras.warnings,
        isolationLine: 'Изоляция: worktree ' + target.replace(/\\/g, '/'),
      };
    }
    if (lstatExists(target)) fail(ERROR_CODES.PATH_EXISTS, 'worktree_add: путь уже существует вне зарегистрированных worktree: ' + target);
    const occupied = registered.find((entry) => entry.branch === branch);
    if (occupied) fail(ERROR_CODES.BUSY, 'worktree_add: ветка ' + branch + ' уже выписана в ' + occupied.path);
    if (existingLease && isLeaseLive(existingLease, nowDate) && existingLease.owner !== owner) {
      fail(ERROR_CODES.BUSY, busyMessage(target, existingLease));
    }
    const explicitBase = optionalText(args.baseBranch, 'worktree_add.baseBranch');
    const baseRef = resolveBaseRef(ctx, explicitBase);
    if (explicitBase !== null && !baseRef) {
      fail(ERROR_CODES.BASE_NOT_FOUND, 'worktree_add: базовая ветка «' + explicitBase + '» не найдена');
    }
    const exists = branchExists(ctx, branch);
    let freshBranch = false;
    let addResult;
    if (!exists) {
      addResult = baseRef
        ? gitRun(['worktree', 'add', '-b', branch, target, baseRef], ctx.main)
        : gitRun(['worktree', 'add', '-b', branch, target], ctx.main);
      freshBranch = true;
    } else {
      const merged = Boolean(baseRef) && isAncestor(ctx, branch, baseRef);
      if (merged) {
        const deleted = gitRun(['branch', '-D', branch], ctx.main);
        if (!deleted.ok) fail(ERROR_CODES.GIT_FAILED, 'worktree_add: git branch -D ' + branch + ': ' + firstLine(deleted.stderr || deleted.message));
        addResult = gitRun(['worktree', 'add', '-b', branch, target, baseRef], ctx.main);
        freshBranch = true;
      } else {
        addResult = gitRun(['worktree', 'add', target, branch], ctx.main);
      }
    }
    if (!addResult.ok) {
      fail(ERROR_CODES.GIT_FAILED, 'worktree_add: git worktree add: ' + firstLine(addResult.stderr || addResult.message));
    }
    let extras;
    try {
      extras = ensureWorktreeExtras(ctx, target, args);
      const acquired = acquireLease({ file: ctx.leaseFile, worktree: target, owner, card, now: nowDate });
      if (!acquired.ok) {
        cleanupCreatedWorktree(ctx, target, branch, freshBranch);
        fail(ERROR_CODES.BUSY, busyMessage(target, acquired.conflict));
      }
      const lease = leaseFor(readLeases(ctx.leaseFile), target) ?? acquired.lease;
      return {
        ok: true,
        created: true,
        existing: false,
        path: target,
        name: localWorktreeName(target),
        branch,
        agent: owner,
        card: lease.card ?? '',
        lease: leaseView(lease, nowDate),
        linkedNodeModules: extras.linkedNodeModules,
        copiedEnv: extras.copiedEnv,
        warnings: extras.warnings,
        isolationLine: 'Изоляция: worktree ' + target.replace(/\\/g, '/'),
      };
    } catch (error) {
      if (error instanceof WorktreeToolError) throw error;
      cleanupCreatedWorktree(ctx, target, branch, freshBranch);
      throw error;
    }
  }

  /** worktree_sync: fetch + merge ветки цикла в worktree; грязный tracked - отказ, untracked паркуются. */
  function worktreeSync(args = {}) {
    if (!isPlainObject(args)) throw new TypeError('worktree_sync: аргументы - объект');
    const ctx = context();
    const nowDate = new Date(now());
    const leases = readLeases(ctx.leaseFile);
    const registered = readRegistered(ctx);
    const entry = resolveTarget(ctx, registered, leases, args, 'worktree_sync');
    if (self !== null) assertAgentOwns(entry, leases, self, 'worktree_sync');
    const target = path.resolve(entry.path);
    if (!fs.existsSync(target)) fail(ERROR_CODES.NOT_FOUND, 'worktree_sync: каталог worktree не найден: ' + target);
    const entries = readStatusEntries(target);
    const untracked = entries.filter((line) => line.startsWith('?? ')).map((line) => line.slice(3))
      .filter((rel) => rel !== 'tmp' && rel !== 'tmp/' && !rel.startsWith('tmp/parked/'));
    const tracked = entries.filter((line) => !line.startsWith('?? '));
    if (tracked.length) {
      fail(ERROR_CODES.DIRTY,
        'отказ: в worktree ' + target + ' ' + tracked.length + ' незакоммиченных изменений - сначала закоммить или спрячь: '
        + tracked.slice(0, 5).map((line) => line.replace(/\0/g, ' ')).join('; '));
    }
    const parked = [];
    if (untracked.length && args.keepUntracked !== true) {
      const stamp = nowDate.toISOString().replace(/[:.]/g, '-');
      for (const rel of untracked) {
        const source = path.resolve(target, rel);
        const dest = path.resolve(target, 'tmp', 'parked', stamp, rel);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.renameSync(source, dest);
        parked.push({ from: rel.replace(/\\/g, '/'), to: path.relative(target, dest).replace(/\\/g, '/') });
      }
    }
    const warnings = [];
    if (args.fetch !== false) {
      const remotes = gitRun(['remote'], target);
      const hasOrigin = remotes.ok && remotes.stdout.split(/\r?\n/).map((line) => line.trim()).includes('origin');
      if (hasOrigin) {
        const fetched = gitRun(['fetch', 'origin'], target);
        if (!fetched.ok) warnings.push('fetch origin не удался: ' + firstLine(fetched.stderr || fetched.message));
      }
    }
    const explicitBase = optionalText(args.baseBranch, 'worktree_sync.baseBranch');
    const base = explicitBase ?? ctx.poolBranch;
    const upstream = ['origin/' + base, base].find((ref) => refExists(ctx, ref, target)) || '';
    if (!upstream) {
      fail(ERROR_CODES.BASE_NOT_FOUND, 'worktree_sync: нет ни origin/' + base + ', ни ' + base + ' - синхронизировать не с чем');
    }
    const before = Number(gitText(['rev-list', '--count', 'HEAD..' + upstream], target)) || 0;
    if (!before) {
      return {
        ok: true, path: target, branch: entry.branch ?? null, upstream,
        before: 0, after: 0, merged: false, parked, keptUntracked: args.keepUntracked === true ? untracked.length : 0,
        warnings,
      };
    }
    const merged = gitRun(['merge', upstream, '--no-edit'], target);
    if (!merged.ok) {
      fail(ERROR_CODES.MERGE_CONFLICT,
        'worktree_sync: merge не прошёл: ' + firstLines((merged.stdout || '') + '\n' + (merged.stderr || merged.message))
        + '; разбери конфликт в ' + target + ' или отмени: git -C "' + target + '" merge --abort');
    }
    const after = Number(gitText(['rev-list', '--count', 'HEAD..' + upstream], target)) || 0;
    return {
      ok: true, path: target, branch: entry.branch ?? null, upstream,
      before, after, merged: true, parked, keptUntracked: args.keepUntracked === true ? untracked.length : 0,
      warnings,
    };
  }

  /** worktree_remove: отказ на грязь и живой чужой lease; снимает lease, дерево и (если влита) ветку. */
  function worktreeRemove(args = {}) {
    if (!isPlainObject(args)) throw new TypeError('worktree_remove: аргументы - объект');
    const ctx = context();
    const nowDate = new Date(now());
    const leases = readLeases(ctx.leaseFile);
    const registered = readRegistered(ctx);
    const entry = resolveTarget(ctx, registered, leases, args, 'worktree_remove');
    const target = path.resolve(entry.path);
    if (samePath(target, ctx.main)) fail(ERROR_CODES.MAIN, 'worktree_remove: главный checkout не удаляется');
    if (self !== null) assertAgentOwns(entry, leases, self, 'worktree_remove');
    const lease = leaseFor(leases, target);
    const live = lease !== null && isLeaseLive(lease, nowDate);
    const requestedOwner = optionalText(args.agent, 'worktree_remove.agent') ?? self;
    if (live && (requestedOwner === null || requestedOwner !== lease.owner)) {
      fail(ERROR_CODES.BUSY,
        busyMessage(target, lease) + ': живой lease чужого владельца - сначала освободи lease или дождись завершения');
    }
    if (!fs.existsSync(target)) fail(ERROR_CODES.NOT_FOUND, 'worktree_remove: каталог worktree не найден: ' + target);
    const entries = readStatusEntries(target);
    if (entries.length) {
      fail(ERROR_CODES.DIRTY,
        'worktree_remove: отказ - в ' + target + ' ' + entries.length + ' незакоммиченных изменений: '
        + entries.slice(0, 5).map((line) => line.replace(/\0/g, ' ')).join('; '));
    }
    try { unlinkNodeModules(target); } catch (error) { fail(ERROR_CODES.GIT_FAILED, 'worktree_remove: node_modules не снялся: ' + firstLine(error?.message || error)); }
    removeCopiedEnv(target);
    const removed = gitRun(['worktree', 'remove', '--force', target], ctx.main);
    if (!removed.ok) {
      fail(ERROR_CODES.GIT_FAILED, 'worktree_remove: git worktree remove: ' + firstLine(removed.stderr || removed.message));
    }
    if (fs.existsSync(target)) {
      try {
        fs.rmSync(target, { recursive: true, force: true, maxRetries: 3 });
      } catch (error) {
        fail(ERROR_CODES.GIT_FAILED, 'worktree_remove: каталог остался после удаления: ' + firstLine(error?.message || error));
      }
      if (fs.existsSync(target)) fail(ERROR_CODES.GIT_FAILED, 'worktree_remove: каталог остался после удаления: ' + target);
    }
    gitRun(['worktree', 'prune'], ctx.main);
    let branchDeleted = false;
    const branch = entry.branch ?? null;
    if (branch && args.deleteBranch !== false) {
      branchDeleted = gitRun(['branch', '-d', branch], ctx.main).ok;
    }
    const leaseReleased = Boolean(lease);
    if (lease) releaseLease({ file: ctx.leaseFile, worktree: target, owner: '' });
    return {
      ok: true,
      removed: true,
      path: target,
      branch,
      branchDeleted,
      leaseReleased,
      lease: leaseView(lease, nowDate),
    };
  }

  return Object.freeze({ worktreeList, worktreeAdd, worktreeSync, worktreeRemove });
}
