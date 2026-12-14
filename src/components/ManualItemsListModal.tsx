import { useState } from 'react';

import { formatAmount } from '../utils/calculations';
import type { TripManualItem } from '../api/tripManualItems';

import Modal from './Modal';
import { Button } from './Button';
import { useIsMobile } from './FilterSheet';
import type { ManualProductOption } from './ManualItemsModal';
import '../styles/manual-items.css';
import '../styles/trip-day-forms-web.css';
import '../styles/trip-day-forms-mobile.css';

export interface ManualItemsListModalProps {
  items: TripManualItem[];
  /** справочник продуктов — только чтобы показать категорию в подписи строки */
  products?: ManualProductOption[];
  onClose: () => void;
  onAddProduct: () => void;
  /**
   * Удаление позиции: владелец данных (useTripDetail.handleDeleteManual) сам
   * подтверждает, ходит в DELETE /manual-items/{id} и разбирает офлайн-очередь.
   * Модалка не дублирует сетевой слой.
   */
  onDelete: (itemId: string, itemName: string) => Promise<void>;
}

/**
 * «Добавленные позиции» — по макету #ov-manual: список ручных позиций похода
 * (строки .rowitem: имя, категория · количество, бейдж «в закупке») и подвал
 * «Закрыть / Добавить продукт».
 *
 * k2934: строка получила действие «удалить» (делегирует onDelete), корень
 * помечен data-trip-day-forms="web|mobile".
 */
export default function ManualItemsListModal({
  items, products, onClose, onAddProduct, onDelete,
}: ManualItemsListModalProps) {
  const isMobile = useIsMobile();
  /** Ветка стилей: веб (tdf-*) или мобильный шелл (tdfm-*). */
  const p = isMobile ? 'tdfm' : 'tdf';
  const [deleting, setDeleting] = useState<string | null>(null);
  const n = items.length;

  const remove = async (item: TripManualItem) => {
    setDeleting(item.id);
    try {
      await onDelete(item.id, item.ingredientName);
    } finally {
      setDeleting(null);
    }
  };

  const categoryOf = (ingredientId: string): string | undefined =>
    products?.find((prod) => String(prod.id) === String(ingredientId))?.category;

  return (
    <Modal onClose={onClose}>
      <div
        className={`modal trip-manual-modal ${p}-modal ${p}-modal--list`}
        data-trip-day-forms={isMobile ? 'mobile' : 'web'}
        role="dialog" aria-modal="true" aria-label="Добавленные позиции"
      >
        <div className={`modal-head ${p}-head`}>
          <div>
            <div className="modal-title">Добавленные позиции</div>
            <div className="modal-sub">
              {n} {n === 1 ? 'позиция' : n >= 2 && n <= 4 ? 'позиции' : 'позиций'}, добавленных вручную
            </div>
          </div>
          <button type="button" className="btn btn-icon btn-sm btn-ghost" onClick={onClose} aria-label="Закрыть">✕</button>
        </div>

        <div className={`tm-body ${p}-list-body`}>
          {n === 0 ? (
            <div className="tm-empty">
              <div>Пока ничего не добавляли</div>
              <div className={`${p}-empty-hint`}>Добавьте продукт кнопкой ниже</div>
            </div>
          ) : (
            items.map((mi) => {
              const category = categoryOf(mi.ingredientId);
              return (
                <div className={`rowitem ${p}-item`} key={mi.id} data-testid={`manual-item-${mi.id}`}>
                  <div className={`${p}-item-text`}>
                    <b>{mi.ingredientName}</b>
                    <div className="panel-sub">
                      {category ? `${category} · ` : ''}{formatAmount(mi.amount, mi.unit)}
                    </div>
                  </div>
                  {/* У ручной позиции нет флага исключения: она всегда входит в закупку. */}
                  <span className="badge">в закупке</span>
                  <button
                    type="button"
                    className={`btn btn-icon btn-sm btn-ghost ${p}-del`}
                    aria-label={`Удалить позицию ${mi.ingredientName}`}
                    disabled={deleting === mi.id}
                    onClick={() => void remove(mi)}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
                      strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M4 7h16M9 7V5h6v2M7 7l1 13h8l1-13M10 11v6M14 11v6" />
                    </svg>
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className={`modal-foot ${p}-foot`}>
          <Button variant="soft" className={`${p}-cancel`} onClick={onClose}>Закрыть</Button>
          <Button variant="primary" className={`${p}-add`} onClick={onAddProduct}>Добавить продукт</Button>
        </div>
      </div>
    </Modal>
  );
}
