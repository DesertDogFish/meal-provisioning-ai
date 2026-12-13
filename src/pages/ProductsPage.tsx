import ProductsWebView from '../components/products/ProductsWebView';
import ProductsMobile from './mobile/ProductsMobile';
import ProductFormSheet from './mobile/ProductFormSheet';
import { ProductFormModal } from '../components/ProductFormModal';
import PageHero from '../components/PageHero';
import { ScreenStateView } from '../components/ScreenStateViews';
import { Button } from '../components/Button';

import { useProductsPage } from './useProductsPage';
import { useOffline } from '../hooks/useOffline';

/** k1189: тонкий контейнер каталога «Продукты»; логика — useProductsPage. */
export default function ProductsPage() {
  const vm = useProductsPage();
  // k1699: офлайн-состояние экрана
  const { online } = useOffline();

  if (vm.loading) {
    return (
      <div className="space-y-6">
        {vm.isMobile ? <PageHero title="Продукты" /> : (
          <div className="page-head"><div><h1>Продукты</h1><div className="head-sub">Загрузка каталога…</div></div></div>
        )}
        <ScreenStateView loading />
      </div>
    );
  }

  if (vm.error) {
    return (
      <div className="space-y-6">
        {vm.isMobile ? (
          <PageHero title="Продукты" subtitle={<span style={{ color: 'var(--fire)' }}>{vm.error}</span>} />
        ) : (
          <div className="page-head">
            <div><h1>Продукты</h1><div className="head-sub" style={{ color: 'var(--fire)' }}>{vm.error}</div></div>
            <div className="head-actions"><Button variant="ghost" onClick={vm.loadData}>Повторить</Button></div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ScreenStateView offline={!online} />
      {vm.isMobile ? <ProductsMobile vm={vm} /> : <ProductsWebView
        products={vm.products}
        categories={vm.categories}
        selectedCategories={vm.selectedCategories}
        query={vm.query}
        onQuery={vm.setQuery}
        onCategories={vm.setSelectedCategories}
        onReset={vm.resetFilters}
        onCreate={() => { vm.setEditingProduct(null); vm.setShowModal(true); }}
        onEdit={vm.openEditModal}
        onDelete={vm.handleDelete}
      />}
      {/* k1237: на мобильном форма продукта — нижний лист по макету (#ov-form),
          на десктопе остаётся прежняя модалка. */}
      {vm.showModal && (vm.isMobile ? (
        <ProductFormSheet
          product={vm.editingProduct}
          categories={vm.categories}
          onClose={() => { vm.setShowModal(false); vm.setEditingProduct(null); }}
          onSaved={vm.loadData}
        />
      ) : (
        <ProductFormModal
          product={vm.editingProduct}
          categories={vm.categories}
          priceByIngredient={vm.priceByIngredient}
          onClose={() => { vm.setShowModal(false); vm.setEditingProduct(null); }}
          onSaved={vm.loadData}
        />
      ))}
      {vm.confirmDialog}
    </div>
  );
}
