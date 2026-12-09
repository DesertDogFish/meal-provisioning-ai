import { useMemo, useState } from 'react';

import Modal from '../Modal';
import { Button } from '../Button';
import PickProductList, { type PickOption } from './PickProductList';
import '../../styles/pick-product-modal.css';
import '../../styles/m-sheet.css';

export interface PickProductModalProps {
  rowName: string;
  unit: string;
  options: PickOption[];
  target: string;
  ratio: string;
  onTarget: (id: string) => void;
  onRatio: (value: string) => void;
  onCommit: () => void;
  onClose: () => void;
  /** Сколько нужно заменить, уже в понятных единицах («60 г»). */
  replaceAmount?: string;
}

/** Единица в UI — по-русски, как в макете (в данных они латиницей: KG/L/PCS/PACK). */
const UNIT_LABEL: Record<string, string> = { KG: 'кг', L: 'л', PCS: 'шт', PACK: 'уп' };
const unitLabel = (unit: string): string => UNIT_LABEL[unit] ?? unit;

/**
 * k1209: модалка «Заменить продукт» по #ov-pick (trip-web.html).
 */
export default function PickProductModal({
  rowName, unit, options, target, ratio, onTarget, onRatio, onCommit, onClose, replaceAmount,
}: PickProductModalProps) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.name.toLowerCase().includes(q)) : options;
  }, [options, query]);

  return (
    <Modal onClose={onClose}>
      <div className="modal pick-product-modal" role="dialog" aria-modal="true" aria-label="Заменить продукт">
        <div className="modal-head">
          <div>
            <div className="modal-title">Заменить продукт</div>
            <div className="modal-sub">
              «{rowName}» → выберите продукт{replaceAmount ? ` · заменить ${replaceAmount}` : ''}
            </div>
          </div>
          <button type="button" className="btn btn-icon btn-sm btn-ghost" onClick={onClose} aria-label="Закрыть">✕</button>
        </div>

        <div className="modal-body">
          <div className="search-wrap">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
            </svg>
            <input className="search" value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Найти продукт…" aria-label="Найти продукт" autoFocus />
          </div>

          <PickProductList options={filtered} selectedId={target} onPick={onTarget} />

          {target && (
            <div className="pick-amount-row">
              <span className="pick-amount-label">Количество</span>
              <span className="num">
                <input inputMode="decimal" value={ratio} aria-label="Количество замены"
                  onChange={(e) => onRatio(e.target.value)} />
                <button type="button" tabIndex={-1} aria-hidden>{unitLabel(unit)}</button>
              </span>
            </div>
          )}
        </div>

        <div className="modal-foot">
          <Button variant="soft" onClick={onClose} aria-label="Отмена">Отмена</Button>
          <Button variant="primary" onClick={onCommit} disabled={!target} aria-label="Заменить">Заменить</Button>
        </div>
      </div>
    </Modal>
  );
}
