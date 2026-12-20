/**
 * S5 · Журнал событий, перенесённый 1:1 из макета provisions/orchestrator-panel-app
 * (src/screens/Journal.tsx + 05-journal.html/css): лента с иконками категорий,
 * группировкой по дням, фильтрами, live-паузой и подгрузкой старых.
 *
 * Данные - только реальный транспорт client-src/transport.js: GET /journal
 * (log_tail) отдаёт события по возрастанию id, курсор since и фильтры kind/card.
 * Лента добирает страницы курсором, live-режим опрашивает роут с since последнего
 * события, а «старые» раскрываются из уже загруженного окна. Состояния
 * loading/empty/error/offline - уже перенесённый S10 (screens/states.jsx).
 * Клик по карточке открывает реальный drawer (screens/drawer.jsx), а не выдуманное окно.
 *
 * CSS живёт строкой в styles/journal-css.js: сборка клиента - esbuild без CSS-загрузчика.
 */
import React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { CardDrawer } from './drawer.jsx'
import { StateView, STATES_CSS } from './states.jsx'
import { readFeedCache, writeFeedCache } from '../feed-cache.js'
import { useSmartPolling } from '../polling-hooks.js'
import { createTransport, ToolError } from '../transport.js'
import JOURNAL_CSS from '../styles/journal-css.js'

/** Размер страницы журнала: столько событий просит один вызов /journal. */
export const JOURNAL_PAGE_SIZE = 50
/** Предел страниц одной загрузки: защита от бесконечной ленты. */
const MAX_PAGES = 100
/** Сколько событий показывает окно ленты до «Показать ещё». */
const WINDOW_SIZE = 20
/** Период опроса live-ленты, мс. */
const POLL_INTERVAL_MS = 5000
/** Значение «фильтр не задан» для селектов. */
export const ALL = 'all'
/** Пустые фильтры: '' значит «условие не задано». */
export const EMPTY_FILTERS = Object.freeze({ types: [], card: ALL, actor: ALL, from: '', to: '', search: '' })

/* ---------- событие журнала ---------- */

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Событие с провода в том виде, как его понимает экран: проекция EventEnvelope.
 * Неверная форма - ToolError MALFORMED, а не тихая пустая строка.
 */
export function parseJournalEvent(value) {
  if (!isObject(value)) throw new ToolError('MALFORMED', 'Событие журнала - не объект')
  const { id, ts, kind, agent, actor, arm, cardId, payload } = value
  if (typeof id !== 'number' || !Number.isFinite(id)) throw new ToolError('MALFORMED', 'У события журнала нет числового id')
  if (typeof ts !== 'string' || !ts) throw new ToolError('MALFORMED', 'У события ' + id + ' нет времени ts')
  if (typeof kind !== 'string' || !kind) throw new ToolError('MALFORMED', 'У события ' + id + ' нет типа kind')
  return {
    id,
    ts,
    type: kind,
    actor: typeof agent === 'string' && agent ? agent : typeof actor === 'string' && actor ? actor : 'system',
    arm: arm === 0 || arm === 1 ? arm : null,
    cardId: typeof cardId === 'string' && cardId ? cardId : null,
    payload: isObject(payload) ? payload : {},
  }
}

/** Лента от новых к старым: по времени, при равенстве - по id. */
export function sortNewestFirst(events) {
  return [...events].sort((a, b) => b.ts.localeCompare(a.ts) || b.id - a.id)
}

/** Одно событие на id: live-копия и загруженная страница не удваивают строку. */
function dedupeById(events) {
  const seen = new Set()
  return events.filter((event) => (seen.has(event.id) ? false : seen.add(event.id)))
}

/* ---------- тип события: иконка, подпись, тон ---------- */

/** Известные типы событий макета: неизвестный тип показывается как есть. */
export const JOURNAL_TYPES = Object.freeze([
  Object.freeze({ id: 'transition', label: 'Переход', icon: 'i-arrow-right', tone: 'is-accent' }),
  Object.freeze({ id: 'measure', label: 'Замер', icon: 'i-clock', tone: '' }),
  Object.freeze({ id: 'commit', label: 'Коммит', icon: 'i-commit', tone: 'is-accent' }),
  Object.freeze({ id: 'ci', label: 'CI', icon: 'i-check', tone: 'is-success' }),
  Object.freeze({ id: 'comment', label: 'Комментарий', icon: 'i-message', tone: 'is-warning' }),
  Object.freeze({ id: 'create', label: 'Создание', icon: 'i-plus', tone: 'is-accent' }),
])

const FALLBACK_TYPE = Object.freeze({ label: 'Событие', icon: 'i-arrow-right', tone: '' })

export function typeInfo(type) {
  return JOURNAL_TYPES.find((info) => info.id === type) ?? { id: type, ...FALLBACK_TYPE, label: type }
}

/** Текст строки: человеческое сообщение из payload, иначе тип и поля payload. */
export function eventTitle(event) {
  const text = event.payload.text ?? event.payload.message
  if (typeof text === 'string' && text.trim()) return text
  const info = typeInfo(event.type)
  const details = Object.entries(event.payload)
    .map(([key, value]) => key + ': ' + (typeof value === 'string' ? value : JSON.stringify(value)))
    .join(', ')
  return details ? info.label + ' · ' + details : info.label
}

/* ---------- дни и время ---------- */

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']

/** День события YYYY-MM-DD из ISO-времени. */
export function dayKey(ts) {
  return ts.slice(0, 10)
}

/** Сегодняшний день панели (локальная зона) как YYYY-MM-DD - для подписей «Сегодня/Вчера». */
export function localDayKey(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

export function dayLabel(day, today) {
  const date = new Date(day + 'T00:00:00Z')
  const now = new Date(today + 'T00:00:00Z')
  const diff = Math.round((now.getTime() - date.getTime()) / 86_400_000)
  if (diff === 0) return 'Сегодня'
  if (diff === 1) return 'Вчера'
  return date.getUTCDate() + ' ' + MONTHS[date.getUTCMonth()]
}

/** Время строки ЧЧ:ММ из ISO-времени. */
export function timeLabel(ts) {
  return ts.slice(11, 16)
}

/** Группировка по дням: дни от новых к старым, внутри дня события по времени вниз. */
export function groupByDay(events) {
  const groups = new Map()
  for (const event of sortNewestFirst(events)) {
    const key = dayKey(event.ts)
    const list = groups.get(key) ?? []
    list.push(event)
    groups.set(key, list)
  }
  return [...groups.entries()].map(([day, list]) => ({ day, events: list }))
}

/* ---------- фильтры на клиенте ---------- */

/** Все условия сразу: событие показывается, только если подходит под каждое. */
export function filterJournalEvents(events, filters) {
  const search = filters.search.trim().toLowerCase()
  return events.filter((event) => {
    if (filters.types.length && !filters.types.includes(event.type)) return false
    if (filters.card !== ALL && event.cardId !== filters.card) return false
    if (filters.actor !== ALL && event.actor !== filters.actor) return false
    const day = dayKey(event.ts)
    if (filters.from && day < filters.from) return false
    if (filters.to && day > filters.to) return false
    if (!search) return true
    const haystack = [event.type, event.actor, event.cardId ?? '', JSON.stringify(event.payload)].join(' ').toLowerCase()
    return haystack.includes(search)
  })
}

/** Фильтры отличаются от пустых - нужна кнопка сброса. */
export function hasJournalFilters(filters) {
  return filters.types.length > 0
    || filters.card !== ALL
    || filters.actor !== ALL
    || filters.from !== ''
    || filters.to !== ''
    || filters.search.trim() !== ''
}

/* ---------- пагинация окна ---------- */

/**
 * Окно ленты по курсору: «показать ещё» расширяет окно на страницу после
 * последнего показанного события. Курсор - id, а не смещение: новые события
 * не сдвигают уже показанное, а пропавшее событие возвращает к первой странице.
 */
export function pageByCursor(events, cursor, limit) {
  const size = Math.max(1, Math.floor(limit))
  const index = cursor === null ? -1 : events.findIndex((event) => event.id === cursor)
  const shownBefore = index + 1
  const end = Math.min(events.length, Math.max(size, shownBefore + size))
  const shown = events.slice(0, end)
  return {
    events: shown,
    nextCursor: end < events.length ? shown[shown.length - 1]?.id ?? null : null,
    total: events.length,
  }
}

/* ---------- данные: journal-роут транспорта ---------- */

/**
 * Вся лента: страницы /journal добираются по курсору since, пока страница не
 * станет короткой. complete=false - сработал предел страниц, лента длиннее.
 */
export async function loadJournalEvents(transport, options = {}) {
  const pageSize = Math.max(1, Math.floor(options.pageSize ?? JOURNAL_PAGE_SIZE))
  const maxPages = Math.max(1, Math.floor(options.maxPages ?? MAX_PAGES))
  const events = []
  let since
  let cursor = 0
  for (let page = 0; page < maxPages; page += 1) {
    const response = await transport.journal({ ...(since === undefined ? {} : { since }), limit: pageSize })
    if (!Array.isArray(response?.events)) throw new ToolError('MALFORMED', 'Ответ журнала без списка events')
    const batch = response.events.map(parseJournalEvent)
    events.push(...batch)
    if (typeof response.cursor === 'number') cursor = response.cursor
    if (batch.length < pageSize) return { events, cursor, complete: true }
    const last = batch[batch.length - 1]
    if (since !== undefined && last.id <= since) throw new ToolError('MALFORMED', 'Журнал не двигает курсор since')
    since = last.id
    cursor = last.id
  }
  return { events, cursor, complete: false }
}

/** Одна страница новых событий после курсора для live-опроса. */
async function readJournalTail(transport, since) {
  const response = await transport.journal({ since, limit: JOURNAL_PAGE_SIZE })
  if (!Array.isArray(response?.events)) throw new ToolError('MALFORMED', 'Ответ журнала без списка events')
  return response.events.map(parseJournalEvent)
}

/** Ошибка транспорта -> копия состояния S10: заголовок, причина, подсказка. */
function describeError(cause) {
  const message = cause?.message ?? String(cause)
  if (cause?.code === 'NOT_CONNECTED') {
    return {
      title: 'Журнал не подключён',
      message,
      hint: 'У инструмента journal нет роута панели: проверьте, что плагин оркестратора загружен.',
    }
  }
  return { title: 'Не удалось загрузить журнал', message }
}

/**
 * Лента из транспорта: loading -> ready | empty, сбой -> error | offline.
 * При сбое последний снимок остаётся в lastData, чтобы S10 показал его под полосой.
 */
function useJournalFeed(transport) {
  // Кеш ленты: переключение вкладок не перечитывает весь журнал заново.
  const cached = readFeedCache(transport, 'journal')
  const [state, setState] = useState(() => (cached
    ? { status: cached.events.length ? 'ready' : 'empty', data: cached }
    : { status: 'loading' }))
  const [refreshing, setRefreshing] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    let alive = true
    // SWR: прошлый снимок остаётся на экране, пока идёт повтор.
    setState((prev) => (prev.data || prev.lastData ? prev : { status: 'loading' }))
    setRefreshing(true)
    loadJournalEvents(transport)
      .then((feed) => {
        if (!alive) return
        writeFeedCache(transport, 'journal', feed)
        setState(feed.events.length ? { status: 'ready', data: feed } : { status: 'empty', data: feed })
      })
      .catch((cause) => {
        if (!alive) return
        setState((prev) => ({
          status: cause?.code === 'OFFLINE' ? 'offline' : 'error',
          error: describeError(cause),
          lastData: prev.data ?? prev.lastData,
        }))
      })
      .finally(() => { if (alive) setRefreshing(false) })
    return () => { alive = false }
  }, [transport, attempt])

  return [state, reload, refreshing]
}

/* ---------- куски экрана ---------- */

function TypeFilter({ options, selected, onToggle }) {
  return (
    <div className="field j-types-field">
      <span className="field-label">Типы событий</span>
      <div className="seg j-types" role="group" aria-label="Типы событий">
        {options.length === 0 ? <span className="j-types-empty">нет событий</span> : null}
        {options.map((type) => {
          const info = typeInfo(type)
          const on = selected.includes(type)
          return (
            <button data-tip={(on ? 'Убрать фильтр: ' : 'Только события: ') + info.label} key={type} type="button" className={on ? 'is-active' : undefined} aria-pressed={on} onClick={() => onToggle(type)}>
              {info.label}
            </button>
          )
        })}
      </div>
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
  const { filters, typeOptions, actorOptions, cardOptions, onPatch, onToggleType } = model
  return (
    <div className="journal-filters">
      <TypeFilter options={typeOptions} selected={filters.types} onToggle={onToggleType} />
      <SelectFilter id="j-card" label="Карточка" allLabel="Все карточки" value={filters.card} options={cardOptions} onChange={(value) => onPatch('card', value)} />
      <SelectFilter id="j-actor" label="Агент" allLabel="Все агенты" value={filters.actor} options={actorOptions} onChange={(value) => onPatch('actor', value)} />
      <DateFilter id="j-from" label="С даты" value={filters.from} onChange={(value) => onPatch('from', value)} />
      <DateFilter id="j-to" label="По дату" value={filters.to} onChange={(value) => onPatch('to', value)} />
      <SearchFilter value={filters.search} onChange={(value) => onPatch('search', value)} />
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
  const { state, page, groups, filtered, filters, today, incomplete, onRetry, onReset, onLoadOlder, onOpenCard, scrollRef, onScroll } = model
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
                <button data-tip={page.nextCursor === null ? 'Старых событий нет' : 'Подгрузить следующую страницу журнала'} className="btn btn-ghost btn-sm" type="button" onClick={onLoadOlder} disabled={page.nextCursor === null}>
                  {page.nextCursor === null ? 'Старых событий нет' : 'Показать ещё'}
                </button>
                <span className="feed-count">Показано {page.events.length} из {page.total}{incomplete ? ' · загружено не всё' : ''}</span>
              </div>
            </>
          ) : (
            <div className="empty-found">
              <p className="feed-hint">Нет событий по фильтру.</p>
              {hasJournalFilters(filters)
                ? <button data-tip="Сбросить фильтры журнала" className="btn btn-secondary btn-sm" type="button" onClick={onReset}>Сбросить фильтры</button>
                : null}
            </div>
          ))}
        </StateView>
      </div>
    </div>
  )
}

/* ---------- экран ---------- */

/**
 * Экран S5 «Журнал»: GET /journal через транспорт, фильтры на клиенте,
 * live-опрос по курсору since и окно ленты с подгрузкой старых.
 */
export function JournalView({
  transport: provided,
  today = localDayKey(),
  windowSize = WINDOW_SIZE,
  pollIntervalMs = POLL_INTERVAL_MS,
}) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const [state, reload, refreshing] = useJournalFeed(transport)
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [liveEvents, setLiveEvents] = useState([])
  const [pending, setPending] = useState([])
  const [live, setLive] = useState(true)
  const [liveError, setLiveError] = useState(null)
  const [shownCursor, setShownCursor] = useState(null)
  const [openCardId, setOpenCardId] = useState(null)
  const scrollRef = useRef(null)

  const loaded = state.data?.events ?? state.lastData?.events ?? []
  const incomplete = state.data?.complete === false || state.lastData?.complete === false
  const events = useMemo(() => sortNewestFirst(dedupeById([...liveEvents, ...loaded])), [liveEvents, loaded])

  const typeOptions = useMemo(() => {
    const present = new Set(events.map((event) => event.type))
    const known = JOURNAL_TYPES.map((info) => info.id).filter((id) => present.has(id))
    const rest = [...present].filter((id) => !known.includes(id)).sort()
    const selected = filters.types.filter((id) => !present.has(id))
    return [...known, ...rest, ...selected]
  }, [events, filters.types])

  const actorOptions = useMemo(() => {
    const options = new Set(events.map((event) => event.actor))
    if (filters.actor !== ALL) options.add(filters.actor)
    return [...options].sort()
  }, [events, filters.actor])

  const cardOptions = useMemo(() => {
    const options = new Set(events.map((event) => event.cardId).filter((id) => id !== null))
    if (filters.card !== ALL) options.add(filters.card)
    return [...options].sort()
  }, [events, filters.card])

  const filtered = useMemo(() => filterJournalEvents(events, filters), [events, filters])
  const page = useMemo(() => pageByCursor(filtered, shownCursor, windowSize), [filtered, shownCursor, windowSize])
  const groups = useMemo(() => groupByDay(page.events), [page.events])

  // Смена фильтров начинает окно с первой страницы, как смена адреса в макете.
  useEffect(() => { setShownCursor(null) }, [filters])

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

  const patchFilter = useCallback((key, value) => setFilters((prev) => ({ ...prev, [key]: value })), [])
  const toggleType = useCallback((type) => setFilters((prev) => ({
    ...prev,
    types: prev.types.includes(type) ? prev.types.filter((item) => item !== type) : [...prev.types, type],
  })), [])
  const resetFilters = useCallback(() => setFilters(EMPTY_FILTERS), [])

  const flushPending = useCallback(() => {
    setLiveEvents((prev) => [...pending, ...prev])
    setPending([])
  }, [pending])

  const toggleLive = useCallback(() => {
    if (!live) flushPending()
    setLive((value) => !value)
  }, [live, flushPending])

  const loadOlder = useCallback(() => {
    if (page.nextCursor !== null) setShownCursor(page.nextCursor)
  }, [page.nextCursor])

  const onScroll = useCallback(() => {
    const element = scrollRef.current
    if (element && element.scrollTop <= 8 && page.nextCursor !== null) setShownCursor(page.nextCursor)
  }, [page.nextCursor])

  // Пусто при загрузке + live-события: лента уже не пуста, показываем её.
  const feedState = state.status === 'empty' && events.length ? { status: 'ready' } : state

  return (
    <>
      <section className="surface-panel journal orch-journal" aria-label="Журнал событий оркестратора" ref={pollRef}>
        <style>{JOURNAL_CSS}</style>
        <Filters model={{ filters, typeOptions, actorOptions, cardOptions, onPatch: patchFilter, onToggleType: toggleType }} />
        <LiveBar model={{ live, pending, error: liveError, refreshing, onToggle: toggleLive, onFlush: flushPending }} />
        <JournalFeed model={{
          state: feedState,
          incomplete,
          page,
          groups,
          filtered,
          filters,
          today,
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
