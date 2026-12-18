/* Боковая панель: живой список карточек с фильтрами по колонке, метке и
   приоритету. Активные фильтры живут в query-параметрах адреса, поэтому
   перезагрузка и ссылка их сохраняют. Сырые экраны владельца не меняются:
   панель добавляется отдельным компонентом. */
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  applyFilters,
  clearFilters,
  facetCounts,
  facetValues,
  filtersFromQuery,
  filtersToQuery,
  hasActiveFilters,
  sanitizeFilters,
  toggleFilter,
  type FilterFacet,
  type FilterState,
} from '../api/filters';
import { SettingsAll } from '../screens/Settings';
import { CARD_TYPES, COLUMNS, PRIORITIES, type PanelCard } from './panelData';
import { TaskCard } from './TaskCard';

export interface SidebarProps {
  cards: readonly PanelCard[];
  /** заголовок панели */
  title?: string;
}

interface FacetGroup {
  facet: FilterFacet;
  title: string;
  /** канонический порядок значений: как на доске, а не как попались в данных */
  order: readonly string[];
}

const FACET_GROUPS: readonly FacetGroup[] = [
  { facet: 'columns', title: 'Колонка', order: COLUMNS.map((column) => column.id) },
  { facet: 'labels', title: 'Метка', order: CARD_TYPES },
  { facet: 'priorities', title: 'Приоритет', order: PRIORITIES },
];

/** Значения группы, которые есть в данных, в каноническом порядке: пустые чипы не рисуются. */
function orderedValues(cards: readonly PanelCard[], group: FacetGroup): string[] {
  const present = new Set(facetValues(cards, group.facet));
  return group.order.filter((value) => present.has(value));
}

const SIDEBAR_CSS = `
.sb-live { display: flex; flex-direction: column; gap: 8px; width: 380px; max-width: 100%; max-height: 100vh; padding: 10px; overflow: hidden; border: 1px solid var(--border); border-radius: var(--r-panel); background: var(--surface); box-shadow: var(--shadow-md); }
.sb-live-head { display: flex; align-items: center; gap: 8px; flex: none; min-height: 36px; }
.sb-live-title { margin: 0; color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; white-space: nowrap; }
.sb-live-head .count-chip { margin-right: auto; }
.sb-live-filters { display: flex; flex-direction: column; gap: 8px; flex: none; padding: 8px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
.sb-live-group { display: flex; flex-direction: column; gap: 4px; }
.sb-live-group-title { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
.sb-live-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.sb-filter-chip { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 8px; border: 1px solid var(--border); border-radius: var(--r-pill); background: var(--surface); color: var(--text-muted); font: inherit; font-size: var(--fs-small); line-height: var(--lh-small); cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
.sb-filter-chip:hover { border-color: var(--border-strong); color: var(--text); }
.sb-filter-chip:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.sb-filter-chip.is-on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-ink); }
.sb-filter-count { display: inline-grid; place-items: center; min-width: 16px; height: 16px; padding: 0 4px; border-radius: var(--r-pill); background: var(--surface-2); color: var(--text-dim); font-size: var(--fs-micro); line-height: 1; font-variant-numeric: tabular-nums; }
.sb-filter-chip.is-on .sb-filter-count { background: var(--accent-fill); color: var(--accent-contrast); }
.sb-live-list { display: flex; flex-direction: column; gap: 10px; flex: 1; min-height: 0; padding: 2px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
.sb-live-column { display: flex; flex-direction: column; gap: 6px; }
.sb-live-column-head { display: flex; align-items: center; gap: 6px; padding: 0 2px; }
.sb-live-column-name { color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
.sb-live-cards { display: flex; flex-direction: column; gap: 8px; }
.sb-live-empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 24px 12px; text-align: center; }
.sb-live-hint { margin: 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
.sb-settings { display: flex; flex-direction: column; flex: none; min-width: 0; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); overflow: hidden; }
.sb-settings.is-open { flex: 2 1 0; min-height: 0; }
.sb-settings-toggle { display: flex; flex: none; align-items: center; gap: 8px; width: 100%; padding: 8px 10px; border: 0; background: var(--surface-2); color: var(--text); font: inherit; font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; text-align: left; cursor: pointer; }
.sb-settings-toggle:hover { color: var(--accent-ink); }
.sb-settings-toggle:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.sb-settings-toggle .i { --sz: 12px; color: var(--text-muted); transition: transform var(--dur-fast) var(--ease-out); }
.sb-settings-toggle[aria-expanded="true"] .i { transform: rotate(180deg); }
.sb-settings-body { min-width: 0; min-height: 0; padding: 10px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
.sb-settings.is-open .sb-settings-body { flex: 1 1 auto; }
/* заголовок секции уже в тумблере: внутри панели дублировать его не нужно */
.sb-settings-body .setall-head { display: none; }
`;

export function Sidebar({ cards, title = 'Боковая панель' }: SidebarProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const filters = sanitizeFilters(filtersFromQuery(searchParams), cards);
  const counts = facetCounts(cards, filters);
  const visible = applyFilters(cards, filters);
  const active = hasActiveFilters(filters);

  const setFilters = (next: FilterState) => {
    setSearchParams(filtersToQuery(next, searchParams), { replace: true });
  };
  const toggle = (facet: FilterFacet, value: string) => setFilters(toggleFilter(filters, facet, value));
  const reset = () => setFilters(clearFilters());

  return (
    <aside className="sidebar sb-live" aria-label="Боковая панель оркестратора">
      <style>{SIDEBAR_CSS}</style>
      <header className="sb-live-head">
        <h2 className="sb-live-title">{title}</h2>
        <span className="count-chip" title="Карточек после фильтра">{visible.length}</span>
        <button className="btn btn-secondary btn-sm" type="button" onClick={reset} disabled={!active}>
          Сбросить
        </button>
      </header>

      <div className="sb-live-filters" aria-label="Фильтры карточек">
        {FACET_GROUPS.map((group) => {
          const values = orderedValues(cards, group);
          if (!values.length) return null;
          return (
            <div className="sb-live-group" key={group.facet} role="group" aria-label={'Фильтр по ' + group.title.toLowerCase()}>
              <span className="sb-live-group-title">{group.title}</span>
              <div className="sb-live-chips">
                {values.map((value) => {
                  const on = filters[group.facet].includes(value);
                  return (
                    <button
                      key={value}
                      type="button"
                      className={'sb-filter-chip' + (on ? ' is-on' : '')}
                      aria-pressed={on}
                      data-facet={group.facet}
                      data-value={value}
                      onClick={() => toggle(group.facet, value)}
                    >
                      {value}
                      <span className="sb-filter-count">{counts[group.facet][value]}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="sb-live-list" aria-label="Карточки">
        {visible.length ? (
          COLUMNS.map((column) => {
            const list = visible.filter((card) => card.columnId === column.id);
            if (!list.length) return null;
            return (
              <div className="sb-live-column" key={column.id} role="group" aria-label={'Колонка ' + column.title}>
                <div className="sb-live-column-head">
                  <span className="sb-live-column-name">{column.title}</span>
                  <span className="count-chip">{list.length}</span>
                </div>
                <div className="sb-live-cards">
                  {list.map((card) => (
                    <TaskCard
                      key={card.id}
                      id={card.id}
                      title={card.title}
                      type={card.type}
                      priority={card.priority}
                      size={card.size}
                      status={card.status}
                      agent={card.agent}
                      time={'~' + card.estimate + ' мин'}
                      epic={card.epic}
                      epicRole={card.epicRole}
                      unread={card.unread ? String(card.unread) : ''}
                    />
                  ))}
                </div>
              </div>
            );
          })
        ) : (
          <div className="sb-live-empty" role="status">
            <p className="sb-live-hint">{active ? 'Нет карточек по фильтру.' : 'Карточек нет.'}</p>
            {active ? (
              <button className="btn btn-secondary btn-sm" type="button" onClick={reset}>
                Сбросить фильтры
              </button>
            ) : null}
          </div>
        )}
      </div>

      {/* k5207: все настройки реестра §6.6 - свёрнутой секцией, чтобы не переполнять панель */}
      <div className={'sb-settings' + (settingsOpen ? ' is-open' : '')}>
        <button
          className="sb-settings-toggle"
          type="button"
          aria-expanded={settingsOpen}
          aria-controls="sb-settings-body"
          onClick={() => setSettingsOpen((open) => !open)}
        >
          <i className="i i-sliders" aria-hidden="true" />
          Все настройки
          <i className="i i-chev-down" aria-hidden="true" />
        </button>
        <div className="sb-settings-body" id="sb-settings-body" hidden={!settingsOpen}>
          {settingsOpen ? <SettingsAll /> : null}
        </div>
      </div>
    </aside>
  );
}
