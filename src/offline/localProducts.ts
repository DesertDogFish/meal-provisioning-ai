import { db } from '../db/indexedDb';
import type { LocalProduct } from '../db/schema';
import type { UnitOfMeasure } from '../types';

/**
 * Задача B (канбан k318, родитель k307 «офлайн на всех экранах»): чтение локального
 * каталога продуктов для экрана «Продукты» без сети.
 *
 * Таблица `db.products` (Dexie) наполняется `src/offline/catalogSync.ts`; здесь —
 * только чтение, БЕЗ побочных эффектов и без сети (тот же принцип, что у tripCache).
 *
 * Форма строки — «как пришло бы от API» (`ProductPayloadRow` в ProductsPage):
 * категория — и именем (`categoryName`), и объектом `category: {id, name}`, чтобы
 * штатный маппинг `toProductRows` в ProductsPage отработал ровно тот же путь, что
 * и онлайн. `usageRecipes` в локальной схеме не хранится — 0 («не используется»).
 */

/** Строка локального продукта в форме ответа GET /admin/products. */
export interface LocalProductPayloadRow {
  id: string;
  name: string;
  unit: UnitOfMeasure;
  /** В форме ответа название есть и здесь — так его читает toProductRows. */
  categoryName: string;
  /** Вложенная категория бэкенда: объект, а не строка (в ProductRow — уже имя). */
  category?: { id?: string; name?: string } | null;
  categoryId?: string;
  code?: string;
  packSize?: number;
  roundToPacks?: boolean;
  kcalPer100g?: number;
  pieceWeightG?: number;
  emisCode?: string | null;
  /** BOUND — есть привязка к позиции ЕМИСС (emisCode), иначе UNBOUND. */
  bindingStatus: string;
  usageRecipes: number;
}

function toPayloadRow(p: LocalProduct): LocalProductPayloadRow {
  const categoryName = p.category ?? '';
  return {
    id: String(p.id),
    name: p.name,
    unit: p.unit as UnitOfMeasure,
    categoryName,
    // Объект категории — чтобы ProductsPage понял её id, как от бэкенда.
    category: p.categoryId != null ? { id: p.categoryId, name: categoryName } : null,
    categoryId: p.categoryId,
    packSize: p.packSize,
    roundToPacks: p.roundToPacks,
    kcalPer100g: p.kcalPer100g,
    pieceWeightG: p.pieceWeightG,
    emisCode: p.emisCode ?? null,
    bindingStatus: p.emisCode ? 'BOUND' : 'UNBOUND',
    usageRecipes: 0,
  };
}

/**
 * Прочитать локальный каталог продуктов. НИКОГДА не бросает: ошибка Dexie
 * (закрытая/заблокированная БД, приватный режим без IndexedDB) → пустой массив,
 * и экран покажет штатную ошибку, как и до офлайн-ветки.
 */
export async function readLocalProducts(): Promise<LocalProductPayloadRow[]> {
  try {
    const rows = await db.products.toArray();
    return (rows ?? []).map(toPayloadRow);
  } catch (err) {
    console.warn('Не удалось прочитать локальный каталог продуктов:', err);
    return [];
  }
}
