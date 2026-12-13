import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Search, X } from 'lucide-react';

import CustomSelect from '../../components/CustomSelect';
import { lockBodyScroll, unlockBodyScroll } from '../../components/Modal';
import ScrollTopButton from '../../components/mobile/ScrollTopButton';
import { formatDateInput } from '../../utils/dateInput';
import type { useProductsPage } from '../useProductsPage';
import { ScreenStateView } from '../../components/ScreenStateViews';
import { useOffline } from '../../hooks/useOffline';

import ProductListRow, { type ProductRowModel } from './ProductListRow';

type Vm = ReturnType<typeof useProductsPage>;

/** Значения фильтра «Связь» — как в макете (#dd-bind). */
const BIND_OPTIONS = [
  { value: '', label: 'Связь: все' },
  { value: 'BOUND', label: 'привязаны к ЕМИСС' },
  { value: 'UNBOUND', label: 'не привязаны' },
];

const bindLabel = (v: string) =>
  v === 'BOUND' ? 'Связь: ЕМИСС' : v === 'UNBOUND' ? 'Связь: нет' : 'Связь: все';

/**
 * k1237: мобильный каталог «Продукты» — 1:1 m-products.html:
 * топбар с «+», поиск, два дропдауна (категория со счётчиками, связь с ЕМИСС),
 * одна карточка со строками и нижний лист удаления. Фильтры — логика макета,
 * данные — бэкенда.
 */
export default function ProductsMobile({ vm }: { vm: Vm }) {
  const {
    products, categories, query, setQuery, setEditingProduct, setShowModal,
    openEditModal, deleteProduct, loading,
  } = vm;

  // k1665: офлайн-баннер над работающим экраном (контракт ScreenStateView, k1997).
  const { online } = useOffline();
  const [cat, setCat] = useState('');
  const [bind, setBind] = useState('');
  const [toDelete, setToDelete] = useState<ProductRowModel | null>(null);

  /** Счётчики категорий — по ВСЕМУ каталогу, как в макете (не по отфильтрованному). */
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    products.forEach(p => map.set(p.categoryName, (map.get(p.categoryName) ?? 0) + 1));
    return map;
  }, [products]);

  const catOptions = useMemo(() => {
    const names = categories.length > 0
      ? categories.map(c => c.name)
      : Array.from(new Set(products.map(p => p.categoryName).filter(Boolean)));
    return [
      { value: '', label: 'Все категории', count: products.length },
      ...names.map(n => ({ value: n, label: n, count: counts.get(n) ?? 0 })),
    ];
  }, [categories, products, counts]);

  /** Фильтрация по логике макета: имя/штрихкод, категория, привязка к ЕМИСС. */
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter(p => {
      if (cat && p.categoryName !== cat) return false;
      if (bind === 'BOUND' && p.bindingStatus !== 'BOUND') return false;
      if (bind === 'UNBOUND' && p.bindingStatus !== 'UNBOUND') return false;
      if (q && !p.name.toLowerCase().includes(q) && !(p.code ?? '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, cat, bind, query]);

  const rows: ProductRowModel[] = list.map(p => ({
    id: p.id,
    name: p.name,
    category: p.categoryName,
    unit: p.unit,
    price: p.currentPrice?.value ?? null,
    priceDate: p.currentPrice?.effectiveFrom ? formatDateInput(p.currentPrice.effectiveFrom) : null,
    emisCode: p.emisCode ?? null,
    emisShared: (p.emisSharedCount ?? 0) + 1,
    usage: p.usageRecipes,
  }));

  /** Строка → исходный продукт (для правки/удаления без повторного поиска). */
  const byId = useMemo(() => new Map(list.map(p => [String(p.id), p])), [list]);

  // Нижний лист: Esc закрывает, фон не скроллится (как у остальных sheet-ов).
  useEffect(() => {
    if (!toDelete) return;
    lockBodyScroll();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setToDelete(null); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      unlockBodyScroll();
    };
  }, [toDelete]);

  return (
    <div className="m-trip m-products" data-testid="m-products">
      <ScreenStateView offline={!online} />
      <div className="topbar">
        <h1>Продукты</h1>
        <button
          type="button"
          className="icon-btn primary"
          aria-label="Новый продукт"
          onClick={() => { setEditingProduct(null); setShowModal(true); }}
        >
          <Plus size={18} strokeWidth={2.2} aria-hidden />
        </button>
      </div>

      <div className="searchbar">
        <div className="search-wrap">
          <Search size={16} aria-hidden />
          <input
            className="inp"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Название или штрихкод"
            aria-label="Поиск продукта"
          />
        </div>
      </div>

      <div className="filters">
        <CustomSelect
          ariaLabel="Категория продукта"
          value={cat}
          onChange={setCat}
          options={catOptions}
        />
        <div className="filters-row">
          <CustomSelect
            ariaLabel="Связь с ЕМИСС"
            value={bind}
            onChange={setBind}
            options={BIND_OPTIONS}
          />
        </div>
      </div>

      <div className="view">
        <ScreenStateView
          loading={loading}
          empty={rows.length === 0}
          emptyNode={<div className="empty">Ничего не найдено. Измените запрос или категорию.</div>}
        />
        {!loading && rows.length > 0 && (
          <div className="card">
            {rows.map(r => (
              <ProductListRow
                key={r.id}
                product={r}
                onEdit={() => { const p = byId.get(String(r.id)); if (p) openEditModal(p); }}
                onDelete={() => setToDelete(r)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Лист в портале: в макете .overlay — сосед .phone, поверх нижнего дока.
          Внутри страницы fixed-элемент попадает в её stacking context и уходит под док. */}
      {toDelete && createPortal(
        <div className="mp-sheet-overlay" onClick={() => setToDelete(null)}>
          <div className="mp-sheet" role="dialog" aria-modal="true" aria-label="Удалить продукт?" onClick={(e) => e.stopPropagation()}>
            <div className="mp-sheet-h">
              <div><div className="mp-sheet-title">Удалить продукт?</div></div>
              <button type="button" className="icon-btn" aria-label="Закрыть" onClick={() => setToDelete(null)}>
                <X size={20} aria-hidden />
              </button>
            </div>
            <div className="mp-sheet-b">
              <div className="row-meta">
                <b>{toDelete.name}</b> будет удалён из каталога. В походах останется строкой состава.
              </div>
            </div>
            <div className="mp-sheet-f">
              <button type="button" className="btn btn-soft" onClick={() => setToDelete(null)}>Оставить</button>
              <button
                type="button"
                className="btn btn-primary btn-danger"
                onClick={async () => {
                  const target = byId.get(String(toDelete.id));
                  setToDelete(null);
                  if (target) await deleteProduct(target);
                }}
              >
                Удалить
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* В макете кнопку «наверх» вставляет app.js на каждой мобильной странице
          (появляется после 420px прокрутки). */}
      <ScrollTopButton />
    </div>
  );
}
