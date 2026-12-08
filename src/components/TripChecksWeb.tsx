import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';

import { formatAmount } from '../utils/calculations';
import { formatRub } from '../utils/format';
import { checklistRowKey } from '../utils/checklist';
import type { TripView } from '../utils/tripDerived';
import type { CheckRow } from './ChecksModel';
import { buildCheckRows, groupCheckRows, enteredFactsTotal } from './ChecksModel';

/** k1181: чеки собраны из trip-web.html (renderChecks). */
export interface TripChecksWebProps {
  view: TripView;
  boughtSet: ReadonlySet<string>;
  onCommitActualTotal: (row: CheckRow, total: number | null) => Promise<void> | void;
}

const money = (v: number): string => formatRub(v);

export function TripChecksWeb({ view, boughtSet, onCommitActualTotal }: TripChecksWebProps) {
  const [query, setQuery] = useState('');
  const [grand, setGrand] = useState('');

  const all = useMemo(() => buildCheckRows(view), [view]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? all.filter(r => r.ingredientName.toLowerCase().includes(q)) : all;
  }, [all, query]);
  const groups = useMemo(() => groupCheckRows(rows, view), [rows, view]);
  const enteredTotal = useMemo(() => enteredFactsTotal(rows), [rows]);

  const isBought = (r: CheckRow) => boughtSet.has(checklistRowKey({ ingredientId: r.ingredientId, needed: r.totalAmount }));
  const boughtCount = all.filter(isBought).length;
  const locked = all.length > 0 && boughtCount < all.length;
  const filled = rows.filter(r => r.enteredUnitPrice != null).length;

  const commit = (row: CheckRow, raw: string) => {
    const n = Number(raw.replace(',', '.'));
    void onCommitActualTotal(row, Number.isFinite(n) && n > 0 ? n : null);
  };

  return (
    <div data-testid="trip-checks">
      <div className="toolbar" style={{ margin: '0 0 12px' }}>
        <div className="search-wrap">
          <Search size={16} aria-hidden />
          <input className="search" value={query} onChange={(e) => setQuery(e.target.value)}
                 placeholder="Найти позицию чека…" aria-label="Найти позицию чека" />
        </div>
      </div>
      <div className="section-label">Чеки</div>
      <div className="panel">
        <div className="panel-head">
          <div className="panel-sub">вписано {filled} из {rows.length} позиций</div>
        </div>
        {locked && (
          <div className="hint" id="checks-lock">
            Суммы можно вписать после закупки — отмечено {boughtCount} из {all.length}. Закройте закупку в магазине.
          </div>
        )}
        {groups.map(g => (
          <div key={g.category}>
            <div className="grp"><span>{g.category}</span><span className="grp-cnt">{g.items.length}</span></div>
            {g.items.map(r => (
              <div className="prow prow--plain" key={r.ingredientId}>
                <div>
                  <div className="prow-name">{r.ingredientName}</div>
                  <div className="prow-meta">{formatAmount(r.totalAmount, r.unit)} · {isBought(r) ? 'куплено' : 'не куплено'}</div>
                </div>
                <span className="num">
                  <input inputMode="decimal" placeholder="0"
                         defaultValue={r.enteredUnitPrice != null ? String(r.enteredUnitPrice).replace('.', ',') : ''}
                         aria-label={`Сумма: ${r.ingredientName}`}
                         onBlur={(e) => commit(r, e.target.value)}
                         onKeyDown={(e) => { if (e.key === 'Enter') commit(r, (e.target as HTMLInputElement).value); }} />
                  <span className="unit">₽</span>
                </span>
              </div>
            ))}
          </div>
        ))}
        {rows.length === 0 && <div className="empty">Нет позиций</div>}
        <div className="checks-grand">
          <div>
            <div className="checks-grand-title">Общая сумма чека</div>
            <div className="panel-sub">если по позициям вписывать не хотите</div>
          </div>
          <span className="num">
            <input id="checks-grand" inputMode="decimal" placeholder="0" value={grand}
                   onChange={(e) => setGrand(e.target.value)} aria-label="Общая сумма чека" />
            <span className="unit">₽</span>
          </span>
        </div>
        <div className="totalbar">
          <span>Итого по чекам</span>
          <b className="checks-sum">{enteredTotal ? money(enteredTotal) : 'нет данных'}</b>
        </div>
        {filled < rows.length && (
          <div className="hint">Цены пока примерные — введите суммы чеков, и цифра станет точной.</div>
        )}
      </div>
    </div>
  );
}

export default TripChecksWeb;
