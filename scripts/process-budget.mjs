#!/usr/bin/env node
/**
 * process-14.12 (P2): машинный бюджет процессного веса — инжект и журналы.
 *   node scripts/process-budget.mjs          отчёт
 *   node scripts/process-budget.mjs --json   для guard
 * Бюджет — храповик: текущие значения разрешены, рост выше потолка блокируется.
 */
import fs from 'node:fs';

export const BUDGET_FILE = 'scripts/process-budget.json';

export const JOURNALS = [
  'tasks/retro-log.md',
  'tasks/metrics-raw.jsonl',
  'tasks/improvement-cycle.md',
];

export function measureProcess({ injectText = '', readFile = (p) => fs.readFileSync(p, 'utf8'), statFile = (p) => fs.statSync(p) } = {}) {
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
  for (const key of ['injectBlocks', 'injectHypotheses']) {
    if (Number(after[key]) > Number(before[key])) out.push(key);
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
