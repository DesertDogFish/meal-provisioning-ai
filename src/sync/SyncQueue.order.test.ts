import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';

import { db } from '../db/indexedDb';

import { SyncQueue } from './SyncQueue';

/**
 * Задача offline-storage-unify, подзадача 5.
 *
 * Приёмка: тест на ПОРЯДОК — быстрые правки подряд уходят в правильном порядке.
 *
 * Почему это критично: гонку «правки уходят не в том порядке» уже чинили в
 * tripStaging (цепочка промисов + номер последовательности). Если при переносе
 * на общую очередь номер не выдавать синхронно, гонка вернётся.
 */
describe('SyncQueue — строгий порядок на поход', () => {
  let queue: SyncQueue;

  beforeEach(async () => {
    await db.syncQueue.clear();
    queue = new SyncQueue();
  });

  it('порядок постановки сохраняется', async () => {
    await queue.enqueue({ entityType: 'checklist', entityId: 't1', action: 'update', payload: { step: 1 } });
    await queue.enqueue({ entityType: 'checklist', entityId: 't1', action: 'update', payload: { step: 2 } });
    await queue.enqueue({ entityType: 'checklist', entityId: 't1', action: 'update', payload: { step: 3 } });

    const pending = await queue.pendingFor('checklist', 't1');
    expect(pending.map((i) => i.payload.step)).toEqual([1, 2, 3]);
  });

  it('две операции в одну миллисекунду не перемешиваются', async () => {
    // Без монотонного счётчика обе получили бы одинаковый Date.now()
    // и порядок стал бы произвольным — это и есть тест на регрессию гонки.
    const a = queue.enqueue({ entityType: 'checklist', entityId: 't1', action: 'update', payload: { n: 'a' } });
    const b = queue.enqueue({ entityType: 'checklist', entityId: 't1', action: 'update', payload: { n: 'b' } });
    await Promise.all([a, b]);

    const pending = await queue.pendingFor('checklist', 't1');
    expect(pending.map((i) => i.payload.n)).toEqual(['a', 'b']);
  });

  it('порядок разных походов независим', async () => {
    await queue.enqueue({ entityType: 'checklist', entityId: 't1', action: 'update', payload: { s: 1 } });
    await queue.enqueue({ entityType: 'checklist', entityId: 't2', action: 'update', payload: { s: 9 } });
    await queue.enqueue({ entityType: 'checklist', entityId: 't1', action: 'update', payload: { s: 2 } });

    expect((await queue.pendingFor('checklist', 't1')).map((i) => i.payload.s)).toEqual([1, 2]);
    expect((await queue.pendingFor('checklist', 't2')).map((i) => i.payload.s)).toEqual([9]);
  });

  it('getAll отдаёт всё в порядке постановки (сквозь походы)', async () => {
    await queue.enqueue({ entityType: 'checklist', entityId: 't2', action: 'update', payload: { s: 1 } });
    await queue.enqueue({ entityType: 'checklist', entityId: 't1', action: 'update', payload: { s: 2 } });
    await queue.enqueue({ entityType: 'trip', entityId: 'x', action: 'update', payload: { s: 3 } });

    expect((await queue.getAll()).map((i) => i.payload.s)).toEqual([1, 2, 3]);
  });

  it('после удаления оставшиеся сохраняют порядок', async () => {
    await queue.enqueue({ entityType: 'checklist', entityId: 't1', action: 'update', payload: { s: 1 } });
    await queue.enqueue({ entityType: 'checklist', entityId: 't1', action: 'update', payload: { s: 2 } });
    await queue.enqueue({ entityType: 'checklist', entityId: 't1', action: 'update', payload: { s: 3 } });

    const pending = await queue.pendingFor('checklist', 't1');
    await queue.remove(pending[1].id);

    expect((await queue.pendingFor('checklist', 't1')).map((i) => i.payload.s)).toEqual([1, 3]);
  });
});
