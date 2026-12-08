import type { ResolutionTab } from '../../utils/resolutionView';

const TABS: Array<{ id: ResolutionTab; label: string }> = [
  { id: 'active', label: 'Требуют решения' },
  { id: 'all', label: 'Решённые' },
];

/** k1193: вкладки «Разбора» — .subtabs из resolution-web.html. */
export default function ResolutionTabs({ tab, counts, onTab }: {
  tab: ResolutionTab; counts: Record<ResolutionTab, number>; onTab: (t: ResolutionTab) => void;
}) {
  return (
    <div className="subtabs" role="tablist" aria-label="Списки названий">
      {TABS.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={tab === t.id}
          onClick={() => onTab(t.id)} data-testid={`resolution-filter-${t.id}`}>
          {t.label} · {counts[t.id]}
        </button>
      ))}
    </div>
  );
}
