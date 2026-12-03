import { db } from '../db/indexedDb';
import type { SyncQueueItem } from '../db/schema';

/**
 * Очередь синхронизации.
 *
 * Задача offline-storage-unify (подзадача 5): добавлен **строгий порядок на поход**.
 * Это не формальность — гонку «быстрые правки подряд уходят не в том порядке»
 * уже чинили в `tripStaging.ts` (там для этого цепочка промисов + номер
 * последовательности), и она возвращалась. При переносе на общую очередь
 * старое решение нельзя просто выбросить.
 *
 * Почему `timestamp` перестал быть `Date.now()`: две правки могут попасть в
 * одну миллисекунду, и сортировка по времени склеит их в произвольном порядке.
 * Поэтому номер выдаётся синхронно в момент постановки в очередь (монотонный
 * счётчик), а сортировка идёт по нему.
 */
export class SyncQueue {
  /** Источник порядка: инкремент синхронный, без ожиданий. */
  private seqCounter = 0;

  async enqueue(item: Omit<SyncQueueItem, 'id' | 'timestamp' | 'retries'>): Promise<void> {
    const queueItem: SyncQueueItem = {
      ...item,
      id: crypto.randomUUID(),
      // Монотонный номер, а не Date.now(): две операции в одну миллисекунду
      // получают разные метки, и порядок остаётся тем, в котором их вызвали.
      timestamp: ++this.seqCounter,
      retries: 0,
    };
    await db.syncQueue.add(queueItem);
  }

  async getAll(): Promise<SyncQueueItem[]> {
    return db.syncQueue.orderBy('timestamp').toArray();
  }

  /**
   * Ожидающие операции конкретной сущности в порядке постановки.
   * Нужно для проверки порядка (тесты) и для UI «что не дослано».
   */
  async pendingFor(entityType: string, entityId: string): Promise<SyncQueueItem[]> {
    const all = await this.getAll();
    return all.filter((i) => i.entityType === entityType && i.entityId === entityId);
  }

  async remove(id: string): Promise<void> {
    await db.syncQueue.delete(id);
  }

  async incrementRetry(id: string, error: string): Promise<void> {
    const item = await db.syncQueue.get(id);
    if (item) {
      await db.syncQueue.update(id, { retries: item.retries + 1, lastError: error });
    }
  }
}

export const syncQueue = new SyncQueue();
