import { useEffect, useState } from 'react';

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

/** k1225: строка мобильного «Состава» (trip2 .sostav-row 57, cb 24 / 1fr / qty). */
export default function TripSostavRow({ row, qtyText, onToggle }: { row: SostavRowModel; qtyText: string; onToggle: () => void }) {
  // TODO: связать с объёмом закупки — отдельная задача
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

  const commit = () => {
    setDisplay(draft.trim() || display);
    setEditing(false);
  };

  return (
    <div className={'prow sostav-row' + (row.excluded ? ' off' : '')} data-testid="sostav-row">
      <input className="cb" type="checkbox" checked={row.excluded} onChange={onToggle}
             aria-label={`Исключить: ${row.name}`} />
      <div className="prow-body">
        <div className="prow-name">{row.name}</div>
        <div className="prow-meta">{row.category.toLowerCase()} · {row.manual ? 'добавлено вручную' : 'из рецептов'}</div>
      </div>
      <span className="num">
        <span className={'qty-inline' + (editing ? '' : ' qty-inline--hidden')}>
          <input className="qty-input" value={editing ? draft : display} readOnly={!editing}
                 inputMode="decimal" aria-label={`Количество: ${row.name}`}
                 onChange={(e) => setDraft(e.target.value)} onBlur={commit} />
          {editing && (
            <button type="button" className="qty-unit-btn" aria-label="Единица измерения"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setDisplay(draft.trim() || display);
                      setUnit(prev => UNIT_SWITCH[prev] ?? prev);
                      setEditing(false);
                    }}>
              {unit}
            </button>
          )}
        </span>
        {!editing && (
          <button type="button" className="amt-btn" aria-label={`Изменить количество: ${row.name}`}
                  onClick={() => { setDraft(display); setEditing(true); }}>
            {display} {unit}
          </button>
        )}
      </span>
    </div>
  );
}
