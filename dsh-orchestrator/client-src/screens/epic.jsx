/**
 * S9 · Стек эпика: карточка-стопка эпика, раскрытие по клику, дети по ордеру,
 * прогресс и переход к карточке ребёнка. Порт страницы 09-epic-stack и
 * компонентов TaskCard/EpicStack макета provisions/orchestrator-panel-app;
 * стили - ../styles/epic-css.js.
 *
 * Данные - реальный транспорт панели (../transport.js): GET /board даёт эпиков
 * и их детей, epic_stack перечитывает стек у хоста. Инструмент без роута
 * показывает честное «не подключено», а не выдуманные данные. Состояния
 * loading/empty/error/offline - S10 (screens/states.jsx).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react'

import EPIC_CSS from '../styles/epic-css.js'
import { epicTone } from './epic-color.js'
import { createTransport, isNotConnected } from '../transport.js'
import { CardDrawer } from './drawer.jsx'
import { StateView, STATES_CSS } from './states.jsx'
import { readUiPrefs, toggledFlag, updateUiPrefs } from '../ui-prefs.js'

/** Инструмент хоста, который отдаёт стек эпика; без роута панель честно скажет «не подключено». */
const EPIC_STACK_TOOL = 'epic_stack'

/** Колонки, после которых следующий ребёнок доступен: Pre-release и Done. */
const FREE_COLUMNS = Object.freeze(['pre-release', 'done'])

/** Подписи статусов карточки - те же, что в drawer. */
const STATUS_LABELS = Object.freeze({
  running: 'работает', suspended: 'приостановлена', blocked: 'заблокирована',
  waiting: 'ждёт', done: 'готово', failed: 'сбой',
})

const MAX_ORDER = Number.MAX_SAFE_INTEGER

/** Колонка карточки: заголовок из brief-ответа, иначе id. */
const columnOf = (card) => card.column ?? card.columnId ?? ''

/** id колонок с одним из заголовков (без регистра). */
function columnIds(columns, titles) {
  return new Set(columns
    .filter((column) => titles.includes(String(column.title ?? '').trim().toLowerCase()))
    .map((column) => column.id))
}

/** Флаги колонок стека: свободные (Pre-release/Done) для замка и завершающие (Done) для прогресса. */
export function columnFlags(columns = []) {
  return { free: columnIds(columns, FREE_COLUMNS), done: columnIds(columns, ['done']) }
}

/** Эпики доски: родители с детьми, дети по orderNo; эпики - по позиции колонки и id. */
export function groupEpics(cards = [], columns = []) {
  const children = new Map()
  for (const card of cards) {
    if (!card.parent) continue
    if (!children.has(card.parent)) children.set(card.parent, [])
    children.get(card.parent).push(card)
  }
  const position = new Map(columns.map((column) => [column.id, column.position ?? 0]))
  const byId = new Map(cards.map((card) => [card.id, card]))
  const byOrder = (a, b) => (a.orderNo ?? MAX_ORDER) - (b.orderNo ?? MAX_ORDER) || a.id.localeCompare(b.id)
  return [...children.entries()]
    .map(([parentId, kids]) => ({
      epic: byId.get(parentId) ?? { id: parentId, title: parentId },
      children: [...kids].sort(byOrder),
    }))
    .sort((a, b) => (position.get(a.epic.columnId) ?? 0) - (position.get(b.epic.columnId) ?? 0)
      || a.epic.id.localeCompare(b.epic.id))
}

/**
 * Эпики одним индексом для счётчиков и списков обеих панелей: группы, дети по
 * родителю и множество всех детей. Родитель без карточки на доске не индексируется.
 */
export function epicIndex(cards = [], columns = []) {
  const present = new Set(cards.map((card) => card.id))
  const groups = groupEpics(cards, columns).filter((group) => present.has(group.epic.id))
  return {
    groups,
    children: new Map(groups.map((group) => [group.epic.id, group.children])),
    childIds: new Set(groups.flatMap((group) => group.children.map((child) => child.id))),
  }
}

/** Прогресс эпика: готовые по статусу или по колонке Done, всего и процент для полосы. */
export function progressOf(children = [], doneIds = new Set()) {
  const done = children.filter((child) => child.status === 'done' || doneIds.has(child.columnId)).length
  return { done, total: children.length, percent: children.length ? Math.round((done / children.length) * 100) : 0 }
}

/** Доступность ребёнка: первый доступен, следующий ждёт Pre-release предыдущего. */
export function lockOf(children, index, freeIds) {
  if (index === 0) return { locked: false }
  const previous = children[index - 1]
  if (freeIds.has(previous.columnId)) return { locked: false }
  return { locked: true, reason: 'Доступно после перехода ' + previous.id + ' в Pre-release' }
}

/** Сложность в виде макета: store отдаёт число, карточка - C1..C5. */
function complexityLabel(value) {
  if (value === null || value === undefined || value === '') return null
  const text = String(value)
  return text.startsWith('C') ? text : 'C' + text
}

/** Ошибка транспорта -> копия состояния S10: заголовок, причина, подсказка. */
function describeError(cause) {
  const message = cause?.message ?? String(cause)
  if (cause?.code === 'NOT_CONNECTED') {
    return {
      title: 'Стек эпика не подключён',
      message,
      hint: 'У инструмента board нет роута панели: проверьте, что плагин оркестратора загружен.',
    }
  }
  return { title: 'Не удалось загрузить стек эпика', message }
}

/**
 * Данные экрана из транспорта: loading -> ready, сбой -> error | offline.
 * При сбое последний снимок остаётся в lastData, чтобы S10 показал его под полосой.
 */
function useEpicBoard(transport) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    let alive = true
    setState((prev) => (prev.data || prev.lastData ? prev : { status: 'loading' }))
    transport.board()
      .then((data) => {
        if (!alive) return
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
  }, [transport, attempt])

  return [state, reload]
}

/**
 * Стек эпика у хоста: при раскрытии перечитываем порядок детей.
 * Инструмент без роута - отдельное состояние «не подключено», а не ошибка связи.
 */
function useEpicStack(transport, parent) {
  const [state, setState] = useState({ status: 'loading' })

  useEffect(() => {
    let alive = true
    setState({ status: 'loading' })
    transport.call(EPIC_STACK_TOOL, { parent })
      .then((stack) => {
        if (alive) setState({ status: 'ready', stack })
      })
      .catch((cause) => {
        if (!alive) return
        setState(isNotConnected(cause)
          ? { status: 'not-connected', message: cause.message }
          : { status: 'error', message: cause?.message ?? String(cause) })
      })
    return () => { alive = false }
  }, [transport, parent])

  return state
}

function StatusIcon({ status = 'waiting', reason }) {
  const label = STATUS_LABELS[status] ?? status
  return (
    <i
      className="i status-i"
      data-status={status}
      role="img"
      aria-label={'Статус: ' + label}
      title={reason ?? label}
    />
  )
}

/** Ребёнок эпика: ордер, статус, колонка, заголовок; недоступный - с замком. */
function EpicChild({ child, order, lock, onOpenCard, epicId }) {
  const current = child.status === 'running'
  const open = () => onOpenCard(child.id)
  return (
    <div className={'d1-epic-child' + (lock.locked ? ' is-locked' : '') + (current ? ' is-current' : '')}>
      <span className={'d1-order' + (lock.locked ? ' is-locked' : '')} aria-hidden="true">
        {lock.locked ? <i className="i i-lock" /> : order}
      </span>
      <div
        className="d1-epic-child-card"
        data-epic={epicTone(epicId ?? child.parent ?? '')}
        data-epic-role="child"
        role="button"
        tabIndex={0}
        aria-label={'Открыть карточку ' + child.id + ': ' + child.title}
        onClick={open}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            open()
          }
        }}
      >
        <div className="d1-child-top">
          <span className="tc-id">{child.id}</span>
          <StatusIcon status={child.status} reason={child.statusReason} />
          <span className="d1-child-col">{columnOf(child)}</span>
        </div>
        <span className="d1-child-title">{child.title}</span>
        {current ? <span className="d1-current">в работе</span> : null}
        {lock.locked ? <span className="d1-lock" title={lock.reason}><i className="i i-lock" /></span> : null}
      </div>
    </div>
  )
}

/** Раскрытая часть стека: прогресс, ближайшие по ордеру, дети и подвал. */
function EpicChildren({ epic, boardChildren, flags, transport, onOpenCard }) {
  const stack = useEpicStack(transport, epic.id)
  const live = stack.status === 'ready' && Array.isArray(stack.stack) && stack.stack.length > 0
  const children = live ? stack.stack : boardChildren
  const progress = progressOf(children, flags.done)
  const nearest = children.filter((child) => child.status !== 'done').slice(0, 3)
  const note = stack.status === 'not-connected'
    ? 'Стек эпика не подключён к панели: у инструмента epic_stack нет роута. Порядок детей показан по данным доски.'
    : stack.status === 'error' ? 'Не удалось перечитать стек: ' + stack.message : null

  return (
    <div className="d1-epic-children">
      <div className="d1-epic-children-inner">
        <div className="epic-progress">
          <span className="epic-progress-text">готово {progress.done} из {progress.total}</span>
          <span className="epic-progress-percent">{progress.percent}%</span>
          <span
            className="epic-progress-bar"
            role="progressbar"
            aria-label="Прогресс эпика"
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-valuenow={progress.done}
          >
            <span className="epic-progress-fill" style={{ width: progress.percent + '%' }} />
          </span>
        </div>
        {nearest.length ? (
          <div className="epic-ribbon" aria-label="Ближайшие по ордеру">
            {nearest.map((child) => <span className="epic-ribbon-chip" key={child.id}>{child.id}</span>)}
          </div>
        ) : null}
        {note ? <p className="epic-note" role="status"><i className="i i-alert" aria-hidden="true" />{note}</p> : null}
        {children.map((child, index) => (
          <EpicChild key={child.id} child={child} order={index + 1} lock={lockOf(children, index, flags.free)} onOpenCard={onOpenCard} epicId={epic.id} />
        ))}
        <div className="epic-foot">
          <button data-tip="Создать дочернюю карточку (не подключено: нет роута панели)"
            className="btn btn-secondary btn-sm epic-add"
            type="button"
            disabled
            title="Не подключено: у панели нет роута для создания дочерней карточки"
          >
            <i className="i i-plus" aria-hidden="true" />
            Дочерняя карточка
          </button>
        </div>
      </div>
    </div>
  )
}

/** Карточка стека: свёрнутая строка с числом детей; клик раскрывает детей вниз. */
function EpicCard({ epic, boardChildren, flags, transport, onOpenCard }) {
  const [open, setOpen] = useState(() => Boolean(readUiPrefs().openEpics[epic.id]))
  const toggle = useCallback(() => {
    setOpen((value) => !value)
    updateUiPrefs((prefs) => ({ ...prefs, openEpics: toggledFlag(prefs.openEpics, epic.id) }))
  }, [epic.id])
  const progress = progressOf(boardChildren, flags.done)
  const complexity = complexityLabel(epic.complexity)

  return (
    <div className={'d1-epic' + (open ? ' is-open is-opening' : '')}>
      <button data-tip={(open ? 'Свернуть' : 'Развернуть') + ' эпик ' + epic.id + ': ' + epic.title}
        className="task-card d1-stack-card"
        type="button"
        aria-expanded={open}
        aria-label={epic.id + ': ' + epic.title}
        data-type={epic.type ?? ''}
        data-priority={epic.priority ?? 'P2'}
        data-status={epic.status ?? 'waiting'}
        data-epic={epicTone(epic.id)}
        onClick={toggle}
      >
        <span className="tc-layers" aria-hidden="true"><i className="tc-layer l2" /><i className="tc-layer l1" /></span>
        <span className="task-card__surface">
          <span className="tc-top">
            <span className="tc-id">{epic.id}</span>
            <span className="tc-crit"><i className="tc-crit-dot" aria-hidden="true" />{epic.priority ?? 'P2'}</span>
            {complexity ? <span className="tc-c">{complexity}</span> : null}
          </span>
          <span className="tc-title">{epic.title}</span>
          <span className="tc-meta">
            <StatusIcon status={epic.status} reason={epic.statusReason} />
            {epic.agent ? <span className="tc-agent">{epic.agent}</span> : null}
            <span className="tc-done">готово {progress.done}/{progress.total}</span>
            <i className="i i-chev-down tc-chevron" aria-hidden="true" />
          </span>
        </span>
        <span className="tc-stack" aria-hidden="true">
          <i className="tc-stack-layer a" /><i className="tc-stack-layer b" /><i className="tc-stack-layer c" />
          <span className="tc-stack-n">{boardChildren.length}</span>
        </span>
      </button>
      {open ? (
        <EpicChildren
          epic={epic}
          boardChildren={boardChildren}
          flags={flags}
          transport={transport}
          onOpenCard={onOpenCard}
        />
      ) : null}
    </div>
  )
}

/** Легенда ордера из первого эпика: доступные и ждущая Pre-release карточки. */
function OrderLegend({ group, flags }) {
  if (!group) return null
  return (
    <ul className="order-legend">
      {group.children.slice(0, 3).map((child, index) => {
        const lock = lockOf(group.children, index, flags.free)
        return (
          <li key={child.id} className={lock.locked ? 'legend-locked' : undefined}>
            <span className={'order-badge is-static' + (lock.locked ? ' is-locked' : '')} aria-hidden="true">
              {lock.locked ? <i className="i i-lock" /> : index + 1}
            </span>
            <div>
              <strong>{child.id} · {lock.locked ? 'ждёт' : 'доступна'}</strong>
              <span className="legend-note">
                {index === 0 ? 'первая в ордере' : lock.locked ? lock.reason : 'предыдущая в ' + columnOf(group.children[index - 1])}
              </span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** Снимок стека под полосой offline/error: эпики и число детей из последнего ответа. */
function EpicSnapshot({ data }) {
  const epics = groupEpics(data.cards, data.columns)
  return (
    <div className="offline-wrap">
      <div className="offline-snapshot" aria-hidden="true">
        {epics.slice(0, 4).map(({ epic, children }) => (
          <div className="offline-col" key={epic.id}>
            <span className="offline-col-title">{epic.id}</span>
            {Array.from({ length: Math.min(children.length, 4) }, (_, index) => <span className="offline-card" key={index} />)}
          </div>
        ))}
      </div>
      <p className="offline-note">Стек остаётся по последнему снимку доски; изменения недоступны до восстановления связи.</p>
    </div>
  )
}

/**
 * Экран S9 «Стек эпика»: эпики доски со своими детьми, раскрытие по клику,
 * прогресс и переход к карточке ребёнка. onOpenCard - подмена перехода в тестах;
 * без неё экран сам открывает drawer карточки.
 */
export function EpicScreen({ transport, onOpenCard }) {
  const api = useMemo(() => transport ?? createTransport(), [transport])
  const [state, reload] = useEpicBoard(api)
  const [openCardId, setOpenCardId] = useState(null)
  const openCard = onOpenCard ?? setOpenCardId

  const data = state.data ?? state.lastData
  const epics = useMemo(() => (data ? groupEpics(data.cards, data.columns) : []), [data])
  const flags = useMemo(() => columnFlags(data?.columns ?? []), [data])
  const childrenTotal = epics.reduce((sum, group) => sum + group.children.length, 0)
  const viewState = state.status === 'ready' && epics.length === 0 ? { ...state, status: 'empty' } : state

  return (
    <section className="surface-panel epic orch-epic" aria-label="Стек эпика оркестратора">
      <style>{EPIC_CSS}</style>
      <main className="epic-page">
        <div className="epic-spec">
          <div className="epic-copy">
            <span className="eyebrow">S9 · стек эпика</span>
            <h1>Стек эпика</h1>
            <p>Карточка-стопка эпика: слои со смещением, по клику стек раскрывается вниз, дочерние карточки идут по ордеру.</p>
            <OrderLegend group={epics[0]} flags={flags} />
          </div>
          <section className="column epic-column" aria-label="Эпики">
            <div className="col-head">
              <span className="col-name">Эпики</span>
              <span className="count-chip">{epics.length}</span>
              <span className="col-wip">{childrenTotal} детей</span>
              <button data-tip="Перезапросить стек эпиков" className="col-add" type="button" aria-label="Обновить стек" title="Обновить" onClick={reload}>
                <i className="i i-refresh" aria-hidden="true" />
              </button>
            </div>
            <div className="col-body epic-col-body">
              {viewState.status === 'ready' ? (
                <div className="epic-stack">
                  {epics.map(({ epic, children }) => (
                    <EpicCard
                      key={epic.id}
                      epic={epic}
                      boardChildren={children}
                      flags={flags}
                      transport={api}
                      onOpenCard={openCard}
                    />
                  ))}
                </div>
              ) : (
                <div className="orch-states epic-states">
                  <style>{STATES_CSS}</style>
                  <StateView
                    state={viewState}
                    skeleton="list"
                    onRetry={reload}
                    empty={{
                      title: 'Эпиков нет',
                      text: 'На доске нет карточек с детьми: у эпика появится стек, когда у него будет хотя бы одна дочерняя карточка.',
                    }}
                  >
                    {(lastData) => <EpicSnapshot data={lastData} />}
                  </StateView>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>
      {openCardId ? (
        <CardDrawer cardId={openCardId} transport={api} onClose={() => setOpenCardId(null)} onOpenCard={setOpenCardId} />
      ) : null}
    </section>
  )
}

export const path = '/epic'
export const label = 'Стек эпика'
export const Component = EpicScreen

export default { path, label, Component }
