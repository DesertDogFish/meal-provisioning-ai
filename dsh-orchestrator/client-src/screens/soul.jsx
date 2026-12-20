/**
 * S6.8 · Роли и Соул, перенесённый 1:1 из макета provisions/orchestrator-panel-app
 * (screens/raw/06b-roles-soul.html/css и 06c-roles-history.html/css): список ролей
 * с бейджами, markdown-редактор Соула владельца с тулбаром, лента вставок
 * оркестратора, предпросмотр итогового брифа и история версий с восстановлением.
 *
 * Данные - только реальный транспорт client-src/transport.js: показ и мутации идут
 * через transport.call('<роут>') теми же роутами, что у PANEL_ROUTES хоста (soul,
 * soulInsert, soulSet, soulRestore); удаление вставки - роут soulRemove. Экран не
 * выдумывает данные: чего роут не отдаёт (текст снапшота версии, инжект и задание
 * брифа), он честно помечает. Состояния loading/empty/error/offline - S10
 * (screens/states.jsx).
 *
 * CSS живёт строкой в styles/soul-css.js: сборка клиента - esbuild без CSS-загрузчика.
 */
import React from 'react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { StateView, STATES_CSS } from './states.jsx'
import { createTransport, ToolError } from '../transport.js'
import SOUL_CSS from '../styles/soul-css.js'

export const SOUL_PATH = '/settings/soul'
export const HISTORY_PATH = '/settings/soul/history'

/** Роли с Соулом: порядок и подписи - как в макете (role-soul.mjs хоста знает те же id). */
export const ROLES = Object.freeze([
  Object.freeze({ id: 'coder', name: 'Кодер', icon: 'cpu' }),
  Object.freeze({ id: 'reviewer', name: 'Ревьюер', icon: 'eye' }),
  Object.freeze({ id: 'tester', name: 'Тестировщик', icon: 'shield' }),
  Object.freeze({ id: 'orchestrator', name: 'Оркестратор', icon: 'user' }),
])
export const ROLE_IDS = Object.freeze(ROLES.map((role) => role.id))
const ROLE_BY_ID = new Map(ROLES.map((role) => [role.id, role]))

/** Пустые формы множественного числа для русских подписей. */
const INSERTION_FORMS = Object.freeze(['вставка', 'вставки', 'вставок'])
const PART_FORMS = Object.freeze(['часть', 'части', 'частей'])

const ICON_PATHS = {
  cpu: (
    <>
      <rect x="5" y="5" width="6" height="6" rx="1" />
      <path d="M6.5 2v3M9.5 2v3M6.5 11v3M9.5 11v3M2 6.5h3M2 9.5h3M11 6.5h3M11 9.5h3" />
    </>
  ),
  eye: (
    <>
      <path d="M1.5 8s2.5-4 6.5-4 6.5 4 6.5 4-2.5 4-6.5 4S1.5 8 1.5 8z" />
      <circle cx="8" cy="8" r="2" />
    </>
  ),
  shield: <path d="M8 2l5 2v4c0 3-2.2 5-5 6-2.8-1-5-3-5-6V4z" />,
  user: (
    <>
      <circle cx="8" cy="5.5" r="2.5" />
      <path d="M3 13.5c0-2.5 2.2-4 5-4s5 1.5 5 4" />
    </>
  ),
  list: <path d="M3 4h10M3 8h10M3 12h10" />,
  plus: <path d="M8 3v10M3 8h10" />,
  clock: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.5V8l2.5 1.5" />
    </>
  ),
  layers: (
    <>
      <path d="M8 2l6 3-6 3-6-3z" />
      <path d="M2 8l6 3 6-3M2 11l6 3 6-3" />
    </>
  ),
  arrowLeft: <path d="M13 8H3M7 4L3 8l4 4" />,
  arrowRight: <path d="M3 8h10M9 4l4 4-4 4" />,
  chevDown: <path d="M4 6l4 4 4-4" />,
  check: <path d="M3 8.5l3 3 7-7" />,
  copy: (
    <>
      <rect x="5" y="5" width="8" height="8" rx="1.5" />
      <path d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5" />
    </>
  ),
  refresh: (
    <>
      <path d="M13 8a5 5 0 1 1-1.5-3.5" />
      <path d="M13 2.5V5h-2.5" />
    </>
  ),
  x: <path d="M4 4l8 8M12 4l-8 8" />,
}

function Icon({ name, className }) {
  return (
    <i className={'i' + (className ? ' ' + className : '')} aria-hidden="true">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" focusable="false">
        {ICON_PATHS[name] ?? ICON_PATHS.user}
      </svg>
    </i>
  )
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Русская форма после числа: 1 вставка, 3 вставки, 11 вставок. */
export function plural(count, forms) {
  const n = Math.abs(Number(count) || 0) % 100
  const one = n % 10
  if (n > 10 && n < 20) return forms[2]
  if (one === 1) return forms[0]
  if (one >= 2 && one <= 4) return forms[1]
  return forms[2]
}

export function insertionCountLabel(count) {
  return count + ' ' + plural(count, INSERTION_FORMS)
}

/** Роль по id: незнакомый id показывает себя, а не падает на пустом экране. */
export function roleInfo(id) {
  return ROLE_BY_ID.get(id) ?? { id, name: String(id), icon: 'user' }
}

/** Автор снапшота по актору store: в истории и вставках подпись для человека. */
export function actorLabel(actor) {
  switch (String(actor ?? '')) {
    case 'user': return 'владелец'
    case 'lead': return 'оркестратор'
    case 'agent': return 'агент'
    case 'system': return 'система'
    default: return String(actor || 'неизвестный автор')
  }
}

/** Время снапшота: ISO-8601 UTC хранилища -> ДД.ММ.ГГГГ, ЧЧ:ММ (как в журнале панели). */
export function formatStamp(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(iso ?? ''))
  if (!match) return String(iso ?? '') || '—'
  const [, year, month, day, hours, minutes] = match
  return day + '.' + month + '.' + year + ', ' + hours + ':' + minutes
}

/** Относительное время вставки: минуты, часы, дни; возраст старше месяца - дата. */
export function relativeTime(iso, now = Date.now()) {
  const time = Date.parse(String(iso ?? ''))
  if (!Number.isFinite(time)) return ''
  const minutes = Math.floor(Math.max(0, now - time) / 60_000)
  if (minutes < 1) return 'только что'
  if (minutes < 60) return minutes + ' мин назад'
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return hours + ' ч назад'
  const days = Math.floor(hours / 24)
  if (days === 1) return 'вчера'
  if (days < 30) return days + ' дн назад'
  return formatStamp(iso)
}

/**
 * Маршрут панели из hash: #/settings/soul и #/settings/soul/history?role=coder&version=11.
 * Незнакомый путь - главный экран: панель не показывает ошибку на пустом hash.
 */
export function parseSoulRoute(hash = '') {
  const raw = String(hash).replace(/^#/, '')
  const [pathPart, query = ''] = raw.split('?')
  const params = new URLSearchParams(query)
  const requested = params.get('role')
  const role = ROLE_IDS.includes(requested) ? requested : 'coder'
  const versionRaw = params.get('version')
  const version = versionRaw !== null && /^\d+$/.test(versionRaw) ? Number(versionRaw) : null
  return pathPart === HISTORY_PATH ? { name: 'history', role, version } : { name: 'soul', role, version: null }
}

/**
 * Роуты Соула поверх транспорта панели: один адаптер на все вызовы экрана.
 * call - тот же путь, что у явных методов транспорта, поэтому экран работает
 * и с методами soul/soulInsert/soulSet/soulRestore, и без них.
 */
export function soulApi(transport) {
  if (!transport || typeof transport.call !== 'function') {
    throw new TypeError('soulApi.transport: нужен транспорт панели с call')
  }
  return Object.freeze({
    show: (role) => transport.call('soul', { role }),
    insert: (role, text) => transport.call('soulInsert', { role, text }),
    remove: (role, index) => transport.call('soulRemove', { role, index }),
    save: (role, text) => transport.call('soulSet', { role, text }),
    restore: (role, version) => transport.call('soulRestore', { role, version }),
  })
}

function parseInsertion(item, index) {
  if (!isObject(item) || typeof item.text !== 'string') {
    throw new ToolError('MALFORMED', 'Вставка ' + (index + 1) + ' без текста')
  }
  return {
    author: typeof item.author === 'string' && item.author.trim() ? item.author.trim() : 'неизвестный автор',
    text: item.text,
    ts: typeof item.ts === 'string' ? item.ts : '',
  }
}

function parseVersion(item, index) {
  if (!isObject(item) || !Number.isInteger(item.version)) {
    throw new ToolError('MALFORMED', 'У версии ' + (index + 1) + ' нет номера')
  }
  return {
    version: item.version,
    changedBy: typeof item.changedBy === 'string' ? item.changedBy : 'system',
    changedAt: typeof item.changedAt === 'string' ? item.changedAt : '',
  }
}

/** Ответ soul-роута в вид экрана; неверная форма - MALFORMED, а не тихие пустые поля. */
export function parseRoleView(value, role) {
  if (!isObject(value)) throw new ToolError('MALFORMED', 'Ответ Соула - не объект')
  if (typeof value.soul !== 'string') throw new ToolError('MALFORMED', 'У ответа Соула нет строки soul')
  if (!Array.isArray(value.insertions)) throw new ToolError('MALFORMED', 'У ответа Соула нет списка insertions')
  if (!Array.isArray(value.versions)) throw new ToolError('MALFORMED', 'У ответа Соула нет списка versions')
  return {
    role: typeof value.role === 'string' && value.role ? value.role : role,
    soul: value.soul,
    insertions: value.insertions.map(parseInsertion),
    versions: value.versions.map(parseVersion),
  }
}

/* ---------- markdown: инлайн, блоки, тулбар ---------- */

const INLINE_PATTERN = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g

/** Инлайн-токены markdown: **жирный**, `код`, *курсив*; остальное - текст. */
export function inlineTokens(text) {
  const source = String(text ?? '')
  const tokens = []
  let last = 0
  for (const match of source.matchAll(INLINE_PATTERN)) {
    if (match.index > last) tokens.push({ type: 'text', text: source.slice(last, match.index) })
    const raw = match[0]
    if (raw.startsWith('**')) tokens.push({ type: 'strong', text: raw.slice(2, -2) })
    else if (raw.startsWith('`')) tokens.push({ type: 'code', text: raw.slice(1, -1) })
    else tokens.push({ type: 'em', text: raw.slice(1, -1) })
    last = match.index + raw.length
  }
  if (last < source.length) tokens.push({ type: 'text', text: source.slice(last) })
  return tokens
}

/** Блоки markdown: заголовки, списки, код в заборе и абзацы. */
export function parseMarkdown(source) {
  const lines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let paragraph = []
  let list = null
  let fence = null
  const flushParagraph = () => {
    if (!paragraph.length) return
    blocks.push({ type: 'paragraph', text: paragraph.join('\n') })
    paragraph = []
  }
  const flushList = () => {
    if (!list) return
    blocks.push(list)
    list = null
  }
  const flushFence = () => {
    if (!fence) return
    blocks.push({ type: 'code', text: fence.join('\n') })
    fence = null
  }
  for (const line of lines) {
    if (fence) {
      if (line.trim().startsWith('```')) flushFence()
      else fence.push(line)
      continue
    }
    if (line.trim().startsWith('```')) {
      flushParagraph()
      flushList()
      fence = []
      continue
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      flushParagraph()
      flushList()
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] })
      continue
    }
    const item = /^\s*[-*]\s+(.*)$/.exec(line)
    if (item) {
      flushParagraph()
      list = list ?? { type: 'list', items: [] }
      list.items.push(item[1])
      continue
    }
    if (!line.trim()) {
      flushParagraph()
      flushList()
      continue
    }
    flushList()
    paragraph.push(line)
  }
  flushParagraph()
  flushList()
  flushFence()
  return blocks
}

function Inline({ text }) {
  return inlineTokens(text).map((token, index) => {
    if (token.type === 'strong') return <strong key={index}>{token.text}</strong>
    if (token.type === 'code') return <code className="code" key={index}>{token.text}</code>
    if (token.type === 'em') return <em key={index}>{token.text}</em>
    return <React.Fragment key={index}>{token.text}</React.Fragment>
  })
}

/** Отрисованный markdown предпросмотра: тот же разбор, что у чистой функции. */
export function MarkdownBlocks({ text }) {
  return parseMarkdown(text).map((block, index) => {
    const key = block.type + '-' + index
    if (block.type === 'heading') {
      const Tag = 'h' + Math.min(6, block.level + 1)
      return <Tag key={key}><Inline text={block.text} /></Tag>
    }
    if (block.type === 'code') return <pre key={key}><code>{block.text}</code></pre>
    if (block.type === 'list') {
      return <ul key={key}>{block.items.map((item, itemIndex) => <li key={itemIndex}><Inline text={item} /></li>)}</ul>
    }
    return <p key={key}><Inline text={block.text} /></p>
  })
}

/**
 * Действие тулбара над выделением: bold оборачивает **, code - `, list ставит
 * дефисы по строкам (повторное нажатие снимает). Возвращает текст и новое выделение.
 */
export function applyToolbar(action, value, start, end) {
  const text = String(value ?? '')
  const from = Math.min(start ?? 0, end ?? 0)
  const to = Math.max(start ?? 0, end ?? 0)
  const selected = text.slice(from, to)
  const wrap = (left, right, inner) => ({
    value: text.slice(0, from) + left + inner + right + text.slice(to),
    start: from + left.length,
    end: from + left.length + inner.length,
  })
  if (action === 'bold') return wrap('**', '**', selected || 'жирный текст')
  if (action === 'code') {
    if (selected.includes('\n')) return wrap('```\n', '\n```', selected)
    return wrap('`', '`', selected || 'код')
  }
  if (action === 'list') {
    const lineStart = text.lastIndexOf('\n', from - 1) + 1
    const lineEnd = text.indexOf('\n', to)
    const stop = lineEnd === -1 ? text.length : lineEnd
    const block = text.slice(lineStart, stop)
    const prefixed = block.split('\n').map((line) => (line.startsWith('- ') ? line.slice(2) : '- ' + line)).join('\n')
    return { value: text.slice(0, lineStart) + prefixed + text.slice(stop), start: lineStart + prefixed.length, end: lineStart + prefixed.length }
  }
  return { value: text, start: from, end: to }
}

/* ---------- данные ---------- */

function describeError(cause) {
  const message = cause?.message ?? String(cause)
  if (cause?.code === 'NOT_CONNECTED') {
    return {
      title: 'Соул не подключён',
      message,
      hint: 'У инструмента нет роута панели: проверьте, что плагин оркестратора загружен и роут добавлен в транспорт.',
    }
  }
  return { title: 'Не удалось загрузить Соул', message }
}

function useSoulData(transport, roleIds) {
  const api = useMemo(() => soulApi(transport), [transport])
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    let alive = true
    setState((prev) => (prev.data || prev.lastData ? prev : { status: 'loading' }))
    Promise.all(roleIds.map((role) => api.show(role)))
      .then((views) => {
        if (!alive) return
        const data = {}
        views.forEach((view, index) => { data[roleIds[index]] = parseRoleView(view, roleIds[index]) })
        setState({ status: 'ready', data })
      })
      .catch((cause) => {
        if (!alive) return
        setState((prev) => ({
          status: cause?.code === 'OFFLINE' ? 'offline' : 'error',
          error: describeError(cause),
          lastData: prev.data ?? prev.lastData,
        }))
      })
    return () => { alive = false }
  }, [api, roleIds, attempt])

  const patchRole = useCallback((role, view) => {
    setState((prev) => {
      const base = prev.data ?? prev.lastData
      if (!base) return prev
      return { status: 'ready', data: { ...base, [role]: view } }
    })
  }, [])

  const refreshRole = useCallback(async (role) => {
    const view = parseRoleView(await api.show(role), role)
    patchRole(role, view)
    return view
  }, [api, patchRole])

  const reportError = useCallback((cause) => {
    setState((prev) => ({
      status: cause?.code === 'OFFLINE' ? 'offline' : 'error',
      error: describeError(cause),
      lastData: prev.data ?? prev.lastData,
    }))
  }, [])

  return { state, api, reload, refreshRole, reportError }
}

/** Одна мутация экрана: busy до ответа, сбой уходит в общее состояние S10. */
function useSoulAction(onError) {
  const [busy, setBusy] = useState(false)
  const run = useCallback(async (task) => {
    setBusy(true)
    try {
      return await task()
    } catch (cause) {
      onError(cause)
      return undefined
    } finally {
      setBusy(false)
    }
  }, [onError])
  return [busy, run]
}

/* ---------- куски экрана ---------- */

function SoulHeader({ title, back, close }) {
  return (
    <header className="soul-head">
      <div className="soul-head-left">
        {back ? (
          <a data-tip={'Назад: ' + back.label} className="btn btn-ghost btn-sm rs-back" href={'#' + back.to}>
            <Icon name="arrowLeft" />{back.label}
          </a>
        ) : null}
        <h1 className="soul-title">{title}</h1>
      </div>
      {close ? (
        <a className="btn-icon" href={'#' + close.to} aria-label={close.label}>
          <Icon name="x" />
        </a>
      ) : null}
    </header>
  )
}

/** S10 внутри каркаса: свой padding и фон не нужны, скролл держит секция экрана. */
function SoulState({ state, onRetry, empty, children }) {
  return (
    <div className="orch-states rs-state">
      <StateView state={state} onRetry={onRetry} skeleton="list" empty={empty}>{() => children}</StateView>
    </div>
  )
}

function RoleList({ selected, views, onSelect }) {
  return (
    <aside className="rs-roles" aria-label="Роли">
      <div className="rs-roles-head">
        <span className="rs-kicker">Роли</span>
        <span className="count-chip">{ROLES.length}</span>
      </div>
      <div className="rs-role-list">
        {ROLES.map((role) => {
          const view = views[role.id]
          const filled = Boolean(view?.soul.trim())
          return (
            <button data-tip={'Открыть Соул роли ' + role.name + (filled ? '' : ' (пусто)')}
              key={role.id}
              className={'role-item' + (selected === role.id ? ' is-active' : '')}
              type="button"
              data-role={role.id}
              aria-pressed={selected === role.id}
              onClick={() => onSelect(role.id)}
            >
              <span className="role-top">
                <span className="role-icon"><Icon name={role.icon} /></span>
                <span className="role-name">{role.name}</span>
              </span>
              <span className="role-badges">
                <span className={'role-badge' + (filled ? '' : ' is-empty')}>{filled ? 'Соул владельца' : 'Соул пуст'}</span>
                <span className="role-count">{insertionCountLabel(view?.insertions.length ?? 0)}</span>
              </span>
            </button>
          )
        })}
      </div>
    </aside>
  )
}

function SoulEmpty({ onWrite }) {
  return (
    <div className="soul-empty" role="status">
      <span className="soul-empty-icon" aria-hidden="true"><Icon name="user" /></span>
      <p className="soul-empty-text">Соул роли пуст — агент получит только инжект</p>
      <button data-tip="Начать правку пустого Соула роли" className="btn btn-secondary btn-sm" type="button" onClick={onWrite}>
        <Icon name="plus" />Написать Соул
      </button>
    </div>
  )
}

function MarkdownEditor({ value, onChange, label }) {
  const areaRef = useRef(null)
  const pending = useRef(null)
  const [preview, setPreview] = useState(false)

  useLayoutEffect(() => {
    const next = pending.current
    if (!next || !areaRef.current) return
    pending.current = null
    areaRef.current.focus()
    areaRef.current.setSelectionRange(next.start, next.end)
  }, [value])

  const apply = (action) => {
    const area = areaRef.current
    if (!area) return
    const result = applyToolbar(action, value, area.selectionStart, area.selectionEnd)
    pending.current = { start: result.start, end: result.end }
    onChange(result.value)
  }
  const keepFocus = (event) => event.preventDefault()

  return (
    <div className="md-editor rs-editor">
      <div className="md-toolbar" role="toolbar" aria-label="Форматирование Соула">
        <button data-tip="Жирный текст" className="md-btn" type="button" aria-label="Жирный" onMouseDown={keepFocus} onClick={() => apply('bold')}>B</button>
        <button data-tip="Список" className="md-btn" type="button" aria-label="Список" onMouseDown={keepFocus} onClick={() => apply('list')}><Icon name="list" /></button>
        <button data-tip="Код" className="md-btn" type="button" aria-label="Код" onMouseDown={keepFocus} onClick={() => apply('code')}>{'</>'}</button>
        <button data-tip={preview ? 'Скрыть предпросмотр' : 'Показать предпросмотр markdown'} className="md-btn" type="button" aria-label="Предпросмотр" aria-pressed={preview} onClick={() => setPreview((on) => !on)}><Icon name="eye" /></button>
      </div>
      {preview ? (
        <div className="md-preview" aria-label={'Предпросмотр: ' + label}><MarkdownBlocks text={value} /></div>
      ) : (
        <textarea
          ref={areaRef}
          className="md-area"
          aria-label={label}
          spellCheck="false"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  )
}

function InsertionFeed({ insertions, text, onTextChange, onAdd, onRemove, busy }) {
  return (
    <aside className="rs-feed" aria-label="Вставки оркестратора">
      <div className="rs-feed-head">
        <span className="rs-feed-title">Вставки оркестратора</span>
        <span className="count-chip">{insertions.length}</span>
      </div>
      {insertions.length ? (
        <div className="insert-list">
          {insertions.map((item, index) => (
            <article className="insert-card" key={(item.ts || 'ts') + '-' + index}>
              <div className="insert-meta">
                <span className="insert-author">{item.author}</span>
                <span className="insert-time">{relativeTime(item.ts)}</span>
                <button data-tip={'Убрать вставку ' + (index + 1) + ' из Соула'}
                  className="insert-remove"
                  type="button"
                  aria-label={'Убрать вставку ' + (index + 1)}
                  disabled={busy}
                  onClick={() => onRemove(index)}
                >
                  убрать
                </button>
              </div>
              <p className="insert-text"><Inline text={item.text} /></p>
            </article>
          ))}
        </div>
      ) : (
        <div className="insert-empty" role="status">
          <Icon name="layers" />
          <span>Вставок пока нет — добавьте первую.</span>
        </div>
      )}
      <div className="insert-add">
        <label className="rs-field-label" htmlFor="insert-text">Добавить вставку</label>
        <textarea
          className="insert-input"
          id="insert-text"
          placeholder="Короткое правило для роли…"
          spellCheck="false"
          value={text}
          onChange={(event) => onTextChange(event.target.value)}
        />
        <div className="insert-add-row">
          <button data-tip="Добавить вставку в Соул роли" className="btn btn-secondary btn-sm" type="button" onClick={onAdd} disabled={busy || !text.trim()}>
            <Icon name="plus" />Добавить
          </button>
        </div>
      </div>
    </aside>
  )
}

/** Блоки брифа: Соул и вставки экран знает, инжект и задание добавляет оркестратор при запуске. */
export function briefBlocks(soul, insertions) {
  const text = String(soul ?? '').trim()
  const insertionText = insertions.length
    ? insertionCountLabel(insertions.length) + ': ' + insertions.map((item) => item.text.trim()).join('; ')
    : '0 вставок'
  return [
    { id: 'soul', label: 'Соул', text: text || 'не задан' },
    { id: 'insertions', label: 'Вставки', text: insertionText },
    { id: 'inject', label: 'Инжект', text: 'Добавляется оркестратором при запуске: правила проекта и карточки.' },
    { id: 'task', label: 'Задание', text: 'Добавляется оркестратором при запуске из карточки.' },
  ]
}

function BriefPreview({ soul, insertions }) {
  const blocks = briefBlocks(soul, insertions)
  const chars = blocks.reduce((sum, block) => sum + block.text.length, 0)
  return (
    <details className="brief-preview" open>
      <summary data-tip="Предпросмотр брифа: свернуть или развернуть текст, который получит агент" className="brief-summary">
        <span className="brief-summary-main">
          <span className="brief-title">Предпросмотр итогового брифа</span>
          <span className="brief-meta">{blocks.length} {plural(blocks.length, PART_FORMS)} · {chars} знаков</span>
        </span>
        <Icon name="chevDown" className="brief-chevron" />
      </summary>
      <div className="brief-body">
        <div className="brief-flow">
          {blocks.map((block, index) => (
            <React.Fragment key={block.id}>
              {index ? <span className="brief-arrow" aria-hidden="true"><Icon name="arrowRight" /></span> : null}
              <section className="brief-block">
                <span className="brief-label">{block.label}</span>
                <p className="brief-text">{block.text}</p>
              </section>
            </React.Fragment>
          ))}
        </div>
      </div>
    </details>
  )
}

function Snapshots({ versions, busy, onRestore }) {
  if (!versions.length) return <p className="rs-snapshot-empty">Версий пока нет.</p>
  return versions.slice(0, 4).map((snapshot, index) => (
    <div className="rs-snapshot" key={snapshot.version}>
      <div className="rs-snapshot-main">
        <span className="rs-snapshot-ver">v{snapshot.version} {index === 0 ? <span className="tag">текущая</span> : null}</span>
        <span className="rs-snapshot-meta">{actorLabel(snapshot.changedBy)} · {formatStamp(snapshot.changedAt)}</span>
      </div>
      {index === 0 ? null : (
        <button data-tip="Восстановить эту версию как новую" className="btn btn-secondary btn-sm" type="button" disabled={busy} onClick={() => onRestore(snapshot.version)}>Восстановить</button>
      )}
    </div>
  ))
}

function HistoryDrop({ role, versions, busy, onRestore }) {
  return (
    <details className="rs-history-drop">
      <summary data-tip="История версий Соула: снапшоты и восстановление" className="link rs-history"><Icon name="clock" />История версий</summary>
      <div className="rs-history-pop">
        <div className="rs-history-pop-head">
          <span>Снапшоты</span>
          <a className="link" href={'#' + HISTORY_PATH + '?role=' + role}>Открыть полностью</a>
        </div>
        <Snapshots versions={versions} busy={busy} onRestore={onRestore} />
      </div>
    </details>
  )
}

/* ---------- экран «Роли и Соул» ---------- */

export function SoulView({ transport: provided, role: roleProp }) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const route = parseSoulRoute(globalThis.location?.hash ?? '')
  const [selected, setSelected] = useState(roleProp ?? route.role)
  const [drafts, setDrafts] = useState({})
  const [writingRole, setWritingRole] = useState(null)
  const [insertText, setInsertText] = useState('')
  const [notice, setNotice] = useState('')
  const { state, api, reload, refreshRole, reportError } = useSoulData(transport, ROLE_IDS)
  const [busy, run] = useSoulAction(reportError)

  const data = state.data ?? state.lastData
  const current = data?.[selected]
  const savedSoul = current?.soul ?? ''
  const draft = drafts[selected] ?? savedSoul
  const dirty = draft !== savedSoul
  const writing = writingRole === selected

  const selectRole = useCallback((role) => {
    setSelected(role)
    setNotice('')
  }, [])

  const editDraft = useCallback((text) => {
    setDrafts((prev) => ({ ...prev, [selected]: text }))
    setNotice('')
  }, [selected])

  const clearDraft = useCallback(() => {
    setDrafts((prev) => {
      const next = { ...prev }
      delete next[selected]
      return next
    })
    setWritingRole(null)
    setNotice('')
  }, [selected])

  const save = () => run(async () => {
    const result = await api.save(selected, draft)
    await refreshRole(selected)
    clearDraft()
    setNotice('Сохранено · v' + result.version)
  })

  const addInsertion = () => run(async () => {
    const text = insertText.trim()
    if (!text) return
    await api.insert(selected, text)
    await refreshRole(selected)
    setInsertText('')
    setNotice('Вставка добавлена')
  })

  const removeInsertion = (index) => run(async () => {
    await api.remove(selected, index)
    await refreshRole(selected)
    setNotice('Вставка убрана')
  })

  const restoreVersion = (version) => run(async () => {
    const result = await api.restore(selected, version)
    await refreshRole(selected)
    setNotice('Восстановлено из v' + version + ' как v' + result.version + ' · история дописана')
  })

  return (
    <section className="orch-soul" aria-label="Роли и Соул">
      <style>{SOUL_CSS}</style>
      <style>{STATES_CSS}</style>
      <div className="soul-frame">
        <SoulHeader
          title="Роли и Соул"
          back={{ to: '/settings', label: 'Настройки' }}
          close={{ to: '/board', label: 'Закрыть настройки' }}
        />
        <div className="rs-body">
          <SoulState state={state} onRetry={reload}>
            {data ? (
              <>
                <div className="rs-cols">
                  <RoleList selected={selected} views={data} onSelect={selectRole} />
                  <section className="rs-main" aria-label="Соул владельца">
                    <div className="rs-main-head">
                      <div>
                        <div className="rs-kicker">Соул владельца</div>
                        <h2 className="rs-role-title">{roleInfo(selected).name}</h2>
                      </div>
                      <span className="tag">Markdown</span>
                    </div>
                    {current?.soul.trim() === '' && !writing ? (
                      <SoulEmpty onWrite={() => setWritingRole(selected)} />
                    ) : (
                      <div className="rs-editor-wrap">
                        <MarkdownEditor value={draft} onChange={editDraft} label={'Соул владельца — ' + roleInfo(selected).name} />
                      </div>
                    )}
                    <p className="rs-main-hint">Порядок в итоговом брифе: Соул → вставки → инжект → задание.</p>
                    {notice ? <p className="rs-status" role="status">{notice}</p> : null}
                  </section>
                  <InsertionFeed
                    insertions={current?.insertions ?? []}
                    text={insertText}
                    onTextChange={setInsertText}
                    onAdd={addInsertion}
                    onRemove={removeInsertion}
                    busy={busy}
                  />
                </div>
                <BriefPreview soul={draft} insertions={current?.insertions ?? []} />
              </>
            ) : null}
          </SoulState>
        </div>
        <footer className="soul-foot">
          {current ? (
            <HistoryDrop role={selected} versions={current.versions} busy={busy} onRestore={restoreVersion} />
          ) : <span className="hist-foot-hint">История появится после загрузки ролей</span>}
          <div className="soul-actions">
            <button data-tip="Отменить правку и вернуть сохранённый текст" className="btn btn-secondary" type="button" onClick={clearDraft} disabled={(!dirty && !writing) || busy}>Отмена</button>
            <button data-tip="Сохранить новую версию Соула" className="btn btn-primary" type="button" onClick={save} disabled={!dirty || busy}>
              <Icon name="check" />Сохранить
            </button>
          </div>
        </footer>
      </div>
    </section>
  )
}

/* ---------- экран «История версий» ---------- */

function HistoryList({ role, insertionCount, versions, activeVersion, onSelect }) {
  return (
    <aside className="hist-list" aria-label={'Версии роли ' + roleInfo(role).name}>
      <div className="hist-list-head">
        <span className="hist-kicker">Роль</span>
        <span className="hist-role">{roleInfo(role).name}</span>
        <span className="tag">{insertionCountLabel(insertionCount)}</span>
      </div>
      <p className="hist-list-hint">Выберите версию, чтобы посмотреть изменения.</p>
      <div className="hist-items">
        {versions.map((snapshot, index) => (
          <button data-tip={'Показать версию v' + snapshot.version}
            key={snapshot.version}
            className={'hist-item' + (snapshot.version === activeVersion ? ' is-selected' : '')}
            type="button"
            aria-current={snapshot.version === activeVersion ? 'true' : undefined}
            onClick={() => onSelect(snapshot.version)}
          >
            <span className="hist-version">v{snapshot.version} {index === 0 ? <span className="tag">текущая</span> : null}</span>
            <span className="hist-meta">{formatStamp(snapshot.changedAt)} · {actorLabel(snapshot.changedBy)}</span>
          </button>
        ))}
      </div>
    </aside>
  )
}

function HistoryDetail({ snapshot, isCurrent, currentSoul, busy, notice, onRestore }) {
  return (
    <section className="hist-detail" aria-label={snapshot ? 'Версия v' + snapshot.version : 'Версия не выбрана'}>
      <div className="hist-detail-head">
        <div>
          <div className="hist-kicker">{snapshot ? 'Версия v' + snapshot.version : 'Версия'}</div>
          <h2 className="hist-title">{snapshot ? (isCurrent ? 'Текущая версия' : 'Снапшот v' + snapshot.version) : 'Версия не выбрана'}</h2>
          {snapshot ? <p className="hist-sub">{formatStamp(snapshot.changedAt)} · {actorLabel(snapshot.changedBy)}</p> : null}
        </div>
        <span className="tag">Соул</span>
      </div>
      {notice ? <p className="hist-notice" role="status">{notice}</p> : null}
      <section className="hist-section" aria-label="Соул сейчас">
        <h3 className="hist-section-title">Соул сейчас</h3>
        <div className="hist-diff" role="group" aria-label="Текущий текст Соула">
          <div className="hist-line"><span className="hist-sign" /><code>{currentSoul || 'не задан'}</code></div>
        </div>
      </section>
      <section className="hist-section" aria-label="Содержимое версии">
        <h3 className="hist-section-title">Что изменилось</h3>
        <div className="hist-same">Текст снапшота панель не получает: роут soul отдаёт версии без текста. Восстановление вернёт снапшот как новую версию.</div>
      </section>
      <div className="hist-detail-foot">
        <span className="hist-hint">Восстановление создаст новую версию — текущая не пропадёт.</span>
        <div className="soul-actions">
          <button data-tip="Сравнить с текущей: не подключено, текста снапшота нет" className="btn btn-secondary btn-sm" type="button" disabled title="Текст снапшота не приходит: сравнивать нечего">
            <Icon name="copy" />Сравнить с текущей
          </button>
          <button data-tip="Восстановить выбранную версию как новую" className="btn btn-primary btn-sm" type="button" disabled={!snapshot || busy} onClick={() => onRestore(snapshot.version)}>
            <Icon name="refresh" />Восстановить
          </button>
        </div>
      </div>
    </section>
  )
}

export function SoulHistoryView({ transport: provided, role: roleProp, version: versionProp }) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const route = parseSoulRoute(globalThis.location?.hash ?? '')
  const role = roleProp ?? route.role
  const roleIds = useMemo(() => [role], [role])
  const [selectedVersion, setSelectedVersion] = useState(versionProp ?? route.version)
  const [notice, setNotice] = useState('')
  const { state, api, reload, refreshRole, reportError } = useSoulData(transport, roleIds)
  const [busy, run] = useSoulAction(reportError)

  const view = (state.data ?? state.lastData)?.[role]
  const versions = view?.versions ?? []
  const activeVersion = selectedVersion ?? versions[0]?.version ?? null
  const snapshot = versions.find((item) => item.version === activeVersion) ?? null
  const isCurrent = versions[0]?.version === activeVersion
  const viewState = state.status === 'ready' && view && versions.length === 0 ? { status: 'empty' } : state

  const restore = (version) => run(async () => {
    const result = await api.restore(role, version)
    await refreshRole(role)
    setNotice('Восстановлено из v' + version + ' как v' + result.version + ' · история дописана')
  })

  const empty = {
    title: 'Истории версий нет',
    text: 'Соул роли «' + roleInfo(role).name + '» ещё не сохранялся: первый снапшот появится после сохранения.',
    action: <a data-tip="К списку ролей Соула" className="btn btn-secondary" href={'#' + SOUL_PATH}>К ролям</a>,
  }

  return (
    <section className="orch-soul" aria-label="История версий Соула">
      <style>{SOUL_CSS}</style>
      <style>{STATES_CSS}</style>
      <div className="soul-frame">
        <SoulHeader
          title="История версий"
          back={{ to: SOUL_PATH, label: 'Роли и Соул' }}
          close={{ to: SOUL_PATH, label: 'Закрыть историю версий' }}
        />
        <SoulState state={viewState} onRetry={reload} empty={empty}>
          {view ? (
            <div className="hist-body">
              <HistoryList
                role={role}
                insertionCount={view.insertions.length}
                versions={versions}
                activeVersion={activeVersion}
                onSelect={setSelectedVersion}
              />
              <HistoryDetail
                snapshot={snapshot}
                isCurrent={isCurrent}
                currentSoul={view.soul}
                busy={busy}
                notice={notice}
                onRestore={restore}
              />
            </div>
          ) : null}
        </SoulState>
        <footer className="soul-foot">
          <span className="hist-foot-hint">Восстановление пишет новую версию · история не переписывается</span>
          <div className="soul-actions">
            <a data-tip="Закрыть историю и вернуться к ролям" className="btn btn-secondary" href={'#' + SOUL_PATH}>Закрыть</a>
          </div>
        </footer>
      </div>
    </section>
  )
}

/* ---------- дескрипторы маршрутов ---------- */

export const path = SOUL_PATH
export const label = 'Роли и Соул'
export const Component = SoulView
export const historyPath = HISTORY_PATH
export const historyLabel = 'История версий'
export const historyComponent = SoulHistoryView
export const routes = Object.freeze([
  Object.freeze({ path: SOUL_PATH, label, Component }),
  Object.freeze({ path: HISTORY_PATH, label: historyLabel, Component: historyComponent }),
])

export default { path, label, Component, routes }
