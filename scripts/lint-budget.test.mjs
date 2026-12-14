import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { ESLINT_CONFIG, collectCounts, compareBudgets, debtProblems, evaluateBudget, measureFacts, ratchet } from './lint-budget.mjs';

test('в пределах бюджета - проблем нет', () => {
  assert.deepEqual(compareBudgets({ complexity: 94, 'max-lines': 21 }, { complexity: 94, 'max-lines': 21 }), []);
});

test('превышение - проблема (красный кейс)', () => {
  const over = compareBudgets({ complexity: 95, 'max-lines': 21 }, { complexity: 94, 'max-lines': 21 });
  assert.equal(over.length, 1);
  assert.match(over[0], /complexity: 95 > бюджета 94/);
});

test('ratchet опускает к факту, но не поднимает', () => {
  assert.deepEqual(ratchet({ a: 3, b: 10 }, { a: 5, b: 10 }), { a: 3, b: 10 });
});

test('collectCounts считает только правила бюджета', () => {
  const report = [
    { messages: [{ ruleId: 'complexity' }, { ruleId: 'no-console' }, { ruleId: 'other' }] },
    { messages: [{ ruleId: 'complexity' }] },
  ];
  assert.deepEqual(collectCounts(report, ['complexity', 'no-console']), { complexity: 2, 'no-console': 1 });
});

// k2230: красный бюджет без владельца - не повод для --no-verify. Маршрут: долг под карточкой
// с файлами и сроком; бюджет при этом НЕ поднимается.
const TODAY = '2026-12-13';
const BUDGETS = { complexity: 94 };
const CARDS = new Set(['k2230']);
const exists = () => true;
const DEBT = { card: 'k2230', rule: 'complexity', files: ['src/a.ts'], reason: 'рефакторинг в k2230', until: '2026-12-20', over: 2 };

test('k2230: долг с владельцем покрывает превышение, бюджет не поднят', () => {
  const r = evaluateBudget({ actual: { complexity: 96 }, budgets: BUDGETS, debts: [DEBT], today: TODAY, cardIds: CARDS, fileExists: exists });
  assert.deepEqual(r.uncovered, []);
  assert.equal(r.covered.length, 1);
});

test('k2230: просроченный долг не покрывает', () => {
  const r = evaluateBudget({ actual: { complexity: 96 }, budgets: BUDGETS, debts: [{ ...DEBT, until: '2026-12-01' }], today: TODAY, cardIds: CARDS, fileExists: exists });
  assert.equal(r.uncovered.length, 1);
  assert.match(r.uncovered[0], /complexity/);
});

test('k2230: долг без карточки-владельца недействителен', () => {
  const problems = debtProblems({ ...DEBT, card: '' }, { today: TODAY, cardIds: CARDS, fileExists: exists });
  assert.match(problems.join(' '), /карточки-владельца/);
});

test('k2230: карточки долга нет на доске - недействителен', () => {
  const problems = debtProblems(DEBT, { today: TODAY, cardIds: new Set(['k1']), fileExists: exists });
  assert.match(problems.join(' '), /нет на доске/);
});

test('k2230: долг без файлов и причины недействителен', () => {
  const problems = debtProblems({ ...DEBT, files: [], reason: '' }, { today: TODAY, cardIds: CARDS, fileExists: exists });
  assert.match(problems.join(' '), /нет файлов/);
  assert.match(problems.join(' '), /нет причины/);
});

test('k2230: долг по другому правилу не покрывает превышение', () => {
  const r = evaluateBudget({ actual: { complexity: 96 }, budgets: BUDGETS, debts: [{ ...DEBT, rule: 'max-lines' }], today: TODAY, cardIds: CARDS, fileExists: exists });
  assert.equal(r.uncovered.length, 1);
});

test('k2230: долг меньше превышения - остаток не покрыт', () => {
  const r = evaluateBudget({ actual: { complexity: 96 }, budgets: BUDGETS, debts: [{ ...DEBT, over: 1 }], today: TODAY, cardIds: CARDS, fileExists: exists });
  assert.equal(r.uncovered.length, 1);
  assert.match(r.uncovered[0], /не покрывает 1/);
});

// k2445: отсутствующий eslint-конфиг/пустой отчёт не должен выглядеть как «нарушений 0».
// Причина отказа проверяется на том же шве measureFacts, что использует CLI.
const HAS_CONFIG = () => true;
const NO_CONFIG = () => false;

test('k2445: нет eslint-конфига - ошибка с причиной, а не нули', () => {
  assert.throws(
    () => measureFacts({ rules: ['complexity'], configExists: NO_CONFIG, run: () => '[]' }),
    /нет eslint-конфига/
  );
});

test('k2445: eslint упал без отчёта - ошибка, а не нули', () => {
  assert.throws(
    () => measureFacts({ rules: ['complexity'], configExists: HAS_CONFIG, run: () => { throw new Error('boom'); } }),
    /eslint не отработал/
  );
});

test('k2445: пустой вывод eslint - ошибка, а не нули', () => {
  assert.throws(
    () => measureFacts({ rules: ['complexity'], configExists: HAS_CONFIG, run: () => '' }),
    /пустой вывод/
  );
});

test('k2445: пустой отчёт eslint [] - ошибка, а не нули', () => {
  assert.throws(
    () => measureFacts({ rules: ['complexity'], configExists: HAS_CONFIG, run: () => '[]' }),
    /пустой отчёт/
  );
});

test('k2445: битый JSON - ошибка, а не нули', () => {
  assert.throws(
    () => measureFacts({ rules: ['complexity'], configExists: HAS_CONFIG, run: () => 'not json' }),
    /не JSON/
  );
});

test('k2445: eslint вышел с кодом 1, но дал JSON-отчёт - факт считается', () => {
  const fail = Object.assign(new Error('exit 1'), { stdout: JSON.stringify([{ messages: [{ ruleId: 'complexity' }] }]) });
  assert.deepEqual(
    measureFacts({ rules: ['complexity'], configExists: HAS_CONFIG, run: () => { throw fail; } }),
    { complexity: 1 }
  );
});

// k3013: конфиг факта обязан жить в отслеживаемом месте, а не в tmp/ (.gitignore:
// в чистом чекауте CI tmp-файла нет, и шаг Lint budget краснел «факт не измерен»).
test('k3013: ESLINT_CONFIG - существующий конфиг вне tmp/', () => {
  assert.ok(fs.existsSync(ESLINT_CONFIG), `${ESLINT_CONFIG} должен существовать в чекауте`);
  assert.doesNotMatch(ESLINT_CONFIG, /(^|[\\/])tmp[\\/]/);
});
