#!/usr/bin/env node
/**
 * k2211: детектор дублирования с бюджетом (ratchet).
 * node scripts/dup-budget.mjs            - прогон jscpd и проверка бюджета (exit 1 при росте)
 * node scripts/dup-budget.mjs --update   - опустить бюджет до факта (только вниз)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

export const BUDGET_FILE = 'scripts/dup-budget.json';
export const REPORT_FILE = 'tmp/jscpd-report/jscpd-report.json';

/** Итог jscpd: клоны, дублированные строки, процент. */
export function summarize(report) {
  const t = report?.statistics?.total ?? {};
  return {
    clones: Number(t.clones) || 0,
    lines: Number(t.duplicatedLines) || 0,
    percentage: Math.round((Number(t.percentage) || 0) * 100) / 100,
  };
}

/** Рост процента дублей - проблема; снижение допустимо. */
export function compare(actual, budget) {
  const problems = [];
  if (!budget) return problems;
  if (actual.percentage > budget.percentage + 0.01) problems.push(`дубли ${actual.percentage}% > бюджета ${budget.percentage}%`);
  return problems;
}

/** Новый бюджет: только вниз (ratchet). */
export function nextBudget(actual, budget) {
  if (!budget) return actual;
  return {
    percentage: Math.min(budget.percentage, actual.percentage),
    clones: Math.min(budget.clones, actual.clones),
    lines: Math.min(budget.lines, actual.lines),
  };
}

const isMain = process.argv[1] && import.meta.url === new URL('file://' + process.argv[1].replace(/\\/g, '/')).href;
if (isMain) {
  try {
    execFileSync('node', ['node_modules/jscpd/run-jscpd.js', 'src', 'backend', '--reporters', 'json',
      '--output', 'tmp/jscpd-report', '--format', 'typescript,javascript,java', '--min-tokens', '70', '--silent'],
    { stdio: 'ignore', timeout: 300000 });
  } catch { /* jscpd пишет отчёт и без вывода; exit 1 бывает при найденных клонах */ }
  if (!fs.existsSync(REPORT_FILE)) {
    console.error('НЕЛЬЗЯ: нет отчёта jscpd (' + REPORT_FILE + ')');
    process.exit(2);
  }
  const actual = summarize(JSON.parse(fs.readFileSync(REPORT_FILE, 'utf8')));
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
    console.error('ДУБЛИРОВАНИЕ ВЫРОСЛО: ' + problems.join('; '));
    process.exit(1);
  }
  console.log('бюджет соблюдён');
}
