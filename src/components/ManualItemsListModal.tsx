import { useState } from 'react';

import { formatAmount } from '../utils/calculations';
import type { TripManualItem } from '../api/tripManualItems';

import Modal from './Modal';
import { Button } from './Button';
import '../styles/manual-items.css';

export interface ManualItemsListModalProps {
  items: TripManualItem[];
  onClose: () => void;
  onAddProduct: () => void;
}

/**
 * «Добавленные позиции» — по макету #ov-manual: список ручных позиций похода
 * (строки .rowitem: имя, категория · количество, бейдж «в закупке») и подвал
 * «Закрыть / Добавить продукт».
 */
export default function ManualItemsListModal({ items, onClose, onAddProduct }: ManualItemsListModalProps) {
  const [open] = useState(true);
  if (!open) return null;
  const n = items.length;

  return (
    <Modal onClose={onClose}>
      <div className="modal trip-manual-modal" role="dialog" aria-modal="true" aria-label="Добавленные позиции">
        <div className="modal-head">
          <div>
            <div className="modal-title">Добавленные позиции</div>
            <div className="modal-sub">
              {n} {n === 1 ? 'позиция' : n >= 2 && n <= 4 ? 'позиции' : 'позиций'}, добавленных вручную
            </div>
          </div>
          <button type="button" className="btn btn-icon btn-sm btn-ghost" onClick={onClose} aria-label="Закрыть">✕</button>
        </div>

        <div className="tm-body">
          {n === 0 ? (
            <div className="tm-empty">Пока ничего не добавляли</div>
          ) : (
            items.map((mi) => (
              <div className="rowitem" key={mi.id}>
                <div>
                  <b>{mi.ingredientName}</b>
                  <div className="panel-sub">{formatAmount(mi.amount, mi.unit)}</div>
                </div>
                <span className="badge">в закупке</span>
              </div>
            ))
          )}
        </div>

        <div className="modal-foot">
          <Button variant="soft" onClick={onClose}>Закрыть</Button>
          <Button variant="primary" onClick={onAddProduct}>Добавить продукт</Button>
        </div>
      </div>
    </Modal>
  );
}
