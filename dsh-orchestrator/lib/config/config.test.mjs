// k5877: настройки процесса - в store; scripts/process-config.json - только импорт/экспорт.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';

import { DatabaseSync } from 'node:sqlite';

import { withProjectRoot } from '../project-root.mjs';
import { openStore } from '../store/index.mjs';
import { DEFAULT_CONFIG } from './defaults.mjs';
import {
  PROCESS_CONFIG_FILE, configFromSettings, exportProjectConfig, importProjectConfig,
  loadProjectConfig, settingsFromConfig, validateConfig,
} from './index.mjs';

const dirs = [];

function temp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orchestrator-config-'));
  dirs.push(dir);
  return dir;
}
function write(root, file, value) {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), JSON.stringify(value, null, 2), 'utf8');
}
const read = (root, file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));

/** Store проекта в temp и наполнение через settings.set (то же, что делает импорт). */
function storeAt(root) {
  return openStore({ file: path.join(root, '.dsh', 'orchestrator.db') });
}

afterEach(() => {
  while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true });
});

describe('lib/config: store - единственный рантайм-источник', () => {
  it('без store режим работает на дефолтах пакета', () => {
    const loaded = loadProjectConfig({ root: temp() });
    assert.deepEqual(loaded.config, DEFAULT_CONFIG);
    assert.deepEqual(loaded.declared, {});
    assert.deepEqual(loaded.problems, []);
    assert.equal(loaded.store, false);
  });

  it('файл process-config рантаймом не читается', () => {
    const root = temp();
    write(root, PROCESS_CONFIG_FILE, { pool: { branch: 'dev' }, workers: { reviewWipLimit: 3 } });
    const loaded = loadProjectConfig({ root });
    assert.equal(loaded.store, false);
    assert.deepEqual(loaded.declared, {});
    assert.equal(loaded.config.pool.branch, DEFAULT_CONFIG.pool.branch);
  });

  it('настройки из store собираются в секции процесса, дефолты дополняют пустые', () => {
    const root = temp();
    const store = storeAt(root);
    try {
      store.settings.set('pool.branch', 'dev');
      store.settings.set('pool.deliverySince', '2026-12-16');
      store.settings.set('workers.reviewWipLimit', 3);
      store.settings.set('gates.unpushedMainMinutes', 45);
      store.settings.set('liteWork.enabled', true);
      store.settings.set('ownerApprovals.enabled', false);
    } finally {
      store.close();
    }
    const loaded = loadProjectConfig({ root });
    assert.equal(loaded.store, true);
    assert.equal(loaded.config.pool.branch, 'dev');
    assert.equal(loaded.config.pool.deliverySince, '2026-12-16');
    assert.equal(loaded.config.workers.reviewWipLimit, 3);
    assert.equal(loaded.config.workers.processWipLimit, DEFAULT_CONFIG.workers.processWipLimit);
    assert.equal(loaded.config.gates.unpushedMainMinutes, 45);
    assert.equal(loaded.config.liteWork.enabled, true);
    assert.equal(loaded.config.ownerApprovals.enabled, false);
  });

  it('review.wipLimit - алиас workers.reviewWipLimit, пока новый ключ не задан', () => {
    const root = temp();
    const store = storeAt(root);
    try { store.settings.set('review.wipLimit', 4); } finally { store.close(); }
    assert.equal(loadProjectConfig({ root }).config.workers.reviewWipLimit, 4);
  });

  it('невалидное значение store видно в problems, а не роняет чтение', () => {
    const root = temp();
    const store = storeAt(root);
    store.settings.set('pool.branch', 'dev');
    store.close();
    // Обход реестра: старая БД могла сохранить что угодно, читатель обязан пережить.
    const db = new DatabaseSync(path.join(root, '.dsh', 'orchestrator.db'));
    try {
      db.prepare('UPDATE settings SET value_json = ? WHERE key = ?').run(JSON.stringify(42), 'pool.branch');
    } finally { db.close(); }
    const loaded = loadProjectConfig({ root });
    assert.equal(loaded.store, true);
    assert.deepEqual(loaded.problems.map((p) => p.path), ['store:pool.branch']);
    assert.equal(loaded.declared.pool.branch, 42);
  });

  it('инструмент и CLI видят одно: явный root и текущий корень проекта дают один store', () => {
    const root = temp();
    const store = storeAt(root);
    try {
      store.settings.set('pool.branch', 'dev');
      store.settings.set('workers.reviewWipLimit', 3);
      store.settings.set('gates.unpushedMainMinutes', 45);
    } finally { store.close(); }
    const explicit = loadProjectConfig({ root });
    const viaCurrent = withProjectRoot(root, () => loadProjectConfig());
    assert.deepEqual(viaCurrent.declared, explicit.declared);
    assert.deepEqual(viaCurrent.config, explicit.config);
    assert.equal(viaCurrent.storeFile, explicit.storeFile);
  });

  it('configFromSettings и settingsFromConfig - обратные друг другу', () => {
    const settings = {
      'pool.branch': 'dev', 'workers.reviewWipLimit': 2, 'gates.unpushedMainMinutes': 10,
      'liteWork.maxFiles': 5, 'ownerApprovals.quote': 'разрешаю',
    };
    assert.deepEqual(settingsFromConfig(configFromSettings(settings)), settings);
  });
});

describe('lib/config: импорт и экспорт файла процесса', () => {
  it('импорт переносит файл в store и идемпотентен', () => {
    const root = temp();
    write(root, PROCESS_CONFIG_FILE, {
      pool: { branch: 'dev', deliverySince: '2026-12-16', reviewMinPriority: 'high' },
      workers: { processWipLimit: 4, reviewWipLimit: 3, reviewFirst: true },
      gates: { unpushedMainMinutes: 30 },
      liteWork: { enabled: true, maxFiles: 6, maxLines: 400 },
      agents: { maxSessionMinutes: 60 },
      ownerApprovals: { enabled: false, by: 'owner', since: null, quote: '', maxAgeHours: 24 },
    });
    const first = importProjectConfig({ root });
    assert.equal(first.ok, true);
    assert.ok(first.applied.length > 0);
    assert.equal(first.unchanged.length, 0);
    const second = importProjectConfig({ root });
    assert.equal(second.ok, true);
    assert.equal(second.applied.length, 0);
    assert.equal(second.unchanged.length, first.keys);
    const loaded = loadProjectConfig({ root });
    assert.equal(loaded.config.pool.branch, 'dev');
    assert.equal(loaded.config.workers.processWipLimit, 4);
    assert.equal(loaded.config.gates.unpushedMainMinutes, 30);
    assert.equal(loaded.config.liteWork.maxFiles, 6);
  });

  it('dry-run ничего не пишет, невалидный файл отклоняется до store', () => {
    const root = temp();
    write(root, PROCESS_CONFIG_FILE, { pool: { branch: 'dev' } });
    const dry = importProjectConfig({ root, dryRun: true });
    assert.equal(dry.ok, true);
    assert.equal(dry.applied.length, 1);
    assert.equal(fs.existsSync(path.join(root, '.dsh', 'orchestrator.db')), false);

    write(root, PROCESS_CONFIG_FILE, { pool: { reviewMinPriority: 'urgent' } });
    const bad = importProjectConfig({ root });
    assert.equal(bad.ok, false);
    assert.match(bad.message, /pool\.reviewMinPriority/);
    assert.equal(fs.existsSync(path.join(root, '.dsh', 'orchestrator.db')), false);
  });

  it('k5980: product.* идёт тем же путём импорта/экспорта, что остальные секции', () => {
    const root = temp();
    write(root, PROCESS_CONFIG_FILE, {
      product: {
        projectName: 'app',
        sourcePrefixes: ['src/'],
        moneyPaths: ['src/money.ts'],
        rulePaths: [],
        migrationPath: 'db/migration/',
        testCommands: [{ side: 'web', prefixes: ['src/'], command: 'npm test', parser: 'vitest' }],
        typecheckInclude: ['src/**/*.ts'],
        coverageInclude: ['vitest.config.ts'],
      },
    });
    assert.equal(importProjectConfig({ root }).ok, true);
    const loaded = loadProjectConfig({ root });
    assert.equal(loaded.config.product.projectName, 'app');
    assert.deepEqual(loaded.config.product.sourcePrefixes, ['src/']);
    assert.equal(loaded.config.product.testCommands[0].parser, 'vitest');
    const exported = exportProjectConfig({ root }).config;
    assert.deepEqual(exported.product.moneyPaths, ['src/money.ts']);
    assert.deepEqual(exported.product.rulePaths, []);
    assert.equal(exported.product.migrationPath, 'db/migration/');
  });

  it('k6022: autoIteration.* идёт тем же путём импорта/экспорта', () => {
    const root = temp();
    write(root, PROCESS_CONFIG_FILE, {
      autoIteration: { enabled: true, limit: 3, timeoutSec: 120, maxAttempts: 4, backoffSec: [10, 20] },
    });
    assert.equal(importProjectConfig({ root }).ok, true);
    const loaded = loadProjectConfig({ root });
    assert.equal(loaded.config.autoIteration.enabled, true);
    assert.equal(loaded.config.autoIteration.timeoutSec, 120);
    const exported = exportProjectConfig({ root }).config;
    assert.deepEqual(exported.autoIteration, { enabled: true, limit: 3, timeoutSec: 120, maxAttempts: 4, backoffSec: [10, 20] });
  });

  it('k6022: невалидный autoIteration.limit отклоняется схемой до записи', () => {
    const root = temp();
    write(root, PROCESS_CONFIG_FILE, { autoIteration: { limit: 0 } });
    const result = importProjectConfig({ root });
    assert.equal(result.ok, false);
    assert.match(result.message, /autoIteration\.limit/);
    assert.equal(fs.existsSync(path.join(root, '.dsh', 'orchestrator.db')), false);
  });

  it('k5980: невалидный product.testCommands отклоняется схемой до записи', () => {
    const root = temp();
    write(root, PROCESS_CONFIG_FILE, { product: { testCommands: [{ side: 'web', command: 'npm test' }] } });
    const result = importProjectConfig({ root });
    assert.equal(result.ok, false);
    assert.match(result.message, /product\.testCommands/);
    assert.equal(fs.existsSync(path.join(root, '.dsh', 'orchestrator.db')), false);
  });

  it('экспорт снимает store в файл процесса; метаданные файла не выдумываются', () => {
    const root = temp();
    write(root, PROCESS_CONFIG_FILE, {
      pool: { branch: 'dev', deliverySince: '2026-12-16' },
      workers: { reviewWipLimit: 3 },
      gates: { unpushedMainMinutes: 30 },
    });
    assert.equal(importProjectConfig({ root }).ok, true);
    const result = exportProjectConfig({ root, to: 'tmp/export.json' });
    assert.equal(result.ok, true);
    const exported = read(root, 'tmp/export.json');
    assert.equal(exported.pool.branch, 'dev');
    assert.equal(exported.pool.deliverySince, '2026-12-16');
    assert.equal(exported.workers.reviewWipLimit, 3);
    assert.equal(exported.gates.unpushedMainMinutes, 30);
  });
});
