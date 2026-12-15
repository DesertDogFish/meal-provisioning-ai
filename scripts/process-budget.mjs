#!/usr/bin/env node
/**
 * process-14.12 (P2): машинный бюджет процессного веса — инжект и журналы.
 *   node scripts/process-budget.mjs          отчёт
 *   node scripts/process-budget.mjs --json   для guard
 * Бюджет — храповик: текущие значения разрешены, рост выше потолка блокируется.
 */
import fs from 'node:fs';

export const BUDGET_FILE = 'scripts/process-budget.json';

/**
 * Настройки процесса (process-14.12 аудит): пороги guard/spawn-guard/dashboard,
 * которые раньше были хардкодами в каждом скрипте. Значения по умолчанию —
 * ровно те числа, что действовали в коде до выноса; прод — process-budget.json.
 * Единый загрузчик: loadProcessBudget + processSettings.
 */
export const DEFAULT_GUARD_SETTINGS = {
  injectHypotheses: 10,
  doneLimit: 15,
  staleMin: 15,
  blockedMin: 15,
  treeDirtyMax: 30,
  quarantineMaxDays: 30,
  finishedWithoutMetricMin: 120,
  flakesWindow: 20,
  flakesMax: 5,
  calibrationWindow: 20,
  calibrationWarnFactor: 2,
  rotationRounds: 5,
  reviewPeriod: 5,
  journalKeepIterations: 60,
  // k3532: фидбек агентов не копится - окно (итераций без исхода) и потолок открытых советов.
  feedbackWindow: 1,
  feedbackOpenMax: 10,
};

/** Безопасная загрузка бюджета: нет файла/битый JSON -> {} (дефолты в processSettings). */
export function loadProcessBudget(file = BUDGET_FILE) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; }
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
    injectHypotheses: num(budget.injectHypotheses, d.injectHypotheses, { min: 0, int: true }),
    doneLimit: num(budget.doneLimit, d.doneLimit, { min: 0, int: true }),
    staleMin: num(budget.staleMin, d.staleMin, { min: 1 }),
    blockedMin: num(budget.blockedMin, d.blockedMin, { min: 0 }),
    treeDirtyMax: num(budget.treeDirtyMax, d.treeDirtyMax, { min: 0, int: true }),
    quarantineMaxDays: num(budget.quarantineMaxDays, d.quarantineMaxDays, { min: 0 }),
    finishedWithoutMetricMin: num(budget.finishedWithoutMetricMin, d.finishedWithoutMetricMin, { min: 1 }),
    flakesWindow: num(budget.flakesWindow, d.flakesWindow, { min: 1, int: true }),
    flakesMax: num(budget.flakesMax, d.flakesMax, { min: 0, int: true }),
    calibrationWindow: num(budget.calibrationWindow, d.calibrationWindow, { min: 1, int: true }),
    calibrationWarnFactor: num(budget.calibrationWarnFactor, d.calibrationWarnFactor, { min: 0 }),
    rotationRounds: num(budget.rotationRounds, d.rotationRounds, { min: 1, int: true }),
    reviewPeriod: num(budget.reviewPeriod, d.reviewPeriod, { min: 1, int: true }),
    journalKeepIterations: num(budget.journalKeepIterations, d.journalKeepIterations, { min: 1, int: true }),
    feedbackWindow: num(budget.feedbackWindow, d.feedbackWindow, { min: 1, int: true }),
    feedbackOpenMax: num(budget.feedbackOpenMax, d.feedbackOpenMax, { min: 0, int: true }),
  };
}

export const JOURNALS = [
  'tasks/retro-log.md',
  'tasks/metrics-raw.jsonl',
  'tasks/improvement-cycle.md',
];

export function measureProcess({ injectText = '', statFile = (p) => fs.statSync(p) } = {}) {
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
  // Все ключи ниже — потолки: больше = слабее гейт, молча поднимать нельзя (waiver).
  for (const key of ['injectBlocks', 'injectHypotheses', 'doneLimit', 'staleMin', 'blockedMin', 'treeDirtyMax', 'quarantineMaxDays', 'finishedWithoutMetricMin', 'flakesMax']) {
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

const isMain = process.argv[1] && import.meta.url === new URL('file://' + process.argv[1].replace(/\\/g, '/')).href;
if (isMain) {
  const budget = fs.existsSync(BUDGET_FILE) ? JSON.parse(fs.readFileSync(BUDGET_FILE, 'utf8')) : {};
  const actual = measureProcess({ injectText: fs.readFileSync('scripts/inject-template.md', 'utf8') });
  const problems = budgetProblems(actual, budget);
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ actual, problems }));
  } else {
    console.log(`инжект: ${actual.blocks} блоков / ${actual.hypotheses} H-ID`);
    for (const [p, kb] of Object.entries(actual.journals)) console.log(`${p}: ${kb}КБ`);
    console.log(problems.length ? 'ПРОБЛЕМЫ: ' + problems.join('; ') : 'бюджет соблюдён');
  }
  if (problems.length && !process.argv.includes('--report-only')) process.exit(1);
}
