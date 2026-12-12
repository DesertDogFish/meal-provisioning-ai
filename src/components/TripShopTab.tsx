import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';

import { unitShortLabel } from '../utils/format';
import { formatAmount } from '../utils/calculations';
import { checklistRowKey, type ChecklistGroup } from '../utils/checklist';
import type { ChecklistActual } from '../utils/tripStaging';

import { Button } from './Button';
import MarkAllConfirmModal from './MarkAllConfirmModal';
import { ScreenStateView } from './ScreenStateViews';
import { useOffline } from '../hooks/useOffline';

/** k1179: вкладка «Магазин» по trip-web.html (renderShop). */
export interface TripShopTabProps {
  groups: ChecklistGroup[];
  bought: Set<string>;
  actualQty: Record<string, ChecklistActual>;
  /** id ингредиентов ручных позиций — для meta «добавлено вручную» */
  manualIngredientIds?: ReadonlySet<string>;
  onToggleRow: (key: string) => void;
  onCommitActualQty: (ingredientId: string, value: { amount: number; unit: string } | null) => void;
  onSetAll: (on: boolean) => void;
}

export function TripShopTab({
  groups, bought, actualQty, manualIngredientIds, onToggleRow, onCommitActualQty, onSetAll,
}: TripShopTabProps) {
  // k2116: офлайн-баннер над работающим экраном.
  const { online } = useOffline();
  const [onlyLeft, setOnlyLeft] = useState(false);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [hintOpen, setHintOpen] = useState(true);

  const allRows = useMemo(() => groups.flatMap(g => g.rows), [groups]);
  const boughtCount = allRows.filter(r => bought.has(checklistRowKey(r))).length;
  const total = allRows.length;
  const left = total - boughtCount;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groups
      .map(g => ({
        ...g,
        rows: g.rows.filter(r => (!onlyLeft || !bought.has(checklistRowKey(r))) && (!q || r.name.toLowerCase().includes(q))),
      }))
      .filter(g => g.rows.length > 0);
  }, [groups, onlyLeft, bought, query]);

  const qtyOf = (r: ChecklistGroup['rows'][number]) => {
    const a = actualQty[r.ingredientId];
    return a ? { amount: a.amount, unit: a.unit } : { amount: r.buyAmount, unit: r.unit };
  };

  const [markAllOpen, setMarkAllOpen] = useState(false);

  const commit = (id: string, unit: string) => {
    const n = Number(draft.replace(',', '.'));
    if (Number.isFinite(n) && n >= 0) onCommitActualQty(id, { amount: n, unit });
    setEditing(null);
  };

  return (
    <div data-testid="trip-shop">
      <ScreenStateView offline={!online} />
      <div className="toolbar" style={{ margin: '0 0 12px' }}>
        <Button variant={onlyLeft ? 'soft' : 'ghost'} size="sm" disabled={left === 0 && !onlyLeft}
                onClick={() => setOnlyLeft(v => !v)}>Осталось {left}</Button>
        <Button variant="ghost" size="sm" onClick={() => setMarkAllOpen(true)}>
          {total > 0 && boughtCount === total ? 'Снять все отметки' : 'Отметить всё купленным'}
        </Button>
        <div className="search-wrap">
          <Search size={16} aria-hidden />
          <input className="search" value={query} onChange={(e) => setQuery(e.target.value)}
                 placeholder="Найти продукт…" aria-label="Найти продукт в магазине" />
        </div>
      </div>
      <div className="section-label">Магазин</div>
      <div className="panel">
        <div className="panel-head">
          <div className="panel-sub">{boughtCount} из {total} куплено</div>
        </div>
        {hintOpen && (
          <button type="button" className="hint" onClick={() => setHintOpen(false)}>
            Чек-лист для закупки. Отмечайте, что взяли — отмеченное меркнет. Количество можно поправить, нажав на него.
          </button>
        )}
        {visible.map(group => (
          <div key={group.category}>
            <div className="grp"><span>{group.category}</span><span className="grp-cnt">{group.rows.length}</span></div>
            {group.rows.map(row => {
              const key = checklistRowKey(row);
              const isBought = bought.has(key);
              const q = qtyOf(row);
              const manual = manualIngredientIds?.has(String(row.ingredientId));
              return (
                <div key={key} className={`prow${isBought ? ' is-bought' : ''}`}>
                  <label className="chk-hit">
                    <input className="chk" type="checkbox" checked={isBought}
                           onChange={() => onToggleRow(key)} aria-label={`Куплено: ${row.name}`} />
                  </label>
                  <div>
                    <div className="prow-name">
                      {row.name}
                      {isBought && <span className="prow-bought">куплено</span>}
                    </div>
                    <div className="prow-meta">{manual ? 'добавлено вручную' : 'из рецептов'}</div>
                  </div>
                  {editing === key ? (
                    <span className="num">
                      <input value={draft} inputMode="decimal"
                             aria-label={`Количество: ${row.name}`}
                             onChange={(e) => setDraft(e.target.value)}
                             onBlur={() => commit(String(row.ingredientId), q.unit)}
                             onKeyDown={(e) => {
                               if (e.key === 'Enter') commit(String(row.ingredientId), q.unit);
                               if (e.key === 'Escape') setEditing(null);
                             }} />
                      <span className="unit">{unitShortLabel(q.unit)}</span>
                    </span>
                  ) : (
                    <button type="button" className="mini"
                            aria-label={`Изменить количество: ${row.name}`}
                            onClick={() => { setEditing(key); setDraft(String(q.amount).replace('.', ',')); }}>
                      {formatAmount(q.amount, q.unit)}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ))}
        {visible.length === 0 && (
          onlyLeft && total > 0 && left === 0 ? (
            <div className="empty" style={{ padding: 18 }}>
              Всё куплено
              <div style={{ marginTop: 10 }}>
                <Button variant="ghost" size="sm" onClick={() => setOnlyLeft(false)}>Показать весь список</Button>
              </div>
            </div>
          ) : (
            <div className="empty" style={{ padding: 18 }}>В закупке нет позиций</div>
          )
        )}
      </div>
      {markAllOpen && (
        <MarkAllConfirmModal
          unmark={boughtCount === total}
          count={total}
          onCancel={() => setMarkAllOpen(false)}
          onConfirm={() => { onSetAll(boughtCount < total); setMarkAllOpen(false); }}
        />
      )}
    </div>
  );
}
export default TripShopTab;
