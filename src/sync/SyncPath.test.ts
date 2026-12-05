import { describe, it, expect } from 'vitest';

import { syncPathFor, isSyncableEntityType, resolveSyncRoute } from './SyncManager';

/**
 * Контракт адресов записи (задача offline-write-durability, подзадача 2).
 *
 * История: «Риск по синку» (tasks/bugs-ui-owner-list.md) — очередь строила путь
 * как `/${entityType}s/${id}`, и для shopping/checklist получались роуты,
 * которых на бэкенде нет. После этого карту чинили по одному адресу, и она
 * разъехалась с backend/controller ещё дважды:
 *
 *  - recipe: путь был `/recipes/{id}`, но на RecipeController запись объявлена
 *    на `/admin/recipes/{id}`; `/recipes/{id}` — ТОЛЬКО GET (405/404 на PUT);
 *  - shopping: тип был выброшен из карты целиком, хотя ShoppingExclusionController
 *    объявляет trip-scoped `/trips/{tripId}/shopping-exclusions` — то есть
 *    закупку можно (и нужно) слать, просто вложенной в поход.
 *
 * Теперь карта — «тип -> действие -> метод и путь», а полная сверка всех типов
 * и действий лежит в SyncManager.urls.test.ts. Здесь — точечные инварианты.
 */
describe('syncPathFor — путь серверного ресурса по типу сущности', () => {
  it('product → /admin/ingredients/{id} (IngredientController, а не /products/{id})', () => {
    expect(syncPathFor('product', '42')).toBe('/admin/ingredients/42');
  });

  it('recipe → /admin/recipes/{id} (на /recipes/{id} объявлен только GET)', () => {
    expect(syncPathFor('recipe', 'r1')).toBe('/admin/recipes/r1');
  });

  it('trip → /trips/{id}', () => {
    expect(syncPathFor('trip', '7')).toBe('/trips/7');
  });

  it('meal адресуется через свой поход: /trips/{id}', () => {
    expect(syncPathFor('meal', '7')).toBe('/trips/7');
  });

  it('shopping trip-scoped: /trips/{id}/shopping-exclusions (не /shopping)', () => {
    expect(syncPathFor('shopping', '7')).toBe('/trips/7/shopping-exclusions');
    expect(syncPathFor('shopping', '7')).not.toContain('/shopping/');
  });

  it('checklist → /trips/{id}/checklist-bought (PUT всего набора, ChecklistBoughtController)', () => {
    expect(syncPathFor('checklist', '7')).toBe('/trips/7/checklist-bought');
    expect(syncPathFor('checklist', '7')).not.toContain('checklists');
  });

  it('create адресует коллекцию, update/delete — конкретный объект', () => {
    // Раньше одна функция «тип → путь» давала на create адрес с выдуманным id.
    expect(resolveSyncRoute({ entityType: 'recipe', entityId: 'r1', action: 'create' }))
      .toEqual({ method: 'post', path: '/admin/recipes' });
    expect(resolveSyncRoute({ entityType: 'recipe', entityId: 'r1', action: 'update' }))
      .toEqual({ method: 'put', path: '/admin/recipes/r1' });
    expect(resolveSyncRoute({ entityType: 'trip', entityId: '7', action: 'create' }))
      .toEqual({ method: 'post', path: '/trips' });
  });

  it('shopping/delete требует ingredientId в payload: без него не отправляется', () => {
    // Без ingredientId непонятно, какую позицию снимать: лучше пометить
    // «не поддерживается», чем удалить не то.
    expect(resolveSyncRoute({ entityType: 'shopping', entityId: '7', action: 'delete', payload: {} })).toBeNull();
    expect(resolveSyncRoute({
      entityType: 'shopping', entityId: '7', action: 'delete', payload: { ingredientId: 'ing42' },
    })).toEqual({ method: 'del', path: '/trips/7/shopping-exclusions/ing42' });
  });

  it('неизвестный тип возвращает null, а не выдуманный путь', () => {
    expect(syncPathFor('bogus', '1')).toBeNull();
    expect(syncPathFor('', '1')).toBeNull();
    expect(resolveSyncRoute({ entityType: 'bogus', entityId: '1', action: 'update' })).toBeNull();
  });

  it('неизвестное действие тоже null (не отправляем наугад)', () => {
    expect(resolveSyncRoute({ entityType: 'trip', entityId: '1', action: 'upsert' })).toBeNull();
  });

  it('не ломается на id с тире и UUID', () => {
    expect(syncPathFor('trip', 'trip-1764783000000-1')).toBe('/trips/trip-1764783000000-1');
    expect(syncPathFor('product', '550e8400-e29b-41d4-a716-446655440000'))
      .toBe('/admin/ingredients/550e8400-e29b-41d4-a716-446655440000');
  });

  it('кодирует id в сегменте пути (слэш/пробел не ломают адрес)', () => {
    expect(syncPathFor('trip', 'a/b c')).toBe('/trips/a%2Fb%20c');
  });

  it('покрывает все типы из SyncQueueItem.entityType', () => {
    const types = ['product', 'recipe', 'trip', 'meal', 'shopping', 'checklist'] as const;
    for (const t of types) {
      expect(isSyncableEntityType(t)).toBe(true);
      expect(syncPathFor(t, '1')).not.toBeNull();
    }
  });

  it('isSyncableEntityType не считает типами унаследованные свойства Object', () => {
    expect(isSyncableEntityType('toString')).toBe(false);
    expect(isSyncableEntityType('constructor')).toBe(false);
  });
});
