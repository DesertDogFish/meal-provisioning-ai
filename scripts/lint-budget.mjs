#!/usr/bin/env node
/**
 * k2207: линт-гейт с бюджетами качества (ratchet).
 * node scripts/lint-budget.mjs            - проверить (exit 1 при превышении)
 * node scripts/lint-budget.mjs --update   - опустить бюджеты до факта (только вниз)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

export const BUDGET_FILE = 'scripts/lint-budget.json';

/** Сравнение факта с бюджетом: превышение = проблема (бюджет можно только уменьшать). */
export function compareBudgets(actual, budgets) {
  const over = [];
  for (const [rule, limit] of Object.entries(budgets)) {
    const n = actual[rule] ?? 0;
    if (n > limit) over.push(`${rule}: ${n} > бюджета ${limit}`);
  }
  return over;
}

/** Новый бюджет после факта: опускаемся до факта, но никогда не поднимаем. */
export function ratchet(actual, budgets) {
  const next = { ...budgets };
  for (const [rule, limit] of Object.entries(budgets)) next[rule] = Math.min(limit, actual[rule] ?? 0);
  return next;
}

/** Факт по правилам из JSON-вывода eslint. */
export function collectCounts(report, rules) {
  const counts = Object.fromEntries(rules.map((r) => [r, 0]));
  for (const file of report) for (const m of file.messages || []) if (m.ruleId in counts) counts[m.ruleId] += 1;
  return counts;
}

const isMain = process.argv[1] && import.meta.url === new URL('file://' + process.argv[1].replace(/\\/g, '/')).href;
if (isMain) {
  const budget = JSON.parse(fs.readFileSync(BUDGET_FILE, 'utf8'));
  const rules = Object.keys(budget.budgets);
  const eslint = ['node_modules/eslint/bin/eslint.js'];
  const eslintRules = rules.filter((r) => r !== 'todo-without-card');
  const args = [...eslint, '-c', 'tmp/eslint.facts.config.mjs', 'src', '--format', 'json'];
  let raw;
  try {
    raw = execFileSync('node', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  } catch (e) {
    raw = String(e.stdout || '[]');
  }
  const actual = collectCounts(JSON.parse(raw), eslintRules);
  // TODO без ссылки на карточку считаем здесь, а не ESLint-правилом: встроенного правила
  // «TODO только с k-id» нет, а свой плагин - отдельный файл ради одного счётчика.
  // Счёт живёт рядом с бюджетом, под тем же гейтом и тестами.
  let todoWithoutCard = 0;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = dir + '/' + entry.name;
      if (entry.isDirectory()) walk(p);
      else if (/\.(ts|tsx|mjs)$/.test(entry.name)) {
        for (const line of fs.readFileSync(p, 'utf8').split('\n')) if (line.includes('TODO') && !/k\d{3,}/.test(line)) todoWithoutCard += 1;
      }
    }
  };
  walk('src');
  actual['todo-without-card'] = todoWithoutCard;
  console.log('факт: ' + JSON.stringify(actual));
  if (process.argv.includes('--update')) {
    const next = ratchet(actual, budget.budgets);
    fs.writeFileSync(BUDGET_FILE, JSON.stringify({ ...budget, budgets: next }, null, 2) + '\n');
    console.log('бюджет опущен: ' + JSON.stringify(next));
    process.exit(0);
  }
  const over = compareBudgets(actual, budget.budgets);
  if (over.length) {
    console.error('ЛИНТ-БЮДЖЕТ ПРЕВЫШЕН:\n  ' + over.join('\n  '));
    process.exit(1);
  }
  console.log('бюджет соблюдён (' + rules.length + ' правил)');
}
