import { useState, useEffect, useMemo } from 'react';
import { Plus, Search, X } from 'lucide-react';

import { useToast } from '../components/ToastProvider';
import { useConfirm } from '../components/ConfirmDialog'; // Fix-6 (п.7)
import { ProductTable, type ProductRow } from '../components/ProductTable';
import { ProductFormModal } from '../components/ProductFormModal';
import PageHero from '../components/PageHero';
import { useIsMobile } from '../components/FilterSheet'; // BUG-002: hero-шапка страницы
import CustomMultiSelect from '../components/CustomMultiSelect';
import CustomSelect from '../components/CustomSelect';
import FilterSheet from '../components/FilterSheet';
import { api } from '../api/client';
import type { UnitOfMeasure } from '../types';
import type { ProductCategory, IngredientPrice } from '../types';
import { recipesWord, productsWord, categoriesWord } from '../utils/text';
import { Button } from '../components/Button';
import PageLoader from '../components/PageLoader';
import { errorDetail } from '../utils/apiError';
import { readLocalProducts } from '../offline/localProducts';
type Product = ProductRow;

/**
 * Задача product-nomenclature (п.8): тип ответа GET /admin/products.
 *
 * Раньше здесь стоял `api.get<any>`, и при 500 продуктах любая ошибка в полях
 * маппинга тихо давала пустую таблицу вместо ошибки компиляции. Теперь форма
 * ответа описана явно — бэкенд отдаёт Spring Page, mock отдаёт массив.
 */
interface ProductPayloadRow {
  id: string | number;
  name: string;
  unit: UnitOfMeasure;
  category?: { id?: string | number; name?: string } | null;
  categoryName?: string;
  categoryId?: string | number;
  code?: string;
  packSize?: number;
  roundToPacks?: boolean;
  kcalPer100g?: number;
  pieceWeightG?: number;
  emisCode?: string | null;
  usageRecipes?: number;
  createdBy?: string;
  bindingStatus?: string;
}

interface ProductPagePayload {
  content: ProductPayloadRow[];
  totalElements?: number;
}

/** Сервер режет size до 200 (ProductService), поэтому ходим страницами по 200. */
const PRODUCTS_PAGE_SIZE = 200;
/** Предохранитель: 25 страниц = 5000 продуктов; выше — предупреждение в консоль. */
const MAX_PRODUCT_PAGES = 25;

/**
 * Дочитывает остальные страницы Spring Page.
 *
 * Раньше страница просила `size=1000`, сервер молча отдавал 200 — админ видел
 * только часть справочника без всякого признака обрезки. Теперь читаем
 * `totalElements` и догружаем страницы по 200. Mock отдаёт массив целиком —
 * для него ничего не меняется.
 */
async function withAllProductPages(
  first: ProductPagePayload | ProductPayloadRow[]
): Promise<ProductPagePayload | ProductPayloadRow[]> {
  if (Array.isArray(first)) return first;
  const content = [...(first.content ?? [])];
  const total = first.totalElements ?? content.length;
  for (let page = 1; content.length < total && page < MAX_PRODUCT_PAGES; page++) {
    const next = await api.get<ProductPagePayload>(
      `/admin/products?size=${PRODUCTS_PAGE_SIZE}&page=${page}`
    );
    const chunk = next?.content ?? [];
    if (chunk.length === 0) break;
    content.push(...chunk);
  }
  if (content.length < total) {
    console.warn(
      `ProductsPage: загружено ${content.length} из ${total} продуктов (лимит ${MAX_PRODUCT_PAGES} страниц)`
    );
  }
  return { ...first, content };
}

/**
 * Задача B (канбан k318, родитель k307 «офлайн на всех экранах»): маппинг вынесен
 * из loadData в чистую функцию — тот же код теперь обслуживает и сеть, и
 * локальный каталог из IndexedDB (src/offline/localProducts.ts), а тестируется
 * отдельно, без рендера страницы.
 *
 * Поведение — бит в бит прежнее: бэкенд отдаёт Spring Page (список в content),
 * mock — обычный массив; category у бэкенда — объект {name}, id — число.
 */
export function toProductRows(
  productsData: ProductPagePayload | ProductPayloadRow[] | null | undefined
): ProductRow[] {
  const rawList: ProductPayloadRow[] = Array.isArray(productsData)
    ? productsData
    : (productsData?.content ?? []);

  // FIX: маппинг ProductResponse (бэкенд) -> ProductRow (фронтенд):
  // category у бэкенда — объект {name}, id — число, а не строка.
  // bindingStatus больше не приходит с бэкенда: «привязан» = выбран источник цены
  // (emis_code), поэтому выводим его из привязки к ЕМИСС.
  return rawList.map(p => {
    // Разбираем вложенную категорию бэкенда и НЕ тащим её дальше: в
    // ProductRow.category — строка (имя), а не объект.
    const { category: nestedCategory, ...rest } = p;
    return {
      ...rest,
      id: String(p.id),
      category: p.categoryName ?? nestedCategory?.name ?? '',
      categoryName: p.categoryName ?? nestedCategory?.name ?? '',
      categoryId: p.categoryId != null
        ? String(p.categoryId)
        : (nestedCategory?.id != null ? String(nestedCategory.id) : undefined),
      bindingStatus: p.bindingStatus ?? (p.emisCode ? 'BOUND' : 'UNBOUND'),
      // usageRecipes обязателен в ProductRow: 0 означает «не используется»,
      // и от него зависит, можно ли удалить продукт.
      usageRecipes: p.usageRecipes ?? 0,
    };
  });
}

/**
 * Категории справочника для фильтра, когда от сервера их получить не удалось
 * (офлайн): уникальные имена категорий самих продуктов. Оборот — прежний.
 */
function categoriesFromProducts(list: ProductRow[]): ProductCategory[] {
  return Array.from(new Set(list.map(p => p.categoryName).filter(Boolean)))
    .map((name, idx) => ({ id: name, name, slug: '', sortOrder: idx } as ProductCategory));
}

export default function ProductsPage() {
  const isMobile = useIsMobile();
  const { showError, showSuccess } = useToast();
  const { confirm, dialog: confirmDialog } = useConfirm(); // Fix-6 (п.7)
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  
  // Filters
  const [query, setQuery] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedUnit, setSelectedUnit] = useState('');
  const [priceStatus, setPriceStatus] = useState('');
  const [bindingStatus, setBindingStatus] = useState('');
  const [usageStatus, setUsageStatus] = useState('');
  
  
    // priceByIngredient still used for displaying current price in modal
  const [priceByIngredient, setPriceByIngredient] = useState<Record<string, number>>({});

  // Загрузка данных
  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const [productsFirst, categoriesData, pricesData] = await Promise.all([
        // Бэкенд отдаёт Spring Page ({content,...}), mock — массив. Тип ответа
        // описываем честно (было `api.get<any>`), чтобы поля ниже проверялись
        // компилятором: при 500 продуктах ошибка в маппинге не должна тихо
        // превращаться в пустую таблицу.
        api.get<ProductPagePayload | ProductPayloadRow[]>(`/admin/products?size=${PRODUCTS_PAGE_SIZE}&page=0`),
        api.get<ProductCategory[]>('/product-categories'),
        api.get<IngredientPrice[]>('/prices').catch(() => [] as IngredientPrice[])
      ]);
      // Сервер отдаёт максимум 200 за страницу — дочитываем остальное.
      const productsData = await withAllProductPages(productsFirst);
      const pmap: Record<string, number> = {};
      (pricesData || []).forEach(pr => { pmap[String(pr.ingredientId)] = pr.pricePerUnit; });
      setPriceByIngredient(pmap);

      // FIX: бэкенд (/api/v1/admin/products) возвращает Spring Page (список в content),
      // mock-сервер — обычный массив. Нормализуем оба варианта — в toProductRows.
      setProducts(toProductRows(productsData));
      setCategories(categoriesData);
    } catch (err) {
      // Задача B (k318): сеть недоступна — но каталог уже лежит в IndexedDB
      // (src/offline/catalogSync.ts). Показываем его, а не «Не удалось загрузить
      // данные»: офлайн-экран не должен быть мёртвым.
      console.warn('Сеть недоступна, читаем локальный каталог продуктов:', err);
      const localRows = toProductRows(await readLocalProducts());
      if (localRows.length > 0) {
        setProducts(localRows);
        // categories из успешной загрузки (если была) не трогаем; если пусто —
        // берём уникальные категории локальных строк, иначе фильтр будет пуст.
        setCategories(prev => (prev.length > 0 ? prev : categoriesFromProducts(localRows)));
        // Цены офлайн не грузились: пустая карта честнее «цен нет».
        setPriceByIngredient({});
        setError(null);
      } else {
        // Локального каталога нет — прежнее поведение без изменений.
        console.error('Failed to load data:', err);
        setError('Не удалось загрузить данные');
        showError('Ошибка загрузки данных');
      }
    } finally {
      setLoading(false);
    }
  };



  const handleDelete = async (product: Product) => {
    if (product.usageRecipes > 0) {
      showError(`Продукт используется в ${product.usageRecipes} ${recipesWord(product.usageRecipes)} и не может быть удалён`);
      return;
    }

    // Fix-6 (п.7): продукт участвует в ценах/чеках походов — брендовое предупреждение
    const ok = await confirm({
      title: `Удалить продукт «${product.name}»?`,
      confirmLabel: 'Удалить продукт',
      message: <>Продукт уйдёт из справочника вместе с ценами. В уже спланированных походах останутся его копии (снепшоты).</>,
    });
    if (!ok) return;

    try {
      await api.del(`/admin/products/${product.id}`);
      showSuccess('Продукт удалён');
      await loadData();
    } catch (error) {
      showError(errorDetail(error) ?? 'Ошибка удаления');
    }
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setShowModal(true);
  };

  const resetFilters = () => {
    setQuery('');
    setSelectedCategories([]);
    setSelectedUnit('');
    setPriceStatus('');
    setBindingStatus('');
    setUsageStatus('');
  };

  // bugs-products-catalog п.4: опции фильтра категорий — из справочника категорий;
  // если он пуст (например, не загрузился) — берём уникальные categoryName продуктов.
  const categoryOptions = useMemo(() => {
    const names = categories.length > 0
      ? categories.map(c => c.name)
      : Array.from(new Set(products.map(p => p.categoryName).filter(Boolean)));
    return names.map(n => ({ value: n, label: n }));
  }, [categories, products]);



  // KB-5: ...
  if (loading) {
    return (
      <div className="space-y-6">
        {isMobile ? <PageHero title="Продукты" /> : (
          <div className="page-head"><div><h1>Продукты</h1><div className="head-sub">Загрузка каталога…</div></div></div>
        )}
        {/* Fix-10 (п.4): брендовый лоаджер вместо «Загрузка…» */}
        <PageLoader />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        {isMobile ? (
          <PageHero
            title="Продукты"
            subtitle={<span style={{ color: 'var(--fire)' }}>{error}</span>}
            right={<Button variant="ghost" onClick={loadData}>Повторить</Button>}
          />
        ) : (
          <div className="page-head">
            <div><h1>Продукты</h1><div className="head-sub" style={{ color: 'var(--fire)' }}>{error}</div></div>
            <div className="head-actions flex"><Button variant="ghost" onClick={loadData}>Повторить</Button></div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header — BUG-002 (tasks/bugs-page-headers.md): PageHero с арт-слоем;
          Fix-7 (п.5): кнопка создания справа, иконочная; aria-label сохранён (E2E-03/04/05) */}
      {isMobile ? (
        <div className="m-trips-head" data-testid="m-products-head">
          <div className="m-topbar">
            <h1>Продукты</h1>
            <button type="button" className="icon-btn primary" aria-label="Добавить продукт" onClick={() => { setEditingProduct(null); setShowModal(true); }}><Plus size={18} aria-hidden /></button>
          </div>
          <div className="m-subtitle">{products.length} {productsWord(products.length)} · {categories.length} {categoriesWord(categories.length)}</div>
        </div>
      ) : (
        <div className="page-head" data-testid="products-page-head">
          <div>
            <h1>Продукты</h1>
            <div className="head-sub">{products.length} {productsWord(products.length)} · {categories.length} {categoriesWord(categories.length)}</div>
          </div>
          <div className="head-actions flex">
            <Button variant="primary" onClick={() => { setEditingProduct(null); setShowModal(true); }}
                    aria-label="Добавить продукт" title="Добавить продукт">Новый продукт</Button>
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="filters-row flex gap-3 items-center flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Название или штрихкод"
            className="input-search w-full pl-10 pr-4 py-2.5 rounded-lg outline-none"
            style={{ background: 'var(--elev)', border: '1px solid var(--border)', color: 'var(--text)' }}
          />
        </div>
        
        {/* Plan plans/2026-10-30-mobile-workflow-ux.md (подзадача 10): на мобильном
            селекты фильтров уезжают в bottom-sheet («Фильтры · N»), на десктопе —
            прежний инлайн рядом с поиском. */}
        <FilterSheet
          count={(selectedCategories.length ? 1 : 0) + (selectedUnit ? 1 : 0) + (priceStatus ? 1 : 0) + (bindingStatus ? 1 : 0)}
          testId="products-filters"
        >
        {/* bugs-products-catalog п.4: фильтр по категориям — state и ветка
            фильтрации существовали, но UI-контрола не было (массив всегда пустой). */}
        <div style={{ width: 180 }}>
          <CustomMultiSelect
            className="w-full"
            values={selectedCategories}
            onChange={setSelectedCategories}
            options={categoryOptions}
            emptyLabel="Категория: все"
            ariaLabel="Фильтр по категориям"
          />
        </div>

        {/* Fix-5: нативные селекты фильтров — в единый CustomSelect.
            Fix-7 (п.4): ФИКСИРОВАННАЯ ширина обёртки + w-full на селекте —
            выбор короткого значения («кг», «все») больше не сужает контрол
            и не «дёргает» верстку строки фильтров. */}
        <div style={{ width: 150 }}>
          <CustomSelect
            className="w-full"
            value={selectedUnit}
            onChange={setSelectedUnit}
            options={[
              { value: '', label: 'Единица: все' },
              { value: 'KG', label: 'кг' },
              { value: 'L', label: 'л' },
              { value: 'PCS', label: 'шт' },
              { value: 'PACK', label: 'уп' },
            ]}
            ariaLabel="Фильтр по единице измерения"
          />
        </div>

        <div style={{ width: 150 }}>
          <CustomSelect
            className="w-full"
            value={priceStatus}
            onChange={setPriceStatus}
            options={[
              { value: '', label: 'Цена: любая' },
              { value: 'HAS_PRICE', label: 'есть цена' },
              { value: 'NO_PRICE', label: 'нет цены' },
            ]}
            ariaLabel="Фильтр по наличию цены"
          />
        </div>

        <div style={{ width: 180 }}>
          <CustomSelect
            className="w-full"
            value={bindingStatus}
            onChange={setBindingStatus}
            options={[
              { value: '', label: 'Интеграция: все' },
              { value: 'BOUND', label: 'привязаны к ЕМИСС' },
              { value: 'UNBOUND', label: 'не привязаны' },
            ]}
            ariaLabel="Фильтр по привязке к интеграции"
          />
        </div>

        {(query || selectedCategories.length > 0 || selectedUnit || priceStatus || bindingStatus) && (
          <Button variant="ghost" onClick={resetFilters} aria-label="Сбросить фильтры">
                      <X size={16} />
                      Сбросить
                    </Button>
        )}

        </FilterSheet>
      </div>

      {/* Table */}
      <ProductTable
        products={products}
        filters={{ query, categories: selectedCategories, unit: selectedUnit, priceStatus, bindingStatus, usageStatus }}
        onEdit={openEditModal}
        onDelete={handleDelete}
        onResetFilters={resetFilters}
      />

      {/* Modal */}
      {showModal && (
        <ProductFormModal
          product={editingProduct}
          categories={categories}
          priceByIngredient={priceByIngredient}
          onClose={() => { setShowModal(false); setEditingProduct(null); }}
          onSaved={loadData}
        />
      )}

      {/* Fix-6 (п.7): брендовый диалог подтверждений */}
      {confirmDialog}
    </div>
  );
}
