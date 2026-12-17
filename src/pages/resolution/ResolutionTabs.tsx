import type { ResolutionCounts } from '../../types/resolution';
import { countForTab, type ResolutionTab } from '../../utils/resolutionView';

/**
 * k2928: два экрана «Разбора» (решение владельца 17.12.2026) - матчинг и история.
 *
 * Порядок как в макете `resolution-web.html`: сначала очередь решений
 * («Требуют решения»), затем итог («Решённые»). Отдельные списки «предложено
 * автоматически», «отклонено» и «связано» убраны - предложение автомата
 * подтверждают в матчинге, а решённое и отклонённое живёт в истории.
 */
const TABS: Array<{ id: ResolutionTab; label: string }> = [
  { id: 'match', label: 'Требуют решения' },
  { id: 'history', label: 'Решённые' },
];

/** k1193: вкладки «Разбора» — .subtabs из resolution-web.html. */
export default function ResolutionTabs({ tab, counts, onTab }: {
  tab: ResolutionTab; counts: ResolutionCounts; onTab: (t: ResolutionTab) => void;
}) {
  return (
    <div className="subtabs" role="tablist" aria-label="Списки названий">
      {TABS.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={tab === t.id}
          onClick={() => onTab(t.id)} data-testid={`resolution-filter-${t.id}`}>
          {t.label} · {countForTab(counts, t.id)}
        </button>
      ))}
    </div>
  );
}
