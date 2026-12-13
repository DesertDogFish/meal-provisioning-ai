import { useMemo, useState } from 'react';

import AmountInput from '../AmountInput';
import Modal from '../Modal';
import { Button } from '../Button';

import PickProductList, { type PickOption } from './PickProductList';
import '../../styles/pick-product-modal.css';
import '../../styles/add-product-modal.css';

export interface AddProductModalProps {
  /** Что добавляем: «10 декабря · Обед» для подзаголовка. */
  mealLabel: string;
  options: PickOption[];
  /** Выбранный продукт. */
  value: string;
  /** Базовая единица продукта (KG/L/PCS/PACK) — AmountInput сам даёт г↔кг и UnitChip. */
  unit: string;
  /** Количество в базовых единицах. */
  amount: number | null;
  /** Сколько этого продукта уже в составе — для подсказки «уже есть: X». */
  existingHint?: string | null;
  onSelect: (id: string) => void;
  onAmount: (baseValue: number) => void;
  onAdd: () => void;
  onClose: () => void;
}

/**
 * «Добавить продукт» — по макету #ov-prod: секции «Продукт» и «Количество»,
 * список выбора, подвал «Отмена / Добавить».
 */
export default function AddProductModal({
  mealLabel, options, value, unit, amount, existingHint,
  onSelect, onAmount, onAdd, onClose,
}: AddProductModalProps) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.name.toLowerCase().includes(q)) : options;
  }, [options, query]);

  return (
    <Modal onClose={onClose}>
      <div className="modal add-product-modal pick-product-modal" role="dialog" aria-modal="true" aria-label="Добавить продукт">
        <div className="modal-head">
          <div>
            <div className="modal-title">Добавить продукт</div>
            <div className="modal-sub">{mealLabel}</div>
          </div>
          <button type="button" className="btn btn-icon btn-sm btn-ghost" onClick={onClose} aria-label="Закрыть">✕</button>
        </div>

        <div className="ap-body">
          <div className="m-sec">
            <div className="m-sec-label">Продукт</div>
            <div className="search-wrap">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
              </svg>
              <input className="search" value={query} onChange={(e) => setQuery(e.target.value)}
                placeholder="Найти продукт…" aria-label="Найти продукт" />
            </div>
          </div>

          <PickProductList options={filtered} selectedId={value} onPick={onSelect} />

          {value && (
            <div className="m-sec">
              <div className="m-sec-label">
                Количество
                {existingHint ? <span className="m-sec-hint">{existingHint}</span> : null}
              </div>
              <AmountInput
                value={amount}
                unit={unit}
                onChange={onAmount}
                ariaLabel="Количество добавляемого продукта"
                testId="add-product-amount"
              />
            </div>
          )}
        </div>

        <div className="modal-foot">
          <Button variant="soft" onClick={onClose} aria-label="Отмена">Отмена</Button>
          <Button variant="primary" onClick={onAdd} disabled={!value} aria-label="Добавить">Добавить</Button>
        </div>
      </div>
    </Modal>
  );
}
