import { useEffect, useRef, useState } from 'react';

import { unitShortLabel } from '../../utils/format';

export interface SostavRowModel {
  ingredientId: string;
  name: string;
  category: string;
  needed: number;
  unit: string;
  excluded: boolean;
  manual: boolean;
  onToggle: () => void;
}

// trip2.html:1136 — переключаем только вес/объём; штуки и упаковки остаются как есть.
const UNIT_SWITCH: Record<string, string> = {
  кг: 'г', г: 'кг', л: 'мл', мл: 'л',
};

/**
 * k1237: строка «Состава» — 1:1 trip2.html (#v-sostav): чекбокс 24×24
 * («в закупке»), имя, справа количество кнопкой .amt-btn, а у исключённой
 * строки — подпись «убрано из закупки» (.qty-none).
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

export default function TripSostavRow({ row, qtyText, onToggle, onQtyCommit }: {
  row: SostavRowModel;
  qtyText: string;
  onToggle: () => void;
  /** k1238: сохранить фактический вес/объём (тот же путь, что «Магазин»). */
  onQtyCommit?: (ingredientId: string, value: { amount: number; unit: string }) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(qtyText.replace('.', ','));
  const [display, setDisplay] = useState(qtyText.replace('.', ','));
  const [unit, setUnit] = useState(unitShortLabel(row.unit));

  // Пересчёт чеклиста (люди/исключения/async) меняет qtyText — синхронизируем черновик.
  useEffect(() => {
    const next = qtyText.replace('.', ',');
    setDraft(next);
    setDisplay(next);
  }, [qtyText]);
  useEffect(() => { setUnit(unitShortLabel(row.unit)); }, [row.unit]);

  const wrapRef = useOutsideClose(editing, () => setEditing(false));
  const commit = () => {
    const raw = (draft.trim() || display).replace(/\s/g, '').replace(',', '.');
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      setDisplay(String(parsed).replace('.', ','));
      onQtyCommit?.(row.ingredientId, { amount: parsed, unit });
    } else {
      setDisplay(display);
    }
    setEditing(false);
  };

  return (
    <div className={'sostav-row' + (row.excluded ? ' is-excluded' : '')} data-testid="sostav-row">
      <input className="cb" type="checkbox" checked={!row.excluded} onChange={onToggle}
             aria-label={`В закупке: ${row.name}`} />
      <div className="sostav-body">
        <div className="sostav-top">
          <span className="sostav-name">{row.name}</span>
          <span className="sostav-qty">
            {row.excluded ? (
              <span className="qty-none">убрано из закупки</span>
            ) : editing ? (
              <span className="qty-inline" ref={wrapRef}>
                <input className="qty-input" value={draft} inputMode="decimal"
                       aria-label={`Количество: ${row.name}`}
                       onChange={(e) => setDraft(e.target.value)} onBlur={commit} />
                <button type="button" className="qty-unit-btn" aria-label="Единица измерения"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setDisplay(draft.trim() || display);
                          setUnit(prev => UNIT_SWITCH[prev] ?? prev);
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
          </span>
        </div>
      </div>
    </div>
  );
}
