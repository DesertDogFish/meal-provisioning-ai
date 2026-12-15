#!/usr/bin/env node
/**
 * k2207: линт-гейт с бюджетами качества (ratchet).
 * node scripts/lint-budget.mjs            - проверить (exit 1 при превышении)
 * node scripts/lint-budget.mjs --update   - опустить бюджеты до факта (только вниз)
 *
 * k2230: маршрут вместо нормы обхода. Красный бюджет не поднимается и не обходится
 * `--no-verify`: превышение закрывается ДОЛГОМ под карточкой, с файлами и сроком.
 *   node scripts/lint-budget.mjs --debt k2230 --rule complexity --files src/a.ts --reason "…" [--until 2026-12-20]
 *   node scripts/lint-budget.mjs --clear k2230
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { boardPath } from './lib/board.mjs';

export const BUDGET_FILE = 'scripts/lint-budget.json';
export const DEBT_FILE = 'scripts/lint-budget-debt.json';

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

export const ESLINT_CONFIG = 'scripts/eslint.facts.config.mjs';

/**
 * Факт нарушений из вывода eslint.
 * k2445: пустой или битый отчёт - ошибка, а не нули: иначе гейт зеленеет, ничего не измерив.
 */
export function parseEslintReport(raw, rules) {
  const text = raw == null ? '' : String(raw);
  if (!text.trim()) throw new Error('eslint не вернул отчёт (пустой вывод) - факт не измерен');
  let report;
  try {
    report = JSON.parse(text);
  } catch {
    throw new Error('eslint вернул не JSON - факт не измерен');
  }
  if (!Array.isArray(report)) throw new Error('eslint вернул не массив отчёта - факт не измерен');
  if (!report.length) throw new Error('eslint не проверил ни одного файла (пустой отчёт) - факт не измерен');
  return collectCounts(report, rules);
}

/**
 * Измерение факта с явными причинами отказа: нет конфига / eslint не отработал / пустой вывод.
 * k2445: без этого отсутствующий конфиг факта (ESLINT_CONFIG) давал «все нули» = ложный зелёный.
 * k3013: конфиг факта - отслеживаемый scripts/eslint.facts.config.mjs, не tmp/ (в CI tmp/ нет).
 */
export function measureFacts({ rules, configPath = ESLINT_CONFIG, configExists = fs.existsSync, run } = {}) {
  if (!configExists(configPath)) throw new Error(`нет eslint-конфига ${configPath} - факт не измерен (это не «нарушений 0»)`);
  if (typeof run !== 'function') throw new Error('measureFacts: нет run - факт не измерен');
  let raw;
  try {
    raw = run();
  } catch (e) {
    // eslint выходит с кодом 1, когда нарушения есть: его JSON на stdout - валидный факт.
    if (!e || e.stdout == null || !String(e.stdout).trim()) {
      const detail = String((e && (e.stderr || e.message)) || e).trim().split('\n')[0];
      throw new Error('eslint не отработал' + (detail ? `: ${detail}` : '') + ' - факт не измерен', { cause: e });
    }
    raw = String(e.stdout);
  }
  return parseEslintReport(raw, rules);
}

/** Локальная дата YYYY-MM-DD: срок долга - календарный, UTC-срез сдвигал бы ночные записи. */
export function localDate(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/** Превышение по правилам: сколько сверх бюджета (бюджет не меняется). */
export function overages(actual = {}, budgets = {}) {
  const out = {};
  for (const [rule, limit] of Object.entries(budgets)) {
    const n = actual[rule] ?? 0;
    if (n > limit) out[rule] = n - limit;
  }
  return out;
}

/** Проверка одной записи долга: владелец, файлы, причина, срок. */
export function debtProblems(debt, { today = '', cardIds = null, fileExists = () => true } = {}) {
  if (!debt || typeof debt !== 'object') return ['запись не объект'];
  const problems = [];
  if (!debt.card) problems.push('нет карточки-владельца');
  else if (cardIds && !cardIds.has(String(debt.card))) problems.push(`карточки ${debt.card} нет на доске`);
  if (!debt.rule) problems.push('нет правила');
  if (!Array.isArray(debt.files) || !debt.files.length) problems.push('нет файлов');
  else for (const f of debt.files) if (!fileExists(String(f))) problems.push(`файла ${f} нет`);
  if (!debt.reason) problems.push('нет причины');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(debt.until || ''))) problems.push('нет срока until (YYYY-MM-DD)');
  else if (today && String(debt.until) < today) problems.push(`срок истёк (${debt.until})`);
  if (!(Number(debt.over) > 0)) problems.push('over должен быть > 0');
  return problems;
}

/**
 * Оценка бюджета с долгами: бюджет НЕ поднимается, долг только покрывает превышение.
 * Недействительный долг (просрочен, нет карточки/файлов) ничего не покрывает.
 */
export function evaluateBudget({ actual = {}, budgets = {}, debts = [], today = '', cardIds = null, fileExists = () => true } = {}) {
  const over = overages(actual, budgets);
  const covered = [];
  const invalid = [];
  const coveredByRule = {};
  for (const d of debts) {
    const problems = debtProblems(d, { today, cardIds, fileExists });
    if (problems.length) {
      invalid.push({ debt: d, problems });
      continue;
    }
    coveredByRule[d.rule] = (coveredByRule[d.rule] || 0) + Number(d.over);
    covered.push(d);
  }
  const uncovered = [];
  for (const [rule, n] of Object.entries(over)) {
    const left = n - (coveredByRule[rule] || 0);
    if (left > 0) uncovered.push(`${rule}: ${actual[rule]} > бюджета ${budgets[rule]} (долг не покрывает ${left})`);
  }
  return { over, uncovered, covered, invalid };
}

const isMain = process.argv[1] && import.meta.url === new URL('file://' + process.argv[1].replace(/\\/g, '/')).href;
if (isMain) {
  const budget = JSON.parse(fs.readFileSync(BUDGET_FILE, 'utf8'));
  const rules = Object.keys(budget.budgets);
  const eslint = ['node_modules/eslint/bin/eslint.js'];
  const eslintRules = rules.filter((r) => r !== 'todo-without-card');
  const args = [...eslint, '-c', ESLINT_CONFIG, 'src', '--format', 'json'];
  let actual;
  try {
    actual = measureFacts({
      rules: eslintRules,
      run: () => execFileSync('node', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }),
    });
  } catch (e) {
    console.error('ЛИНТ-ФАКТ НЕ ИЗМЕРЕН: ' + e.message);
    console.error('Это не «нарушений 0»: без отчёта eslint бюджет не с чем сравнить.');
    process.exit(2);
  }
  // TODO без ссылки на карточку считаем здесь, а не ESLint-правилом: встроенного правила
  // «TODO только с k-id» нет, а свой плагин - отдельный файл ради одного счётчика.
  // Счёт живёт рядом с бюджетом, под тем же гейтом и под теми же тестами.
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

  // --- k2230: долг под карточкой вместо --no-verify
  const arg = (n, d = '') => {
    const i = process.argv.indexOf('--' + n);
    return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d;
  };
  const today = localDate();
  const cardIds = (() => {
    try {
      return new Set(JSON.parse(fs.readFileSync(boardPath(), 'utf8')).cards.map((c) => c.id));
    } catch {
      return null; // нет доски - проверку владельца делает вызывающий слой
    }
  })();
  const readDebts = () => {
    try {
      const j = JSON.parse(fs.readFileSync(DEBT_FILE, 'utf8'));
      return Array.isArray(j.debts) ? j.debts : [];
    } catch {
      return [];
    }
  };
  const writeDebts = (debts) => fs.writeFileSync(DEBT_FILE, JSON.stringify({ note: 'Долг линт-бюджета под карточкой (k2230): бюджет не поднимается, долг покрывает превышение до срока.', debts }, null, 2) + '\n');

  if (process.argv.includes('--clear')) {
    const card = arg('card') || process.argv[process.argv.indexOf('--clear') + 1] || '';
    const kept = readDebts().filter((d) => d.card !== card);
    writeDebts(kept);
    console.log('долги по ' + (card || '?') + ' сняты');
    process.exit(0);
  }
  if (process.argv.includes('--debt')) {
    const card = arg('card') || process.argv[process.argv.indexOf('--debt') + 1] || '';
    const rule = arg('rule');
    const files = arg('files').split(',').map((s) => s.trim()).filter(Boolean);
    const reason = arg('reason');
    const d = new Date();
    d.setDate(d.getDate() + 14);
    const until = arg('until', d.toISOString().slice(0, 10));
    if (!card) { console.error('--debt требует карточку: --debt k2230'); process.exit(2); }
    if (cardIds && !cardIds.has(card)) { console.error(`карточки ${card} нет на доске - долг некому владеть`); process.exit(2); }
    if (!(rule in budget.budgets)) { console.error('--rule должна быть из бюджета: ' + rules.join(', ')); process.exit(2); }
    const missing = files.filter((f) => !fs.existsSync(f));
    if (!files.length || missing.length) { console.error('--files: укажи существующие файлы (нет: ' + (missing.join(', ') || 'ни одного') + ')'); process.exit(2); }
    if (!reason) { console.error('--reason обязателен: за что долг и когда снимут'); process.exit(2); }
    const over = Math.max(0, (actual[rule] ?? 0) - budget.budgets[rule]);
    if (!over) { console.log(`по ${rule} превышения нет (${actual[rule] ?? 0} <= ${budget.budgets[rule]}) - долг не нужен`); process.exit(0); }
    const debts = readDebts().filter((x) => !(x.card === card && x.rule === rule));
    debts.push({ card, rule, files, reason, until, over });
    writeDebts(debts);
    console.log(`долг записан: ${rule} +${over} под ${card} до ${until}`);
    process.exit(0);
  }

  // --- обычная проверка: превышение закрывается ТОЛЬКО долгом с владельцем
  const evaluated = evaluateBudget({ actual, budgets: budget.budgets, debts: readDebts(), today, cardIds, fileExists: (f) => fs.existsSync(f) });
  for (const x of evaluated.invalid) {
    console.warn(`долг недействителен (${x.debt?.rule || '?'} · ${x.debt?.card || '?'}): ${x.problems.join('; ')}`);
  }
  for (const debt of evaluated.covered) {
    console.warn(`долг ${debt.rule} +${debt.over} под ${debt.card} до ${debt.until}: ${debt.reason}`);
  }
  if (evaluated.uncovered.length) {
    console.error('ЛИНТ-БЮДЖЕТ ПРЕВЫШЕН:\n  ' + evaluated.uncovered.join('\n  '));
    console.error('Маршрут: бюджет не поднимать и --no-verify нормой не делать - записать долг под карточкой:');
    console.error('  node scripts/lint-budget.mjs --debt <k-id> --rule <правило> --files <файлы> --reason "…" [--until YYYY-MM-DD]');
    process.exit(1);
  }
  console.log('бюджет соблюдён (' + rules.length + ' правил' + (evaluated.covered.length ? ', долгов ' + evaluated.covered.length : '') + ')');
}
