import type { Trip } from '../../types/tripDetail';
import type { ChecklistGroup } from '../../utils/checklist';
import type { TripManualItem } from '../../api/tripManualItems';
import { formatNum } from '../../utils/format';
import { compareRu } from '../../utils/rowSort';
import { ScreenStateView } from '../ScreenStateViews';
import { plural } from '../../utils/plural';
import { useOffline } from '../../hooks/useOffline';

import TripSostavRow from './TripSostavRow';

/** Строка «Состава» после сборки: включает и исключённые позиции (как в макете). */
export interface SostavRowSource {
  ingredientId: string;
  name: string;
  unit: string;
  needed: number;
  category: string;
  excluded: boolean;
  /** фактический вес/объём, если его вводили (иначе считается по рецепту) */
  actual?: { amount: number; unit: string } | null;
}

export interface TripSostavMobileProps {
  trip: Trip;
  stage: string;
  onStage: (s: 'menu' | 'shopping' | 'store' | 'checks' | 'ready') => void;
  onBack: () => void;
  checklist: ChecklistGroup[];
  /** Все позиции, включая исключённые: макет показывает их зачёркнутыми. */
  allRows?: SostavRowSource[];
  query: string;
  onQuery: (v: string) => void;
  excluded: Set<string>;
  manualItems: TripManualItem[];
  onToggle: (id: string) => void;
  /** k1681: правка количества в ② — оверрайд «нужно» (PUT/DELETE + очередь). */
  onQtyCommit?: (ingredientId: string, value: { amount: number; unit: string }) => void;
  /** k1681: id позиций с ручным количеством (показываем «Сбросить к расчёту»). */
  overridden?: ReadonlySet<string>;
  onQtyReset?: (ingredientId: string) => void;
}

/**
 * k1237: мобильный «Состав» — 1:1 trip2.html (#v-sostav):
 * поиск .searchbar/.inp → подсказка .sostav-hint → счётчик .toolrow/.list-counter
 * («N из M в закупке») → группы .grp-h + строки .sostav-row.
 */
export default function TripSostavMobile(props: TripSostavMobileProps) {
  const { checklist, allRows, query, onQuery, excluded, manualItems, onToggle, onQtyCommit, overridden, onQtyReset } = props;
  // k1699: реальный признак сети (networkMonitor через useOffline): баннер над контентом, экран работает.
  const { online } = useOffline();
  const q = query.trim().toLowerCase();

  // Источник строк: полный список (с исключёнными) либо чеклист как фолбэк.
  const source: SostavRowSource[] = allRows ?? checklist.flatMap(g => g.rows.map(r => ({
    ingredientId: String(r.ingredientId),
    name: r.name,
    unit: r.unit,
    needed: r.needed,
    category: g.category,
    excluded: excluded.has(r.ingredientId),
  })));

  const filtered = source.filter(r => !q || r.name.toLowerCase().includes(q));
  const total = filtered.length;
  const kept = filtered.filter(r => !r.excluded).length;

  const groups = new Map<string, SostavRowSource[]>();
  for (const row of filtered) {
    const cat = row.category || 'Прочее';
    groups.set(cat, [...(groups.get(cat) ?? []), row]);
  }
  // k1676 п.12 (ux-rules 8.2/8.7): жёсткий порядок без кнопок сортировки и сворачивания —
  // категории по алфавиту, внутри категории по алфавиту (как checklist.ts для ③④).
  const sortedGroups = [...groups.entries()]
    .sort(([a], [b]) => compareRu(a, b))
    .map(([category, catRows]) => [category, [...catRows].sort((x, y) => compareRu(x.name, y.name))] as const);

  return (
    <div className="m-trip m-sostav" data-testid="m-trip-sostav">

      <div className="view">
      <div className="searchbar">
        <div className="search-wrap">
          <input className="inp" value={query} onChange={(e) => onQuery(e.target.value)}
                 placeholder="Найти блюдо в походе…" aria-label="Найти блюдо в походе" />
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
          </svg>
        </div>
      </div>

      <div className="sostav-hint">
        Список продуктов из рецептов и добавленных позиций. Отметьте, что уже есть дома — исключённое не пойдёт в магазин и в чеки.
      </div>
      <div className="toolrow sostav-days">
        <span className="list-counter" data-testid="sostav-counter">{kept} из {total} {plural(total, 'позиции', 'позиций', 'позиций')} в походе</span>
      </div>

      <ScreenStateView offline={!online} />
      <ScreenStateView
        empty={groups.size === 0}
        emptyNode={(
          <div className="empty">
            {query ? 'Ничего не найдено по запросу.' : 'В составе пока пусто.'}
            <button type="button" className="btn btn-soft btn-sm" onClick={() => (query ? onQuery('') : props.onStage('menu'))}>
              {query ? 'Сбросить поиск' : 'Вернуться в меню'}
            </button>
          </div>
        )}
      />

      {sortedGroups.map(([category, rows]) => (
        <div key={category}>
          <div className="grp-h"><span>{category}</span><span className="manual-cnt">{rows.length}</span></div>
          {rows.map(row => (
            <TripSostavRow
              key={row.ingredientId}
              row={{
                ingredientId: row.ingredientId,
                name: row.name,
                category: row.category,
                needed: row.needed,
                unit: row.unit,
                excluded: row.excluded,
                manual: manualItems.some(mi => String(mi.ingredientId) === String(row.ingredientId)),
                onToggle: () => onToggle(row.ingredientId),
              }}
              qtyText={formatNum(row.needed, Number.isInteger(row.needed) ? 0 : 2)}
              onToggle={() => onToggle(row.ingredientId)}
              onQtyCommit={onQtyCommit}
              overridden={overridden?.has(row.ingredientId)}
              onReset={() => onQtyReset?.(row.ingredientId)}
            />
          ))}
        </div>
      ))}
      </div>
    </div>
  );
}
