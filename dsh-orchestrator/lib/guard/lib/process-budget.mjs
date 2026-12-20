#!/usr/bin/env node
/**
 * process-14.12 (P2): машинный бюджет процессного веса — инжект и журналы.
 *   node scripts/process-budget.mjs          отчёт
 *   node scripts/process-budget.mjs --json   для guard
 * Бюджет — храповик: текущие значения разрешены, рост выше потолка блокируется.
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { projectFs } from '../context.mjs';
import { DEFAULT_INJECT_BLOCKS, DEFAULT_INJECT_KB } from '../../inject-rules.mjs';
import { productFile, productRel } from '../../runtime-paths.mjs';

/** Имя файла бюджета процесса внутри product.scriptsDir. */
export const BUDGET_NAME = 'process-budget.json';

/** Путь бюджета процесса в проекте (root) или null в изоляции (product.scriptsDir не настроен). */
export function processBudgetFile(options = {}) {
  return productFile(BUDGET_NAME, options);
}

/** Подпись файла бюджета для сообщений: путь от корня или имя в изоляции. */
export function processBudgetLabel(options = {}) {
  return productRel(BUDGET_NAME, options) ?? BUDGET_NAME;
}

/**
 * Настройки процесса (process-14.12 аудит): пороги guard/spawn-guard/dashboard,
 * которые раньше были хардкодами в каждом скрипте. Значения по умолчанию —
 * ровно те числа, что действовали в коде до выноса; прод — process-budget.json.
 * Единый загрузчик: loadProcessBudget + processSettings.
 */
export const DEFAULT_GUARD_SETTINGS = {
  injectKb: DEFAULT_INJECT_KB,
  injectBlocks: DEFAULT_INJECT_BLOCKS,
  injectHypotheses: 10,
  doneLimit: 15,
  staleMin: 15,
  blockedMin: 15,
  treeDirtyMax: 30,
  quarantineMaxDays: 30,
  finishedWithoutMetricMin: 120,
  flakesWindow: 20,
  flakesMax: 5,
  rotationRounds: 5,
  reviewPeriod: 5,
  journalKeepIterations: 60,
  feedbackWindow: 1,
  feedbackOpenMax: 10,
  practicesCandidateWindow: 1,
};

/** Безопасная загрузка бюджета: нет файла/изоляция/битый JSON -> {} (дефолты в processSettings). */
export function loadProcessBudget(file = processBudgetFile()) {
  if (!file) return {};
  try { return JSON.parse(projectFs.readFileSync(file, 'utf8')); } catch { return {}; }
}

/** Нормализованные настройки guard: число из бюджета или дефолт (те же числа, что были хардкодами). */
export function processSettings(budget = {}) {
  const num = (v, def, { min = 0, int = false } = {}) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < min || (int && !Number.isInteger(n))) return def;
    return n;
  };
  const d = DEFAULT_GUARD_SETTINGS;
  return {
    injectKb: num(budget.injectKb, d.injectKb, { min: 0 }),
    injectBlocks: num(budget.injectBlocks, d.injectBlocks, { min: 0, int: true }),
    injectHypotheses: num(budget.injectHypotheses, d.injectHypotheses, { min: 0, int: true }),
    doneLimit: num(budget.doneLimit, d.doneLimit, { min: 0, int: true }),
    staleMin: num(budget.staleMin, d.staleMin, { min: 1 }),
    blockedMin: num(budget.blockedMin, d.blockedMin, { min: 0 }),
    treeDirtyMax: num(budget.treeDirtyMax, d.treeDirtyMax, { min: 0, int: true }),
    quarantineMaxDays: num(budget.quarantineMaxDays, d.quarantineMaxDays, { min: 0 }),
    finishedWithoutMetricMin: num(budget.finishedWithoutMetricMin, d.finishedWithoutMetricMin, { min: 1 }),
    flakesWindow: num(budget.flakesWindow, d.flakesWindow, { min: 1, int: true }),
    flakesMax: num(budget.flakesMax, d.flakesMax, { min: 0, int: true }),
    rotationRounds: num(budget.rotationRounds, d.rotationRounds, { min: 1, int: true }),
    reviewPeriod: num(budget.reviewPeriod, d.reviewPeriod, { min: 1, int: true }),
    journalKeepIterations: num(budget.journalKeepIterations, d.journalKeepIterations, { min: 1, int: true }),
    feedbackWindow: num(budget.feedbackWindow, d.feedbackWindow, { min: 1, int: true }),
    feedbackOpenMax: num(budget.feedbackOpenMax, d.feedbackOpenMax, { min: 0, int: true }),
    practicesCandidateWindow: num(budget.practicesCandidateWindow, d.practicesCandidateWindow, { min: 0, int: true }),
  };
}

export const JOURNALS = [
  'tasks/retro-log.md',
  'tasks/metrics-raw.jsonl',
  'tasks/improvement-cycle.md',
];

export function measureProcess({ injectText = '', statFile = (p) => projectFs.statSync(p) } = {}) {
  const blocks = injectText.split(/\r?\n/).filter((l) => /^\[[a-zа-я-]+\]/.test(l)).length;
  const hLine = injectText.split(/\r?\n/).find((l) => /Гипотезы в инжекте:/.test(l)) ?? '';
  const hypotheses = new Set([...hLine.matchAll(/H\d+/g)].map((m) => m[0])).size;
  const journals = {};
  for (const p of JOURNALS) {
    try { journals[p] = Math.round(statFile(p).size / 1024 * 10) / 10; } catch { journals[p] = 0; }
  }
  return { blocks, hypotheses, journals };
}

/** Храповик: увеличение бюджета должно быть оформлено, молча поднимать нельзя. */
export function budgetIncreases(before = {}, after = {}) {
  const out = [];
  for (const key of ['injectKb', 'injectBlocks', 'injectHypotheses', 'doneLimit', 'staleMin', 'blockedMin', 'treeDirtyMax', 'quarantineMaxDays', 'finishedWithoutMetricMin', 'flakesMax']) {
    if (Number.isFinite(Number(before[key])) && Number(after[key]) > Number(before[key])) out.push(key);
  }
  for (const [p, kb] of Object.entries(after.journalKb || {})) {
    if (Number(kb) > Number(before.journalKb?.[p] ?? 0)) out.push('journalKb:' + p);
  }
  return out;
}

export function budgetProblems(actual, budget) {
  const out = [];
  if (actual.blocks > (budget.injectBlocks ?? Infinity)) out.push(`блоков инжекта ${actual.blocks} > бюджета ${budget.injectBlocks}`);
  if (actual.hypotheses > (budget.injectHypotheses ?? Infinity)) out.push(`H-ID в инжекте ${actual.hypotheses} > бюджета ${budget.injectHypotheses}`);
  for (const [p, kb] of Object.entries(actual.journals || {})) {
    const cap = budget.journalKb?.[p];
    if (cap != null && kb > cap) out.push(`${p}: ${kb}КБ > бюджета ${cap}КБ — пора ротировать по месяцам`);
  }
  return out;
}

function isMainModule() {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(entry).href;
}

export function main(argv = process.argv.slice(2)) {
  const budgetFile = processBudgetFile();
  const budget = budgetFile && projectFs.existsSync(budgetFile) ? JSON.parse(projectFs.readFileSync(budgetFile, 'utf8')) : {};
  const injectFile = productFile('inject-template.md');
  const injectText = injectFile && projectFs.existsSync(injectFile) ? projectFs.readFileSync(injectFile, 'utf8') : '';
  const actual = measureProcess({ injectText });
  const problems = budgetProblems(actual, budget);
  if (argv.includes('--json')) {
    console.log(JSON.stringify({ actual, problems }));
  } else {
    console.log(`инжект: ${actual.blocks} блоков / ${actual.hypotheses} H-ID`);
    for (const [p, kb] of Object.entries(actual.journals)) console.log(`${p}: ${kb}КБ`);
    console.log(problems.length ? 'ПРОБЛЕМЫ: ' + problems.join('; ') : 'бюджет соблюдён');
  }
  if (problems.length && !argv.includes('--report-only')) process.exit(1);
}

if (isMainModule()) main();
