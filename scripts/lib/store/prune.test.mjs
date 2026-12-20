// k5140: ретенция журнала событий - возраст, история карточек, receipts, 0 = хранить всё, сухой прогон.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { BACKUP_KINDS, DAY_MS, backup, storageLimits } from '../backup.mjs';
import { openStore } from '../../../dsh-orchestrator/lib/store/index.mjs';
import { CARD_HISTORY_KINDS, pruneEvents, receiptEventIds, retentionReport } from '../../../dsh-orchestrator/lib/store/prune.mjs';

const NOW = new Date('2026-12-18T12:00:00.000Z');
const daysAgo = (days) => new Date(NOW.getTime() - days * DAY_MS).toISOString();
const cutoff30 = () => NOW.getTime() - 30 * DAY_MS;

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prune-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
});

afterEach(() => {
  store?.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  store = null;
});

const add = (kind, ts, payload = null) => store.events.append({ kind, ts, actor: 'system', rulesVersion: 'v1', payload });
const kindsLeft = () => store.events.list({ limit: 1000 }).map((event) => event.kind).sort();

/** Второе соединение к живой БД: pruneEvents принимает готовый db, как его открывает backup. */
const withDb = (fn) => {
  const db = new DatabaseSync(store.file);
  try {
    return fn(db);
  } finally {
    db.close();
  }
};

describe('pruneEvents: возраст и защиты', () => {
  it('удаляет события старше отсечки, свежие остаются', () => {
    add('started', daysAgo(60));
    add('stage', daysAgo(40));
    add('started', daysAgo(1));

    const result = withDb((db) => pruneEvents(db, { beforeMs: cutoff30(), dryRun: false }));

    expect(result).toMatchObject({ dryRun: false, candidates: 2, removedRows: 2 });
    expect(kindsLeft()).toEqual(['started']);
    expect(store.events.list({ limit: 10 })[0].ts).toBe(daysAgo(1));
  });

  it('keepKinds: история карточек остаётся, прочее старое удаляется', () => {
    for (const kind of CARD_HISTORY_KINDS) add(kind, daysAgo(200));
    add('started', daysAgo(200));

    const result = withDb((db) => pruneEvents(db, { beforeMs: cutoff30(), dryRun: false }));

    expect(result.removedRows).toBe(1);
    expect(result.kept.cardHistory).toBe(3);
    expect(kindsLeft()).toEqual([...CARD_HISTORY_KINDS].sort());
  });

  it('keepKinds настраивается: свой список защищает свои виды', () => {
    add('started', daysAgo(200));
    add('stage', daysAgo(200));

    withDb((db) => pruneEvents(db, { beforeMs: cutoff30(), keepKinds: ['stage'], dryRun: false }));

    expect(kindsLeft()).toEqual(['stage']);
  });

  it('события, связанные с receipts, остаются', () => {
    const byId = add('started', daysAgo(200));
    const byEvents = add('stage', daysAgo(200));
    const removed = add('stage', daysAgo(200));
    store.receipts.once({ tool: 't', args: { n: 1 }, execute: () => ({ eventId: byId.id }) });
    store.receipts.once({ tool: 't', args: { n: 2 }, execute: () => ({ events: [{ id: byEvents.id }] }) });

    expect([...withDb((db) => receiptEventIds(db))].sort((a, b) => a - b)).toEqual([byId.id, byEvents.id]);
    const result = withDb((db) => pruneEvents(db, { beforeMs: cutoff30(), dryRun: false }));

    expect(result.removedRows).toBe(1);
    expect(result.kept.receipts).toBe(2);
    expect(store.events.get(byId.id)).toBeTruthy();
    expect(store.events.get(byEvents.id)).toBeTruthy();
    expect(store.events.get(removed.id)).toBeNull();
  });

  it('сухой прогон по умолчанию: считает кандидатов, но ничего не меняет', () => {
    add('started', daysAgo(200));
    add('started', daysAgo(200));

    const result = withDb((db) => pruneEvents(db, { beforeMs: cutoff30() }));

    expect(result).toMatchObject({ dryRun: true, candidates: 2, removedRows: 0 });
    expect(store.events.list({ limit: 100 })).toHaveLength(2);
  });

  it('валидирует аргументы до SQL', () => {
    expect(() => pruneEvents(null, { beforeMs: 0 })).toThrow(/db/);
    withDb((db) => {
      expect(() => pruneEvents(db, {})).toThrow(/beforeMs/);
      expect(() => pruneEvents(db, { beforeMs: 0, keepKinds: [''] })).toThrow(/keepKinds/);
      expect(() => pruneEvents(db, { beforeMs: 0, dryRun: 'no' })).toThrow(/dryRun/);
    });
  });
});

describe('storage.retentionDays: реестр и пороги', () => {
  it('0 и 90 принимаются, отрицательное и нецелое отклоняются', () => {
    expect(store.settings.set('storage.retentionDays', 0)).toBe(0);
    expect(store.settings.get('storage.retentionDays')).toBe(0);
    expect(store.settings.set('storage.retentionDays', 90)).toBe(90);
    expect(() => store.settings.set('storage.retentionDays', -1)).toThrow();
    expect(() => store.settings.set('storage.retentionDays', 1.5)).toThrow();
  });

  it('storageLimits: по умолчанию 90, из настроек - записанное значение', () => {
    expect(storageLimits().retentionDays).toBe(90);
    expect(storageLimits({ 'storage.retentionDays': 7 }).retentionDays).toBe(7);
    store.settings.set('storage.retentionDays', 0);
    expect(storageLimits(store.settings).retentionDays).toBe(0);
  });

  it('отчёт: сухой прогон говорит «к удалению», apply - «удалено»', () => {
    expect(retentionReport({ days: 90, candidates: 5 }))
      .toBe('к удалению 5 событий старше 90 дней (сухой прогон, --apply для удаления)');
    expect(retentionReport({ dryRun: false, days: 90, removedRows: 5 })).toBe('удалено 5 событий старше 90 дней');
  });
});

describe('backup: ретенция раз в N запусков', () => {
  it('apply удаляет старое, защищённое остаётся, prune_run пишется с числами', () => {
    add('started', daysAgo(120));
    add('card_created', daysAgo(120));
    const receipted = add('started', daysAgo(120));
    store.receipts.once({ tool: 't', execute: () => ({ eventId: receipted.id }) });
    add('started', daysAgo(1));

    const result = backup({ store, now: NOW, pruneEvery: 1, apply: true });

    expect(result.retention).toMatchObject({ days: 90, dryRun: false, removedRows: 1 });
    expect(store.events.list({ kind: 'started', limit: 100 })).toHaveLength(2); // receipt + свежее
    expect(store.events.list({ kind: 'card_created', limit: 10 })).toHaveLength(1);
    const [event] = store.events.list({ kind: BACKUP_KINDS.pruneRun, limit: 10 });
    expect(event.payload).toMatchObject({ removedRows: 1 });
    expect(event.payload.sizeBytesBefore).toBeGreaterThan(0);
    expect(event.payload.sizeBytesAfter).toBeGreaterThan(0);
    expect(result.retention.event.id).toBe(event.id);
  });

  it('по умолчанию сухой прогон: не удаляет и не пишет prune_run', () => {
    add('started', daysAgo(120));

    const result = backup({ store, now: NOW, pruneEvery: 1 });

    expect(result.retention).toMatchObject({ dryRun: true, candidates: 1, removedRows: 0 });
    expect(store.events.list({ kind: 'started', limit: 10 })).toHaveLength(1);
    expect(store.events.list({ kind: BACKUP_KINDS.pruneRun, limit: 10 })).toHaveLength(0);
  });

  it('retentionDays 0 - хранить всё: ретенция пропускается', () => {
    store.settings.set('storage.retentionDays', 0);
    add('started', daysAgo(3650));

    const result = backup({ store, now: NOW, pruneEvery: 1, apply: true });

    expect(result.retention).toMatchObject({ days: 0, skipped: true });
    expect(store.events.list({ kind: 'started', limit: 10 })).toHaveLength(1);
    expect(store.events.list({ kind: BACKUP_KINDS.pruneRun, limit: 10 })).toHaveLength(0);
  });

  it('не due-запуск ретенцию не трогает', () => {
    add('started', daysAgo(120));

    const result = backup({ store, now: NOW, pruneEvery: 10, apply: true });

    expect(result.retention).toBeNull();
    expect(store.events.list({ kind: 'started', limit: 10 })).toHaveLength(1);
  });
});
