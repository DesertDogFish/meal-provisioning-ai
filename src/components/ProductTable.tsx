import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit2, Trash2, Share2 } from 'lucide-react';

import type { PriceSyncStatus, UnitOfMeasure } from '../types';
import { pluralize } from '../utils/pluralize';
import { humanizeUnit, productsWord } from '../utils/text';

import { ProductThumb } from './ProductThumb';
import { Button } from './Button';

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
export function ProductTable({ products, filters, onEdit, onDelete, onResetFilters }: ProductTableProps) {
  const [sortKey, setSortKey] = useState<ProductSortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleSort = (key: ProductSortKey) => {
    if (sortKey === key) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const sorted = useMemo(
    () => filterAndSortProducts(products, filters, sortKey, sortDir),
    [products, filters, sortKey, sortDir],
  );

  const sortIndicator = (key: ProductSortKey) =>
    sortKey === key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '';

  const formatPrice = (price?: { value: number; currency: string; source: string }) => {
    // bugs-products-catalog п.3: в поле «Цена» — только сумма. Чип источника
    // («ЕМИСС»/«API»/«ручная») убран; цены нет — ячейка пустая (поиск таких
    // позиций — фильтр «Цена: есть/нет»).
    if (!price) return null;
    return (
      <span style={{ color: 'var(--text)' }}>
        {/* Plan plans/2026-10-30-mobile-workflow-ux.md (подзадача 9): цены везде «₽» —
            «30 RUB» в карточках продуктов был контент-баг (виден и на десктопе). */}
        <span className="keep-num">{price.value.toLocaleString('ru-RU')}{'\u00A0'}₽</span>
      </span>
    );
  };

  /**
   * k410: подпись к числу блюд в колонке «В рецептах». Голая цифра не
   * говорила, чего 3; «Используется в 3 блюда» неверно — здесь
   * предложный падеж: «в 1 блюде / в 3 блюдах / в 5 блюдах».
   */
  const prepositionalDishes = (n: number): string =>
    `в ${n} ${pluralize(n, ['блюде', 'блюдах', 'блюдах'])}`;

  /**
   * Колонка «Синхронизация» (bugs-products-catalog п.2): только иконка линка со
   * счётчиком продуктов на позиции ЕМИСС. Нет привязки (NOT_LINKED / нет emisCode)
   * — ячейка ПУСТАЯ. Иконка показывается при любом числе ссылок, включая одну
   * (раньше — только от двух, emisSharedCount > 0). NO_DATA отдельно не
   * подсвечивается: у такой позиции просто пустая цена (п.3).
   */
  const formatSyncStatus = (product: ProductRow) => {
    const status = String(product.priceSyncStatus ?? (product.emisCode ? 'NO_DATA' : 'NOT_LINKED'));
    const linked = Boolean(product.emisCode) && status !== 'NOT_LINKED';
    if (!linked) return null;
    // KB-8: одна и та же позиция ЕМИСС у нескольких продуктов законна (сухое молоко
    // и сухие сливки → 1115), но цена синхронизации придёт одна на всех, и админ
    // должен это видеть. Бэкенд отдаёт число ДРУГИХ продуктов
    // (ProductService.emisSharedWithOthers = всего − 1), поэтому здесь +1:
    // админу важно «нас тут трое», а не «кроме меня ещё двое».
    const shared = product.emisSharedCount ?? 0;
    const linkedTotal = shared + 1;
    const shareText = `Позицию ЕМИСС используют ${linkedTotal} ${productsWord(linkedTotal)} (включая этот): цена синхронизации придёт одна на всех`;
    const title = product.emisName
      ? `ЕМИСС: ${product.emisName}${product.currentPrice?.effectiveFrom ? ` · цена от ${product.currentPrice.effectiveFrom}` : ''}. ${shareText}`
      : shareText;
    return (
      <span
        title={title}
        aria-label={`Позицию ЕМИСС используют ${linkedTotal} ${productsWord(linkedTotal)}`}
        data-testid="emis-shared-badge"
        style={{
          color: 'var(--amber-300, var(--muted))',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 2,
        }}
      >
        <Share2 size={14} aria-hidden />
        {/* k410: иконка больше не заменяет текст — счётчик подписан словом
            «продуктов» (склонение через productsWord). */}
        <span
          data-testid="emis-shared-count"
          style={{ fontSize: 'var(--fs-caption)', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}
        >
          {linkedTotal}
        </span>
      </span>
    );
  };

  if (sorted.length === 0) {
    return (
      <div className="rounded-xl p-12 text-center" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
        <p style={{ color: 'var(--muted)' }}>Ничего не найдено</p>
        <Button variant="ghost" size="sm" onClick={onResetFilters} className="mt-4">Сбросить фильтры</Button>
      </div>
    );
  }

  return (
    /* Подзадача 8 (plans/done/2026-10-29-ui-nowrap-and-mobile.md): на телефоне каталог
       продуктов — карточки «подпись: значение» вместо горизонтального скролла. */
    <div className="product-panel rounded-xl overflow-hidden mob-scroll table-cards" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
      <table className="product-table w-full text-sm">
        <thead>
          <tr style={{ background: 'var(--elev)' }}>
            <th
              className="text-left px-4 py-3 font-bold cursor-pointer"
              style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}
              onClick={() => handleSort('name')}
            >
              Продукт{sortIndicator('name')}
            </th>
            <th
              className="text-left px-4 py-3 font-bold cursor-pointer"
              style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}
              onClick={() => handleSort('category')}
            >
              Категория{sortIndicator('category')}
            </th>
            <th className="text-left px-4 py-3 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>Ед.</th>
            <th className="text-left px-4 py-3 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>Упаковка</th>
            <th
              className="text-left px-4 py-3 font-bold cursor-pointer"
              style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}
              onClick={() => handleSort('price')}
            >
              Цена{sortIndicator('price')}
            </th>
            <th className="text-left px-4 py-3 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>
              Синхронизация
            </th>
            <th
              className="text-right px-4 py-3 font-bold cursor-pointer"
              style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}
              onClick={() => handleSort('usage')}
            >
              В рецептах{sortIndicator('usage')}
            </th>
            <th className="text-right px-4 py-3 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>Действия</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map(product => (
            <tr key={product.id} data-testid="product-row" style={{ borderTop: "1px solid var(--border)" }}>
              <td className="row-title px-4 py-3" data-label="">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, minHeight: 32 }}>
                  <ProductThumb imageUrl={product.imageUrl} name={product.name} />
                  <b style={{ color: 'var(--text)' }}>{product.name}</b>
                </span>
                {product.packSize && (
                  <span className="chip-delta dim" style={{ marginLeft: '8px' }}>
                    уп. {product.packSize} {humanizeUnit(product.unit)}
                  </span>
                )}
              </td>
              <td className="px-4 py-3" data-label="Категория">
                <span className="chip-delta" style={{ background: 'color-mix(in srgb, var(--wave-400) 14%, transparent)', color: 'var(--wave-600)' }}>
                  {product.categoryName}
                </span>
              </td>
              <td className="px-4 py-3" data-label="Ед." style={{ color: 'var(--muted)' }}>{humanizeUnit(product.unit)}</td>
              <td className="px-4 py-3" data-label="Упаковка" style={{ color: 'var(--muted)' }}>
                {product.packSize || 'развес'}
              </td>
              <td className="keep-num px-4 py-3" data-label="Цена">
                {formatPrice(product.currentPrice)}
              </td>
              <td className="px-4 py-3" data-label="Синхронизация">
                {formatSyncStatus(product)}
              </td>
              <td className="keep-num px-4 py-3 text-right" data-label="В рецептах" style={{ color: 'var(--text)' }}>
                {/* navigation-п.6: «В рецептах: N» — ссылка на каталог блюд с фильтром
                    по ингредиенту (?ingredient=<id>, shareable-URL). N=0 — не ссылка
                    (нечего показывать); решение зафиксировано в DESIGN_MIGRATION §12. */}
                {/* k410: голое число «3» в колонке не говорило, чего 3. Теперь
                    «Используется в 3 блюдах»; цифра осталась внутри ссылки и
                    в aria-label (не текстом aria — разметка ссылки прежняя). */}
                {/* k348 (аудит k199): «перчаточная» зона 44×44 — число стоит в
                    таблице в одну цифру (8×20), тап промахивался. Класс
                    .tap-target даёт невидимую зону вокруг ссылки под ≤767px. */}
                {product.usageRecipes > 0 ? (
                  <Link
                    to={`/recipes?ingredient=${product.id}`}
                    data-testid={`product-usage-link-${product.id}`}
                    title={`Блюда с продуктом «${product.name}»`}
                    aria-label={`Блюда с продуктом «${product.name}»: ${product.usageRecipes}`}
                    className="tap-target"
                    style={{ color: 'var(--wave-300)', textDecoration: 'underline', textUnderlineOffset: 3 }}
                  >
                    Используется {prepositionalDishes(product.usageRecipes)}
                  </Link>
                ) : (
                  <span data-testid={`product-usage-none-${product.id}`}>Используется в 0 блюдах</span>
                )}
              </td>
              <td className="no-label px-4 py-3 text-right" data-label="">
                <div className="flex items-center justify-end gap-1">
                  {/* bugs-app-ui п.5: иконки действий — класс .icon-action (рыжий),
                      без инлайнового цвета и JS-ховеров */}
                  <button
                    onClick={() => onEdit(product)}
                    className="icon-action p-1.5 rounded touch-hit"
                    title="Правка"
                    aria-label={`Правка: ${product.name}`}
                  >
                    <Edit2 size={14} />
                  </button>
                  <button
                    onClick={() => onDelete(product)}
                    className="icon-action p-1.5 rounded touch-hit"
                    title="Удалить"
                    aria-label={`Удалить: ${product.name}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
