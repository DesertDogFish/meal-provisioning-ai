/**
 * k5915: инструменты git-цикла среза - универсальные, без привязки к проекту.
 *
 * Цикл среза без shell-git: посмотреть состояние и дифф (git_status/git_diff),
 * закоммитить принятый срез (slice_commit), влить ветку кодера в ветку цикла
 * (slice_merge) и отправить её (git_push).
 *
 * Универсальность (решение владельца 19.12.2026): корень репозитория приходит из
 * workspace/store или аргумента, ветка цикла - из store.settings 'pool.branch' или
 * аргумента, список файлов среза - из карточки («файлы:»), брифа или аргумента.
 * Никаких проектных путей, имён и scripts/ внутри: git - единственная зависимость.
 *
 * Права (§16.1): user/lead читают, коммитят, мержат и пушут; agent - только
 * commit своего среза (репозиторий внутри своей сессии/worktree, файлы из скоупа
 * карточки или среза), мерж и пуш ему запрещены.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

import { commitSubject, commitSubjectProblem } from '../guard/lib/hooks.mjs';
import { matchAllowed, parseAllowedFiles, parseBriefSlice } from '../process/staged-scope.mjs';
import { CODER_CONTRACT_MARKER } from '../process/coder-brief.mjs';
import { leaseFileIn, normalizeWorktree, readLeases } from '../worktree-lease.mjs';

export const ERROR_CODES = Object.freeze({
  CONFIG: 'CONFIG',
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  FORBIDDEN: 'GIT_FORBIDDEN',
  NOT_FOUND: 'GIT_NOT_FOUND',
  DIRTY: 'GIT_DIRTY',
  NOTHING_TO_COMMIT: 'GIT_NOTHING_TO_COMMIT',
  SCOPE: 'GIT_SCOPE',
  MESSAGE: 'GIT_MESSAGE',
  COMMIT_FAILED: 'GIT_COMMIT_FAILED',
  MERGE_CONFLICT: 'GIT_MERGE_CONFLICT',
  MERGE_FAILED: 'GIT_MERGE_FAILED',
  PUSH_FAILED: 'GIT_PUSH_FAILED',
  CONFIRM_REQUIRED: 'CONFIRM_REQUIRED',
  BRANCH: 'GIT_BRANCH',
});

export class GitToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GitToolError';
    this.code = code;
  }
}

const ACTORS = Object.freeze(['user', 'lead', 'agent']);
const MAX_BUFFER = 32 * 1024 * 1024;
const fail = (code, message) => {
  throw new GitToolError(code, message);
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

const integerArg = (value, name, fallback, min, max) => {
  if (value === undefined || value === null) return fallback;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new TypeError(name + ': целое ' + min + '..' + max);
  }
  return value;
};

const stringList = (value, name) => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new TypeError(name + ': массив строк');
  return value.map((item) => requireText(item, name + '[]'));
};

const slash = (value) => String(value ?? '').replace(/\\/g, '/');
const firstLine = (text) => String(text ?? '').trim().split(/\r?\n/).find(Boolean) ?? '';
const firstLines = (text, count = 5) => String(text ?? '').trim().split(/\r?\n/).filter(Boolean).slice(0, count).join(' · ');
const splitZ = (text) => String(text ?? '').split('\0').filter(Boolean);
const toDate = (value) => (value instanceof Date ? value : new Date(value));
const isInside = (child, parent) => {
  const c = normalizeWorktree(child);
  const p = normalizeWorktree(parent);
  return c === p || c.startsWith(p + '/');
};

function gitRun(args, cwd, env) {
  // spawnSync, а не execFileSync: stderr нужен и у успешной команды
  // (git push пишет «Everything up-to-date» в stderr, а не в stdout).
  const result = spawnSync('git', args, {
    cwd, encoding: 'utf8', maxBuffer: MAX_BUFFER, windowsHide: true,
    ...(env ? { env: { ...process.env, ...env } } : {}),
  });
  if (result.error) {
    return {
      ok: false,
      status: Number.isInteger(result.status) ? result.status : 1,
      stdout: String(result.stdout ?? ''),
      stderr: String(result.stderr ?? ''),
      message: String(result.error?.message ?? result.error),
    };
  }
  return {
    ok: result.status === 0,
    status: result.status ?? 1,
    stdout: String(result.stdout ?? ''),
    stderr: String(result.stderr ?? ''),
    message: '',
  };
}

const gitText = (args, cwd) => {
  const result = gitRun(args, cwd);
  return result.ok ? result.stdout.trim() : '';
};

/** Разбор 'git status --porcelain=v1 -z': переименование занимает две записи (новый и старый путь). */
export function parseStatusEntries(text = '') {
  const parts = splitZ(text);
  const out = [];
  for (let i = 0; i < parts.length; i += 1) {
    const entry = parts[i];
    if (!entry || entry.length < 4) continue;
    const code = entry.slice(0, 2);
    const file = entry.slice(3);
    if (code[0] === 'R' || code[0] === 'C') {
      const from = parts[i + 1] ?? '';
      i += 1;
      out.push({ code, path: slash(file), from: slash(from) });
    } else {
      out.push({ code, path: slash(file) });
    }
  }
  return out;
}

/** Пары 'status\0path\0' из 'git diff --name-status -z --no-renames'. */
export function parseNameStatusZ(text = '') {
  const parts = splitZ(text);
  const out = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    out.push({ status: parts[i], path: slash(parts[i + 1]) });
  }
  return out;
}

function resolveRepo(target) {
  const dir = path.resolve(target);
  let stat;
  try {
    stat = fs.statSync(dir);
  } catch {
    fail(ERROR_CODES.NOT_FOUND, 'каталог не найден: ' + dir);
  }
  if (!stat.isDirectory()) fail(ERROR_CODES.NOT_FOUND, 'не каталог: ' + dir);
  const top = gitRun(['rev-parse', '--show-toplevel'], dir);
  if (!top.ok || !top.stdout.trim()) {
    fail(ERROR_CODES.CONFIG, 'не git-репозиторий: ' + dir);
  }
  return path.resolve(top.stdout.trim());
}

const currentBranch = (repo) => gitText(['symbolic-ref', '--short', '-q', 'HEAD'], repo);

function validateBranchName(repo, branch, name) {
  if (/^-/.test(branch) || /[\s\x00-\x1f]/.test(branch)) {
    fail(ERROR_CODES.INVALID_ARGUMENT, name + ': недопустимое имя ветки «' + branch + '»');
  }
  if (!gitRun(['check-ref-format', '--branch', branch], repo).ok) {
    fail(ERROR_CODES.INVALID_ARGUMENT, name + ': git не принимает имя ветки «' + branch + '»');
  }
}

/** Изменённые пути дерева (tracked против HEAD + untracked, без ignored). */
function changedPaths(repo) {
  const head = gitRun(['rev-parse', '--verify', 'HEAD'], repo);
  const tracked = head.ok
    ? splitZ(gitRun(['diff', '--name-only', '-z', '--no-renames', 'HEAD'], repo).stdout)
    : splitZ(gitRun(['ls-files', '-z'], repo).stdout);
  const untracked = splitZ(gitRun(['ls-files', '--others', '--exclude-standard', '-z'], repo).stdout);
  return [...new Set([...tracked, ...untracked].map(slash))];
}

/** Пути в индексе (staged) - против HEAD или все файлы индекса у ещё не рождённой ветки. */
function stagedPaths(repo) {
  const head = gitRun(['rev-parse', '--verify', 'HEAD'], repo);
  const result = head.ok
    ? gitRun(['diff', '--cached', '--name-only', '-z', '--no-renames', 'HEAD'], repo)
    : gitRun(['ls-files', '-z'], repo);
  return splitZ(result.stdout).map(slash);
}

/**
 * Собрать инструменты git-цикла над конкретным репозиторием.
 *
 * @param {{root: string, store?: object, actor?: 'user'|'lead'|'agent', agent?: string|null,
 *          cwd?: string|null, now?: () => Date, rulesVersion?: string}} params
 *   root - корень проекта (главный checkout); store - настройки pool.branch, карточки и журнал;
 *   actor/agent - актор вызова (§16.1); cwd - каталог сессии (worktree кодера), по умолчанию root;
 *   now - часы для длительности события; rulesVersion - версия правил в журнале событий.
 */
export function createGitTools({
  root, store = null, actor = 'lead', agent = null, cwd = null,
  now = () => new Date(), rulesVersion = '1',
} = {}) {
  if (typeof root !== 'string' || !root.trim()) throw new TypeError('createGitTools.root: путь к проекту обязателен');
  if (!ACTORS.includes(actor)) throw new TypeError('createGitTools.actor: один из ' + ACTORS.join(', '));
  if (agent !== null && (typeof agent !== 'string' || !agent.trim())) {
    throw new TypeError('createGitTools.agent: непустая строка или null');
  }
  if (actor === 'agent' && agent === null) throw new TypeError('createGitTools.agent: для actor=agent имя агента обязательно');
  if (typeof now !== 'function') throw new TypeError('createGitTools.now: функция часов обязательна');
  requireText(rulesVersion, 'createGitTools.rulesVersion');

  const self = actor === 'agent' ? agent.trim() : null;
  const projectRoot = path.resolve(root);
  const sessionCwd = cwd ? path.resolve(cwd) : projectRoot;
  const poolBranch = () => {
    const value = store?.settings?.get?.('pool.branch', 'main');
    return typeof value === 'string' && value.trim() ? value.trim() : 'main';
  };

  /** Событие журнала: аудит не валит уже состоявшееся действие, ошибка возвращается строкой. */
  function writeEvent(kind, card, payload) {
    const events = store?.events;
    if (!events || typeof events.append !== 'function') return 'store без events';
    try {
      events.append({
        kind, cardId: card ?? null, agent: self, actor, rulesVersion, payload,
      });
      return null;
    } catch (error) {
      return String(error?.message ?? error);
    }
  }

  /** Агент мутирует только внутри своей сессии; lease даёт карточку среза. */
  function assertAgentRepo(repo, action) {
    if (actor !== 'agent') return null;
    if (!isInside(repo, sessionCwd) && !isInside(sessionCwd, repo)) {
      fail(ERROR_CODES.FORBIDDEN,
        action + ': агент ' + self + ' работает только внутри своего дерева ' + sessionCwd + ' (запрошено ' + repo + ')');
    }
    const common = gitText(['rev-parse', '--git-common-dir'], repo);
    const commonDir = common ? path.resolve(repo, common) : null;
    const leases = (commonDir ? readLeases(leaseFileIn(commonDir)) : [])
      .filter((item) => typeof item?.worktree === 'string' && item.worktree.trim());
    const lease = leases.find((item) => isInside(sessionCwd, item.worktree) || isInside(repo, item.worktree))
      ?? leases.find((item) => normalizeWorktree(item.worktree) === normalizeWorktree(sessionCwd));
    return lease ?? null;
  }

  const assertOrchestrator = (action) => {
    if (actor === 'agent') {
      fail(ERROR_CODES.FORBIDDEN,
        action + ': агент ' + self + ' не мержит и не пушит - ему разрешён только commit своего среза (slice_commit)');
    }
  };

  /** Файлы карточки из её описания («файлы: ...») - тот же разбор, что у staged-scope. */
  function cardFiles(cardId, action) {
    const cards = store?.cards;
    if (!cards || typeof cards.get !== 'function') {
      fail(ERROR_CODES.CONFIG, action + ': store без cards - скоуп карточки не проверить');
    }
    let card;
    try {
      card = cards.get(cardId);
    } catch (error) {
      fail(ERROR_CODES.CONFIG, action + ': карточка ' + cardId + ' не прочитана: ' + firstLine(error?.message ?? error));
    }
    if (!card) fail(ERROR_CODES.NOT_FOUND, action + ': карточка не найдена: ' + cardId);
    return parseAllowedFiles(card.note ?? card.description ?? '').map(slash);
  }

  /** Источники скоупа среза: явные файлы, «файлы:» карточки, список брифа - путь обязан попасть в каждый. */
  function scopeSources({ card, files, briefPath }, action) {
    const sources = [];
    if (files.length) sources.push({ name: 'files', patterns: files.map(slash) });
    if (card) {
      const patterns = cardFiles(card, action);
      if (patterns.length) sources.push({ name: 'карточка ' + card, patterns });
    }
    if (briefPath) {
      const file = path.resolve(sessionCwd, briefPath);
      let text;
      try {
        text = fs.readFileSync(file, 'utf8');
      } catch {
        fail(ERROR_CODES.NOT_FOUND, action + ': бриф не читается: ' + file);
      }
      const parsed = parseBriefSlice(text);
      if (parsed.files.length) sources.push({ name: 'бриф ' + briefPath, patterns: parsed.files.map(slash) });
    }
    if (!sources.length) {
      throw new TypeError(action + ': укажи files, card с «файлы:» или brief со списком «Файлы среза»');
    }
    return sources;
  }

  const inScope = (sources, file) => {
    const target = slash(file);
    return sources.every((source) => source.patterns.some((pattern) => matchAllowed(pattern, target)));
  };

  const scopeNames = (sources) => sources.map((source) => source.name).join(' + ');

  /** git_status: ветка, HEAD, upstream, ahead/behind и изменения дерева. Только чтение. */
  function gitStatus(args = {}) {
    if (!isPlainObject(args)) throw new TypeError('git_status: аргументы - объект');
    const repo = resolveRepo(optionalText(args.path, 'git_status.path') ?? sessionCwd);
    const branch = currentBranch(repo);
    const head = gitText(['rev-parse', '--verify', 'HEAD'], repo) || null;
    const upstream = gitText(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], repo) || null;
    let ahead = null;
    let behind = null;
    if (upstream) {
      const counts = gitText(['rev-list', '--left-right', '--count', upstream + '...HEAD'], repo)
        .split(/\s+/).filter(Boolean).map(Number);
      if (counts.length === 2 && counts.every(Number.isFinite)) {
        behind = counts[0];
        ahead = counts[1];
      }
    }
    const changes = parseStatusEntries(gitRun(['status', '--porcelain=v1', '-z'], repo).stdout);
    return {
      ok: true,
      path: repo,
      branch: branch || null,
      detached: !branch,
      head,
      upstream,
      ahead,
      behind,
      clean: changes.length === 0,
      changes,
    };
  }

  /** git_diff: файлы, стат и (по запросу) патч диапазона или рабочего дерева. Только чтение. */
  function gitDiff(args = {}) {
    if (!isPlainObject(args)) throw new TypeError('git_diff: аргументы - объект');
    const repo = resolveRepo(optionalText(args.path, 'git_diff.path') ?? sessionCwd);
    const range = optionalText(args.range, 'git_diff.range');
    const base = optionalText(args.base, 'git_diff.base');
    const branch = optionalText(args.branch, 'git_diff.branch');
    const staged = optionalBoolean(args.staged, 'git_diff.staged') ?? false;
    const patch = optionalBoolean(args.patch, 'git_diff.patch') ?? false;
    const maxLines = integerArg(args.maxLines, 'git_diff.maxLines', 400, 1, 5000);
    if (branch && !base) throw new TypeError('git_diff.branch: нужен base - сравнение base...branch');
    let diffArgs;
    let label;
    if (range) {
      diffArgs = ['diff', range];
      label = range;
    } else if (base && branch) {
      diffArgs = ['diff', base + '...' + branch];
      label = base + '...' + branch;
    } else if (base) {
      diffArgs = ['diff', base];
      label = base;
    } else if (staged) {
      diffArgs = ['diff', '--cached'];
      label = 'staged';
    } else {
      const head = gitRun(['rev-parse', '--verify', 'HEAD'], repo).ok;
      diffArgs = head ? ['diff', 'HEAD'] : ['diff'];
      label = head ? 'working tree (HEAD)' : 'working tree';
    }
    const filesRun = gitRun([...diffArgs, '--name-status', '--no-renames', '-z'], repo);
    if (!filesRun.ok) fail(ERROR_CODES.GIT_FAILED, 'git_diff: ' + firstLine(filesRun.stderr || filesRun.message));
    const files = parseNameStatusZ(filesRun.stdout);
    const stat = gitRun([...diffArgs, '--stat'], repo).stdout.trim();
    const shortstat = gitRun([...diffArgs, '--shortstat'], repo).stdout.trim().replace(/^\s+/, '');
    const result = { ok: true, path: repo, range: label, files, stat, shortstat };
    if (patch) {
      const lines = gitRun([...diffArgs], repo).stdout.split(/\r?\n/);
      result.patch = lines.slice(0, maxLines).join('\n');
      result.patchLines = Math.min(lines.length, maxLines);
      result.truncated = lines.length > maxLines;
    }
    return result;
  }

  /**
   * slice_commit: закоммитить только файлы среза.
   *
   * Скоуп: files + «файлы:» карточки + список брифа (пересечение). Заголовок -
   * Conventional Commits; при карточке scope заголовка обязан быть её id.
   * Хуки не обходятся: --no-verify инструмент не передаёт.
   */
  function sliceCommit(args = {}) {
    if (!isPlainObject(args)) throw new TypeError('slice_commit: аргументы - объект');
    const message = requireText(args.message, 'slice_commit.message');
    const repo = resolveRepo(optionalText(args.path, 'slice_commit.path') ?? sessionCwd);
    const lease = assertAgentRepo(repo, 'slice_commit');
    let card = optionalText(args.card, 'slice_commit.card');
    if (lease?.card) {
      if (card && card !== lease.card) {
        fail(ERROR_CODES.FORBIDDEN,
          'slice_commit: агент ' + self + ' коммитит только свой срез (lease: ' + lease.card + '), запрошено ' + card);
      }
      card = card ?? lease.card;
    }
    // k5966: бриф кодера - «только код». Если он уже получен (маркер контракта в текущем
    // брифе карточки), коммит среза делает оркестратор: кодер присылает отчёт, а не коммит.
    if (actor === 'agent' && card) {
      const briefText = (() => {
        try { return String(store?.briefs?.current?.(card)?.text ?? ''); } catch { return ''; }
      })();
      if (briefText.toLowerCase().includes(CODER_CONTRACT_MARKER)) {
        fail(ERROR_CODES.FORBIDDEN,
          'slice_commit: кодер ' + self + ' не коммитит - по брифу обвязку (коммит/мерж/журналы) делает оркестратор; пришли отчёт');
      }
    }
    const files = stringList(args.files, 'slice_commit.files');
    const briefPath = optionalText(args.brief, 'slice_commit.brief');
    const numbers = args.numbers === undefined ? undefined : args.numbers;
    if (numbers !== undefined && !isPlainObject(numbers)) {
      throw new TypeError('slice_commit.numbers: объект чисел обязателен');
    }
    const artifacts = args.artifacts === undefined ? undefined : stringList(args.artifacts, 'slice_commit.artifacts');
    const summary = optionalText(args.summary, 'slice_commit.summary');

    // Заголовок проверяется до чтения карточки: дешёвая ошибка не зависит от store.
    const problem = commitSubjectProblem(message);
    if (problem) fail(ERROR_CODES.MESSAGE, 'slice_commit: ' + problem);
    if (card) {
      const subject = commitSubject(message);
      const matched = subject.match(/^[a-z]+(?:\(([^)]*)\))?!?: /);
      if (!matched || matched[1] !== card) {
        fail(ERROR_CODES.MESSAGE,
          'slice_commit: scope заголовка должен быть ' + card + ' - например feat(' + card + '): ...');
      }
    }
    const sources = scopeSources({ card, files, briefPath }, 'slice_commit');

    const stagedBefore = stagedPaths(repo);
    const offBefore = stagedBefore.filter((file) => !inScope(sources, file));
    if (offBefore.length) {
      fail(ERROR_CODES.SCOPE,
        'slice_commit: в индексе уже файлы вне среза (' + scopeNames(sources) + '): ' + offBefore.join(', ')
        + ' - убери их: git restore --staged <файл>');
    }
    const mine = changedPaths(repo).filter((file) => inScope(sources, file));
    if (!mine.length) {
      fail(ERROR_CODES.NOTHING_TO_COMMIT,
        'slice_commit: нет изменённых файлов среза (' + scopeNames(sources) + ') - коммитить нечего');
    }
    const added = gitRun(['add', '-A', '--', ...mine], repo);
    if (!added.ok) fail(ERROR_CODES.COMMIT_FAILED, 'slice_commit: git add: ' + firstLines(added.stderr || added.message));
    const staged = stagedPaths(repo);
    const off = staged.filter((file) => !inScope(sources, file));
    if (off.length) {
      fail(ERROR_CODES.SCOPE, 'slice_commit: после git add в индексе файлы вне среза: ' + off.join(', '));
    }
    if (!staged.length) fail(ERROR_CODES.NOTHING_TO_COMMIT, 'slice_commit: индекс пуст после git add');

    const commit = gitRun(['commit', '-m', message], repo);
    if (!commit.ok) {
      const output = commit.stderr || commit.stdout || commit.message;
      const hook = /pre-commit|commit-msg|guard|хук/i.test(output)
        ? ' (отказ хука; --no-verify инструмент не подставляет)'
        : '';
      fail(ERROR_CODES.COMMIT_FAILED,
        'slice_commit: git commit не прошёл' + hook + ': ' + firstLines(output, 8));
    }
    const sha = gitText(['rev-parse', 'HEAD'], repo);
    const shortstat = gitText(['show', '--shortstat', '--format=', 'HEAD'], repo).replace(/^\s+/, '');
    // k5911: сдача среза пишет ready_for_accept (числа тестов - из аргумента или последнего test_run).
    let eventError = null;
    if (card) {
      let runNumbers = numbers;
      if (runNumbers === undefined && typeof store?.events?.list === 'function') {
        try {
          const runs = store.events.list({ kind: 'test_run', cardId: card, limit: 50 });
          // k5976: финальный прогон - прогон самого кодера среза: test_run пишут и ревьюер,
          // и финализация, а порядок store - свежие первыми. Без известного агента - последний.
          const owner = typeof store?.cards?.get === 'function' ? (store.cards.get(card)?.currentAgent ?? null) : null;
          const measured = runs.filter((event) => Number.isInteger(event.payload?.passed) && Number.isInteger(event.payload?.failed));
          const last = (owner ? measured.find((event) => event.agent === owner) : null) ?? measured[0];
          if (last) runNumbers = { passed: last.payload.passed, failed: last.payload.failed };
        } catch { /* журнал недоступен - запишем пустые числа */ }
      }
      const payload = {
        commitRef: sha,
        numbers: runNumbers ?? {},
        artifacts: artifacts ?? staged,
        ...(summary ? { summary } : {}),
      };
      eventError = writeEvent('ready_for_accept', card, payload);
    }
    return {
      ok: true,
      sha,
      branch: currentBranch(repo) || null,
      card: card ?? null,
      files: staged,
      message: commitSubject(message),
      shortstat,
      ...(eventError ? { eventError } : {}),
    };
  }

  /**
   * slice_merge: влить ветку среза в ветку цикла (pool.branch) мержем --no-ff.
   *
   * Только user/lead. Ветку не переключает: текущая ветка репозитория обязана быть
   * целевой. Грязное дерево и конфликт - отказ с откатом (merge --abort) и событием
   * integrate_attempt/integrate_ok/integrate_refusal в журнале.
   */
  function sliceMerge(args = {}) {
    if (!isPlainObject(args)) throw new TypeError('slice_merge: аргументы - объект');
    assertOrchestrator('slice_merge');
    const branch = requireText(args.branch, 'slice_merge.branch');
    const target = optionalText(args.target, 'slice_merge.target') ?? poolBranch();
    const repo = resolveRepo(optionalText(args.path, 'slice_merge.path') ?? projectRoot);
    const card = optionalText(args.card, 'slice_merge.card');
    const noFf = optionalBoolean(args.noFf, 'slice_merge.noFf') ?? true;
    validateBranchName(repo, branch, 'slice_merge.branch');
    validateBranchName(repo, target, 'slice_merge.target');
    if (branch === target) throw new TypeError('slice_merge: ветка среза и целевая ветка совпадают («' + branch + '»)');
    const current = currentBranch(repo);
    if (current !== target) {
      fail(ERROR_CODES.BRANCH,
        'slice_merge: ' + repo + ' на ветке «' + (current || 'detached HEAD') + '», а мерж только в «' + target
        + '» - переключись сам (инструмент ветки не меняет)');
    }
    const targetSha = gitText(['rev-parse', 'HEAD'], repo);
    const dirty = parseStatusEntries(gitRun(['status', '--porcelain=v1', '-z'], repo).stdout);
    if (dirty.length) {
      const detail = 'грязное дерево: ' + dirty.slice(0, 5).map((entry) => entry.code + ' ' + entry.path).join('; ');
      const eventError = writeEvent('integrate_refusal', card, { reason: 'dirty', detail, sourceBranch: target });
      fail(ERROR_CODES.DIRTY, 'slice_merge: ' + detail + (eventError ? ' (событие не записано: ' + eventError + ')' : ''));
    }
    const branchSha = gitText(['rev-parse', '--verify', branch + '^{commit}'], repo);
    if (!branchSha) fail(ERROR_CODES.NOT_FOUND, 'slice_merge: ветка не найдена: ' + branch);
    if (gitRun(['merge-base', '--is-ancestor', branch, 'HEAD'], repo).ok) {
      return {
        ok: true, merged: false, upToDate: true, branch, target, commitRef: targetSha, files: 0,
        message: 'ветка ' + branch + ' уже влита в ' + target,
      };
    }
    let message = optionalText(args.message, 'slice_merge.message');
    if (message) {
      const problem = commitSubjectProblem(message);
      if (problem) fail(ERROR_CODES.MESSAGE, 'slice_merge: ' + problem);
    } else {
      message = card ? 'chore(' + card + '): merge ' + branch : 'chore: merge ' + branch;
    }
    const started = toDate(now());
    const attemptError = writeEvent('integrate_attempt', card, { branch, commitRef: branchSha, sourceBranch: target });
    const merged = gitRun(['merge', ...(noFf ? ['--no-ff'] : []), '-m', message, branch], repo);
    if (!merged.ok) {
      const conflicted = splitZ(gitRun(['diff', '--name-only', '--diff-filter=U', '-z'], repo).stdout).map(slash);
      gitRun(['merge', '--abort'], repo);
      const detail = conflicted.length
        ? 'конфликт в: ' + conflicted.join(', ')
        : 'мерж не прошёл: ' + firstLines(merged.stderr || merged.stdout || merged.message);
      const eventError = writeEvent('integrate_refusal', card, { reason: 'conflict', detail, sourceBranch: target });
      const code = conflicted.length ? ERROR_CODES.MERGE_CONFLICT : ERROR_CODES.MERGE_FAILED;
      fail(code,
        'slice_merge: ' + detail + '; дерево возвращено к ' + String(targetSha).slice(0, 10)
        + (eventError ? ' (событие не записано: ' + eventError + ')' : ''));
    }
    const commitRef = gitText(['rev-parse', 'HEAD'], repo);
    const files = splitZ(gitRun(['diff', '--name-only', '-z', 'HEAD^1', 'HEAD'], repo).stdout).length;
    const durationSec = Math.max(0, Math.round((toDate(now()).getTime() - started.getTime()) / 1000));
    const eventError = writeEvent('integrate_ok', card, { branch, commitRef, sourceBranch: target, durationSec, files });
    return {
      ok: true,
      merged: true,
      upToDate: false,
      branch,
      target,
      commitRef,
      files,
      durationSec,
      message: commitSubject(message),
      ...(attemptError ? { attemptEventError: attemptError } : {}),
      ...(eventError ? { eventError } : {}),
    };
  }

  /**
   * git_push: отправить ветку цикла в remote обычным git push.
   *
   * Только user/lead и confirm:true. Pre-push хук и CI-гейт не обходятся:
   * --no-verify не подставляется, отказ хука возвращается как GIT_PUSH_FAILED.
   */
  function gitPush(args = {}) {
    if (!isPlainObject(args)) throw new TypeError('git_push: аргументы - объект');
    assertOrchestrator('git_push');
    if (args.confirm !== true) {
      fail(ERROR_CODES.CONFIRM_REQUIRED, 'git_push: confirm:true обязателен - пуш меняет внешнее состояние');
    }
    const branch = optionalText(args.branch, 'git_push.branch') ?? poolBranch();
    const remote = optionalText(args.remote, 'git_push.remote') ?? 'origin';
    const repo = resolveRepo(optionalText(args.path, 'git_push.path') ?? projectRoot);
    const card = optionalText(args.card, 'git_push.card');
    const dryRun = optionalBoolean(args.dryRun, 'git_push.dryRun') ?? false;
    validateBranchName(repo, branch, 'git_push.branch');
    if (/[\s\x00-\x1f]/.test(remote) || remote.startsWith('-')) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'git_push.remote: недопустимое имя remote «' + remote + '»');
    }
    const sha = gitText(['rev-parse', '--verify', branch + '^{commit}'], repo);
    if (!sha) fail(ERROR_CODES.NOT_FOUND, 'git_push: ветка не найдена: ' + branch);
    if (!gitRun(['remote', 'get-url', remote], repo).ok) {
      fail(ERROR_CODES.NOT_FOUND, 'git_push: remote не найден: ' + remote);
    }
    const upstream = gitText(['rev-parse', '--abbrev-ref', branch + '@{upstream}'], repo);
    let aheadCommits = null;
    if (upstream) {
      const count = Number(gitText(['rev-list', '--count', upstream + '..' + branch], repo));
      if (Number.isFinite(count)) aheadCommits = count;
    }
    const pushArgs = ['push', ...(dryRun ? ['--dry-run'] : []), ...(upstream ? [] : ['-u']), remote, branch];
    const pushed = gitRun(pushArgs, repo, { DSH_ORCHESTRATOR_PUSH_EVENT: '1' });
    if (!pushed.ok) {
      const output = (pushed.stderr || pushed.stdout || pushed.message).trim();
      const hook = /pre-push|запрещён|хук|hook/i.test(output)
        ? ' (отказ хука/CI-гейта; инструмент не подменяет его на --no-verify)'
        : '';
      fail(ERROR_CODES.PUSH_FAILED, 'git_push: git ' + pushArgs.join(' ') + ' не прошёл' + hook + ': ' + firstLines(output, 8));
    }
    const upToDate = /Everything up-to-date/i.test(pushed.stdout + pushed.stderr);
    const remoteSha = gitText(['rev-parse', '--verify', 'refs/remotes/' + remote + '/' + branch], repo) || null;
    const eventError = dryRun ? null : writeEvent('push', card, {
      branch, sha, ...(aheadCommits === null ? {} : { aheadCommits }),
    });
    return {
      ok: true,
      branch,
      remote,
      sha,
      remoteSha,
      aheadCommits,
      pushed: !upToDate,
      upToDate,
      dryRun,
      output: (pushed.stdout || pushed.stderr).trim(),
      ...(eventError ? { eventError } : {}),
    };
  }

  return Object.freeze({ gitStatus, gitDiff, sliceCommit, sliceMerge, gitPush });
}
