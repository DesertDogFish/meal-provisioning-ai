// k4925: обслуживание хранилища (§6.6) - backup с окном 7, prune по времени и объёму с архивом,
// restore с обязательным confirm и проверкой копии, пороги из настроек и события O.2.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  ATTACHMENTS_INDEX_NAME, BACKUP_DB_NAME, BACKUP_KINDS, BackupError, DAY_MS, DEFAULT_STORAGE_LIMITS,
  ERROR_CODES, MIB, assertCopyIntegrity, backup, backupKeep, createSnapshot, prune, restore, storageLevel, storageLimits,
} from './backup.mjs';
import { BACKUP_KEEP, SCHEMA_VERSION } from '../../dsh-orchestrator/lib/store/db.mjs';
import { openStore } from '../../dsh-orchestrator/lib/store/index.mjs';

const NOW = new Date('2026-12-18T12:00:00.000Z');
const daysAgo = (days) => new Date(NOW.getTime() - days * DAY_MS).toISOString();
const plusMin = (min) => new Date(NOW.getTime() + min * 60000);

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
  store.columns.save({ id: 'in_progress', title: 'In Progress', position: 2 });
});

afterEach(() => {
  store?.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  store = null;
});

const backupsRoot = () => path.join(dir, 'backups'); // БД в dir/, значит обслуживающие каталоги рядом: dir/backups, dir/archive
const backupNames = () => fs.readdirSync(backupsRoot(), { withFileTypes: true })
  .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();

/** Пачка событий одного вида и времени: id и payload уникальны, чтобы строки не слились. */
const addEvents = (count, ts, prefix = 'e') => {
  for (let i = 0; i < count; i += 1) {
    store.events.append({ kind: 'started', ts, actor: 'system', rulesVersion: 'v1', payload: { prefix, i } });
  }
};

const readJsonl = (file) => fs.readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line));

const catchError = (fn) => {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return null;
};

/** Подмена байтов в копии: заголовок второй страницы ломается - файл открывается, integrity_check - нет. */
const corruptCopy = (file) => {
  const probe = new DatabaseSync(file, { readOnly: true });
  let pageSize;
  try {
    pageSize = Number(probe.prepare('PRAGMA page_size').get().page_size);
  } finally {
    probe.close();
  }
  const bytes = fs.readFileSync(file);
  bytes[pageSize] = 0xff; // тип b-tree страницы невалиден
  bytes[pageSize + 1] = 0xff; // первый freeblock за пределами страницы
  fs.writeFileSync(file, bytes);
};

describe('backup: снимок, индекс вложений, событие', () => {
  it('кладёт копию БД и attachments.json в .dsh/backups/<ts>/ и пишет backup_created', () => {
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'Карточка' });
    store.cards.addAttachment({ cardId: 'k1', name: 'screen.png', mime: 'image/png', size: 123, addedBy: 'agent' });

    const result = backup({ store, now: NOW });

    expect(path.basename(result.path)).toBe(BACKUP_DB_NAME);
    expect(path.basename(path.dirname(result.path))).toMatch(/^2026-12-18T12-00-00/);
    expect(result.sizeBytesAfter).toBe(fs.statSync(result.path).size);
    expect(result.sizeBytesBefore).toBeGreaterThan(0);
    expect(result.attachments).toBe(1);

    const index = JSON.parse(fs.readFileSync(path.join(path.dirname(result.path), ATTACHMENTS_INDEX_NAME), 'utf8'));
    expect(index.count).toBe(1);
    expect(index.attachments[0]).toMatchObject({ cardId: 'k1', name: 'screen.png', mime: 'image/png' });

    const copy = new DatabaseSync(result.path, { readOnly: true });
    try {
      expect(copy.prepare('SELECT COUNT(*) AS n FROM cards').get().n).toBe(1);
    } finally {
      copy.close();
    }

    const events = store.events.list({ kind: BACKUP_KINDS.backupCreated, limit: 10 });
    expect(events).toHaveLength(1);
    expect(events[0].payload).toEqual({ sizeBytesBefore: result.sizeBytesBefore, sizeBytesAfter: result.sizeBytesAfter });
    expect(events[0].payload).not.toHaveProperty('path');
    expect(events[0].actor).toBe('system');
  });

  it('окно по умолчанию (BACKUP_KEEP): девятая копия вытесняет две самые старые', () => {
    const names = [];
    for (let i = 0; i < 9; i += 1) names.push(path.basename(path.dirname(backup({ store, now: plusMin(i) }).path)));

    const kept = backupNames();
    expect(kept).toHaveLength(7);
    expect(kept).toEqual([...names].sort().slice(-7));
    for (const gone of names.slice(0, 2)) expect(fs.existsSync(path.join(backupsRoot(), gone))).toBe(false);
  });

  it('storage.backupKeep=3: остаются 3 самые свежие копии', () => {
    store.settings.set('storage.backupKeep', 3);
    const names = [];
    for (let i = 0; i < 5; i += 1) names.push(path.basename(path.dirname(backup({ store, now: plusMin(i) }).path)));

    expect(backupNames()).toEqual([...names].sort().slice(-3));
  });
});

describe('prune: по времени', () => {
  it('удаляет старые события и замеры, свежие остаются, удалённое - в архиве по месяцам', () => {
    addEvents(3, daysAgo(90));
    addEvents(2, daysAgo(1));
    store.measurements.add({ agent: 'coder-1', startTs: daysAgo(400), finishTs: daysAgo(399) });
    store.measurements.add({ agent: 'coder-1', startTs: daysAgo(10) });

    const result = prune({ store, now: NOW, keepDays: 30 });

    expect(result.removed).toEqual({ events: 3, measurements: 1 });
    expect(result.removedRows).toBe(4);
    expect(store.events.list({ kind: 'started', limit: 100 })).toHaveLength(2);
    expect(store.measurements.list({ limit: 100 })).toHaveLength(1);

    const archivedEvents = readJsonl(path.join(dir, 'archive', '2026-09', 'events.jsonl'));
    expect(archivedEvents).toHaveLength(3);
    expect(archivedEvents.map((row) => row.kind)).toEqual(['started', 'started', 'started']);
    const archivedMeasurements = readJsonl(path.join(dir, 'archive', '2025-11', 'measurements.jsonl'));
    expect(archivedMeasurements).toHaveLength(1);
    expect(archivedMeasurements[0]).toMatchObject({ agent: 'coder-1', start_ts: daysAgo(400) });
  });

  it('пустая БД: удалять нечего, архив не создаётся, prune_run всё равно пишется', () => {
    const result = prune({ store, now: NOW });

    expect(result.removed).toEqual({ events: 0, measurements: 0 });
    expect(result.removedRows).toBe(0);
    expect(result.archived).toEqual([]);
    expect(result.sizeBytesAfter).toBe(result.sizeBytesBefore);
    expect(fs.existsSync(path.join(dir, 'archive'))).toBe(false);
    const [event] = store.events.list({ kind: BACKUP_KINDS.pruneRun, limit: 10 });
    expect(event.payload).toMatchObject({ removedRows: 0 });
    expect(result.event.id).toBe(event.id);
  });

  it('пишет prune_run с размерами до/после и числом удалённых строк', () => {
    addEvents(5, daysAgo(90));
    const result = prune({ store, now: NOW, keepDays: 30 });

    const [event] = store.events.list({ kind: BACKUP_KINDS.pruneRun, limit: 10 });
    expect(event).toMatchObject({ kind: 'prune_run', actor: 'system' });
    expect(event.payload).toEqual({
      sizeBytesBefore: result.sizeBytesBefore,
      sizeBytesAfter: result.sizeBytesAfter,
      removedRows: 5,
      keep: BACKUP_KEEP,
    });
    expect(result.event.id).toBe(event.id);
  });

  it('без keepDays окна берутся из настроек O.6', () => {
    store.settings.set('storage.eventsDays', 5);
    store.settings.set('storage.measurementDays', 5);
    addEvents(2, daysAgo(10));
    store.measurements.add({ agent: 'coder-1', startTs: daysAgo(10) });

    const result = prune({ store, now: NOW });

    expect(result.removed).toEqual({ events: 2, measurements: 1 });
    expect(store.events.list({ kind: 'started', limit: 10 })).toHaveLength(0);
  });
});

describe('prune: по объёму', () => {
  it('удаляет самые старые события до maxBytes, строки окна 30 дней не трогает', () => {
    addEvents(200, daysAgo(40), 'old');
    addEvents(10, daysAgo(10), 'recent');

    const result = prune({ store, now: NOW, keepDays: 3650, maxBytes: 1 });

    expect(result.removed).toEqual({ events: 200, measurements: 0 });
    expect(store.events.list({ kind: 'started', limit: 1000 })).toHaveLength(10);
    expect(result.sizeBytesAfter).toBeLessThan(result.sizeBytesBefore);
    const archived = readJsonl(path.join(dir, 'archive', '2026-11', 'events.jsonl'));
    expect(archived).toHaveLength(200);
    // Архив хранит строки таблицы как есть: payload - колонкой payload_json.
    expect(archived.every((row) => JSON.parse(row.payload_json).prefix === 'old')).toBe(true);
  });

  it('БД больше maxBytes: после старых событий режутся и старые замеры, свежие строки целы', () => {
    addEvents(5, daysAgo(40), 'old');
    for (let i = 0; i < 50; i += 1) store.measurements.add({ agent: 'coder-1', startTs: daysAgo(120 + i) });
    store.measurements.add({ agent: 'coder-1', startTs: daysAgo(10) });

    const result = prune({ store, now: NOW, keepDays: 3650, maxBytes: 1 });

    expect(result.removed.events).toBe(5);
    expect(result.removed.measurements).toBe(50);
    expect(store.events.list({ kind: 'started', limit: 100 })).toHaveLength(0);
    expect(store.measurements.list({ limit: 100 })).toHaveLength(1);
    expect(result.archived.some((entry) => entry.path.endsWith('measurements.jsonl'))).toBe(true);
    expect(result.sizeBytesAfter).toBeLessThanOrEqual(result.sizeBytesBefore);
  });

  it('когда удалять больше нечего, останавливается и честно отдаёт размер выше цели', () => {
    addEvents(5, daysAgo(10), 'recent');
    const result = prune({ store, now: NOW, keepDays: 3650, maxBytes: 1 });
    expect(result.removedRows).toBe(0);
    expect(result.sizeBytesAfter).toBeGreaterThan(1);
    expect(store.events.list({ kind: 'started', limit: 100 })).toHaveLength(5);
  });
});

describe('окно копий: storage.backupKeep', () => {
  it('реестр: 1..100 принимаются, 0/101/дробь/строка - ошибка', () => {
    expect(store.settings.set('storage.backupKeep', 1)).toBe(1);
    expect(store.settings.set('storage.backupKeep', 100)).toBe(100);
    for (const bad of [0, 101, 1.5, '3']) {
      expect(() => store.settings.set('storage.backupKeep', bad), String(bad)).toThrow();
    }
  });

  it('backupKeep: настройка, fallback константы, явный override и отказ вне диапазона', () => {
    expect(backupKeep()).toBe(BACKUP_KEEP);
    expect(backupKeep({})).toBe(BACKUP_KEEP);
    expect(backupKeep({ 'storage.backupKeep': 3 })).toBe(3);
    expect(backupKeep({ 'storage.backupKeep': 3 }, 5)).toBe(5);
    expect(() => backupKeep({ 'storage.backupKeep': 0 })).toThrow(/1\.\.100/);
    expect(() => backupKeep({ 'storage.backupKeep': 101 })).toThrow(/1\.\.100/);
  });

  it('prune применяет окно и пишет keep в prune_run', () => {
    fs.mkdirSync(backupsRoot(), { recursive: true });
    const names = ['2026-12-01T00-00-00-000Z', '2026-12-02T00-00-00-000Z', '2026-12-03T00-00-00-000Z', '2026-12-04T00-00-00-000Z', '2026-12-05T00-00-00-000Z'];
    for (const name of names) fs.mkdirSync(path.join(backupsRoot(), name));
    store.settings.set('storage.backupKeep', 3);

    const result = prune({ store, now: NOW });

    expect(backupNames()).toEqual(names.slice(-3));
    expect(result.keep).toBe(3);
    expect(result.backupWindow).toEqual({ kept: 3, removed: 2 });
    const [event] = store.events.list({ kind: BACKUP_KINDS.pruneRun, limit: 10 });
    expect(event.payload).toMatchObject({ keep: 3 });
    expect(result.event.id).toBe(event.id);
  });
});

describe('restore', () => {
  it('без confirm - только отчёт: живая БД не закрыта и не изменена', () => {
    store.events.append({ kind: 'started', ts: daysAgo(0), actor: 'system', rulesVersion: 'v1' });
    const saved = backup({ store, now: NOW });
    const late = store.events.append({ kind: 'stage', ts: daysAgo(0), actor: 'agent', rulesVersion: 'v1', payload: { late: true } });

    const result = restore({ store, path: path.dirname(saved.path), now: NOW });

    expect(result.dryRun).toBe(true);
    expect(result.confirmRequired).toBe(true);
    expect(result.validation.counts.events).toBe(1);
    expect(result.precheck.ok).toBe(true);
    expect(store.events.get(late.id)).toBeTruthy();
  });

  it('с confirm подменяет БД, прогоняет reconcile и снимает копию до восстановления', () => {
    store.cards.create({ id: 'k1', columnId: 'in_progress', title: 'В работе без замера' });
    const saved = backup({ store, now: NOW });
    const late = store.events.append({ kind: 'stage', ts: daysAgo(0), actor: 'agent', rulesVersion: 'v1', payload: { late: true } });
    store.cards.update('k1', { columnId: 'todo' });

    const result = restore({ store, path: path.dirname(saved.path), confirm: true, now: plusMin(1) });
    store = result.store;

    expect(result.restored).toBe(true);
    expect(store.events.get(late.id)).toBeNull();
    // reconcile тика: карточка из снимка снова в In Progress без замера - возвращена в Todo событием.
    expect(store.cards.get('k1').columnId).toBe('todo');
    expect(result.reconcile.ok).toBe(true);
    expect(result.reconcile.events.some((event) => event.kind === 'board_rollback')).toBe(true);
    expect(fs.existsSync(result.snapshot.path)).toBe(true);
    expect(fs.existsSync(path.join(path.dirname(result.snapshot.path), ATTACHMENTS_INDEX_NAME))).toBe(true);
  });

  it('битая копия - отказ даже с confirm, живая БД не закрывается', () => {
    const bad = path.join(dir, 'bad-backup');
    fs.mkdirSync(bad);
    fs.writeFileSync(path.join(bad, BACKUP_DB_NAME), 'это не база данных');

    const error = catchError(() => restore({ store, path: bad, confirm: true, now: NOW }));

    expect(error).toBeInstanceOf(BackupError);
    expect(error.code).toBe(ERROR_CODES.BACKUP_UNREADABLE);
    expect(store.events.list({ limit: 10 })).toEqual([]);
  });

  it('битая копия с confirm: отказ ДО подмены - файл живой БД не изменился, store работает', () => {
    store.events.append({ kind: 'started', ts: daysAgo(0), actor: 'system', rulesVersion: 'v1' });
    const before = fs.readFileSync(store.file);
    const bad = path.join(dir, 'bad-backup');
    fs.mkdirSync(bad);
    fs.writeFileSync(path.join(bad, BACKUP_DB_NAME), 'это не база данных');

    const error = catchError(() => restore({ store, path: bad, confirm: true, now: NOW }));

    expect(error).toBeInstanceOf(BackupError);
    expect(error.code).toBe(ERROR_CODES.BACKUP_UNREADABLE);
    expect(fs.readFileSync(store.file).equals(before)).toBe(true);
    expect(() => store.events.append({ kind: 'stage', ts: daysAgo(0), actor: 'agent', rulesVersion: 'v1' })).not.toThrow();
  });

  it('копия без обязательных таблиц - BACKUP_INVALID, живая БД не подменена', () => {
    const before = fs.readFileSync(store.file);
    const empty = path.join(dir, 'empty-backup');
    fs.mkdirSync(empty);
    const raw = new DatabaseSync(path.join(empty, BACKUP_DB_NAME));
    try {
      raw.exec('CREATE TABLE only_one (id INTEGER)');
    } finally {
      raw.close();
    }

    const error = catchError(() => restore({ store, path: empty, confirm: true, now: NOW }));

    expect(error).toBeInstanceOf(BackupError);
    expect(error.code).toBe(ERROR_CODES.BACKUP_INVALID);
    expect(error.message).toMatch(/нет таблиц/);
    expect(fs.readFileSync(store.file).equals(before)).toBe(true);
    expect(() => store.events.append({ kind: 'stage', ts: daysAgo(0), actor: 'agent', rulesVersion: 'v1' })).not.toThrow();
  });

  it('копия новее кода - отказ SCHEMA_NEWER_THAN_CODE (downgrade запрещён)', () => {
    const saved = backup({ store, now: NOW });
    const raw = new DatabaseSync(saved.path);
    try {
      raw.exec('PRAGMA user_version = ' + (SCHEMA_VERSION + 1));
    } finally {
      raw.close();
    }

    const error = catchError(() => restore({ store, path: saved.path, confirm: true, now: NOW }));

    expect(error).toBeInstanceOf(BackupError);
    expect(error.code).toBe(ERROR_CODES.SCHEMA_NEWER_THAN_CODE);
  });

  it('отсутствующая копия - BACKUP_NOT_FOUND', () => {
    const error = catchError(() => restore({ store, path: path.join(dir, 'нет-такой'), now: NOW }));
    expect(error.code).toBe(ERROR_CODES.BACKUP_NOT_FOUND);
  });
});

describe('integrity_check копии', () => {
  it('целая копия проходит проверку, подменённые байты - BACKUP_INVALID и копия удалена', () => {
    const saved = backup({ store, now: NOW });
    expect(() => assertCopyIntegrity(saved.path)).not.toThrow();

    const broken = path.join(dir, 'broken-copy.db');
    fs.copyFileSync(saved.path, broken);
    corruptCopy(broken);

    const error = catchError(() => assertCopyIntegrity(broken));

    expect(error).toBeInstanceOf(BackupError);
    expect(error.code).toBe(ERROR_CODES.BACKUP_INVALID);
    expect(error.message).toMatch(/integrity_check/);
    expect(fs.existsSync(broken)).toBe(false);
  });

  it('backup: битая копия после VACUUM INTO удаляется, отказ BACKUP_INVALID', () => {
    const saved = backup({ store, now: NOW });
    const snapshotDir = path.join(dir, 'snapshot-check');
    // Живое соединение обслуживания подменено: VACUUM INTO пишет валидную копию и портит её байты.
    const db = {
      prepare: (sql) => {
        expect(sql).toBe('VACUUM INTO ?');
        return {
          run: (file) => {
            fs.copyFileSync(saved.path, file);
            corruptCopy(file);
          },
        };
      },
    };

    const error = catchError(() => createSnapshot(db, snapshotDir, { createdAt: NOW.toISOString() }));

    expect(error).toBeInstanceOf(BackupError);
    expect(error.code).toBe(ERROR_CODES.BACKUP_INVALID);
    expect(error.message).toMatch(/integrity_check/);
    expect(fs.existsSync(snapshotDir)).toBe(false);
  });

  it('restore подменённой копии: отказ BACKUP_INVALID, рабочая БД побайтно та же и работает', () => {
    store.events.append({ kind: 'started', ts: daysAgo(0), actor: 'system', rulesVersion: 'v1' });
    const saved = backup({ store, now: NOW });
    const bad = path.join(dir, 'tampered-backup');
    fs.mkdirSync(bad);
    fs.copyFileSync(saved.path, path.join(bad, BACKUP_DB_NAME));
    corruptCopy(path.join(bad, BACKUP_DB_NAME));
    const before = fs.readFileSync(store.file);

    const error = catchError(() => restore({ store, path: bad, confirm: true, now: NOW }));

    expect(error).toBeInstanceOf(BackupError);
    expect(error.code).toBe(ERROR_CODES.BACKUP_INVALID);
    expect(error.message).toMatch(/integrity_check/);
    expect(fs.readFileSync(store.file).equals(before)).toBe(true);
    // Копию пользователя не удаляем: битый файл остаётся уликой для разбора.
    expect(fs.existsSync(path.join(bad, BACKUP_DB_NAME))).toBe(true);
    expect(() => store.events.append({ kind: 'stage', ts: daysAgo(0), actor: 'agent', rulesVersion: 'v1' })).not.toThrow();
  });
});

describe('пороги из настроек', () => {
  const settings = (values) => ({ get: (key, fallback) => values[key] ?? fallback });

  it('дефолты - из O.6 и §6.6', () => {
    expect(storageLimits()).toEqual(DEFAULT_STORAGE_LIMITS);
  });

  it('читает storage.* из репозитория настроек и режет warn/триггер лимитом', () => {
    const limits = storageLimits(settings({
      'storage.maxDbBytes': 300 * MIB, 'storage.eventsDays': 10,
      'storage.measurementDays': 20, 'storage.pruneToMb': 200,
    }));
    expect(limits).toMatchObject({
      maxBytes: 300 * MIB, eventsDays: 10, measurementDays: 20,
      pruneTargetBytes: 200 * MIB,
      warnBytes: 300 * MIB,
      pruneTriggerBytes: 300 * MIB,
    });
  });

  it('лимит ниже минимума O.6 (256 МБ) отклоняется', () => {
    expect(() => storageLimits(null, { maxBytes: 1024 })).toThrow(/минимум/);
  });

  it('обычный объект ключ→значение и overrides работают как источник порогов', () => {
    expect(storageLimits({ 'storage.eventsDays': 5 }).eventsDays).toBe(5);
    expect(storageLimits(null, { warnBytes: 100, pruneTriggerBytes: 200 })).toMatchObject({ warnBytes: 100, pruneTriggerBytes: 200 });
  });

  it('storageLevel: ok/warn/prune по порогам, а не по литералам', () => {
    expect(storageLevel(699 * MIB)).toBe('ok');
    expect(storageLevel(700 * MIB)).toBe('warn');
    expect(storageLevel(900 * MIB)).toBe('prune');
    expect(storageLevel(150, { warnBytes: 100, pruneTriggerBytes: 200 })).toBe('warn');
    expect(storageLevel(250, { warnBytes: 100, pruneTriggerBytes: 200 })).toBe('prune');
  });
});

describe('валидация аргументов', () => {
  it('без store и с неразборчивым now - TypeError', () => {
    expect(() => backup({})).toThrow(/store/);
    expect(() => prune({})).toThrow(/store/);
    expect(() => restore({})).toThrow(/store/);
    expect(() => backup({ store, now: 'не дата' })).toThrow(/now/);
    expect(() => backup({ store, keep: 0 })).toThrow(/keep/);
    expect(() => backup({ store, keep: 101 })).toThrow(/keep/);
  });
});
