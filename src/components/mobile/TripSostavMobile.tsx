import { ChevronLeft, MoreVertical, Search } from 'lucide-react';

import type { Trip } from '../../types/tripDetail';
import type { ChecklistGroup } from '../../utils/checklist';
import type { TripManualItem } from '../../api/tripManualItems';

import TripSostavRow from './TripSostavRow';

const STAGES = [['menu', 'Меню'], ['shopping', 'Состав'], ['store', 'Магазин'], ['checks', 'Чеки'], ['ready', 'Итог']] as const;

export interface TripSostavMobileProps {
  trip: Trip;
  stage: string;
  onStage: (s: 'menu' | 'shopping' | 'store' | 'checks' | 'ready') => void;
  onBack: () => void;
  checklist: ChecklistGroup[];
  query: string;
  onQuery: (v: string) => void;
  excluded: Set<string>;
  manualItems: TripManualItem[];
  onToggle: (id: string) => void;
}

/** k1225: мобильный «Состав» по trip2.html. */
export default function TripSostavMobile(props: TripSostavMobileProps) {
  const { trip, stage, onStage, onBack, checklist, query, onQuery, excluded, manualItems, onToggle } = props;
  const q = query.trim().toLowerCase();
  return (
    <div className="m-trip m-sostav" data-testid="m-trip-sostav">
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
          <input className="search" value={query} onChange={(e) => onQuery(e.target.value)}
                 placeholder="Найти блюдо в походе…" aria-label="Найти блюдо в походе" />
        </div>
      </div>
      <div className="section-label m-sostav-title">СОСТАВ ЗАКУПКИ</div>
      <div className="m-sostav-list">
        {checklist.map(group => {
          const rows = group.rows.filter(r => !q || r.name.toLowerCase().includes(q));
          if (rows.length === 0) return null;
          return (
            <div key={group.category}>
              <div className="grp-h"><span>{group.category}</span><span className="grp-cnt">{rows.length}</span></div>
              {rows.map(r => (
                <TripSostavRow key={String(r.ingredientId)} row={{
                  ingredientId: String(r.ingredientId), name: r.name, category: r.category,
                  needed: r.needed, unit: r.unit, excluded: excluded.has(r.ingredientId),
                  manual: manualItems.some(mi => String(mi.ingredientId) === String(r.ingredientId)),
                  onToggle: () => onToggle(r.ingredientId),
                }} qtyText={String(r.needed)} onToggle={() => onToggle(r.ingredientId)} />
              ))}
            </div>
          );
        })}
        {checklist.length === 0 && <div className="empty" style={{ padding: 18 }}>Состав пуст — сначала соберите меню</div>}
      </div>
    </div>
  );
}
