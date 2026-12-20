/* D3 · тулбар доски: релиз, режим, приём, ручной режим, стоп, авто-рычаги, поиск, фильтры. */
import { useRef } from 'react';
import { CARD_TYPES } from './panelData';
import { usePanel, type AutoKey } from './panelStore';

const AUTO: { key: AutoKey; label: string }[] = [
  { key: 'push', label: 'Авто-пуш' },
  { key: 'merge', label: 'Авто-мерж ПР' },
  { key: 'retries', label: 'Авто-ретраи' },
  { key: 'failover', label: 'Failover модели' },
];

export function BoardToolbar() {
  const {
    state,
    setRelease,
    setMode,
    toggleIntake,
    toggleManual,
    toggleStop,
    toggleAuto,
    setSearch,
    setTypeFilter,
    openReleaseModal,
  } = usePanel();
  const filtersRef = useRef<HTMLDetailsElement>(null);

  return (
    <div className="toolbar">
      <div className="toolbar-left">
        <label className="lever release-lever">
          <span className="lever-label">Релиз</span>
          <span className="select-wrap">
            <select className="select" aria-label="Активный релиз" value={state.activeRelease} onChange={(event) => setRelease(event.target.value)}>
              {state.releases.map((release) => (
                <option key={release.id || 'kanban'} value={release.id}>
                  {release.label}
                </option>
              ))}
            </select>
            <i className="i i-chev-down" aria-hidden="true" />
          </span>
        </label>

        <div className="lever">
          <span className="lever-label">Режим</span>
          <div className="seg" role="group" aria-label="Режим работы">
            <button type="button" className={state.mode === 'kanban' ? 'is-active' : ''} aria-pressed={state.mode === 'kanban'} onClick={() => setMode('kanban')}>
              Канбан
            </button>
            <button type="button" className={state.mode === 'release' ? 'is-active' : ''} aria-pressed={state.mode === 'release'} onClick={() => setMode('release')}>
              Релиз
            </button>
          </div>
        </div>

        <label className="switch">
          <input type="checkbox" checked={state.intake} onChange={toggleIntake} aria-label="Приём из Triage открыт" />
          <span className="switch-track" />
          <span>Приём из Triage</span>
        </label>

        <label className="switch">
          <input type="checkbox" checked={state.manual} onChange={toggleManual} aria-label="Ручной режим" />
          <span className="switch-track" />
          <span>Ручной режим</span>
        </label>

        <button
          className={'btn btn-secondary btn-sm stop-btn' + (state.stopped ? ' is-active' : '')}
          type="button"
          aria-pressed={state.stopped}
          title="Этапы не берут новые карточки"
          onClick={toggleStop}
        >
          <i className="i i-stop" aria-hidden="true" />
          Стоп
        </button>

        <button className="btn btn-secondary btn-sm" type="button" onClick={openReleaseModal}>
          <i className="i i-plus" aria-hidden="true" />
          Создать релиз
        </button>
      </div>

      <div className="toolbar-right">
        {AUTO.map((item) => (
          <button
            key={item.key}
            className={'tool-chip' + (state.auto[item.key] ? ' is-on' : '')}
            type="button"
            aria-pressed={state.auto[item.key]}
            onClick={() => toggleAuto(item.key)}
          >
            <span className="dot" />
            {item.label}
          </button>
        ))}

        <div className="search toolbar-search">
          <i className="i i-search" aria-hidden="true" />
          <input
            className="input"
            type="search"
            placeholder="Поиск по id, тексту, агенту…"
            aria-label="Поиск по карточкам"
            value={state.search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {state.search ? (
            <button className="search-clear" type="button" aria-label="Очистить поиск" onClick={() => setSearch('')}>
              <i className="i i-x" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <details className="filter-pop" ref={filtersRef}>
          <summary className="btn btn-secondary filter-btn">
            <i className="i i-filter" aria-hidden="true" />
            Фильтры
            {state.typeFilter ? <span className="filter-count">1</span> : null}
          </summary>
          <div className="filter-panel" role="group" aria-label="Фильтры доски">
            <div className="filter-panel-head">
              <h2 className="filter-panel-title">Фильтры</h2>
              <span className="filter-panel-note">Активно: {state.typeFilter ? 1 : 0}</span>
            </div>
            <p className="filter-panel-hint">Показываются карточки, подходящие под все условия.</p>
            <div className="d1-filter-groups">
              <fieldset className="d1-filter-group">
                <legend className="field-label">Тип</legend>
                <div className="d1-filter-opts">
                  {CARD_TYPES.map((type) => (
                    <label className="d1-opt" key={type}>
                      <input
                        className="cb"
                        type="checkbox"
                        checked={state.typeFilter === type}
                        onChange={() => setTypeFilter(state.typeFilter === type ? null : type)}
                      />
                      <span>{type}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
            <div className="filter-panel-actions">
              <button className="btn btn-secondary btn-sm" type="button" onClick={() => setTypeFilter(null)}>
                Сбросить всё
              </button>
              <button
                className="btn btn-primary btn-sm"
                type="button"
                onClick={() => {
                  if (filtersRef.current) filtersRef.current.open = false;
                }}
              >
                Применить
              </button>
            </div>
          </div>
        </details>
      </div>
    </div>
  );
}
