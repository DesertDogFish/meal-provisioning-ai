import { useState } from 'react';
import { ChevronLeft, MoreVertical, Search } from 'lucide-react';

import type { Trip } from '../../types/tripDetail';
import type { ChecklistGroup } from '../../utils/checklist';
import { pluralize } from '../../utils/pluralize';
import MarkAllConfirmModal from '../MarkAllConfirmModal';

import TripShopRow from './TripShopRow';

const STAGES = [['menu', 'Меню'], ['shopping', 'Состав'], ['store', 'Магазин'], ['checks', 'Чеки'], ['ready', 'Итог']] as const;

export interface TripShopMobileProps {
  trip: Trip;
  stage: string;
  onStage: (s: 'menu' | 'shopping' | 'store' | 'checks' | 'ready') => void;
  onBack: () => void;
  groups: ChecklistGroup[];
  bought: Set<string>;
  onToggleRow: (key: string) => void;
  onSetAll: (on: boolean) => void;
}

/** k1227: мобильный «Магазин» по trip2.html. */
export default function TripShopMobile(props: TripShopMobileProps) {
  const { trip, stage, onStage, onBack, groups, bought, onToggleRow, onSetAll } = props;
  const [query, setQuery] = useState('');
  const [onlyLeft, setOnlyLeft] = useState(false);
  const [ask, setAsk] = useState(false);
  const all = groups.flatMap(g => g.rows);
  const inShop = all.length;
  const boughtCount = all.filter(r => bought.has(String(r.ingredientId))).length;
  const q = query.trim().toLowerCase();
  const visible = groups.map(g => ({ ...g, rows: g.rows.filter(r => (!q || r.name.toLowerCase().includes(q)) && (!onlyLeft || !bought.has(String(r.ingredientId)))) })).filter(g => g.rows.length > 0);
  return (
    <div className="m-trip m-shop" data-testid="m-trip-shop">
      <div className="m-topbar">
        <button type="button" className="ico" aria-label="Назад" onClick={onBack}><ChevronLeft size={20} /></button>
        <h1>{trip.name}</h1>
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
                 placeholder="Найти продукт…" aria-label="Найти продукт" />
        </div>
      </div>
      <div className="m-tools">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOnlyLeft(v => !v)}>Осталось {inShop - boughtCount}</button>
        <button type="button" className="btn btn-soft btn-sm" onClick={() => setAsk(true)}>{inShop > 0 && boughtCount === inShop ? 'Снять все отметки' : 'Отметить всё купленным'}</button>
        <span className="list-counter">{boughtCount} из {inShop} куплено</span>
      </div>
      <div className="m-shop-list">
        {visible.map(group => (
          <div key={group.category}>
            <div className="grp-h"><span>{group.category}</span><span className="grp-cnt">{group.rows.length}</span></div>
            {group.rows.map(row => {
              const key = String(row.ingredientId);
              return <TripShopRow key={key} row={row} bought={bought.has(key)}
                amount={`${row.needed} ${row.unit}`} onToggle={() => onToggleRow(key)} />;
            })}
          </div>
        ))}
        {visible.length === 0 && <div className="empty" style={{ padding: 18 }}>Ничего не найдено</div>}
      </div>
      <span hidden>{pluralize(inShop, ['позиция', 'позиции', 'позиций'])}</span>
      {ask && <MarkAllConfirmModal unmark={boughtCount === inShop} count={inShop}
        onCancel={() => setAsk(false)} onConfirm={() => { onSetAll(boughtCount < inShop); setAsk(false); }} />}
    </div>
  );
}
