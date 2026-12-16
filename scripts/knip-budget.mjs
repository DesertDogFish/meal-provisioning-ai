#!/usr/bin/env node
/**
 * k4118: гейт мёртвого кода knip с бюджетом (ratchet).
 * node scripts/knip-budget.mjs            - прогон knip и проверка бюджета (exit 1 при росте)
 * node scripts/knip-budget.mjs --update   - опустить бюджет до факта (только вниз)
 *
 * Бюджет - счётчики проблем по типам из JSON-отчёта knip. Тип без бюджета считается нулевым:
 * любое новое нарушение блокируется, пока его не разберут или не запишут в бюджет.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

export const BUDGET_FILE = 'scripts/knip-budget.json';
export const KNIP = 'node_modules/knip/bin/knip.js';

/** Счётчики проблем из JSON-отчёта knip: сумма длин массивов по каждому типу. */
export function summarize(report) {
  const counts = {};
  for (const item of report?.issues ?? []) {
    for (const [type, value] of Object.entries(item)) {
      if (Array.isArray(value) && value.length) counts[type] = (counts[type] ?? 0) + value.length;
    }
  }
  return counts;
}

/** Рост по любому типу - проблема; тип без бюджета считается нулевым. */
export function compare(actual, budget) {
  const problems = [];
  for (const [type, n] of Object.entries(actual)) {
    const limit = budget?.[type] ?? 0;
    if (n > limit) problems.push(type + ': ' + n + ' > бюджета ' + limit);
  }
  return problems;
}

/** Новый бюджет: только вниз, по каждому типу. */
export function nextBudget(actual, budget) {
  const next = { ...(budget || {}) };
  for (const [type, n] of Object.entries(actual)) next[type] = Math.min(next[type] ?? n, n);
  return next;
}

const isMain = process.argv[1] && import.meta.url === new URL('file://' + process.argv[1].replace(/\\/g, '/')).href;
if (isMain) {
  let raw;
  try {
    raw = execFileSync('node', [KNIP, '--no-progress', '--reporter', 'json'], {
      encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch (e) {
    raw = String(e.stdout || '');
  }
  if (!raw.trim()) {
    console.error('НЕЛЬЗЯ: knip не вернул отчёт - факт не измерен');
    process.exit(2);
  }
  let actual;
  try {
    actual = summarize(JSON.parse(raw));
  } catch {
    console.error('НЕЛЬЗЯ: knip вернул не JSON - факт не измерен');
    process.exit(2);
  }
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
    console.error('МЁРТВЫЙ КОД ВЫРОС: ' + problems.join('; '));
    process.exit(1);
  }
  console.log('бюджет соблюдён');
}
