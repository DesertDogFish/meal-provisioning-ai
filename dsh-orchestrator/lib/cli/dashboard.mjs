#!/usr/bin/env node
// Генератор дашборда разработки (k2244): пересобирает tasks/dashboard.md с нуля.
//
//   node scripts/dashboard.mjs            # то же, что --print
//   node scripts/dashboard.mjs --print    # в stdout, файл не трогается
//   node scripts/dashboard.mjs --write    # перезаписать tasks/dashboard.md целиком
//
// Источники: tasks/retro-log.md (номер итерации), tasks/metrics-log.md (дата и числа),
// .dsh-kanban.json (доска). Секции - в scripts/lib/dashboard-sections.mjs.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync, execSync } from 'node:child_process';

import { boardPath } from '../guard/lib/board.mjs';
import { activeAgents, openStartRecords, parseRawRecords } from '../guard/lib/metrics-raw.mjs';
import { countFlakeyIterations, countOpenFlakes } from '../guard/lib/flakes-counter.mjs';

import {
  boardData, dashboardLegend, hypothesisSignals, lintDebtFor, localDate, moscowNow, parseMetricsRows, parseRetroIterations, renderDashboard, sectionAcceptance, sectionBoard, sectionBudgets,
  sectionHypotheses, sectionImprovement, sectionEstimateCalibration, sectionFeedback, sectionInject, sectionMetrics, sectionPractices, sectionSettings, sectionSnapshot,
  sectionSummary, sectionTails,
} from '../dashboard-sections.mjs';
import { readyTodoCards } from '../guard/lib/idle-justification.mjs';
import { loadProcessBudget, measureProcess, processBudgetFile, processSettings } from '../guard/lib/process-budget.mjs';
import { DEFAULT_POOL, parsePool, poolLoad, poolModelLoad } from '../guard/lib/coder-pool.mjs';
import { DEFAULT_WINDOW, calibrationWindowOf, parseCardEstimate } from '../guard/lib/estimate-calibration.mjs';
import { openStore } from '../store/index.mjs';
import { readJournalTexts } from '../services/iteration-journal.mjs';
import { readTheoryRegistry } from '../services/theories.mjs';
import { readHypothesisRegistry } from '../services/hypotheses.mjs';
import { calibrationRecordsFromStore } from '../estimate.mjs';
import { parseTheoryLog, summarizeTheories } from '../guard/lib/theories.mjs';
import { loadWaivers } from '../guard/lib/waivers.mjs';
import { collectSettings } from '../guard/lib/process-settings.mjs';
import { parsePractices } from '../guard/lib/practices.mjs';
import { poolConfig } from '../session-settings.mjs';
import { readCiStatus } from '../process/ci-status.mjs';
import { pathToFileURL } from 'node:url';
import { bundleCommand, productFile, productScript } from '../runtime-paths.mjs';
const loadProductModule = async (name, fallback) => {
  const file = productScript(name);
  if (!file) return fallback;
  try { return await import(pathToFileURL(file).href); } catch { return fallback; }
};
const { measure: measureCoverage } = await loadProductModule('coverage-gate', { measure: () => ({}) });
const { DEFAULT_BASELINE, LIMIT_FACTOR, summarizeSizes } = await loadProductModule('bundle-size', { DEFAULT_BASELINE: 385, LIMIT_FACTOR: 1.05, summarizeSizes: () => null });

const FILE = 'docs/dashboard.md';
const argv = process.argv.slice(2);
const write = argv.includes('--write');

const read = (path) => {
  try { return fs.readFileSync(path, 'utf8'); } catch { return ''; }
};

/** Текст продуктового файла по имени: только из product.scriptsDir, в изоляции - пусто. */
const readProduct = (name) => {
  const file = productFile(name);
  return file ? read(file) : '';
};

const parseJson = (text, fallback) => {
  try { return JSON.parse(text); } catch { return fallback; }
};

// k5887: журналы итераций - из store; markdown-файлы - рендер, не источник.
const journals = readJournalTexts({ root: process.cwd() });
const retro = parseRetroIterations(journals.retroText);
const metrics = parseMetricsRows(journals.metricsText);
const board = parseJson(read(boardPath()) || '{}', {});
const poolInfo = parsePool(poolConfig().text);
const pool = poolInfo.pool;
const ciStatus = readCiStatus();
// k5887: реестр H - из store; Markdown - рендер (фолбэк только пока store пуст).
const improvement = readHypothesisRegistry({ root: process.cwd() })?.mdText ?? read('tasks/improvement-cycle.md');
const inject = readProduct('inject-template.md');
const feedback = read('tasks/agent-feedback.md');
const reviews = read('tasks/reviews.jsonl').split(/\r?\n/).filter(Boolean).map((l) => parseJson(l, {}));
const retroLines = journals.retroText.split(/\r?\n/).filter((l) => l.trim());
// k5887: реестр теорий - из store; tasks/theories.jsonl - рендер, не источник.
const theories = readTheoryRegistry({ root: process.cwd() }).text;
const rawRecords = parseRawRecords(read('tasks/metrics-raw.jsonl'));
// k5929: записи и окно калибровки - из store (один расчёт/окно), журнал - фолбэк.
const calibrationSource = (() => {
  const file = path.resolve('.dsh/orchestrator.db');
  if (fs.existsSync(file)) {
    let store;
    try {
      store = openStore({ file });
      const records = calibrationRecordsFromStore(store);
      const window = calibrationWindowOf(store, DEFAULT_WINDOW);
      if (records.length) return { records, window };
      return { records: rawRecords, window };
    } catch { /* store недоступен - журнал */ } finally {
      store?.close();
    }
  }
  return { records: rawRecords, window: DEFAULT_WINDOW };
})();
// Настройки процесса — один загрузчик (process-budget.json, дефолты = прежние числа).
const guardSettings = processSettings(loadProcessBudget());
const activeCoders = activeAgents(rawRecords, { staleMin: guardSettings.staleMin }).filter((a) => a.role === 'coder').map((a) => a.agent);

const columns = new Map((board.columns ?? []).map((c) => [c.id, c.title]));
const cards = boardData(board).cards.map((c) => ({ ...c, columnTitle: columns.get(c.columnId) ?? c.columnId }));
const inProgress = cards.filter((c) => c.columnTitle === 'In Progress');
const currentIteration = Number((String(retro.at(-1)?.label ?? '').match(/\d+/) || [])[0] || 0);
const flakeCounts = countFlakeyIterations(metrics.map((r) => r.flakes), { window: guardSettings.flakesWindow });
const flakeRuns = flakeCounts.flakey;
const flakeSum = flakeCounts.explicitRows ? flakeCounts.explicitBad : null;
const readyTodos = readyTodoCards(board, { taskExists: (ref) => fs.existsSync(ref), readTaskText: (ref) => read(ref) });
const lastMetricCard = metrics.at(-1)?.card ?? null;
const lastMetricTs = (() => {
  const mine = rawRecords.filter((r) => r.card === lastMetricCard && r.ts && Number.isFinite(Date.parse(r.ts)));
  return mine.length ? mine.map((r) => r.ts).sort().at(-1) : (metrics.at(-1)?.date ?? null);
})();
const hypothesisInfo = hypothesisSignals(improvement);
const firstOpenHypothesis = hypothesisInfo.rows[0]?.id || 'H…';
const gates = [
  { name: 'guard', protects: 'доска, журналы, итерации, дрейф, дашборд', command: 'node scripts/guard.mjs --strict', scripted: true },
  { name: 'spawn-guard', protects: 'бриф и старт субагента', command: 'node scripts/spawn-guard.mjs --agent … --card … --brief …', scripted: true },
  { name: 'parity', protects: 'сходство UI с макетом', command: 'node scripts/parity/full-diff.mjs', scripted: true },
  { name: 'bundle', protects: 'бюджет размера сборки', command: 'npm run build (бюджет размера)', scripted: false },
];
let guardReport = null;
let guardText = null;
let guardError = null;
if (process.env.DASHBOARD_NO_GUARD) {
  guardError = 'пропущен: генерация вызвана из guard';
} else {
  try {
    const raw = execSync(bundleCommand('guard/cli', ['--json']), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    guardReport = JSON.parse(String(raw).trim().split('\n').at(-1) ?? '{}');
  } catch (e) {
    const out = String((e && e.stdout) || '') + String((e && e.stderr) || '');
    try { guardReport = JSON.parse(out.trim().split('\n').at(-1) ?? '{}'); } catch { guardError = out || 'guard не запустился'; }
  }
  if (guardReport) {
    const byRule = guardReport.counts?.byRule ?? {};
    const ruleCounts = Object.entries(byRule).map(([k, v]) => k + ' ' + v).join(' · ');
    guardText = [
      'Проблемы: ' + (guardReport.counts?.problems ?? 0) + ' штук [' + ruleCounts + '].',
      'Проверок пройдено: ' + (guardReport.counts?.ok ?? 0) + '.',
      ...(guardReport.problems ?? []).map((p) => '  • ' + p.text),
    ].join('\n');
  }
}
const guardList = (guardReport?.problems ?? []).map((p) => ({ text: p.text, command: p.help?.steps?.[0]?.command ?? p.fix ?? '' }));

const noMeasure = Boolean(process.env.DASHBOARD_NO_MEASURE);
const runFactJson = (script) => {
  if (noMeasure || !script) return null;
  try {
    const out = execFileSync('node', [script], { encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
    return JSON.parse(out.match(/факт: (\{.*\})/)?.[1] ?? 'null');
  } catch (e) {
    try { return JSON.parse((String(e.stdout || '') + String(e.stderr || '')).match(/факт: (\{.*\})/)?.[1] ?? 'null'); } catch { return null; }
  }
};
const coverageBaseline = parseJson(readProduct('coverage-baseline.json') || '{}', {}).modules ?? {};
const lintDebts = parseJson(readProduct('lint-budget-debt.json') || '{}', {}).debts ?? [];
const budgetsData = (() => {
  const lintBudget = parseJson(readProduct('lint-budget.json') || '{}', {}).budgets ?? {};
  const depBudget = parseJson(readProduct('dep-budget.json') || '{}', {});
  const dupBudget = parseJson(readProduct('dup-budget.json') || '{}', {});
  let bundleFact = null;
  if (fs.existsSync('dist')) {
    const rows = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else if (e.name.endsWith('.js')) rows.push({ file: path.relative('dist', full), gzip: zlib.gzipSync(fs.readFileSync(full)).length });
      }
    };
    walk('dist');
    bundleFact = summarizeSizes(rows);
  }
  let coverageFront = null;
  if (fs.existsSync('coverage/coverage-summary.json')) {
    try {
      const summary = parseJson(read('coverage/coverage-summary.json'), {});
      const perFile = Number(read('vitest.config.ts').match(/thresholds:\s*\{[^}]*lines:\s*(\d+)/s)?.[1] ?? 80);
      coverageFront = { budget: coverageBaseline, fact: measureCoverage(summary), perFile, at: fs.statSync('coverage/coverage-summary.json').mtime.toISOString() };
    } catch { coverageFront = null; }
  }
  let coverageBack;
  const pomText = read('backend/pom.xml');
  const jacocoMin = Number(pomText.match(/<minimum>([\d.]+)<\/minimum>/)?.[1] ?? 0.6);
  if (fs.existsSync('backend/target/site/jacoco/jacoco.csv')) {
    const lines = read('backend/target/site/jacoco/jacoco.csv').trim().split(/\r?\n/);
    const head = (lines[0] ?? '').split(',');
    const li = head.indexOf('LINE_MISSED');
    const lc = head.indexOf('LINE_COVERED');
    let covered = 0;
    let missed = 0;
    for (const l of lines.slice(1)) {
      const p = l.split(',');
      missed += Number(p[li]) || 0;
      covered += Number(p[lc]) || 0;
    }
    coverageBack = { minimum: jacocoMin, baseline: coverageBaseline.backend ?? null, fact: missed + covered ? Math.round((covered / (missed + covered)) * 1000) / 10 : null, at: fs.statSync('backend/target/site/jacoco/jacoco.csv').mtime.toISOString() };
  } else {
    coverageBack = { minimum: jacocoMin, baseline: coverageBaseline.backend ?? null, fact: null };
  }
  let practices = null;
  if (fs.existsSync('docs/practices.md')) {
    const pText = read('docs/practices.md');
    const parsed = parsePractices(pText);
    practices = {
      at: fs.statSync('docs/practices.md').mtime.toISOString(),
      bytes: Buffer.byteLength(pText),
      active: parsed.active,
      candidates: parsed.candidates,
    };
  }
  const processBudgetRaw = parseJson(read(processBudgetFile() ?? '') || '{}', {});
  const measured = (script) => {
    const fact = runFactJson(script);
    return { fact, at: fact == null ? null : new Date().toISOString() };
  };
  const lintM = measured(productScript('lint-budget'));
  const depM = measured(productScript('dep-budget'));
  const dupM = measured(productScript('dup-budget'));
  const bundleAt = bundleFact && fs.existsSync('dist/index.html') ? fs.statSync('dist/index.html').mtime.toISOString() : null;
  return {
    lint: { budget: lintBudget, fact: lintM.fact, at: lintM.at },
    dep: { budget: depBudget, fact: depM.fact, at: depM.at },
    dup: { budget: dupBudget, fact: dupM.fact, at: dupM.at },
    bundle: { baseline: DEFAULT_BASELINE, limit: +(DEFAULT_BASELINE * LIMIT_FACTOR).toFixed(2), fact: bundleFact, at: bundleAt },
    coverageFront,
    coverageBack,
    processBudget: { budget: processBudgetRaw, fact: measureProcess({ injectText: inject }), at: new Date().toISOString() },
    practices,
  };
})();

const now = moscowNow(); // дата и время по Москве: владелец и журналы итераций там (k2423)
const nowDate = new Date();
const todayLocal = localDate(nowDate);
const budgetsSection = sectionBudgets({ ...budgetsData, lintDebts, today: todayLocal, now: nowDate });
const budgetsOver = (budgetsSection.match(/ПРЕВЫШЕН/g) || []).length;
const budgetsDebt = Object.keys(budgetsData.lint.budget ?? {}).filter((key) => lintDebtFor({
  debts: lintDebts, rule: key, fact: budgetsData.lint.fact?.[key] ?? null, limit: budgetsData.lint.budget[key], today: todayLocal,
})).length;
const guardProblems = guardError ? null : guardReport ? guardReport.counts?.problems ?? 0 : Number(guardText?.match(/Проблемы: (\d+) штуки?/)?.[1] ?? 0);
const hypothesesOpen = hypothesisInfo.open;
// k4606: факты для сводки проблем. Источники уже прочитаны выше; git спрашивается
// только про пуш-хвост ветки пула, остальное - счётчики и списки.
const nowMs = nowDate.getTime();
const minutesSince = (iso) => {
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? Math.max(0, Math.round((nowMs - ts) / 60000)) : null;
};
const openStarts = openStartRecords(rawRecords, { staleMin: guardSettings.staleMin });
const boardCardIds = new Set(cards.map((c) => c.id));
const modelLoad = poolModelLoad({
  pool,
  active: openStarts.map((s) => ({ agent: s.agent, role: s.role || 'coder', model: s.model || '' })),
});
const pushSignal = (() => {
  const branch = pool?.branch || 'dev';
  try {
    const ahead = Number(execSync('git rev-list --count origin/' + branch + '..' + branch, { encoding: 'utf8' }).trim()) || 0;
    if (!ahead) return { branch, ahead, minutes: null };
    const stamps = execSync('git log origin/' + branch + '..' + branch + ' --format=%ct', { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean).map(Number).filter(Number.isFinite);
    const oldest = stamps.length ? Math.min(...stamps) : null;
    return { branch, ahead, minutes: oldest == null ? null : Math.max(0, Math.round((nowMs - oldest * 1000) / 60000)) };
  } catch {
    return null;
  }
})();
const triageNoEstimate = cards.filter((c) => c.columnTitle === 'Triage' && !parseCardEstimate(c)).map((c) => c.id);
const doneCards = cards.filter((c) => c.columnId === board.completedColumnId);
const approvedCards = new Set(reviews.filter((r) => r.verdict === 'approve').map((r) => r.card));
const reviewWithoutApprove = cards.filter((c) => c.columnTitle === 'Review' && !approvedCards.has(c.id));
const theoryInfo = summarizeTheories(parseTheoryLog(theories), { now: nowDate });
const waiverInfo = loadWaivers('tasks/waivers.jsonl', nowDate);
const waiversExpiring = waiverInfo.records.filter((r) => r.until && (Date.parse(r.until) - nowMs) / 86400000 <= 14);
const signals = {
  guard: {
    problems: guardError ? null : (guardReport?.counts?.problems ?? null),
    error: guardError,
    byRule: guardReport?.counts?.byRule ?? {},
    command: guardList[0]?.command || 'node scripts/guard.mjs',
  },
  iteration: { label: retro.at(-1)?.label ?? null, ageMin: minutesSince(lastMetricTs), staleAfterMin: 1440 },
  journalsStale: (guardReport?.problems ?? []).some((p) => p.rule === 'итерации' && /журнал/i.test(p.text)),
  pool: {
    size: pool?.size ?? DEFAULT_POOL.size,
    busy: poolLoad({ pool, active: activeCoders }).busy,
    models: modelLoad.rows,
    todo: cards.filter((c) => c.columnTitle === 'Todo').length,
    inProgress: inProgress.length,
  },
  timers: {
    openWithoutCard: openStarts.filter((s) => !s.card || !boardCardIds.has(s.card)).map((s) => s.agent || '(без агента)'),
    inProgressWithoutTimer: inProgress.filter((c) => !openStarts.some((s) => s.card === c.id)).map((c) => c.id),
  },
  agents: {
    active: openStarts.length,
    stale: openStarts.map((s) => ({ agent: s.agent || '(без агента)', minutes: minutesSince(s.ts) })).filter((a) => a.minutes != null),
  },
  ci: ciStatus ? { red: ciStatus.red === true, branch: pool?.branch || 'dev', sha: ciStatus.sha || '', jobs: ciStatus.jobs || [] } : null,
  push: pushSignal,
  board: {
    triageNoEstimate,
    done: doneCards.length,
    doneLimit: guardSettings.doneLimit,
    filesOutsideBoard: Number(String((guardReport?.problems ?? []).find((p) => /файлов задач без карточки/.test(p.text))?.text.match(/: (\d+)/)?.[1] ?? 0) || 0),
  },
  hypotheses: { open: hypothesisInfo.open, withoutObservations: hypothesisInfo.withoutObservations },
  theories: { confirmedWithoutPath: theoryInfo.unrouted.map((t) => t.id) },
  debts: { waiversExpiring, flakesOpen: countOpenFlakes(parseJson(read('e2e/flakes.json'), {})), flakesMax: guardSettings.flakesMax, quarantine: flakeCounts.quarantine },
};

const out = renderDashboard({
  date: now.date,
  time: now.time,
  sections: [
    dashboardLegend(),
    sectionSummary({
      iteration: retro.at(-1)?.label ?? null, lastMetricAt: lastMetricTs,
      inProgressCount: inProgress.length, poolSize: pool?.size ?? DEFAULT_POOL.size,
      guardProblems, guardList, budgetsOver, budgetsDebt, flakeRuns, flakesMax: guardSettings.flakesMax, flakesWindow: guardSettings.flakesWindow,
      practices: budgetsData.practices, hypothesesOpen, readyTodo: readyTodos.map((c) => c.id),
      reviewDebt: reviewWithoutApprove, signals, now: nowDate,
    }),
    sectionSnapshot({ iteration: retro.at(-1)?.label ?? null, date: lastMetricTs, inProgress, metrics, today: now.date, now: nowDate, poolSize: pool?.size ?? DEFAULT_POOL.size }),
    sectionBoard(board, { today: now.date, poolSize: pool?.size ?? DEFAULT_POOL.size, now: nowDate }),
    sectionPractices({ pool, gates, activeCoders, ciStatus }),
    sectionInject(inject, { hypothesis: firstOpenHypothesis }),
    sectionHypotheses(improvement, { currentIteration, theoriesText: theories, now: nowDate, today: now.date.slice(5).split('-').reverse().join('.') }),
    sectionMetrics(metrics),
    sectionAcceptance({ reviews, cards, now: nowDate }),
    sectionImprovement({ cards, lastRetro: retroLines.at(-1) ?? '' }),
    sectionTails({ guardText, guardError, flakeSum, flakeRuns, flakeQuarantine: flakeCounts.quarantine, flakeQuarantineRows: flakeCounts.quarantineRows, flakesMax: guardSettings.flakesMax, flakesWindow: guardSettings.flakesWindow, notRun: ['parity', 'bundle', 'e2e'] }),
    sectionFeedback(feedback, { retroText: journals.retroText, openMax: guardSettings.feedbackOpenMax }),
    sectionEstimateCalibration(calibrationSource.records, { window: calibrationSource.window }),
    budgetsSection,
    sectionSettings(collectSettings({ bundleBaseline: DEFAULT_BASELINE, bundleLimitFactor: LIMIT_FACTOR })),
  ],
});

if (write) {
  fs.writeFileSync(FILE, out, 'utf8');
  console.log('dashboard: записал ' + FILE + ' (' + out.split('\n').length + ' строк)');
} else {
  process.stdout.write(out);
}
