/**
 * Данные экрана журнала (S5): разбор событий, фильтры, страницы log_tail и лента.
 *
 * Журнал читается страницами от свежих к старым: latest на вход, before при
 * листании вглубь, since для live-хвоста. Тип/карточка/агент уходят на сервер
 * (kind/card/actor), период и поиск экран применяет к загруженной ленте.
 * Экран (journal.jsx) рисует то, что отдаёт модуль, и не знает про курсоры.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import { readFeedCache, writeFeedCache } from '../feed-cache.js'
import { ToolError } from '../transport.js'
import { DEFAULT_JOURNAL_FILTERS } from '../ui-prefs.js'
/** Размер страницы журнала: столько событий просит один вызов /journal. */
export const JOURNAL_PAGE_SIZE = 50
/** Имя снимка журнала в кеше лент: экран и прогрев делят один снимок. */
export const JOURNAL_FEED = 'journal'
/** Значение «фильтр не задан» для селектов. */
export const ALL = 'all'
/** Пустые фильтры: '' значит «условие не задано», ALL - «любой». */
export const EMPTY_FILTERS = DEFAULT_JOURNAL_FILTERS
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
export function dedupeById(events) {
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
  const card = filters.card.trim()
  return events.filter((event) => {
    if (filters.type !== ALL && event.type !== filters.type) return false
    if (card && event.cardId !== card) return false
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
  return filters.type !== ALL
    || filters.card.trim() !== ''
    || filters.actor !== ALL
    || filters.from !== ''
    || filters.to !== ''
    || filters.search.trim() !== ''
}

/* ---------- данные: journal-роут транспорта ---------- */

/**
 * Одна страница журнала. latest - последняя страница (вход на экран), before -
 * страница старее id (листание вглубь); kind/card/actor сужают выборку на сервере,
 * поэтому фильтры ищут по всему журналу, а не только по загруженному окну.
 * cursor - самый новый id страницы (live since), oldest - самый старый (следующая
 * страница вглубь), hasMore - есть ли ещё старые события.
 */
export async function loadJournalPage(transport, {
  latest = false, before = null, limit = JOURNAL_PAGE_SIZE, type = null, card = null, actor = null,
} = {}) {
  const response = await transport.journal({
    ...(latest ? { latest: true } : {}),
    ...(before === null ? {} : { before }),
    ...(type && type !== ALL ? { kind: type } : {}),
    ...(card ? { card } : {}),
    ...(actor && actor !== ALL ? { actor } : {}),
    limit,
  })
  if (!Array.isArray(response?.events)) throw new ToolError('MALFORMED', 'Ответ журнала без списка events')
  const events = response.events.map(parseJournalEvent)
  return {
    events,
    cursor: typeof response.cursor === 'number' ? response.cursor : 0,
    oldest: typeof response.oldest === 'number' ? response.oldest : events[0]?.id ?? null,
    hasMore: response.hasMore === true,
  }
}

/** Одна страница новых событий после курсора для live-опроса. */
export async function readJournalTail(transport, since) {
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
 * Серверная часть фильтров журнала: её понимает log_tail (kind/card/actor).
 * Остальные условия (период, поиск) экран применяет к загруженной ленте.
 */
export function journalServerQuery(filters) {
  return { type: filters.type, card: filters.card.trim(), actor: filters.actor }
}

/** Ключ снимка журнала: один кеш на сочетание серверных фильтров. */
export function journalQueryKey(query) {
  return [query.type, query.card, query.actor].join('|')
}

/**
 * Лента из транспорта: последняя страница на вход, старые - по требованию
 * (кнопка/прокрутка), live-хвост ведёт JournalView. Фильтры type/card/actor
 * уходят на сервер, поэтому листание вглубь ищет по всему журналу.
 * При сбое последний снимок остаётся в lastData, чтобы S10 показал его под полосой.
 */
export function useJournalFeed(transport, query, pageSize) {
  const queryKey = journalQueryKey(query)
  const cached = readFeedCache(transport, JOURNAL_FEED)
  const initial = cached?.queryKey === queryKey ? cached : null
  const [state, setState] = useState(() => (initial
    ? { status: initial.events.length ? 'ready' : 'empty', data: initial }
    : { status: 'loading' }))
  const [refreshing, setRefreshing] = useState(false)
  const [older, setOlder] = useState({ loading: false, error: null })
  const [attempt, setAttempt] = useState(0)
  const queryRef = useRef(queryKey)
  const olderRef = useRef(false)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    let alive = true
    const sameQuery = queryRef.current === queryKey
    queryRef.current = queryKey
    // Смена фильтра - другой набор данных: чужой снимок под ней не показываем.
    setState((prev) => (sameQuery && (prev.data || prev.lastData) ? prev : { status: 'loading' }))
    setOlder({ loading: false, error: null })
    setRefreshing(true)
    loadJournalPage(transport, { latest: true, limit: pageSize, ...query })
      .then((page) => {
        if (!alive) return
        const snapshot = { ...page, queryKey }
        writeFeedCache(transport, JOURNAL_FEED, snapshot)
        const narrowed = query.type !== ALL || query.card !== '' || query.actor !== ALL
        setState(page.events.length || narrowed ? { status: 'ready', data: snapshot } : { status: 'empty', data: snapshot })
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
  }, [transport, queryKey, pageSize, attempt])

  /** Следующая страница вглубь: кнопка «Показать ещё» и прокрутка вверх. */
  const loadOlder = useCallback(() => {
    const data = state.data ?? state.lastData
    if (!data || !data.hasMore || data.oldest === null || olderRef.current) return Promise.resolve()
    olderRef.current = true
    setOlder({ loading: true, error: null })
    return loadJournalPage(transport, { before: data.oldest, limit: pageSize, ...query })
      .then((page) => {
        setState((prev) => {
          const current = prev.data ?? prev.lastData
          if (!current) return prev
          const events = sortNewestFirst(dedupeById([...current.events, ...page.events]))
          const next = { events, cursor: current.cursor, oldest: page.oldest, hasMore: page.hasMore, queryKey }
          writeFeedCache(transport, JOURNAL_FEED, next)
          return { ...prev, data: next }
        })
      })
      .catch((cause) => setOlder({ loading: false, error: describeError(cause).message }))
      .finally(() => {
        olderRef.current = false
        setOlder((prev) => ({ ...prev, loading: false }))
      })
  }, [state.data, state.lastData, transport, query, queryKey, pageSize])

  return { state, reload, refreshing, loadOlder, loadingOlder: older.loading, olderError: older.error }
}
