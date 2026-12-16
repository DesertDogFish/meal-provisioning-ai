



import type { PriceSyncStatus, UnitOfMeasure } from '../../types';
import { pluralize } from '../../utils/pluralize';
import { humanizeUnit, productsWord } from '../../utils/text';




export interface ProductRow {
  id: string;
  name: string;
  unit: UnitOfMeasure;
  category: string;
  categoryId?: string;
  code?: string;
  packSize?: number;
  roundToPacks?: boolean;
  kcalPer100g?: number;
  pieceWeightG?: number;
  categoryName: string;
  imageUrl?: string | null;
  currentPrice?: {
    value: number;
    currency: string;
    source: string;
    effectiveFrom?: string;
  };
  usageRecipes: number;
  /** BOUND/UNBOUND — выбран ли источник цены (привязка к позиции ЕМИСС). */
  bindingStatus: string;
  /** Код позиции локального справочника ЕМИСС (ingredients.emis_code, V26). */
  emisCode?: string | null;
  /** Название привязанной позиции ЕМИСС. */
  emisName?: string | null;
  /** Синхронизирована ли цена из ЕМИСС: NOT_LINKED / NO_DATA / SYNCED. */
  priceSyncStatus?: PriceSyncStatus | string;
  /**
   * KB-8: сколько ЕЩЁ глобальных продуктов привязано к той же позиции ЕМИСС
   * (ProductResponse.emisSharedCount = всего − 1). 0/null/undefined — позиция только у этого
   * продукта, значок не показываем; иначе значок рисуется со счётчиком «всего продуктов».
   */
  emisSharedCount?: number | null;
}

/**
 * Подпись колонки «Синхронизация» (bugs-products-catalog п.2, решение владельца
 * 03.11.2026): текстовые статусы (PRICE_SYNC_LABELS «да, из ЕМИСС» / «нет данных» /
 * «не привязан») зашумляли витрину — удалены. В колонке остаётся ТОЛЬКО иконка
 * линка со счётчиком продуктов на позиции ЕМИСС (KB-8): есть привязка (emisCode) —
 * иконка показывается всегда, и при одной ссылке; нет привязки — ячейка пустая.
 * Статусы NOT_LINKED/BOUND по-прежнему доступны через фильтр «Интеграция».
 */

export type ProductSortKey = 'name' | 'category' | 'unit' | 'price' | 'usage';

export interface ProductFilters {
  query: string;
  categories: string[];       // categoryName список выбранных
  unit: string;               // '' | UnitOfMeasure
  priceStatus: string;        // '' | HAS_PRICE | NO_PRICE
  bindingStatus: string;      // '' | BOUND | UNBOUND
  usageStatus: string;        // '' | USED | UNUSED
}

export const EMPTY_FILTERS: ProductFilters = {
  query: '',
  categories: [],
  unit: '',
  priceStatus: '',
  bindingStatus: '',
  usageStatus: '',
};

/**
 * Фильтрация + сортировка списка продуктов (чистая функция — тестируется напрямую).
 */
export function filterAndSortProducts(
  products: ProductRow[],
  filters: ProductFilters,
  sortKey: ProductSortKey,
  sortDir: 'asc' | 'desc',
): ProductRow[] {
  let result = [...products];

  if (filters.query) {
    const q = filters.query.toLowerCase();
    result = result.filter(p =>
      p.name.toLowerCase().includes(q) ||
      (p.code && p.code.toLowerCase().includes(q))
    );
  }

  if (filters.categories.length > 0) {
    result = result.filter(p => filters.categories.includes(p.categoryName));
  }

  if (filters.unit) {
    result = result.filter(p => p.unit === filters.unit);
  }

  if (filters.priceStatus === 'HAS_PRICE') {
    result = result.filter(p => p.currentPrice);
  } else if (filters.priceStatus === 'NO_PRICE') {
    result = result.filter(p => !p.currentPrice);
  }

  if (filters.bindingStatus === 'BOUND') {
    result = result.filter(p => p.bindingStatus === 'BOUND');
  } else if (filters.bindingStatus === 'UNBOUND') {
    result = result.filter(p => p.bindingStatus === 'UNBOUND');
  }

  if (filters.usageStatus === 'USED') {
    result = result.filter(p => p.usageRecipes > 0);
  } else if (filters.usageStatus === 'UNUSED') {
    result = result.filter(p => p.usageRecipes === 0);
  }

  result.sort((a, b) => {
    let aVal: string | number, bVal: string | number;
    switch (sortKey) {
      case 'name':
        aVal = a.name;
        bVal = b.name;
        break;
      case 'category':
        aVal = a.categoryName;
        bVal = b.categoryName;
        break;
      case 'unit':
        aVal = a.unit;
        bVal = b.unit;
        break;
      case 'price':
        aVal = a.currentPrice?.value || 0;
        bVal = b.currentPrice?.value || 0;
        break;
      case 'usage':
        aVal = a.usageRecipes;
        bVal = b.usageRecipes;
        break;
    }
    if (typeof aVal === 'string' && typeof bVal === 'string') {
      const cmp = aVal.localeCompare(bVal, 'ru');
      return sortDir === 'asc' ? cmp : -cmp;
    }
    if (aVal < bVal) return sortDir === 'asc' ? -1 : 1;
    if (aVal > bVal) return sortDir === 'asc' ? 1 : -1;
    return 0;
  });

  return result;
}

interface ProductTableProps {
  products: ProductRow[];
  filters: ProductFilters;
  onEdit: (product: ProductRow) => void;
  onDelete: (product: ProductRow) => void;
  onResetFilters: () => void;
}

/**
 * Таблица продуктов: сортируемые колонки, empty state, чип дубль-статуса.
 * Сортировка живёт внутри компонента, фильтрация — снаружи (через props.filters).
 */
