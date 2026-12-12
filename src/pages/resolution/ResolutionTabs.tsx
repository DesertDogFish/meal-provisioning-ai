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
 * k1614 (шаг 3): вкладки веба.
 *
 * Шесть рабочих списков: три решения (автомат / ждут / отклонено), итог (связано)
 * и два СТАТУСА КЛИЕНТА — «По вкусу» и «Отложенные». Обработчики
 * (handleToggleTaste/handleToggleDefer) и хелперы (itemsForTab/countForTab) были
 * готовы с k1193, но ни один вид их не звал: у строки не было кнопки, а у этих
 * списков — таба. Теперь до них можно дойти.
 */
const TABS: Array<{ id: ResolutionTab; label: string }> = [
  { id: 'auto', label: 'Предложено автоматически' },
  { id: 'waiting', label: 'Ждут решения' },
  { id: 'taste', label: 'По вкусу' },
  { id: 'deferred', label: 'Отложенные' },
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
