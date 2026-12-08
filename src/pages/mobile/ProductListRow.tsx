import { ChevronRight } from 'lucide-react';
import { humanizeUnit } from '../../utils/text';
import { formatRub } from '../../utils/format';

export interface ProductRowModel { id: string | number; name: string; category?: string | null; unit?: string | null; price?: number | null; priceDate?: string | null }

/** k1237: строка мобильного каталога продуктов (m-products .row). */
export default function ProductListRow({ product, onOpen }: { product: ProductRowModel; onOpen: () => void }) {
  const meta = [product.category ? product.category.toLowerCase() : '', product.unit ? humanizeUnit(product.unit) : '', product.priceDate ? 'цена на ' + product.priceDate : ''].filter(Boolean).join(' · ');
  return (
    <button type="button" className="product-row" data-testid="product-row" onClick={onOpen}>
      <span className="product-row-body">
        <span className="product-row-name">{product.name}</span>
        <span className="product-row-meta">{meta}</span>
      </span>
      <span className="product-row-price">{product.price && product.price > 0 ? formatRub(product.price) : 'нет цены'}</span>
      <ChevronRight size={18} aria-hidden className="product-row-chev" />
    </button>
  );
}
