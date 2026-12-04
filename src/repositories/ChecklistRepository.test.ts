import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';

import Dexie from 'dexie';

import { db } from '../db/indexedDb';
import { ChecklistRepository } from './ChecklistRepository';

/**
 * Задача offline-storage-unify, подзадачи 2–3.
 *
 * Приёмка:
 * - открытие БД v1 → v2 не теряет данные (миграция щадящая);
 * - поведение ChecklistRepository совпадает с localStorage-версией из
 *   tripStaging (включая семантику «amount <= 0 = удаление»).
 */

beforeEach(async () => {
  await Promise.all([
    db.checklistBought.clear(),
    db.checklistActual.clear(),
    db.dirtyFlags.clear(),
  ]);
});

describe('Dexie v2 — схема под «взято»/факт', () => {
  it('новые таблицы существуют', () => {
    expect(db.checklistBought).toBeDefined();
    expect(db.checklistActual).toBeDefined();
    expect(db.dirtyFlags).toBeDefined();
    // v2 добавила таблицы «взято»/факта; v3 (offline-first-mobile п.1) —
    // служебную `meta` для версии каталога. Проверяем «не ниже», а не точное
    // равенство: иначе каждый следующий шаг схемы ломал бы этот тест.
    expect(db.verno).toBeGreaterThanOrEqual(2);
  });

  it('миграция v1 → v2 сохраняет данные старых таблиц', async () => {
    // Отдельная БД: создаём на v1, пишем данные, открываем на v2 —
    // так проверяется именно миграция, а не свежая установка.
    const name = 'MigrationProbeDB';
    await Dexie.delete(name);

    const v1 = new Dexie(name);
    v1.version(1).stores({
      products: 'id, name, category, syncStatus',
      auth: 'key',
    });
    await v1.open();
    await v1.table('products').put({ id: 'p1', name: 'Гречка', category: 'Зерновые', syncStatus: 'synced' });
    await v1.table('auth').put({ key: 'tokens', accessToken: 'a', refreshToken: 'r', savedAt: 1 });
    v1.close();

    const v2 = new Dexie(name);
    v2.version(1).stores({
      products: 'id, name, category, syncStatus',
      auth: 'key',
    });
    v2.version(2).stores({
      checklistBought: '[tripId+key], tripId, key, taken',
      checklistActual: '[tripId+key], tripId, key, qty',
      dirtyFlags: '[tripId+scope], tripId, scope, dirty',
    });
    await v2.open();

    const products = await v2.table('products').toArray();
    const auth = await v2.table('auth').toArray();
    expect(products).toHaveLength(1);
    expect(products[0].name).toBe('Гречка');
    expect(auth).toHaveLength(1);
    expect(await v2.table('checklistBought').count()).toBe(0);

    v2.close();
    await Dexie.delete(name);
  });
});

describe('ChecklistRepository — паритет с tripStaging', () => {
  it('«взято»: пусто → Set()', async () => {
    expect(await ChecklistRepository.loadBought('t1')).toEqual(new Set());
  });

  it('«взято»: запись и чтение', async () => {
    await ChecklistRepository.setBought('t1', new Set(['ing1', 'ing2']));
    expect(await ChecklistRepository.loadBought('t1')).toEqual(new Set(['ing1', 'ing2']));
  });

  it('«взято»: это ЗАМЕНА, а не merge — снятая галочка исчезает', async () => {
    await ChecklistRepository.setBought('t1', new Set(['ing1', 'ing2']));
    await ChecklistRepository.setBought('t1', new Set(['ing1']));
    expect(await ChecklistRepository.loadBought('t1')).toEqual(new Set(['ing1']));
  });

  it('«взято»: походы не смешиваются', async () => {
    await ChecklistRepository.setBought('t1', new Set(['a']));
    await ChecklistRepository.setBought('t2', new Set(['b']));
    expect(await ChecklistRepository.loadBought('t1')).toEqual(new Set(['a']));
    expect(await ChecklistRepository.loadBought('t2')).toEqual(new Set(['b']));
  });

  it('факт: обычное значение сохраняется', async () => {
    await ChecklistRepository.setActualQty('t1', 'ing1', { amount: 0.5, unit: 'KG' });
    expect(await ChecklistRepository.loadActualQty('t1')).toEqual({ ing1: { amount: 0.5, unit: 'KG' } });
  });

  it('факт: amount <= 0 удаляет запись (паритет: ноль = «не задано»)', async () => {
    await ChecklistRepository.setActualQty('t1', 'ing1', { amount: 0.5, unit: 'KG' });
    await ChecklistRepository.setActualQty('t1', 'ing1', { amount: 0, unit: 'KG' });
    expect(await ChecklistRepository.loadActualQty('t1')).toEqual({});
  });

  it('факт: пустая единица удаляет запись', async () => {
    await ChecklistRepository.setActualQty('t1', 'ing1', { amount: 1, unit: '' });
    expect(await ChecklistRepository.loadActualQty('t1')).toEqual({});
  });

  it('факт: null удаляет запись', async () => {
    await ChecklistRepository.setActualQty('t1', 'ing1', { amount: 2, unit: 'PCS' });
    await ChecklistRepository.setActualQty('t1', 'ing1', null);
    expect(await ChecklistRepository.loadActualQty('t1')).toEqual({});
  });

  it('флаги «не дослано» переключаются', async () => {
    expect(await ChecklistRepository.isDirty('t1', 'bought')).toBe(false);
    await ChecklistRepository.markDirty('t1', 'bought', true);
    expect(await ChecklistRepository.isDirty('t1', 'bought')).toBe(true);
    await ChecklistRepository.markDirty('t1', 'bought', false);
    expect(await ChecklistRepository.isDirty('t1', 'bought')).toBe(false);
  });

  it('флаги bought и actualQty независимы', async () => {
    await ChecklistRepository.markDirty('t1', 'bought', true);
    expect(await ChecklistRepository.isDirty('t1', 'actualQty')).toBe(false);
  });

  it('forgetTrip чистит всё по походу и не трогает соседние', async () => {
    await ChecklistRepository.setBought('t1', new Set(['a']));
    await ChecklistRepository.setActualQty('t1', 'i1', { amount: 1, unit: 'KG' });
    await ChecklistRepository.markDirty('t1', 'bought', true);
    await ChecklistRepository.setBought('t2', new Set(['b']));

    await ChecklistRepository.forgetTrip('t1');

    expect(await ChecklistRepository.loadBought('t1')).toEqual(new Set());
    expect(await ChecklistRepository.loadActualQty('t1')).toEqual({});
    expect(await ChecklistRepository.isDirty('t1', 'bought')).toBe(false);
    expect(await ChecklistRepository.loadBought('t2')).toEqual(new Set(['b']));
  });
});
