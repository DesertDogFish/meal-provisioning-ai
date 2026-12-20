// k5807: CLI worktree переехал в пакет; scripts/worktree.mjs - тонкий реэкспорт.
// Изолированный worktree для второго кодера (H25):
//   node scripts/worktree.mjs add <имя> [--card <id>]  git worktree + junction node_modules + копия .env + lease
//   node scripts/worktree.mjs sync <имя> [--keep-untracked]  fetch + merge origin/<pool.branch> в worktree (k4191);
//                                            untracked паркуются в tmp/parked/, с --keep-untracked остаются на месте
//   node scripts/worktree.mjs remove <имя>   удалить worktree, lease и ветку
//   node scripts/worktree.mjs prune          убрать брошенные wt-*, влитые деревья, старые снимки ревью и tmp (k4413)
// Зачем: spawn-guard не пускает второго кодера на грязное общее дерево, а в свежем
// worktree нет node_modules и .env - без обвязки агент не может гонять тесты.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, execSync } from 'node:child_process';
import { parsePool } from '../guard/lib/coder-pool.mjs';
import { appendRemoval } from '../process/worktree-journal.mjs';
import { isLeaseLive, leaseFileIn, normalizeWorktree, readLeases } from '../worktree-lease.mjs';
import { mainCheckoutRoot } from '../session-files.mjs';
import { poolConfig } from '../session-settings.mjs';
import {
  ageDays, classifyReviewSnapshot, classifyWorktreeDir, isTimerLive, parseWorktrees,
  tmpPrunePlan, worktreeActivity, worktreeName,
} from '../guard/lib/worktree-sync.mjs';
import { liveTimers } from '../guard/rules/timer-journal.mjs';
import { isCliEntry } from '../cli-entry.mjs';
import { bundleArgs, bundleCommand } from '../runtime-paths.mjs';
import { createHookTools } from '../tools/hooks.mjs';

const root = process.cwd();

/** CLI worktree: тот же порядок, что у scripts/worktree.mjs; argv - аргументы без имени процесса. */
export function main(cliArgs = process.argv.slice(2)) {
const argv = cliArgs;
const [cmd, name] = argv;
const wt = path.resolve(root, '..', 'wt-' + name);
// nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- dev-скрипт агента: у агента и так есть права на команды; shell нужен для git/powershell обвязки
const run = (c, cwd = root) => execSync(c, { stdio: 'inherit', cwd });

/* ---------- k4413: prune - уборка брошенных worktree, снимков ревью и tmp ---------- */

const PRUNE_DEFAULTS = { limit: 20, reviewDays: 3, tmpDays: 3 };

const firstLine = (e) => String(e?.stderr || e?.message || e).trim().split(/\r?\n/)[0];
const samePath = (a, b) => normalizeWorktree(a) === normalizeWorktree(b);
const countEntries = (dir) => { try { return fs.readdirSync(dir).length; } catch { return null; } };
const hasJunction = (dir) => { try { return fs.lstatSync(path.join(dir, 'node_modules')).isSymbolicLink(); } catch { return false; } };
const mark = (opts) => (opts.dryRun ? '~' : '✗');

/** git без shell: массив аргументов, путь и имена веток не интерполируются в команду. */
function git(args, cwd = root) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}
function gitCode(args, cwd = root) {
  try { git(args, cwd); return 0; } catch (e) { return e.status ?? 1; }
}
function isDirtyWorktree(dir) {
  try { return git(['status', '--porcelain=v1'], dir).length > 0; } catch { return true; }
}

/** Ветка цикла - один источник: scripts/process-config.json → pool.branch (как slice.mjs). */
function poolBranch() {
  try {
    const text = poolConfig().text;
    return (text && parsePool(text).pool.branch) || 'main';
  } catch { return 'main'; }
}

/** Ref для проверки «влита»: origin/<ветка> приоритетнее локальной (устаревший локальный не врёт). */
function mergeTarget() {
  const branch = poolBranch();
  for (const ref of ['origin/' + branch, branch]) if (gitCode(['rev-parse', '--verify', '--quiet', ref]) === 0) return ref;
  return '';
}

function parsePruneArgs(argv) {
  const num = (key, fallback) => {
    const i = argv.indexOf('--' + key);
    const n = i >= 0 ? Number(argv[i + 1]) : NaN;
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  return {
    dryRun: argv.includes('--dry-run'),
    limit: num('limit', PRUNE_DEFAULTS.limit),
    reviewDays: num('review-days', PRUNE_DEFAULTS.reviewDays),
    tmpDays: num('tmp-days', PRUNE_DEFAULTS.tmpDays),
  };
}

function leaseFilePath() {
  return leaseFileIn(path.resolve(root, git(['rev-parse', '--git-common-dir'])));
}

/** Открытые замеры агентов: liveTimers по журналу главного checkout + время последнего движения. */
function openTimers(mainRoot) {
  let records;
  try {
    records = fs.readFileSync(path.join(mainRoot, 'tasks', 'metrics-raw.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean).map((line) => {
      try { return JSON.parse(line); } catch { return null; }
    }).filter(Boolean);
  } catch { return []; }
  const { started, lastMove } = liveTimers(records);
  return [...started.entries()].map(([agent, start]) => ({
    agent, worktree: start.worktree || '', ts: start.ts || '', lastMove: lastMove.get(agent) || start.ts || '',
  }));
}

/** Соседи главного checkout: рабочие деревья wt-* и снимки ревью wt-review-*. */
function scanSiblings(parent) {
  const out = { worktrees: [], snapshots: [] };
  let entries;
  try { entries = fs.readdirSync(parent, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (!e.isDirectory() || !e.name.startsWith('wt-')) continue;
    (e.name.startsWith('wt-review-') ? out.snapshots : out.worktrees).push(path.join(parent, e.name));
  }
  return { worktrees: out.worktrees.sort(), snapshots: out.snapshots.sort() };
}

/**
 * Снять junction node_modules ДО удаления каталога: cmd rmdir убирает только ссылку,
 * затем проверка, что ссылки нет (иначе цель могла бы уйти вместе с деревом).
 */
function unlinkJunction(dir, log) {
  const nm = path.join(dir, 'node_modules');
  let stat;
  try { stat = fs.lstatSync(nm); } catch { return { ok: true }; }
  if (!stat.isSymbolicLink()) return { ok: true, note: 'node_modules не junction - уходит вместе с деревом' };
  let target = '';
  try { target = String(fs.readlinkSync(nm)); } catch { /* цель для rmdir не нужна */ }
  try {
    // Windows: cmd rmdir снимает reparse point, не заходя в цель; POSIX: обычный unlink ссылки.
    if (process.platform === 'win32') execFileSync('cmd', ['/c', 'rmdir', nm], { stdio: ['ignore', 'pipe', 'pipe'] });
    else fs.unlinkSync(nm);
  } catch (e) { return { ok: false, reason: 'ссылка node_modules не снялась: ' + firstLine(e) }; }
  // lstat, а не existsSync: висячая ссылка на несуществующую цель тоже должна считаться «осталась».
  const stillThere = (() => { try { fs.lstatSync(nm); return true; } catch { return false; } })();
  if (stillThere) return { ok: false, reason: 'ссылка node_modules осталась после удаления' };
  log('  junction node_modules снят' + (target ? ' (цель ' + target + ' не тронута)' : ''));
  return { ok: true };
}

/** Удалить каталог целиком и проверить, что он исчез (junction к этому моменту уже снят). */
function deleteDir(dir) {
  if (!fs.existsSync(dir)) return { ok: true };
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { return { ok: false, reason: 'rmSync: ' + firstLine(e) }; }
  return fs.existsSync(dir) ? { ok: false, reason: 'каталог остался после rmSync' } : { ok: true };
}

function isRegisteredWorktree(dir) {
  try { return parseWorktrees(git(['worktree', 'list', '--porcelain'])).some((w) => samePath(w.path, dir)); } catch { return false; }
}

function removeRegistered(dir, branch) {
  const link = unlinkJunction(dir, console.log);
  if (!link.ok) return link;
  try { fs.rmSync(path.join(dir, '.env'), { force: true }); } catch (e) { console.log('  .env не удалён: ' + firstLine(e)); }
  if (fs.existsSync(dir) && isRegisteredWorktree(dir)) {
    try {
      execFileSync('git', ['worktree', 'remove', dir, '--force'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { return { ok: false, reason: 'git worktree remove: ' + firstLine(e) }; }
  }
  // git worktree remove мог оставить каталог (junction/.env/untracked) - следующий add на этом пути упал бы «уже существует»
  const deleted = deleteDir(dir);
  if (!deleted.ok) return deleted;
  try { git(['worktree', 'prune']); } catch { /* чистить нечего */ }
  const branchGone = gitCode(['branch', '-d', branch]) === 0;
  try { appendRemoval(root, { worktree: dir.replace(/\\/g, '/'), branch }); } catch (e) { console.log('  журнал сносов не записан: ' + firstLine(e)); }
  console.log('  worktree удалён · ветка ' + branch + (branchGone ? ' удалена' : ' оставлена (-d отказал)'));
  return { ok: true };
}

function removeOrphan(dir) {
  const link = unlinkJunction(dir, console.log);
  if (!link.ok) return link;
  const deleted = deleteDir(dir);
  if (!deleted.ok) return deleted;
  try { appendRemoval(root, { worktree: dir.replace(/\\/g, '/'), branch: '' }); } catch (e) { console.log('  журнал сносов не записан: ' + firstLine(e)); }
  return { ok: true };
}

function snapshotAgeDays(dir, now) {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, '.review-manifest.json'), 'utf8'));
    const age = ageDays(Date.parse(String(manifest.createdAt)), now.getTime());
    if (age != null) return age;
  } catch { /* нет манифеста - считаем по mtime каталога */ }
  try { return ageDays(fs.statSync(dir).mtimeMs, now.getTime()); } catch { return null; }
}

/** Файлы tmp/, которые нельзя трогать: активные замеры/lease и то, на что ссылается flow карточек. */
function protectedTmpNames(mainRoot, leases, timers, now) {
  const names = new Set();
  for (const t of timers) if (isTimerLive(t, now)) { names.add(`dispatch-${t.agent}.json`); names.add(`brief-${t.agent}.md`); }
  for (const l of leases) if (isLeaseLive(l, now)) { names.add(`dispatch-${l.owner}.json`); names.add(`brief-${l.owner}.md`); }
  const flowDir = path.join(mainRoot, 'tmp', 'flow');
  try {
    for (const f of fs.readdirSync(flowDir)) {
      try {
        const state = JSON.parse(fs.readFileSync(path.join(flowDir, f), 'utf8'));
        for (const key of ['planFile', 'reportFile', 'testsFile']) if (state?.[key]) names.add(path.basename(String(state[key])));
      } catch { /* битый flow не мешает уборке */ }
    }
  } catch { /* нет flow */ }
  return [...names];
}

/** Факты прогона: один раз читаем реестры, дерево и настройки - дальше только решения. */
function pruneFacts(opts) {
  const now = new Date();
  const main = mainCheckoutRoot(root);
  const leases = readLeases(leaseFilePath());
  const timers = openTimers(main);
  const registered = (() => { try { return parseWorktrees(git(['worktree', 'list', '--porcelain'])); } catch { return []; } })();
  return {
    opts, now, main, parent: path.dirname(main), leases, timers, registered, mergeTarget: mergeTarget(),
    dirs: scanSiblings(path.dirname(main)), nmBefore: countEntries(path.join(main, 'node_modules')),
  };
}

function pruneWorktrees(ctx) {
  const { opts, now, main, dirs, leases, timers, registered, mergeTarget: target } = ctx;
  let budget = opts.limit;
  let removed = 0;
  let failed = 0;
  for (const dir of dirs.worktrees) {
    const name = worktreeName(dir);
    if (samePath(dir, main) || samePath(dir, root)) { console.log(`· ${path.basename(dir)}: оставить (текущее дерево)`); continue; }
    const reg = registered.find((w) => samePath(w.path, dir)) || null;
    const branch = reg?.branch || '';
    const verdict = classifyWorktreeDir({
      registered: Boolean(reg),
      registeredBranch: branch || null,
      merged: Boolean(branch && target && gitCode(['merge-base', '--is-ancestor', branch, target]) === 0),
      dirty: branch ? isDirtyWorktree(dir) : false,
      activity: worktreeActivity({ dir, name, leases, timers, now }),
      hasGitFile: fs.existsSync(path.join(dir, '.git')),
      hasJunction: hasJunction(dir),
    });
    if (verdict.action !== 'prune') { console.log(`· ${path.basename(dir)}: оставить (${verdict.reason})`); continue; }
    if (!budget) { console.log(`· ${path.basename(dir)}: лимит ${opts.limit} исчерпан - следующим прогоном`); continue; }
    budget--;
    console.log(`${mark(opts)} ${path.basename(dir)}: ${opts.dryRun ? 'было бы удалено' : 'удаляю'} (${verdict.reason})`);
    if (opts.dryRun) { removed++; continue; }
    const result = branch ? removeRegistered(dir, branch) : removeOrphan(dir);
    if (result.ok) removed++; else { failed++; console.log('  ✗ не удалось: ' + result.reason); }
  }
  return { removed, failed, budget };
}

function pruneSnapshots(ctx, budget) {
  const { opts, now, dirs, leases, timers } = ctx;
  let removed = 0;
  let failed = 0;
  for (const dir of dirs.snapshots) {
    const activity = worktreeActivity({ dir, name: worktreeName(dir), leases, timers, now });
    const verdict = activity.active ? { action: 'keep', reason: activity.reason } : classifyReviewSnapshot({ age: snapshotAgeDays(dir, now), days: opts.reviewDays });
    if (verdict.action !== 'prune') { console.log(`· ${path.basename(dir)}: оставить (${verdict.reason})`); continue; }
    if (!budget) { console.log(`· ${path.basename(dir)}: лимит ${opts.limit} исчерпан - следующим прогоном`); continue; }
    budget--;
    console.log(`${mark(opts)} ${path.basename(dir)}: ${opts.dryRun ? 'было бы удалено' : 'удаляю снимок ревью'} (${verdict.reason})`);
    if (opts.dryRun) { removed++; continue; }
    try {
      execFileSync(process.execPath, bundleArgs('cli/review-checkout', ['remove', '--dir', dir]), { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
      if (fs.existsSync(dir)) throw new Error('каталог остался');
      removed++;
    } catch (e) { failed++; console.log('  ✗ не удалось: ' + firstLine(e)); }
  }
  return { removed, failed, budget };
}

function pruneTmp(ctx) {
  const { opts, now, main, leases, timers } = ctx;
  const tmpDir = path.join(main, 'tmp');
  const files = (() => {
    try {
      return fs.readdirSync(tmpDir, { withFileTypes: true }).filter((e) => e.isFile())
        .map((e) => ({ name: e.name, mtimeMs: fs.statSync(path.join(tmpDir, e.name)).mtimeMs }));
    } catch { return []; }
  })();
  const plan = tmpPrunePlan({ files, now: now.getTime(), days: opts.tmpDays, protectedNames: protectedTmpNames(main, leases, timers, now) });
  for (const f of plan.remove.slice(0, 20)) console.log(`${mark(opts)} tmp/${f.name}: ${opts.dryRun ? 'было бы удалено' : 'удаляю'} (${f.ageDays} дн)`);
  if (plan.remove.length > 20) console.log(`  … ещё ${plan.remove.length - 20} файлов tmp`);
  let removed = 0;
  let failed = 0;
  for (const f of plan.remove) {
    if (opts.dryRun) { removed++; continue; }
    try { fs.rmSync(path.join(tmpDir, f.name), { force: true }); removed++; } catch (e) { failed++; console.log('  ✗ tmp/' + f.name + ': ' + firstLine(e)); }
  }
  return { removed, failed, total: files.length };
}

function pruneSummary(ctx, { wt, snap, tmp }) {
  const nmAfter = countEntries(path.join(ctx.main, 'node_modules'));
  const left = `${ctx.dirs.worktrees.length - wt.removed} worktree, ${ctx.dirs.snapshots.length - snap.removed} снимков, ${tmp.total - tmp.removed} tmp-файлов`;
  console.log(ctx.opts.dryRun
    ? `[dry-run] было бы удалено ${wt.removed} worktree, ${snap.removed} снимков, ${tmp.removed} tmp-файлов; осталось бы ${left}`
    : `удалено ${wt.removed} worktree, ${snap.removed} снимков, ${tmp.removed} tmp-файлов; осталось ${left}`);
  console.log(`main node_modules: ${ctx.nmBefore} до -> ${nmAfter} после` + (ctx.nmBefore !== nmAfter ? ' ❗ число изменилось - разбирать немедленно' : ''));
  if (ctx.opts.dryRun) console.log('ничего не удалено (dry-run)');
  const failed = wt.failed + snap.failed + tmp.failed;
  if (!failed) return 0;
  console.log(`✗ не удалось удалить: ${failed} - причины выше`);
  return 1;
}

/** Уборка: брошенные wt-*, влитые деревья, старые снимки ревью и tmp. Возвращает код выхода. */
function prune(argv) {
  const ctx = pruneFacts(parsePruneArgs(argv));
  console.log(`prune${ctx.opts.dryRun ? ' (dry-run)' : ''}: ${ctx.parent} · лимит ${ctx.opts.limit} · снимки ≥ ${ctx.opts.reviewDays} дн · tmp ≥ ${ctx.opts.tmpDays} дн`);
  console.log('ветка цикла для «влита»: ' + (ctx.mergeTarget || '(не найдена - зарегистрированные не трогаю)'));
  const wt = pruneWorktrees(ctx);
  const snap = pruneSnapshots(ctx, wt.budget);
  return pruneSummary(ctx, { wt, snap, tmp: pruneTmp(ctx) });
}

/**
 * Создать worktree, не падая на уже существующей ветке («a branch named ... already exists»):
 * влитая в ветку цикла ветка пересоздаётся с чистого листа, невлитая переиспользуется (в ней работа).
 */
function addWorktree(dir, branchName) {
  const exists = gitCode(['rev-parse', '--verify', '--quiet', 'refs/heads/' + branchName]) === 0;
  const target = exists ? mergeTarget() : '';
  const merged = Boolean(target) && gitCode(['merge-base', '--is-ancestor', branchName, target]) === 0;
  if (!exists) run(`git worktree add "${dir}" -b ${branchName}`);
  else if (merged && gitCode(['branch', '-D', branchName]) === 0) run(`git worktree add "${dir}" -b ${branchName}`);
  else run(`git worktree add "${dir}" ${branchName}`);
}

if (!name && cmd !== 'prune') {
  console.log('использование: node scripts/worktree.mjs add <имя> [--card <id>] | sync <имя> [--keep-untracked] | remove <имя> | prune [--dry-run]');
  process.exit(cmd ? 1 : 0);
}
if (cmd === 'add') {
  const cardAt = argv.indexOf('--card');
  const cardNext = cardAt >= 0 ? argv[cardAt + 1] : '';
  const card = cardNext && !cardNext.startsWith('--') ? cardNext : '';
  if (!fs.existsSync(wt)) addWorktree(wt, name);
  const nm = path.join(wt, 'node_modules');
  if (!fs.existsSync(nm)) {
    const target = path.join(root, 'node_modules');
    execSync(`powershell -NoProfile -Command "New-Item -ItemType Junction -Path '${nm}' -Target '${target}' | Out-Null"`, { stdio: 'inherit' });
  }
  const env = path.join(wt, '.env');
  if (!fs.existsSync(env) && fs.existsSync(path.join(root, '.env'))) fs.copyFileSync(path.join(root, '.env'), env);
  createHookTools({ root: wt }).hookInstall();
  // lease с карточкой: dispatch продлевает запись (owner+card), а не упирается в «respawn запрещён».
  try {
    run(bundleCommand('cli/worktree-lease', ['acquire', '--worktree', wt, '--owner', name, ...(card ? ['--card', card] : [])]), root);
  } catch (e) {
    console.warn('lease worktree не захвачен: ' + firstLine(e) + ' - dispatch откажет с «respawn запрещён»; освободи: node scripts/worktree-lease.mjs release --worktree "' + wt + '"');
  }
  console.log('worktree готов: ' + wt);
  console.log('в бриф добавь строку: Изоляция: worktree ' + wt.replace(/\\/g, '/'));
} else if (cmd === 'sync') {
  // k4191: worktree, срезанный со старого коммита, читает чужие журналы и доску - guard краснеет.
  let dir = '';
  try {
    const list = parseWorktrees(execSync('git worktree list --porcelain', { encoding: 'utf8', cwd: root }));
    dir = list.find((w) => worktreeName(w.path) === name || w.branch === name)?.path ?? '';
  } catch { /* не git-репозиторий - остаётся путь по имени */ }
  if (!dir) dir = path.resolve(root, '..', 'wt-' + name);
  if (!fs.existsSync(dir)) {
    console.error('worktree не найден: ' + name + ' (искал ' + dir + ')');
    process.exit(2);
  }
  const hasRef = (ref) => { try { git(['rev-parse', '--verify', '--quiet', ref], dir); return true; } catch { return false; } };
  // k4645 #16: чужой untracked-файл не теряем и не даём ему блокировать sync - паркуем в tmp/parked/.
  // -z: имена не квотируются и не ломаются на пробелах/кириллице. Tracked-правки по-прежнему отказ.
  let entries;
  try {
    entries = execFileSync('git', ['status', '--porcelain=v1', '-z'], { cwd: dir, encoding: 'utf8' }).split('\0').filter(Boolean);
  } catch (e) {
    console.error('не git-worktree: ' + dir + ' (' + String(e.message).split(/\r?\n/)[0] + ')');
    process.exit(2);
  }
  const untracked = entries.filter((line) => line.startsWith('?? ')).map((line) => line.slice(3));
  const tracked = entries.filter((line) => !line.startsWith('?? '));
  if (tracked.length) {
    console.error('отказ: в worktree ' + name + ' ' + tracked.length + ' незакоммиченных изменений - сначала закоммить или спрячь:');
    for (const line of tracked.slice(0, 5)) console.error('  ' + line.replace(/\0/g, ' '));
    process.exit(2);
  }
  if (untracked.length) {
    if (argv.includes('--keep-untracked')) {
      console.log('untracked оставлены на месте (--keep-untracked): ' + untracked.length);
    } else {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const parkRoot = path.join(dir, 'tmp', 'parked', stamp);
      for (const rel of untracked) {
        const src = path.join(dir, rel);
        const dest = path.join(parkRoot, rel);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.renameSync(src, dest);
        console.log('  untracked запаркован: ' + rel + ' -> ' + path.relative(dir, dest).replace(/\\/g, '/'));
      }
      console.log('untracked не потеряны: верни из tmp/parked/' + stamp + ' после sync (mv обратно).');
    }
  }
  const branch = poolBranch();
  // fetch ДО расчёта отставания: устаревший origin/<ветка> давал ложное «отставание 0» (k4191, review-40).
  const hasOrigin = (() => { try { return git(['remote'], dir).split(/\r?\n/).includes('origin'); } catch { return false; } })();
  if (hasOrigin) {
    try {
      git(['fetch', 'origin'], dir);
    } catch (e) {
      console.warn('fetch origin не удался, сравниваю с локальным origin/' + branch + ': ' + String(e.message).split(/\r?\n/)[0]);
    }
  }
  const upstream = ['origin/' + branch, branch].find((ref) => hasRef(ref)) || '';
  if (!upstream) {
    console.error('нет ни origin/' + branch + ', ни ' + branch + ' - синхронизировать не с чем (сделай git fetch origin)');
    process.exit(2);
  }
  const before = Number(git(['rev-list', '--count', 'HEAD..' + upstream], dir)) || 0;
  if (!before) {
    console.log('worktree ' + name + ' уже содержит ' + upstream + ': отставание 0');
    process.exit(0);
  }
  console.log('worktree ' + name + ' отстал от ' + upstream + ' на ' + before + ' - синхронизирую');
  try {
    const merge = execSync('git merge ' + upstream + ' --no-edit', { cwd: dir, encoding: 'utf8' });
    console.log(merge.trim().split(/\r?\n/).slice(0, 3).join('\n'));
  } catch (e) {
    console.error('merge не прошёл: ' + String(e.stdout || e.message).trim().split(/\r?\n/).slice(0, 5).join('\n'));
    console.error('разбери конфликт в ' + dir + ' или отмени: git -C "' + dir + '" merge --abort');
    process.exit(1);
  }
  const after = Number(git(['rev-list', '--count', 'HEAD..' + upstream], dir)) || 0;
  console.log('worktree ' + name + ': отставание ' + before + ' -> ' + after);
} else if (cmd === 'remove') {
  // lease снимается без owner: после respawn в дереве мог остаться чужой живой lease, а дерево уходит целиком.
  try { run(bundleCommand('cli/worktree-lease', ['release', '--worktree', wt]), root); } catch { /* нет lease */ }
  const result = removeRegistered(wt, name);
  if (!result.ok) {
    console.error('worktree не удалён: ' + result.reason);
    process.exit(1);
  }
  console.log('worktree удалён: ' + wt);
} else if (cmd === 'prune') {
  process.exitCode = prune(process.argv.slice(3));
} else {
  console.log('использование: node scripts/worktree.mjs add <имя> [--card <id>] | sync <имя> [--keep-untracked] | remove <имя> | prune [--dry-run]');
  process.exit(1);
}
}

if (isCliEntry(import.meta.url)) main();
