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
// k1651 (P1): пересчёт между единицей показа и учётной единицей продукта.
// Значение в поле всегда выводится из учётного количества и выбранной единицы,
// а не хранится отдельно — поэтому метка и число не могут разъехаться.
const UNIT_FACTOR: Record<string, number> = { г: 1, кг: 1000, мл: 1, л: 1000 };

const num = (s: string) => Number(String(s).replace(/\s/g, '').replace(',', '.'));

/** Учётное количество → число в единице показа (0,2 кг → 200 при unit='г'). */
function toDisplayAmount(base: number, baseUnit: string, unit: string): number {
  const factor = (UNIT_FACTOR[baseUnit] ?? 1) / (UNIT_FACTOR[unit] ?? 1);
  return Math.round(base * factor * 1000) / 1000;
}

/** Единица показа → учётное количество (200 г → 0,2 кг). */
function toBaseAmount(amount: number, unit: string, baseUnit: string): number {
  const factor = (UNIT_FACTOR[unit] ?? 1) / (UNIT_FACTOR[baseUnit] ?? 1);
  return Math.round(amount * factor * 1000) / 1000;
}

function text(amount: number): string {
  return String(amount).replace('.', ',');
}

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

export default function TripSostavRow({ row, qtyText, onToggle, onQtyCommit, overridden, onReset }: {
  row: SostavRowModel;
  qtyText: string;
  onToggle: () => void;
  /** k1238/k1681: сохранить количество (PUT/DELETE amount-overrides + очередь). */
  onQtyCommit?: (ingredientId: string, value: { amount: number; unit: string }) => void;
  /** k1681: количество изменено вручную — показываем «Сбросить к расчёту». */
  overridden?: boolean;
  onReset?: () => void;
}) {
  const baseLabel = unitShortLabel(row.unit);
  const [editing, setEditing] = useState(false);
  // Учётное количество (в единице продукта) — единственный источник правды.
  const [base, setBase] = useState(() => num(qtyText));
  // Единица показа: пока пользователь сам не переключил — учётная.
  const [unit, setUnit] = useState(baseLabel);
  const [draft, setDraft] = useState(() => qtyText.replace('.', ','));

  // Внешний пересчёт (люди/исключения/async) меняет qtyText — это учётное число.
  // Единицу показа НЕ сбрасываем: 200 г остаются 200 г, метка и число согласованы.
  useEffect(() => {
    const next = num(qtyText);
    if (Number.isFinite(next)) setBase(next);
  }, [qtyText]);
  // Смена учётной единицы продукта (редко) — показываем в ней же.
  useEffect(() => { setUnit(unitShortLabel(row.unit)); }, [row.unit]);

  const displayAmount = toDisplayAmount(base, baseLabel, unit);
  const display = unit === baseLabel ? qtyText.replace('.', ',') : text(displayAmount);

  const wrapRef = useOutsideClose(editing, () => setEditing(false));
  const commit = () => {
    const parsed = num(draft.trim() || display);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setEditing(false);
      return;
    }
    // Повторный коммит уже показанного значения (фокус + Tab) — не меняем число.
    const nextBase = unit === baseLabel ? parsed : toBaseAmount(parsed, unit, baseLabel);
    if (!Number.isFinite(nextBase) || Math.abs(nextBase - base) < 1e-9) {
      setEditing(false);
      return;
    }
    setBase(nextBase);
    onQtyCommit?.(row.ingredientId, { amount: parsed, unit });
    setEditing(false);
  };

  const switchUnit = () => {
    const nextUnit = UNIT_SWITCH[unit] ?? unit;
    if (nextUnit === unit) { setEditing(false); return; }
    // Пересчитываем то, что видно в поле, в новую единицу (0,08 кг → 80 г).
    const shown = Number.isFinite(num(draft)) ? num(draft) : displayAmount;
    const converted = Math.round(shown * ((UNIT_FACTOR[unit] ?? 1) / (UNIT_FACTOR[nextUnit] ?? 1)) * 1000) / 1000;
    const nextBase = toBaseAmount(converted, nextUnit, baseLabel);
    setUnit(nextUnit);
    setBase(nextBase);
    setDraft(text(converted));
    // Переключение единицы само по себе количество не меняет — на сервер уходим
    // только если пересчёт реально сдвинул учётное значение (иначе появлялся бы
    // ложный оверрайд и «Сбросить к расчёту» после простого тапа по «кг»).
    if (Math.abs(nextBase - base) > 1e-9) {
      onQtyCommit?.(row.ingredientId, { amount: converted, unit: nextUnit });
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
                        onClick={switchUnit}>
                  {unit}
                </button>
              </span>
            ) : (
              <>
                <button type="button" className="amt-btn" aria-label={`Изменить количество: ${row.name}`}
                        onClick={() => { setDraft(display); setEditing(true); }}>
                  {display} {unit}
                </button>
                {/* k1681/mock `data-qreset`: вернуть рассчитанное количество */}
                {overridden && (
                  <button type="button" className="pick-info" onClick={onReset}
                          aria-label={`Сбросить к расчёту: ${row.name}`}>
                    Сбросить к расчёту
                  </button>
                )}
              </>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}
