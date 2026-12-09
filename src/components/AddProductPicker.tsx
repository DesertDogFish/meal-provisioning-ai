import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';

import type { UnitOfMeasure } from '../types';
import { humanizeUnit } from '../utils/text';

export interface AddProductOption {
  value: string;
  label: string;
  hint?: string;
  unit?: UnitOfMeasure;
}

export interface AddProductPickerProps {
  options: AddProductOption[];
  selected: string;
  onSelect: (value: string) => void;
  amount: number | null;
  onAmount: (value: number | null) => void;
  unit: UnitOfMeasure;
  onAdd: () => void;
  onCancel?: () => void;
  busy?: boolean;
  onQueryChange?: (q: string) => void;
  children?: React.ReactNode;
  /** false — подвал рисует родитель (foot должен быть прямым ребёнком .modal, как в макете). */
  ownFooter?: boolean;
  /** Подсказка рядом с «Количество» (в макете — «· в закупке уже 1 кг»). */
  amountHint?: string;
}

/** k1207: поиск + список продуктов + количество num 44 (trip-web #ov-prod). */
export default function AddProductPicker({ options, selected, onSelect, amount, onAmount, unit, onAdd, onCancel, busy, onQueryChange, children, ownFooter = true, amountHint }: AddProductPickerProps) {
  const [query, setQuery] = useState('');
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter(o => o.label.toLowerCase().includes(q)) : options;
  }, [options, query]);
  const canAdd = Boolean(selected) && amount != null && amount > 0;
  return (
    <>
      <div className="m-sec">
        <div className="m-sec-label">Продукт</div>
        <div className="search-wrap">
          <Search size={16} aria-hidden />
          <input className="search" value={query} placeholder="Найти продукт…" aria-label="Найти продукт"
            onChange={e => { setQuery(e.target.value); onQueryChange?.(e.target.value); }} />
        </div>
      </div>
      <div className="picklist" role="listbox" aria-label="Продукты">
        {list.length === 0 ? <div className="picklist-empty">Не найдено</div> : list.map(o => (
          <button key={o.value} type="button" role="option" aria-selected={selected === o.value}
            className={'picklist-item' + (selected === o.value ? ' is-selected' : '')}
            onClick={() => onSelect(o.value)}>
            <span><b>{o.label}</b>{o.hint ? <small>{o.hint}</small> : null}</span>
            {selected === o.value && <span className="picklist-check">✓</span>}
          </button>
        ))}
      </div>
      {/* В макете блок количества появляется ТОЛЬКО после выбора продукта. */}
      {selected && (
      <div className="m-sec">
        <div className="m-sec-label">
          Количество
          {amountHint ? <span className="m-sec-hint">{amountHint}</span> : null}
        </div>
        <span className="num">
          <input inputMode="decimal" value={amount ?? ''} aria-label="Количество"
            onChange={e => onAmount(e.target.value === '' ? null : Number(e.target.value))} />
          <button type="button" tabIndex={-1}>{humanizeUnit(unit)}</button>
        </span>
      </div>
      )}
      {children}
      {ownFooter && (
        <div className="modal-foot">
          {onCancel && <button type="button" className="btn btn-soft" onClick={onCancel}>Отмена</button>}
          <button type="button" className="btn btn-primary" onClick={onAdd} disabled={!canAdd || busy}>
            {busy ? 'Добавляем…' : 'Добавить'}
          </button>
        </div>
      )}
    </>
  );
}
