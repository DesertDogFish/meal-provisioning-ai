import { useMemo, useState } from 'react';
import { ChevronLeft, MoreVertical, Search } from 'lucide-react';

import type { TripView } from '../../utils/tripDerived';
import { checklistRowKey } from '../../utils/checklist';
import { buildCheckRows, groupCheckRows, enteredFactsTotal, type CheckRow } from '../ChecksModel';
import { formatRub } from '../../utils/format';
import TripCheckRow from './TripCheckRow';

const STAGES = [['menu', 'Меню'], ['shopping', 'Состав'], ['store', 'Магазин'], ['checks', 'Чеки'], ['ready', 'Итог']] as const;

export interface TripChecksMobileProps {
  tripName: string;
  stage: string;
  onStage: (s: 'menu' | 'shopping' | 'store' | 'checks' | 'ready') => void;
  onBack: () => void;
  view: TripView;
  boughtSet: ReadonlySet<string>;
  onCommitActualTotal: (row: CheckRow, total: number | null) => Promise<void> | void;
}

/** k1229: мобильные «Чеки» по trip2.html. */
export default function TripChecksMobile(props: TripChecksMobileProps) {
  const { tripName, stage, onStage, onBack, view, boughtSet, onCommitActualTotal } = props;
  const [query, setQuery] = useState('');
  const all = useMemo(() => buildCheckRows(view), [view]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? all.filter(r => r.ingredientName.toLowerCase().includes(q)) : all;
  }, [all, query]);
  const groups = useMemo(() => groupCheckRows(rows, view), [rows, view]);
  const entered = useMemo(() => enteredFactsTotal(rows), [rows]);
  const isBought = (r: CheckRow) => boughtSet.has(checklistRowKey({ ingredientId: r.ingredientId, needed: r.totalAmount }));
  const boughtCount = all.filter(isBought).length;
  const locked = all.length > 0 && boughtCount < all.length;
  const filled = rows.filter(r => r.enteredUnitPrice != null).length;
  const commit = (row: CheckRow, raw: string) => {
    const n = Number(raw.replace(',', '.'));
    void onCommitActualTotal(row, Number.isFinite(n) && n > 0 ? n : null);
  };
  return (
    <div className="m-trip m-checks" data-testid="m-trip-checks">
      <div className="m-topbar">
        <button type="button" className="ico" aria-label="Назад" onClick={onBack}><ChevronLeft size={20} /></button>
        <h1>{tripName}</h1>
        <button type="button" className="ico" aria-label="Ещё"><MoreVertical size={18} /></button>
      </div>
      <div className="seg m-stages" role="tablist" aria-label="Этапы похода">
        {STAGES.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={stage === id} onClick={() => onStage(id)}>{label}</button>
        ))}
      </div>
      <div className="m-searchbar">
        <div className="search-wrap">
          <Search size={16} aria-hidden />
          <input className="search" value={query} onChange={(e) => setQuery(e.target.value)}
                 placeholder="Найти позицию чека…" aria-label="Найти позицию чека" />
        </div>
      </div>
      <div className="section-label m-checks-title">ЧЕКИ</div>
      <div className="m-checks-list">
        <div className="m-checks-sub">вписано {filled} из {rows.length} позиций</div>
        {locked && <div className="hint">Суммы можно вписать после закупки — отмечено {boughtCount} из {all.length}.</div>}
        {groups.map(g => (
          <div key={g.category}>
            <div className="grp-h"><span>{g.category}</span><span className="grp-cnt">{g.items.length}</span></div>
            {g.items.map(r => <TripCheckRow key={r.ingredientId} row={r} bought={isBought(r)} onCommit={commit} />)}
          </div>
        ))}
        {rows.length === 0 && <div className="empty" style={{ padding: 18 }}>Нет позиций для чека</div>}
        <div className="m-checks-total"><span>Итого по чекам</span><b>{entered ? formatRub(entered) : 'нет данных'}</b></div>
      </div>
    </div>
  );
}
