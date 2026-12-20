/**
 * 5A.8 · Глобальный поиск карточек в шапке, перенесённый 1:1 из макета
 * provisions/orchestrator-panel-app (GlobalSearch.tsx, api/search.ts): дебаунс 200 мс,
 * отмена устаревших запросов, клавиатура (стрелки, Enter, Esc), подсветка совпадения
 * и не больше 8 строк.
 * Данные - реальный транспорт (../transport.js): card_search идёт через call('search'),
 * роут GET /search есть и на хосте (PANEL_ROUTES), и в клиенте (k5971), без мока.
 * Выбор строки отдаёт id в onSearch (фильтр доски)
 * и уводит на hash-маршрут карточки #/card/<id> (drawer поверх доски) - как setSearch +
 * openCard + navigate макета. Ctrl/Cmd+K фокусирует поле, Esc закрывает список.
 * CSS - строкой в ../styles/search-css.js: esbuild собирает без CSS-загрузчика.
 */
import React, { useEffect, useId, useRef, useState } from 'react'

import SEARCH_CSS from '../styles/search-css.js'
import { createTransport, isNotConnected, ToolError } from '../transport.js'

/** Задержка поиска после последнего символа - SEARCH_DEBOUNCE_MS макета. */
export const SEARCH_DEBOUNCE_MS = 200
/** Потолок выдачи: в выпадающем списке шапки не больше 8 строк. */
export const SEARCH_MAX_RESULTS = 8

/** Подписи колонок store; неизвестная колонка показывается как есть. */
const COLUMN_LABELS = Object.freeze({ triage: 'Triage', todo: 'Todo', in_progress: 'In Progress', review: 'Review', testing: 'Testing', pre_release: 'Pre-release', done: 'Done', archive: 'Archive' })

/** Разбивает текст на «до / совпадение / после» без учёта регистра: для <mark>. */
export function matchParts(text, query) {
  const needle = query.trim()
  const index = needle ? text.toLowerCase().indexOf(needle.toLowerCase()) : -1
  if (index < 0) return { before: text, match: '', after: '' }
  return { before: text.slice(0, index), match: text.slice(index, index + needle.length), after: text.slice(index + needle.length) }
}

/** Ошибка отмены: устаревший ответ не должен попасть в состояние. */
function abortError() { const error = new Error('Поиск отменён'); error.name = 'AbortError'; return error }

export function isAbortError(value) { return typeof value === 'object' && value !== null && value.name === 'AbortError' }

function throwIfAborted(signal) { if (signal?.aborted) throw abortError() }

/** Строка выдачи: cardId, title, column, matchType - контракт CardSearchHit макета. */
function parseHit(value) {
  const { cardId, title, column, matchType } = value ?? {}
  if (typeof cardId !== 'string' || !cardId) throw new ToolError('MALFORMED', 'У результата поиска нет cardId')
  if (typeof title !== 'string') throw new ToolError('MALFORMED', 'У результата поиска ' + cardId + ' нет title')
  if (typeof column !== 'string' || !column) throw new ToolError('MALFORMED', 'У результата поиска ' + cardId + ' нет колонки')
  if (matchType !== 'id' && matchType !== 'title') throw new ToolError('MALFORMED', 'У результата поиска ' + cardId + ' неизвестный matchType')
  return { cardId, title, column, matchType }
}

/**
 * API поиска поверх транспорта панели: card_search -> transport.call('search').
 * Отказ транспорта (нет роута, офлайн, ошибка хоста) показывается состоянием, а не моком.
 */
export function createSearchApi(transport) {
  return {
    async search(request) {
      const { query, signal } = typeof request === 'string' ? { query: request } : request
      throwIfAborted(signal)
      const envelope = await transport.call('search', { query })
      throwIfAborted(signal)
      if (!Array.isArray(envelope?.cards)) throw new ToolError('MALFORMED', 'Ответ card_search без списка карточек')
      return envelope.cards.map(parseHit).slice(0, SEARCH_MAX_RESULTS)
    },
  }
}

/** Текст отказа под пустым списком: офлайн, отсутствие роута и прочий отказ различаются. */
function problemOf(error) {
  if (isNotConnected(error)) return 'не подключено: search'
  if (error instanceof ToolError && error.code === 'OFFLINE') return 'нет связи с панелью'
  return 'поиск недоступен'
}

/** Поиск с дебаунсом и отменой: ответ устаревшего запроса не попадает в состояние. */
function useCardSearch(api, query, debounceMs) {
  const [hits, setHits] = useState([])
  const [status, setStatus] = useState('idle')
  const [problem, setProblem] = useState(null)

  useEffect(() => {
    const text = query.trim()
    if (!text) { setHits([]); setStatus('idle'); setProblem(null); return }
    const controller = new AbortController()
    setHits([]); setStatus('loading'); setProblem(null)
    const timer = setTimeout(() => {
      api.search({ query: text, signal: controller.signal }).then(
        (found) => {
          if (controller.signal.aborted) return
          setHits(found.slice(0, SEARCH_MAX_RESULTS)); setStatus('ready')
        },
        (error) => {
          if (controller.signal.aborted || isAbortError(error)) return
          setHits([]); setStatus('error'); setProblem(problemOf(error))
        },
      )
    }, debounceMs)
    return () => { clearTimeout(timer); controller.abort() }
  }, [api, query, debounceMs])

  return { hits, status, problem }
}

/** Подсказка списка: проблема важнее статуса, иначе - как в макете. */
function hintOf(status, hits, problem) {
  if (problem) return problem
  if (status === 'loading' && hits.length === 0) return 'поиск…'
  if (status === 'ready' && hits.length === 0) return 'ничего не найдено'
  return null
}

function Highlight({ text, query }) {
  const parts = matchParts(text, query)
  if (!parts.match) return text
  return <>{parts.before}<mark className="gs-mark">{parts.match}</mark>{parts.after}</>
}

const optionId = (listId, index) => listId + '-option-' + index

/**
 * Поиск шапки: поле ввода с выпадающим списком.
 * transport - транспорт панели (по умолчанию реальный createTransport);
 * navigate/onSearch - переход после выбора и что выбрать на доске.
 */
export function GlobalSearch({ transport, navigate, onSearch, debounceMs = SEARCH_DEBOUNCE_MS }) {
  // Транспорт один на смонтированную шапку: новый объект каждый рендер перезапускал бы поиск.
  const [api] = useState(() => createSearchApi(transport ?? createTransport()))
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const wrapRef = useRef(null)
  const inputRef = useRef(null)
  const listId = 'global-search-' + useId().replace(/:/g, '')
  const { hits, status, problem } = useCardSearch(api, query, debounceMs)
  const showList = open && query.trim().length > 0
  const hint = hintOf(status, hits, problem)

  useEffect(() => { setActive(0) }, [hits])

  useEffect(() => {
    if (!open) return
    const onDown = (event) => { if (!wrapRef.current?.contains(event.target)) setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  // Ctrl/Cmd+K - поиск из любого места панели, как в макете.
  useEffect(() => {
    const onShortcut = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== 'k') return
      event.preventDefault()
      inputRef.current?.focus()
    }
    document.addEventListener('keydown', onShortcut)
    return () => document.removeEventListener('keydown', onShortcut)
  }, [])

  function pick(hit) {
    onSearch?.(hit.cardId); navigate?.('/card/' + hit.cardId)
    setQuery(''); setOpen(false)
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') { setOpen(false); return }
    if (!showList || hits.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault(); setActive((index) => (index + 1) % hits.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault(); setActive((index) => (index - 1 + hits.length) % hits.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const hit = hits[active]
      if (hit) pick(hit)
    }
  }

  return (
    <div className="search orch-gsearch" ref={wrapRef}>
      <style>{SEARCH_CSS}</style>
      <i className="i i-search" aria-hidden="true" />
      <input
        ref={inputRef}
        className="input" type="text" role="combobox" aria-label="Глобальный поиск карточек"
        aria-expanded={showList} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={showList && hits[active] ? optionId(listId, active) : undefined}
        placeholder="Поиск: k-id или текст" value={query}
        onChange={(event) => { setQuery(event.target.value); setOpen(true) }}
        onFocus={() => { if (query.trim()) setOpen(true) }}
        onKeyDown={onKeyDown}
      />
      {query ? (
        <button data-tip="Очистить поиск" className="search-clear" type="button" aria-label="Очистить поиск" onClick={() => { setQuery(''); setOpen(false) }}>
          <i className="i i-x" aria-hidden="true" />
        </button>
      ) : null}
      {showList ? (
        <div id={listId} role="listbox" aria-label="Результаты поиска" className="gs-list">
          {hint ? <p className="gs-hint">{hint}</p> : null}
          {hits.map((hit, index) => (
            <button data-tip={'Открыть карточку ' + hit.cardId}
              key={hit.cardId} id={optionId(listId, index)} type="button" role="option" className="gs-item"
              aria-selected={index === active} data-card-id={hit.cardId}
              onMouseEnter={() => setActive(index)} onClick={() => pick(hit)}
            >
              <span><Highlight text={hit.matchType === 'id' ? hit.cardId : hit.title} query={query} /></span>
              <span className="gs-meta">{hit.matchType === 'id' ? 'id' : 'текст'} · {COLUMN_LABELS[hit.column] ?? hit.column}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
