#!/usr/bin/env node
/**
 * k2213: бюджет нарушений зависимостей (ratchet).
 * node scripts/dep-budget.mjs            - прогон dependency-cruiser и проверка бюджета
 * node scripts/dep-budget.mjs --update   - опустить бюджет до факта (только вниз)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

export const BUDGET_FILE = 'scripts/dep-budget.json';
export const CRUISER = 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs';

/** Нарушения по правилам из JSON-отчёта dependency-cruiser. */
export function summarize(report) {
  const byRule = {};
  for (const v of report?.summary?.violations ?? []) {
    const rule = v?.rule?.name ?? '?';
    byRule[rule] = (byRule[rule] ?? 0) + 1;
  }
  return byRule;
}

/** Рост по любому правилу - проблема. */
export function compare(actual, budget) {
  const problems = [];
  for (const [rule, limit] of Object.entries(budget || {})) {
    const n = actual[rule] ?? 0;
    if (n > limit) problems.push(rule + ': ' + n + ' > бюджета ' + limit);
  }
  return problems;
}

/** Новый бюджет: только вниз. */
export function nextBudget(actual, budget) {
  const next = { ...(budget || {}) };
  for (const [rule, limit] of Object.entries(budget || {})) next[rule] = Math.min(limit, actual[rule] ?? 0);
  return next;
}

const isMain = process.argv[1] && import.meta.url === new URL('file://' + process.argv[1].replace(/\\/g, '/')).href;
if (isMain) {
  let raw = '{}';
  try {
    raw = execFileSync('node', [CRUISER, 'src', '--config', '.dependency-cruiser.cjs', '--output-type', 'json'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  } catch (e) {
    raw = String(e.stdout || '{}');
  }
  const actual = summarize(JSON.parse(raw));
  const budget = fs.existsSync(BUDGET_FILE) ? JSON.parse(fs.readFileSync(BUDGET_FILE, 'utf8')) : null;
  console.log('факт: ' + JSON.stringify(actual));
  console.log('бюджет: ' + (budget ? JSON.stringify(budget) : 'нет'));
  if (process.argv.includes('--update')) {
    const next = nextBudget(actual, budget);
    fs.writeFileSync(BUDGET_FILE, JSON.stringify(next, null, 2) + '\n');
    console.log('бюджет опущен: ' + JSON.stringify(next));
    process.exit(0);
  }
  const problems = compare(actual, budget);
  if (problems.length) {
    console.error('ЗАВИСИМОСТИ ВЫРОСЛИ:\n  ' + problems.join('\n  '));
    process.exit(1);
  }
  console.log('бюджет соблюдён');
}
