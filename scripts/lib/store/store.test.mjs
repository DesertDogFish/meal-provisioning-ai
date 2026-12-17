// k4636: слой хранилища оркестратора - схема, миграция и репозитории на временной БД.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  DEFAULT_BUSY_TIMEOUT_MS, DEFAULT_DB_RELATIVE_PATH, SCHEMA_VERSION,
  migrate, openDatabase, resolveDbPath, withTransaction,
} from './db.mjs';
import { openStore } from './index.mjs';

const TABLES = ['agents', 'card_comments', 'cards', 'columns', 'events', 'measurements', 'settings'];
const METRIC_COLUMNS = ['tokens_in', 'tokens_out', 'tool_calls', 'retries', 'rounds'];

// Схема v1 (k4636) как её видят старые БД: measurements без счётчиков метрик.
const V1_SCHEMA = `
CREATE TABLE measurements (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id      TEXT,
  agent        TEXT,
  model        TEXT,
  start_ts     TEXT NOT NULL,
  finish_ts    TEXT,
  estimate_min INTEGER,
  complexity   TEXT,
  stages_json  TEXT
);
CREATE TABLE events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ts           TEXT NOT NULL,
  kind         TEXT NOT NULL,
  card_id      TEXT,
  agent        TEXT,
  payload_json TEXT
);
`;

/** БД старой версии: схема v1, живые данные и user_version = 1. */
function createV1Database(dbFile) {
  const db = new DatabaseSync(dbFile);
  db.exec(V1_SCHEMA);
  db.prepare(
    'INSERT INTO measurements (card_id, agent, model, start_ts, finish_ts, estimate_min, complexity, stages_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).run('k1', 'coder-1', 'subq-savant-1.4', '2026-01-01T00:00:00.000Z', '2026-01-01T00:10:00.000Z', 30, 'C2', JSON.stringify([{ name: 'study', sec: 5 }]));
  db.prepare(
    "INSERT INTO events (ts, kind, card_id, agent, payload_json) VALUES ('2026-01-01T00:00:00.000Z', 'started', 'k1', 'coder-1', '{\"round\":1}')",
  ).run();
  db.exec('PRAGMA user_version = 1');
  db.close();
}

let dir;
let file;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-'));
  file = path.join(dir, 'orchestrator.db');
  store = openStore({ file });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
  file = null;
});

describe('db: путь и открытие', () => {
  it('по умолчанию .dsh/orchestrator.db в корне проекта', () => {
    const resolved = resolveDbPath({ root: dir });
    expect(resolved).toBe(path.resolve(dir, DEFAULT_DB_RELATIVE_PATH));
    expect(resolved.replace(/\\/g, '/').endsWith('.dsh/orchestrator.db')).toBe(true);
  });

  it('явный файл важнее корня', () => {
    expect(resolveDbPath({ root: dir, file })).toBe(path.resolve(file));
  });

  it('openDatabase создаёт каталог и включает WAL, busy_timeout и внешние ключи', () => {
    const nested = path.join(dir, 'nested', 'deep', 'db.sqlite');
    const db = openDatabase({ file: nested });
    try {
      expect(fs.existsSync(nested)).toBe(true);
      expect(db.prepare('PRAGMA journal_mode').get().journal_mode).toBe('wal');
      expect(db.prepare('PRAGMA busy_timeout').get().timeout).toBe(DEFAULT_BUSY_TIMEOUT_MS);
      expect(db.prepare('PRAGMA foreign_keys').get().foreign_keys).toBe(1);
    } finally {
      db.close();
    }
  });

  it('close идемпотентен', () => {
    expect(store.file).toBe(path.resolve(file));
    store.close();
    expect(() => store.close()).not.toThrow();
  });
});

describe('db: миграция', () => {
  it('с нуля создаёт все таблицы и ставит версию схемы', () => {
    const db = openDatabase({ file: path.join(dir, 'fresh.db') });
    try {
      const names = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name);
      expect(names).toEqual(expect.arrayContaining(TABLES));
      expect(db.prepare('PRAGMA user_version').get().user_version).toBe(SCHEMA_VERSION);
      const columns = db.prepare('PRAGMA table_info(measurements)').all().map((row) => row.name);
      expect(columns).toEqual(expect.arrayContaining(['model', 'complexity', ...METRIC_COLUMNS]));
      const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map((row) => row.name);
      expect(indexes).toEqual(expect.arrayContaining(['idx_events_card', 'idx_events_kind', 'idx_measurements_card']));
    } finally {
      db.close();
    }
  });

  it('идемпотентна: повторный migrate ничего не меняет, данные живы', () => {
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
    store.cards.create({ id: 'k4636', columnId: 'todo', title: 'Схема' });
    store.close();
    const db = openDatabase({ file });
    try {
      expect(migrate(db)).toEqual({ applied: false, version: SCHEMA_VERSION });
      expect(db.prepare('SELECT title FROM cards WHERE id = ?').get('k4636').title).toBe('Схема');
    } finally {
      db.close();
    }
  });

  it('поверх старой схемы v1: колонки добавлены, данные не потеряны', () => {
    const oldFile = path.join(dir, 'old.db');
    createV1Database(oldFile);
    const db = openDatabase({ file: oldFile });
    try {
      expect(db.prepare('PRAGMA user_version').get().user_version).toBe(SCHEMA_VERSION);
      const columns = db.prepare('PRAGMA table_info(measurements)').all().map((row) => row.name);
      expect(columns).toEqual(expect.arrayContaining(METRIC_COLUMNS));
      const row = db.prepare('SELECT * FROM measurements WHERE card_id = ?').get('k1');
      expect(row).toMatchObject({ estimate_min: 30, complexity: 'C2', stages_json: JSON.stringify([{ name: 'study', sec: 5 }]) });
      for (const column of METRIC_COLUMNS) expect(row[column]).toBeNull();
      const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map((item) => item.name);
      expect(indexes).toEqual(expect.arrayContaining(['idx_events_card', 'idx_events_kind', 'idx_measurements_card']));
      expect(db.prepare('SELECT kind FROM events').get().kind).toBe('started');
      expect(migrate(db)).toEqual({ applied: false, version: SCHEMA_VERSION });
    } finally {
      db.close();
    }
  });

  it('openStore на старой БД не падает, старые строки читаются с null', () => {
    const oldFile = path.join(dir, 'old-store.db');
    createV1Database(oldFile);
    const old = openStore({ file: oldFile });
    try {
      const [measurement] = old.measurements.list({ cardId: 'k1' });
      expect(measurement).toMatchObject({ cardId: 'k1', tokensIn: null, tokensOut: null, toolCalls: null, retries: null, rounds: null });
      expect(measurement.stages).toEqual([{ name: 'study', sec: 5 }]);
      expect(old.events.list({ cardId: 'k1' })[0].payload).toEqual({ round: 1 });
    } finally {
      old.close();
    }
  });
});

describe('cards: доска', () => {
  it('вставка, выборка, перенос, завершение и удаление', () => {
    store.columns.save({ id: 'todo', title: 'Todo', position: 1, wipLimit: 5 });
    store.columns.save({ id: 'doing', title: 'In Progress', position: 2 });
    expect(store.columns.list().map((column) => column.id)).toEqual(['todo', 'doing']);
    expect(store.columns.get('todo').wipLimit).toBe(5);

    const card = store.cards.create({ id: 'k4636', columnId: 'todo', title: 'Схема БД' });
    expect(card).toMatchObject({ id: 'k4636', columnId: 'todo', title: 'Схема БД', doneAt: null });
    expect(store.cards.listByColumn('todo').map((item) => item.id)).toEqual(['k4636']);
    expect(store.cards.countByColumn('todo')).toBe(1);

    expect(store.cards.move('k4636', 'doing').columnId).toBe('doing');
    expect(store.cards.countByColumn('todo')).toBe(0);

    expect(store.cards.update('k4636', { title: 'Схема и слой', priority: 'high' }))
      .toMatchObject({ title: 'Схема и слой', priority: 'high' });
    expect(store.cards.update('k4636', {}).title).toBe('Схема и слой');

    expect(store.cards.complete('k4636').doneAt).toBeTruthy();

    expect(store.cards.remove('k4636')).toBe(true);
    expect(store.cards.get('k4636')).toBeNull();
  });

  it('неизвестная колонка отклоняется внешним ключом', () => {
    expect(() => store.cards.create({ id: 'k1', columnId: 'нет-такой', title: 'x' })).toThrow(/FOREIGN KEY/);
  });

  it('обязательные поля проверяются до SQL', () => {
    expect(() => store.cards.create({ id: '', columnId: 'todo', title: 'x' })).toThrow(/cards.id/);
    expect(() => store.cards.create({ id: 'k1', columnId: 'todo', title: '' })).toThrow(/cards.title/);
  });

  it('комментарии: схема source и каскад при удалении карточки', () => {
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'x' });
    const comment = store.cards.addComment({ cardId: 'k1', author: 'coder-1h', source: 'agent', text: 'готово' });
    expect(comment).toMatchObject({ cardId: 'k1', author: 'coder-1h', source: 'agent', text: 'готово' });
    expect(store.cards.listComments('k1')).toHaveLength(1);
    expect(() => store.cards.addComment({ cardId: 'k1', author: 'x', source: 'robot', text: 'y' })).toThrow(/human.*agent/);
    store.cards.remove('k1');
    expect(store.cards.listComments('k1')).toEqual([]);
  });

  it('колонку с карточками нельзя удалить молча', () => {
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'x' });
    expect(() => store.columns.remove('todo')).toThrow(/FOREIGN KEY/);
    expect(store.columns.get('todo')).not.toBeNull();
  });
});

describe('events: журнал', () => {
  it('payload туда-обратно и фильтры по карточке и виду', () => {
    const first = store.events.append({ kind: 'started', cardId: 'k1', agent: 'coder-1', payload: { model: 'm', round: 1 } });
    store.events.append({ kind: 'done', cardId: 'k2' });
    store.events.append({ kind: 'started', cardId: 'k2' });

    expect(store.events.get(first.id).payload).toEqual({ model: 'm', round: 1 });
    expect(store.events.get(9999)).toBeNull();

    const started = store.events.list({ kind: 'started' });
    expect(started).toHaveLength(2);
    expect(started.find((event) => event.cardId === 'k1').agent).toBe('coder-1');
    expect(store.events.list({ cardId: 'k2' })).toHaveLength(2);
    expect(store.events.list({ limit: 1 })).toHaveLength(1);
  });

  it('columnMove пишет column_leave и column_enter с общим временем и payload', () => {
    const ts = '2026-12-17T10:00:00.000Z';
    const [leave, enter] = store.events.columnMove({ cardId: 'k4678', from: 'c1', to: 'c2', reason: 'план одобрен', agent: 'coder-2k', ts });
    expect(leave).toMatchObject({ kind: 'column_leave', cardId: 'k4678', agent: 'coder-2k', ts, payload: { from: 'c1', to: 'c2', reason: 'план одобрен' } });
    expect(enter).toMatchObject({ kind: 'column_enter', payload: { from: 'c1', to: 'c2', reason: 'план одобрен' } });
    expect(store.events.list({ cardId: 'k4678' }).map((event) => event.kind)).toEqual(['column_enter', 'column_leave']);
    expect(store.events.list({ kind: 'column_enter' })).toHaveLength(1);
  });

  it('columnMove: карточка и колонки обязательны, reason - строка или null', () => {
    expect(() => store.events.columnMove({ cardId: '', from: 'c1', to: 'c2' })).toThrow(/cardId/);
    expect(() => store.events.columnMove({ cardId: 'k1', from: '', to: 'c2' })).toThrow(/from/);
    expect(() => store.events.columnMove({ cardId: 'k1', from: 'c1', to: 'c2', reason: 5 })).toThrow(/reason/);
    expect(store.events.list()).toHaveLength(0);
  });

  it('фильтр по диапазону времени', () => {
    store.events.append({ kind: 'started', ts: '2026-01-01T00:00:00.000Z' });
    store.events.append({ kind: 'done', ts: '2026-01-02T00:00:00.000Z' });
    expect(store.events.list({ since: '2026-01-02T00:00:00.000Z' }).map((event) => event.kind)).toEqual(['done']);
    expect(store.events.list({ until: '2026-01-01T00:00:00.000Z' }).map((event) => event.kind)).toEqual(['started']);
  });

  it('без payload поле null, а не строка "null"', () => {
    const event = store.events.append({ kind: 'stage' });
    expect(event.payload).toBeNull();
    expect(event.cardId).toBeNull();
  });

  it('непустой kind обязателен', () => {
    expect(() => store.events.append({ kind: ' ' })).toThrow(/events.kind/);
  });
});

describe('agents: реестр', () => {
  it('регистрация, обновление модели, retire/revive', () => {
    const agent = store.agents.register({ name: 'coder-1h', baseName: 'coder-1', model: 'subq-savant-1.4' });
    expect(agent).toMatchObject({ name: 'coder-1h', baseName: 'coder-1', model: 'subq-savant-1.4', retiredAt: null });

    store.agents.register({ name: 'coder-1h', baseName: 'coder-1', model: 'other-model' });
    expect(store.agents.list()).toHaveLength(1);
    expect(store.agents.get('coder-1h').model).toBe('other-model');

    expect(store.agents.retire('coder-1h').retiredAt).toBeTruthy();
    expect(store.agents.listActive()).toEqual([]);
    expect(store.agents.list()).toHaveLength(1);

    expect(store.agents.revive('coder-1h').retiredAt).toBeNull();
    expect(store.agents.listActive().map((item) => item.name)).toEqual(['coder-1h']);
  });
});

describe('measurements: замеры', () => {
  it('старт, этапы, финиш и активный замер агента', () => {
    const measurement = store.measurements.add({
      cardId: 'k4636',
      agent: 'coder-1h',
      model: 'subq-savant-1.4',
      estimateMin: 40,
      complexity: 'C3',
      stages: [{ name: 'implement', sec: 60 }],
    });
    expect(measurement).toMatchObject({ cardId: 'k4636', agent: 'coder-1h', estimateMin: 40, complexity: 'C3', finishTs: null });
    expect(measurement.stages).toEqual([{ name: 'implement', sec: 60 }]);
    expect(store.measurements.activeFor('coder-1h').id).toBe(measurement.id);

    const withStage = store.measurements.appendStage(measurement.id, { name: 'tests', sec: 30 });
    expect(withStage.stages.map((stage) => stage.name)).toEqual(['implement', 'tests']);

    const finished = store.measurements.finish(measurement.id, { stages: [...withStage.stages, { name: 'report', sec: 5 }] });
    expect(finished.finishTs).toBeTruthy();
    expect(finished.stages).toHaveLength(3);

    expect(store.measurements.activeFor('coder-1h')).toBeNull();
    expect(store.measurements.list({ cardId: 'k4636' })).toHaveLength(1);
    expect(store.measurements.finish(9999)).toBeNull();
  });

  it('финиш без stages сохраняет уже записанные этапы', () => {
    const measurement = store.measurements.add({ agent: 'a', stages: [{ name: 'study', sec: 10 }] });
    expect(store.measurements.finish(measurement.id).stages).toEqual([{ name: 'study', sec: 10 }]);
  });

  it('поля метрик пишутся и читаются; не переданные - null', () => {
    const measurement = store.measurements.add({
      cardId: 'k4678', agent: 'coder-2k', model: 'subq-savant-1.4',
      tokensIn: 1200, tokensOut: 340, toolCalls: 7, retries: 2, rounds: 3,
    });
    expect(measurement).toMatchObject({
      cardId: 'k4678', model: 'subq-savant-1.4', tokensIn: 1200, tokensOut: 340, toolCalls: 7, retries: 2, rounds: 3, finishTs: null,
    });
    expect(store.measurements.get(measurement.id)).toEqual(measurement);
    expect(store.measurements.add({ agent: 'a' }))
      .toMatchObject({ tokensIn: null, tokensOut: null, toolCalls: null, retries: null, rounds: null });
  });

  it('счётчики метрик - целые >= 0 или null', () => {
    expect(() => store.measurements.add({ retries: -1 })).toThrow(/measurements.retries/);
    expect(() => store.measurements.add({ rounds: 1.5 })).toThrow(/measurements.rounds/);
  });

  it('фильтры чтения: модель и диапазон start_ts', () => {
    store.measurements.add({ agent: 'a', model: 'm1', startTs: '2026-01-01T00:00:00.000Z' });
    store.measurements.add({ agent: 'a', model: 'm2', startTs: '2026-01-02T00:00:00.000Z' });
    expect(store.measurements.list({ model: 'm2' })).toHaveLength(1);
    expect(store.measurements.list({ since: '2026-01-02T00:00:00.000Z' }).map((item) => item.model)).toEqual(['m2']);
    expect(store.measurements.list({ until: '2026-01-01T00:00:00.000Z' }).map((item) => item.model)).toEqual(['m1']);
  });
});

describe('settings: настройки', () => {
  it('JSON-значения, fallback, all и удаление', () => {
    store.settings.set('pool', { models: [{ model: 'm', count: 2 }] });
    store.settings.set('reviewFirst', true);
    store.settings.set('limit', 3);

    expect(store.settings.get('pool')).toEqual({ models: [{ model: 'm', count: 2 }] });
    expect(store.settings.get('reviewFirst')).toBe(true);
    expect(store.settings.get('limit')).toBe(3);
    expect(store.settings.get('nope', 'fallback')).toBe('fallback');
    expect(store.settings.all()).toMatchObject({ reviewFirst: true, limit: 3 });
    expect(store.settings.has('pool')).toBe(true);

    expect(store.settings.remove('pool')).toBe(true);
    expect(store.settings.remove('pool')).toBe(false);
    expect(store.settings.get('pool')).toBeNull();
  });

  it('несериализуемое значение отклоняется', () => {
    expect(() => store.settings.set('fn', () => 1)).toThrow(/settings.value/);
  });
});

describe('transaction', () => {
  it('коммит сохраняет, ошибка откатывает всё', () => {
    store.settings.set('kept', 1);
    store.transaction(() => {
      store.settings.set('committed', 2);
    });
    expect(store.settings.get('committed')).toBe(2);

    expect(() => store.transaction(() => {
      store.settings.set('rolled-back', 3);
      throw new Error('бум');
    })).toThrow('бум');
    expect(store.settings.get('rolled-back')).toBeNull();
    expect(store.settings.get('kept')).toBe(1);
  });

  it('withTransaction возвращает результат функции', () => {
    const db = openDatabase({ file: path.join(dir, 'tx.db') });
    try {
      expect(withTransaction(db, () => 'результат')).toBe('результат');
    } finally {
      db.close();
    }
  });
});
