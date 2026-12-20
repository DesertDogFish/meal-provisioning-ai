// k5163: аудит receipts - заявленные в result_json событие/карточка/сущность существуют,
// дубль ключа ловится, чистая БД даёт 0, limit сужает окно.
// k5199: пустой журнал при непустой доске - предупреждение, а не молчаливый зелёный.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openStore } from '../../../dsh-orchestrator/lib/store/index.mjs';
import { auditReceipts, receiptAuditText } from '../../../dsh-orchestrator/lib/store/receipt-audit.mjs';

let dir;
let store;
let seq;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'receipt-audit-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
  seq = 0;
});

afterEach(() => {
  store?.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  store = null;
});

/** Второе соединение к живой БД: auditReceipts принимает готовый db, как его открывает CLI. */
const withDb = (fn) => {
  const db = new DatabaseSync(store.file);
  try {
    return fn(db);
  } finally {
    db.close();
  }
};

const audit = (options) => withDb((db) => auditReceipts(db, options));

/** Receipt с заданным result_json: ключ уникален вызовом, наружу - сохранённый receipt. */
const receipt = (result, tool = 'test.tool') => {
  seq += 1;
  return store.receipts.once({ tool, idemKey: 'r' + seq, execute: () => result }).receipt;
};

describe('auditReceipts: чистая БД', () => {
  it('пустой store - проверено 0, расхождений 0', () => {
    expect(audit()).toEqual({ checked: 0, mismatches: [], warnings: [] });
  });

  it('существующие ссылки - не расхождение; {id} без явного ключа не проверяется', () => {
    const card = store.cards.create({ id: 'k5163', columnId: 'todo', title: 'аудит receipts' });
    const event = store.events.append({ kind: 'card_created', cardId: card.id });
    receipt({ eventId: event.id, cardId: card.id, entityIds: [card.id, 'todo'] });
    receipt({ id: 'чужая форма миграции' });
    expect(audit()).toEqual({ checked: 2, mismatches: [], warnings: [] });
  });
});

describe('auditReceipts: расхождения', () => {
  it('событие заявлено, а его нет - MISSING_EVENT', () => {
    const saved = receipt({ eventId: 999999, events: [{ id: 888888 }] });
    expect(audit().mismatches).toEqual([
      { key: saved.key, command: 'test.tool', kind: 'MISSING_EVENT', claimed: 999999, actual: null },
      { key: saved.key, command: 'test.tool', kind: 'MISSING_EVENT', claimed: 888888, actual: null },
    ]);
  });

  it('карточка заявлена, а её нет - MISSING_CARD', () => {
    receipt({ cardId: 'k-нет', nested: { cardIds: ['k-тоже-нет'] } });
    expect(audit().mismatches.map((m) => [m.kind, m.claimed])).toEqual([
      ['MISSING_CARD', 'k-нет'],
      ['MISSING_CARD', 'k-тоже-нет'],
    ]);
  });

  it('сущность заявлена, а её нет - MISSING_ENTITY', () => {
    const saved = receipt({ entityIds: ['нет-такой'] });
    expect(audit().mismatches).toEqual([
      { key: saved.key, command: 'test.tool', kind: 'MISSING_ENTITY', claimed: 'нет-такой', actual: null },
    ]);
  });

  it('повтор receipt_key в таблице без PK - DUPLICATE_KEY', () => {
    const db = new DatabaseSync(path.join(dir, 'dups.db'));
    try {
      db.exec('CREATE TABLE command_receipts (receipt_key TEXT, tool TEXT, result_json TEXT NOT NULL, created_at TEXT NOT NULL)');
      const insert = db.prepare('INSERT INTO command_receipts (receipt_key, tool, result_json, created_at) VALUES (?, ?, ?, ?)');
      insert.run('dup', 't', '{}', '2000-01-01T00:00:00.000Z');
      insert.run('dup', 't', '{}', '2000-01-01T00:00:01.000Z');
      expect(auditReceipts(db)).toEqual({
        checked: 2,
        mismatches: [{ key: 'dup', command: 't', kind: 'DUPLICATE_KEY', claimed: 'dup', actual: 2 }],
        warnings: [],
      });
    } finally {
      db.close();
    }
  });

  it('битый result_json - INVALID_JSON, остальные receipts проверяются', () => {
    withDb((db) => db.prepare('INSERT INTO command_receipts (receipt_key, tool, result_json, created_at) VALUES (?, ?, ?, ?)')
      .run('bad', 't', '{oops', '2000-01-01T00:00:00.000Z'));
    receipt({ cardId: 'k-нет' });
    const report = audit();
    expect(report.checked).toBe(2);
    expect(report.mismatches.map((m) => m.kind)).toEqual(['MISSING_CARD', 'INVALID_JSON']);
  });
});

describe('auditReceipts: окно и аргументы', () => {
  it('limit: проверяются только свежие N строк', () => {
    const insert = (key, createdAt, result) => withDb((db) => db.prepare(
      'INSERT INTO command_receipts (receipt_key, tool, result_json, created_at) VALUES (?, ?, ?, ?)',
    ).run(key, 't', JSON.stringify(result), createdAt));
    insert('old', '2000-01-01T00:00:00.000Z', { cardId: 'old-card' });
    insert('mid', '2000-01-02T00:00:00.000Z', { cardId: 'mid-card' });
    insert('new', '2000-01-03T00:00:00.000Z', { cardId: 'new-card' });

    const report = audit({ limit: 2 });

    expect(report.checked).toBe(2);
    expect(report.mismatches.map((m) => m.key)).toEqual(['new', 'mid']);
  });

  it('валидирует аргументы до SQL', () => {
    expect(() => auditReceipts(null)).toThrow(/db/);
    withDb((db) => {
      expect(() => auditReceipts(db, { limit: 0 })).toThrow(/limit/);
      expect(() => auditReceipts(db, { limit: -1 })).toThrow(/limit/);
      expect(() => auditReceipts(db, { limit: 1.5 })).toThrow(/limit/);
    });
  });
});

describe('auditReceipts: пустой журнал при непустой доске', () => {
  it('карточки есть, receipts нет - предупреждение, а не молчаливый зелёный', () => {
    store.cards.create({ id: 'k5199', columnId: 'todo', title: 'receipts' });
    store.cards.create({ id: 'k5200', columnId: 'todo', title: 'ещё' });
    const report = audit();
    expect(report).toEqual({
      checked: 0,
      mismatches: [],
      warnings: [expect.stringMatching(/0 строк.*2 карточках/)],
    });
    expect(receiptAuditText(report).split('\n')[0]).toMatch(/^⚠ /);
  });

  it('таблицы command_receipts нет при карточках - тоже предупреждение', () => {
    const db = new DatabaseSync(path.join(dir, 'no-receipts.db'));
    try {
      db.exec('CREATE TABLE cards (id TEXT PRIMARY KEY)');
      db.exec("INSERT INTO cards (id) VALUES ('k5199')");
      expect(auditReceipts(db)).toEqual({
        checked: 0,
        mismatches: [],
        warnings: [expect.stringMatching(/command_receipts.*1 карточ/)],
      });
    } finally {
      db.close();
    }
  });
});

describe('receiptAuditText', () => {
  it('итог и таблица расхождений', () => {
    expect(receiptAuditText({ checked: 0, mismatches: [] })).toBe('проверено 0, расхождений 0');
    const text = receiptAuditText({
      checked: 2,
      mismatches: [{ key: 'abc', command: 't', kind: 'MISSING_EVENT', claimed: 5, actual: null }],
    });
    expect(text).toContain('MISSING_EVENT');
    expect(text).toContain('abc');
    expect(text.endsWith('проверено 2, расхождений 1')).toBe(true);
  });
});
