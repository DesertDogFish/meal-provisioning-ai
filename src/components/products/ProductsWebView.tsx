import { useState } from 'react';
import { Edit2, Share2, Trash2 } from 'lucide-react';

import { categoriesWord, dishesInWord, humanizeUnit, productsWord } from '../../utils/text';
import { formatDateInput } from '../../utils/dateInput';

import { filterAndSortProducts, type ProductRow } from './productsFilter';

export interface ProductsWebViewProps {
  products: ProductRow[];
  categories: { id: string | number; name: string }[];
  selectedCategories: string[];
  query: string;
  onQuery: (v: string) => void;
  onCategories: (v: string[]) => void;
  onReset: () => void;
  onCreate: () => void;
  onEdit: (p: ProductRow) => void;
  onDelete: (p: ProductRow) => void;
}

/** k1189: каталог «Продукты» по products-web.html. */
export default function ProductsWebView(props: ProductsWebViewProps) {
  const { products, categories, selectedCategories, query, onQuery, onCategories, onReset, onCreate, onEdit, onDelete } = props;
  const [ddOpen, setDdOpen] = useState(false);
  const list = filterAndSortProducts(products, { query, categories: selectedCategories, unit: '', priceStatus: '', bindingStatus: '', usageStatus: '' }, 'name', 'asc');
  const catLabel = selectedCategories.length ? `Категория: ${selectedCategories.join(', ').toLowerCase()}` : 'Категория: все';
  const pick = (name: string) => { onCategories(selectedCategories.length === 1 && selectedCategories[0] === name ? [] : [name]); setDdOpen(false); };

  return (
    <>
      <div className="page-head" data-testid="products-page-head">
        <div>
          <h1>Продукты</h1>
          <div className="head-sub">{products.length} {productsWord(products.length)} · {categories.length} {categoriesWord(categories.length)}</div>
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-primary" onClick={onCreate} aria-label="Новый продукт">Новый продукт</button>
        </div>
      </div>

      <div className="toolbar products-toolbar">
        <div className="dd" data-open={ddOpen ? 'true' : 'false'}>
          <button type="button" className="dd-btn" aria-expanded={ddOpen} onClick={() => setDdOpen(v => !v)}>
            <span>{catLabel}</span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden><path d="M6 9l6 6 6-6" /></svg>
          </button>
          <div className="dd-menu" hidden={!ddOpen}>
            <button type="button" className="dd-item" onClick={() => { onCategories([]); setDdOpen(false); }}>
              <span>Категория: все</span><span className="dd-count">{products.length}</span>
            </button>
            {categories.map(c => (
              <button key={c.id} type="button" className="dd-item" onClick={() => pick(c.name)}>
                <span>{c.name.toLowerCase()}</span>
                <span className="dd-count">{products.filter(p => p.categoryName === c.name).length}</span>
              </button>
            ))}
          </div>
        </div>
        {(query !== '' || selectedCategories.length > 0) && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onReset(); }}>Сбросить</button>
        )}
        <div className="search-wrap">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input className="search" value={query} onChange={e => { onQuery(e.target.value); }} placeholder="Название или штрихкод" aria-label="Название или штрихкод" />
        </div>
      </div>

      <div className="section-label">Каталог продуктов</div>
      <div className="panel ptable">
        <div className="ptable-head">
          <span>Продукт</span><span>Категория</span><span>Ед.</span>
          <span className="ptable-hnum">Цена</span><span className="ptable-hnum">Синхр.</span>
          <span className="ptable-hnum">В рецептах</span><span />
        </div>
        {list.length === 0 ? (
          <div className="empty">
            {query || selectedCategories.length ? 'Ничего не найдено по фильтрам.' : 'Каталог пуст.'}
            <button
              type="button"
              className="btn btn-soft btn-sm"
              data-testid="products-empty-cta"
              onClick={() => (query || selectedCategories.length ? onReset() : onCreate())}
            >
              {query || selectedCategories.length ? 'Сбросить фильтры' : 'Новый продукт'}
            </button>
          </div>
        ) : list.map(p => (
          <div className="ptable-row" key={p.id} data-testid="product-row">
            <div className="ptable-name"><b>{p.name}</b></div>
            <div className="ptable-cat">{p.categoryName.toLowerCase()}</div>
            <div className="ptable-unit">{humanizeUnit(p.unit)}</div>
            <div className="ptable-price">
              {p.currentPrice && p.currentPrice.value > 0
                ? <><b>{p.currentPrice.value.toLocaleString('ru-RU')} ₽</b>{p.currentPrice.effectiveFrom ? <small>· {formatDateInput(p.currentPrice.effectiveFrom).slice(0, 5)}</small> : null}</>
                : <span className="ptable-none">—</span>}
            </div>
            <div className="ptable-sync">
              {p.emisCode
                ? <span className="emis-link" title={`Позицию ЕМИСС используют ${(p.emisSharedCount ?? 0) + 1} продуктов`}><Share2 size={14} aria-hidden /><span>{(p.emisSharedCount ?? 0) + 1}</span></span>
                : <span className="ptable-none">—</span>}
            </div>
            <div className="ptable-use">
              {p.usageRecipes > 0
                ? <a className="usage-link" href={`/recipes?ingredient=${p.id}`} title={`Используется в ${p.usageRecipes} ${dishesInWord(p.usageRecipes)}`}>{p.usageRecipes}</a>
                : <span className="ptable-none">—</span>}
            </div>
            <div className="ptable-acts">
              <button type="button" className="icon-act" onClick={() => onEdit(p)} aria-label={`Изменить ${p.name}`} title="Изменить"><Edit2 size={16} /></button>
              <button type="button" className="icon-act danger" onClick={() => onDelete(p)} aria-label={`Удалить ${p.name}`} title="Удалить"><Trash2 size={16} /></button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
