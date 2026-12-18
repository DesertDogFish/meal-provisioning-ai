/**
 * S2 · доска оркестратора: колонки и карточки из роута /board, WIP-счётчики,
 * поиск/фильтр и drawer карточки из роута /card. Данные только с сервера:
 * здесь нет INITIAL_CARDS и нет подмены транспорта.
 *
 * В этом же модуле живут общие экранные примитивы панели (useResource, StateView,
 * formatTime, formatBytes, describeError): их импортирует shell.jsx для остальных
 * вкладок, поэтому доска - единственный владелец логики загрузки и состояний.
 */
import React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { isNotConnected, ToolError } from './transport.js'

export const CARD_TYPES = Object.freeze(['feat', 'bug', 'process', 'ci', 'docs', 'tech'])
export const CARD_STATUSES = Object.freeze(['running', 'suspended', 'blocked', 'waiting', 'done', 'failed'])
export const COMMENT_MAX_LENGTH = 2000

/**
 * Загрузчик экрана: держит последние данные при обновлении, отбрасывает ответ
 * устаревшего запроса и даёт reload() без пересоздания компонента.
 * deps - то, от чего зависит load (load хранится в ref, чтобы не перезапускать эффект).
 */
export function useResource(load, deps) {
  const loadRef = useRef(load)
  loadRef.current = load
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let alive = true
    setState((prev) => ({ status: 'loading', data: prev.data, error: null }))
    Promise.resolve()
      .then(() => loadRef.current())
      .then((data) => { if (alive) setState({ status: 'ready', data, error: null }) })
      .catch((error) => { if (alive) setState({ status: 'error', data: null, error }) })
    return () => { alive = false }
  }, [...deps, revision])

  const reload = useCallback(() => setRevision((value) => value + 1), [])
  return { ...state, reload }
}

/** Короткий заголовок и текст ошибки: ToolError показывает код, остальное - сообщение. */
export function describeError(error) {
  if (isNotConnected(error)) return { title: 'Раздел не подключён', text: error.message }
  if (error instanceof ToolError) return { title: 'Ошибка панели · ' + error.code, text: error.message }
  return { title: 'Ошибка панели', text: String(error?.message ?? error) }
}

/** Дата события локально и коротко: 18.12 14:32. */
export function formatTime(ts) {
  if (!ts) return '—'
  const date = new Date(ts)
  if (Number.isNaN(date.getTime())) return String(ts)
  return date.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/** Размер вложения для человека. */
export function formatBytes(size) {
  const value = Number(size)
  if (!Number.isFinite(value) || value < 0) return '—'
  if (value < 1024) return value + ' Б'
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + ' КБ'
  return (value / (1024 * 1024)).toFixed(1) + ' МБ'
}

/** Одно состояние экрана: загрузка, пустота или ошибка с кнопкой повтора. */
export function StateView({ kind = 'loading', title, text, action = null }) {
  const fallback = { loading: 'Загрузка…', error: 'Не удалось загрузить', empty: 'Пусто' }[kind]
  return (
    <div className={'orch-state orch-state--' + kind} role={kind === 'error' ? 'alert' : 'status'}>
      <span className="orch-state-mark" aria-hidden="true">{kind === 'loading' ? '…' : kind === 'error' ? '!' : '∅'}</span>
      <p className="orch-state-title">{title ?? fallback}</p>
      {text ? <p className="orch-state-text">{text}</p> : null}
      {action}
    </div>
  )
}

/** Совпадает ли карточка с поиском и фильтрами доски. */
function matches(card, filters, search) {
  if (filters.column && card.columnId !== filters.column) return false
  if (filters.type && card.type !== filters.type) return false
  if (filters.status && card.status !== filters.status) return false
  const query = search.trim().toLowerCase()
  if (!query) return true
  const haystack = [card.id, card.title, card.agent ?? '', card.model ?? '', ...(card.tags ?? [])].join(' ').toLowerCase()
  return haystack.includes(query)
}

/** Карточки по колонкам в порядке доски; карточка неизвестной колонки не теряется. */
function groupCards(columns, cards) {
  const groups = columns.map((column) => ({ column, cards: [] }))
  const byId = new Map(groups.map((group) => [group.column.id, group]))
  const orphan = { column: { id: '__orphan', title: 'Без колонки', cards: 0, wipLimit: null }, cards: [] }
  for (const card of cards) {
    const group = byId.get(card.columnId)
    if (group) group.cards.push(card)
    else orphan.cards.push(card)
  }
  if (orphan.cards.length) groups.push(orphan)
  return groups
}

/** Одна колонка: счётчики, WIP-лимит и карточки. */
function BoardColumn({ column, cards, onOpen }) {
  const total = Number.isFinite(column.cards) ? column.cards : cards.length
  const wip = Number.isFinite(column.wipLimit) && column.wipLimit > 0 ? column.wipLimit : null
  const over = wip !== null && total > wip
  return (
    <section className="orch-column" aria-label={column.title}>
      <header className="orch-column-head">
        <h2 className="orch-column-title">{column.title}</h2>
        <span className="orch-count" title="Карточек в колонке">{total}</span>
        {wip !== null ? (
          <span className={'orch-wip' + (over ? ' is-over' : '')} title={over ? 'WIP превышен' : 'WIP-лимит'}>
            {total} / {wip}
          </span>
        ) : null}
        <span className="orch-column-id">{column.id}</span>
      </header>
      <div className="orch-column-body">
        {cards.length
          ? cards.map((card) => <TaskCard key={card.id} card={card} onOpen={onOpen} />)
          : <p className="orch-column-empty">Нет карточек</p>}
      </div>
    </section>
  )
}

/** Карточка доски: id, приоритет, сложность, статус, тип, агент, теги. */
function TaskCard({ card, onOpen }) {
  return (
    <button
      className="orch-card"
      type="button"
      onClick={() => onOpen(card.id)}
      data-type={card.type ?? 'none'}
      data-status={card.status ?? 'waiting'}
      aria-label={card.id + ': ' + card.title}
    >
      <span className="orch-card-top">
        <span className="orch-card-id">{card.id}</span>
        {card.priority ? <span className="orch-badge orch-badge--priority">{card.priority}</span> : null}
        {card.complexity ? <span className="orch-badge">C{card.complexity}</span> : null}
        <span className="orch-status-dot" data-status={card.status ?? 'waiting'} title={'Статус: ' + (card.status ?? 'waiting')} aria-hidden="true" />
      </span>
      <span className="orch-card-title">{card.title}</span>
      <span className="orch-card-meta">
        {card.type ? <span className="orch-type" data-type={card.type}>{card.type}</span> : null}
        {card.agent ? <span className="orch-agent">{card.agent}</span> : null}
        {card.tags?.length ? <span className="orch-tags">{card.tags.slice(0, 3).map((tag) => '#' + tag).join(' ')}</span> : null}
      </span>
    </button>
  )
}

/** Escape закрывает drawer: обработчик в ref, чтобы не переподписываться на каждый рендер. */
function useEscape(handler) {
  const handlerRef = useRef(handler)
  handlerRef.current = handler
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      handlerRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
}

/** Файл -> base64 без колбэков FileReader: байты читаются один раз и кодируются пачками. */
export async function fileToBase64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

/** Распределение {ключ: число} полосами: самая большая строка = 100%. */
export function Distribution({ title, values }) {
  const entries = Object.entries(values ?? {}).sort(([, a], [, b]) => b - a)
  const max = entries.reduce((top, [, count]) => Math.max(top, count), 0)
  return (
    <section className="orch-metric-block" aria-label={title}>
      <h2 className="orch-section-title">{title}</h2>
      {entries.length === 0 ? <p className="orch-muted">Нет данных за окно</p> : (
        <dl className="orch-bars">
          {entries.map(([key, count]) => (
            <div className="orch-bar-row" key={key}>
              <dt className="orch-bar-label" title={key}>{key}</dt>
              <dd className="orch-bar-track"><span className="orch-bar-fill" style={{ '--orch-bar': (max ? Math.round(count / max * 100) : 0) + '%' }} /></dd>
              <dd className="orch-bar-value">{count}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}

/**
 * Доска целиком: загрузка роута /board, фильтры в панели инструментов и drawer.
 * search/onSearch - общий поиск шапки; без onSearch доска работает с пустым запросом.
 */
export function BoardView({ transport, search = '', onSearch }) {
  const [filters, setFilters] = useState({ column: '', type: '', status: '' })
  const [openId, setOpenId] = useState(null)
  const board = useResource(() => transport.board(), [transport])

  const columns = board.data?.columns ?? []
  const cards = board.data?.cards ?? []
  const visible = useMemo(() => cards.filter((card) => matches(card, filters, search)), [cards, filters, search])
  const groups = useMemo(() => groupCards(columns, visible), [columns, visible])
  const activeFilters = filters.column !== '' || filters.type !== '' || filters.status !== '' || search.trim() !== ''
  const setFilter = (name) => (event) => setFilters((prev) => ({ ...prev, [name]: event.target.value }))
  const clearFilters = () => {
    setFilters({ column: '', type: '', status: '' })
    onSearch?.('')
  }

  if (board.status === 'loading' && !board.data) {
    return <StateView kind="loading" title="Загружаем доску…" text="GET /api/orchestrator/board" />
  }
  if (board.status === 'error') {
    const { title, text } = describeError(board.error)
    return <StateView kind="error" title={title} text={text} action={<button className="orch-btn" type="button" onClick={board.reload}>Повторить</button>} />
  }
  if (cards.length === 0) {
    return (
      <section className="orch-surface" aria-label="Доска оркестратора">
        <StateView kind="empty" title="На доске нет карточек" text="Карточка появится здесь, как только оркестратор создаст её в store." action={<button className="orch-btn" type="button" onClick={board.reload}>Обновить</button>} />
      </section>
    )
  }

  return (
    <section className="orch-surface orch-board" aria-label="Доска оркестратора" aria-busy={board.status === 'loading'}>
      <div className="orch-toolbar">
        <div className="orch-toolbar-group">
          <label className="orch-field">
            <span className="orch-field-label">Колонка</span>
            <select className="orch-select" value={filters.column} onChange={setFilter('column')}>
              <option value="">Все</option>
              {columns.map((column) => <option key={column.id} value={column.id}>{column.title}</option>)}
            </select>
          </label>
          <label className="orch-field">
            <span className="orch-field-label">Тип</span>
            <select className="orch-select" value={filters.type} onChange={setFilter('type')}>
              <option value="">Все</option>
              {CARD_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </label>
          <label className="orch-field">
            <span className="orch-field-label">Статус</span>
            <select className="orch-select" value={filters.status} onChange={setFilter('status')}>
              <option value="">Любой</option>
              {CARD_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </label>
        </div>
        <div className="orch-toolbar-group">
          {activeFilters ? <button className="orch-btn orch-btn--ghost" type="button" onClick={clearFilters}>Сбросить</button> : null}
          <span className="orch-toolbar-count" aria-live="polite">{visible.length} из {cards.length}</span>
          <button className="orch-btn" type="button" onClick={board.reload} disabled={board.status === 'loading'}>
            {board.status === 'loading' ? 'Обновляется…' : 'Обновить'}
          </button>
        </div>
      </div>

      {activeFilters && search.trim() ? (
        <div className="orch-filter-chips" aria-label="Активный поиск">
          <span className="orch-chip">Поиск: {search}<button type="button" className="orch-chip-x" onClick={() => onSearch?.('')} aria-label="Очистить поиск">×</button></span>
        </div>
      ) : null}

      <div className="orch-board-viewport">
        {groups.map((group) => (
          <BoardColumn key={group.column.id} column={group.column} cards={group.cards} onOpen={setOpenId} />
        ))}
      </div>

      {openId ? (
        <CardDrawer
          key={openId}
          transport={transport}
          cardId={openId}
          columns={columns}
          onOpenCard={setOpenId}
          onClose={() => setOpenId(null)}
          onChanged={board.reload}
        />
      ) : null}
    </section>
  )
}

/** Drawer карточки: фон затемняется, карточка читает роут /card и повторяет его после действий. */
function CardDrawer({ transport, cardId, columns, onOpenCard, onClose, onChanged }) {
  const [revision, setRevision] = useState(0)
  const card = useResource(() => transport.card(cardId), [transport, cardId, revision])
  const refresh = useCallback(() => setRevision((value) => value + 1), [])
  const headingRef = useRef(null)
  useEscape(onClose)

  useEffect(() => {
    headingRef.current?.focus?.()
  }, [cardId])

  return (
    <div className="orch-drawer-layer" role="presentation" onMouseDown={onClose}>
      <aside
        className="orch-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={'Карточка ' + cardId}
        aria-busy={card.status === 'loading'}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="orch-drawer-head">
          <span className="orch-card-id">{cardId}</span>
          <button className="orch-icon-btn" type="button" onClick={onClose} aria-label="Закрыть карточку">×</button>
        </header>
        <div className="orch-drawer-body">
          {card.status === 'loading' && !card.data ? <StateView kind="loading" title="Загружаем карточку…" /> : null}
          {card.status === 'error' ? (
            <StateView
              kind="error"
              {...describeError(card.error)}
              action={<button className="orch-btn" type="button" onClick={card.reload}>Повторить</button>}
            />
          ) : null}
          {card.data ? (
            <CardDetails
              transport={transport}
              card={card.data}
              columns={columns}
              headingRef={headingRef}
              onChanged={onChanged}
              onRefresh={refresh}
              onOpenCard={onOpenCard}
            />
          ) : null}
        </div>
      </aside>
    </div>
  )
}

/** Карточка из роута /card: поля, действия, флоу, комментарии, вложения и события. */
function CardDetails({ transport, card, columns, headingRef, onChanged, onRefresh, onOpenCard }) {
  const [target, setTarget] = useState('')
  const [doneConfirmed, setDoneConfirmed] = useState(false)
  const [commentText, setCommentText] = useState('')
  const [busy, setBusy] = useState('')
  const [actionError, setActionError] = useState(null)

  const run = async (key, action) => {
    setBusy(key)
    setActionError(null)
    try {
      await action()
      onRefresh()
      onChanged?.()
    } catch (error) {
      setActionError(error)
    } finally {
      setBusy('')
    }
  }

  const targetColumn = columns.find((column) => column.id === target)
  const targetDone = targetColumn !== undefined && targetColumn.title.trim().toLowerCase() === 'done'
  const moveDisabled = !target || Boolean(busy) || (targetDone && !doneConfirmed)
  const flow = card.flow ?? null
  const actionProblem = actionError ? describeError(actionError) : null

  return (
    <>
      <div className="orch-drawer-title-row">
        <h2 className="orch-drawer-title" ref={headingRef} tabIndex={-1}>{card.title}</h2>
        <span className="orch-status" data-status={card.status}>{card.status}</span>
      </div>

      {actionProblem ? <p className="orch-alert" role="alert">{actionProblem.title}: {actionProblem.text}</p> : null}

      <section className="orch-section" aria-label="Действия">
        <div className="orch-move">
          <label className="orch-field">
            <span className="orch-field-label">Колонка</span>
            <select className="orch-select" value={target} onChange={(event) => { setTarget(event.target.value); setDoneConfirmed(false) }}>
              <option value="">Куда перенести…</option>
              {columns.filter((column) => column.id !== card.columnId).map((column) => (
                <option key={column.id} value={column.id}>{column.title}</option>
              ))}
            </select>
          </label>
          <button
            className="orch-btn orch-btn--primary"
            type="button"
            disabled={moveDisabled}
            onClick={() => run('move', async () => {
              await transport.move({ id: card.id, columnId: target, ...(targetDone ? { confirm: true } : {}) })
              setTarget('')
              setDoneConfirmed(false)
            })}
          >
            {busy === 'move' ? 'Переношу…' : 'Перенести'}
          </button>
        </div>
        {targetDone ? (
          <label className="orch-check">
            <input type="checkbox" checked={doneConfirmed} onChange={(event) => setDoneConfirmed(event.target.checked)} />
            Подтвердить перенос в Done
          </label>
        ) : null}
      </section>

      <section className="orch-section" aria-label="Поля карточки">
        <h3 className="orch-section-title">Поля</h3>
        <dl className="orch-meta">
          <div><dt>Колонка</dt><dd>{card.column ?? card.columnId}</dd></div>
          <div><dt>Статус</dt><dd>{card.status}{card.statusReason ? ' · ' + card.statusReason : ''}</dd></div>
          <div><dt>Тип</dt><dd>{card.type ?? '—'}</dd></div>
          <div><dt>Приоритет</dt><dd>{card.priority ?? '—'}</dd></div>
          <div><dt>Сложность</dt><dd>{card.complexity ? 'C' + card.complexity : '—'}</dd></div>
          <div><dt>Агент</dt><dd>{card.agent ?? '—'}{card.model ? ' · ' + card.model : ''}</dd></div>
          <div><dt>Релиз</dt><dd>{card.release ?? '—'}</dd></div>
          <div><dt>Эпик</dt><dd>{card.parent ?? '—'}</dd></div>
          <div><dt>Создана</dt><dd>{formatTime(card.createdAt)}</dd></div>
          <div><dt>Обновлена</dt><dd>{formatTime(card.updatedAt)}</dd></div>
        </dl>
        {card.tags?.length ? <p className="orch-tags orch-tags--drawer">{card.tags.map((tag) => '#' + tag).join(' ')}</p> : null}
      </section>

      {card.note ? (
        <section className="orch-section" aria-label="Описание">
          <h3 className="orch-section-title">Описание</h3>
          <p className="orch-note">{card.note}</p>
        </section>
      ) : null}

      {flow ? (
        <section className="orch-section" aria-label="Этап флоу">
          <h3 className="orch-section-title">Этап флоу</h3>
          <p className="orch-flow-line">
            <span className="orch-badge orch-badge--flow">{flow.stage}</span>
            {flow.owner ? <span className="orch-muted">решение за владельцем</span> : <span className="orch-muted">переходы этапа</span>}
          </p>
          <div className="orch-actions">
            {(flow.transitions ?? []).map((event) => flow.owner ? (
              <span className="orch-flow-group" key={event}>
                <button className="orch-btn orch-btn--small" type="button" disabled={Boolean(busy)} onClick={() => run('flow:' + event + ':yes', () => transport.flowEvent({ card: card.id, event, decision: true }))}>{event} · принять</button>
                <button className="orch-btn orch-btn--small orch-btn--danger" type="button" disabled={Boolean(busy)} onClick={() => run('flow:' + event + ':no', () => transport.flowEvent({ card: card.id, event, decision: false }))}>{event} · вернуть</button>
              </span>
            ) : (
              <button className="orch-btn orch-btn--small" key={event} type="button" disabled={Boolean(busy)} onClick={() => run('flow:' + event, () => transport.flowEvent({ card: card.id, event }))}>{event}</button>
            ))}
          </div>
        </section>
      ) : null}

      {card.children?.length ? (
        <section className="orch-section" aria-label="Дочерние карточки">
          <h3 className="orch-section-title">Дочерние карточки <span className="orch-count">{card.children.length}</span></h3>
          <div className="orch-chip-row">
            {card.children.map((child) => (
              <button className="orch-chip orch-chip--button" type="button" key={child.id} onClick={() => onOpenCard(child.id)}>{child.id} · {child.title}</button>
            ))}
          </div>
        </section>
      ) : null}

      <section className="orch-section" aria-label="Комментарии">
        <h3 className="orch-section-title">Комментарии <span className="orch-count">{card.comments?.length ?? 0}</span></h3>
        {card.comments?.length ? (
          <ul className="orch-comments">
            {card.comments.map((comment) => {
              const acks = comment.acks ?? []
              const acked = acks.some((ack) => ack.agent === 'user')
              return (
                <li className="orch-comment" key={comment.id}>
                  <div className="orch-comment-head">
                    <span className="orch-comment-author">{comment.author}</span>
                    <span className="orch-muted">{formatTime(comment.createdAt)}</span>
                    {comment.requiresAck ? (acked
                      ? <span className="orch-badge orch-badge--ok">прочитано</span>
                      : <button className="orch-btn orch-btn--small" type="button" disabled={Boolean(busy)} onClick={() => run('ack:' + comment.id, () => transport.ack(card.id, comment.id))}>Подтвердить</button>) : null}
                  </div>
                  <p className="orch-comment-text">{comment.text}</p>
                  {acks.length ? <p className="orch-muted">Прочитали: {acks.map((ack) => ack.agent).join(', ')}</p> : null}
                </li>
              )
            })}
          </ul>
        ) : <p className="orch-muted">Комментариев нет</p>}
        <form
          className="orch-composer"
          onSubmit={(event) => {
            event.preventDefault()
            const text = commentText.trim()
            if (!text) return
            run('comment', async () => {
              await transport.comment(card.id, text)
              setCommentText('')
            })
          }}
        >
          <textarea
            className="orch-textarea"
            value={commentText}
            onChange={(event) => setCommentText(event.target.value)}
            maxLength={COMMENT_MAX_LENGTH}
            rows={3}
            placeholder="Комментарий…"
            aria-label="Новый комментарий"
          />
          <div className="orch-composer-foot">
            <span className="orch-muted">{commentText.length} / {COMMENT_MAX_LENGTH}</span>
            <button className="orch-btn orch-btn--primary" type="submit" disabled={Boolean(busy) || !commentText.trim()}>Отправить</button>
          </div>
        </form>
      </section>

      <section className="orch-section" aria-label="Вложения">
        <h3 className="orch-section-title">Вложения <span className="orch-count">{card.attachments?.length ?? 0}</span></h3>
        {card.attachments?.length ? (
          <ul className="orch-attachments">
            {card.attachments.map((attachment) => (
              <li className="orch-attachment" key={attachment.id}>
                <a className="orch-attachment-name" href={attachment.url} target="_blank" rel="noreferrer">{attachment.name}</a>
                <span className="orch-muted">{formatBytes(attachment.size)}</span>
                <button className="orch-icon-btn" type="button" disabled={Boolean(busy)} onClick={() => run('detach:' + attachment.id, () => transport.detach(card.id, attachment.id))} aria-label={'Удалить вложение ' + attachment.name}>×</button>
              </li>
            ))}
          </ul>
        ) : <p className="orch-muted">Вложений нет</p>}
        <label className="orch-btn orch-btn--small orch-attach-label">
          Прикрепить файл
          <input
            className="orch-visually-hidden"
            type="file"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (!file) return
              run('attach', async () => {
                const dataBase64 = await fileToBase64(file)
                await transport.attach({ id: card.id, name: file.name, dataBase64 })
              })
            }}
          />
        </label>
      </section>

      <section className="orch-section" aria-label="События карточки">
        <h3 className="orch-section-title">События <span className="orch-count">{card.events?.length ?? 0}</span></h3>
        {card.events?.length ? (
          <ol className="orch-events">
            {card.events.map((event) => (
              <li className="orch-event" key={event.id}>
                <span className="orch-mono">{formatTime(event.ts)}</span>
                <span className="orch-badge">{event.kind}</span>
                <span>{event.agent ?? event.actor ?? 'система'}</span>
                {event.reason ? <span className="orch-muted">· {event.reason}</span> : null}
              </li>
            ))}
          </ol>
        ) : <p className="orch-muted">Событий нет</p>}
      </section>
    </>
  )
}
