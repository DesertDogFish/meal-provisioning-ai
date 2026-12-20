// k5977: раскладка путей - свои модули бандла и продуктовые только по настройке.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  bundleArgs, bundleCommand, bundleModule, productCommand, productCoverageInclude, productMigrationPath,
  productMoneyPaths, productPrePush, productProjectName, productRulePaths, productScript, productScriptsDir,
  productSkillsDir, productSourcePrefixes, productTestCommands, productTypecheckInclude,
} from './runtime-paths.mjs';

test('bundleModule: путь модуля пакета, префикс lib и .mjs не дублируются', () => {
  const file = bundleModule('cli/kanban');
  assert.match(file, /lib[\\/]cli[\\/]kanban\.mjs$/);
  assert.ok(fs.existsSync(file));
  assert.equal(bundleModule('lib/cli/card.mjs'), bundleModule('cli/card'));
});

test('bundleArgs/bundleCommand: первый элемент - существующий модуль, аргументы строками', () => {
  const args = bundleArgs('cli/card', ['start', 'k1', 2]);
  assert.ok(fs.existsSync(args[0]));
  assert.deepEqual(args.slice(1), ['start', 'k1', '2']);
  assert.match(bundleCommand('cli/card', ['start', 'k1']), /^node ".*card\.mjs" start k1$/);
});

test('productScriptsDir: пустая настройка - изоляция, продуктовых вызовов нет', () => {
  const settings = { scriptsDir: '' };
  assert.equal(productScriptsDir({ settings }), '');
  assert.equal(productScript('guard', { settings }), null);
  assert.equal(productCommand('guard', { settings }), '');
});

test('productScript/productCommand: настроенный каталог и существующий файл', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'k5977-'));
  fs.writeFileSync(path.join(root, 'gate.mjs'), 'export const x = 1;\n');
  const settings = { scriptsDir: '.' };
  assert.equal(productScript('gate', { root, settings }), path.join(root, 'gate.mjs'));
  assert.equal(productScript('missing', { root, settings }), null);
  assert.equal(productCommand('gate', { root, settings }), 'node gate.mjs');
});

test('productPrePush: только имена из настройки, пустые и мусор отброшены', () => {
  assert.deepEqual(productPrePush({ settings: { prePush: ['a', '', 3] } }), ['a', '3']);
  assert.deepEqual(productPrePush({ settings: {} }), []);
});

test('k5980: product.* из снимка настроек; пустое значение отключает проверку', () => {
  const settings = {
    projectName: ' app ',
    sourcePrefixes: ['src/', ' backend ', ''],
    moneyPaths: ['src/money.ts'],
    rulePaths: ['scripts/rules.mjs'],
    migrationPath: 'db/migration/',
    testCommands: [{ side: 'web', prefixes: ['src/'], command: 'npm test', parser: 'vitest' }, null],
    typecheckInclude: ['src/**/*.ts'],
    coverageInclude: ['vitest.config.ts'],
  };
  assert.equal(productProjectName({ settings }), 'app');
  assert.deepEqual(productSourcePrefixes({ settings }), ['src/', 'backend']);
  assert.deepEqual(productMoneyPaths({ settings }), ['src/money.ts']);
  assert.deepEqual(productRulePaths({ settings }), ['scripts/rules.mjs']);
  assert.equal(productMigrationPath({ settings }), 'db/migration/');
  assert.deepEqual(productTestCommands({ settings }), [
    { side: 'web', prefixes: ['src/'], command: 'npm test', parser: 'vitest' },
  ]);
  assert.deepEqual(productTypecheckInclude({ settings }), ['src/**/*.ts']);
  assert.deepEqual(productCoverageInclude({ settings }), ['vitest.config.ts']);
});

test('k5980: пустой снимок product - пустые списки и имя', () => {
  const empty = { settings: {} };
  assert.equal(productProjectName(empty), '');
  assert.deepEqual(productSourcePrefixes(empty), []);
  assert.deepEqual(productMoneyPaths(empty), []);
  assert.deepEqual(productRulePaths(empty), []);
  assert.equal(productMigrationPath(empty), '');
  assert.deepEqual(productTestCommands(empty), []);
  assert.deepEqual(productTypecheckInclude(empty), []);
  assert.deepEqual(productCoverageInclude(empty), []);
});

test('k5980: читатель store отдаёт значения, а недостающие - дефолты пакета', () => {
  const values = { 'product.projectName': 'app', 'product.sourcePrefixes': ['lib/'] };
  const reader = { get: (key, fallback) => (key in values ? values[key] : fallback) };
  assert.equal(productProjectName({ settings: reader }), 'app');
  assert.deepEqual(productSourcePrefixes({ settings: reader }), ['lib/']);
  assert.deepEqual(productMoneyPaths({ settings: reader }), []);
  assert.equal(productSkillsDir({ settings: reader }), 'skills');
});
