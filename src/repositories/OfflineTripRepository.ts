import { db } from '../db/indexedDb';
import type { LocalTrip } from '../db/schema';
import { syncQueue } from '../sync/SyncQueue';

import type { IRepository } from './IRepository';

/**
 * Задача offline-first-mobile, подзадача 5: запись ставит задачу на отправку.
 *
 * Поход — единица офлайн-данных (решение владельца), и его правки важнее всех:
 * именно их человек делает в магазине без связи.
 */
export class OfflineTripRepository implements IRepository<LocalTrip> {
  async getAll(): Promise<LocalTrip[]> { return db.trips.toArray(); }

  async getById(id: string): Promise<LocalTrip | undefined> { return db.trips.get(id); }

  async save(item: LocalTrip): Promise<void> {
    const local: LocalTrip = { ...item, syncStatus: 'pending' };
    await db.trips.put(local);
    await syncQueue.enqueue({
      entityType: 'trip',
      entityId: String(item.id),
      action: 'update',
      payload: local as unknown as Record<string, unknown>,
    });
  }

  async delete(id: string): Promise<void> {
    await db.trips.delete(id);
    await syncQueue.enqueue({
      entityType: 'trip',
      entityId: String(id),
      action: 'delete',
      payload: {},
    });
  }

  async sync(): Promise<void> {
    // Походы тянутся в TripLoader (как и раньше). Второй путь здесь не нужен.
  }
}
