import { db } from '../db/indexedDb';
import type { LocalRecipe } from '../db/schema';
import { syncQueue } from '../sync/SyncQueue';

import type { IRepository } from './IRepository';

/**
 * Задача offline-first-mobile, подзадача 5: запись ставит задачу на отправку.
 *
 * Раньше save()/delete() только писали в Dexie — очередь синка оставалась
 * пустой, и правка рецепта офлайн не доезжала до сервера никогда.
 */
export class OfflineRecipeRepository implements IRepository<LocalRecipe> {
  async getAll(): Promise<LocalRecipe[]> { return db.recipes.toArray(); }

  async getById(id: string): Promise<LocalRecipe | undefined> { return db.recipes.get(id); }

  async save(item: LocalRecipe): Promise<void> {
    const local: LocalRecipe = { ...item, syncStatus: 'pending' };
    await db.recipes.put(local);
    await syncQueue.enqueue({
      entityType: 'recipe',
      entityId: String(item.id),
      action: 'update',
      payload: local as unknown as Record<string, unknown>,
    });
  }

  async delete(id: string): Promise<void> {
    await db.recipes.delete(id);
    // Без досылки удаления сервер оставит рецепт, и дельта вернёт его обратно.
    await syncQueue.enqueue({
      entityType: 'recipe',
      entityId: String(id),
      action: 'delete',
      payload: {},
    });
  }

  async sync(): Promise<void> {
    // Каталог сервер → локально: src/offline/catalogSync.ts (там версия и дельта).
    // Здесь намеренно пусто, чтобы не появилось второго пути записи.
  }
}
