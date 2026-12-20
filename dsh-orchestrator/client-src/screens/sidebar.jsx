/**
 * S7 · Боковая панель, перенесённая из макета provisions/orchestrator-panel-app
 * (screens/raw/07-sidebar.html + 07-sidebar.css): пул и активный релиз сверху,
 * компактная доска стеком колонок со скроллом, выезжающие Triage и Done/Archive,
 * быстрые рычаги внизу.
 *
 * Данные - только реальный транспорт client-src/transport.js: GET /board отдаёт
 * колонки и краткие карточки, GET /settings - пул и рычаги (pool.models, board.*,
 * flow.manualMode). Отдельного роута пула и релизов нет, поэтому активный релиз
 * выводится из карточек, а не выдумывается. Состояния loading/empty/error/offline -
 * уже перенесённый S10 (screens/states.jsx).
 *
 * CSS живёт строкой в styles/sidebar-css.js: сборка клиента - esbuild без CSS-загрузчика.
 */
import React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { StateView, STATES_CSS } from './states.jsx'
import { TooltipLayer } from './components.jsx'
import { columnFlags, epicIndex, progressOf } from './epic.jsx'
import { epicTone } from './epic-color.js'
import { createTransport } from '../transport.js'
import { columnCounts, visibleColumnCards } from '../board-data.js'
import { useBoardSource } from '../board-source.js'
import SIDEBAR_CSS from '../styles/sidebar-css.js'

/** Заголовки колонок, вынесенных из центрального стека в полосы. */
const TRIAGE_TITLE = 'triage'
const FINISHED_TITLES = Object.freeze(['done', 'archive'])
/** У компактной панели нет роута создания карточки: действие честно отключено. */
const NOT_CONNECTED_TITLE = 'Не подключено: у панели нет роута для этого действия'

const ICON_PATHS = {
  expand: <path d="M6 2H2v4M10 2h4v4M6 14H2v-4M10 14h4v-4" />,
  chevRight: <path d="M6 3l5 5-5 5" />,
  chevLeft: <path d="M10 3L5 8l5 5" />,
  plus: <path d="M8 2v12M2 8h12" />,
  x: <path d="M3 3l10 10M13 3L3 13" />,
  board: <><rect x="2" y="3" width="12" height="10" rx="1.5" /><path d="M2 6h12M6 6v7M10 6v7" /></>,
  inbox: <><path d="M2 9h3l1 2h4l1-2h3" /><path d="M3 3h10l1 6v4H2V9l1-6z" /></>,
  user: <><circle cx="8" cy="5.5" r="2.5" /><path d="M3 13c0-2.5 2.2-4 5-4s5 1.5 5 4" /></>,
  stop: <rect x="4" y="4" width="8" height="8" rx="1.5" />,
  refresh: <><path d="M13.5 8a5.5 5.5 0 1 1-1.61-3.89" /><path d="M13.5 2.5V5H11" /></>,
  pause: <path d="M6 4v8M10 4v8" />,
  lock: <><rect x="3.5" y="7" width="9" height="6.5" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></>,
  clock: <><circle cx="8" cy="8" r="5.5" /><path d="M8 5v3.3l2 1.3" /></>,
  check: <path d="M3.5 8.5l3 3 6-7" />,
}

/** Иконка статуса как в макете (status-i): форма говорит о состоянии, цвет - о стадии. */
const STATUS_ICONS = Object.freeze({ running: 'refresh', suspended: 'pause', blocked: 'lock', waiting: 'clock', done: 'check', failed: 'x' })

/** Иконки - инлайновые SVG: маска shell (класс .i) скрыла бы вложенную разметку. */
function Icon({ name }) {
  return (
    <svg className="sb-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {ICON_PATHS[name]}
    </svg>
  )
}

/** Колонка по заголовку store: названия настраиваемые, сравнение без регистра. */
function columnByTitle(columns, title) {
  return columns.find((column) => String(column.title).trim().toLowerCase() === title) ?? null
}

/** Ключ модели без провайдера и пунктуации: 'sub/subq-savant-1.4' совпадает с 'SubQ Savant 1.4'. */
function modelKey(value) {
  return String(value ?? '').toLowerCase().split('/').pop().replace(/[^a-z0-9]+/g, '')
}

/** Короткое имя для строки пула: 'opencode-go/deepseek-v4.1-flash' -> 'flash'; полное имя остаётся в тултипе. */
function shortModelName(value) {
  const base = String(value ?? '').split('/').pop()
  const words = base.split('-').filter((part) => part && !/^v?\d+(\.\d+)*$/.test(part))
  return words.at(-1) ?? base
}

/**
 * Пул из настроек: модели с числом воркеров и занятость по running-карточкам этих моделей.
 * Без pool.models строка пула честно пустая, а не выдуманная.
 */
function poolOf(settings, cards) {
  const models = Array.isArray(settings?.pool?.models) ? settings.pool.models : []
  const running = cards.filter((card) => card.status === 'running' && card.model)
  const groups = models.map((entry) => {
    const count = Math.max(1, Number(entry.count) || 1)
    const key = modelKey(entry.model)
    const busy = Math.min(count, running.filter((card) => modelKey(card.model) === key).length)
    return { model: String(entry.model ?? ''), name: shortModelName(entry.model), count, busy }
  })
  return {
    groups,
    total: groups.reduce((sum, group) => sum + group.count, 0),
    busy: groups.reduce((sum, group) => sum + group.busy, 0),
  }
}

/** Активный релиз: release, который чаще всего встречается у карточек вне Done/Archive. */
function activeRelease(columns, cards) {
  const closed = new Set(FINISHED_TITLES.map((title) => columnByTitle(columns, title)?.id).filter(Boolean))
  const counts = new Map()
  for (const card of cards) {
    if (!card.release || closed.has(card.columnId)) continue
    counts.set(card.release, (counts.get(card.release) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]?.[0] ?? null
}

function PoolRow({ pool }) {
  return (
    <div className="sb-pool" aria-label={pool.total ? 'Пул: занято ' + pool.busy + ' из ' + pool.total : 'Пул: нет данных'}>
      <span className="sb-pool-label">{pool.total ? 'Пул ' + pool.busy + '/' + pool.total : 'Пул: нет данных'}</span>
      {pool.groups.map((group) => (
        <span className="sb-pool-group tip" data-tip={group.model + ' — занято ' + group.busy + ' из ' + group.count} key={group.model}>
          <span className="sb-pool-name">{group.name}</span>
          <span className="pdots" aria-hidden="true">
            {Array.from({ length: group.count }, (_, index) => <i className={'pd' + (index < group.busy ? ' on' : '')} key={index} />)}
          </span>
        </span>
      ))}
    </div>
  )
}

function CardRow({ card }) {
  const status = card.status ?? 'waiting'
  return (
    <article className="sb-card" data-type={card.type ?? 'feat'} data-priority={card.priority ?? 'P2'} data-status={status} aria-label={card.id + ': ' + card.title}>
      <span className="sb-card-top">
        <span className="sb-card-id">{card.id}</span>
        {card.priority ? <span className="sb-card-priority"><i className="sb-crit-dot" aria-hidden="true" />{card.priority}</span> : null}
        {card.complexity ? <span className="sb-card-c">C{card.complexity}</span> : null}
      </span>
      <span className="sb-card-title">{card.title}</span>
      <span className="sb-card-meta">
        <span className="sb-status" data-status={status} aria-hidden="true"><Icon name={STATUS_ICONS[status] ?? 'clock'} /></span>
        {card.agent ? <span className="sb-card-agent">{card.agent}</span> : null}
        {card.tags?.length ? <span className="sb-card-tags">{card.tags.join(' · ')}</span> : null}
      </span>
    </article>
  )
}

/** Эпик в сайдбаре: счётчик прогресса и подзадачи по клику (как EpicStack основной доски). */
function EpicRow({ epic, children, flags }) {
  const [open, setOpen] = useState(false)
  const progress = progressOf(children, flags.done)
  return (
    <section className={'sb-epic' + (open ? ' is-open' : '')} data-epic={epicTone(epic.id)} data-epic-id={epic.id}>
      <button data-tip={'Эпик ' + epic.id + ': ' + (open ? 'свернуть' : 'развернуть') + ' подзадачи (' + children.length + ')'}
        className="sb-epic-head"
        type="button"
        aria-expanded={open}
        aria-label={epic.id + ': ' + epic.title + ' — подзадач ' + children.length}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="sb-card-top">
          <span className="sb-card-id">{epic.id}</span>
          {epic.priority ? <span className="sb-card-priority"><i className="sb-crit-dot" aria-hidden="true" />{epic.priority}</span> : null}
          <span className="sb-epic-count">{progress.done}/{progress.total}</span>
        </span>
        <span className="sb-card-title">{epic.title}</span>
        <span className="sb-epic-progress" aria-hidden="true"><i style={{ width: progress.percent + '%' }} /></span>
      </button>
      {open ? (
        <div className="sb-epic-children">
          {children.map((child) => <CardRow key={child.id} card={child} />)}
        </div>
      ) : null}
    </section>
  )
}

function Group({ column, cards, count, epics, flags }) {
  return (
    <section className="sb-group" aria-label={column.title}>
      <div className="sb-group-head">
        <span className="sb-group-name">{column.title}</span>
        <span className="sb-count">{count}</span>
        {column.wipLimit != null ? <span className={'sb-group-wip' + (count > column.wipLimit ? ' is-over' : '')}>{count} / {column.wipLimit}</span> : null}
        <button className="sb-icon-btn tip" type="button" disabled data-tip={NOT_CONNECTED_TITLE} aria-label={'Добавить карточку в ' + column.title}>
          <Icon name="plus" />
        </button>
      </div>
      <div className="sb-cards">
        {cards.map((card) => (
          epics?.has(card.id)
            ? <EpicRow key={card.id} epic={card} children={epics.get(card.id)} flags={flags} />
            : <CardRow key={card.id} card={card} />
        ))}
        {!cards.length ? <p className="sb-empty">Карточек нет</p> : null}
      </div>
    </section>
  )
}

function Strip({ title, count, side, onOpen }) {
  return (
    <button
      className={'sb-strip' + (side === 'left' ? ' sb-strip-left' : '') + ' tip'}
      type="button"
      data-strip={String(title).toLowerCase()}
      data-tip={'Открыть ' + title + ' — ' + count + ' карточек'}
      aria-label={'Открыть ' + title + ', ' + count + ' карточек'}
      onClick={onOpen}
    >
      <span className="sb-strip-n">{count}</span>
      <span className="sb-strip-label">{title}</span>
      <Icon name={side === 'left' ? 'chevRight' : 'chevLeft'} />
    </button>
  )
}

function Flyout({ side, title, count, onClose, children }) {
  return (
    <aside className={'sb-flyout sb-flyout-' + side} aria-label={title}>
      <div className="sb-flyout-head">
        <span className="sb-flyout-title">{title}{count != null ? <span className="sb-count">{count}</span> : null}</span>
        <button className="sb-icon-btn tip" type="button" data-tip="Свернуть" aria-label={'Свернуть ' + title} onClick={onClose}>
          <Icon name="x" />
        </button>
      </div>
      {children}
      <div className="sb-flyout-foot">
        <button data-tip="Свернуть выезжающую панель" className="sb-flyout-collapse" type="button" onClick={onClose}>
          <Icon name={side === 'left' ? 'chevLeft' : 'chevRight'} />Свернуть
        </button>
      </div>
    </aside>
  )
}

/**
 * Рычаги из настроек: клик меняет значение через POST /settings/change (settingsChange
 * транспорта), затем экран перезагружает состояние. Пока клик в работе - кнопки disabled.
 */
function Levers({ settings, onToggle, pending }) {
  const board = settings?.board ?? {}
  const flow = settings?.flow ?? {}
  const items = [
    { id: 'mode', icon: 'board', title: 'Режим', key: 'board.mode', value: board.mode === 'release' ? 'kanban' : 'release', on: board.mode !== 'release', label: 'Режим: ' + (board.mode === 'release' ? 'Релизы' : 'Канбан') },
    { id: 'intake', icon: 'inbox', title: 'Приём из Triage', key: 'board.intakeOpen', value: !board.intakeOpen, on: Boolean(board.intakeOpen), label: 'Приём из Triage: ' + (board.intakeOpen ? 'открыт' : 'закрыт') },
    { id: 'manual', icon: 'user', title: 'Ручной режим', key: 'flow.manualMode', value: !flow.manualMode, on: Boolean(flow.manualMode), label: 'Ручной режим: ' + (flow.manualMode ? 'включён' : 'выключен') },
    { id: 'stop', icon: 'stop', title: 'Стоп', danger: true, key: 'board.stop', value: !board.stop, on: Boolean(board.stop), label: board.stop ? 'Стоп: этапы не берут новые карточки' : 'Стоп выключен: этапы берут карточки' },
  ]
  return (
    <div className="sb-levers" role="group" aria-label="Быстрые рычаги">
      {items.map((item) => (
        <button
          key={item.id}
          className={'sb-icon-btn tip ' + (item.danger ? 'is-danger' : item.on ? 'is-on' : 'is-off')}
          type="button"
          data-lever={item.id}
          data-tip={item.label}
          aria-label={item.label}
          aria-pressed={item.on}
          disabled={pending != null}
          onClick={() => onToggle(item)}
        >
          <Icon name={item.icon} />
        </button>
      ))}
    </div>
  )
}

/** Содержимое панели: шапка с пулом и релизом, стек доски, полосы, выезжающие панели, рычаги. */
function SidebarBoard({ board, settings, transport, onReload, refreshing = false, settingsError = null }) {
  const columns = board.columns
  const cards = board.cards
  // Счётчики - общий состав с основной Доской (board-data.js): все карточки колонки.
  const counts = columnCounts(board)
  const triage = columnByTitle(columns, TRIAGE_TITLE)
  const todo = columnByTitle(columns, 'todo')
  const finished = FINISHED_TITLES.map((title) => columnByTitle(columns, title)).filter(Boolean)
  const stack = columns.filter((column) => ![...FINISHED_TITLES, TRIAGE_TITLE, 'todo'].includes(String(column.title).trim().toLowerCase()))
  const flags = columnFlags(columns)
  // Эпики (parent из store): дети раскрываются под родителем в его колонке.
  const { children: epics } = epicIndex(cards, columns)
  const cardsOf = (id) => cards.filter((card) => card.columnId === id)
  // Общий с Доской состав: ребёнок из колонки родителя живёт в его стеке, из чужой - остаётся своей карточкой.
  const shownCards = (id) => visibleColumnCards(cardsOf(id), epics)
  const [open, setOpen] = useState(null)
  const [tab, setTab] = useState(null)
  const [pending, setPending] = useState(null)
  const [leverError, setLeverError] = useState('')
  const toggleLever = useCallback(async (lever) => {
    setPending(lever.id)
    setLeverError('')
    try {
      await transport.settingsChange({ key: lever.key, value: lever.value, ownerInstruction: null })
      onReload()
    } catch (cause) {
      setLeverError('Не удалось переключить «' + lever.title + '»: ' + (cause?.message ?? String(cause)))
    } finally {
      setPending(null)
    }
  }, [transport, onReload])
  const pool = poolOf(settings, cards)
  const release = activeRelease(columns, cards)
  const activeFinished = finished.find((column) => column.id === tab) ?? finished[0] ?? null

  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => { if (event.key === 'Escape') setOpen(null) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <header className="sb-head">
        <div className="sb-head-left">
          <PoolRow pool={pool} />
          <span className="sb-release tip" data-tip={release ? 'Активный релиз: ' + release : 'Активного релиза нет'}>{release ?? 'без релиза'}</span>
          {refreshing ? <span className="sb-refreshing" role="status" aria-label="Обновление доски">обновление…</span> : null}
        </div>
        <a className="sb-open" href="#/board"><Icon name="expand" />Открыть полную</a>
      </header>

      <div className={'sb-main' + (open ? ' is-flyout' : '')}>
        {triage ? <Strip title={triage.title} count={counts.get(triage.id) ?? 0} side="left" onOpen={() => setOpen('triage')} /> : null}

        <div className="sb-board" aria-label="Центральные колонки доски">
          <div className="sb-col sb-col-left" data-col-group="left">
            {todo ? <Group column={todo} cards={shownCards(todo.id)} count={counts.get(todo.id) ?? 0} epics={epics} flags={flags} /> : null}
          </div>
          <div className="sb-col sb-col-right" data-col-group="right">
            {stack.map((column) => <Group key={column.id} column={column} cards={shownCards(column.id)} count={counts.get(column.id) ?? 0} epics={epics} flags={flags} />)}
            {!stack.length && !todo ? <p className="sb-empty">Центральных колонок нет.</p> : null}
          </div>
        </div>

        {finished.length ? (
          <div className="sb-strips-right">
            {finished.map((column) => (
              <Strip key={column.id} title={column.title} count={counts.get(column.id) ?? 0} side="right" onOpen={() => { setTab(column.id); setOpen('finished') }} />
            ))}
          </div>
        ) : null}

        {open ? <button data-tip="Закрыть выезжающую панель" className="sb-scrim" type="button" tabIndex={-1} aria-label="Закрыть выезжающую панель" onClick={() => setOpen(null)} /> : null}

        {open === 'triage' && triage ? (
          <Flyout side="left" title={triage.title} count={counts.get(triage.id) ?? 0} onClose={() => setOpen(null)}>
            <div className="sb-flyout-body">
              <div className="sb-flyout-list">{cardsOf(triage.id).map((card) => <CardRow key={card.id} card={card} />)}</div>
            </div>
          </Flyout>
        ) : null}

        {open === 'finished' && activeFinished ? (
          <Flyout side="right" title="Done / Archive" onClose={() => setOpen(null)}>
            <nav className="sb-flyout-tabs" role="tablist" aria-label="Готовые и архив">
              {finished.map((column) => (
                <button data-tip={'Показать: ' + column.title}
                  key={column.id}
                  className={'sb-flyout-tab' + (column.id === activeFinished.id ? ' is-active' : '')}
                  type="button"
                  role="tab"
                  aria-selected={column.id === activeFinished.id}
                  data-tab={column.id}
                  onClick={() => setTab(column.id)}
                >
                  {column.title}<span className="sb-count">{counts.get(column.id) ?? 0}</span>
                </button>
              ))}
            </nav>
            <div className="sb-flyout-body">
              <div className="sb-flyout-list">{cardsOf(activeFinished.id).map((card) => <CardRow key={card.id} card={card} />)}</div>
            </div>
          </Flyout>
        ) : null}
      </div>

      <footer className="sb-foot">
        <Levers settings={settings} onToggle={toggleLever} pending={pending} />
        {leverError || settingsError ? (
          <span className="sb-lever-error" role="alert">{leverError || settingsError.message}</span>
        ) : null}
      </footer>
    </>
  )
}

/** Ошибка транспорта -> копия состояния S10: заголовок, причина, подсказка. */
function describeError(cause) {
  const message = cause?.message ?? String(cause)
  if (cause?.code === 'NOT_CONNECTED') {
    return {
      title: 'Боковая панель не подключена',
      message,
      hint: 'У board или settings нет роута панели: проверьте, что плагин оркестратора загружен.',
    }
  }
  return { title: 'Не удалось загрузить боковую панель', message }
}

/**
 * Доска из общего источника (board-source.js) и настройки отдельным запросом:
 * доска обновляется поллингом, фокусом и мутациями, настройки - после действий
 * с рычагами. Состояние экрана сводится к прежнему loading -> ready | empty,
 * сбой -> error | offline; доска под ошибкой не гасится (SWR источника).
 */
function useSidebarData(transport, rootRef) {
  // Подписка на доску живёт, только пока панель видна: скрытый сайдбар не опрашивает доску.
  const [board, refreshBoard] = useBoardSource(transport, { rootRef })
  const [settings, setSettings] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    setSettings((prev) => (prev.data ? prev : { status: 'loading' }))
    transport.settings()
      .then((answer) => {
        if (alive) setSettings({ status: 'ready', data: answer?.settings ?? {} })
      })
      .catch((cause) => {
        if (alive) setSettings({ status: 'error', error: describeError(cause) })
      })
    return () => { alive = false }
  }, [transport, attempt])

  const reload = useCallback(() => {
    refreshBoard()
    setAttempt((value) => value + 1)
  }, [refreshBoard])

  const state = useMemo(() => {
    if (board.data) {
      return {
        status: board.data.columns.length ? 'ready' : 'empty',
        data: { board: board.data, settings: settings.data ?? {} },
        refreshing: Boolean(board.refreshing),
        settingsError: settings.status === 'error' ? settings.error : null,
      }
    }
    if (board.status === 'loading' || settings.status === 'loading') return { status: 'loading' }
    return { status: board.status, error: board.error ?? settings.error }
  }, [board, settings])

  return [state, reload]
}

/** Снимок под полосой ошибки: колонки и число карточек последнего ответа доски. */
function SidebarSnapshot({ board }) {
  return (
    <div className="sb-snapshot">
      {board.columns.map((column) => (
        <div className="sb-snapshot-row" key={column.id}>
          <span>{column.title}</span>
          <span className="sb-count">{column.cards}</span>
        </div>
      ))}
    </div>
  )
}

const THEME_KEY = 'panel.theme'

/** Тема для standalone-монтажа (better-sidebar): тот же ключ panel.theme, что у AppShell. */
function useSidebarTheme() {
  const read = () => {
    try {
      const saved = globalThis.localStorage?.getItem(THEME_KEY)
      if (saved === 'light' || saved === 'dark') return saved
    } catch { /* приватный режим без localStorage */ }
    return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  const [theme, setTheme] = useState(read)
  useEffect(() => {
    const media = globalThis.matchMedia?.('(prefers-color-scheme: dark)')
    if (!media) return undefined
    const onChange = () => setTheme(read())
    media.addEventListener?.('change', onChange)
    return () => media.removeEventListener?.('change', onChange)
  }, [])
  return theme
}

/** Экран S7: GET /board и GET /settings через транспорт, состояния S10. */
export function SidebarScreen({ transport: provided, standalone = false }) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const rootRef = useRef(null)
  const [state, reload] = useSidebarData(transport, rootRef)
  const data = state.data
  const theme = useSidebarTheme()
  const panel = (
    <aside className="orch-sb" aria-label="Боковая панель оркестратора" ref={rootRef}>
      <style>{SIDEBAR_CSS}</style>
      <TooltipLayer />
      {state.status === 'ready' ? (
        <SidebarBoard board={data.board} settings={data.settings} transport={transport} onReload={reload} refreshing={state.refreshing} settingsError={state.settingsError} />
      ) : (
        <div className="orch-states sb-state">
          <style>{STATES_CSS}</style>
          <StateView
            state={state}
            skeleton="list"
            onRetry={reload}
            empty={{ title: 'Доска пуста', text: 'В store нет ни одной колонки: боковая панель появится, когда появится доска.' }}
          >
            {(last) => <SidebarSnapshot board={last.board} />}
          </StateView>
        </div>
      )}
    </aside>
  )
  // В better-sidebar таб монтируется вне AppShell: без .orch-panel-root токены
  // --surface/--text/--accent/... не определены и панель выглядит голым текстом.
  if (!standalone) return panel
  return (
    <div className="orch-panel-root orch-sb-standalone" data-theme={theme}>
      {panel}
    </div>
  )
}

export const path = '/sidebar'
export const label = 'Боковая'
export const Component = SidebarScreen

export default { path, label, Component }
