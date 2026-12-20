#!/usr/bin/env node
/**
 * k3946: цикл среза одной командой - кодер → финиш → снимок → ревью → мерж → пуш → CI → Done.
 *
 *   node scripts/slice.mjs status   --card k3946 [--agent coder-4] [--worktree <путь>]
 *   node scripts/slice.mjs commit   --card k3946 --agent coder-4 [--worktree <путь>] [--summary "..."]
 *   node scripts/slice.mjs finish   --card k3946 --agent coder-4 [--worktree <путь>] [--outcome PASS]
 *   node scripts/slice.mjs snapshot --card k3946 --reviewer <имя> [--commit <sha>] [--from <путь>] [--recreate]
 *   node scripts/slice.mjs review   --card k3946 --reviewer <имя> [--brief <файл>]
 *   node scripts/slice.mjs review   --card k3946 --reviewer <имя> --verdict approve|block --notes "..." [--commit <sha>]
 *   node scripts/slice.mjs merge    --card k3946 --from coder-4 [--no-push] [--wait-ci <сек>]
 *   node scripts/slice.mjs handoff  --card k3946 [--agent coder-4] [--worktree <путь>] [--commit <sha>]
 *   node scripts/slice.mjs done     --card k3946 --retro "..." [--observation "..."] [--move]
 *   node scripts/slice.mjs run      --card k3946 --agent coder-4 --reviewer <имя> --retro "..." [--until <шаг>] [--wait-review <мин>] [--wait-ci <сек>]
 *
 * Где запускать:
 *   commit/finish - в worktree кодера (или --worktree <путь>);
 *   snapshot/review - оттуда же или из главного checkout с --from <worktree>;
 *   merge/done - ТОЛЬКО из главного checkout оркестратора: мерж, пуш, CI и доска живут там.
 *
 * Принцип: шаг идемпотентен. Состояние не хранится в файле, а выводится из фактов
 * (git, tasks/reviews.jsonl, tasks/metrics-raw.jsonl, доска), поэтому повтор после
 * обрыва продолжает с того же места и не делает второй коммит/мерж/строку метрики.
 * Правила решений - scripts/lib/slice-cycle.mjs (чистые, с тестами).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import { readBoardSourceSafe } from '../guard/lib/board-source.mjs';
import { readCiStatus } from '../process/ci-status.mjs';
import { parsePool } from '../guard/lib/coder-pool.mjs';
import { loadProcessConfig, poolConfig } from '../session-settings.mjs';
import { mainCheckoutRoot } from '../session-files.mjs';
import { liteScopeProblems, parseAllowedFiles, parseBriefSlice, sliceFiles, stagedScopeProblems } from '../process/staged-scope.mjs';
import { commitSubjectProblem } from '../guard/lib/hooks.mjs';
import { lastStartForCard, parseRawRecords, stagesForCard } from '../guard/lib/metrics-raw.mjs';
import { parseReviewLog, reviewAutoForCard } from '../process/reviews-log.mjs';
import { defaultReviewDir, readReviewManifest, verifyReviewDir } from '../process/review-readonly.mjs';
import { liveTimers } from '../guard/rules/timer-journal.mjs';
import {
  approveProblems, ciProblems, commitBranchProblems, commitMessage, mergeBranchProblems,
  metricFields, sameCommit, shortSha, sliceState,
} from '../process/slice-cycle.mjs';
import { bundleArgs } from '../runtime-paths.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0] || 'status';
const get = (k, d = '') => {
  const i = argv.indexOf('--' + k);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};
const has = (k) => argv.includes('--' + k);
const ROOT = process.cwd();
const MAIN = mainCheckoutRoot(ROOT);
const sleep = (sec) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, sec * 1000);

function sh(name, args, { cwd = ROOT, allowFail = false } = {}) {
  try {
    const out = execFileSync(name, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    // trimEnd, а не trim: у git status --porcelain значим первый пробел (" M файл").
    return { code: 0, out: String(out).replace(/\s+$/, '') };
  } catch (e) {
    const out = `${e.stdout || ''}${e.stderr || ''}`.trim();
    if (allowFail) return { code: e.status ?? 1, out };
    throw new Error(out || e.message, { cause: e });
  }
}
const git = (args, opts = {}) => sh('git', args, opts);
const node = (args, opts = {}) => sh(process.execPath, args, opts);
const fail = (msg, code = 1) => { console.error('✗ ' + msg); return code; };
const ok = (msg) => { console.log('✓ ' + msg); return 0; };
const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const mainFile = (rel) => path.join(MAIN, rel);
const worktree = () => path.resolve(get('worktree', ROOT));

function board() {
  // k5809: доска живёт в store - тот же источник, что у brief/dispatch/guard (k4951/k4971).
  return readBoardSourceSafe().board;
}
const cardOf = (id) => (board()?.cards ?? []).find((c) => c.id === id) ?? null;
const taskFileOf = (card) => String(card?.note ?? '').match(/tasks\/[A-Za-z0-9_./-]+\.md/)?.[0] ?? '';

function poolBranch() {
  try {
    const text = poolConfig().text;
    return (text && parsePool(text).pool.branch) || 'main';
  } catch { return 'main'; }
}
/**
 * P-22 (k4541): перед guard подтянуть ветку цикла в worktree - guard читает журналы
 * дерева, и в устаревшей копии чужой закрытый долг выглядит красным.
 * Только fast-forward: незакоммиченные правки не теряются; при расхождении веток
 * или конфликте правок - понятный отказ с ручной командой.
 */
function syncPoolBranch(wt) {
  const pool = poolBranch();
  const ref = git(['-C', wt, 'rev-parse', '--verify', 'refs/heads/' + pool], { cwd: wt, allowFail: true });
  if (ref.code) {
    console.log(`P-22: ветки ${pool} нет в этом дереве - подтягивание пропущено`);
    return 0;
  }
  const behind = Number(git(['-C', wt, 'rev-list', '--count', 'HEAD..' + pool], { cwd: wt, allowFail: true }).out || 0);
  if (!behind) return 0;
  const r = git(['-C', wt, 'merge', '--ff-only', pool], { cwd: wt, allowFail: true });
  if (r.code) {
    return fail(`worktree отстаёт от ${pool} на ${behind} коммит(ов), fast-forward не прошёл (расхождение веток или правки конфликтуют). Разберись вручную: git -C "${wt}" merge ${pool} (или rebase), затем повтори commit\n${r.out}`);
  }
  console.log(`P-22: подтянул ${pool} в worktree (${behind} коммит(ов), fast-forward)`);
  return 0;
}

function isMainCheckout(cwd = ROOT) {
  const top = git(['rev-parse', '--show-toplevel'], { cwd, allowFail: true }).out;
  const norm = (p) => path.resolve(p).toLowerCase();
  return Boolean(top) && norm(top) === norm(MAIN);
}
const rawRecords = () => parseRawRecords(readText(mainFile('tasks/metrics-raw.jsonl')));
const reviewRecords = () => parseReviewLog(readText(mainFile('tasks/reviews.jsonl')));
const approves = (card) => reviewRecords().filter((r) => r && r.card === card && r.verdict === 'approve');
function approvedCommit(card, commit = '') {
  const list = approves(card);
  return commit ? list.find((r) => sameCommit(r.commit, commit)) : list.at(-1);
}
function isAncestor(a, b, cwd = MAIN) {
  const r = git(['merge-base', '--is-ancestor', String(a), String(b)], { cwd, allowFail: true });
  return r.code === 0 ? true : r.code === 1 ? false : null;
}

/** Коммит среза: явный --commit или HEAD, если его заголовок про эту карточку. */
function sliceCommitOf(card) {
  const wt = worktree();
  const head = git(['-C', wt, 'rev-parse', 'HEAD'], { cwd: wt, allowFail: true }).out;
  const subject = git(['-C', wt, 'log', '-1', '--pretty=%s'], { cwd: wt, allowFail: true }).out;
  return get('commit') || (subject.includes(card) ? head : '');
}

function collectFacts(card) {
  const wt = worktree();
  const commit = sliceCommitOf(card);
  const agent = get('agent');
  const finished = agent ? !liveTimers(rawRecords()).started.has(agent) : false;
  const dir = path.resolve(get('dir') || defaultReviewDir({ source: wt, card }));
  const snapshot = commit ? verifyReviewDir(dir, { card, commit }) : null;
  const approve = approvedCommit(card, commit);
  return {
    commit, finished, snapshotOk: Boolean(snapshot?.ok), approved: Boolean(approve),
    merged: commit ? isAncestor(commit, 'HEAD') === true : false,
    pushed: commit ? isAncestor(commit, 'origin/' + poolBranch()) === true : false,
    done: cardOf(card)?.columnId === board()?.completedColumnId,
    snapshot, approve, dir,
  };
}

function cmdStatus() {
  const card = get('card');
  if (!card) return fail('нужен --card <id>');
  const facts = collectFacts(card);
  const { steps, next } = sliceState(facts);
  for (const s of steps) console.log(`${s.status === 'done' ? '✓' : s.status === 'blocked' ? '✗' : '·'} ${s.name}: ${s.reason}`);
  console.log('следующий шаг: ' + (next ?? 'цикл закрыт'));
  return 0;
}

/** Пути из git status --porcelain=v1 (переименование - конечный путь). */
function porcelainPaths(out) {
  return out.split(/\r?\n/).filter(Boolean).map((line) => {
    const rest = line.slice(3).trim();
    const arrow = rest.indexOf(' -> ');
    return arrow >= 0 ? rest.slice(arrow + 4) : rest;
  }).filter(Boolean);
}

/** Стейджит только файлы из списка карточки. Возвращает { code, inScope, taskText, cardData }. */
function stageSliceFiles(card, wt, dirty) {
  const cardData = cardOf(card);
  const taskRel = taskFileOf(cardData);
  if (!taskRel) return { code: fail(`у карточки ${card} нет пути tasks/<файл>.md - список файлов неизвестен`) };
  const taskText = readText(path.join(wt, taskRel)) || readText(mainFile(taskRel));
  const allowed = parseAllowedFiles(taskText);
  const files = porcelainPaths(dirty);
  const inScope = sliceFiles(files, allowed);
  const outOfScope = files.filter((f) => !inScope.includes(f));
  if (outOfScope.length) console.log('вне списка карточки (не коммичу): ' + outOfScope.join(', ') + ' - допиши их в «файлы:» задачи, иначе integrate дополнит список из git diff (H93)');
  if (!inScope.length) return { code: fail('все изменённые файлы вне списка карточки - коммитить нечего') };
  const staged = git(['-C', wt, 'diff', '--cached', '--name-only'], { cwd: wt }).out.split(/\r?\n/).filter(Boolean);
  const foreignStaged = staged.filter((f) => !inScope.includes(f));
  if (foreignStaged.length) return { code: fail('в индексе уже чужие файлы: ' + foreignStaged.join(', ') + ' - убери их из индекса') };
  git(['-C', wt, 'add', '--', ...inScope], { cwd: wt });
  const stagedAfter = git(['-C', wt, 'diff', '--cached', '--name-only'], { cwd: wt }).out.split(/\r?\n/).filter(Boolean);
  const scope = stagedScopeProblems({ staged: stagedAfter, allowedPatterns: allowed });
  if (scope.blocked.length) return { code: fail('staged вне списка карточки: ' + scope.blocked.join(', ')) };
  return { code: 0, inScope, taskText, cardData };
}

/** Объём фактического диффа в файлах среза: added+deleted, untracked - по содержимому. */
function changedVolume(wt, files) {
  const stat = git(['-C', wt, 'diff', '--numstat', 'HEAD', '--', ...files], { cwd: wt, allowFail: true }).out;
  const seen = new Map();
  for (const line of stat.split(/\r?\n/).filter(Boolean)) {
    const [add, del, file] = line.split('\t');
    seen.set(file, (Number(add) || 0) + (Number(del) || 0));
  }
  let total = 0;
  for (const file of files) {
    if (seen.has(file)) { total += seen.get(file); continue; }
    const text = readText(path.join(wt, file));
    total += text ? text.split('\n').length - (text.endsWith('\n') ? 1 : 0) : 0;
  }
  return total;
}

/** k5809: коммит lite-среза по карточке - файлы и объём из брифа, лимиты liteWork не ослабляются. */
function commitLite(card, wt, dirty) {
  const cfg = loadProcessConfig()?.liteWork;
  if (cfg?.enabled !== true) return fail('liteWork выключен: lite-коммит запрещён (store → liteWork.enabled)');
  const briefPath = get('brief');
  const briefText = (briefPath
    ? [path.resolve(wt, briefPath), path.resolve(briefPath), mainFile(briefPath)].map(readText).find(Boolean)
    : '') || '';
  const slice = parseBriefSlice(briefText);
  const filesArg = get('files').split(',').map((f) => f.trim()).filter(Boolean);
  const allowed = filesArg.length ? filesArg : slice.files;
  if (!allowed.length) return fail('нужен --brief <lite-бриф> или --files "a.mjs,b.mjs" - список файлов среза');
  const changedFiles = porcelainPaths(dirty);
  const inScope = sliceFiles(changedFiles, allowed);
  const outOfScope = changedFiles.filter((f) => !inScope.includes(f));
  if (outOfScope.length) console.log('вне списка lite-брифа (не коммичу): ' + outOfScope.join(', '));
  if (!inScope.length) return fail('все изменённые файлы вне списка lite-брифа - коммитить нечего');
  const changedLines = changedVolume(wt, inScope);
  const cardData = cardOf(card);
  if (!cardData) return fail(`карточки ${card} нет в доске - lite-коммит без карточки запрещён`);
  const taskRel = taskFileOf(cardData);
  const taskText = taskRel ? (readText(path.join(wt, taskRel)) || readText(mainFile(taskRel))) : '';
  const problems = liteScopeProblems({
    cfg,
    brief: { files: allowed, lines: slice.lines },
    changed: { files: inScope, lines: changedLines },
    cardFiles: parseAllowedFiles(taskText),
  });
  if (problems.length) return fail('lite-скоуп: ' + problems.join('; '));
  const staged = git(['-C', wt, 'diff', '--cached', '--name-only'], { cwd: wt }).out.split(/\r?\n/).filter(Boolean);
  const foreign = staged.filter((f) => !inScope.includes(f));
  if (foreign.length) return fail('в индексе уже чужие файлы: ' + foreign.join(', ') + ' - убери их из индекса');
  git(['-C', wt, 'add', '--', ...inScope], { cwd: wt });
  const stagedAfter = git(['-C', wt, 'diff', '--cached', '--name-only'], { cwd: wt }).out.split(/\r?\n/).filter(Boolean);
  const scope = stagedScopeProblems({ staged: stagedAfter, allowedPatterns: allowed });
  if (scope.blocked.length) return fail('staged вне списка lite-брифа: ' + scope.blocked.join(', '));
  const summary = get('summary') || cardData?.title || 'lite-срез';
  const message = get('message') || commitMessage({ card, type: get('type', 'feat'), summary });
  const msgProblem = commitSubjectProblem(message);
  if (msgProblem) return fail(msgProblem);
  if (has('dry-run')) return ok(`[dry-run] ${message} · файлов ${inScope.length} · строк ${changedLines}`);
  const commit = git(['-C', wt, 'commit', '-m', message], { cwd: wt, allowFail: true });
  if (commit.code) return fail('коммит не прошёл: ' + commit.out);
  const sha = git(['-C', wt, 'rev-parse', 'HEAD'], { cwd: wt }).out;
  const stat = git(['-C', wt, 'show', '--shortstat', '--format=', sha], { cwd: wt }).out;
  return ok(`commit ${shortSha(sha)} · файлов ${inScope.length}${stat ? ' ·' + stat : ''}`);
}

function cmdCommit() {
  const card = get('card');
  const agent = get('agent');
  if (!card) return fail('нужен --card <id>');
  if (!agent) return fail('нужен --agent <имя> (кто коммитит)');
  const wt = worktree();
  const branch = git(['-C', wt, 'branch', '--show-current'], { cwd: wt, allowFail: true }).out;
  const branchProblems = commitBranchProblems({ branch, poolBranch: poolBranch() });
  if (branchProblems.length) return fail(branchProblems.join('; '));
  const head = git(['-C', wt, 'rev-parse', 'HEAD'], { cwd: wt }).out;
  const subject = git(['-C', wt, 'log', '-1', '--pretty=%s'], { cwd: wt }).out;
  const dirty = git(['-C', wt, 'status', '--porcelain=v1'], { cwd: wt }).out;
  if (!dirty) {
    if (subject.includes(card)) return ok(`уже закоммичено: ${shortSha(head)} (${subject})`);
    return ok('нечего коммитить: дерево чистое');
  }
  const synced = syncPoolBranch(wt);
  if (synced) return synced;
  // k5809: lite-коммит - файлы и объём из брифа, карточка ведёт учёт (id в сообщении коммита).
  if (has('lite')) return commitLite(card, wt, dirty);
  const staged = stageSliceFiles(card, wt, dirty);
  if (staged.code) return staged.code;
  const summary = get('summary') || staged.cardData?.title || staged.taskText.match(/^#\s*Задача:\s*(.+)$/m)?.[1] || '';
  const message = get('message') || commitMessage({ card, type: get('type', 'feat'), summary });
  const msgProblem = commitSubjectProblem(message);
  if (msgProblem) return fail(msgProblem);
  if (has('dry-run')) return ok(`[dry-run] ${message} · файлов ${staged.inScope.length}`);
  const commit = git(['-C', wt, 'commit', '-m', message], { cwd: wt, allowFail: true });
  if (commit.code) return fail('коммит не прошёл: ' + commit.out);
  const sha = git(['-C', wt, 'rev-parse', 'HEAD'], { cwd: wt }).out;
  const stat = git(['-C', wt, 'show', '--shortstat', '--format=', sha], { cwd: wt }).out;
  return ok(`commit ${shortSha(sha)} · файлов ${staged.inScope.length}${stat ? ' ·' + stat : ''}`);
}

function cmdFinish() {
  const card = get('card');
  const agent = get('agent');
  if (!agent) return fail('нужен --agent <имя>');
  const wt = worktree();
  const current = liveTimers(rawRecords()).started.get(agent);
  if (!current) return ok('замер уже закрыт (открытого старта нет)');
  if (card && current.card !== card) return fail(`открытый замер ${agent} - по карточке ${current.card}, а не ${card}`);
  const args = bundleArgs('services/agent-timer', ['finish', '--agent', agent, '--outcome', get('outcome', 'PASS')]);
  if (get('kind')) args.push('--kind', get('kind'));
  const r = node(args, { cwd: wt, allowFail: true });
  console.log(r.out);
  if (r.code) return fail('finish не прошёл');
  const rec = rawRecords().filter((x) => x.kind === 'finish' && x.agent === agent).at(-1);
  if (rec) console.log(`итог: total ${rec.total_min} мин · work ${rec.work_min ?? '~'} · этапов ${Object.keys(rec.stage_min || {}).length}`);
  return 0;
}

function cmdSnapshot() {
  const card = get('card');
  if (!card) return fail('нужен --card <id>');
  const source = worktree();
  const commitArg = get('commit');
  const commit = commitArg || git(['-C', source, 'rev-parse', 'HEAD'], { cwd: source }).out;
  const dir = path.resolve(get('dir') || defaultReviewDir({ source, card }));
  if (fs.existsSync(dir)) {
    if (has('recreate')) {
      const rm = node(bundleArgs('cli/review-checkout', ['remove', '--dir', dir]), { cwd: source, allowFail: true });
      console.log(rm.out);
    } else {
      const v = verifyReviewDir(dir, { card, commit });
      if (v.ok) return ok(`снимок уже есть: ${dir} (${v.digest.files} файлов, хэш ${v.digest.hash.slice(0, 16)})`);
      return fail(`снимок есть, но verify красный: ${v.problems.join('; ')} - удали или повтори с --recreate`);
    }
  }
  const reviewer = get('reviewer');
  if (!reviewer) return fail('нужен --reviewer <имя> для создания снимка');
  const r = node(bundleArgs('cli/review-checkout', ['create', '--card', card, '--commit', commit, '--reviewer', reviewer, '--from', source, '--dir', dir]), { cwd: source, allowFail: true });
  console.log(r.out);
  if (r.code) return fail('снимок не собран');
  const v = verifyReviewDir(dir, { card, commit });
  return v.ok ? ok(`снимок цел: ${dir}`) : fail('снимок собран, но verify красный: ' + v.problems.join('; '));
}

function cmdReview() {
  const card = get('card');
  const reviewer = get('reviewer');
  if (!card) return fail('нужен --card <id>');
  if (!reviewer) return fail('нужен --reviewer <имя>');
  const source = worktree();
  const dir = path.resolve(get('dir') || defaultReviewDir({ source, card }));
  const commit = get('commit') || readReviewManifest(dir)?.commit || git(['-C', source, 'rev-parse', 'HEAD'], { cwd: source }).out;
  const verdict = get('verdict');
  if (!verdict) {
    const v = verifyReviewDir(dir, { card, commit });
    if (!v.ok) return fail('сначала снимок ревью: ' + v.problems.join('; '));
    const task = `Ревью среза ${card} по коммиту ${commit}. Снимок: ${dir}. Проверь дифф, прогоны и правила; вердикт: node scripts/review-record.mjs --card ${card} --reviewer <кто> --verdict approve|block --commit ${commit} --review-dir "${dir}" --notes "..."`;
    console.log(task);
    if (has('brief')) {
      const d = node(bundleArgs('services/dispatch', ['--agent', reviewer, '--card', card, '--brief', path.resolve(ROOT, get('brief')), '--task', task]), { cwd: MAIN, allowFail: true });
      console.log(d.out);
      if (d.code) return fail('dispatch не прошёл (spawn-guard?): задание не отправлено');
      return ok('dispatch подготовлен: отправь сообщение ревьюеру и жди вердикт');
    }
    return ok('снимок готов к ревью; для dispatch нужен --brief <файл>');
  }
  return recordVerdict(card, reviewer, commit, dir, verdict);
}

/** Запись вердикта ревьюера: approve - только из целого снимка (review-record это тоже проверяет). */
function recordVerdict(card, reviewer, commit, dir, verdict) {
  const snapshot = verifyReviewDir(dir, { card, commit });
  const coderStarts = rawRecords().filter((r) => r.kind === 'start' && (r.role || 'coder') === 'coder').map((r) => ({ card: r.card, agent: r.agent }));
  const problems = approveProblems({ card, commit, reviewer, snapshot, coderStarts });
  if (verdict === 'approve' && problems.length) return fail(problems.join('; '));
  const args = bundleArgs('cli/review-record', ['--card', card, '--reviewer', reviewer, '--verdict', verdict, '--commit', commit, '--notes', get('notes', '')]);
  if (verdict === 'approve') args.push('--review-dir', dir);
  const r = node(args, { cwd: MAIN, allowFail: true });
  console.log(r.out);
  if (r.code) return fail('вердикт не записан');
  if (verdict !== 'approve') return fail('block записан: карточка возвращается в In Progress тому же кодеру');
  return finishFlowReview(card, commit);
}

/** После approve - закрыть фазу review во флоу, если она открыта (идемпотентно). */
function finishFlowReview(card, commit) {
  const flowFile = mainFile(path.join('tmp', 'flow', card + '.json'));
  try {
    if (JSON.parse(readText(flowFile))?.phase === 'review') {
      const fr = node(bundleArgs('cli/flow', ['review', '--card', card, '--commit', commit]), { cwd: MAIN, allowFail: true });
      console.log(fr.out);
    }
  } catch { /* флоу не начат - шаг не наш */ }
  return ok(`approve записан по ${shortSha(commit)}`);
}

/**
 * k4645 #17: сдача среза одной командой - карточка в Review, напоминание о замере.
 * Замер НЕ закрываю: его закрывает оркестратор (старт/финиш живут в главном checkout).
 */
function cmdHandoff() {
  const cardId = get('card');
  if (!cardId) return fail('нужен --card <id>');
  const commit = sliceCommitOf(cardId);
  if (!commit) return fail(`нет коммита среза по ${cardId} - сначала node scripts/slice.mjs commit --card ${cardId} --agent <имя>`);
  const b = board();
  const card = cardOf(cardId);
  if (!b || !card) return fail('карточки нет на доске: ' + cardId);
  if (card.columnId === b.completedColumnId) return fail(`карточка ${cardId} уже в Done - сдавать нечего`);
  const review = (b.columns ?? []).find((c) => /^review$/i.test(String(c.title ?? '').trim()));
  if (!review) return fail('на доске нет колонки Review');
  const agent = get('agent');
  const reminder = 'замер не закрыт: его закрывает оркестратор'
    + (agent ? ` - node scripts/agent-timer.mjs finish --agent ${agent} --card ${cardId} --outcome PASS` : ' (agent-timer finish)');
  if (card.columnId === review.id) return ok(`${cardId} уже в Review (${review.id}) · ${reminder}`);
  const r = node(bundleArgs('cli/kanban', ['move', cardId, review.id]), { cwd: MAIN, allowFail: true });
  console.log(r.out);
  if (r.code) return fail('карточка не переведена в Review: ' + r.out);
  return ok(`${cardId} → Review (${review.id}) по ${shortSha(commit)} · ${reminder}`);
}

function checkCi() {
  const head = git(['rev-parse', 'HEAD'], { cwd: MAIN }).out;
  const waitSec = Number(get('wait-ci', '0')) || 0;
  const deadline = Date.now() + waitSec * 1000;
  const refresh = node(bundleArgs('cli/ci-status'), { cwd: MAIN, allowFail: true });
  if (refresh.out) console.log(refresh.out.split(/\r?\n/).slice(-2).join('\n'));
  let status = readCiStatus();
  let problems = ciProblems({ head, ciStatus: status, isAncestor: (a, b) => isAncestor(a, b) });
  while (problems.length && waitSec && Date.now() < deadline) {
    sleep(20);
    const r = node(bundleArgs('cli/ci-status'), { cwd: MAIN, allowFail: true });
    console.log(r.out);
    status = readCiStatus();
    problems = ciProblems({ head, ciStatus: status, isAncestor: (a, b) => isAncestor(a, b) });
  }
  if (!problems.length) return ok(`CI зелёный: ${shortSha(status.sha)} ${status.conclusion}`);
  if (/не зелёный/.test(problems[0])) return fail(problems.join('; '));
  console.log('· ' + problems.join('; '));
  return 0;
}

function cmdMerge() {
  const card = get('card');
  const from = get('from');
  if (!card) return fail('нужен --card <id>');
  if (!from) return fail('нужен --from <ветка кодера>');
  const branch = git(['branch', '--show-current'], { cwd: MAIN, allowFail: true }).out;
  const problems = mergeBranchProblems({ branch, poolBranch: poolBranch(), inMainCheckout: isMainCheckout() });
  if (problems.length) return fail(problems.join('; '));
  const tip = git(['rev-parse', '--verify', from + '^{commit}'], { cwd: MAIN, allowFail: true }).out;
  const approve = get('commit') ? approvedCommit(card, get('commit')) : approvedCommit(card);
  if (!approve) return fail(`нет approve-ревью для ${card}: сначала ревью`);
  if (tip && isAncestor(approve.commit, tip) !== true) {
    return fail(`approve ${shortSha(approve.commit)} не входит в ветку ${from} (${shortSha(tip)}): ревью не по этому срезу`);
  }
  const commit = approve.commit;
  if (isAncestor(commit, 'HEAD') === true) {
    console.log(`слито раньше: ${shortSha(commit)} уже в ${branch}`);
  } else {
    const r = node(bundleArgs('cli/integrate', ['--card', card, '--from', from]), { cwd: MAIN, allowFail: true });
    console.log(r.out.slice(-2000));
    if (r.code) return fail('integrate не прошёл: срез не слит');
    console.log(`✓ merge ${shortSha(git(['rev-parse', 'HEAD'], { cwd: MAIN }).out)} (${from} -> ${branch})`);
  }
  if (!has('no-push')) {
    const remoteRef = 'origin/' + branch;
    if (isAncestor('HEAD', remoteRef) === true) console.log(`уже запушено: ${remoteRef} содержит HEAD`);
    else {
      const p = git(['push', 'origin', branch], { cwd: MAIN, allowFail: true });
      console.log(p.out);
      if (p.code) return fail('пуш не прошёл: ' + p.out.slice(-400));
    }
  }
  return checkCi();
}

function closeTaskFile(cardId, card) {
  const rel = taskFileOf(card);
  if (!rel) return { code: fail('у карточки нет пути tasks/<файл>.md') };
  if (rel.startsWith('tasks/done/')) return { code: 0 };
  const src = mainFile(rel);
  let text = readText(src);
  if (!text) return { code: fail('файла задачи нет: ' + rel) };
  text = /^Status:/m.test(text) ? text.replace(/^Status:.*$/m, 'Status: DONE') : 'Status: DONE\n' + text;
  if (!/^Closed:/m.test(text)) text = text.replace(/^Status: DONE$/m, `Status: DONE\nClosed: ${new Date().toISOString().slice(0, 10)}`);
  fs.writeFileSync(src, text, 'utf8');
  const destRel = `tasks/done/${new Date().toISOString().slice(0, 7)}/${path.basename(rel)}`;
  fs.mkdirSync(path.dirname(mainFile(destRel)), { recursive: true });
  const mv = git(['mv', rel, destRel], { cwd: MAIN, allowFail: true });
  if (mv.code) return { code: fail('git mv не прошёл: ' + mv.out) };
  const note = String(card.note || '').replace(rel, destRel);
  const n = node(bundleArgs('cli/kanban', ['note', cardId, '--note', note]), { cwd: MAIN, allowFail: true });
  console.log(n.out);
  if (n.code) return { code: fail('note карточки не обновлён: путь задачи остался старым') };
  return { code: 0 };
}

/** Аргументы iteration-close из журналов: что есть - числом, чего нет - --na с причиной. */
function iterationArgs(cardId, retro) {
  const raw = rawRecords();
  const finish = raw.filter((r) => r.kind === 'finish' && r.card === cardId).at(-1);
  const fields = metricFields({ finish, stages: stagesForCard(raw, cardId), review: reviewAutoForCard(reviewRecords(), cardId), start: lastStartForCard(raw, cardId) });
  if (!fields.values['t-code']) return { code: fail('нет закрытого замера по карточке: сначала node scripts/slice.mjs finish') };
  if (!fields.values.gates) return { code: fail('нет stage gates: запиши этап gates (gates через --na запрещён)') };
  const args = bundleArgs('cli/iteration-close', ['--card', cardId, '--retro', retro]);
  const scanFills = !fields.values.files || !fields.values.lines;
  for (const [key, value] of Object.entries(fields.values)) if (value) args.push('--' + key, value);
  for (const key of fields.missing) {
    if (key === 'gates' || (scanFills && ['files', 'lines'].includes(key))) continue;
    args.push('--na', `${key}: нет в журнале замеров`);
  }
  if (scanFills) args.push('--auto-scan');
  for (const k of ['observation', 'new-hypothesis', 'prediction', 'hypothesis', 'no-hypothesis', 'owner-ok', 'big-retro']) {
    if (get(k)) args.push('--' + k, get(k));
  }
  return { code: 0, args };
}

function cmdDone() {
  const cardId = get('card');
  const retro = get('retro');
  if (!cardId) return fail('нужен --card <id>');
  if (!retro) return fail('нужен --retro "<что узнали>"');
  if (!isMainCheckout()) return fail('done идёт только из главного checkout оркестратора');
  const b = board();
  const card = cardOf(cardId);
  if (!b || !card) return fail('карточки нет на доске: ' + cardId);
  const metricsText = readText(mainFile('tasks/metrics-log.md'));
  const retroText = readText(mainFile('tasks/retro-log.md'));
  const already = new RegExp('\\b' + cardId + '\\b').test(metricsText) && retroText.includes('· ' + cardId);
  const inDone = card.columnId === b.completedColumnId;
  if (already && inDone) return ok('уже закрыто: карточка в Done, итерация записана');
  if (!inDone) {
    if (!has('move')) return fail(`карточка ${cardId} не в Done (${card.columnId}) - переведи инструментом доски или повтори с --move`);
    const r = node(bundleArgs('cli/kanban', ['done', cardId, '--text', 'Итерация закрыта через slice.mjs']), { cwd: MAIN, allowFail: true });
    console.log(r.out);
    if (r.code) return fail('карточка не переведена в Done');
  }
  if (!already) {
    const closed = closeTaskFile(cardId, card);
    if (closed.code) return closed.code;
    const built = iterationArgs(cardId, retro);
    if (built.code) return built.code;
    const r = node(built.args, { cwd: MAIN, allowFail: true });
    console.log(r.out);
    if (r.code) return fail('iteration-close не прошёл: итерация не закрыта');
  }
  return ok('цикл пройден: карточка в Done, файл задачи закрыт');
}

const STEP = { commit: cmdCommit, finish: cmdFinish, snapshot: cmdSnapshot, review: cmdReview, merge: cmdMerge, done: cmdDone };

function cmdRun() {
  const order = ['commit', 'finish', 'snapshot', 'review', 'merge', 'done'];
  const until = get('until');
  const stopAt = until ? order.indexOf(until) : order.length - 1;
  if (until && stopAt < 0) return fail('--until: один из ' + order.join(', '));
  for (let i = 0; i < order.length; i++) {
    const step = order[i];
    const reviewed = () => Boolean(approvedCommit(get('card'), sliceCommitOf(get('card'))));
    if (step === 'review' && reviewed()) {
      console.log('· review: approve уже есть, шаг пропущен');
    } else {
      const code = STEP[step]();
      if (code) return code;
    }
    if (step === 'review' && !reviewed()) {
      const waitMin = Number(get('wait-review', '0')) || 0;
      if (!waitMin) { console.log('· дальше нужен вердикт ревьюера: повтори slice.mjs run после approve'); return 0; }
      const deadline = Date.now() + waitMin * 60000;
      while (Date.now() < deadline && !reviewed()) sleep(15);
      if (!reviewed()) return fail(`ревью не появилось за ${waitMin} мин`);
    }
    if (step === 'merge' && !has('wait-ci')) {
      const head = git(['rev-parse', 'HEAD'], { cwd: MAIN }).out;
      if (ciProblems({ head, ciStatus: readCiStatus(), isAncestor: (a, b) => isAncestor(a, b) }).length) {
        console.log('· CI ещё не зелёный: повтори slice.mjs run (идемпотентно)');
        return 0;
      }
    }
    if (i >= stopAt) break;
  }
  return 0;
}

const COMMANDS = { ...STEP, handoff: cmdHandoff, status: cmdStatus, run: cmdRun };
const fn = COMMANDS[cmd];
if (!fn) {
  console.error('использование: status | commit | finish | handoff | snapshot | review | merge | done | run (см. шапку файла)');
  process.exitCode = 2;
} else {
  process.exitCode = fn();
}
