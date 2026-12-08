import type { UnitOfMeasure } from '../types';
import { db } from '../db/indexedDb';

import { syncQueue } from './SyncQueue';

export const TEMP_PRODUCT_PREFIX = 'local-product-';

export function isTempProductId(id: string | number | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith(TEMP_PRODUCT_PREFIX);
}

export interface OfflineProductDraftInput {
  name: string;
  unit: UnitOfMeasure;
  categoryId?: number;
}

/**
 * k684: свободный продукт без сети. Временный id живёт в Dexie и в очереди
 * синка; после ответа сервера `remapProductId` заменит его настоящим.
 */
export async function createOfflineProductDraft(
  input: OfflineProductDraftInput,
): Promise<{ id: string; name: string; unit: UnitOfMeasure }> {
  const id = `${TEMP_PRODUCT_PREFIX}${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  await db.products.put({
    id,
    name: input.name,
    unit: input.unit,
    category: '',
    categoryId: input.categoryId != null ? String(input.categoryId) : undefined,
    createdAt: now,
    updatedAt: now,
    syncStatus: 'pending',
  });
  await syncQueue.enqueue({
    entityType: 'product',
    entityId: id,
    action: 'create',
    payload: { name: input.name, unit: input.unit, categoryId: input.categoryId },
  });
  return { id, name: input.name, unit: input.unit };
}

/** Глубокая замена строкового id в payload/снимке (JSON-совместимые данные). */
function replaceDeep(value: unknown, from: string, to: string): { value: unknown; changed: boolean } {
  if (value === from) return { value: to, changed: true };
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((v) => {
      const r = replaceDeep(v, from, to);
      changed = changed || r.changed;
      return r.value;
    });
    return { value: next, changed };
  }
  if (value && typeof value === 'object') {
    let changed = false;
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const r = replaceDeep(v, from, to);
      changed = changed || r.changed;
      next[k] = r.value;
    }
    return { value: next, changed };
  }
  return { value, changed: false };
}

/**
 * k684: заменить временный id продукта настоящим во ВСЕХ ссылках:
 *  - локальный каталог (db.products),
 *  - составы блюд (db.recipes.ingredients[].ingredientId),
 *  - снимки состава приёма (db.compositionCache.snapshot),
 *  - payload’ы ещё не отправленной очереди.
 * Возвращает число затронутых записей — для тестов/диагностики.
 */
export async function remapProductId(tempId: string, realId: string): Promise<number> {
  if (!isTempProductId(tempId) || !realId || tempId === realId) return 0;
  let affected = 0;

  const product = await db.products.get(tempId);
  if (product) {
    await db.products.delete(tempId);
    await db.products.put({ ...product, id: realId, updatedAt: new Date().toISOString(), syncStatus: 'synced' });
    affected++;
  }

  const recipes = await db.recipes.toArray();
  for (const recipe of recipes) {
    let changed = false;
    const ingredients = (recipe.ingredients ?? []).map((ri) => {
      if (String(ri.ingredientId) !== tempId) return ri;
      changed = true;
      return { ...ri, ingredientId: realId };
    });
    if (changed) {
      await db.recipes.put({ ...recipe, ingredients, updatedAt: new Date().toISOString() });
      affected++;
    }
  }

  const composition = await db.compositionCache.toArray();
  for (const row of composition) {
    const r = replaceDeep(row.snapshot, tempId, realId);
    if (r.changed) {
      await db.compositionCache.put({ ...row, snapshot: r.value as Record<string, unknown> });
      affected++;
    }
  }

  const queue = await db.syncQueue.toArray();
  for (const item of queue) {
    const r = replaceDeep(item.payload, tempId, realId);
    if (r.changed) {
      await db.syncQueue.update(item.id, { payload: r.value as Record<string, unknown> });
      affected++;
    }
  }

  return affected;
}
