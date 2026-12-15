import { useState } from 'react';

import { checklistRowKey, type ChecklistGroup } from '../../utils/checklist';
import MarkAllConfirmModal from '../MarkAllConfirmModal';
import { ScreenStateView } from '../ScreenStateViews';
import { useOffline } from '../../hooks/useOffline';

import TripShopRow from './TripShopRow';

export interface TripShopMobileProps {
  groups: ChecklistGroup[];
  bought: Set<string>;
  onToggleRow: (key: string) => void;
  onSetAll: (on: boolean) => void;
  /** фактический вес/объём по позиции (тот же, что в «Составе») */
  actualQty?: Record<string, { amount: number; unit: string }>;
  onQtyCommit?: (ingredientId: string, value: { amount: number; unit: string }) => void;
}

/**
 * k1238: мобильный «Магазин» — 1:1 trip2.html (#v-shop):
 * поиск (.searchbar/.inp) → подсказка .page-hint → .tools («Осталось N»,
 * «Отметить всё купленным», счётчик «N из M куплено») → группы .grp-h
 * + строки .row-item. Шапка и этапы — общие (.trip-header-glass/.stage-bar).
 */
export default function TripShopMobile(props: TripShopMobileProps) {
  const { groups, bought, onToggleRow, onSetAll, actualQty, onQtyCommit } = props;
  // k2116: офлайн-баннер над работающим экраном.
  const { online } = useOffline();
  const [query, setQuery] = useState('');
  const [onlyLeft, setOnlyLeft] = useState(false);
  const [ask, setAsk] = useState(false);
  // k1676 п.14: баннер-подсказка живёт до первого действия (галочка/правка/поиск)
  // и возвращается при новом входе (компонент монтируется заново).
  const [hintShown, setHintShown] = useState(true);
  const done = () => setHintShown(false);

  const keyOf = (row: { ingredientId: string | number; needed: number }) => checklistRowKey({ ingredientId: String(row.ingredientId), needed: row.needed });
  const all = groups.flatMap(g => g.rows);
  const inShop = all.length;
  const boughtCount = all.filter(r => bought.has(keyOf(r))).length;
  const allBought = inShop > 0 && boughtCount === inShop;
  const q = query.trim().toLowerCase();
  const visible = groups
    .map(g => ({ ...g, rows: g.rows.filter(r => (!q || r.name.toLowerCase().includes(q)) && (!onlyLeft || !bought.has(keyOf(r)))) }))
    .filter(g => g.rows.length > 0);

  return (
    <div className="m-trip m-shop" data-testid="m-trip-shop">
      <ScreenStateView offline={!online} />
      <div className="view">
        <div className="searchbar">
          <div className="search-wrap">
            <input className="inp" value={query} onChange={(e) => { setQuery(e.target.value); done(); }}
                   placeholder="Найти продукт…" aria-label="Найти продукт" />
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
            </svg>
          </div>
        </div>

        {hintShown && (
          <div className="page-hint">
            Чек-лист для закупки. Отмечайте, что взяли — отмеченное меркнет. Количество можно поправить, нажав на него.
          </div>
        )}

        <div className="tools">
          <button type="button" className={'btn btn-sm ' + (onlyLeft ? 'btn-primary' : 'btn-ghost')}
                  onClick={() => setOnlyLeft(v => !v)}>Осталось {inShop - boughtCount}</button>
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setAsk(true)}>
            {allBought ? 'Снять все отметки' : 'Отметить всё купленным'}
          </button>
          <span style={{ flex: 1 }} />
          <span className="list-counter">{boughtCount} из {inShop} куплено</span>
        </div>

        {visible.length === 0 && (
          onlyLeft && inShop > 0 && allBought ? (
            <div className="empty">
              Всё куплено
              <div style={{ marginTop: 10 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOnlyLeft(false)}>Показать весь список</button>
              </div>
            </div>
          ) : (
            <div className="empty">Ничего не найдено</div>
          )
        )}

        {visible.map(group => (
          <div key={group.category}>
            <div className="grp-h"><span>{group.category}</span><span className="manual-cnt">{group.rows.length}</span></div>
            {group.rows.map(row => {
              const key = keyOf(row);
              return (
                <TripShopRow key={key}
                  // k3452: фактическое количество хранится по ingredientId (как в TripShopTab),
                  // а не по ключу отметки checklistRowKey — иначе после reload значение «терялось».
                  row={{ ...row, actual: actualQty?.[String(row.ingredientId)] ?? null }}
                  bought={bought.has(key)}
                  onToggle={() => { done(); onToggleRow(key); }}
                  onQtyCommit={(id, v) => { done(); onQtyCommit?.(id, v); }} />
              );
            })}
          </div>
        ))}
      </div>

      {ask && <MarkAllConfirmModal unmark={allBought} count={inShop}
        onCancel={() => setAsk(false)} onConfirm={() => { onSetAll(!allBought); setAsk(false); }} />}
    </div>
  );
}
