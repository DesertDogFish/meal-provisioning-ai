import type { ResolutionCounts } from '../../types/resolution';
import { countForTab, type ResolutionTab } from '../../utils/resolutionView';

/**
 * k1697: вкладки веба — четыре рабочих списка вместо прежних двух.
 *
 * Порядок отражает путь админа: сначала высокоуверенные предложения автомата
 * («подтверди или отклони»), затем всё, что ждёт решения, затем отклонённое
 * (вернуть) и связанное (итог).
 */
/**
 * k1614 (шаг 3): вкладки веба. k2457: четыре рабочих списка.
 *
 * «По вкусу» больше нет (решение владельца): в рецепте было «по вкусу» —
 * количество 0, продукт остаётся в общем списке. «Отложенные» тоже убраны из
 * вкладок: отложенное лежит в «Ждут решения» с действием «Вернуть из
 * отложенных» в меню строки, отдельный таб дублировал тот же список.
 */
const TABS: Array<{ id: ResolutionTab; label: string }> = [
  { id: 'auto', label: 'Предложено автоматически' },
  { id: 'waiting', label: 'Ждут решения' },
  { id: 'rejected', label: 'Отклонено' },
  { id: 'linked', label: 'Связано' },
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
