import { db } from '../db/indexedDb';
import type { LocalProduct } from '../db/schema';
import { syncQueue } from '../sync/SyncQueue';

import type { IRepository } from './IRepository';

/**
 * Задача offline-first-mobile, подзадача 5: запись ставит задачу на отправку.
 *
 * ДО ЭТОЙ ПРАВКИ: save() клал запись в Dexie и МОЛЧАЛ. Задача в очередь не
 * ставилась, поэтому `syncQueue` была вечно пуста, и `SyncManager.startAutoSync()`
 * крутился вхолостую — то есть офлайн-правка не доезжала до сервера никогда.
 *
 * Логика: сохранение всегда пишет в Dexie (источник правды офлайна) и ставит
 * задачу в очередь. Отправка — ответственность SyncManager, не репозитория:
 * иначе репозиторий начнёт знать про сеть и конфликты.
 */
export class OfflineProductRepository implements IRepository<LocalProduct> {
  async getAll(): Promise<LocalProduct[]> {
    return db.products.toArray();
  }

  async getById(id: string): Promise<LocalProduct | undefined> {
    return db.products.get(id);
  }

  async save(item: LocalProduct): Promise<void> {
    // syncStatus 'pending': данные на устройстве, но сервер о них не знает.
    const local: LocalProduct = { ...item, syncStatus: 'pending' };
    await db.products.put(local);
    await syncQueue.enqueue({
      entityType: 'product',
      entityId: String(item.id),
      action: item.id ? 'update' : 'create',
      payload: local as unknown as Record<string, unknown>,
    });
  }

  async delete(id: string): Promise<void> {
    await db.products.delete(id);
    // Удаление тоже надо дослать: иначе сервер оставит продукт, и он вернётся
    // при следующей дельта-синхронизации.
    await syncQueue.enqueue({
      entityType: 'product',
      entityId: String(id),
      action: 'delete',
      payload: {},
    });
  }

  async sync(): Promise<void> {
    // Синхронизация «сервер → локально» живёт в src/offline/catalogSync.ts:
    // там контракт дельты и версия. Здесь намеренно пусто, чтобы не было
    // ВТОРОГО пути записи каталога (именно это и породило текущий разрыв).
  }
}
