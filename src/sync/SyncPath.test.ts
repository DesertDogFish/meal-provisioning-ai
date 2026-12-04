import { describe, it, expect } from 'vitest';

import { syncPathFor, isSyncableEntityType } from './SyncManager';

/**
 * «Риск по синку» (tasks/bugs-ui-owner-list.md): очередь офлайн-изменений
 * строила путь как `/${entityType}s/${id}`. Для `shopping` и `checklist` это
 * давало `/shoppings/1` и `/checklists/1` — таких роутов на бэкенде нет,
 * поэтому отправка падала и оседала в retry навсегда.
 *
 * Контракт явной карты путей:
 *  - множественное число образуется не приписыванием «s» (shopping, checklist);
 *  - неизвестный тип → null (не отправлять наугад);
 *  - все типы из SyncQueueItem.entityType покрыты.
 */
describe('syncPathFor — путь серверного ресурса по типу сущности', () => {
  it('product → /admin/ingredients/{id}', () => {
    expect(syncPathFor('product', '42')).toBe('/admin/ingredients/42');
  });

  it('recipe → /recipes/{id}', () => {
    expect(syncPathFor('recipe', 'r1')).toBe('/recipes/r1');
  });

  it('trip → /trips/{id}', () => {
    expect(syncPathFor('trip', '7')).toBe('/trips/7');
  });

  it('meal адресуется через свой поход: /trips/{id}', () => {
    expect(syncPathFor('meal', '7')).toBe('/trips/7');
  });

  it('shopping УДАЛЁН из карты: такого роута на бэкенде нет (offline-first-mobile п.5)', () => {
    // Раньше здесь проверялось `/shopping/{id}`. Но эндпоинта /shopping на
    // бэкенде НЕТ: каждый элемент закупки уходил в 404 и вечно ретраился,
    // забивая очередь мусором. Закупка живёт внутри похода и синхронизируется
    // trip-scoped путём. Тест теперь фиксирует именно это — что тип не
    // отправляется наугад, а возвращает null.
    expect(syncPathFor('shopping', 's1')).toBeNull();
  });

  it('checklist → /trips/{id}/checklist-bought (PUT всего набора, ChecklistBoughtController)', () => {
    expect(syncPathFor('checklist', '7')).toBe('/trips/7/checklist-bought');
    expect(syncPathFor('checklist', '7')).not.toContain('checklists');
  });

  it('неизвестный тип возвращает null, а не выдуманный путь', () => {
    expect(syncPathFor('bogus', '1')).toBeNull();
    expect(syncPathFor('', '1')).toBeNull();
  });

  it('не ломается на id с тире и UUID', () => {
    expect(syncPathFor('trip', 'trip-1764783000000-1')).toBe('/trips/trip-1764783000000-1');
    expect(syncPathFor('product', '550e8400-e29b-41d4-a716-446655440000'))
      .toBe('/admin/ingredients/550e8400-e29b-41d4-a716-446655440000');
  });

  it('покрывает все СИНХРОНИЗИРУЕМЫЕ типы из SyncQueueItem.entityType', () => {
    // shopping исключён осознанно: роута на бэкенде нет (см. тест выше),
    // поэтому тип остаётся в схеме очереди для совместимости старых записей,
    // но путь для него не строится.
    const types = ['product', 'recipe', 'trip', 'meal', 'checklist'] as const;
    for (const t of types) {
      expect(isSyncableEntityType(t)).toBe(true);
      expect(syncPathFor(t, '1')).not.toBeNull();
    }
    expect(syncPathFor('shopping', '1')).toBeNull();
  });

  it('isSyncableEntityType не считает типами унаследованные свойства Object', () => {
    expect(isSyncableEntityType('toString')).toBe(false);
    expect(isSyncableEntityType('constructor')).toBe(false);
  });
});
