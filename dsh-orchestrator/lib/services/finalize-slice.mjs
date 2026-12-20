/**
 * k5968: авто-финализация среза - один вызов вместо ручной обвязки оркестратора.
 *
 * После отчёта кодера оркестратору не нужно по отдельности: коммитить worktree,
 * гонять тесты, мержить ветку в ветку цикла, писать события и двигать карточку.
 * Сервис делает это идемпотентно, а любое препятствие возвращает отказ с причиной:
 *  - EMPTY  - в worktree нет изменений и ветка не впереди ветки цикла;
 *  - FILES  - изменения вне списка среза (карточка «файлы:», бриф, аргумент);
 *  - TESTS  - тесты среза не заданы или красные (прогон записан в test_run);
 *  - CONFLICT/CI/DIRTY - мерж не прошёл (события integrate_* пишет integrateSlice);
 *  - TESTS_AFTER_MERGE - тесты после мержа красные; безопасный мерж откачен.
 *
 * Что не делает: не пушит, не закрывает итерацию и не переводит карточку в Done -
 * это следующие штатные шаги оркестратора. Карточку двигает слой инструмента.
 *
 * Замер: успешная финализация ставит замер кодера на паузу (сегмент закрыт, замер
 * открыт до закрытия работы по карточке); отказ замер не трогает - работа продолжается.
 */
import path from 'node:path';
import { spawnSync } from 'node:child_process';

import { mainCheckoutRoot } from '../session-files.mjs';
import { commitMessage, cycleBranch, shortSha } from '../process/slice-cycle.mjs';
import { sliceTestCommands } from '../process/coder-brief.mjs';
import { liteScopeProblems, matchAllowed, parseAllowedFiles, parseBriefSlice, PROCESS_ALWAYS_ALLOWED } from '../process/staged-scope.mjs';
import { parseTestCounts } from '../process/test-run.mjs';
import { DEFAULT_CONFIG } from '../config/defaults.mjs';
import { presetNameFor } from '../flow-engine/flow-defaults.mjs';
import { commitSubjectProblem } from '../guard/lib/hooks.mjs';
import { isLeaseLive, leaseFileIn, normalizeWorktree, readLeases } from '../worktree-lease.mjs';
import { pauseMeasurement } from './measurement-lifecycle.mjs';
import { integrateSlice } from './integrate.mjs';

/** Отказы финализации: код - машинный, message - человеческий. */
export const FINALIZE_REFUSAL_CODES = Object.freeze([
  'CARD', 'WORKTREE', 'EMPTY', 'FILES', 'LITE', 'MESSAGE', 'COMMIT', 'TESTS', 'DIRTY', 'CI', 'CONFLICT', 'TESTS_AFTER_MERGE',
]);

const MAX_BUFFER = 32 * 1024 * 1024;
const DEFAULT_TEST_TIMEOUT_MIN = 20;
const OUTPUT_TAIL = 4000;

const slash = (value) => String(value ?? '').replace(/\\/g, '/');
const splitZ = (text) => String(text ?? '').split('\0').filter(Boolean);
const iso = (at) => (at instanceof Date ? at : new Date(at)).toISOString();
const tail = (text, limit = OUTPUT_TAIL) => {
  const value = String(text ?? '');
  return value.length <= limit ? value : '…' + value.slice(value.length - limit);
};
const refusal = (code, message, details = {}) => {
  if (!FINALIZE_REFUSAL_CODES.includes(code)) throw new TypeError('finalizeSlice: неизвестный код отказа ' + code);
  return { ok: false, code, message, ...details };
};

/** git в каталоге: {ok, status, stdout, stderr}; ошибка процесса не бросает исключение. */
function defaultGit(cwd, args) {
  const result = spawnSync('git', args, {
    cwd, encoding: 'utf8', maxBuffer: MAX_BUFFER, windowsHide: true,
  });
  return {
    ok: result.status === 0,
    status: result.status ?? 1,
    stdout: String(result.stdout ?? ''),
    stderr: String(result.stderr ?? ''),
    message: result.error ? String(result.error.message ?? result.error) : '',
  };
}

/** Команда тестов: оболочка нужна для «cd backend && mvn ...» и пайпов. */
function defaultRun(command, cwd, timeoutMs) {
  const started = Date.now();
  const result = spawnSync(command, {
    cwd, shell: true, encoding: 'utf8', timeout: timeoutMs,
    maxBuffer: MAX_BUFFER, windowsHide: true,
  });
  const timedOut = result.error?.code === 'ETIMEDOUT';
  const output = [result.stdout ?? '', result.stderr ?? ''].filter(Boolean).join('\n').trim();
  return {
    exitCode: timedOut ? 124 : (result.status ?? (result.error ? 1 : 0)),
    output,
    durationSec: Math.max(0, Math.round((Date.now() - started) / 1000)),
    timedOut,
  };
}

/** Изменённые пути дерева: tracked против HEAD плюс untracked (без ignored). */
function changedPaths(git, cwd) {
  const head = git(cwd, ['rev-parse', '--verify', 'HEAD']);
  const tracked = head.ok
    ? splitZ(git(cwd, ['diff', '--name-only', '-z', '--no-renames', 'HEAD']).stdout)
    : splitZ(git(cwd, ['ls-files', '-z']).stdout);
  const untracked = splitZ(git(cwd, ['ls-files', '--others', '--exclude-standard', '-z']).stdout);
  return [...new Set([...tracked, ...untracked].map(slash))];
}

/** Файлы в индексе (staged). */
function stagedPaths(git, cwd) {
  const head = git(cwd, ['rev-parse', '--verify', 'HEAD']);
  const out = head.ok
    ? git(cwd, ['diff', '--cached', '--name-only', '-z', '--no-renames', 'HEAD']).stdout
    : git(cwd, ['ls-files', '-z']).stdout;
  return splitZ(out).map(slash);
}

/** Событие журнала: сбой журнала не отменяет уже сделанный git-шаг. */
function writeEvent(store, { kind, cardId, agent = null, actor = 'system', payload, at }) {
  if (!store?.events?.append) return null;
  try {
    return store.events.append({
      kind, ts: iso(at), cardId: cardId ?? null, agent, actor, rulesVersion: '1', payload,
    });
  } catch {
    return null;
  }
}

/** Список файлов среза: явный аргумент -> «файлы:» карточки -> список брифа. */
export function resolveScopePatterns({ files = [], card = null, brief = '' } = {}) {
  const explicit = (files ?? []).map(slash).map((file) => file.trim()).filter(Boolean);
  if (explicit.length) return { patterns: explicit, source: 'files' };
  const fromCard = parseAllowedFiles(card?.note ?? card?.description ?? '');
  if (fromCard.length) return { patterns: fromCard, source: 'card' };
  const fromBrief = parseBriefSlice(brief).files.map(slash);
  if (fromBrief.length) return { patterns: fromBrief, source: 'brief' };
  return { patterns: [], source: null };
}

/** Путь в списке среза: список карточки плюс процессные файлы, которые срез коммитит всегда. */
export function inSliceScope(file, patterns = []) {
  return [...PROCESS_ALWAYS_ALLOWED, ...patterns].some((pattern) => matchAllowed(pattern, slash(file)));
}

/** Тип коммита из типа карточки: незнакомый вид остаётся feat. */
export function commitTypeOf(card = null) {
  const type = String(card?.type ?? '').toLowerCase();
  if (['bug', 'fix', 'hotfix'].includes(type)) return 'fix';
  if (['test', 'tests'].includes(type)) return 'test';
  if (['docs', 'doc'].includes(type)) return 'docs';
  if (['chore', 'refactor', 'ci', 'perf'].includes(type)) return type;
  return 'feat';
}

/**
 * Worktree среза: явный путь -> lease карточки -> lease агента -> текущий каталог сессии,
 * если он linked worktree того же репозитория. Возвращает {path, lease, main} или {error}.
 */
export function resolveSliceWorktree({ root, card = '', agent = null, worktree = null, cwd = null, git = defaultGit } = {}) {
  const main = mainCheckoutRoot(root);
  if (worktree) {
    const dir = path.resolve(worktree);
    const top = git(dir, ['rev-parse', '--show-toplevel']);
    if (!top.ok) return { error: 'не git-дерево: ' + dir };
    return { path: path.resolve(top.stdout.trim()), lease: null, main };
  }
  const common = git(root, ['rev-parse', '--git-common-dir']);
  const commonDir = common.ok ? path.resolve(root, common.stdout.trim()) : null;
  const leases = commonDir ? readLeases(leaseFileIn(commonDir)) : [];
  const live = leases.filter((lease) => isLeaseLive(lease));
  const candidates = [
    ...live.filter((lease) => card && lease.card === card),
    ...live.filter((lease) => agent && lease.owner === agent),
    ...leases.filter((lease) => card && lease.card === card),
    ...leases.filter((lease) => agent && lease.owner === agent),
  ];
  const lease = candidates[0] ?? null;
  if (lease?.worktree) return { path: path.resolve(lease.worktree), lease, main };
  if (cwd) {
    const top = git(cwd, ['rev-parse', '--show-toplevel']);
    const cwdCommon = git(cwd, ['rev-parse', '--git-common-dir']);
    if (top.ok && cwdCommon.ok && commonDir
      && normalizeWorktree(path.resolve(cwd, cwdCommon.stdout.trim())) === normalizeWorktree(commonDir)) {
      const dir = path.resolve(top.stdout.trim());
      if (normalizeWorktree(dir) !== normalizeWorktree(main)) return { path: dir, lease: null, main };
    }
  }
  return { error: 'worktree карточки не найден: lease нет - передай worktree явно' };
}

/** Бриф карточки: текст или пустая строка (бриф не обязателен). */
function briefOf(store, card) {
  try {
    return String(store?.briefs?.current?.(card)?.text ?? '');
  } catch {
    return '';
  }
}

/** Прошлый сданный срез карточки: ready_for_accept с коммитом. */
function lastReadyCommit(store, card) {
  try {
    return store.events.list({ cardId: card, kind: 'ready_for_accept', limit: 20 })
      .map((event) => event.payload?.commitRef)
      .find((ref) => typeof ref === 'string' && ref.trim()) ?? null;
  } catch {
    return null;
  }
}

/** Коммит-предок цели: true/false, null - git не ответил. */
function isAncestor(git, cwd, commit, target) {
  const result = git(cwd, ['merge-base', '--is-ancestor', String(commit), String(target)]);
  return result.ok ? true : (result.status === 1 ? false : null);
}

/**
 * k6001: объём диффа в строках по --numstat - добавленные + удалённые.
 * Бинарный файл git отдаёт как «-\t-»: он не измеряется и в объём не входит.
 */
export function numstatLines(output) {
  let total = 0;
  for (const row of String(output ?? '').split(/\r?\n/).filter(Boolean)) {
    const [added, deleted] = row.split('\t');
    const lines = Number(added) + Number(deleted);
    if (Number.isFinite(lines)) total += lines;
  }
  return total;
}

/** Итоговые числа прогонов: сумма по командам; unknown - счётчики не распознаны. */
function numbersOf(runs = []) {
  const known = runs.filter((run) => run.counts);
  if (!known.length) return { passed: 0, failed: runs.some((run) => run.exitCode !== 0) ? 1 : 0 };
  return {
    passed: known.reduce((sum, run) => sum + run.counts.passed, 0),
    failed: known.reduce((sum, run) => sum + run.counts.failed, 0),
  };
}

/**
 * Финализировать срез карточки одним вызовом.
 *
 * @param {{store: object, root: string, card: string, agent?: string|null, worktree?: string|null,
 *   cwd?: string|null, files?: string[], tests?: string[], message?: string|null,
 *   merge?: boolean, skipTests?: boolean, dryRun?: boolean, verifyCommit?: boolean,
 *   preCheck?: boolean|null, testTimeoutMin?: number, actor?: string, settings?: object|null,
 *   now?: () => Date, git?: Function, run?: Function}} options
 * @returns {{ok: true, card: string, agent: string|null, worktree: string, branch: string,
 *   target: string, commit: object, tests: object|null, merge: object|null,
 *   postMergeTests: object|null, cardOutcome: string, durationSec: number, noop?: boolean}
 *   | {ok: false, code: string, message: string, stage?: string, details?: object}}
 */
export function finalizeSlice(options = {}) {
  const {
    store, root, card, agent = null, worktree = null, cwd = null,
    files = [], tests = [], message = null, merge = true, skipTests = false,
    dryRun = false, verifyCommit = false, preCheck = null, testTimeoutMin = DEFAULT_TEST_TIMEOUT_MIN,
    actor = 'lead', settings = null,
    now = () => new Date(), git = defaultGit, run = defaultRun,
  } = options;
  if (!store || typeof store.cards?.get !== 'function') throw new TypeError('finalizeSlice.store: нужен открытый store');
  if (typeof root !== 'string' || !root.trim()) throw new TypeError('finalizeSlice.root: путь проекта обязателен');
  if (typeof card !== 'string' || !card.trim()) throw new TypeError('finalizeSlice.card: id карточки обязателен');
  const at = now();
  const startedMs = at.getTime();
  const finish = (value) => ({ ...value, durationSec: Math.max(0, Math.round((now().getTime() - startedMs) / 1000)) });

  const cardRow = store.cards.get(card);
  if (!cardRow) return finish(refusal('CARD', 'карточка не найдена: ' + card));
  const column = store.columns?.get?.(cardRow.columnId) ?? null;
  if (/^done$/i.test(String(column?.title ?? '').trim())) {
    return finish({ ok: true, noop: true, card, agent, worktree: worktree ?? '', branch: '', target: '', commit: null, tests: null, merge: null, postMergeTests: null, cardOutcome: 'done', message: 'карточка уже в Done' });
  }

  const resolved = resolveSliceWorktree({ root, card, agent, worktree, cwd, git });
  if (resolved.error) return finish(refusal('WORKTREE', resolved.error));
  const wt = resolved.path;
  const main = resolved.main;
  const owner = resolved.lease?.owner ?? agent ?? cardRow.currentAgent ?? null;

  const target = cycleBranch(store.settings?.get?.('pool.branch', 'main'));
  const branchRun = git(wt, ['branch', '--show-current']);
  const branch = branchRun.stdout.trim();
  if (!branch) return finish(refusal('WORKTREE', 'detached HEAD в ' + wt + ': коммит среза невозможен'));
  if (branch === target) {
    return finish(refusal('WORKTREE', 'worktree на ветке цикла ' + target + ': срез коммитится в СВОЮ ветку кодера'));
  }

  const brief = briefOf(store, card);
  const scope = resolveScopePatterns({ files, card: cardRow, brief });
  if (!scope.patterns.length) {
    return finish(refusal('FILES', 'список файлов среза неизвестен: у карточки нет «файлы:», брифа нет, files не переданы'));
  }
  const preCheckOn = preCheck ?? (settings ?? store.settings)?.get?.('integrate.preCheck', true) === true;

  /** Снимок настроек: store-репозиторий или готовый объект плоских ключей (тесты, сервис). */
  const settingsSnapshot = () => {
    const source = settings ?? store.settings;
    if (typeof source?.all === 'function') return source.all();
    return source && typeof source === 'object' ? source : {};
  };

  /**
   * k6001: lite-срез ограничен liteWork.maxFiles/maxLines по фактическому объёму.
   * Правило одно и то же с legacy-путём (liteScopeProblems). Режим карточки определяет
   * пресет флоу, а не legacy-переключатель liteWork.enabled: числовой потолок действует
   * и при выключенном lite-потоке - иначе лимит молча перестаёт защищать lite-карточку.
   */
  const liteRefusal = (files, lines) => {
    const snapshot = settingsSnapshot();
    if (presetNameFor(cardRow, snapshot) !== 'lite') return null;
    const cfg = {
      maxFiles: snapshot['liteWork.maxFiles'] ?? DEFAULT_CONFIG.liteWork.maxFiles,
      maxLines: snapshot['liteWork.maxLines'] ?? DEFAULT_CONFIG.liteWork.maxLines,
    };
    const problems = liteScopeProblems({ cfg, changed: { files, lines } });
    if (!problems.length) return null;
    return finish(refusal('LITE', 'lite-срез превышает лимиты liteWork: ' + problems.join('; '), {
      stage: 'commit',
      details: { files: files.length, lines, maxFiles: cfg.maxFiles, maxLines: cfg.maxLines },
    }));
  };

  const dirty = changedPaths(git, wt);
  let commitSha = null;
  let commitCreated = false;
  let sliceFiles = [];
  if (dirty.length) {
    const outside = dirty.filter((file) => !inSliceScope(file, scope.patterns));
    if (outside.length && !preCheckOn) {
      return finish(refusal('FILES', 'изменения вне списка среза (' + scope.source + '): ' + outside.join(', '), {
        stage: 'commit', details: { outside, scope: scope.patterns, source: scope.source },
      }));
    }
    if (outside.length) {
      writeEvent(store, {
        kind: 'integrate_files_augmented', cardId: card, agent: owner, actor,
        payload: { files: outside, source: 'finalize_slice git status' }, at,
      });
    }
    if (dryRun) {
      const planned = dirty.filter((file) => preCheckOn || inSliceScope(file, scope.patterns));
      return finish({
        ok: true, dryRun: true, card, agent: owner, worktree: wt, branch, target,
        commit: { sha: git(wt, ['rev-parse', 'HEAD']).stdout.trim(), created: false, files: planned, shortstat: '(план)' },
        tests: null, merge: null, postMergeTests: null, cardOutcome: 'stay',
        message: 'план: закоммитить ' + planned.length + ' файлов',
      });
    }
    const stagedBefore = stagedPaths(git, wt);
    const foreignBefore = stagedBefore.filter((file) => !inSliceScope(file, scope.patterns));
    if (foreignBefore.length && !preCheckOn) {
      return finish(refusal('FILES', 'в индексе уже файлы вне среза: ' + foreignBefore.join(', '), {
        stage: 'commit', details: { staged: foreignBefore },
      }));
    }
    const toAdd = dirty.filter((file) => preCheckOn || inSliceScope(file, scope.patterns));
    const added = git(wt, ['add', '--', ...toAdd]);
    if (!added.ok) return finish(refusal('COMMIT', 'git add не прошёл: ' + (added.stderr || added.message).trim().split(/\r?\n/)[0]));
    const staged = stagedPaths(git, wt);
    const foreign = staged.filter((file) => !inSliceScope(file, scope.patterns));
    if (foreign.length && !preCheckOn) {
      return finish(refusal('FILES', 'после git add в индексе файлы вне среза: ' + foreign.join(', '), { stage: 'commit' }));
    }
    if (!staged.length) return finish(refusal('EMPTY', 'индекс пуст после git add: коммитить нечего', { stage: 'commit' }));
    const liteStop = liteRefusal(staged, numstatLines(git(wt, ['diff', '--cached', '--numstat']).stdout));
    if (liteStop) return liteStop;
    const summary = String(cardRow.title ?? '').trim() || 'срез';
    const text = message ?? commitMessage({ card, type: commitTypeOf(cardRow), summary });
    const problem = commitSubjectProblem(text);
    if (problem) return finish(refusal('MESSAGE', 'заголовок коммита: ' + problem, { stage: 'commit' }));
    const committed = git(wt, ['commit', ...(verifyCommit ? [] : ['--no-verify']), '-m', text]);
    if (!committed.ok) {
      const output = (committed.stderr || committed.stdout || committed.message).trim();
      return finish(refusal('COMMIT', 'git commit не прошёл: ' + tail(output, 800), { stage: 'commit' }));
    }
    commitCreated = true;
    sliceFiles = staged;
  } else {
    const ahead = Number(git(wt, ['rev-list', '--count', target + '..HEAD']).stdout.trim() || 0);
    if (!ahead) {
      const prior = lastReadyCommit(store, card);
      if (prior && isAncestor(git, main, prior, target) === true) {
        return finish({
          ok: true, noop: true, card, agent: owner, worktree: wt, branch, target,
          commit: { sha: prior, created: false, files: [], shortstat: '' },
          tests: null, merge: { merged: true, upToDate: true, commitRef: prior },
          postMergeTests: null, cardOutcome: 'stay', message: 'срез уже сдан и влит: ' + shortSha(prior),
        });
      }
      return finish(refusal('EMPTY', 'в ' + wt + ' нет изменений, и ветка ' + branch + ' не впереди ' + target + ': срез пуст', { stage: 'commit' }));
    }
    const diffFiles = splitZ(git(wt, ['diff', '--name-only', '-z', '--no-renames', target + '...HEAD']).stdout).map(slash);
    const outside = diffFiles.filter((file) => !inSliceScope(file, scope.patterns));
    if (outside.length && !preCheckOn) {
      return finish(refusal('FILES', 'закоммиченные файлы ветки вне списка среза: ' + outside.join(', '), { stage: 'commit', details: { outside } }));
    }
    if (outside.length) {
      writeEvent(store, {
        kind: 'integrate_files_augmented', cardId: card, agent: owner, actor,
        payload: { files: outside, source: 'finalize_slice git diff ' + target + '...' + branch }, at,
      });
    }
    const liteStop = liteRefusal(diffFiles, numstatLines(git(wt, ['diff', '--numstat', target + '...HEAD']).stdout));
    if (liteStop) return liteStop;
    sliceFiles = diffFiles;
  }
  commitSha = git(wt, ['rev-parse', 'HEAD']).stdout.trim();
  const shortstat = git(wt, ['show', '--shortstat', '--format=', commitSha]).stdout.trim().replace(/^\s+/, '');
  if (dryRun) {
    return finish({
      ok: true, dryRun: true, card, agent: owner, worktree: wt, branch, target,
      commit: { sha: commitSha, created: commitCreated, files: sliceFiles, shortstat },
      tests: null, merge: null, postMergeTests: null, cardOutcome: 'stay', message: 'план: commit ' + shortSha(commitSha),
    });
  }

  /** Команды тестов среза: явные, затем карточка/бриф, затем минимальная команда по файлам. */
  const sliceCommands = () => sliceTestCommands({ explicit: tests, taskText: brief, card: cardRow, files: sliceFiles });

  /** Прогон команд с записью test_run: останавливается на первой красной, сводка - итог. */
  const runTests = (commands, cwd) => {
    const timeoutMs = Math.max(1, Number(testTimeoutMin) || DEFAULT_TEST_TIMEOUT_MIN) * 60000;
    const runs = [];
    for (const command of commands) {
      const result = run(command, cwd, timeoutMs);
      const counts = parseTestCounts(result.output);
      writeEvent(store, {
        kind: 'test_run', cardId: card, agent: owner, actor,
        payload: {
          passed: counts?.passed ?? 0,
          failed: counts?.failed ?? (result.exitCode === 0 ? 0 : 1),
          durationSec: result.durationSec,
          cmd: command.length > 300 ? command.slice(0, 300) : command,
        },
        at: now(),
      });
      runs.push({ command, ...result, counts });
      if (result.exitCode !== 0) break;
    }
    return {
      runs,
      summary: {
        commands: runs.map(({ command, exitCode, durationSec, counts, timedOut }) => ({ command, exitCode, durationSec, counts, timedOut: timedOut === true })),
        ...numbersOf(runs),
      },
    };
  };

  // Тесты ДО мержа: красный срез не попадает в ветку цикла.
  let testResult = null;
  if (!skipTests) {
    const commands = sliceCommands();
    if (!commands.length) {
      return finish(refusal('TESTS', 'тесты среза не заданы: нет «Тесты:/Проверки:» в карточке или брифе и tests не передан', { stage: 'tests' }));
    }
    const { runs, summary } = runTests(commands, wt);
    testResult = summary;
    const red = runs.find((entry) => entry.exitCode !== 0);
    if (red) {
      return finish(refusal('TESTS', 'тесты среза красные (' + (red.timedOut ? 'таймаут' : 'exit ' + red.exitCode) + '): ' + red.command, {
        stage: 'tests', details: { numbers: summary, output: tail(red.output), tests: testResult },
      }));
    }
  }

  // Мерж в ветку цикла - тем же сервисом, что ручной integrate (события integrate_*).
  let mergeResult = null;
  let targetShaBefore = null;
  if (merge) {
    targetShaBefore = git(main, ['rev-parse', 'HEAD']).stdout.trim();
    const ciStatus = store.ciStatus?.get?.(target) ?? null;
    const ciRedCard = (cardRow.tags ?? []).includes('ci-red');
    const integrated = integrateSlice({
      store, cardId: card, branch, repo: main, sourceBranch: target,
      expectedFiles: scope.patterns, preCheck: preCheckOn, ciStatus, ciRedCard,
      now: now(), settings: settings ?? store.settings,
      mergeMessage: 'chore(' + card + '): merge ' + branch,
    });
    if (!integrated.ok) {
      const reason = integrated.refusal?.reason ?? 'conflict';
      const code = reason === 'dirty' ? 'DIRTY' : reason === 'ci' ? 'CI' : reason === 'files' ? 'FILES' : 'CONFLICT';
      return finish(refusal(code, 'мерж среза не прошёл (' + reason + '): ' + (integrated.refusal?.detail ?? ''), {
        stage: 'merge', details: { reason, assignee: integrated.refusal?.assignee ?? null },
      }));
    }
    mergeResult = { merged: true, upToDate: false, commitRef: integrated.commitRef, durationSec: integrated.durationSec };
  }

  // Тесты ПОСЛЕ мержа: красный результат на ветке цикла откатывается, если откат безопасен.
  let postTests = null;
  if (!skipTests && merge) {
    const { runs, summary } = runTests(sliceCommands(), main);
    postTests = summary;
    const red = runs.find((entry) => entry.exitCode !== 0);
    if (red) {
      let reverted = false;
      const head = git(main, ['rev-parse', 'HEAD']).stdout.trim();
      const clean = git(main, ['status', '--porcelain=v1']).stdout.trim() === '';
      if (targetShaBefore && head === mergeResult?.commitRef && clean) {
        reverted = git(main, ['reset', '--hard', targetShaBefore]).ok;
      }
      writeEvent(store, {
        kind: 'board_rollback', cardId: card, agent: owner, actor,
        payload: {
          source: 'finalize_slice',
          detail: 'тесты после мержа красные: ' + red.command,
          from: mergeResult?.commitRef ?? head,
          to: reverted ? targetShaBefore : head,
          action: reverted ? 'git reset --hard' : 'none',
          reason: 'TESTS_AFTER_MERGE',
        },
        at: now(),
      });
      return finish(refusal('TESTS_AFTER_MERGE', 'после мержа тесты красные: ' + red.command + (reverted ? ' (мерж откачен)' : ' (откат небезопасен: разберись вручную)'), {
        stage: 'post-merge', details: { numbers: summary, output: tail(red.output), reverted, merge: mergeResult },
      }));
    }
  }

  // Замер кодера: успешная финализация - пауза (сегмент закрыт, замер открыт до Done).
  if (owner) {
    try { pauseMeasurement({ store, agent: owner, at: iso(now()) }); } catch { /* замер не критичен для среза */ }
  }
  // ready_for_accept - сдача среза: на неё опираются review_verdict и метрики.
  // Пишется только после зелёных тестов и мержа: отказ не оставляет «сданный» срез.
  if (!(store.events?.list?.({ cardId: card, kind: 'ready_for_accept', limit: 50 }) ?? []).some((event) => event.payload?.commitRef === commitSha)) {
    writeEvent(store, {
      kind: 'ready_for_accept', cardId: card, agent: owner, actor,
      payload: {
        commitRef: commitSha,
        numbers: testResult ? { passed: testResult.passed, failed: testResult.failed } : {},
        artifacts: sliceFiles,
        ...(cardRow.title ? { summary: String(cardRow.title) } : {}),
      },
      at: now(),
    });
  }
  try { store.cards.update(card, { commitRef: commitSha }); } catch { /* поле не критично */ }
  writeEvent(store, {
    kind: 'stage', cardId: card, agent: owner, actor,
    payload: {
      stage: 'report',
      ...(startedMs ? { sec: Math.max(1, Math.round((now().getTime() - startedMs) / 1000)) } : {}),
      summary: 'авто-финализация: commit ' + shortSha(commitSha)
        + (mergeResult ? ' · merge ' + shortSha(mergeResult.commitRef) : '')
        + (testResult ? ' · тесты ' + testResult.passed + '/' + testResult.failed : ''),
    },
    at: now(),
  });
  return finish({
    ok: true,
    card, agent: owner, worktree: wt, branch, target,
    commit: { sha: commitSha, created: commitCreated, files: sliceFiles, shortstat },
    tests: testResult,
    merge: mergeResult,
    postMergeTests: postTests,
    cardOutcome: 'review',
    stepsSaved: ['commit', 'tests', 'merge', ...(postTests ? ['post-merge tests'] : []), 'events'].length,
  });
}
