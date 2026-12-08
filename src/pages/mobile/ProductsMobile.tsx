import { Plus, Search } from 'lucide-react';
import CustomSelect from '../../components/CustomSelect';
import type { useProductsPage } from '../useProductsPage';
import ProductListRow from './ProductListRow';

type Vm = ReturnType<typeof useProductsPage>;

/** k1237: мобильный каталог «Продукты» по m-products.html. */
export default function ProductsMobile({ vm }: { vm: Vm }) {
  const { products, categories, selectedCategories, query, setQuery, setSelectedCategories, resetFilters, setEditingProduct, setShowModal, openEditModal, loading } = vm;
  const cat = selectedCategories.length === 1 ? selectedCategories[0] : '';
  return (
    <div className="m-trip m-products" data-testid="m-products">
      <div className="m-topbar">
        <h1>Продукты</h1>
        <button type="button" className="ico primary" aria-label="Новый продукт" onClick={() => { setEditingProduct(null); setShowModal(true); }}><Plus size={20} /></button>
      </div>
      <div className="m-searchbar">
        <div className="search-wrap">
          <Search size={16} aria-hidden />
          <input className="search" value={query} onChange={(e) => setQuery(e.target.value)}
                 placeholder="Название или штрихкод" aria-label="Поиск продукта" />
        </div>
      </div>
      <div className="m-products-cats">
        <CustomSelect ariaLabel="Категория продукта" value={cat} onChange={(v) => setSelectedCategories(v ? [v] : [])}
          options={[{ value: '', label: 'Все категории' }, ...categories.map(c => ({ value: String(c.id), label: c.name }))]} />
      </div>
      <div className="m-products-list">
        {loading && <div className="empty" style={{ padding: 18 }}>Загрузка каталога…</div>}
        {!loading && products.length === 0 && (
          <div className="m-products-empty"><span>Продукты не найдены</span><button type="button" onClick={resetFilters}>Сбросить фильтры</button></div>
        )}
        {!loading && products.map(p => (
          <ProductListRow key={p.id} product={{ id: p.id, name: p.name, category: p.categoryName, unit: p.unit, price: p.currentPrice?.value ?? null, priceDate: p.currentPrice?.effectiveFrom ?? null }}
            onOpen={() => openEditModal(p)} />
        ))}
      </div>
      <div className="m-products-foot">
        <button type="button" className="new-product" onClick={() => { setEditingProduct(null); setShowModal(true); }}><Plus size={16} aria-hidden /> Новый продукт</button>
      </div>
    </div>
  );
}
