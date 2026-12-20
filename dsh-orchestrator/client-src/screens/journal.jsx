/**
 * S5 · Журнал событий, перенесённый 1:1 из макета provisions/orchestrator-panel-app
 * (src/screens/Journal.tsx + 05-journal.html/css): лента с иконками категорий,
 * группировкой по дням, фильтрами, live-паузой и подгрузкой старых.
 *
 * Данные - только реальный транспорт client-src/transport.js: GET /journal
 * (log_tail) отдаёт страницы по возрастанию id: latest - последняя страница на
 * вход, before - страница старее id для листания вглубь, since - live-хвост.
 * kind/card/actor сужают выборку на сервере, поэтому фильтры ищут по всему
 * журналу, а не только по загруженному окну. Состояния loading/empty/error/offline -
 * уже перенесённый S10 (screens/states.jsx).
 * Клик по карточке открывает реальный drawer (screens/drawer.jsx), а не выдуманное окно.
 *
 * CSS живёт строкой в styles/journal-css.js: сборка клиента - esbuild без CSS-загрузчика.
 */
import React from 'react'
import { useCallback, useMemo, useRef, useState } from 'react'

import { CardDrawer } from './drawer.jsx'
import { StateView, STATES_CSS } from './states.jsx'
import { useSmartPolling } from '../polling-hooks.js'
import { createTransport } from '../transport.js'
import { readUiPrefs, updateUiPrefs } from '../ui-prefs.js'
import JOURNAL_CSS from '../styles/journal-css.js'
import {
  ALL, EMPTY_FILTERS, JOURNAL_PAGE_SIZE, JOURNAL_TYPES, dayLabel, dedupeById, eventTitle,
  filterJournalEvents, groupByDay, hasJournalFilters, journalServerQuery, localDayKey,
  readJournalTail, sortNewestFirst, timeLabel, typeInfo, useJournalFeed,
} from './journal-feed.js'

/** Период опроса live-ленты, мс. */
const POLL_INTERVAL_MS = 5000
/* ---------- куски экрана ---------- */

function TypeFilter({ options, value, onChange }) {
  return (
    <div className="field">
      <label className="field-label" htmlFor="j-type">Тип события</label>
      <div className="select-wrap">
        <select className="select" id="j-type" value={value} onChange={(event) => onChange(event.target.value)}>
          <option value={ALL}>Все типы</option>
          {options.map((type) => <option key={type} value={type}>{typeInfo(type).label}</option>)}
        </select>
        <i className="i i-chev-down" aria-hidden="true" />
      </div>
    </div>
  )
}

/** Карточка - точный id: подсказки из загруженных событий, ввод любой карточки журнала. */
function CardFilter({ value, options, onChange }) {
  return (
    <div className="field">
      <label className="field-label" htmlFor="j-card">Карточка</label>
      <input
        className="input"
        id="j-card"
        list="j-card-options"
        placeholder="k1234"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <datalist id="j-card-options">
        {options.map((id) => <option key={id} value={id} />)}
      </datalist>
    </div>
  )
}

function SelectFilter({ id, label, allLabel, value, options, onChange }) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <div className="select-wrap">
        <select className="select" id={id} value={value} onChange={(event) => onChange(event.target.value)}>
          <option value={ALL}>{allLabel}</option>
          {options.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
        <i className="i i-chev-down" aria-hidden="true" />
      </div>
    </div>
  )
}

function DateFilter({ id, label, value, onChange }) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <input className="input" type="date" id={id} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  )
}

function SearchFilter({ value, onChange }) {
  return (
    <div className="field field-search">
      <label className="field-label" htmlFor="j-search">Поиск</label>
      <div className="search">
        <i className="i i-search" aria-hidden="true" />
        <input
          className="input"
          type="search"
          id="j-search"
          placeholder="Поиск по типу, агенту, тексту…"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        {value ? (
          <button data-tip="Очистить поиск по журналу" className="search-clear" type="button" aria-label="Очистить поиск" onClick={() => onChange('')}>
            <i className="i i-x" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  )
}

function Filters({ model }) {
  const { filters, typeOptions, actorOptions, cardOptions, chips, onPatch, onReset } = model
  return (
    <div className="journal-filters">
      <TypeFilter options={typeOptions} value={filters.type} onChange={(value) => onPatch('type', value)} />
      <CardFilter value={filters.card} options={cardOptions} onChange={(value) => onPatch('card', value)} />
      <SelectFilter id="j-actor" label="Агент" allLabel="Все агенты" value={filters.actor} options={actorOptions} onChange={(value) => onPatch('actor', value)} />
      <DateFilter id="j-from" label="С даты" value={filters.from} onChange={(value) => onPatch('from', value)} />
      <DateFilter id="j-to" label="По дату" value={filters.to} onChange={(value) => onPatch('to', value)} />
      <SearchFilter value={filters.search} onChange={(value) => onPatch('search', value)} />
      {chips.length ? (
        <div className="j-active" role="status" aria-label="Активные фильтры">
          {chips.map((chip) => (
            <button key={chip.key} data-tip={'Убрать фильтр: ' + chip.label} className="j-chip" type="button" onClick={() => onPatch(chip.key, EMPTY_FILTERS[chip.key])}>
              {chip.label}<span aria-hidden="true"> ×</span>
            </button>
          ))}
          <button data-tip="Сбросить все фильтры журнала" className="btn btn-ghost btn-sm" type="button" onClick={onReset}>Сбросить</button>
        </div>
      ) : null}
    </div>
  )
}

function LiveBar({ model }) {
  const { live, pending, error, refreshing, onToggle, onFlush } = model
  return (
    <div className={'journal-live' + (live ? '' : ' is-paused') + (error ? ' is-down' : '')} aria-label="Живая лента">
      <span className="live-status" title={error ?? undefined}>
        <span className="live-dot" aria-hidden="true" />
        {error ? 'нет связи' : live ? 'live' : 'пауза'}
      </span>
      {refreshing ? <span className="live-busy" role="status" aria-label="Обновление журнала">обновление…</span> : null}
      <button data-tip={live ? 'Поставить ленту на паузу' : 'Продолжить live-обновление'} className="btn btn-secondary btn-sm" type="button" aria-pressed={!live} onClick={onToggle}>
        <i className={'i ' + (live ? 'i-pause' : 'i-play')} aria-hidden="true" />
        {live ? 'Пауза' : 'Продолжить'}
      </button>
      {pending.length ? (
        <button data-tip={'Показать ' + pending.length + ' новых событий'} className="btn btn-ghost btn-sm j-new" type="button" onClick={onFlush}>+{pending.length} новых</button>
      ) : null}
    </div>
  )
}

function JournalRow({ event, onOpenCard }) {
  const info = typeInfo(event.type)
  return (
    <li className="j-row">
      <span className={'j-icon' + (info.tone ? ' ' + info.tone : '')} aria-hidden="true"><i className={'i ' + info.icon} /></span>
      <p className="j-text">{eventTitle(event)}</p>
      {event.cardId
        ? <button data-tip={'Открыть карточку ' + event.cardId} className="j-card" type="button" onClick={() => onOpenCard(event.cardId)}>{event.cardId}</button>
        : <span className="j-card j-card-none">-</span>}
      <span className="j-actor">{event.actor}</span>
      <span className="j-agent">{info.label}{event.arm === null ? '' : ' · arm ' + event.arm}</span>
      <time className="j-time" dateTime={event.ts}>{timeLabel(event.ts)}</time>
    </li>
  )
}

function JournalFeed({ model }) {
  const { state, groups, filtered, filters, today, hasMore, loadingOlder, olderError, onRetry, onReset, onLoadOlder, onOpenCard, scrollRef, onScroll } = model
  return (
    <div className="journal-scroll" aria-label="Лента событий" ref={scrollRef} onScroll={onScroll}>
      <div className="orch-states">
        <style>{STATES_CSS}</style>
        <StateView
          state={state}
          onRetry={onRetry}
          skeleton="list"
          empty={{ title: 'Журнал пуст', text: 'Плагин ещё не записал ни одного события.' }}
        >
          {() => (filtered.length ? (
            <>
              {groups.map((group) => (
                <div key={group.day}>
                  <div className="day-head">
                    <h2>{dayLabel(group.day, today)}</h2>
                    <span>{group.events.length} событий</span>
                  </div>
                  <ol>
                    {group.events.map((event) => <JournalRow key={event.id} event={event} onOpenCard={onOpenCard} />)}
                  </ol>
                </div>
              ))}
              <div className="feed-more">
                <button data-tip={hasMore ? 'Подгрузить следующую страницу журнала' : 'Старых событий нет'} className="btn btn-ghost btn-sm" type="button" onClick={onLoadOlder} disabled={!hasMore || loadingOlder}>
                  {loadingOlder ? 'Загружаю…' : hasMore ? 'Показать ещё' : 'Старых событий нет'}
                </button>
                <span className="feed-count">Показано {filtered.length}{hasMore ? ' · есть старые' : ' · журнал до начала'}</span>
              </div>
              {olderError ? <p className="feed-hint" role="alert">{olderError}</p> : null}
            </>
          ) : (
            <div className="empty-found">
              <p className="feed-hint">Нет событий по фильтру.</p>
              <div className="j-active">
                {hasMore ? (
                  <button data-tip="Подгрузить старые события и поискать снова" className="btn btn-secondary btn-sm" type="button" onClick={onLoadOlder} disabled={loadingOlder}>
                    {loadingOlder ? 'Загружаю…' : 'Загрузить старые'}
                  </button>
                ) : null}
                {hasJournalFilters(filters)
                  ? <button data-tip="Сбросить фильтры журнала" className="btn btn-secondary btn-sm" type="button" onClick={onReset}>Сбросить фильтры</button>
                  : null}
              </div>
            </div>
          ))}
        </StateView>
      </div>
    </div>
  )
}

/* ---------- экран ---------- */

/**
 * Экран S5 «Журнал»: GET /journal через транспорт, серверные фильтры
 * типа/карточки/агента, live-опрос по курсору since и листание старых страниц.
 */
export function JournalView({
  transport: provided,
  today = localDayKey(),
  pageSize = JOURNAL_PAGE_SIZE,
  pollIntervalMs = POLL_INTERVAL_MS,
}) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const [filters, setFilters] = useState(() => readUiPrefs().journalFilters)
  // Сервер понимает тип/карточку/агента: они сужают выборку целиком, а не окно.
  const query = useMemo(
    () => journalServerQuery(filters),
    [filters.type, filters.card, filters.actor],
  )
  const { state, reload, refreshing, loadOlder, loadingOlder, olderError } = useJournalFeed(transport, query, pageSize)
  const [liveEvents, setLiveEvents] = useState([])
  const [pending, setPending] = useState([])
  const [live, setLive] = useState(true)
  const [liveError, setLiveError] = useState(null)
  const [openCardId, setOpenCardId] = useState(null)
  const scrollRef = useRef(null)

  const loaded = state.data?.events ?? state.lastData?.events ?? []
  const hasMore = state.data?.hasMore ?? state.lastData?.hasMore ?? false
  const events = useMemo(() => sortNewestFirst(dedupeById([...liveEvents, ...loaded])), [liveEvents, loaded])

  const typeOptions = useMemo(() => {
    const present = new Set(events.map((event) => event.type))
    const known = JOURNAL_TYPES.map((info) => info.id).filter((id) => present.has(id))
    const rest = [...present].filter((id) => !known.includes(id)).sort()
    const selected = filters.type !== ALL && !present.has(filters.type) ? [filters.type] : []
    return [...known, ...rest, ...selected]
  }, [events, filters.type])

  const actorOptions = useMemo(() => {
    const options = new Set(events.map((event) => event.actor))
    if (filters.actor !== ALL) options.add(filters.actor)
    return [...options].sort()
  }, [events, filters.actor])

  const cardOptions = useMemo(() => {
    const options = new Set(events.map((event) => event.cardId).filter((id) => id !== null))
    if (filters.card.trim()) options.add(filters.card.trim())
    return [...options].sort()
  }, [events, filters.card])

  const filtered = useMemo(() => filterJournalEvents(events, filters), [events, filters])
  const groups = useMemo(() => groupByDay(filtered), [filtered])

  /* live: опрос роута с since последнего известного события; пауза копит новые */
  const lastIdRef = useRef(0)
  const knownMax = [...events, ...pending].reduce((max, event) => Math.max(max, event.id), 0)
  lastIdRef.current = Math.max(lastIdRef.current, knownMax)
  const liveRef = useRef(live)
  liveRef.current = live
  const pollBusy = useRef(false)
  const pollable = state.status === 'ready' || state.status === 'empty'
  const pollTail = useCallback(async () => {
    if (pollBusy.current) return
    pollBusy.current = true
    try {
      const fresh = await readJournalTail(transport, lastIdRef.current)
      setLiveError(null)
      if (!fresh.length) return
      lastIdRef.current = Math.max(lastIdRef.current, ...fresh.map((event) => event.id))
      if (liveRef.current) setLiveEvents((prev) => [...fresh, ...prev])
      else setPending((prev) => [...fresh, ...prev])
    } catch (cause) {
      setLiveError(cause?.message ?? String(cause))
    } finally {
      pollBusy.current = false
    }
  }, [transport])
  // Live-опрос спит, пока вкладка скрыта или окно без фокуса; на возврате догоняет.
  const pollRef = useSmartPolling(pollTail, pollIntervalMs, { enabled: pollable })

  // Фильтры переживают уход с экрана и перезагрузку панели (panel.ui), как у доски и агентов.
  const patchFilter = useCallback((key, value) => {
    setFilters((prev) => {
      const next = { ...prev, [key]: value }
      updateUiPrefs((prefs) => ({ ...prefs, journalFilters: next }))
      return next
    })
  }, [])
  const resetFilters = useCallback(() => {
    setFilters(EMPTY_FILTERS)
    updateUiPrefs((prefs) => ({ ...prefs, journalFilters: EMPTY_FILTERS }))
  }, [])
  // Активные фильтры видны чипами: что включено - понятно без раскрытия каждого поля.
  const filterChips = useMemo(() => {
    const chips = []
    if (filters.type !== ALL) chips.push({ key: 'type', label: 'Тип: ' + typeInfo(filters.type).label })
    if (filters.card.trim()) chips.push({ key: 'card', label: 'Карточка: ' + filters.card.trim() })
    if (filters.actor !== ALL) chips.push({ key: 'actor', label: 'Агент: ' + filters.actor })
    if (filters.from) chips.push({ key: 'from', label: 'С: ' + filters.from })
    if (filters.to) chips.push({ key: 'to', label: 'По: ' + filters.to })
    if (filters.search.trim()) chips.push({ key: 'search', label: 'Поиск: «' + filters.search.trim() + '»' })
    return chips
  }, [filters])

  const flushPending = useCallback(() => {
    setLiveEvents((prev) => [...pending, ...prev])
    setPending([])
  }, [pending])

  const toggleLive = useCallback(() => {
    if (!live) flushPending()
    setLive((value) => !value)
  }, [live, flushPending])

  const onScroll = useCallback(() => {
    const element = scrollRef.current
    if (element && element.scrollTop <= 8) void loadOlder()
  }, [loadOlder])

  // Пусто при загрузке + live-события: лента уже не пуста, показываем её.
  const feedState = state.status === 'empty' && events.length ? { status: 'ready' } : state

  return (
    <>
      <section className="surface-panel journal orch-journal" aria-label="Журнал событий оркестратора" ref={pollRef}>
        <style>{JOURNAL_CSS}</style>
        <Filters model={{ filters, typeOptions, actorOptions, cardOptions, chips: filterChips, onPatch: patchFilter, onReset: resetFilters }} />
        <LiveBar model={{ live, pending, error: liveError, refreshing, onToggle: toggleLive, onFlush: flushPending }} />
        <JournalFeed model={{
          state: feedState,
          groups,
          filtered,
          filters,
          today,
          hasMore,
          loadingOlder,
          olderError,
          onRetry: reload,
          onReset: resetFilters,
          onLoadOlder: loadOlder,
          onOpenCard: setOpenCardId,
          scrollRef,
          onScroll,
        }} />
      </section>
      {openCardId ? <CardDrawer cardId={openCardId} transport={transport} onClose={() => setOpenCardId(null)} onOpenCard={setOpenCardId} /> : null}
    </>
  )
}

export const path = '/journal'
export const label = 'Журнал'
export const Component = JournalView

export default { path, label, Component }
