import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DEVICE_ID_STORAGE_KEY } from '../sync/deviceId';

import { ProvisionDB } from './indexedDb';

/**
 * k1717: у пользователя в WebView может жить база v5 без deviceId/updatedAt.
 * Открытие новой версии обязано ДОПИСАТЬ поля, а не потерять очередь.
 *
 * База отдельного имени: боевой singleton `db` открыт под своим именем и
 * трогать его в этом тесте нельзя.
 */
const MIGRATION_DB = 'ProvisionDB-migration-k1717';

interface LegacyQueueRow {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  payload: Record<string, unknown>;
  timestamp: number;
  retries: number;
}

/** Создать базу ровно в том виде, в каком её оставляет версия 5. */
async function seedVersion5(rows: LegacyQueueRow[]): Promise<void> {
  const old = new Dexie(MIGRATION_DB);
  old.version(5).stores({
    syncQueue: 'id, entityType, entityId, timestamp',
    syncBase: 'scope, entityType, capturedAt',
    syncJournal: 'id, at, entityType, entityId, outcome',
  });
  await old.open();
  await old.table('syncQueue').bulkAdd(rows);
  await old.table('syncBase').add({
    scope: 'composition:t1/42',
    entityType: 'composition',
    data: { items: [] },
    capturedAt: 1,
  });
  old.close();
}

/** timestamp очереди хранится в микросекундах (SyncQueue.stamp). */
const legacyRow = (id: string, timestampMs: number): LegacyQueueRow => ({
  id,
  entityType: 'composition',
  entityId: 't1/42',
  action: 'update',
  payload: { items: [] },
  timestamp: timestampMs * 1000,
  retries: 0,
});

describe('ProvisionDB v8 — миграция старой базы (k1717/k1697/k2926)', () => {
  let opened: ProvisionDB | null = null;

  beforeEach(async () => {
    await Dexie.delete(MIGRATION_DB);
    localStorage.clear();
  });

  afterEach(async () => {
    opened?.close();
    opened = null;
    await Dexie.delete(MIGRATION_DB);
  });

  it('очередь v5 не теряется, а элементы получают deviceId/updatedAt', async () => {
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, 'legacy-device');
    const firstMs = 1_796_950_000_000;
    await seedVersion5([legacyRow('q1', firstMs), legacyRow('q2', firstMs + 111)]);

    opened = new ProvisionDB(MIGRATION_DB);
    await opened.open();

    expect(opened.verno).toBe(8);
    const items = await opened.syncQueue.orderBy('timestamp').toArray();
    expect(items).toHaveLength(2);
    // timestamp (мкс) переведён в миллисекунды, а не скопирован как есть.
    expect(items[0]).toMatchObject({ id: 'q1', deviceId: 'legacy-device', updatedAt: firstMs });
    expect(items[1]).toMatchObject({ id: 'q2', deviceId: 'legacy-device', updatedAt: firstMs + 111 });
    // Соседние таблицы v5 остались на месте.
    expect(await opened.syncBase.count()).toBe(1);
  });

  it('уже заполненные deviceId/updatedAt не перезаписываются', async () => {
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, 'current-device');
    const row = { ...legacyRow('q3', 333), deviceId: 'other-device', updatedAt: 444 };
    await seedVersion5([row as LegacyQueueRow]);

    opened = new ProvisionDB(MIGRATION_DB);
    await opened.open();

    expect(await opened.syncQueue.get('q3')).toMatchObject({
      deviceId: 'other-device',
      updatedAt: 444,
    });
  });
});
