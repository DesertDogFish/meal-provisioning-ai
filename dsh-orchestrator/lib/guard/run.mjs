// Инъектор косяков: проверяет обязательные вещи и печатает нарушения с командами починки.
//
//   node scripts/guard.mjs           # список нарушений (для вставки в отчёт)
//   node scripts/guard.mjs --strict  # exit 1, если есть нарушения
//   node scripts/guard.mjs --strict --worktree [<путь>]  # режим изолированного worktree (в linked worktree
//     включается сам, флаг - принудительно):
//     чужой долг (карточки/итерации/журналы других потоков) - предупреждение, своё - по-прежнему exit 1.
//     Своё = карточка lease этого дерева, dispatch его владельца или открытого замера с этим worktree.
//
// Что проверяет (то, что я реально забывал в этой сессии):
//   1. Доска (файл .dsh-kanban.json): схема, карточки без файла задачи, файлы задач без карточки,
//      больше размера пула карточек "In Progress", карточки со статусом DONE-в-файле задачи.
//   2. Журналы: metrics-log.md / retro-log.md старше последнего коммита кода → итерация не закрыта.
//   3. Гипотезы: наблюдения по H, которых нет в реестре; гипотезы "проверяется" без движения.
//   4. Агенты: незакрытые start-записи таймера (агент завис/упал без отчёта).
//   5. Дерево: больше двух незакоммиченных карточек (WIP) или мусорные файлы доски в корне.
//   6. Задачи: файлы в tasks/ со Status: DONE (должны быть перенесены в tasks/done/).
//   7. Тесты: тест <Модуль>.*.test.ts(x) не импортирует свой модуль → покрытие ложное.


import path from 'node:path';
import { execFileSync, execSync } from 'node:child_process';
import { stubReport } from './guard-test-stub.mjs';
import { parsePool, parseShortfallReason, poolLine, poolModelLoad, poolShortfall } from './lib/coder-pool.mjs';
import { readSessionFile } from '../session-files.mjs';
import { gateConfig, loadProcessConfig, poolConfig, workerSettingsConfig } from '../session-settings.mjs';
import { repeatedIdleJustifications, validateIdleJustification } from './lib/idle-justification.mjs';
import { buildProblemHelp, renderProblemHelp } from './lib/problem-help.mjs';
import { dashboardProblems } from '../dashboard-sections.mjs';
import { splitDoneWithoutIteration } from './lib/done-iteration.mjs';
import { OPEN_HYPOTHESES_MAX, VERDICT_N, duplicateNumbers, observationState } from './lib/hypothesis-machine.mjs';
import { REGISTRY_MD, duplicateOf, isOpen, loadRegistry, removedWithNumericObservations, similarHypothesis } from './lib/hypothesis-registry.mjs';
import { hypothesisStatus } from './lib/hypothesis-status.mjs';
import { detectLoss, lastWriteWasCli } from './lib/board.mjs';
import { readBoardSourceSafe, readImprovementsSource } from './lib/board-source.mjs';
import { improvementProblems } from '../process/improvements.mjs';
import { dashboardOkLine } from './lib/iteration-tail.mjs';
import { hookBodyProblem } from './lib/hooks.mjs';
import { reviewFirstIssue } from './lib/review-first.mjs';
import { pushGateProblems, unpushedMainMinutesOf } from '../push-gate.mjs';
import { LOCAL_QUEUE_FILE, readLocalQueue } from './lib/local-queue.mjs';
import { CALIBRATION_WARN_FACTOR, DEFAULT_WINDOW, calibrateCoefficients, calibrationWindowOf, parseCardEstimate, predictFor } from './lib/estimate-calibration.mjs';
import { calibrationRecordsFromStore } from '../estimate.mjs';
import { ciRepairContext, processWipIssue } from './lib/process-card.mjs';
import { duplicateBigRetros, repeatedBigRetroLines, repeatedRetroLines } from './lib/retro-quality.mjs';
import { countOpenFlakes } from './lib/flakes-counter.mjs';
import { oldestDoneOverLimit } from './lib/board-done.mjs';
import { finishedWithoutMetric } from './lib/journal-freshness.mjs';
import { loadWaivers, waivedProblem } from './lib/waivers.mjs';
import { budgetIncreases, budgetProblems, loadProcessBudget, measureProcess, processBudgetFile, processBudgetLabel, processSettings } from './lib/process-budget.mjs';
import { candidateAgeProblems, iterationDatesFromMetrics, parsePractices, practicesBudgetProblems } from './lib/practices.mjs';
import { theoryGateProblems } from './lib/theories.mjs';
import { cardIterations, currentIteration, gateProblems, isInCard, isKnownStatus, parseFeedback, statusRef } from './lib/feedback-registry.mjs';
import { extractNumber, flattenNumbers, loosenedKeys } from './lib/budget-guard.mjs';
import { buildDriftReport } from './lib/drift.mjs';
import { confirmedHypothesisIds, declaredHypothesisIds, injectRevision } from './rules/inject-sync.mjs';
import { TRIAGE_COLUMN, completedColumnIds, taskFileFromNote, taskFilesMentionedInNote } from './rules/task-status.mjs';
import { liveTimers } from './rules/timer-journal.mjs';
import { lastSegmentActivity, readMeasurementStates, roleOfAgentName } from './lib/measurement-pauses.mjs';
import { readMetricsRawJournal } from './lib/metrics-raw.mjs';
import { reviewProblems, worktreeProblems } from './lib/cycle-guard.mjs';
import { reviewPolicy, reviewSettings } from './lib/review-policy.mjs';
import { scanCommits } from './lib/git-scan.mjs';
import { ciReserveConfig, parseReserve, poolOverflow, reserveProblems } from './lib/ci-reserve.mjs';
import { leaseFileIn, normalizeWorktree, readLeases } from '../worktree-lease.mjs';
import { parseWorktrees, pickUpstream, staleWorktreeNotice, withStaleHint, worktreeName } from './lib/worktree-sync.mjs';
import { tmpHygiene } from './lib/tmp-clean.mjs';
import { sectionForRule } from './sections.mjs';
// k5949: счётчик обходов - единственный владелец маркеров; guard красит его порог.
import { JOURNALS as BYPASS_JOURNALS, countBypasses } from '../cli/bypass-count.mjs';
import { bypassGuardProblem } from '../process/bypass.mjs';
import { legacyStageCount, modeFindings } from './lib/mode-guard.mjs';
import { mainProjectRoot, projectExecFileSync, projectExecSync, projectFs, projectRoot, withProjectRoot } from './context.mjs';
import { isKnowledgeArchived } from '../process/knowledge-archive.mjs';
import { openStore } from '../store/index.mjs';
import { resolveDbPath } from '../store/db.mjs';
import { closedStageCoverage } from '../process/stage-health.mjs';
import { readReviews as readReviewsFromStore } from '../services/reviews.mjs';
import { readCiStatus } from '../store/ci-status.mjs';
import { readJournalTexts } from '../services/iteration-journal.mjs';
import { readTheoryRegistry } from '../services/theories.mjs';
import { readHypothesisRegistry } from '../services/hypotheses.mjs';
import { formatInjectBudgetLine, injectBudgetStatus } from '../services/inject-source.mjs';
import {
  bundleArgs, bundleModule, productCommand, productCoverageInclude, productFile, productRel, productScript, productScriptsDir, productSourcePrefixes,
} from '../runtime-paths.mjs';
/**
 * k5805: движок guard. Тело перенесено из scripts/guard.mjs дословно - правила и пороги
 * не менялись. runGuard синхронный: проектный корень задаётся на время вызова
 * (withProjectRoot), без process.chdir.
 *
 *   runGuard({ root, argv })              -> { exitCode, problems, ok, notes, foreign, counts }
 *   runGuard({ root, strict: true })      -> exitCode 1 при проблемах
 *   runGuard({ root, section: 'board' })  -> problems отфильтрованы секцией
 */
export function runGuard(options = {}) {
  return withProjectRoot(options.root ?? process.cwd(), () => runGuardInProject(options));
}

function runGuardInProject(options) {
const argv = options.argv ?? [];
const strict = options.strict ?? argv.includes('--strict');
const ciMode = options.ci ?? argv.includes('--ci');
// k4530: pre-commit хук передаёт флаг - пуш-правило к локальному коммиту не применяется.
const preCommit = options.preCommit ?? argv.includes('--pre-commit');
const jsonMode = options.json ?? argv.includes('--json');
// k6010: этапы не снимались у замеров до внедрения stage-хуков. Флаг ставит только
// iteration-close после проверенного разрешения владельца (--stages-na --owner-ok),
// поэтому дефолтное поведение guard не меняется.
const stagesNaApproved = options.stagesNaApproved ?? argv.includes('--stages-na-approved');
/** Куда писать человеческий/JSON вывод: CLI - console.log, инструмент - в никуда. */
const write = options.write ?? ((...args) => console.log(...args));
// k4645 #18: --worktree - guard гоняют в изолированном дереве кодера. Чужой долг
// (карточка/журнал другого потока) там предупреждает, своё блокирует как раньше.
const linkedWorktree = (() => {
  try {
    const list = parseWorktrees(projectExecSync('git worktree list --porcelain', { encoding: 'utf8' }));
    const here = path.resolve(projectExecSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim());
    return list.length > 1 && path.resolve(list[0].path) !== here ? here : null;
  } catch { return null; }
})();
const worktreeMode = (() => {
  if (options.worktree !== undefined) return options.worktree ? path.resolve(options.worktree === true ? projectRoot() : options.worktree) : null;
  const i = argv.indexOf('--worktree');
  if (i >= 0) {
    const v = argv[i + 1];
    return path.resolve(v && !v.startsWith('--') ? v : projectRoot());
  }
  // В linked worktree режим включается сам: guard читает доску и журналы главного checkout,
  // и чужой долг не должен блокировать коммит кодера (k4645 #18).
  return linkedWorktree;
})();
const closingCard = (() => {
  if (options.closingCard !== undefined) return options.closingCard;
  const i = argv.indexOf('--closing-card');
  return i >= 0 ? argv[i + 1] || '' : '';
})();
// Номер закрываемой итерации (передаёт iteration-close): гипотезные тренды
// судятся на состоянии ДО закрытия - иначе само закрытие переводит H через порог
// и гейт становится невыполнимым (guard до записей чист, после записей - красный).
const closingIteration = (() => {
  if (options.closingIteration !== undefined) return options.closingIteration;
  const i = argv.indexOf('--closing-iteration');
  const n = i >= 0 ? Number(argv[i + 1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
})();
const processBudget = loadProcessBudget();
const guardSettings = processSettings(processBudget);
// k5896: гипотезы/теории выведены в экспорт-архив - их правила больше не судят живой процесс.
const knowledgeArchived = isKnowledgeArchived({ fs: projectFs });
const POOL_SRC = 'store → pool';
const WORKERS_SRC = 'store → workers';
const problems = []; // { rule, text, fix }
const ok = [];
// k3949: журнал замеров - из главного checkout (туда пишет agent-timer), читается один раз.
const rawJournal = readMetricsRawJournal();
// k5949: секция gates читается один раз - ручка «без обходов» и пуш-гейт видят одно значение.
const gatesConfig = (() => {
  try { return JSON.parse(gateConfig().text ?? '{}'); } catch { return {}; }
})();
// k5954: pool.ciReserve (enabled/journal) - один раз на прогон guard.
const reserveConfig = ciReserveConfig(loadProcessConfig()?.pool?.ciReserve);

const add = (rule, text, fix, { cards = [], part = '' } = {}) => problems.push({ rule, text, fix, cards, part });

/** Ветка цикла для ключа ci_status (k5843/k5909): pool.branch из store, иначе main. */
const poolCiBranch = () => parsePool(poolConfig().text).pool.branch || 'main';

/**
 * Статус CI (k5843/k5887): единственный источник - store (.dsh/orchestrator.db → ci_status)
 * по ветке цикла. tmp/ci-status.json рантаймом не читается: это экспорт для внешних
 * инструментов, а не второй источник. Нет статуса - мягкий гейт, как раньше.
 */
const readCiStatusForGuard = (branch = poolCiBranch()) => {
  try {
    return { status: readCiStatus({ branch, root: mainProjectRoot() }), source: 'store', branch };
  } catch {
    return { status: null, source: null, branch };
  }
};

/* ---------- k4645 #18: чужой долг в worktree ---------- */
/**
 * Своё в этом worktree: карточки lease, dispatch владельца и открытых замеров с этим worktree.
 * Больше ничего не считаем своим: проблема без атрибуции остаётся блокирующей (guard не ослабляем).
 */
function ownWorktreeContext(wt) {
  const mine = new Set();
  const cardOfAgent = new Map();
  const target = normalizeWorktree(wt);
  try {
    const common = projectExecSync('git rev-parse --git-common-dir', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    for (const l of readLeases(leaseFileIn(path.resolve(common)))) {
      if (normalizeWorktree(l.worktree) !== target) continue;
      if (l.card) mine.add(String(l.card));
      if (l.owner) cardOfAgent.set(String(l.owner), String(l.card || ''));
    }
  } catch { /* не git-репозиторий - своих карточек нет */ }
  try {
    for (const [agent, st] of liveTimers(rawJournal).started) {
      if (!st.worktree || normalizeWorktree(st.worktree) !== target) continue;
      if (st.card) mine.add(String(st.card));
      cardOfAgent.set(agent, String(st.card || cardOfAgent.get(agent) || ''));
    }
  } catch { /* журнала замеров нет */ }
  for (const agent of [...cardOfAgent.keys()]) {
    try {
      const d = JSON.parse(projectFs.readFileSync(path.join(mainProjectRoot(), 'tmp', `dispatch-${agent}.json`), 'utf8'));
      if (d.card) { mine.add(String(d.card)); cardOfAgent.set(agent, String(d.card)); }
    } catch { /* dispatch мог не сохраниться */ }
  }
  return { mine, cardOfAgent };
}

/** Карточки, агенты и файлы задач, на которые ссылается проблема: по ним решается «моё или чужое». */
function attributedTo(p) {
  const text = `${p.text ?? ''}\n${p.fix ?? ''}`;
  const cards = new Set((p.cards ?? []).map(String));
  for (const m of text.matchAll(/(?<![\w.-])k\d{3,}(?![\w.-])/gi)) cards.add(m[0].toLowerCase());
  const taskRefs = [...new Set([...text.matchAll(/tasks\/[A-Za-z0-9_./-]+\.md/g)].map((m) => m[0]))];
  return { text, cards, taskRefs };
}

/**
 * Чужой ли долг: атрибуция есть и она целиком не про мои карточки. Без атрибуции - своё.
 * Ссылка только на файлы задач, которых нет в этом worktree, тоже признак чужого (устаревшая копия).
 */
function isForeignProblem(p, ctx, wt) {
  const { text, cards, taskRefs } = attributedTo(p);
  for (const [agent, card] of ctx.cardOfAgent) {
    if (!card || !agent) continue;
    const boundary = new RegExp(`(?<![\\w.-])${agent.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w.-])`);
    if (boundary.test(text)) cards.add(card);
  }
  if (cards.size) return ![...cards].some((c) => ctx.mine.has(c));
  if (taskRefs.length && taskRefs.every((rel) => !projectFs.existsSync(path.join(wt, rel)))) return true;
  return false;
}

// k4191: отставший worktree - отдельная диагностика, а не чужой долг. Правила не ослабляются:
// проблемы остаются, к их «Как починить» добавляется возможная причина.
const worktreeLag = (() => {
  if (ciMode || !linkedWorktree) return { behind: 0, name: '' };
  try {
    const exists = (ref) => {
      try { projectExecFileSync('git', ['rev-parse', '--verify', '--quiet', ref], { stdio: 'ignore' }); return true; } catch { return false; }
    };
    const upstream = pickUpstream({ originMain: exists('origin/main'), main: exists('main') });
    if (!upstream) return { behind: 0, name: worktreeName(linkedWorktree) };
    const behind = Number(projectExecSync(`git rev-list --count HEAD..${upstream}`, { encoding: 'utf8' }).trim()) || 0;
    return { behind, name: worktreeName(linkedWorktree) };
  } catch {
    return { behind: 0, name: '' };
  }
})();
const notes = [];
{
  const notice = staleWorktreeNotice(worktreeLag);
  if (notice) notes.push(notice);
}

// k4004: голый --closing-card без --closing-iteration не считается доказательством закрытия.
if (closingCard && !closingIteration) {
  add(
    'закрытие',
    `голый --closing-card ${closingCard} без --closing-iteration не считается доказательством закрытия`,
    `закрывай только полным прогоном через iteration-close: node scripts/iteration-close.mjs --card ${closingCard} … (он передаёт оба флага)`,
  );
}

/**
 * Записи независимого ревью из store (k5887): tasks/reviews.jsonl - рендер/экспорт,
 * а не источник. Store недоступен - пусто: guard не выдумывает вердикты из файла.
 */
let reviewsCache = null;
const readReviews = () => {
  if (reviewsCache) return reviewsCache;
  try {
    reviewsCache = readReviewsFromStore({ root: projectRoot() });
  } catch {
    reviewsCache = [];
  }
  return reviewsCache;
};

/**
 * Тексты журналов итераций из store (k5887, срез 3): tasks/metrics-log.md и
 * tasks/retro-log.md - рендер/экспорт, а не источник. Store недоступен - пусто:
 * guard не выдумывает итерации из файла, а правила на пустом журнале молчат.
 */
let journalsCache = null;
const readJournals = () => {
  if (journalsCache) return journalsCache;
  try {
    journalsCache = readJournalTexts({ root: projectRoot() });
  } catch {
    journalsCache = { available: false, metricsText: '', retroText: '' };
  }
  return journalsCache;
};

/** Объём и файлы среза карточки из git: те же коммиты, что у scanCommits, плюс имена файлов. */
const sliceDiffOf = (id) => {
  try {
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- cmd собирает scanCommits (lib/git-scan.mjs) из литеральных git-команд и id карточки из доски (kNNNN)
    const scan = scanCommits((cmd) => projectExecSync(cmd, { encoding: 'utf8' }), id);
    if (!scan.commits) return { changedLines: null, files: [] };
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- id - номер карточки kNNNN
    const files = projectExecSync(`git log --name-only --format= --grep=${id} -- .`, { encoding: 'utf8' })
      .split('\n').map((s) => s.trim()).filter(Boolean);
    return { changedLines: scan.lines, files };
  } catch {
    return { changedLines: null, files: [] };
  }
};

const driftReport = (() => {
  try {
    return buildDriftReport();
  } catch {
    return null; 
  }
})();

if (projectFs.existsSync('e2e/flakes.json')) {
  let openFlakes;
  try { openFlakes = countOpenFlakes(JSON.parse(projectFs.readFileSync('e2e/flakes.json', 'utf8'))); } catch { openFlakes = null; }
  if (openFlakes != null) ok.push(openFlakes > guardSettings.flakesMax
    ? `флейки: ${openFlakes} открытых (>${guardSettings.flakesMax}) — spawn-guard блокирует новую работу, кроме починки флейков`
    : `флейки: ${openFlakes} открытых (лимит ${guardSettings.flakesMax})`);
}

if (ciMode) {
  ok.push('хуки: пропущено в --ci (в CI-чекауте хуки не требуются)');
} else try {
  const hookDir = projectExecSync('git rev-parse --git-path hooks', { encoding: 'utf8' }).trim();
  for (const name of ['pre-commit', 'commit-msg']) {
    const p = path.join(hookDir, name);
    let body = '';
    try { body = projectFs.readFileSync(p, 'utf8'); } catch { body = ''; }
    const hookProblem = hookBodyProblem(name, body);
    if (hookProblem) {
      add('хуки', `git-хук ${name}: ${hookProblem}`, 'выполни hook_install (инструмент плагина) - он ставит управляемые хуки в общий git-каталог');
    }
  }
  if (!problems.some((p) => p.rule === 'хуки')) ok.push('хуки: pre-commit и commit-msg стоят от плагина');
} catch { /* нет git — проверка не блокирует */ }

if (!ciMode) {
  const ciInfo = readCiStatusForGuard();
  if (ciInfo.status) {
    const ci = ciInfo.status;
    const src = `store → ci_status[${ciInfo.branch}]`;
    if (!ci.sha) {
      // Не problem: без GH_TOKEN статус не пересобрать, а блокировать все коммиты нельзя.
      // Видимость даём, доверие — нет: spawn-guard такой статус зелёным не считает.
      ok.push(`ci: ${src} без sha (старый формат) — «зелёный» не доказан, пересобери: node scripts/ci-status.mjs`);
    } else {
      ok.push(`ci: статус ${ci.conclusion ?? (ci.red ? 'red' : 'green')} по ${String(ci.sha).slice(0, 8)}${(ci.jobs || []).length ? ' · упали: ' + ci.jobs.join(', ') : ''} (${src})`);
    }
  }
}

// k4004: гейт недопушенного main — ветка цикла не должна висеть впереди origin
// дольше gates.unpushedMainMinutes и не должна содержать незапушенные approve-коммиты.
// k4530: в pre-commit не применяется (дедлок «ревью → Done»: нельзя закоммитить журналы,
// пока approve-коммит не запушен, а пуш требует чистого дерева). В --ci поведение прежнее.
if (!ciMode && !preCommit) {
  try {
    const branch = parsePool(poolConfig().text).pool.branch || 'main';
    const localRef = 'refs/heads/' + branch;
    const remoteRef = 'origin/' + branch;
    const refExists = (ref) => {
      try { projectExecFileSync('git', ['show-ref', '--verify', '--quiet', ref], { stdio: 'ignore' }); return true; } catch { return false; }
    };
    if (!refExists(localRef)) {
      ok.push(`пуш: локальной ветки ${branch} нет — гейт недопушенного ${branch} не применяется`);
    } else if (!refExists('refs/remotes/' + remoteRef)) {
      ok.push(`пуш: ${remoteRef} не настроен — гейт недопушенного ${branch} не применяется`);
    } else {
      const raw = projectExecFileSync('git', ['log', '--format=%H %ct', `${remoteRef}..${branch}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
      const aheadCommits = raw ? raw.split(/\r?\n/).map((l) => {
        const [sha, ts] = l.split(/\s+/);
        return { sha, at: Number(ts) * 1000 };
      }) : [];
      const maxMinutes = unpushedMainMinutesOf(gatesConfig);
      const approveCommits = readReviews().filter((r) => r && r.verdict === 'approve' && r.commit).map((r) => String(r.commit));
      const gateProblems = pushGateProblems({ branch, aheadCommits, approveCommits, now: new Date(), maxMinutes });
      for (const p of gateProblems) add(p.rule, p.text, p.fix);
      if (!gateProblems.length) {
        ok.push(`пуш: ${branch} не впереди ${remoteRef}${aheadCommits.length ? ` (свежих ${aheadCommits.length} ≤ ${maxMinutes} мин)` : ''}`);
      }
    }
  } catch { /* нет git или настроек — не блокируем */ }
}

// k5949: ручка «без обходов». --no-verify технически не запретить (git не зовёт хук),
// поэтому защита - явный учёт маркеров: учтённый обход в пороговом окне = красный guard.
if (gatesConfig.forbidBypass === true) {
  // Журналы живут в главном checkout: worktree-копия устаревает и не должна прятать обход.
  const bypassRoot = mainProjectRoot();
  const journals = {};
  for (const [key, rel] of Object.entries(BYPASS_JOURNALS)) journals[key] = readSessionFile(rel, { cwd: bypassRoot }) ?? '';
  const problem = bypassGuardProblem(countBypasses({ journals }));
  if (problem) add('обход', problem.text, problem.fix);
  else ok.push('обходы: маркеров в последних итерациях нет (gates.forbidBypass=true)');
}

// k6023: явная изоляция продукта не выглядит «всё чисто» - пропущенные продуктовые проверки
// называются, а собственные проверки guard продолжают работать.
const productDir = productScriptsDir();
if (!productDir || !projectFs.existsSync(productDir)) notes.push('продукт не настроен (product.scriptsDir пуст или каталога нет): продуктовые проверки (бюджеты, инжект, coverage-include) пропущены - это изоляция, а не чистота');
const budgetFile = processBudgetFile();
const injectFile = productFile('inject-template.md');
if (budgetFile && projectFs.existsSync(budgetFile) && injectFile && projectFs.existsSync(injectFile)) {
  const budget = processBudget;
  const actual = measureProcess({ injectText: projectFs.readFileSync(injectFile, 'utf8') });
  const issues = budgetProblems(actual, budget);
  if (issues.length) add('process-budget', issues.join('; '), 'уменьши инжект/журналы или зафиксируй новую цену с причиной в ' + processBudgetLabel());
  else ok.push(`process-budget: инжект ${actual.blocks} блоков / ${actual.hypotheses} H, журналы в бюджете`);
  // Храповик: бюджет нельзя поднять молча — только с машинной записью waiver.
  try {
    const before = JSON.parse(projectExecFileSync('git', ['show', 'HEAD:' + productRel('process-budget.json')], { encoding: 'utf8' }));
    const raised = budgetIncreases(before, budget);
    const budgetWaivers = loadWaivers().records;
    const okRaised = raised.filter((k) => budgetWaivers.some((r) => r.rule === 'process-budget' && r.id === k));
    const silent = raised.filter((k) => !okRaised.includes(k));
    if (silent.length) add('process-budget', `бюджет повышен без обоснования: ${silent.join(', ')}`, `добавь строку в tasks/waivers.jsonl: {"rule":"process-budget","id":"<ключ>","reason":"...","owner":"...","until":"..."}`);
  } catch { /* файла ещё нет в HEAD — это первая версия */ }
}

// k5895: бюджет инжекта store.injects (занято/лимит, %, активные/исключённые/кандидаты).
try {
  const dbFile = resolveDbPath({ root: mainProjectRoot() });
  if (projectFs.existsSync(dbFile)) {
    const store = openStore({ file: dbFile });
    try {
      const status = injectBudgetStatus({ store });
      if (status && (status.activeCount || status.pausedCount || status.archivedCount)) {
        const line = formatInjectBudgetLine(status);
        if (status.bytes > status.limitBytes || status.blocks > status.limitBlocks) {
          add('инжект-бюджет', 'инжект-секция сверх бюджета: ' + line, 'уменьши активные правила или подними лимит injectKb/injectBlocks в store осознанно');
        } else if (status.warn) {
          notes.push('инжект-бюджет >80%: ' + line);
        } else {
          ok.push(line);
        }
      }
    } finally {
      store.close();
    }
  }
} catch { /* store недоступен - проверка пропущена */ }

{
  const headText = (file) => {
    try { return projectExecFileSync('git', ['show', 'HEAD:' + file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch { return null; }
  };
  const workText = (file) => {
    try { return projectFs.readFileSync(file, 'utf8'); } catch { return null; }
  };
  const budgetWaivers = loadWaivers().records;
  const checkLoosening = (file, beforeMap, afterMap, direction) => {
    for (const { key, before, after } of loosenedKeys(beforeMap, afterMap, direction)) {
      if (budgetWaivers.some((r) => r.rule === 'budget:' + file && r.id === key)) continue;
      add('бюджеты', `${file}: бюджет ослаблен ${key} ${before} -> ${after}`, `верни бюджет обратно или добавь waiver в tasks/waivers.jsonl: {"rule":"budget:${file}","id":"${key}","reason":"...","owner":"...","until":"..."}`);
    }
  };
  // Продуктовые файлы бюджетов - только по product.scriptsDir; в изоляции сверять нечего.
  const jsonSpec = [
    { name: 'lint-budget.json', pick: (j) => j.budgets ?? {}, direction: 'max' },
    { name: 'dep-budget.json', pick: (j) => j, direction: 'max' },
    { name: 'dup-budget.json', pick: (j) => j, direction: 'max' },
    { name: 'coverage-baseline.json', pick: (j) => j.modules ?? {}, direction: 'min' },
  ];
  for (const { name, pick, direction } of jsonSpec) {
    const file = productRel(name);
    if (!file) continue;
    const head = headText(file);
    const work = workText(file);
    if (!head || !work) continue;
    try {
      checkLoosening(file, flattenNumbers(pick(JSON.parse(head))), flattenNumbers(pick(JSON.parse(work))), direction);
    } catch { /* битый JSON ловит свой гейт */ }
  }
  const textSpec = [
    { name: 'bundle-size.mjs', re: /DEFAULT_BASELINE\s*=\s*(\d+(?:\.\d+)?)/, direction: 'max', key: 'DEFAULT_BASELINE' },
    { file: 'backend/pom.xml', re: /<minimum>([\d.]+)<\/minimum>/, direction: 'min', key: 'jacoco-minimum' },
    { file: 'vitest.config.ts', re: /thresholds:\s*\{[^}]*lines:\s*(\d+)/s, direction: 'min', key: 'vitest-lines' },
  ];
  for (const { name, file, re, direction, key } of textSpec) {
    const target = name ? productRel(name) : file;
    if (!target) continue;
    const head = headText(target);
    const work = workText(target);
    if (!head || !work) continue;
    const before = extractNumber(head, re);
    const after = extractNumber(work, re);
    if (before == null || after == null) continue;
    checkLoosening(target, { [key]: before }, { [key]: after }, direction);
  }
}

if (projectFs.existsSync('docs/practices.md')) {
  const pText = projectFs.readFileSync('docs/practices.md', 'utf8');
  const parsed = parsePractices(pText);
  const pProblems = practicesBudgetProblems({ parsed, bytes: Buffer.byteLength(pText) });
  if (pProblems.length) add('практики', pProblems.join('; '), 'вытесни лишние снизу: node scripts/practices.mjs promote-all (архив — tasks/archive/practices-evicted.md)');
  else ok.push(`практики: ${parsed.active.length} активных, в бюджете`);
  if (parsed.candidates.length) {
    const { retroText, metricsText } = readJournals();
    const cardMap = cardIterations(retroText);
    const window = guardSettings.practicesCandidateWindow;
    const { aged, unknown } = candidateAgeProblems(parsed, {
      current: currentIteration(),
      window,
      cardMap,
      iterationDates: iterationDatesFromMetrics(metricsText, cardMap),
    });
    if (aged.length) {
      const list = aged.map((c) => `[${c.tag}] ${c.text.slice(0, 60)} (${c.age} итер.)`).join('; ');
      add(
        'практики-кандидаты',
        `кандидатов ${aged.length} старше ${window} итераций — подними или выкинь: ${list}`,
        'node scripts/practices.mjs promote-all (или убери лишнее из секции «Кандидаты»); на интеграции это делает scripts/integrate.mjs',
      );
    } else {
      ok.push(`практики-кандидаты: ${parsed.candidates.length} в окне ${window} итер.${unknown.length ? `, ${unknown.length} без возраста` : ''}`);
    }
  }
}

let board = null;
let boardRead = null;
{
  const parsed = readBoardSourceSafe();
  boardRead = parsed;
  if (parsed.board) {
    board = parsed.board;
  } else {
    const problems = parsed.problems || [];
    const labelProblems = problems.filter((p) => /: метка .+ не объявлена$/.test(p));
    if (labelProblems.length && labelProblems.length === problems.length) {
      add('доска', `карточки ссылаются на несуществующие метки: ${labelProblems.join('; ')}`, 'добавить метку в labels или снять с карточки — иначе панель покажет «доска испорчена»');
    } else {
      const reasons = [parsed.storeError, ...problems].filter(Boolean);
      add('доска', `доска не читается (${parsed.source}: ${parsed.path}): ` + reasons.slice(0, 3).join('; '), 'восстановить из tmp/kanban-valid-backup.json');
    }
  }
}
// k5894: улучшения (§15.6) - подтверждённое без пути, кандидат без пути/эффекта/даты,
// мёртвое не в архиве, переполненный бюджет инжекта. Store читается readOnly и без
// миграции (board-source.readImprovementsSource): нет store или другая версия схемы -
// правило молчит, а не красит чужим долгом.
{
  const improvements = readImprovementsSource();
  if (improvements.available) {
    const configuredInject = Number(improvements.settings?.['improvements.injectLimit']);
    const configuredOpen = Number(improvements.settings?.['improvements.openWindowHours']);
    const improvementVerdict = improvementProblems(improvements.rows, {
      now: Date.now(),
      ...(Number.isInteger(configuredInject) && configuredInject > 0 ? { injectLimit: configuredInject } : {}),
      ...(Number.isInteger(configuredOpen) && configuredOpen > 0 ? { openWindowHours: configuredOpen } : {}),
    });
    for (const problem of improvementVerdict.problems) add(problem.rule, problem.text, problem.fix);
    if (!improvementVerdict.problems.length) ok.push(improvementVerdict.okLine);
  }
}
// В linked worktree доска — из главного checkout: файлы задач её карточек могут лежать
// и в текущем дереве, и в главном (чужие карточки не должны блокировать коммит своим отсутствием).
const taskRoots = [...new Set([path.resolve('tasks'), path.resolve(mainProjectRoot(), 'tasks')])];
const taskFiles = new Set();
for (const tasksDir of taskRoots) {
  try {
    for (const f of projectFs.readdirSync(tasksDir)) if (f.endsWith('.md')) taskFiles.add(f);
  } catch { /* нет каталога задач в этом дереве */ }
}
if (board) {
  const doneInfo = oldestDoneOverLimit(board.cards || [], guardSettings.doneLimit, board.completedColumnId ?? 'c4');
  if (doneInfo.over.length) {
    add('доска', `в Done ${doneInfo.count} карточек (лимит ${guardSettings.doneLimit}) — удали самые старые: ${doneInfo.over.slice(0, 5).map((c) => c.id).join(', ')}…`, 'чинить через доску: node scripts/kanban.mjs delete <id> (не редактируй .dsh-kanban.json руками)');
  }
}
if (projectFs.existsSync('e2e/flakes.json')) {
  const flakesNow = Date.now();
  const MAX_DAYS = guardSettings.quarantineMaxDays;
  let flakes = null;
  try {
    flakes = JSON.parse(projectFs.readFileSync('e2e/flakes.json', 'utf8'));
  } catch (e) {
    add('флейки', 'e2e/flakes.json не читается: ' + String((e && e.message) || e).slice(0, 120), 'поправь JSON: e2e/flakes.json');
  }
  if (flakes) {
    const list = Array.isArray(flakes.quarantine) ? flakes.quarantine : null;
    if (!list) {
      add('флейки', 'e2e/flakes.json: quarantine не массив', 'формат: { "quarantine": [ { "test", "reason", "retries", "date" } ] }');
    } else {
      const problems = [];
      for (const f of list) {
        if (!f || typeof f !== 'object') { problems.push('не-объект ' + JSON.stringify(f)); continue; }
        const name = f.test || '(без имени)';
        const ts = Date.parse(f.date);
        if (!f.reason) problems.push(name + ': нет причины');
        else if (!Number.isFinite(ts)) problems.push(name + ': невалидная дата ' + JSON.stringify(f.date));
        else if (ts > flakesNow) problems.push(name + ': дата в будущем');
        else if ((flakesNow - ts) / 86400000 > MAX_DAYS) problems.push(name + ': старше ' + MAX_DAYS + ' дней');
      }
      if (problems.length) add('флейки', 'карантин: ' + problems.join(', '), 'укажи причину и дату заново или почини тест: e2e/flakes.json');
      else ok.push(`флейки: в карантине ${list.length}, у всех причина и свежая дата`);
    }
  }
}
if (board) {
  const terminalCols = completedColumnIds(board);
  const noEst = (board.cards || []).filter((c) => !terminalCols.has(c.columnId) && !parseCardEstimate(c));
  if (noEst.length) {
    add('доска', `открытых карточек без оценки: ${noEst.length} (${noEst.map((c) => c.id).join(', ')})`, 'заполни поля complexity и estimateMinutes (card_change) до старта (калибровка — lib/guard/lib/estimate-calibration.mjs)');
  }
}
// --ci судит залитое состояние, а не живую работу: dispatch-записи активных агентов пропускаются.
if (ciMode) ok.push('диспетч: живые dispatch-записи пропущены в --ci');
else try {
  // Хвост после ротации Done: dispatch-запись карточки, которой уже нет на доске, - мусор,
  // а не проблема (k4334). Чистку таких хвостов делает card.mjs close.
  const orphans = [];
  for (const f of projectFs.readdirSync('tmp').filter((f) => /^dispatch-.*\.json$/.test(f))) {
    const rec = JSON.parse(projectFs.readFileSync('tmp/' + f, 'utf8'));
    if (rec.card && board && !(board.cards || []).some((c) => c.id === rec.card)) {
      orphans.push(`${f}→${rec.card}`);
    }
    const briefPath = String(rec.brief || '');
    const briefMtime = briefPath && projectFs.existsSync(briefPath) ? projectFs.statSync(briefPath).mtimeMs : 0;
    const at = Date.parse(rec.at) || 0;
    if (briefMtime && at < briefMtime) {
      add('диспетч', `${f}: запись старше брифа ${briefPath} - бриф переписан после отправки (задание ушло в обход spawn-guard)`, 'перезапусти: node scripts/dispatch.mjs --agent <agent> --card <card> --brief <бриф>');
    }
  }
  if (orphans.length) ok.push(`диспетч: ${orphans.length} записей карточек вне доски - хвосты ротации Done, не проблема: ${orphans.slice(0, 5).join(', ')}`);
} catch { /* нет tmp или битая запись */ }
if (board) {
  if (ciMode) {
    ok.push('ревью-первым / процессный-WIP: настройки сессии (' + WORKERS_SRC + ') пропущены в --ci');
  } else {
    const reviewColId = ((board.columns || []).find((col) => /review/i.test(col.title || '')) || { id: 'c3' }).id;
    const reviewCards = (board.cards || []).filter((x) => x.columnId === reviewColId);
    const working = (board.cards || []).filter((x) => x.columnId === 'c2');
    const repair = ciRepairContext(board.cards || []);
    let settings = null;
    try { settings = JSON.parse(workerSettingsConfig().text ?? ''); } catch { /* нет настроек - дефолт */ }
    let localQueue = { active: false, reason: '', closedByCi: false };
    try {
      const qBranch = poolCiBranch();
      const ciStatus = readCiStatusForGuard(qBranch).status;
      let qHeadSha = null;
      try { qHeadSha = projectExecFileSync('git', ['rev-parse', '--verify', qBranch], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null; } catch { qHeadSha = null; }
      localQueue = readLocalQueue({ file: LOCAL_QUEUE_FILE, ciStatus, now: new Date(), headSha: qHeadSha });
    } catch { /* журнал очереди недоступен — режим не активен */ }
    const issue = reviewFirstIssue({ reviewCards, working, settings, agent: process.env.AGENT_NAME ?? '', localQueueActive: localQueue.active, repairOnly: repair.repairOnly });
    if (issue?.bypassed) {
      ok.push(`ревью-первым: в работе только починка CI/гейтов (${issue.working.join(', ')}), лимит ${issue.limit} не применяется (k3576/k3952)`);
    } else if (issue) {
      add('ревью-первым', `в Review ${reviewCards.length} > лимита ${issue.limit}, а в работе ${issue.working.join(', ')}`, `сначала ревью: возьми карточку из Review (${issue.hint}) или подними reviewWipLimit в ${WORKERS_SRC}`);
    } else if (localQueue.active) {
      ok.push(`ревью-первым: лимит снят режимом «локальная очередь»: ${localQueue.reason} (${LOCAL_QUEUE_FILE})`);
    } else if (localQueue.closedByCi) {
      ok.push('ревью-первым: локальная очередь погашена зелёным CI — закрой запись: node scripts/lib/local-queue.mjs close');
    }
    const pWip = processWipIssue(board.cards || [], settings || {});
    if (pWip && repair.repairOnly) {
      ok.push(`процессный-WIP: в работе только починка CI/гейтов (${repair.ids.join(', ')}), лимит ${pWip.limit} не применяется (k3576)`);
    } else if (pWip) {
      add('процессный-WIP', `процессных карточек в работе ${pWip.count} ≥ лимита ${pWip.limit}: ${pWip.ids.join(', ')}`, `закрой процессную карточку или явно подними processWipLimit в ${WORKERS_SRC} с причиной в задаче`);
    }
  }
}
if (!ciMode) try {
  const briefFiles = projectFs.readdirSync('tmp').filter((f) => /^brief-.*\.md$/.test(f));
  if (briefFiles.length) {
    const starts = rawJournal.records.filter((x) => x.kind === 'start');
    const last = starts[starts.length - 1];
    if (!last || !last.brief) {
      add('инжект', `есть ${briefFiles.join(', ')}, но в последнем замере нет --brief`, 'передай бриф в старт замера: node scripts/agent-timer.mjs start ... --brief tmp/brief-<agent>.md');
    }
  }
} catch { /* нет tmp */ }
// Файлы задач, уже перенесённые в tasks/done/<месяц>/: карточка в Done может ссылаться на
// старый путь tasks/<файл>.md, пока note не обновлён, и это НЕ сирота (случай k1669, 12.12).
const doneTaskFiles = new Set();
for (const tasksDir of taskRoots) {
  try {
    for (const f of projectFs.readdirSync(path.join(tasksDir, 'done'), { recursive: true })) {
      const s = String(f);
      if (s.endsWith('.md')) doneTaskFiles.add(s.split(/[\\/]/).pop());
    }
  } catch { /* нет tasks/done - нечего учитывать */ }
}
if (board) {
  const refOf = (c) => {
    const ref = taskFileFromNote(c.note);
    if (!ref) return null;
    const rel = ref.replace(/^tasks\//, '');
    const base = rel.split('/').pop();
    return rel.includes('/') || taskFiles.has(base) || doneTaskFiles.has(base) ? base : null;
  };
  // Правило владельца 19.12: карточка самодостаточна - подробное описание в note заменяет файл;
  // файл задачи создаётся только для архива после закрытия.
  const selfContained = (c) => {
    const note = String(c.note ?? '');
    return note.length >= 160 && /(Цель|Декомпозиция|Шаги|Что сделать|Критери)/.test(note);
  };
  const archivedCols = completedColumnIds(board);
  const orphans = board.cards.filter((c) => !archivedCols.has(c.columnId) && !refOf(c) && !selfContained(c));
  if (orphans.length) {
    add(
      'доска',
      `карточек без файла задачи: ${orphans.length} (${orphans.slice(0, 3).map((c) => c.id).join(', ')})`,
      ciMode
        ? 'в чистом чекауте файла нет — скорее всего он не закоммичен: git add tasks/<файл>.md (или создать файл и прописать в note)'
        : 'удалить или создать tasks/<файл>.md и прописать в note',
    );
  }
  try {
    const st = projectExecFileSync('git', ['status', '--porcelain=v1', '--', 'tasks'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const untracked = new Set(st.split(/\r?\n/).filter((l) => /^\?\?\s+tasks\//.test(l)).map((l) => l.replace(/^\?\?\s+/, '').trim()));
    if (untracked.size) {
      // --ci судит только закрытое: у Done файл задачи обязан быть закоммичен, открытые - живая работа.
      const scoped = ciMode ? board.cards.filter((c) => c.columnId === board.completedColumnId) : board.cards;
      for (const c of scoped) {
        const ref = taskFileFromNote(c.note);
        if (ref && untracked.has(ref)) {
          add('доска', `карточка ${c.id} ссылается на незакоммиченный файл задачи ${ref} — в CI-чекауте карточка будет «без файла»`, `git add ${ref} && закоммить вместе с доской`);
        }
      }
    }
  } catch { /* нет git — правило не блокирует */ }
  // Охват файлов - по любому упоминанию в note (проза включительно): файл задачи может
  // обслуживать пачку карточек, а строгая ссылка (taskFileFromNote) - про файл САМОЙ карточки.
  const covered = new Set(board.cards.flatMap((c) => taskFilesMentionedInNote(c.note).map((ref) => ref.split('/').pop())));
  const docs = new Set(['BOARD-STATE.md', 'agent-test-trip.md', 'improvement-cycle.md', 'metrics-log.md', 'retro-log.md', 'agent-feedback.md']);
  const missing = [...taskFiles].filter((f) => !covered.has(f) && !docs.has(f));
  if (missing.length) {
    add('доска', `файлов задач без карточки: ${missing.length} (${missing.slice(0, 3).join(', ')})`, 'добавь карточку через card_create в store доски и запиши её id в файл задачи, либо удали осиротевший файл задачи');
  }
  // k3541: карточка в Triage ещё не разобрана - без оценки её нельзя переводить в Todo и стартовать.
  const triage = board.cards.filter((c) => c.columnId === TRIAGE_COLUMN);
  const unestimated = triage.filter((c) => !parseCardEstimate(c));
  if (unestimated.length) {
    add('доска', `карточек в Triage без оценки: ${unestimated.length} (${unestimated.map((c) => c.id).join(', ')})`, 'прочитай задачу, разбери и заполни complexity и estimateMinutes (card_change); после разбора Triage → Todo');
  } else if (triage.length) {
    ok.push(`доска: в Triage ${triage.length} карточек, у всех есть оценка (разбор до старта)`);
  }
  const inProgress = board.cards.filter((c) => c.columnId === 'c2');
  if (!ciMode) {
    const wipPool = parsePool(poolConfig().text);
    if (inProgress.length > wipPool.pool.size) {
      const wipRepair = ciRepairContext(board.cards || []);
      // k3964: потолок сверх пула - один владелец (ci-reserve.poolOverflow), числа прежние.
      const cap = poolOverflow({ inProgress: inProgress.length, poolSize: wipPool.pool.size, reserve: reserveConfig });
      if (wipRepair.repairOnly && !cap.over) {
        ok.push(`WIP: карточек In Progress ${inProgress.length} > пула ${wipPool.pool.size} (${inProgress.map((c) => c.id).join(', ')}), но в работе только починка CI/гейтов — лимит пула не применяется, сверх пула ${cap.excess}/${cap.reserveMax} (CI-резерв, k3576)`);
      } else if (wipRepair.repairOnly) {
        add('WIP', `карточек In Progress ${inProgress.length}: сверх пула ${cap.excess} > CI-резерва ${cap.reserveMax}`, `дождись мержа/пуша или закрой лишние CI-карточки: журнал — ${reserveConfig.journal}`);
      } else {
        add('WIP', `карточек In Progress: ${inProgress.length} (${inProgress.map((c) => c.id).join(', ')})`, `оставить ${wipPool.pool.size}: лимит пула (${POOL_SRC} size=${wipPool.pool.size})`);
      }
    }
  }
  // CI-резерв: журнал временного расширения пула (только CI-only карточки, не больше размера пула).
  if (!ciMode && projectFs.existsSync(reserveConfig.journal)) {
    try {
      const records = parseReserve(projectFs.readFileSync(reserveConfig.journal, 'utf8'));
      const wipPool = parsePool(poolConfig().text);
      const rps = reserveProblems({ records, cards: board.cards || [], pool: wipPool.pool, reserve: reserveConfig });
      for (const p of rps) add(p.rule, p.text, p.fix);
      if (!rps.length) ok.push(`CI-резерв: ${records.filter((r) => !r.releasedAt).length} активных в пределах пула ${wipPool.pool.size}`);
    } catch { /* битый журнал - проблема ниже по правилам */ }
  }
  // worktree после мержа: карточка в Done, а lease жив - worktree не снесён (напоминание, а не память).
  if (!ciMode) {
    try {
      const common = projectExecSync('git rev-parse --git-common-dir', { encoding: 'utf8' }).trim();
      const leases = readLeases(leaseFileIn(path.resolve(common)));
      if (leases.length) {
        const wps = worktreeProblems({ leases, cards: board.cards || [], completedColumnId: board.completedColumnId ?? 'c4' });
        for (const p of wps) add(p.rule, p.text, p.fix, { cards: p.cards || [] });
        if (!wps.length) ok.push(`worktree: ${leases.length} lease, у Done-карточек не висят`);
      }
    } catch { /* нет git или реестра lease - правило не блокирует */ }
  }
  // Обязательное ревью: одна политика (lib/review-policy.mjs) - UI, гейты/деньги/миграции,
  // критичность и объём среза, а не отдельное правило в каждом скрипте.
  {
    const cyclePool = parsePool(poolConfig().text).pool;
    if (cyclePool.deliverySince) {
      const reviews = readReviews();
      const policySettings = reviewSettings();
      const doneCol = board.completedColumnId ?? 'c4';
      let required = 0;
      for (const c of (board.cards || []).filter((x) => x && x.columnId === doneCol)) {
        if (!c.completedAt || String(c.completedAt) < cyclePool.deliverySince) continue;
        if (reviews.some((r) => r && r.card === c.id && r.verdict === 'approve')) continue;
        const diff = sliceDiffOf(c.id);
        const policy = reviewPolicy({ card: c, changedLines: diff.changedLines, files: diff.files, settings: policySettings });
        if (!policy.required) continue;
        required++;
        add('ревью', `${c.id}: ${policy.reasons.join('; ') || 'политика ревью'} - обязателен ревьюер, а approve нет`, `проведи ревью и запиши вердикт инструментом review_verdict (проверить: dsh-orchestrator reviews list --card ${c.id})`, { cards: [c.id] });
      }
      if (!required) ok.push('ревью: Done-карточки проверены политикой (UI/критичность/гейты/объём)');
    }
  }
  // Archive - тоже терминальное состояние: completedAt там история завершения, а не ошибка колонки.
  const completedColumns = completedColumnIds(board);
  const badDone = board.cards.filter((c) => !completedColumns.has(c.columnId) && c.completedAt);
  if (badDone.length) add('доска', `completedAt у карточек не в Done: ${badDone.map((c) => c.id).join(', ')}`, 'исправить columnId или completedAt');
  if (board.schemaVersion !== 6) add('доска', 'schemaVersion не 6: ' + board.schemaVersion, 'перечитать файл плагином');
  // 1а) против снимка прошлой валидной версии: потеря карточек ИЛИ откат ревизии - так выглядит
  // перезапись доски устаревшей копией панели (её память), из-за которой и приходится ребутать харнесс.
  // Один владелец правила - scripts/lib/board.mjs detectLoss (его же использует kanban verify).
  try {
    const loss = detectLoss();
    if (!loss.ok && (loss.lost.length || loss.revision)) {
      const panel = Boolean(loss.revision);
      add(
        'доска',
        loss.reason,
        panel
          ? 'перезагрузи панель доски (она пишет из памяти) и только потом правь снова; проверь: node scripts/kanban.mjs verify'
          : 'похоже на перезапись устаревшей копией панели. Сверь: node scripts/kanban.mjs verify · восстанови: node scripts/kanban.mjs repair --force',
      );
      if (loss.lost.length) {
        const metrics = readJournals().metricsText;
        if (!loss.lost.some((id) => metrics.includes(id))) {
          add('доска', `доска разошлась с last-good без записи итерации: потеря ${loss.lost.join(', ')}`, 'после восстановления закрыть итерацию: node scripts/iteration-close.mjs --card <id> --retro "как потеряли и как защитили"');
        }
      }
    }
  } catch {
    /* снимок недоступен - пропускаем */
  }
  // k4586: доска записана CLI, а не панелью - напоминаем перезагрузить панель до следующей правки.
  try {
    const cliWrite = lastWriteWasCli();
    if (cliWrite) {
      notes.push(`доска записана CLI (ревизия ${cliWrite.revision}${cliWrite.at ? ', ' + cliWrite.at : ''}): если панель открыта, перезагрузи её до следующей правки - иначе она откатит изменения своей копией из памяти`);
    }
  } catch {
    /* журнала транзакции нет - подсказка не нужна */
  }
  if (!problems.some((p) => p.rule === 'доска')) ok.push(`доска: ${board.cards.length} карточек, все с файлами задач, In Progress ${inProgress.length}`);
}
// ---------------------------------------------------------------- 2) журналы
// ---------------------------------------------------------------- 2) журналы
// k2157: журналы больше не сверяются с любым коммитом кода - проверяем только
// Done-карточку, у которой нет записи в журнале метрик (итерация не закрыта).
let boardForIter = null;
try { boardForIter = boardRead?.board ?? null; } catch { /* нет доски */ }
if (boardForIter) {
  const metricsText = readJournals().metricsText;
  const doneCards = (boardForIter.cards || []).filter((c) => c.columnId === boardForIter.completedColumnId);
  const { without, fresh, legacy } = splitDoneWithoutIteration(doneCards, metricsText);
  for (const c of fresh) {
    add('итерации', `Done без итерации: ${c.id}`, `node scripts/iteration-close.mjs --card ${c.id} --retro "…"`, {
      cards: [c.id],
      part: 'Done без итерации',
    });
  }
  // Сужение по дате, а не «ослабление»: старый долг показываем числом, но это не пройденная проверка.
  if (legacy.length) write(`итерации: legacy-долг до правила - ${legacy.length} карточек (сужение по дате, не новый)`);
  if (!without.length) ok.push(`итерации: Done ${doneCards.length}, все с записью в журнале`);
  if (!ciMode && rawJournal.mtime) {
    try {
      // lite-потоки (k4400) идут без карточки и итерации: их финиши - не долг закрытия.
      // k5944: итерация закрывается на Done - финиш карточки в работе (In Progress/Review)
      // или в Archive не долг; промежуточная пауза (finish=paused, k5930) и открытый/свежий
      // замер на ту же карточку (store или живой старт) тоже не «журналы замерли».
      const skipCardIds = new Set((boardForIter.cards || [])
        .filter((c) => c.columnId !== boardForIter.completedColumnId)
        .map((c) => c.id));
      let openCards = new Set();
      try { openCards = new Set(readMeasurementStates().openCards); } catch { /* store недоступен - судим по журналу */ }
      for (const [, timer] of liveTimers(rawJournal.records).started) {
        if (timer?.card) openCards.add(String(timer.card));
      }
      const frozen = finishedWithoutMetric(rawJournal.records, metricsText, {
        olderThanMin: guardSettings.finishedWithoutMetricMin,
        skipCards: skipCardIds,
        openCards,
      }).filter((f) => !/^lite-/.test(String(f.card)));
      if (frozen.length) {
        add('итерации', `финиши без закрытой итерации старше ${guardSettings.finishedWithoutMetricMin} мин: ${frozen.map((f) => f.card).join(', ')} — журналы замерли`, 'закрой итерации: node scripts/iteration-close.mjs --card <id> --retro "…" (этапы добери stage-записями из отчётов агентов)', {
          cards: frozen.map((f) => f.card),
        });
      }
    } catch { /* журнал недоступен */ }
  }
}

// ---------------------------------------------------------------- 3) гипотезы
// k2573: реестр читает ОДИН разбор (scripts/lib/hypothesis-registry.mjs): Markdown - источник,
// JSON - кэш со штампом. guard и hypotheses.mjs больше не могут видеть разные реестры.
const cyc = REGISTRY_MD;
let cycText = '';
let cycRows = [];
let cycCache = { state: 'missing', reason: 'реестра нет' };
// k5887 (срез 4): источник - store.hypotheses; Markdown читается только пока store пуст
// (переходный фолбэк первого запуска на дереве без базы). Есть H в store - файл не источник.
const storedRegistry = readHypothesisRegistry({ root: projectRoot() });
if (storedRegistry) {
  cycText = storedRegistry.mdText;
  cycRows = storedRegistry.rows;
  cycCache = { state: 'store', reason: 'store' };
} else try {
  const reg = loadRegistry();
  cycText = reg.mdText;
  cycRows = reg.rows;
  cycCache = reg.cache;
} catch { /* нет реестра - другие правила скажут */ }
for (const id of duplicateNumbers(cycRows.map((r) => r.id))) {
  add('гипотезы', `H-номер задублирован: ${id} - номер выдаёт node scripts/hypotheses.mjs next-id`, 'удалить ручную строку и завести через next-id');
}
{
  const seen = new Map();
  for (const r of cycRows) {
    const dup = duplicateOf([...seen.values()], r.hypothesis);
    if (dup) add('гипотезы', `${r.id} дословно дублирует ${dup} - реестр растёт проверок ради`, `дать вердикт по ${dup}: node scripts/hypotheses.mjs verdict ${dup} --status <...> --evidence "…" и убрать копию`);
    else {
      const sim = similarHypothesis([...seen.values()], r.hypothesis);
      if (sim) add('гипотезы', `${r.id} почти дублирует ${sim.id} (Jaccard ${sim.score}) - переформулировка не создаёт новую теорию`, `дать вердикт или наблюдение по ${sim.id}: node scripts/hypotheses.mjs verdict ${sim.id} --status <...> --evidence "…" либо waiver в tasks/waivers.jsonl`);
    }
    seen.set(r.id, r);
  }
}
for (const x of removedWithNumericObservations(cycRows, cycText)) {
  add('гипотезы', `${x.id}: снята при наблюдении с числами — пересмотри вердикт`, `node scripts/hypotheses.mjs reconcile · воскреси: node scripts/hypotheses.mjs verdict ${x.id} --status подтверждена|ожидает-ci --evidence "…"`);
}
// Гипотезное состояние - из одного модуля (scripts/lib/hypothesis-status.mjs):
// guard больше не считает наблюдения и дедлайны своими регэкспами и не зовёт подпроцесс.
const retroTextForH = readJournals().retroText;
// Дата последней закрытой итерации, а не «сегодня»: иначе H, заведённая вчера вечером,
// утром считается старой и итерация 317 краснеет на границе суток (P-25).
const lastRetroSection = retroTextForH.slice(Math.max(0, retroTextForH.lastIndexOf('## Итерация')));
const closedOnMatch = lastRetroSection.match(/Снято:\s*(\d{4})-(\d{2})-(\d{2})/);
const lastIterDate = closedOnMatch ? closedOnMatch[3] + '.' + closedOnMatch[2] : undefined;
const hypStatus = hypothesisStatus({
  registry: cycRows,
  cycleText: cycText,
  retroText: retroTextForH,
  staleAfter: guardSettings.staleAfter,
  closingIteration,
  ...(lastIterDate ? { today: lastIterDate } : {}),
});
for (const r of hypStatus.rows) {
  if (observationState(r.n, '') === 'over-observed') {
    add('гипотезы', `${r.id}: ${r.n} наблюдений - пятое запрещено, нужен вердикт`, `node scripts/hypotheses.mjs verdict ${r.id} --status <...> --evidence "..."`);
  }
}
// H, заведённые СЕГОДНЯ: их нельзя считать мёртвыми или «ни разу не проверенными» -
// иначе новую гипотезу невозможно добавить и закрыть итерацию (тупик 12.12.2026, k1789).
const freshH = new Set(hypStatus.createdToday);
if (cycText) {
  const registry = new Set(cycRows.map((r) => r.id));
  try {
    const arch = projectFs.readFileSync('tasks/archive/improvement-cycle-history.md', 'utf8');
    for (const m of arch.matchAll(/^\|\s*(H\d+)\s*\|/gm)) registry.add(m[1]);
  } catch { /* архива нет - только живой реестр */ }
  const mentioned = new Set([...cycText.matchAll(/H(\d+)/g)].map((m) => 'H' + m[1]));
  const outside = [...mentioned].filter((h) => !registry.has(h));
  if (outside.length) add('гипотезы', `упоминаются, но не в реестре: ${outside.join(', ')}`, `добавить строку в реестр ${cyc}`);
  const open = cycRows.filter((r) => isOpen(r.status)).map((r) => r.id);
  if (!outside.length && open.length <= 1) ok.push(`гипотезы: реестр ${registry.size}, открыто ${open.length}`);
  // Кэш - не источник: устаревший не блокирует, но guard не молчит о том, что читает.
  if (cycCache.state === 'store') ok.push('гипотезы: реестр из store (Markdown - рендер)');
  else if (cycCache.state === 'fresh') ok.push('гипотезы: JSON-кэш совпадает с Markdown по штампу');
  else ok.push(`гипотезы: JSON-кэш не используется (${cycCache.reason}) - решения читают Markdown; пересобрать: node scripts/hypotheses.mjs --sync`);
}


// k3949: тот же журнал, что у agent-timer (главный checkout), и явная подпись источника:
// иначе worktree судит по устаревшей копии ветки и блокирует чужой коммит молча.
const rawFile = rawJournal.path;
if (!ciMode) ok.push(`журнал замеров: ${rawFile} (mtime ${rawJournal.mtime ?? 'нет файла'})`);
if (rawJournal.mtime) {
  const raw = rawJournal.records;
  const { started, lastMove, estimates } = liveTimers(raw);
  // Ревью: approve - только по существующему коммиту и не от того, кто кодил карточку.
  if (!ciMode) {
    const reviews = readReviews();
    if (reviews.length) {
      const coderStarts = raw.filter((r) => r && r.kind === 'start' && (r.role || 'coder') === 'coder').map((r) => ({ card: r.card, agent: r.agent }));
      const commitExists = (sha) => {
        try { projectExecFileSync('git', ['cat-file', '-e', String(sha) + '^{commit}'], { stdio: 'ignore' }); return true; } catch { return false; }
      };
      const cyclePool = parsePool(poolConfig().text).pool;
      const rps = reviewProblems({ reviews, coderStarts, commitExists, since: cyclePool.deliverySince });
      for (const p of rps) add(p.rule, p.text, p.fix, { cards: p.cards || [] });
      if (!rps.length) ok.push(`ревью: ${reviews.length} записей, approve с коммитом и не от кодившего`);
    }
  }
  const STALE_MIN = guardSettings.staleMin;
  const minutesSinceMove = ([a, r]) => Math.round((Date.now() - new Date(lastMove.get(a) || r.ts).getTime()) / 60000);
  // k5930: store - источник правды об открытых замерах: авто-замер спавна живёт только там,
  // без ручного agent-timer start. Агент с замером на паузе (стоп без Done) не «висит».
  const measurementStates = readMeasurementStates();
  const pausedAgents = measurementStates.pausedAgents;
  for (const [agentName, stored] of measurementStates.openByAgent) {
    if (started.has(agentName)) continue;
    started.set(agentName, {
      ts: stored.startTs, card: stored.cardId, agent: agentName, model: stored.model || '',
      role: roleOfAgentName(agentName), estimate_min: stored.estimateMin, complexity: stored.complexity,
      brief: '(store)', fromStore: true,
    });
    lastMove.set(agentName, lastSegmentActivity(stored) ?? stored.startTs);
  }
  const staleAll = [...started.entries()].filter((e) => !pausedAgents.has(e[0]) && minutesSinceMove(e) > STALE_MIN);
  const stale = closingCard ? staleAll.filter(([, r]) => r.card === closingCard) : staleAll;
  if (!ciMode && stale.length) {
    add('агенты', `замеры без движения >${STALE_MIN} мин: ${stale.map((e) => e[0] + ' (' + minutesSinceMove(e) + ' мин)').join(', ')}`, 'закрой замер: node scripts/agent-timer.mjs finish --agent <имя> --outcome "..." или перезапусти агента');
  }
  const noSpawn = [...started.entries()].filter(([name, r]) => {
    if (closingCard && r.card !== closingCard) return false;
    const disp = projectFs.existsSync(`tmp/dispatch-${name}.json`);
    if (!disp) return false;
    const ack = `tmp/spawned-${name.replace(/[^\w.-]/g, '_')}.json`;
    try {
      const a = JSON.parse(projectFs.readFileSync(ack, 'utf8'));
      return a.card !== r.card || !/^ses/.test(String(a.session || ''));
    } catch {
      return true;
    }
  });
  if (!ciMode && noSpawn.length) {
    add('агенты', `задание отправлено, но агент не создан: ${noSpawn.map(([n]) => n).join(', ')}`, 'создай сабагента и подтверди: node scripts/spawn-ack.mjs --agent <имя> --card <id> --session <ses…> (или закрой замер)');
  }
  // рассинхрон доски и запусков: у работающего агента карточка должна быть In Progress.
  // Берём ТОЛЬКО последний старт каждого агента: у одного агента их может быть несколько
  // (карточка закрыта, он взял следующую), и старые старты не должны давать ложный косяк.
  if (board && !ciMode) {
    const active = [...started.entries()].filter(([a]) => !staleAll.some(([x]) => x === a));
    for (const [agent, st] of active) {
      const card = board.cards.find((x) => x.id === st.card);
      // Ревьюер работает по карточкам из Review, поэтому c3 для него - нормальное место.
      const allowed = st.role === 'reviewer' ? ['c2', 'c3'] : ['c2'];
      if (card && !allowed.includes(card.columnId)) {
        add('доска', `агент ${agent} работает, а карточка ${card.id} не в ${allowed.join('/')} (сейчас ${card.columnId})`, `перевести ${card.id} в ${allowed[0]} или закрыть запуск`);
      }
    }
    // метрика без модели и брифа бесполезна: нечем сравнить модели и тексты постановки
    const noMeta = active.filter(([, r]) => !r.model || !r.brief).map(([a]) => a);
    if (noMeta.length) add('агенты', `активные запуски без модели/брифа: ${noMeta.join(', ')}`, 'node scripts/agent-timer.mjs start --card <id> --agent <имя> --model <provider/model> --brief tmp/brief-<имя>.md');
    // без оценки «сколько займёт» нельзя ни сообщить владельцу, ни спланировать декомпозицию
    const noEstimate = active.filter(([a, r]) => !(r.estimate_min || estimates.get(a))).map(([a]) => a);
    if (noEstimate.length) add('агенты', `активные запуски без оценки времени: ${noEstimate.join(', ')}`, 'node scripts/agent-timer.mjs estimate --agent <имя> --min <минуты> и сообщить оценку владельцу');
    // сложность - вторая ось оценки: по ней калибруется коэффициент «минут на единицу»
    const noComplexity = active.filter(([a, r]) => !(r.complexity || estimates.get(a)?.complexity)).map(([a]) => a);
    if (noComplexity.length) add('агенты', `активные запуски без оценки сложности: ${noComplexity.join(', ')}`, 'node scripts/agent-timer.mjs estimate --agent <имя> --min <минуты> --complexity <1-5>');
    try {
      // Тот же источник и расчёт, что у тика/брифа/панели: только store-замеры (k5887).
      // Журнал metrics-raw.jsonl - рендер/экспорт, для калибровки рантайм его не читает.
      let calibrationRecords = [];
      let calibrationWindow = DEFAULT_WINDOW;
      try {
        const dbFile = resolveDbPath({ root: mainProjectRoot() });
        if (projectFs.existsSync(dbFile)) {
          const store = openStore({ file: dbFile });
          try {
            const fromStore = calibrationRecordsFromStore(store);
            if (fromStore.length) calibrationRecords = fromStore;
            // Окно - одно на все инструменты: store → experiments.calibrationWindow.
            calibrationWindow = calibrationWindowOf(store, DEFAULT_WINDOW);
          } finally {
            store.close();
          }
        }
      } catch { /* store недоступен - калибровки нет, не выдумываем её из файла */ }
      const calibration = calibrateCoefficients(calibrationRecords, { window: calibrationWindow });
      // k5933: доля work_unknown видна в guard - провал разбивки этапов не прячется.
      if (calibration.withC > 0) {
        ok.push(`калибровка: пар с C ${calibration.withC}, work_unknown ${calibration.excludedUnknownWork} (${calibration.unknownShare ?? 0}%), именованных работ ${calibration.namedWork}, legacy clean ${calibration.legacyClean}`);
      }
      const factor = CALIBRATION_WARN_FACTOR;
      for (const [a, r] of active) {
        const est = Number(r.estimate_min || estimates.get(a)?.min || 0) || null;
        const comp = Number(r.complexity || estimates.get(a)?.complexity || 0) || null;
        const activeCard = board?.cards?.find((item) => item.id === r.card) ?? null;
        const prediction = comp
          ? predictFor(comp, {
            model: r.model || activeCard?.model || null,
            kind: r.task_kind || activeCard?.type || null,
            role: r.role || 'coder',
            lite: r.lite ?? activeCard?.lite ?? null,
          }, calibration)
          : null;
        if (!est || !prediction || prediction.minutes === null) continue;
        const interval = prediction.p10 != null && prediction.p90 != null ? `[${prediction.p10};${prediction.p90}]` : '[—]';
        const details = `P50 ${prediction.minutes} мин, P80 ${prediction.p80 ?? '—'} мин, ${interval} мин, доверие: ${prediction.trust}, n=${prediction.n}, группа: ${prediction.group ?? '—'}`;
        if (prediction.p80 != null && est > factor * prediction.p80) {
          ok.push(`агенты: ${a} карточка ${r.card} оценка ${est} мин > ${factor}× P80 (${details}) — замечание калибровки: завышено, пересмотри оценку/декомпозицию или объясни в карточке`);
        } else if (prediction.p10 != null && est < prediction.p10 / factor) {
          ok.push(`агенты: ${a} карточка ${r.card} оценка ${est} мин < P10/${factor} (${details}) — замечание калибровки: занижено, пересмотри оценку/декомпозицию или объясни в карточке`);
        }
      }
    } catch { /* калибровка недоступна — не блокируем */ }
    // простой: работа в очереди есть, а воркеры не запущены - оркестратор не выдал работу.
    // Допустимо только с обоснованием в последнем ретро: работа помешала бы или подходящей нет.
    const todoCount = board.cards.filter((c) => c.columnId === 'c1').length;
    const reviewCount = board.cards.filter((c) => c.columnId === 'c3').length;
    const activeReviewers = active.filter(([, r]) => r.role === 'reviewer').length;
    const retroText = readJournals().retroText;
    const activeCoders = active.filter(([, r]) => (r.role || 'coder') === 'coder').length;
    const poolCfg = poolConfig();
    const poolText = poolCfg.text;
    const poolInfo = parsePool(poolText);
    if (poolInfo.problems.length) {
      add('пул', 'файл пула: ' + poolInfo.problems.join('; '), 'исправь ' + POOL_SRC + ': {size, members, approvedBy, date}');
    }
    if (!poolInfo.declared && activeCoders > 0) {
      add('пул', 'кодеров запущено ' + activeCoders + ', а пул не объявлен (' + POOL_SRC + ')', 'создай файл пула: {size, members, approvedBy, date} - иначе лимит держится на дефолте ' + poolInfo.pool.size + ' из кода');
    } else if (!poolInfo.declared) {
      ok.push('пул: не объявлен - дефолт ' + poolInfo.pool.size + ' (' + POOL_SRC + ')');
    } else if (!poolInfo.problems.length) {
      ok.push('пул: ' + poolLine(poolInfo) + ' · ' + poolCfg.source);
    }
    const activeCoderRecs = active
      .filter(([, r]) => (r.role || 'coder') === 'coder')
      .map(([agentName, r]) => ({ ...r, agent: agentName }));
    const modelLoad = poolModelLoad({ pool: poolInfo.pool, active: activeCoderRecs });
    for (const rec of modelLoad.undeclared) {
      add('пул', `агент ${rec.agent} работает на модели ${rec.model}, не объявленной в пуле (${modelLoad.rows.map((r) => r.model).join(', ')})`, `перезапусти кодера на модели из смеси пула или измени пул с разрешения владельца (${POOL_SRC})`);
    }
    for (const row of modelLoad.rows) {
      if (row.busy > row.declared) {
        add('пул', `модель ${row.model} занята ${row.busy}/${row.declared} — сверх объявленной смеси пула`, `останови лишний запуск на ${row.model}: ${modelLoad.freeLine || 'свободных слотов нет'}`);
      }
    }
    const just = poolShortfall({ pool: poolInfo.pool, activeCoders, retroText });
    let idleError = null;
    if (just.justified) {
      const ciStatus = readCiStatusForGuard().status;
      let currentSha = null;
      try { currentSha = projectExecSync('git rev-parse HEAD', { encoding: 'utf8' }).trim() || null; } catch { /* нет git */ }
      const readTaskText = (ref) => { try { return projectFs.readFileSync(ref, 'utf8'); } catch { return ''; } };
      idleError = validateIdleJustification({
        parsed: parseShortfallReason(just.reason),
        reason: just.reason,
        board,
        taskExists: (ref) => projectFs.existsSync(ref),
        readTaskText,
        ciStatus,
        currentSha,
      }).error;
    }
    const effectivelyJustified = just.justified && !idleError;
    if (todoCount > 0 && just.short && !effectivelyJustified) {
      const why = idleError || just.problem;
      const rejected = just.reason ? `; обоснование «${just.reason.slice(0, 100)}» не принято: ${why}` : '';
      const freeHint = modelLoad.freeModels.length ? ` — ${modelLoad.freeLine}` : '';
      add('простой', `в Todo ${todoCount} карточек, а кодеров запущено ${activeCoders} (< WIP ${just.size})${freeHint}${rejected}`, 'запусти кодера (пул: ' + POOL_SRC + ') или обоснуй в ретро строкой «простой обоснован до <ISO>: нет подходящей карточки (<нет файла|заблокирована: k####|пересечение файлов: k####>: причина)» — «заблокирована» обязана называть реально заблокированную карточку');
    }
    if (effectivelyJustified) ok.push(`агенты: простой обоснован: ${just.reason.slice(0, 160)}`);
    if (reviewCount > 0 && activeReviewers < 1) {
      const reviewIds = board.cards.filter((c) => c.columnId === 'c3').map((c) => c.id);
      add(
        'простой',
        `в Review ${reviewCount} карточек, а ревьюер не запущен`,
        `подними ревьюера: node scripts/dispatch.mjs --agent review-1 --card ${reviewIds[0] || '<id>'} --brief tmp/brief-review-1.md (обоснование в ретро этот простой не снимает)`,
      );
    }
    // карточка в работе должна иметь открытый замер, иначе её метрики не попадут в журнал
    const inProg = board.cards.filter((c) => c.columnId === 'c2').map((c) => c.id);
    const withoutStart = inProg.filter((id) => ![...started.values()].some((r) => r.card === id));
    for (const id of withoutStart) {
      add('агенты', `In Progress без открытого замера: ${id}`, `node scripts/agent-timer.mjs start --card ${id} --agent <имя> --model <provider/model> --brief tmp/brief-<имя>.md`, {
        cards: [id],
        part: 'In Progress без открытого замера',
      });
    }
  }
  else if (ciMode) ok.push('агенты: локальная живность (таймеры/пул/простой) пропущена в --ci');
  else ok.push('агенты: все запуски закрыты');
}

// ------------------------------------------------- 4б) инжект после проверки гипотез
// k2042: подтверждённые H ищем и в живом реестре, и в архиве: после чистки реестра
// проверка «правило не потеряно» проходила вхолостую (0 подтверждённых в живом файле).
// k2914: само правило - scripts/rules/inject-sync.mjs; отчёт уже собран drift (класс 3).
const confirmedHypotheses = () => {
  let archiveText;
  try {
    archiveText = projectFs.readFileSync('tasks/archive/improvement-cycle-history.md', 'utf8');
  } catch { archiveText = ''; }
  return confirmedHypothesisIds({ rows: cycRows, archiveText });
};
const injectSync = driftReport?.inject;
if (!knowledgeArchived && injectSync && !injectSync.error) {
  if (injectSync.missing.length) {
    add('инжект', `инжект не обновлён после проверки гипотез: ${injectSync.missing.join(', ')} подтверждены, но не упомянуты в инжекте`, 'добавить гипотезу в строку «Гипотезы в инжекте» и при необходимости ее правило');
  } else {
    ok.push(`инжект: ${injectSync.listed} в списке, подтверждённые не потеряны`);
  }
  if (injectSync.listed > guardSettings.injectHypotheses) {
    add('инжект', `в списке инжекта ${injectSync.listed} H (лимит ${guardSettings.injectHypotheses} — process-budget.json) — старые гипотезы должны стать правилами`, 'перенести подтверждённые в scripts/confirmed-rules.json (node scripts/rules-sync.mjs) и оставить в списке открытые + рабочие блоки');
  }
  if (injectSync.dead?.length) {
    add('инжект', `инжект тащит мёртвые гипотезы без наблюдений: ${injectSync.dead.join(', ')}`, 'убрать их: node scripts/inject-clean.mjs --apply (архивные подтверждённые H не трогаются)');
  }
}

// --------------------------- 4г) теории: подтверждённая не остаётся без пути
// Ретро-шаг: подтверждённая теория обязана получить ровно один путь (карточка / инжект / практики).
// k5896: после экспорт-архива теории - не действующие сущности, правило не применяется.
if (!knowledgeArchived) {
  // k5887 (срез 4): реестр теорий - store; tasks/theories.jsonl - рендер, а не источник.
  // Store недоступен - правило молчит, как раньше при отсутствии реестра.
  const theoryRegistry = readTheoryRegistry({ root: projectRoot() });
  if (theoryRegistry.available) {
    const theoryProblems = theoryGateProblems(theoryRegistry.records);
    if (theoryProblems.length) {
      for (const p of theoryProblems) {
        add('теории', p, 'node scripts/theories.mjs route --id <T-…> --path card|inject|practices --reason "…" (проверить: theories.mjs gate)');
      }
    } else {
      ok.push('теории: подтверждённые разведены по путям');
    }
  }
}

// k5891: правило «каждая итерация даёт новую гипотезу или наблюдение» снято (§15):
// гипотезы/теории - архив, а не действующая сущность; метрика не зависит от H.


// 7л) открытые замеры из сводного дрейфа (scripts/drift.mjs, класс 4).
// Доска↔файлы, номера итераций и инжект уже разобраны выше (7з, 4д, 4б) из того же отчёта -
// здесь остаётся только то, чего нет в других правилах, без повторного запуска drift.
// k2230: закрытие итерации не блокируется ЧУЖИМ открытым замером - «у каждого кодера своя итерация».
// k3946: открытый замер ≠ мёртвый старт. Живой агент (движение не старше staleMin, тот же порог,
// что у раздела «агенты») коммит не блокирует; красным остаётся только мёртвый старт.
if (ciMode) {
  ok.push('дрейф: открытые замеры пропущены в --ci');
} else if (driftReport?.metrics) {
  const dm = driftReport.metrics;
  const openStarts = closingCard ? Number(dm.staleByCard?.[closingCard] || 0) : Number(dm.openStale || 0);
  const liveStarts = closingCard ? Number(dm.liveByCard?.[closingCard] || 0) : Number(dm.openLive || 0);
  // k5930: пауза - стоп агента без Done: замер открыт, работа возобновится, это не мёртвый старт.
  const pausedStarts = closingCard ? Number(dm.pausedByCard?.[closingCard] || 0) : Number(dm.openPaused || 0);
  if (openStarts) {
    add('дрейф', `мёртвых стартов без finish: ${openStarts}`, 'node scripts/drift.mjs — полный отчёт с командами починки по каждому классу');
  } else if (liveStarts) {
    ok.push(`дрейф: открытые замеры живых агентов (${liveStarts}) коммит не блокируют`);
  } else if (pausedStarts) {
    ok.push(`дрейф: замеры на паузе (${pausedStarts}) - не мёртвые старты, ждут продолжения или Done`);
  } else {
    ok.push('дрейф: открытых замеров нет');
  }
}

// 7к) цикл должен бить по самым дорогим этапам (скрипт scripts/metrics-report.mjs).
// Не запрет: если в ретро написано «цикл бьёт по <этап>: <причина>», косяк снимается.
if (projectFs.existsSync(bundleModule('cli/metrics-report'))) {
  try {
    const m = JSON.parse(projectExecFileSync('node', bundleArgs('cli/metrics-report', ['--json']), { encoding: 'utf8' }));
    const retroText = readJournals().retroText;
    const lastEntry = retroText.slice(Math.max(0, retroText.lastIndexOf('## Итерация')));
    const top2 = m.top2 || [];
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- s - имя скрипта из репозитория
  const targeted = top2.some((s) => new RegExp(`цикл бьёт по ${s}`, 'i').test(lastEntry));
    if (top2.length && !targeted) {
      add(
        'цикл',
        `самые дорогие этапы: ${top2.map((s) => `${s} ${m.stages.find((x) => x.name === s)?.pct ?? '?'}%`).join(', ')} — в последнем ретро нет строки, что цикл бьёт по ним`,
        `добавить в ретро «цикл бьёт по ${top2[0]}: <что меняем>» или обосновать выбор другого этапа`,
      );
    } else if (targeted) {
      ok.push(`цикл: бьёт по дорогому этапу (${top2.join('/')})`);
    }
  } catch {
    /* скрипт недоступен - не блокируем */
  }
}

// 7с) k1893: закрываемая итерация должна принести этапы, а не только t_code/t_review.
// Правило включается только с --closing-card (его передаёт iteration-close.mjs): иначе
// история без этапов красила бы каждый запуск guard.
if (closingCard) {
  const esc = closingCard.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rowRe = new RegExp(`^\\|\\s*\\d{4}-\\d{2}-\\d{2}\\s*\\|\\s*${esc}\\s*\\|`);
  const lines = readJournals().metricsText.split(/\r?\n/).filter((l) => rowRe.test(l));
  const measured = lines.filter((l) => /\[этапы:\s*[^\]]+\]/.test(l) && !/\[этапы:\s*не применимо\]/i.test(l));
  const na = lines.some((l) => /\[этапы:\s*не применимо\]/i.test(l));
  const retroText = readJournals().retroText;
  const lastEntry = retroText.slice(Math.max(0, retroText.lastIndexOf('## Итерация')));
  const naAllowed = /Этапы не сняты:.*разрешение владельца|Владелец разрешил/i.test(lastEntry);
  if (!lines.length) {
    add('метрика', `нет строки метрики для закрываемой ${closingCard}`, `node scripts/metric.mjs --card ${closingCard} …`);
  } else if (!measured.length && !na) {
    add('метрика', `у закрываемой ${closingCard} в строке метрики нет этапов (только t_code/t_review)`, 'записать этапы: node scripts/agent-timer.mjs stage … (или --stages-na с --owner-ok)');
  } else if (measured.length) {
    ok.push(`метрика: ${closingCard} с этапами`);
  } else if (na && !naAllowed) {
    add('метрика', `у закрываемой ${closingCard} этапы «не применимо» без разрешения владельца в ретро`, 'записать этапы: node scripts/agent-timer.mjs stage …; либо --stages-na "<причина>" --owner-ok "<цитата>" через iteration-close');
  } else {
    ok.push(`метрика: ${closingCard} — этапы не сняты по разрешению владельца`);
  }
  // k5933: закрытый замер закрываемой карточки обязан иметь именованные этапы
  // (hooks сессии или stage_report/agent-timer stage); только auto-other/пусто - work_unknown.
  try {
    const dbFile = resolveDbPath({ root: mainProjectRoot() });
    if (projectFs.existsSync(dbFile)) {
      const store = openStore({ file: dbFile });
      try {
        const gap = closedStageCoverage(store, closingCard);
        if (gap.missing > 0 && !stagesNaApproved) {
          add('метрика', `у закрываемой ${closingCard} ${gap.missing} из ${gap.total} закрытых замеров без именованных этапов (только other/пусто) — факт калибровки work_unknown`, `именованные этапы пишутся из session-событий (hooks) или stage_report (card: ${closingCard}, stage, sec); проверь stages замера`);
        } else if (gap.missing > 0) {
          ok.push(`метрика: ${closingCard} — этапы не сняты по разрешению владельца (${gap.missing}/${gap.total} legacy-замеров)`);
        } else if (gap.total > 0 && gap.named > 0) {
          ok.push(`метрика: ${closingCard} — закрытые замеры с именованными этапами (${gap.named}/${gap.total})`);
        }
      } finally {
        store.close();
      }
    }
  } catch { /* store недоступен - проверку этапов не блокируем */ }
  for (const line of lines) {
    const cells = line.split('|').map((c) => c.trim());
    const tReviewCell = cells[4] ?? '';
    const gatesCell = cells[6] ?? '';
    if (/^нет данных:/i.test(tReviewCell) && /в том же ходе|тот же ход|без отдельного замера|отдельного замера нет/i.test(tReviewCell)) {
      add('метрика', `у закрываемой ${closingCard} ревью не замерено («в том же ходе») — это не причина`, 'замерь ревью: agent-timer reviewer finish / review-record --minutes / --t-review');
    }
    if (/^нет данных:/i.test(gatesCell)) {
      add('метрика', `у закрываемой ${closingCard} гейты заменены причиной — нужно явное число`, '--gates N (0, если гейтов не было) или stage gates в metrics-raw');
    }
  }
  // 7т) k2022: blocked > 15 мин без причины - замечание. Причины живут в маркере
  // [блокеры: …] строки metric.mjs; старые строки без него = «причина не указана».
  const minsOf = (line, name) => {
    const m = line.match(/\[этапы:\s*([^\]]+)\]/);
    if (!m) return 0;
    let sum = 0;
    for (const part of m[1].split('·')) {
      const p = part.trim().match(/^([A-Za-z_А-Яа-яЁё\s]+?)\s+(-?\d+(?:\.\d+)?)$/);
      if (!p) continue;
      const key = p[1].trim();
      if (key === name || (name === 'blocked' && key === 'блокировка')) sum += Number(p[2]);
    }
    return sum;
  };
  const blockedMin = lines.reduce((s, l) => s + minsOf(l, 'blocked'), 0);
  const explainedMin = lines.reduce((s, l) => {
    const m = l.match(/\[блокеры:\s*([^\]]+)\]/);
    if (!m) return s;
    for (const part of m[1].split('·').slice(1)) {
      const p = part.trim().match(/^(.+?)\s+(-?\d+(?:\.\d+)?)$/);
      if (p && p[1].trim() !== 'не указана') s += Number(p[2]);
    }
    return s;
  }, 0);
  // 0.5 мин - допуск на округление минут по каждому этапу/причине
  if (blockedMin > guardSettings.blockedMin && blockedMin - explainedMin > 0.5) {
    add(
      'метрика',
      `у закрываемой ${closingCard} blocked ${Math.round(blockedMin * 10) / 10} мин, причина указана для ${Math.round(explainedMin * 10) / 10} мин (${Math.round((blockedMin - explainedMin) * 10) / 10} мин без причины)`,
      'записать причину: node scripts/agent-timer.mjs stage --name blocked --reason <категория> --sec <секунды> … (категории: env/docker/lock/provider/sandbox/wait/unknown) или --stages-na, если замеров не было',
    );
  } else if (blockedMin > guardSettings.blockedMin) {
    ok.push(`метрика: ${closingCard} blocked ${Math.round(blockedMin * 10) / 10} мин с причинами`);
  }
  // 7у) k2099: режимы среза. Сумма [режимы: …] сходится с итогом этапов (±10%),
  // а при объявленных в брифе режимах каждый stage несёт mode из брифа.
  {
    let modeRecords = [];
    try {
      modeRecords = projectFs.readFileSync(rawFile, 'utf8').split('\n').filter(Boolean)
        .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    } catch { /* нет журнала - пусто */ }
    const lastStart = [...modeRecords].reverse().find((r) => r.kind === 'start' && r.brief);
    let briefText = '';
    if (lastStart?.brief) { try { briefText = projectFs.readFileSync(lastStart.brief, 'utf8'); } catch { briefText = ''; } }
    const modeIssues = modeFindings({ records: modeRecords, briefText, logLine: lines[lines.length - 1] || '' });
    if (modeIssues.length) {
      add('метрика', `режимы среза: ${modeIssues.join('; ')}`, 'stage писать с --mode из брифа: node scripts/agent-timer.mjs stage --name <этап> --mode code,tests --sec <секунды>');
    } else {
      ok.push('метрика: режимы среза сходятся');
    }
    const legacyStages = legacyStageCount(modeRecords);
    if (legacyStages) ok.push(`метрика: исторических этапов без режимов ${legacyStages} (legacy, не замечание)`);
  }
}

// k5891: проверка «итерация дала новую H или наблюдение» снята (§15).


// 7м) ротация гипотез: за последние раунды проверялись РАЗНЫЕ гипотезы, а не одна и та же.
// Правило «каждый раунд — новая гипотеза» иначе живёт только в brief.mjs, а его можно обойти,
// записав наблюдение руками. Смотрю, какие H получили наблюдения в последних ROUNDS итерациях:
// если одна гипотеза забирает больше половины раундов, остальные не проверялись.
if (hypStatus.openIds.length) {
  const ROUNDS = guardSettings.rotationRounds;
  const openIds = new Set(hypStatus.openIds);
  // Окно - только завершённые итерации: закрываемая ещё не в счёте (hypStatus.iter).
  const window = [...hypStatus.observationsByIteration.keys()].filter((it) => it <= hypStatus.iter).sort((a, b) => b - a).slice(0, ROUNDS);
  const touched = new Map();
  for (const it of window) for (const id of hypStatus.observationsByIteration.get(it)) if (openIds.has(id)) touched.set(id, (touched.get(id) || 0) + 1);
  const total = window.length;
  // одиночная гипотеза, забравшая > половины раундов — монополия.
  // Только при 3+ открытых: при двух чередование и есть максимальная ротация,
  // и любое пятое наблюдение неизбежно «монопольно» (реальный блок на итерации 64, 12.12.2026).
  const monopolist = openIds.size >= 3 ? [...touched.entries()].filter(([, n]) => total >= 3 && n > total / 2) : [];
  const neverTouched = [...openIds].filter((id) => !touched.has(id) && !freshH.has(id));
  if (monopolist.length) {
    add(
      'гипотезы',
      `ротация нарушена: за последние ${total} итераций ${monopolist.map(([id, n]) => `${id} — ${n} раз`).join(', ')}; не проверялись: ${neverTouched.join(', ') || 'нет'}`,
      'каждый раунд берёт НОВУЮ гипотезу: бриф выбирает автоматически (scripts/brief.mjs), не подставляй --hypothesis в ту же H повторно',
    );
  } else if (neverTouched.length && total >= ROUNDS && openIds.size > OPEN_HYPOTHESES_MAX) {
    add(
      'гипотезы',
      `открытых H ${openIds.size} > лимита ${OPEN_HYPOTHESES_MAX}: за ${total} итераций не проверялись: ${neverTouched.join(', ')}`,
      `дай вердикты или снять мёртвые (node scripts/hypotheses.mjs verdict …), чтобы открытых стало ≤ ${OPEN_HYPOTHESES_MAX}`,
    );
  } else {
    ok.push(`гипотезы: ротация в порядке (проверено ${touched.size} из ${openIds.size} за ${total} итераций)`);
  }
}

// 7и) открытые гипотезы обязаны ДВИГАТЬСЯ, а не только существовать (скрипт scripts/hypotheses.mjs).
// Формальный порог «у всех открытых есть наблюдения» пропускал застой: к итерации 48 из шести
// открытых двигалась одна (H25), четыре стояли 9–12 итераций, H24 не получила ни одного наблюдения.
// Обход «цикл заморожен» удалён в k2042 (и закреплён тестом): остаётся вердикт hypotheses.mjs.
if (hypStatus.overdue.length) {
  add(
    'гипотезы',
    `просрочен дедлайн без вердикта: ${hypStatus.overdue.map((x) => `${x.id} (дедлайн ${x.deadline}, сейчас ${hypStatus.iter}, n=${x.n})`).join(', ')}`,
    'дать вердикт: node scripts/hypotheses.mjs verdict <H> --status подтверждена|опровергнута|снята --evidence "…" или явно записать «нужен ещё замер, n=<k>» в доказательство',
  );
}
if (hypStatus.extended.length) {
  ok.push(`гипотезы: дедлайн продлён явно: ${hypStatus.extended.map((x) => `${x.id} (n=${x.n}, заявлено ${x.declared})`).join(', ')}`);
}
if (hypStatus.dead.length) {
  add('гипотезы', `мёртвые открытые гипотезы (нет наблюдений): ${hypStatus.dead.join(', ')}`, 'записать наблюдение или снять гипотезу: node scripts/hypotheses.mjs verdict <H> --status подтверждена|опровергнута|снята --evidence "…"');
}
if (hypStatus.stuck.length) {
  add('гипотезы', `буксуют без движения ${hypStatus.staleAfter}+ итераций: ${hypStatus.stuck.join(', ')}`, 'node scripts/hypotheses.mjs — покажет, что мешает; дать наблюдение или вердикт hypotheses.mjs verdict');
}
if (hypStatus.dead.length === 0 && hypStatus.stuck.length === 0 && hypStatus.moving.length) {
  ok.push(`гипотезы: движется ${hypStatus.moving.length}, мёртвых 0, буксует 0`);
}

// --------------------- 4д) нумерация итераций: дубли и разрывы (drift, класс 2)
// k2914: разбор номеров живёт в scripts/rules/iteration-log.mjs, отчёт - в drift.mjs;
// здесь только превращение его результата в пункт guard.
const iterations = driftReport?.iterations;
if (iterations && !iterations.error) {
  const dupLabels = (iterations.dupsLabels || []).map((d) => d.number);
  if (dupLabels.length) {
    add(
      'итерации',
      `дубли номеров итераций: ${dupLabels.join(', ')} (записей ${iterations.entries}, уникальных ${iterations.uniqueLabels})`,
      'node scripts/iterations.mjs --renumber — диагностика: покажет, какую запись пометить «13b/14b»; автосдвиг не делать',
    );
  }
  if (iterations.outOfOrder) {
    add('итерации', 'номера итераций идут не по возрастанию в retro-log.md', 'переставить записи по хронологии или пометить дубли');
  }
  if (!dupLabels.length && !iterations.outOfOrder) {
    ok.push(`итерации: ${iterations.uniqueLabels} уникальных, последняя ${iterations.last}, без дублей`);
  }
}

if (readJournals().retroText) {
  const retroTextAll = readJournals().retroText;
  const idleRepeats = repeatedIdleJustifications(retroTextAll, { count: 3 });
  for (const r of idleRepeats) {
    add('простой', `обоснование простоя повторяется ${r.count}+ итераций подряд: «${r.text.slice(0, 100)}»`, 'пересмотри факты доски: если подходящая карточка появилась — запускай; если ждёшь владельца, это должно быть решением в карточке/файле разрешения, а не копипастой срока');
  }
  const repeated = repeatedRetroLines(retroTextAll);
  if (repeated.length) {
    add('ретро', `урок повторяется 3+ итераций, но не стал правилом: ${repeated[0].slice(0, 90)}`, 'перенеси урок в правило проекта или скил бандла, пометь строку [принято] или убери шаблон из ретро');
  }
  const dupBig = duplicateBigRetros(retroTextAll);
  if (dupBig.length) {
    add('ретро', `большое ретро дословно повторяет предыдущее (Jaccard ${dupBig[0].score}) — нового знания нет`, 'напиши новое ретро по факту этой пятилетки или сократи до ссылки на правило');
  }
  const bigRepeated = repeatedBigRetroLines(retroTextAll);
  if (bigRepeated.length) {
    add('ретро', `пункт повторяется в 3 больших ретро без карточки: ${bigRepeated[0].slice(0, 90)}`, 'заведи карточку на урок и дай ссылку k#### в ретро, либо перенеси в правило');
  }
  // Штамп «Снято: <ISO>»: только для новых записей (исторические без штампа пропускаем).
  for (const m of retroTextAll.matchAll(/^Снято:\s*(\S+)\s*$/gm)) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(m[1]) || !Number.isFinite(Date.parse(m[1]))) {
      add('ретро', `штамп «Снято: ${m[1]}» не ISO с зоной`, 'исправь штамп: Снято: 2026-12-14T…Z');
      break;
    }
  }
}

if (!knowledgeArchived && projectFs.existsSync(cyc) && readJournals().retroText && injectFile && projectFs.existsSync(injectFile)) {
  const retro = readJournals().retroText;
  const inject = projectFs.readFileSync(injectFile, 'utf8');
  const iters = [...retro.matchAll(/^## Итерация (\d+)/gm)].map((m) => Number(m[1]));
  const last = iters.length ? Math.max(...iters) : 0;
  if (last) {
    // Ревизия проверяется относительно ПОСЛЕДНЕЙ прошедшей пяти (floor), а не только в момент, когда
    // номер кратен 5: иначе окно ревизии проскакивает, если проверку пропустили на самой пятой.
    // Такой проскок уже случался: строка «Ревизия: 40» прожила до итерации 48 незамеченной.
    const period = guardSettings.reviewPeriod;
    const lastFive = Math.floor(last / period) * period;
    const rev = injectRevision(inject); // тот же разбор, что у drift и iteration-close
    if (lastFive >= period && rev < lastFive) {
      const declared = declaredHypothesisIds(inject);
      const missing = confirmedHypotheses().filter((h) => !declared.has(h));
      if (!missing.length) {
        ok.push(`инжект: ревизия ${rev} отстала от итерации ${lastFive}, но все подтверждённые H на месте — правка ради номера не нужна`);
      }
    } else if (last % period === 0) {
      ok.push(`пятая итерация ${last}: инжект ревизован (${rev})`);
    }
  }
}

// k6022: корень guard - явный аргумент product.*: настройки продукта не зависят от cwd процесса.
const guardRoot = projectRoot();

try {
  const status = projectExecFileSync('git', ['status', '--porcelain=v1'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  // [AMDRU?]: U — конфликт слияния, ?? — неотслеживаемый файл. Без «?» свежие файлы агента
  // (ещё не git add) не считались кодом, и проверка дерева их не видела — найденный дефект.
  // k5980: каталоги кода - настройки продукта (sourcePrefixes + scriptsDir), не литералы.
  const codeDirs = [...new Set([...productSourcePrefixes({ root: guardRoot }), productScriptsDir({ root: guardRoot })]
    .map((dir) => String(dir).replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''))
    .filter(Boolean))];
  const codeRe = codeDirs.length
    ? new RegExp('^ ?[AMDRU?].*(' + codeDirs.map((dir) => dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')/')
    : null;
  const code = codeRe ? status.filter((l) => codeRe.test(l)) : [];
  const cards = new Set();
  for (const l of code) {
    const m = l.match(/tasks\/([A-Za-z0-9_.-]+)\.md/);
    if (m) cards.add(m[1]);
  }
  const junk = status.filter((l) => /\.dsh-kanban\.json\.corrupt-/.test(l));
  if (ciMode) {
    // --ci проверяет залитое состояние: незакоммиченная локальная работа - не его предмет.
    ok.push('дерево: незакоммиченные файлы пропущены в --ci');
  } else {
    if (code.length > guardSettings.treeDirtyMax) add('дерево', `незакоммиченных файлов кода: ${code.length} (лимит ${guardSettings.treeDirtyMax})`, 'закоммитить принятое или отложить карточку');
    if (junk.length) add('дерево', `мусорные файлы доски в корне: ${junk.length}`, 'Move-Item их в tmp/');
    if (code.length <= guardSettings.treeDirtyMax && !junk.length) ok.push(`дерево: ${code.length} файлов кода на диске`);
  }
} catch { /* нет git */ }

// 5б) BOM в отслеживаемых файлах (k2566): шаг CI «No UTF-8 BOM in tracked files» падал,
// а локально это узнавалось только из CI. Node читает БАЙТЫ: bash-скан (head/od) пропускал файлы.
try {
  const tracked = projectExecFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  const withBom = [];
  for (const f of tracked) {
    let fd;
    try {
      fd = projectFs.openSync(f, 'r');
      const head = Buffer.alloc(3);
      if (projectFs.readSync(fd, head, 0, 3, 0) === 3 && head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf) withBom.push(f);
    } catch {
      /* файл исчез с диска, каталог (сабмодуль) или нет прав - это не BOM */
    } finally {
      if (fd !== undefined) projectFs.closeSync(fd);
    }
  }
  if (withBom.length) {
    add(
      'дерево',
      `UTF-8 BOM в отслеживаемых файлах: ${withBom.length} (${withBom.slice(0, 3).join(', ')}${withBom.length > 3 ? ' …' : ''})`,
      'снять первые 3 байта EF BB BF и сохранить как UTF-8 без BOM (PowerShell Out-File добавляет BOM - для исходников другой инструмент)',
    );
  } else {
    ok.push(`дерево: BOM нет в ${tracked.length} отслеживаемых файлах`);
  }
} catch { /* нет git */ }

// BL-34 (R5): новые файлы продукта обязаны быть в coverage.include или legacy-списке.
// Раньше это проверял только CI (шаг Coverage include check): коммит и пуш проходили локально,
// а CI падал после отправки. Теперь ловит guard (pre-commit) и pre-push хук.
// k5980: какие конфиги покрытия проверять - product.coverageInclude; пустой список отключает проверку.
const coverageIncludeFiles = productCoverageInclude({ root: guardRoot }).filter((file) => projectFs.existsSync(file));
const coverageIncludeCheck = coverageIncludeFiles.length ? productScript('check-coverage-include', { root: guardRoot }) : null;
if (coverageIncludeCheck) {
  const coverageCheckCommand = productCommand('check-coverage-include', { root: guardRoot }) || 'продуктовая проверка coverage-include';
  try {
    projectExecFileSync('node', [coverageIncludeCheck], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    ok.push('coverage-include: файлы продукта в coverage.include (' + coverageIncludeFiles.join(', ') + ') (BL-34)');
  } catch (e) {
    const out = String(e.stdout || '') + String(e.stderr || '');
    const files = [...out.matchAll(/^\s{2}(\S+\.\w+)\s*$/gm)].map((m) => m[1]);
    add(
      'coverage-include',
      `файлы не в coverage.include (BL-34 R5): ${files.join(', ') || 'см. ' + coverageCheckCommand}`,
      'добавь файлы в coverage.include (' + coverageIncludeFiles.join(', ') + ') или в legacy-список; проверка: ' + coverageCheckCommand,
    );
  }
}

for (const f of taskFiles) {
  const rel = 'tasks/' + f;
  const text = readSessionFile(rel);
  if (text === null) {
    add('доска', `${rel} числится в дереве задач, но не читается ни здесь, ни в главном checkout`, `проверь файл: git status -- ${rel} (создай или удали ссылку на него)`);
    continue;
  }
  const head = text.split(/\r?\n/).slice(0, 12).join('\n');
  if (/^Status:\s*(DONE|CLOSED|COMPLETE)/im.test(head)) {
    add('задачи', `tasks/${f} со статусом DONE не перенесён`, `git mv tasks/${f} tasks/done/<YYYY-MM>/`);
  }
}

if (board) {
  const byRef = new Map();
  for (const c of board.cards) {
    if (c.columnId === board.completedColumnId) continue;
    const ref = taskFileFromNote(c.note);
    if (!ref) continue;
    const key = ref.split('/').pop();
    byRef.set(key, [...(byRef.get(key) || []), { id: c.id, column: c.columnId }]);
  }
  // Один файл может обслуживать пачку карточек (AGENTS: 1-10 багов на файл) - косяк только когда
  // карточки одного файла разбрелись по колонкам: значит жизненный цикл работы рассинхронизирован.
  if (!ciMode) {
    const dup = [...byRef.entries()].filter(([, list]) => new Set(list.map((x) => x.column)).size > 1);
    if (dup.length) add('доска', `карточки одного файла задачи в разных колонках: ${dup.map(([f, list]) => `${f} (${list.map((x) => `${x.id}:${x.column}`).join(', ')})`).join('; ')}`, 'оставить одну карточку на активную работу или синхронизировать колонки');
    else ok.push('доска: у каждой открытой карточки свой файл задачи');
  }

  // 7б) карточка не в Done/Archive, а файл задачи уже перенесён в tasks/done/
  const completedColumns = completedColumnIds(board);
  const staleDone = board.cards.filter((c) => {
    if (completedColumns.has(c.columnId)) return false;
    const ref = taskFileFromNote(c.note);
    if (!ref) return false;
    const rel = ref.replace(/^tasks\//, '');
    if (rel.includes('/')) return true; 
    return !taskFiles.has(rel) && doneTaskFiles.has(rel);
  });
  if (!ciMode && staleDone.length) add('доска', `карточки не в Done, а файл задачи в tasks/done/: ${staleDone.map((c) => c.id).join(', ')}`, 'node scripts/kanban.mjs done <id> или вернуть файл из done');

  // 7в) свежая Done-карточка без комментария-доказательства (H21: закрытие с трекингом)
  const since = Date.now() - 2 * 24 * 3600 * 1000;
  const doneRecent = board.cards.filter((c) => c.columnId === board.completedColumnId && c.completedAt && Date.parse(c.completedAt) > since);
  const noProof = doneRecent.filter((c) => !((c.comments || []).length));
  if (noProof.length) {
    for (const c of noProof) {
      add('доска', `свежая Done-карточка без комментария-доказательства: ${c.id}`, `node scripts/kanban.mjs comment ${c.id} --text "числа/коммиты"`, {
        cards: [c.id],
        part: 'Done без комментария-доказательства',
      });
    }
  } else ok.push(`доска: ${doneRecent.length} свежих Done-карточек с доказательствами`);
}

// 7г) открытая гипотеза без единого наблюдения: её нельзя ни подтвердить, ни снять
if (cycText) {
  const silent = hypStatus.open.filter((r) => r.n === 0 && !freshH.has(r.id)).map((r) => r.id);
  if (silent.length) add('гипотезы', `открытые без наблюдений: ${silent.join(', ')}`, 'записать наблюдение в Журнал циклов или дать вердикт');
  else if (hypStatus.open.length) ok.push(`гипотезы: у всех ${hypStatus.open.length} открытых есть наблюдения`);
}

// 7ж) порог для вердикта: у открытой H не должно накопиться VERDICT_N наблюдений без вердикта.
// Счёт наблюдений - из общего модуля (scripts/lib/hypothesis-status.mjs), не свой регэксп.
if (cycText) {
  const NEED = VERDICT_N;
  const ready = hypStatus.open.filter((r) => r.n >= NEED);
  if (ready.length) {
    add(
      'гипотезы',
      `открыты с ${ready.length} и более наблюдениями и без вердикта: ${ready.map((r) => `${r.id}(n=${r.n})`).join(', ')}`,
      'дать вердикт: node scripts/hypotheses.mjs verdict <H> --status подтверждена|опровергнута|снята --evidence "…" (и обновить инжект, если правило принято)',
    );
  } else if (hypStatus.open.length) {
    const top = hypStatus.open.map((r) => `${r.id}=${r.n}`).join(' ');
    ok.push(`гипотезы: открытых ${hypStatus.open.length}, наблюдений ${top} (порог вердикта ${NEED}, итерация ${hypStatus.lastIter})`);
  }
}

// 7д) последний коммит кода без номера карточки в сообщении (H21: доска не отстанет от кода)
try {
  const lastMsg = projectExecFileSync('git', ['log', '-1', '--format=%s', '--', 'src', 'backend', 'e2e'], { encoding: 'utf8' }).trim();
  if (!ciMode && lastMsg && !/k\d+/.test(lastMsg)) {
    add('дерево', `последний коммит кода без номера карточки: "${lastMsg.slice(0, 80)}"`, 'в сообщение коммита добавить k-id карточки');
  } else if (lastMsg) {
    ok.push('дерево: последний коммит кода с номером карточки');
  }
} catch { /* нет git */ }

// 7з) колонка доски vs РУЧНОЙ Status в файле задачи (введено 11.12: 13 карточек разошлись с файлами).
// Производный Status (пометка «генерируется») сюда не попадает: доска ведёт, строка - история.
// k2914: правило «колонка ↔ Status» живёт в scripts/rules/task-status.mjs, отчёт - в drift.mjs
// (класс 1). guard только превращает результат в пункт списка: две прежние копии разбора
// Status уже расходились в нормализации («IN_REVIEW» читалось как IN_PROGRESS).
const boardStatus = driftReport?.board;
if (board && boardStatus && !boardStatus.error) {
  // --ci судит только закрытое: у открытых карточек колонка - живая работа, а не расхождение.
  const items = (boardStatus.items || []).filter((d) => !ciMode || d.column === board.completedColumnId);
  if (items.length) {
    const brief = items.slice(0, 5).map((d) => `${d.card}(${d.column}) файл=${d.fileStatus} ${d.file}`);
    add(
      'доска',
      `колонка расходится с РУЧНЫМ Status файла задачи: ${items.length} (${brief.join('; ')}${items.length > 5 ? ' …' : ''})`,
      'доска ведёт: перенеси карточку (node scripts/kanban.mjs move <id> <c1|c2|c3|c4>) или пометь Status производным (node scripts/kanban.mjs status --apply); непомеченный Status = ручной (переходный период)',
    );
  } else {
    ok.push(`доска: колонки совпадают с ручными Status файлов задач; Status: генерируется у ${boardStatus.generated ?? 0}, вручную у ${boardStatus.manual ?? 0}${boardStatus.stale ? ` (устарел у ${boardStatus.stale})` : ''}`);
  }
}
// 7н) совет агента «открыт», а проблема уже исправлена в коде (scripts/feedback-verify.mjs).
// Зачем: к 12.12 из 40 открытых советов 9 были устаревшими — агенты таскали в каждом брифе
// несуществующие проблемы (лог бэкенда, стенд, worktree) и тратили на них силы.
if (projectFs.existsSync(bundleModule('cli/feedback-verify')) && projectFs.existsSync('tasks/agent-feedback.md')) {
  try {
    const f = JSON.parse(projectExecFileSync('node', bundleArgs('cli/feedback-verify', ['--json']), { encoding: 'utf8' }));
    if (f.stale && f.stale.length) {
      add(
        'фидбек',
        `советы устарели (исправлено в коде, но висят «открыт»): ${f.stale.map((s) => '#' + s.n).join(', ')}`,
        'node scripts/feedback-verify.mjs — покажет доказательства; --apply пометит применёнными',
      );
    } else if (f.verifiable) {
      ok.push(`фидбек: ${f.open} открытых, устаревших из ${f.verifiable} проверяемых нет`);
    }
  } catch {
    /* скрипт недоступен - не блокируем */
  }
}

// 7е) реестр фидбека агентов: сводный, отсортирован по частоте, без забытых повторов.
// k3532: разбор - общий с feedback.mjs (lib/feedback-registry): реестр теперь 6-колоночный
// (с итерацией), и своя регулярка guard молча перестала бы видеть строки.
if (projectFs.existsSync('tasks/agent-feedback.md')) {
  const rows = parseFeedback(projectFs.readFileSync('tasks/agent-feedback.md', 'utf8'));
  const counts = rows.map((r) => r.count);
  if (counts.some((v, i) => i > 0 && v > counts[i - 1])) {
    add('фидбек', 'реестр советов не отсортирован по частоте', 'node scripts/feedback.mjs list (перезапишет с сортировкой)');
  }
  const noStatus = rows.filter((r) => !isKnownStatus(r.status));
  if (noStatus.length) add('фидбек', `записи без статуса: ${noStatus.map((r) => '#' + r.n).join(', ')}`, 'feedback.mjs triage <n> --card k#### | --close "причина"');
  // Гейт совета без исхода: тот же gateProblems, что у feedback.mjs и iteration-close.
  const { gate, problems } = gateProblems(rows, {
    current: currentIteration(),
    window: guardSettings.feedbackWindow,
    openMax: guardSettings.feedbackOpenMax,
  });
  const blocking = problems.filter((p) => p.blocking);
  for (const p of blocking) add('фидбек', p.text, p.fix);
  const unknown = problems.filter((p) => !p.blocking);
  if (!blocking.length && rows.length) {
    ok.push(`фидбек: открытых ${gate.open.length} (порог ${gate.openMax}), старше окна ${gate.window} нет`);
  }
  if (unknown.length) {
    ok.push(`фидбек: ${unknown.length} советов без возраста (legacy) → node scripts/feedback.mjs backfill --apply`);
  }
  // k3532: «в карточке k####» - исход, только пока карточка жива: совет, чья карточка
  // закрыта или пропала с доски, иначе висит вечно, и разобрать его никто не обязан.
  if (board) {
    const doneColumn = board.completedColumnId ?? 'c4';
    const columnOf = new Map((board.cards || []).map((c) => [c.id, c.columnId]));
    const routed = rows.filter((r) => isInCard(r.status) && statusRef(r.status).card);
    const missing = routed.filter((r) => !columnOf.has(statusRef(r.status).card));
    const onDone = routed.filter((r) => columnOf.get(statusRef(r.status).card) === doneColumn);
    const triage = 'node scripts/feedback.mjs triage <n> --apply --card k#### | --close "причина"';
    if (missing.length) {
      add('фидбек', `ждут карточки, которой нет на доске: ${[...new Set(missing.map((r) => statusRef(r.status).card))].join(', ')} (${missing.map((r) => '#' + r.n).join(', ')})`, triage);
    }
    if (onDone.length) {
      add('фидбек', `ждут закрытой карточки ${[...new Set(onDone.map((r) => statusRef(r.status).card))].join(', ')}: ${onDone.map((r) => '#' + r.n).join(', ')}`, triage);
    }
  }
}

if (board) {
  const bad = [];
  const commentIds = new Set();
  for (const c of board.cards) {
    if (!Array.isArray(c.comments)) { bad.push(`${c.id}: comments не массив`); continue }
    for (const cm of c.comments) {
      if (!cm || typeof cm.id !== 'string' || !cm.id) bad.push(`${c.id}: комментарий без id`);
      else if (commentIds.has(cm.id)) bad.push(`${c.id}: дубль id ${cm.id}`);
      else commentIds.add(cm.id);
      // k5934: плагин длину не ограничивает (отчёты бывают >2000) — проверяем только непустую строку.
      if (!cm || typeof cm.content !== 'string' || !cm.content.trim()) bad.push(`${c.id}: некорректный текст комментария`);
      if (!cm || !['human', 'agent'].includes(cm.source)) bad.push(`${c.id}: source=${cm && cm.source}`);
      if (!cm || typeof cm.createdAt !== 'string' || !cm.createdAt) bad.push(`${c.id}: нет createdAt`);
    }
  }
  if (bad.length) add('доска', `схема комментариев не как у плагина: ${bad.length} (${bad.slice(0, 3).join('; ')})`, 'node scripts/kanban.mjs normalize');
  else ok.push(`доска: комментарии по схеме плагина (${commentIds.size})`);
}

// 7з) тест-заглушка: тест не импортирует свой модуль → покрытие ложное (k2040, совет #10)
if (projectFs.existsSync('src')) {
  const allowPath = productFile('guard-test-stub-legacy.txt');
  const rep = stubReport({ root: 'src', allowText: allowPath && projectFs.existsSync(allowPath) ? projectFs.readFileSync(allowPath, 'utf8') : '' });
  if (rep.stubs.length) {
    add('тесты', 'тестов-заглушек: ' + rep.stubs.length + ' (' + rep.stubs.slice(0, 3).map((r) => r.file + ': ' + r.base).join('; ') + ')', 'импортировать модуль в тест или внести в scripts/guard-test-stub-legacy.txt с причиной; разбор: node scripts/guard-test-stub.mjs');
  } else {
    ok.push('тесты: заглушек нет (' + rep.checked + ' тестов, подозрений ' + rep.suspects.length + ' — не гейт)');
  }
}
// ------------------------------------------------------- дашборд (k2244)
// Дашборд только генерируется. Проверяем маркер, строку даты, свежесть относительно
// последней метрики и СОДЕРЖИМОЕ: регенерация в память и diff ловит ручную правку
// даже с сохранённым маркером. Строку даты при сравнении не учитываем: она
// меняется сама по себе при пересборке.
try {
  const dash = projectFs.readFileSync('docs/dashboard.md', 'utf8');
  // Сверка по sha256 из маркера: без регенерации, без дрейфа доски и без рекурсии.
  const dashProblems = dashboardProblems({
    dashText: dash,
    metricsText: readJournals().metricsText,
  });
  for (const p of dashProblems) add(p.rule, p.text, p.fix);
  dashboardOkLine(dashProblems, (line) => ok.push(line));
} catch {
  add('dashboard-missing', 'docs/dashboard.md отсутствует или генератор не запустился', 'node scripts/dashboard.mjs --write');
}

// ------------------------------------------------------- свежесть spec-drift (k5993)
// docs/spec-drift.md генерируется, а не пишется руками: устаревший отчёт врёт числами
// (висел 193-элементный, пока спека ушла вперёд). Вердикт даёт сам spec-drift
// (--check --json), guard только красит его и называет команду починки.
// Предпроверка существования: в проекте без spec-drift дочерний процесс не нужен.
try {
  const specDriftCli = bundleModule('cli/spec-drift');
  if ((projectFs.existsSync('docs/spec-drift.md') || projectFs.existsSync('tasks/orchestrator-plugin-epic.md')) && projectFs.existsSync(specDriftCli)) {
    // --check отдаёт exit 1 на устаревшем отчёте: это вердикт в stdout, а не сбой запуска.
    const runSpecDrift = () => {
      try {
        return projectExecFileSync('node', bundleArgs('cli/spec-drift', ['--check', '--json']), { encoding: 'utf8' });
      } catch (error) {
        if (error?.status === 1 && error.stdout) return error.stdout;
        throw error;
      }
    };
    const verdict = JSON.parse(runSpecDrift());
    if (verdict.fresh) {
      ok.push(`спека: spec-drift отчёт свежий (элементов ${verdict.expected?.elements ?? '?'}, расхождений ${verdict.expected?.drift ?? '?'})`);
    } else {
      add('спека', 'docs/spec-drift.md устарел: ' + verdict.reason, 'node scripts/spec-drift.mjs --write');
    }
  }
} catch { /* spec-drift недоступен или отчёт не разобрался - не блокируем */ }

// ------------------------------------------------------- гигиена tmp (k4670)
// Не нарушение, а предупреждение: tmp растёт мусором от старых прогонов и логов.
// Чистит tmp-clean (TTL 24 ч, живое не трогает), поэтому guard только называет факт и команду.
const tmpState = tmpHygiene({ dir: 'tmp', now: Date.now() });
if (tmpState.note) notes.push(tmpState.note);

// ---------------------------------------------------------------- вывод
//
// k1908: вывод для ЧЕЛОВЕКА. Владелец читает guard глазами, а не грепает.
// Два блока: «Проблемы» (что не так словами + чем починить, машинный код правила
// в конце строки — он нужен агенту для поиска правила в исходнике) и
// «Проверки пройдены» (кратко, чтобы было видно объём проверенного).
//
// Раньше был один длинный список «✓ …» на 20+ строк без группировки: понять,
// чисто ли, можно было только дочитав до конца.
const plural = (n, one, few, many) => {
  const m10 = n % 10; const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};

/**
 * k2429: одна причина - один пункт. Проблемы, привязанные к одной карточке, склеиваются:
 * текст перечисляет недостающие части, «Как починить» - одна составная команда.
 * Guard не должен показывать k2384 дважды («Done без итерации» + «Done без доказательства»).
 */
function groupByCard(list) {
  const groups = new Map();
  const order = [];
  for (const p of list) {
    const card = p.cards && p.cards.length === 1 ? p.cards[0] : null;
    if (!card) {
      order.push({ single: p });
      continue;
    }
    if (!groups.has(card)) {
      groups.set(card, []);
      order.push({ card });
    }
    groups.get(card).push(p);
  }
  return order.map((entry) => {
    if (entry.single) return entry.single;
    const items = groups.get(entry.card);
    if (items.length === 1) return items[0];
    const rules = [...new Set(items.flatMap((x) => x.rules || [x.rule]))];
    return {
      rule: rules[0],
      rules,
      cards: [entry.card],
      grouped: items.length,
      text: `${entry.card}: ${items.map((x) => x.part || x.text).join('; ')}`,
      fix: [...new Set(items.map((x) => x.fix).filter(Boolean))].join(' && '),
    };
  });
}

const printPassed = () => {
  if (!ok.length) return;
  write(`Проверок пройдено: ${ok.length}.`);
  for (const o of ok) write('  ✓ ' + o);
};
/** Жёлтая диагностика (k4191): не нарушение, но объясняет чужой долг в отставшем worktree. */
const printNotes = () => {
  for (const n of notes) write('  ⚠ ' + n);
};

const { records: waivers, expired: expiredWaivers, invalid: invalidWaivers, duplicates: duplicateWaivers } = loadWaivers();
if (invalidWaivers.length) add('waivers', `невалидные строки в tasks/waivers.jsonl: ${invalidWaivers.slice(0, 3).join(' | ')}`, 'каждая строка: {"rule","id","reason","owner","until"}');
if (duplicateWaivers.length) add('waivers', `дубли исключений: ${duplicateWaivers.join(', ')}`, 'оставь одну строку на rule:id');
for (const w of expiredWaivers) {
  add('waivers', `истёк срок исключения ${w.rule} ${w.id} (до ${w.until})`, 'пересмотри строку в tasks/waivers.jsonl: продли с причиной или почини нарушение');
}
const waived = problems.filter((p) => waivedProblem(p, waivers));
if (waived.length) ok.push(`waivers: ${waived.length} унаследованных нарушений принято до 2027-01-31 — новые блокируются`);
// Отставший worktree объясняет часть красного (карточки, уже закрытые в main) отдельной строкой;
// сами правила и их пороги не меняются.
if (worktreeLag.behind > 0) {
  const lagged = new Set(['доска', 'WIP', 'ревью', 'итерации', 'агенты', 'гипотезы', 'практики-кандидаты', 'фидбек', 'спека']);
  for (const p of problems) if (lagged.has(p.rule)) p.fix = withStaleHint(p.fix || '', worktreeLag);
}
let ownProblems = problems.filter((p) => !waivedProblem(p, waivers));
const foreignProblems = [];
if (worktreeMode) {
  const ctx = ownWorktreeContext(worktreeMode);
  if (!ctx.mine.size) {
    notes.push(`worktree-режим: своих карточек не нашёл в ${worktreeMode} (lease/dispatch/замер) - ничего не понижаю`);
  } else {
    const own = [];
    for (const p of ownProblems) (isForeignProblem(p, ctx, worktreeMode) ? foreignProblems : own).push(p);
    ownProblems = own;
  }
}
const shown = groupByCard(ownProblems);
/** Чужой долг - отдельной жёлтой секцией: в --worktree он не блокирует. */
const printForeign = () => {
  if (!foreignProblems.length) return;
  write('');
  write(`Чужой долг (не блокирует в --worktree): ${foreignProblems.length}`);
  for (const p of foreignProblems) write('  ⚠ ' + p.text);
};
const helpCtx = (() => {
  const ctx = { settings: guardSettings };
  try {
    const b = boardRead?.board;
    if (!b) throw new Error('доска не читается');
    ctx.doneOver = oldestDoneOverLimit(b.cards || [], guardSettings.doneLimit, b.completedColumnId ?? 'c4').over.map((c) => c.id);
    ctx.readyTodo = (b.cards || [])
      .filter((c) => c.columnId === 'c1')
      .filter((c) => {
        const m = String(c.note || '').match(/tasks\/[A-Za-z0-9_./-]+\.md/);
        return Boolean(m && projectFs.existsSync(m[0]));
      })
      .map((c) => c.id);
  } catch {
    ctx.doneOver = [];
    ctx.readyTodo = [];
  }
  try { ctx.pool = parsePool(poolConfig().text).pool; } catch { ctx.pool = null; }
  return ctx;
})();
const withHelp = shown.map((p) => ({ ...p, help: buildProblemHelp(p, helpCtx) }));
/** Итог прогона: то же, что печатал guard, плюс код возврата и секции проблем. */
function finish(exitCode) {
  return {
    exitCode,
    problems: withHelp.map((p) => ({ ...p, section: sectionForRule((p.rules ?? [p.rule])[0]) })),
    ok,
    notes,
    foreign: foreignProblems,
    counts: { problems: shown.length, foreign: foreignProblems.length, ok: ok.length, byRule: shown.reduce((m, p) => { for (const rule of p.rules || [p.rule]) m[rule] = (m[rule] ?? 0) + 1; return m; }, {}) },
  };
}

if (jsonMode) {
  const byRule = {};
  for (const p of shown) for (const rule of p.rules || [p.rule]) byRule[rule] = (byRule[rule] ?? 0) + 1;
  write(JSON.stringify({
    ci: ciMode,
    strict,
    worktree: worktreeMode,
    problems: withHelp.map((p) => ({ rules: p.rules || [p.rule], text: p.text, fix: p.fix ?? '', help: p.help ?? null })),
    foreign: foreignProblems.map((p) => ({ rules: p.rules || [p.rule], text: p.text, fix: p.fix ?? '' })),
    ok,
    notes,
    counts: { problems: shown.length, foreign: foreignProblems.length, ok: ok.length, byRule },
  }));
  return finish(strict && shown.length ? 1 : 0);
}
if (!shown.length) {
  write('Всё в порядке — проблем не найдено.');
  printForeign();
  write('');
  printNotes();
  printPassed();
  return finish(0);
}
const ruleCounts = [...shown.reduce((m, p) => {
  for (const rule of p.rules || [p.rule]) m.set(rule, (m.get(rule) || 0) + 1);
  return m;
}, new Map())]
  .map(([rule, n]) => `${rule} ${n}`)
  .join(' · ');
write(`Проблемы: ${shown.length} ${plural(shown.length, 'штука', 'штуки', 'штук')} [${ruleCounts}].`);
printNotes();
write('');
for (const p of withHelp) {
  // Текст правила — первым: человек читает условие, а не код.
  write(`  • ${p.text}`);
  if (p.fix) write(`    Как починить: ${p.fix}`);
  for (const line of renderProblemHelp(p.help)) write('    ' + line);
  write(`    Правило: ${(p.rules || [p.rule]).join(' · ')}`);
}
printForeign();
if (ok.length) {
  write('');
  printPassed();
}
if (strict) return finish(1);
return finish(0);
}
