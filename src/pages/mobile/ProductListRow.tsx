import { Link2, Pencil, Trash2 } from 'lucide-react';

import { formatRub } from '../../utils/format';
import { humanizeUnit } from '../../utils/text';

export interface ProductRowModel {
  id: string | number;
  name: string;
  category?: string | null;
  unit?: string | null;
  price?: number | null;
  /** ISO-дата последней цены; в строке показываем «цена на 07.12.2026». */
  priceDate?: string | null;
  /** Привязка к позиции ЕМИСС: есть код — показываем иконку связи со счётчиком. */
  emisCode?: string | null;
  /** Сколько продуктов (включая этот) сидит на той же позиции ЕМИСС. */
  emisShared?: number;
  /** В скольких блюдах используется. */
  usage?: number;
}

/**
 * k1237: строка мобильного каталога «Продукты» — 1:1 m-products.html (.card > .row):
 * название + две строки меты, цена и две иконочные кнопки (изменить/удалить).
 * Строка НЕ кликабельна: в макете правка открывается только карандашом.
 */
export default function ProductListRow({
  product,
  onEdit,
  onDelete,
}: {
  product: ProductRowModel;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const meta = [
    product.category ? product.category.toLowerCase() : '',
    product.unit ? humanizeUnit(product.unit) : '',
    product.priceDate ? 'цена на ' + product.priceDate : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const shared = product.emisShared ?? 0;
  const usage = product.usage ?? 0;

  return (
    <div className="row" data-testid="product-row">
      <div className="row-name">
        {product.name}
        <div className="row-meta">{meta}</div>
        <div className="row-meta row-meta--flags">
          {product.emisCode ? (
            <span className="row-link" title={`Позицию ЕМИСС используют ${shared} продуктов`}>
              <Link2 size={13} aria-hidden />
              <span>{shared}</span>
            </span>
          ) : (
            <span>без привязки</span>
          )}
          <span>{usage > 0 ? `в ${usage} блюдах` : 'не используется'}</span>
        </div>
      </div>
      <span className="row-val">{product.price && product.price > 0 ? formatRub(product.price) : 'нет цены'}</span>
      <button type="button" className="icon-btn row-act" aria-label="Изменить" onClick={onEdit}>
        <Pencil size={16} aria-hidden />
      </button>
      <button type="button" className="icon-btn row-act row-act--danger" aria-label="Удалить" onClick={onDelete}>
        <Trash2 size={16} aria-hidden />
      </button>
    </div>
  );
}
