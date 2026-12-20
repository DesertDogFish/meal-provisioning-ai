// k5916: инструменты конфигурации процесса на синтетическом временном репозитории (без путей проекта).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';

import { DatabaseSync } from 'node:sqlite';

import { DEFAULT_CONFIG } from '../config/defaults.mjs';
import { openStore } from '../store/index.mjs';
import { ConfigToolError, ERROR_CODES, createConfigTools } from './config.mjs';

const dirs = [];
const stores = [];

function temp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orchestrator-process-config-'));
  dirs.push(dir);
  return dir;
}

function writeJson(root, file, value) {
  const full = path.join(root, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, JSON.stringify(value, null, 2) + '\n', 'utf8');
}

function openMemory() {
  const store = openStore({ file: ':memory:' });
  stores.push(store);
  return store;
}

function makeTools(store, root, actor = 'lead', agent = null) {
  return createConfigTools({ store, root, actor, agent, rulesVersion: 'test-rules-1' });
}

function codeOf(run) {
  try {
    run();
  } catch (error) {
    return error instanceof ConfigToolError ? error.code : error.name;
  }
  return null;
}

const eventsOf = (store, kind) => store.events.list({ kind, limit: 100 });

afterEach(() => {
  while (stores.length) stores.pop().close();
  while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true });
});

describe('config_show', () => {
  it('без объявленных ключей отдаёт дефолты пакета с источником defaults', () => {
    const root = temp();
    const store = openMemory();
    const result = makeTools(store, root).configShow();

    assert.equal(result.ok, true);
    assert.deepEqual(result.config, DEFAULT_CONFIG);
    assert.deepEqual(result.declared, {});
    assert.deepEqual(result.problems, []);
    assert.ok(result.keys.length > 0);
    assert.ok(result.keys.every((entry) => entry.source === 'defaults'));
    assert.equal(result.keys.find((entry) => entry.key === 'pool.branch').value, DEFAULT_CONFIG.pool.branch);
    assert.deepEqual(
      Object.values(result.sources),
      Object.values(result.sources).map(() => 'defaults'),
    );
  });

  it('объявленные ключи store перекрывают дефолты и помечены источником store', () => {
    const root = temp();
    const store = openMemory();
    store.settings.set('pool.branch', 'dev');
    store.settings.set('pool.models', [{ model: 'p/m', count: 2 }]);
    store.settings.set('workers.reviewWipLimit', 3);
    const result = makeTools(store, root).configShow();

    assert.equal(result.config.pool.branch, 'dev');
    assert.deepEqual(result.declared.pool, { branch: 'dev', models: [{ model: 'p/m', count: 2 }] });
    assert.equal(result.config.workers.reviewWipLimit, 3);
    assert.equal(result.config.workers.processWipLimit, DEFAULT_CONFIG.workers.processWipLimit);
    const byKey = new Map(result.keys.map((entry) => [entry.key, entry]));
    assert.equal(byKey.get('pool.branch').source, 'store');
    assert.equal(byKey.get('pool.models').source, 'store');
    assert.equal(byKey.get('pool.reviewMinPriority').source, 'defaults');
    assert.equal(result.sources.pool, 'store');
    assert.equal(result.sources.workers, 'store');
    assert.equal(result.sources.gates, 'defaults');
  });

  it('чужие ключи store и пути журналов в процессный конфиг не попадают', () => {
    const root = temp();
    const store = openMemory();
    store.settings.set('board.mode', 'release');
    store.settings.set('journals.metrics', 'tasks/metrics-log.md');
    const result = makeTools(store, root).configShow();

    assert.equal('journals' in result.declared, false);
    assert.equal('journals' in result.config, false);
    assert.equal(JSON.stringify(result).includes('tasks/metrics-log.md'), false);
    assert.equal(result.keys.some((entry) => entry.key === 'board.mode'), false);
  });

  it('невалидное значение в store видно в problems с путём store:', () => {
    const root = temp();
    const file = path.join(root, '.dsh', 'orchestrator.db');
    const seed = openStore({ file });
    try {
      seed.settings.set('pool.branch', 'dev');
    } finally {
      seed.close();
    }
    const db = new DatabaseSync(file);
    try {
      db.prepare('UPDATE settings SET value_json = ? WHERE key = ?').run(JSON.stringify(42), 'pool.branch');
    } finally {
      db.close();
    }
    const store = openStore({ file });
    stores.push(store);
    const result = makeTools(store, root).configShow();
    assert.deepEqual(result.problems.map((problem) => problem.path), ['store:pool.branch']);
    assert.equal(result.declared.pool.branch, 42);
  });
});

describe('config_import', () => {
  const source = {
    pool: { branch: 'dev', reviewMinPriority: 'high' },
    workers: { reviewWipLimit: 3 },
    gates: { unpushedMainMinutes: 0 },
  };

  it('dry-run по умолчанию: план есть, store и журнал событий не меняются', () => {
    const root = temp();
    writeJson(root, 'in/process.json', source);
    const store = openMemory();
    const result = makeTools(store, root).configImport({ from: 'in/process.json' });

    assert.equal(result.ok, true);
    assert.equal(result.dryRun, true);
    assert.equal(result.confirmRequired, true);
    assert.equal(result.changed, false);
    assert.deepEqual(result.applied.map((change) => change.key).sort(), ['gates.unpushedMainMinutes', 'pool.branch', 'pool.reviewMinPriority', 'workers.reviewWipLimit']);
    assert.ok(result.applied.every((change) => change.old === null));
    assert.deepEqual(result.unchanged, []);
    assert.deepEqual(result.eventIds, []);
    assert.equal(store.settings.has('pool.branch'), false);
    assert.equal(store.settings.get('gates.unpushedMainMinutes', null), null);
    assert.deepEqual(eventsOf(store, 'settings_change'), []);
  });

  it('confirm:true пишет ключи одной транзакцией и событие settings_change на каждый', () => {
    const root = temp();
    writeJson(root, 'in/process.json', source);
    const store = openMemory();
    const result = makeTools(store, root).configImport({ from: 'in/process.json', confirm: true });

    assert.equal(result.dryRun, false);
    assert.equal(result.confirmRequired, false);
    assert.equal(result.changed, true);
    assert.equal(result.keys, 4);
    assert.equal(result.applied.length, 4);
    assert.equal(result.eventIds.length, 4);
    assert.equal(store.settings.get('pool.branch'), 'dev');
    assert.equal(store.settings.get('workers.reviewWipLimit'), 3);
    assert.equal(store.settings.get('gates.unpushedMainMinutes'), 0);
    assert.equal(store.settings.get('pool.reviewMinPriority'), 'high');

    const events = eventsOf(store, 'settings_change');
    assert.equal(events.length, 4);
    for (const event of events) {
      assert.equal(event.actor, 'lead');
      assert.equal(event.rulesVersion, 'test-rules-1');
      assert.equal(event.payload.source, 'config_import');
      assert.equal(event.payload.ownerInstruction, null);
      assert.equal(event.payload.from, path.join(root, 'in', 'process.json'));
    }
    const branchEvent = events.find((event) => event.payload.key === 'pool.branch');
    assert.equal(branchEvent.payload.old, null);
    assert.equal(branchEvent.payload.new, 'dev');
  });

  it('повтор идемпотентен: применяет только изменившиеся ключи и не плодит события', () => {
    const root = temp();
    writeJson(root, 'in/process.json', source);
    const store = openMemory();
    const tools = makeTools(store, root);
    tools.configImport({ from: 'in/process.json', confirm: true });
    assert.equal(eventsOf(store, 'settings_change').length, 4);

    const again = tools.configImport({ from: 'in/process.json', confirm: true });
    assert.equal(again.changed, false);
    assert.deepEqual(again.applied, []);
    assert.equal(again.unchanged.length, 4);
    assert.deepEqual(again.eventIds, []);
    assert.equal(eventsOf(store, 'settings_change').length, 4);

    const dryAfter = tools.configImport({ from: 'in/process.json' });
    assert.equal(dryAfter.dryRun, true);
    assert.deepEqual(dryAfter.applied, []);
    assert.equal(dryAfter.unchanged.length, 4);

    writeJson(root, 'in/process.json', { ...source, gates: { unpushedMainMinutes: 15 } });
    const updated = tools.configImport({ from: 'in/process.json', confirm: true });
    assert.equal(updated.changed, true);
    assert.deepEqual(updated.applied, [{ key: 'gates.unpushedMainMinutes', old: 0, new: 15 }]);
    assert.equal(updated.unchanged.length, 3);
    assert.equal(updated.eventIds.length, 1);
    assert.equal(eventsOf(store, 'settings_change').length, 5);
  });

  it('невалидный файл, отсутствующий файл и значение вне реестра отклоняются до записи', () => {
    const root = temp();
    const store = openMemory();
    const tools = makeTools(store, root);

    writeJson(root, 'in/bad-schema.json', { pool: { reviewMinPriority: 'urgent' } });
    assert.equal(codeOf(() => tools.configImport({ from: 'in/bad-schema.json', confirm: true })), ERROR_CODES.INVALID_CONFIG);
    assert.throws(
      () => tools.configImport({ from: 'in/bad-schema.json', confirm: true }),
      /pool\.reviewMinPriority/,
    );

    assert.equal(codeOf(() => tools.configImport({ from: 'in/missing.json' })), ERROR_CODES.INVALID_CONFIG);

    // Схема файла пропускает count без верхней границы, реестр store - нет: импорт отклоняется целиком.
    writeJson(root, 'in/bad-registry.json', { pool: { models: [{ model: 'p/m', count: 100 }] } });
    assert.equal(codeOf(() => tools.configImport({ from: 'in/bad-registry.json', confirm: true })), ERROR_CODES.INVALID_CONFIG);

    assert.equal(store.settings.has('pool.branch'), false);
    assert.equal(store.settings.has('pool.models'), false);
    assert.deepEqual(eventsOf(store, 'settings_change'), []);
  });

  it('аргументы: from обязателен и непустой, confirm булев', () => {
    const root = temp();
    const store = openMemory();
    const tools = makeTools(store, root);
    assert.throws(() => tools.configImport({}), TypeError);
    assert.throws(() => tools.configImport({ from: '  ' }), TypeError);
    assert.throws(() => tools.configImport({ from: 'in/x.json', confirm: 'yes' }), TypeError);
  });
});

describe('config_export', () => {
  function seeded() {
    const root = temp();
    const store = openMemory();
    store.settings.set('pool.branch', 'dev');
    store.settings.set('workers.reviewWipLimit', 4);
    store.settings.set('gates.unpushedMainMinutes', 15);
    store.settings.set('journals.metrics', 'tasks/metrics-log.md');
    store.settings.set('board.mode', 'release');
    return { root, store, tools: makeTools(store, root) };
  }

  it('без to возвращает объект процессных ключей и файл не пишет', () => {
    const { root, tools } = seeded();
    const result = tools.configExport();

    assert.equal(result.ok, true);
    assert.equal(result.target, null);
    assert.equal(result.dryRun, false);
    assert.equal(result.keys, 3);
    assert.deepEqual(result.config, {
      pool: { branch: 'dev' },
      workers: { reviewWipLimit: 4 },
      gates: { unpushedMainMinutes: 15 },
    });
    assert.equal(fs.existsSync(path.join(root, 'out')), false);
  });

  it('с to пишет UTF-8 JSON, dryRun:true файл не создаёт', () => {
    const { root, tools } = seeded();
    const dry = tools.configExport({ to: 'out/dry.json', dryRun: true });
    assert.equal(dry.dryRun, true);
    assert.equal(dry.target, path.join(root, 'out', 'dry.json'));
    assert.equal(fs.existsSync(path.join(root, 'out', 'dry.json')), false);

    const written = tools.configExport({ to: 'out/process.json' });
    assert.equal(written.target, path.join(root, 'out', 'process.json'));
    const text = fs.readFileSync(written.target, 'utf8');
    assert.match(text, /\n$/);
    const parsed = JSON.parse(text);
    assert.equal(parsed.pool.branch, 'dev');
    assert.equal(parsed.workers.reviewWipLimit, 4);
    assert.equal(parsed.gates.unpushedMainMinutes, 15);
    assert.equal('journals' in parsed, false);
    assert.equal(text.includes('tasks/metrics-log.md'), false);
  });
});

describe('права config_*', () => {
  it('агент получает CONFIG_FORBIDDEN на все три инструмента и ничего не пишет', () => {
    const root = temp();
    writeJson(root, 'in/process.json', { pool: { branch: 'dev' } });
    const store = openMemory();
    const tools = makeTools(store, root, 'agent', 'coder-1');

    assert.equal(codeOf(() => tools.configShow()), ERROR_CODES.CONFIG_FORBIDDEN);
    assert.equal(codeOf(() => tools.configExport({ to: 'out/x.json' })), ERROR_CODES.CONFIG_FORBIDDEN);
    assert.equal(codeOf(() => tools.configImport({ from: 'in/process.json', confirm: true })), ERROR_CODES.CONFIG_FORBIDDEN);
    assert.equal(store.settings.has('pool.branch'), false);
    assert.equal(fs.existsSync(path.join(root, 'out')), false);
    assert.deepEqual(eventsOf(store, 'settings_change'), []);
  });

  it('system тоже не меняет конфигурацию процесса', () => {
    const root = temp();
    const store = openMemory();
    const tools = makeTools(store, root, 'system');
    assert.equal(codeOf(() => tools.configShow()), ERROR_CODES.CONFIG_FORBIDDEN);
  });

  it('оркестратор при automation.leadCanChangeSettings=false получает отказ', () => {
    const root = temp();
    writeJson(root, 'in/process.json', { pool: { branch: 'dev' } });
    const store = openMemory();
    store.settings.set('automation.leadCanChangeSettings', false);
    const tools = makeTools(store, root, 'lead');

    assert.equal(codeOf(() => tools.configShow()), ERROR_CODES.CONFIG_FORBIDDEN);
    assert.equal(codeOf(() => tools.configExport()), ERROR_CODES.CONFIG_FORBIDDEN);
    assert.equal(codeOf(() => tools.configImport({ from: 'in/process.json', confirm: true })), ERROR_CODES.CONFIG_FORBIDDEN);
    assert.equal(store.settings.has('pool.branch'), false);
    assert.deepEqual(eventsOf(store, 'settings_change'), []);
  });

  it('владелец может всё даже при выключенном свитче оркестратора', () => {
    const root = temp();
    writeJson(root, 'in/process.json', { pool: { branch: 'dev' } });
    const store = openMemory();
    store.settings.set('automation.leadCanChangeSettings', false);
    const tools = makeTools(store, root, 'user');

    assert.equal(tools.configShow().ok, true);
    assert.equal(tools.configImport({ from: 'in/process.json', confirm: true }).changed, true);
    assert.equal(tools.configExport().config.pool.branch, 'dev');
    assert.equal(store.settings.get('pool.branch'), 'dev');
    assert.equal(eventsOf(store, 'settings_change')[0].actor, 'user');
  });
});

describe('k5949: ручка «без обходов» и config_import', () => {
  it('выключить ручку импортом конфига может только владелец', () => {
    const root = temp();
    writeJson(root, 'in/process.json', { gates: { forbidBypass: false } });
    const store = openMemory();
    store.settings.set('gates.forbidBypass', true);

    assert.equal(
      codeOf(() => makeTools(store, root, 'lead').configImport({ from: 'in/process.json', confirm: true })),
      ERROR_CODES.CONFIG_FORBIDDEN,
    );
    assert.equal(store.settings.get('gates.forbidBypass'), true);
    assert.deepEqual(eventsOf(store, 'settings_change'), []);

    const owner = makeTools(store, root, 'user').configImport({ from: 'in/process.json', confirm: true });
    assert.equal(owner.changed, true);
    assert.equal(store.settings.get('gates.forbidBypass'), false);
  });
});
