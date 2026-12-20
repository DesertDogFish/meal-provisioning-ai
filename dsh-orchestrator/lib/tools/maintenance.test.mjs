// Инструменты обслуживания хранилища: снимок, восстановление копии и ретенция на временном store.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { MaintenanceToolError, createMaintenanceTools } from './maintenance.mjs';

const DAY_MS = 86400000;

const isCode = (code) => (error) => error instanceof MaintenanceToolError && error.code === code;

let dir;
let store;
let tools;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maintenance-tools-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  tools = createMaintenanceTools({ store, root: dir });
});

afterEach(() => {
  store?.close();
  store = null;
  tools = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

/** Число событий в файле БД: читается отдельным read-only соединением, store не участвует. */
function countEvents(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return Number(db.prepare('SELECT COUNT(*) AS n FROM events').get().n);
  } finally {
    db.close();
  }
}

const asUser = () => createMaintenanceTools({ store, actor: 'user', root: dir });

describe('backup_create', () => {
  it('снимает читаемую копию в .dsh/backups и возвращает её размер', () => {
    store.events.append({ kind: 'tick', actor: 'system' });
    store.events.append({ kind: 'tick', actor: 'system' });

    const result = tools.backupCreate();

    assert.equal(result.ok, true);
    assert.equal(path.dirname(result.path), path.join(dir, 'backups'));
    assert.match(path.basename(result.path), /^\d{4}-\d{2}-\d{2}T[\d-]+Z\.db$/);
    assert.equal(result.sizeBytes, fs.statSync(result.path).size);
    assert.ok(result.sizeBytes > 0);
    assert.equal(countEvents(result.path), 2);
  });

  it('второй снимок не затирает первый', () => {
    const first = tools.backupCreate();
    const second = tools.backupCreate();

    assert.notEqual(first.path, second.path);
    assert.equal(fs.existsSync(first.path), true);
    assert.equal(fs.existsSync(second.path), true);
  });
});

describe('backup_restore', () => {
  it('без confirm - CONFIRM_REQUIRED, target не создан', () => {
    const backup = tools.backupCreate();
    const target = path.join(dir, 'restored.db');

    assert.throws(() => asUser().backupRestore({ file: backup.path, target }), isCode('CONFIRM_REQUIRED'));
    assert.equal(fs.existsSync(target), false);
  });

  it('не владельцу - FORBIDDEN, даже с confirm и target', () => {
    const backup = tools.backupCreate();

    assert.throws(
      () => tools.backupRestore({ file: backup.path, confirm: true, target: path.join(dir, 'copy.db') }),
      isCode('FORBIDDEN'),
    );
  });

  it('нет копии - BACKUP_NOT_FOUND', () => {
    assert.throws(
      () => asUser().backupRestore({ file: 'missing.db', confirm: true, target: path.join(dir, 'copy.db') }),
      isCode('BACKUP_NOT_FOUND'),
    );
  });

  it('при открытом store без target - CONFIG, с target - копия в target', () => {
    store.events.append({ kind: 'tick', actor: 'system' });
    const backup = tools.backupCreate();
    const user = asUser();

    assert.throws(() => user.backupRestore({ file: backup.path, confirm: true }), isCode('CONFIG'));

    const target = path.join(dir, 'restored', 'copy.db');
    const result = user.backupRestore({ file: backup.path, confirm: true, target });

    assert.equal(result.ok, true);
    assert.equal(result.restored, true);
    assert.equal(result.target, target);
    assert.equal(countEvents(target), countEvents(backup.path));
  });

  it('target = файл открытого store - CONFIG', () => {
    const backup = tools.backupCreate();

    assert.throws(
      () => asUser().backupRestore({ file: backup.path, confirm: true, target: store.file }),
      isCode('CONFIG'),
    );
  });

  it('file обязателен - INVALID_ARGUMENT', () => {
    assert.throws(() => asUser().backupRestore({ confirm: true }), isCode('INVALID_ARGUMENT'));
    assert.throws(() => asUser().backupRestore('file.db'), isCode('INVALID_ARGUMENT'));
  });
});

describe('prune_run', () => {
  it('без confirm - CONFIRM_REQUIRED и ничего не удалено', () => {
    store.events.append({ kind: 'tick', ts: new Date(Date.now() - 2 * DAY_MS).toISOString(), actor: 'system' });

    assert.throws(() => tools.pruneRun(), isCode('CONFIRM_REQUIRED'));
    assert.equal(store.events.list({ afterId: 0 }).length, 1);
  });

  it('удаляет события старше storage.retentionDays и оставляет свежие', () => {
    store.settings.set('storage.retentionDays', 1);
    const stale = store.events.append({ kind: 'tick', ts: new Date(Date.now() - 2 * DAY_MS).toISOString(), actor: 'system' });
    const fresh = store.events.append({ kind: 'tick', actor: 'system' });

    const result = tools.pruneRun({ confirm: true });

    assert.equal(result.ok, true);
    assert.equal(result.days, 1);
    assert.equal(result.removedRows, 1);
    assert.equal(result.candidates, 1);
    assert.deepEqual(store.events.list({ afterId: 0 }).map((event) => event.id), [fresh.id]);
    assert.notEqual(fresh.id, stale.id);
  });

  it('retentionDays = 0 - хранить всё, удаления нет', () => {
    store.settings.set('storage.retentionDays', 0);
    store.events.append({ kind: 'tick', ts: new Date(Date.now() - 365 * DAY_MS).toISOString(), actor: 'system' });

    const result = tools.pruneRun({ confirm: true });

    assert.equal(result.skipped, true);
    assert.equal(store.events.list({ afterId: 0 }).length, 1);
  });

  it('аргументы не объектом - INVALID_ARGUMENT', () => {
    assert.throws(() => tools.pruneRun('yes'), isCode('INVALID_ARGUMENT'));
  });
});

describe('конфигурация', () => {
  it('без store - CONFIG, неизвестный актор или root - INVALID_ARGUMENT', () => {
    assert.throws(() => createMaintenanceTools({}), isCode('CONFIG'));
    assert.throws(() => createMaintenanceTools({ store, actor: 'chef' }), isCode('INVALID_ARGUMENT'));
    assert.throws(() => createMaintenanceTools({ store, root: 42 }), isCode('INVALID_ARGUMENT'));
  });
});

describe('backup_create: окно storage.backupKeep', () => {
  it('storage.backupKeep=1 оставляет только самый свежий снимок', () => {
    store.settings.set('storage.backupKeep', 1);
    const first = tools.backupCreate();
    const second = tools.backupCreate();
    assert.equal(second.keep, 1);
    assert.equal(fs.existsSync(first.path), false);
    assert.equal(fs.existsSync(second.path), true);
    assert.equal(fs.readdirSync(path.join(dir, 'backups')).filter((name) => name.endsWith('.db')).length, 1);
  });
});
