import { useEffect, useRef, useState } from 'react';

import { formatNum, unitShortLabel } from '../../utils/format';
import type { ChecklistRow } from '../../utils/checklist';

// trip2.html:1136 — вес↔объём переключается, штуки/упаковки не трогаем.
const UNIT_SWITCH: Record<string, string> = { кг: 'г', г: 'кг', л: 'мл', мл: 'л' };
// k1238: при смене единицы значение пересчитываем (2 кг → 2000 г), иначе «2 г» вводит в заблуждение.
const UNIT_FACTOR: Record<string, number> = { г: 1, кг: 1000, мл: 1, л: 1000 };

export interface TripShopRowModel extends ChecklistRow {
  /** фактический вес/объём, если его уже вводили */
  actual?: { amount: number; unit: string } | null;
}

/**
 * k1238: строка «Магазина» — 1:1 trip2.html (#v-shop): чекбокс «куплено»
 * (24×24, accent), имя, справа количество кнопкой .amt-btn или полем .qty-inline.
 * Купленная строка получает .bought (фон success 8%, имя зачёркнуто).
 */
/** k1238: клик мимо поля веса закрывает правку и возвращает кнопку. */
function useOutsideClose(editing: boolean, close: () => void) {
  const ref = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (!editing) return;
    const onDown = (e: Event) => {
      const el = ref.current;
      if (el && e.target instanceof Node && !el.contains(e.target)) close();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [editing, close]);
  return ref;
}

export default function TripShopRow({ row, bought, onToggle, onQtyCommit }: {
  row: TripShopRowModel;
  bought: boolean;
  onToggle: () => void;
  onQtyCommit?: (ingredientId: string, value: { amount: number; unit: string }) => void;
}) {
  const base = row.actual ? row.actual.amount : row.needed;
  const baseUnit = row.actual ? row.actual.unit : unitShortLabel(row.unit);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(formatNum(base, Number.isInteger(base) ? 0 : 2));
  const [display, setDisplay] = useState(formatNum(base, Number.isInteger(base) ? 0 : 2));
  const [unit, setUnit] = useState(baseUnit);

  useEffect(() => {
    const next = formatNum(base, Number.isInteger(base) ? 0 : 2);
    setDraft(next);
    setDisplay(next);
  }, [base]);
  useEffect(() => { setUnit(baseUnit); }, [baseUnit]);

  const wrapRef = useOutsideClose(editing, () => setEditing(false));
  const commit = () => {
    const parsed = Number(draft.trim().replace(/\s/g, '').replace(',', '.'));
    if (Number.isFinite(parsed) && parsed > 0) {
      setDisplay(formatNum(parsed, Number.isInteger(parsed) ? 0 : 2));
      onQtyCommit?.(String(row.ingredientId), { amount: parsed, unit });
    } else {
      setDisplay(formatNum(base, Number.isInteger(base) ? 0 : 2));
    }
    setEditing(false);
  };

  return (
    <div className={'row-item' + (bought ? ' bought' : '')} data-testid="shop-row">
      <input className="cb" type="checkbox" checked={bought} onChange={onToggle}
             aria-label={`Куплено: ${row.name}`} />
      <div className="row-name">{row.name}</div>
      {editing ? (
        <span className="qty-inline" ref={wrapRef}>
          <input className="qty-input" value={draft} inputMode="decimal"
                 aria-label={`Фактически беру: ${row.name}`}
                 onChange={(e) => setDraft(e.target.value)} onBlur={commit}
                 onKeyDown={(e) => {
                   if (e.key === 'Enter') { e.currentTarget.blur(); }
                   if (e.key === 'Escape') {
                     setDraft(formatNum(base, Number.isInteger(base) ? 0 : 2));
                     setDisplay(formatNum(base, Number.isInteger(base) ? 0 : 2));
                     setEditing(false);
                   }
                 }} />
          <button type="button" className="qty-unit-btn" aria-label="Единица"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const nextUnit = UNIT_SWITCH[unit] ?? unit;
                    const factor = (UNIT_FACTOR[unit] ?? 1) / (UNIT_FACTOR[nextUnit] ?? 1);
                    const converted = (Number(draft.trim().replace(/,/g, '.')) || 0) * factor;
                    const text = formatNum(converted, Number.isInteger(converted) ? 0 : 2);
                    setUnit(nextUnit);
                    setDraft(text);
                    setDisplay(text);
                    onQtyCommit?.(String(row.ingredientId), { amount: converted, unit: nextUnit });
                    setEditing(false);
                  }}>
            {unit}
          </button>
        </span>
      ) : (
        <button type="button" className="amt-btn" aria-label={`Изменить количество: ${row.name}`}
                onClick={() => { setDraft(display); setEditing(true); }}>
          {display} {unit}
        </button>
      )}
    </div>
  );
}
