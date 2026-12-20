/**
 * S3 · Drawer карточки: полное чтение и правка карточки поверх доски.
 * Порт страницы 03-card-drawer макета provisions/orchestrator-panel-app: мета-блок,
 * табы Описание/Комментарии/История/Вложения/Замеры, низ Вернуть/Принять.
 *
 * Данные - реальный транспорт панели (../transport.js): card, change, comment, ack,
 * attach, detach, flow/event. Инструмент без роута показывает честное «не подключено»,
 * а не выдуманные данные. Стили - ../styles/drawer.css, скоупятся корнем .orch-card-drawer.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { trapTabKey } from '../focus.js'
import DRAWER_CSS from '../styles/drawer-css.js'
import EPIC_CSS from '../styles/epic-css.js'
import { createTransport, isNotConnected, notConnected } from '../transport.js'
import { readUiPrefs, updateUiPrefs } from '../ui-prefs.js'
import { STATUS_LABELS, StatusMark, statusConfirmText, statusPatch } from './status-toggle.jsx'

/** Разделы карточки: порядок и подписи - S3 макета плюс «Бриф» и «Замеры». */
export const CARD_TABS = Object.freeze([
  { id: 'description', label: 'Описание' },
  { id: 'comments', label: 'Комментарии' },
  { id: 'brief', label: 'Бриф' },
  { id: 'history', label: 'История' },
  { id: 'attachments', label: 'Вложения' },
  { id: 'measures', label: 'Замеры' },
])

/** Кто действует от имени панели: владелец (host: createCardTools({ actor: 'user' })). */
const ACTOR = 'user'
const COMMENT_MAX = 2000
const ATTACHMENT_LIMIT = Object.freeze({ files: 10, bytes: 5 * 1024 * 1024 })
const ATTACHMENT_MIME = Object.freeze(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
const EMPTY_ATTACHMENTS_STATE = 'attachments-empty'

const EVENT_ICONS = Object.freeze({
  card_created: 'i-plus',
  card_updated: 'i-arrow-right',
  order_changed: 'i-layers',
  comment_added: 'i-message',
  comment_ack: 'i-check',
  status_change: 'i-clock',
  manual_move: 'i-arrow-right',
  flow_transition: 'i-arrow-right',
  settings_change: 'i-sliders',
  attachment_added: 'i-upload',
})

const MARKDOWN_WRAPS = Object.freeze({
  bold: ['**', '**', 'текст'],
  italic: ['_', '_', 'текст'],
  code: ['\u0060', '\u0060', 'код'],
  link: ['[', '](https://)', 'ссылка'],
})

/** Инициалы аватара: «coder-1m» -> «C1», одно слово - первые две буквы. */
function initials(name) {
  const parts = String(name ?? '').split(/[-_\s]+/).filter(Boolean)
  if (!parts.length) return '?'
  if (parts.length > 1) return (parts[0][0] + parts[1][0]).toUpperCase()
  return parts[0].slice(0, 2).toUpperCase()
}

/** «41 мин назад» из ISO-времени; старше недели - дата. */
function formatRelative(iso, now = Date.now()) {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return String(iso ?? '')
  const minutes = Math.max(0, Math.round((now - time) / 60000))
  if (minutes < 1) return 'только что'
  if (minutes < 60) return minutes + ' мин назад'
  const hours = Math.round(minutes / 60)
  if (hours < 24) return hours + ' ч назад'
  const days = Math.round(hours / 24)
  if (days < 7) return days + ' дн назад'
  return new Date(time).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

/** Время события в ленте: часы и минуты. */
function formatClock(iso) {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return String(iso ?? '')
  return new Date(time).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}

/** Дата и время замера: «19.12, 14:05». */
function formatDateTime(iso) {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return String(iso ?? '')
  return new Date(time).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/** Длительность этапа в секундах -> «45 с» или «12,5 мин». */
function formatStageSeconds(sec) {
  const value = Number(sec)
  if (!Number.isFinite(value) || value <= 0) return '—'
  if (value < 60) return Math.round(value) + ' с'
  return String(Math.round((value / 60) * 10) / 10).replace('.', ',') + ' мин'
}

/** Размер файла вложения: КБ или МБ. */
function formatSize(bytes) {
  if (!Number.isFinite(bytes)) return ''
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',') + ' МБ'
  return Math.max(1, Math.round(bytes / 1024)) + ' КБ'
}

/** Тон строки истории по виду события - как в макете: ok, accent, warn. */
function eventTone(kind) {
  if (kind === 'flow_transition' || kind === 'manual_move' || kind === 'card_created') return 't-accent'
  if (kind === 'comment_ack') return 't-ok'
  if (kind === 'status_change') return 't-warn'
  return ''
}

/** Мини-разметка текста без dangerouslySetInnerHTML: \`код\` и **жирный**. */
function inlineParts(text) {
  return String(text ?? '')
    .split(/(\u0060[^\u0060]+\u0060|\*\*[^*]+\*\*)/g)
    .filter(Boolean)
    .map((part, index) => {
      if (part.startsWith('\u0060') && part.endsWith('\u0060')) return <span className="code" key={index}>{part.slice(1, -1)}</span>
      if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>
      return part
    })
}

/** Чем не подходит файл вложения: null - подходит. */
function fileProblem(file, count) {
  if (count >= ATTACHMENT_LIMIT.files) return 'Не больше ' + ATTACHMENT_LIMIT.files + ' файлов на карточку'
  if (!ATTACHMENT_MIME.includes(file.type)) return 'Только картинки: PNG, JPG, WEBP или GIF'
  if (file.size > ATTACHMENT_LIMIT.bytes) return 'Файл больше 5 МБ'
  return null
}

/** Файл в base64 без префикса data-url - контракт роута attach. */
function readFileBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Не удалось прочитать файл «' + file.name + '»'))
    reader.onload = () => {
      const data = String(reader.result ?? '')
      const comma = data.indexOf(',')
      resolve(comma >= 0 ? data.slice(comma + 1) : data)
    }
    reader.readAsDataURL(file)
  })
}

/** Действие с состоянием: pending на время, ошибка - в notice, наружу не throw. */
function useAction() {
  const [state, setState] = useState({ pending: false, error: null })
  const run = useCallback(async (task) => {
    setState({ pending: true, error: null })
    try {
      const value = await task()
      setState({ pending: false, error: null })
      return value
    } catch (error) {
      setState({ pending: false, error })
      return null
    }
  }, [])
  return { pending: state.pending, error: state.error, run }
}

/** Загрузка карточки транспортом: card(id), перезагрузка после мутаций. */
function useCard(cardId, transport) {
  const [state, setState] = useState({ status: 'loading', card: null, error: null })
  const request = useRef(0)

  useEffect(() => {
    setState({ status: 'loading', card: null, error: null })
  }, [cardId])

  const reload = useCallback(async () => {
    const token = ++request.current
    setState((prev) => ({ status: prev.card ? 'ready' : 'loading', card: prev.card, error: null }))
    try {
      const card = await transport.card(cardId)
      if (token === request.current) setState({ status: 'ready', card, error: null })
    } catch (error) {
      if (token === request.current) setState((prev) => ({ status: prev.card ? 'ready' : 'error', card: prev.card, error }))
    }
  }, [cardId, transport])

  useEffect(() => {
    void reload()
    return () => { request.current += 1 }
  }, [reload])

  return { ...state, reload }
}

/** Ошибка действия: «не подключено» - спокойная заметка, остальное - ошибка с повтором. */
function ActionNotice({ error, message, onRetry }) {
  if (!error && !message) return null
  const connected = error ? !isNotConnected(error) : true
  return (
    <div className={'notice' + (connected ? ' notice--danger' : '')} role="alert">
      <i className={'i ' + (connected ? 'i-alert' : 'i-lock')} aria-hidden="true" />
      <span>{error ? error.message : message}</span>
      {connected && onRetry ? <button data-tip="Повторить запрос карточки" className="btn btn-secondary btn-sm" type="button" onClick={onRetry}>Повторить</button> : null}
    </div>
  )
}

/** Честное состояние инструмента, у которого нет роута панели. */
function NotConnected({ tool }) {
  return (
    <div className="notice" role="status">
      <i className="i i-lock" aria-hidden="true" />
      <span>{notConnected(tool).message}</span>
    </div>
  )
}

function MetaItem({ label, value }) {
  return (
    <div className="meta-item">
      <span className="meta-label">{label}</span>
      <span className="meta-value">{value}</span>
    </div>
  )
}

/** Идентификатор карточки в мете: кнопка маршрута, если переход передан панелью. */
function CardLink({ id, onOpenCard, children }) {
  if (!onOpenCard) return <span className="link">{children}</span>
  return <button data-tip={'Открыть карточку ' + id} className="link" type="button" onClick={() => onOpenCard(id)}>{children}</button>
}

/** Мета-блок шапки: только поля, которые реально отдал транспорт карточки. */
function MetaBlock({ card, onOpenCard }) {
  return (
    <div className="drawer-meta">
      {card.agent ? (
        <div className="meta-item">
          <span className="meta-label">Агент</span>
          <span className="meta-value meta-value--stack">
            <span className="agent-identity">
              <span className="av-ring" aria-hidden="true"><span className="av">{initials(card.agent)}</span></span>
              <span className="truncate">{card.agent}</span>
            </span>
            {card.status ? <span className="agent-live">{STATUS_LABELS[card.status] ?? card.status}</span> : null}
          </span>
        </div>
      ) : null}
      {card.model ? <MetaItem label="Модель" value={card.model} /> : null}
      {card.release ? <MetaItem label="Релиз" value={<span className="mono">{card.release}</span>} /> : null}
      {card.parent ? (
        <MetaItem label="Родитель" value={<CardLink id={card.parent} onOpenCard={onOpenCard}><span className="mono">{card.parent}</span></CardLink>} />
      ) : null}
      {card.prev ? (
        <MetaItem label="Соседние" value={(
          <span className="nav-pair">
            <CardLink id={card.prev} onOpenCard={onOpenCard}>
              <i className="i i-arrow-left" aria-hidden="true" />
              <span className="mono">{card.prev}</span>
            </CardLink>
          </span>
        )} />
      ) : null}
      {card.tags?.length ? (
        <div className="meta-tags">
          <span className="meta-label">Теги</span>
          {card.tags.map((tag) => <span className="tag" key={tag}>{tag}</span>)}
        </div>
      ) : null}
    </div>
  )
}

/** Шапка drawer: закрытие, идентичность карточки, мета и табы. */
function DrawerHead({ card, cardId, tab, dirty, onTab, onClose, onStatusToggle }) {
  const counts = {
    comments: card?.comments?.length ?? 0,
    attachments: card?.attachments?.length ?? 0,
  }
  const onTabKeyDown = (event) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const index = CARD_TABS.findIndex((item) => item.id === tab)
    const next = CARD_TABS[(index + step + CARD_TABS.length) % CARD_TABS.length]
    onTab(next.id)
    document.getElementById('drawer-tab-' + next.id)?.focus()
  }

  return (
    <div className="drawer-head">
      <button data-tip={dirty ? 'Закрыть с подтверждением: есть несохранённые правки' : 'Закрыть карточку и вернуться на доску'}
        className="btn-icon drawer-close"
        type="button"
        aria-label="Закрыть карточку"
        title={dirty ? 'Есть несохранённые правки — при закрытии спросит подтверждение' : 'Закрыть карточку'}
        onClick={onClose}
      >
        <i className="i i-x" aria-hidden="true" />
      </button>

      <div className="drawer-top">
        <span className="drawer-id">{card?.id ?? cardId}</span>
        {card?.type ? <span className="type-chip" data-type={card.type}>{card.type}</span> : null}
        {card?.priority ? <span className="crit"><i className="crit-dot" data-priority={card.priority} aria-hidden="true" />{card.priority}</span> : null}
        {card?.complexity ? <span className="c-badge">C{card.complexity}</span> : null}
        {card?.status ? (
          <StatusMark
            status={card.status}
            statusReason={card.statusReason}
            iconClass="status-i--lg"
            onToggle={onStatusToggle}
          />
        ) : null}
      </div>

      <h1 className="drawer-title" id="drawer-title">{card?.title ?? 'Загрузка карточки…'}</h1>
      {card ? <MetaBlock card={card} /> : null}

      <nav className="drawer-tabs" role="tablist" aria-label="Разделы карточки">
        {CARD_TABS.map((item) => (
          <button data-tip={'Раздел карточки: ' + item.label}
            key={item.id}
            id={'drawer-tab-' + item.id}
            className="drawer-tab"
            type="button"
            role="tab"
            data-tab={item.id}
            aria-selected={tab === item.id}
            aria-controls={'drawer-pane-' + item.id}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => onTab(item.id)}
            onKeyDown={onTabKeyDown}
          >
            {item.label}
            {item.id === 'description' && dirty ? <span className="tab-dirty" role="img" aria-label="Есть несохранённые правки" /> : null}
            {counts[item.id] ? <span className="tab-count">{counts[item.id]}</span> : null}
          </button>
        ))}
      </nav>
    </div>
  )
}

function DescriptionPane({ draft, dirty, pending, error, onDraft, onSave, onReset, extras }) {
  const areaRef = useRef(null)
  const pendingSelection = useRef(null)

  // Каретка возвращается после render'а: вставка markdown меняет draft, а не DOM напрямую.
  useEffect(() => {
    const selection = pendingSelection.current
    if (!selection || !areaRef.current) return
    areaRef.current.focus()
    areaRef.current.setSelectionRange(selection[0], selection[1])
    pendingSelection.current = null
  })

  const applyWrap = (kind) => {
    const area = areaRef.current
    if (!area) return
    const [before, after, fallback] = MARKDOWN_WRAPS[kind]
    const start = area.selectionStart
    const end = area.selectionEnd
    const text = draft.slice(start, end) || fallback
    onDraft(draft.slice(0, start) + before + text + after + draft.slice(end))
    pendingSelection.current = [start + before.length, start + before.length + text.length]
  }

  const applyList = () => {
    const area = areaRef.current
    if (!area) return
    const start = area.selectionStart
    const end = area.selectionEnd
    const lineStart = draft.lastIndexOf('\n', start - 1) + 1
    const prefixed = draft.slice(lineStart, end).split('\n').map((line) => '- ' + line).join('\n')
    onDraft(draft.slice(0, lineStart) + prefixed + draft.slice(end))
    pendingSelection.current = [lineStart + prefixed.length, lineStart + prefixed.length]
  }

  return (
    <section
      className="drawer-pane pane-description"
      id="drawer-pane-description"
      role="tabpanel"
      aria-labelledby="drawer-tab-description"
      aria-label="Описание"
    >
      <div className="md-editor">
        <div className="md-toolbar" role="toolbar" aria-label="Форматирование Markdown">
          <button data-tip="Жирный текст" className="md-btn" type="button" aria-label="Жирный" onClick={() => applyWrap('bold')}>B</button>
          <button data-tip="Курсив" className="md-btn" type="button" aria-label="Курсив" onClick={() => applyWrap('italic')}>I</button>
          <button data-tip="Код" className="md-btn" type="button" aria-label="Код" onClick={() => applyWrap('code')}>{'</>'}</button>
          <button data-tip="Список" className="md-btn" type="button" aria-label="Список" onClick={applyList}><i className="i i-journal" aria-hidden="true" /></button>
          <button data-tip="Ссылка" className="md-btn" type="button" aria-label="Ссылка" onClick={() => applyWrap('link')}><i className="i i-link" aria-hidden="true" /></button>
          <span className="md-hint">Markdown · {draft.split('\n').length} строк</span>
          <button data-tip="Вернуть текст описания к сохранённому" className="md-reset" type="button" onClick={onReset} disabled={!dirty}>
            <i className="i i-refresh" aria-hidden="true" />Сбросить
          </button>
          <button data-tip="Сохранить описание в карточку" className="btn btn-primary btn-sm md-save" type="button" onClick={onSave} disabled={!dirty || pending}>
            <i className="i i-check" aria-hidden="true" />Сохранить описание
          </button>
        </div>
        <textarea
          ref={areaRef}
          className="md-area"
          aria-label="Описание карточки"
          spellCheck={false}
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
        />
      </div>
      <div className="save-row">
        <span className={'save-state' + (dirty ? ' is-dirty' : '')}>
          <i className={'i ' + (dirty ? 'i-alert' : 'i-check')} aria-hidden="true" />
          {dirty ? 'Не сохранено · есть изменения' : 'Сохранено'}
        </span>
      </div>
      <ActionNotice error={error} />
      {extras}
    </section>
  )
}

/** Комментарий с подтверждением прочтения, если оно обязательно. */
function CommentItem({ cardId, comment, transport, onReload }) {
  const { pending, error, run } = useAction()
  const acks = comment.acks ?? []
  const acked = acks.some((ack) => ack.agent === ACTOR)
  const confirmAck = () => run(async () => {
    await transport.ack(cardId, comment.id)
    onReload()
  })

  return (
    <article className="comment">
      <span className={'av' + (comment.source === 'human' ? ' av--accent' : '')} aria-hidden="true">{initials(comment.author)}</span>
      <div className="comment-body">
        <div className="comment-head">
          <span className="comment-author">{comment.author}</span>
          <span className="comment-time">{formatRelative(comment.createdAt)}</span>
          {comment.requiresAck ? <span className="comment-required">обязательный к прочтению</span> : null}
          {comment.requiresAck ? <span className="comment-read">прочитано {acks.length}</span> : null}
        </div>
        <p className="comment-text">{inlineParts(comment.text)}</p>
        {comment.requiresAck && acked ? (
          <span className="comment-acked"><i className="i i-check" aria-hidden="true" />Прочтение подтверждено</span>
        ) : null}
        {comment.requiresAck && !acked ? (
          <button data-tip="Отметить комментарий прочитанным" className="btn btn-secondary btn-sm ack-btn" type="button" disabled={pending} onClick={confirmAck}>
            <i className="i i-check" aria-hidden="true" />Подтвердить прочтение
          </button>
        ) : null}
        <ActionNotice error={error} />
      </div>
    </article>
  )
}

function CommentsPane({ card, transport, onReload }) {
  const [text, setText] = useState('')
  const { pending, error, run } = useAction()
  const comments = card.comments ?? []
  const send = () => run(async () => {
    await transport.comment(card.id, text.trim())
    setText('')
    onReload()
  })

  return (
    <section
      className="drawer-pane pane-comments"
      id="drawer-pane-comments"
      role="tabpanel"
      aria-labelledby="drawer-tab-comments"
      aria-label="Комментарии"
    >
      <div className="comment-list">
        {comments.length
          ? comments.map((comment) => (
            <CommentItem key={comment.id} cardId={card.id} comment={comment} transport={transport} onReload={onReload} />
          ))
          : <p className="empty-note">Комментариев пока нет.</p>}
      </div>
      <div className="composer">
        <label className="composer-label" htmlFor="comment-new">Новый комментарий</label>
        <textarea
          className="composer-area"
          id="comment-new"
          placeholder="Написать комментарий…"
          maxLength={COMMENT_MAX}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <div className="composer-row">
          <label className="switch" data-tip="Флаг «требует прочтения»: роут панели его пока не принимает" title="Роут комментария панели пока не принимает флаг «требует прочтения»">
            <input type="checkbox" disabled />
            <span className="switch-track" />
            <span>Требует прочтения</span>
          </label>
          <span className={'composer-count' + (text.length >= COMMENT_MAX ? ' is-over' : '')}>{text.length}/{COMMENT_MAX}</span>
          <button data-tip="Отправить комментарий (Ctrl+Enter)" className="btn btn-secondary btn-sm" type="button" disabled={!text.trim() || pending} onClick={send}>Отправить</button>
        </div>
      </div>
      <ActionNotice error={error} />
    </section>
  )
}

function EventRow({ event }) {
  return (
    <li className={'timeline-item ' + eventTone(event.kind)} data-kind={event.kind} data-event-id={event.id}>
      <span className="timeline-icon" aria-hidden="true"><i className={'i ' + (EVENT_ICONS[event.kind] ?? 'i-clock')} /></span>
      <div className="timeline-body">
        <p className="timeline-text">
          <span className="card-event-chip" data-kind={event.kind}>{event.kind}</span>
          {event.reason ? <span className="card-event-payload">{event.reason}</span> : null}
        </p>
        <span className="timeline-time">
          <time dateTime={event.ts}>{formatClock(event.ts)}</time>
          {' · '}{event.agent ?? event.actor}
        </span>
      </div>
    </li>
  )
}

function HistoryPane({ card }) {
  const events = card.events ?? []
  return (
    <section
      className="drawer-pane pane-history"
      id="drawer-pane-history"
      role="tabpanel"
      aria-labelledby="drawer-tab-history"
      aria-label="История"
    >
      {events.length ? (
        <>
          <p className="history-hint"><i className="i i-clock" aria-hidden="true" />Показаны последние {events.length} событий карточки</p>
          <ol className="timeline" aria-label="Лента событий">
            {events.map((event) => <EventRow key={event.id} event={event} />)}
          </ol>
        </>
      ) : <p className="empty-note">Событий по карточке ещё нет.</p>}
    </section>
  )
}

/**
 * Строка брифа из ответа роута. Контракт brief_show/brief_list бандла
 * (k5807): { version, text, hash, agent, createdAt }.
 */
function briefRow(raw) {
  if (!raw || typeof raw !== 'object') return null
  const text = typeof raw.text === 'string' ? raw.text : ''
  if (!text) return null
  return {
    version: raw.version ?? 1,
    text,
    hash: raw.hash ?? '',
    agent: raw.agent ?? '',
    createdAt: raw.createdAt ?? '',
  }
}

/** Версии по убыванию: номер может прийти и числом, и строкой. */
const byVersionDesc = (a, b) => String(b.version).localeCompare(String(a.version), undefined, { numeric: true })

/** Ответ GET /card/brief: обёртка brief или сам результат инструмента. */
function briefCurrent(raw) {
  return briefRow(raw?.brief ?? raw)
}

/** Ответ GET /card/briefs: массив, обёртка briefs/versions или сам ответ. */
function briefVersions(raw) {
  const list = Array.isArray(raw) ? raw : raw?.briefs ?? raw?.versions ?? []
  return list.map(briefRow).filter(Boolean).sort(byVersionDesc)
}

/** Версии для выбора: текущая в списке, даже если роут списка её не вернул. */
function withCurrentVersion(versions, current) {
  if (!current || versions.some((item) => String(item.version) === String(current.version))) return versions
  return [...versions, current].sort(byVersionDesc)
}

/** Копирование текста: Clipboard API (панель открыта на localhost - защищённый контекст). */
async function copyToClipboard(text) {
  if (!navigator.clipboard?.writeText) throw new Error('буфер обмена недоступен')
  await navigator.clipboard.writeText(text)
}

/**
 * Бриф и его версии: загрузка только когда вкладка открыта (лениво), повтор - кнопкой
 * или следующим открытием после ошибки. Запросы не нужны, пока вкладка не открыта.
 */
function useBrief(cardId, transport, active) {
  const [state, setState] = useState({ status: 'idle', current: null, versions: [], error: null })
  const request = useRef(0)

  const load = useCallback(async () => {
    const token = ++request.current
    setState((prev) => ({ ...prev, status: prev.current || prev.versions.length ? 'ready' : 'loading', error: null }))
    try {
      const [one, many] = await Promise.all([
        transport.call('brief', { id: cardId }),
        transport.call('briefs', { id: cardId }),
      ])
      if (token !== request.current) return
      const versions = briefVersions(many)
      setState({ status: 'ready', current: briefCurrent(one) ?? versions[0] ?? null, versions, error: null })
    } catch (error) {
      if (token === request.current) setState((prev) => ({ ...prev, status: 'error', error }))
    }
  }, [cardId, transport])

  useEffect(() => {
    if (active && state.status === 'idle') void load()
  }, [active, load, state.status])

  useEffect(() => () => { request.current += 1 }, [])

  return { ...state, load }
}

/** Вкладка «Бриф»: текущая версия, выбор версии и копирование текста. */
function BriefPane({ cardId, transport, active }) {
  const { status, current, versions, error, load } = useBrief(cardId, transport, active)
  const [selected, setSelected] = useState(null)
  const [notice, setNotice] = useState(null)
  const options = useMemo(() => withCurrentVersion(versions, current), [versions, current])
  const shown = (selected === null ? null : options.find((item) => String(item.version) === selected)) ?? current

  useEffect(() => { setNotice(null) }, [shown?.version])

  const copy = async () => {
    try {
      await copyToClipboard(shown.text)
      setNotice('Скопировано в буфер обмена')
    } catch (cause) {
      setNotice('Не удалось скопировать: ' + (cause?.message ?? cause))
    }
  }

  return (
    <section
      className="drawer-pane pane-brief"
      id="drawer-pane-brief"
      role="tabpanel"
      aria-labelledby="drawer-tab-brief"
      aria-label="Бриф"
    >
      {status === 'idle' || status === 'loading' ? (
        <div className="drawer-loading" role="status"><i className="i i-refresh" aria-hidden="true" />Загрузка брифа…</div>
      ) : null}
      {status === 'error' ? (
        isNotConnected(error) ? <NotConnected tool="brief" /> : (
          <div className="notice notice--danger" role="alert">
            <i className="i i-alert" aria-hidden="true" />
            <span>{error.message}</span>
            <button data-tip="Повторить загрузку брифа" className="btn btn-secondary btn-sm" type="button" onClick={load}>Повторить</button>
          </div>
        )
      ) : null}
      {status === 'ready' && !shown ? <p className="empty-note">Брифа нет.</p> : null}
      {shown ? (
        <>
          <div className="brief-bar">
            {options.length > 1 ? (
              <>
                <label className="brief-version-label" htmlFor="brief-version">Версия</label>
                <select
                  id="brief-version"
                  className="brief-version"
                  value={String(shown.version)}
                  onChange={(event) => setSelected(event.target.value)}
                >
                  {options.map((item) => (
                    <option key={item.version} value={String(item.version)}>
                      v{item.version}{current && String(item.version) === String(current.version) ? ' · текущая' : ''}
                    </option>
                  ))}
                </select>
              </>
            ) : <span className="brief-version-label">v{shown.version}</span>}
            {shown.hash ? <span className="brief-hash mono" title={shown.hash}>{shown.hash.slice(0, 12)}</span> : null}
            <button data-tip="Скопировать бриф в буфер обмена" className="btn btn-secondary btn-sm brief-copy" type="button" onClick={copy}>
              <i className="i i-journal" aria-hidden="true" />Копировать
            </button>
          </div>
          <div className="brief-meta">
            {shown.agent ? <span>Агент: {shown.agent}</span> : null}
            {shown.createdAt ? <span>{formatRelative(shown.createdAt)}</span> : null}
            {current && String(shown.version) === String(current.version) ? <span className="brief-current">текущая</span> : null}
          </div>
          {notice ? <p className="brief-notice" role="status">{notice}</p> : null}
          <pre className="brief-text">{shown.text}</pre>
        </>
      ) : null}
    </section>
  )
}

function Lightbox({ attachment, onClose }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="card-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={'Просмотр вложения ' + attachment.name}
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <button data-tip="Закрыть просмотр вложения" className="btn-icon card-lightbox-close" type="button" aria-label="Закрыть просмотр" onClick={onClose}>
        <i className="i i-x" aria-hidden="true" />
      </button>
      <figure className="card-lightbox-figure">
        <div className="card-lightbox-media"><img src={attachment.url} alt={attachment.name} /></div>
        <figcaption className="card-lightbox-caption">{attachment.name} · {formatSize(attachment.size)}</figcaption>
      </figure>
    </div>
  )
}

function ConfirmDialog({ title, text, actions, onClose, notice }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="card-modal" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className="card-modal-card" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-text">
        <p className="card-modal-title" id="confirm-title">{title}</p>
        <p className="card-modal-text" id="confirm-text">{text}</p>
        {notice ? <p className="card-modal-text" role="alert">{notice}</p> : null}
        <div className="card-modal-actions">
          {actions.map((action) => (
            <button data-tip="Выполнить действие и закрыть диалог" key={action.label} className={'btn ' + (action.className ?? 'btn-secondary')} type="button" onClick={action.onClick}>
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function AttachmentsPane({ card, transport, onReload }) {
  const attachments = card.attachments ?? []
  const fileRef = useRef(null)
  const [preview, setPreview] = useState(null)
  const [removeTarget, setRemoveTarget] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [message, setMessage] = useState(null)
  const { pending, error, run } = useAction()

  const addFiles = (files) => {
    const list = [...files]
    if (!list.length) return
    const problem = list.map((file) => fileProblem(file, attachments.length)).find(Boolean)
    if (problem) { setMessage(problem); return }
    setMessage(null)
    run(async () => {
      for (const file of list) {
        const dataBase64 = await readFileBase64(file)
        await transport.attach({ id: card.id, name: file.name, dataBase64 })
      }
      onReload()
    })
  }

  const remove = () => run(async () => {
    await transport.detach(card.id, removeTarget.id)
    setRemoveTarget(null)
    onReload()
  })

  const pickFiles = () => fileRef.current?.click()
  const onDrop = (event) => {
    event.preventDefault()
    setDragging(false)
    addFiles(event.dataTransfer?.files ?? [])
  }
  const onDropKey = (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    pickFiles()
  }

  return (
    <section
      className="drawer-pane pane-attachments"
      id="drawer-pane-attachments"
      role="tabpanel"
      aria-labelledby="drawer-tab-attachments"
      aria-label="Вложения"
    >
      <input
        ref={fileRef}
        className="sr-only"
        type="file"
        accept={ATTACHMENT_MIME.join(',')}
        multiple
        onChange={(event) => { addFiles(event.target.files ?? []); event.target.value = '' }}
      />

      {attachments.length ? (
        <div className="attach-filled">
          <div className="attach-head">
            <span className="attach-count">{attachments.length} из {ATTACHMENT_LIMIT.files} файлов</span>
            <button data-tip="Добавить вложения: PNG, JPG, WEBP или GIF" className="btn btn-secondary btn-sm" type="button" onClick={pickFiles} disabled={pending}>
              <i className="i i-plus" aria-hidden="true" />Добавить
            </button>
          </div>
          <div className="attach-grid">
            {attachments.map((attachment) => (
              <div className="thumb" key={attachment.id} title={attachment.name + ' · ' + formatSize(attachment.size)}>
                <button data-tip={'Открыть ' + attachment.name + ' на весь экран'} className="thumb-open" type="button" onClick={() => setPreview(attachment)} aria-label={'Открыть ' + attachment.name}>
                  <img src={attachment.url} alt={attachment.name} />
                </button>
                <button data-tip={'Удалить вложение ' + attachment.name} className="thumb-remove" type="button" aria-label={'Удалить файл ' + attachment.name} onClick={() => setRemoveTarget(attachment)}>
                  <i className="i i-x" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
          <div
            className={'dropzone' + (dragging ? ' is-drag' : '')}
            role="button"
            tabIndex={0}
            onClick={pickFiles}
            onKeyDown={onDropKey}
            onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <i className="i i-upload" aria-hidden="true" />
            <span><strong>Перетащи файлы сюда</strong> · или нажми «Добавить»</span>
          </div>
          <p className="attach-limit">до {ATTACHMENT_LIMIT.files} файлов, 5 МБ каждый</p>
        </div>
      ) : (
        <div className="attach-empty">
          <i className="i i-upload" aria-hidden="true" />
          <p className="attach-empty-title">Картинок нет — перетащи сюда</p>
          <p className="attach-empty-text">PNG, JPG, WEBP или GIF. Можно добавить до {ATTACHMENT_LIMIT.files} файлов, 5 МБ каждый.</p>
          <button data-tip="Добавить вложения: PNG, JPG, WEBP или GIF" className="btn btn-secondary btn-sm" type="button" onClick={pickFiles}>
            <i className="i i-plus" aria-hidden="true" />Добавить
          </button>
        </div>
      )}

      <ActionNotice error={error} message={message} />
      {preview ? <Lightbox attachment={preview} onClose={() => setPreview(null)} /> : null}
      {removeTarget ? (
        <ConfirmDialog
          title="Удалить вложение?"
          text={removeTarget.name + ' · ' + formatSize(removeTarget.size) + ' будет удалён из карточки.'}
          onClose={() => setRemoveTarget(null)}
          actions={[
            { label: 'Отмена', onClick: () => setRemoveTarget(null) },
            { label: 'Удалить', className: 'btn-ghost-danger', onClick: remove },
          ]}
        />
      ) : null}
    </section>
  )
}

/** Строка замера из ответа GET /card/measures: поля store плюс вычисленные минуты. */
function measureRow(raw, index = 0) {
  if (!raw || typeof raw !== 'object') return null
  const startTs = typeof raw.startTs === 'string' ? raw.startTs : ''
  const finishTs = typeof raw.finishTs === 'string' && raw.finishTs ? raw.finishTs : null
  const stages = (Array.isArray(raw.stages) ? raw.stages : [])
    .filter((stage) => stage && typeof stage === 'object')
    .map((stage) => ({
      name: typeof stage.name === 'string' && stage.name ? stage.name : 'этап',
      sec: Number.isFinite(Number(stage.sec)) ? Number(stage.sec) : 0,
    }))
  let totalMin = Number.isFinite(raw.totalMin) ? raw.totalMin : null
  if (totalMin === null && finishTs && startTs) {
    const start = Date.parse(startTs)
    const finish = Date.parse(finishTs)
    if (Number.isFinite(start) && Number.isFinite(finish) && finish >= start) {
      totalMin = Math.round((finish - start) / 600) / 10
    }
  }
  const open = typeof raw.open === 'boolean' ? raw.open : finishTs === null
  return {
    key: raw.id === undefined || raw.id === null ? 'm' + index : String(raw.id),
    id: raw.id ?? null,
    agent: typeof raw.agent === 'string' ? raw.agent : '',
    model: typeof raw.model === 'string' ? raw.model : '',
    startTs,
    finishTs,
    estimateMin: Number.isFinite(raw.estimateMin) ? raw.estimateMin : null,
    complexity: Number.isInteger(raw.complexity) ? raw.complexity : null,
    totalMin,
    workMin: Number.isFinite(raw.workMin) ? raw.workMin : null,
    stages,
    open,
  }
}

/** Ответ GET /card/measures: обёртка measurements или сам массив. */
function measureList(raw) {
  const list = Array.isArray(raw) ? raw : raw?.measurements ?? []
  return list.map(measureRow).filter(Boolean)
}

/** Замеры грузятся лениво при открытии вкладки; повторное открытие не дёргает транспорт. */
function useMeasures(cardId, transport, active) {
  const [state, setState] = useState({ status: 'idle', measurements: [], error: null })
  const request = useRef(0)

  const load = useCallback(async () => {
    const token = ++request.current
    setState((prev) => ({ ...prev, status: prev.measurements.length ? 'ready' : 'loading', error: null }))
    try {
      const raw = await transport.call('measures', { id: cardId })
      if (token !== request.current) return
      setState({ status: 'ready', measurements: measureList(raw), error: null })
    } catch (error) {
      if (token === request.current) setState((prev) => ({ ...prev, status: 'error', error }))
    }
  }, [cardId, transport])

  useEffect(() => {
    if (active && state.status === 'idle') void load()
  }, [active, load, state.status])

  useEffect(() => () => { request.current += 1 }, [])

  return { ...state, load }
}

/** Вкладка «Замеры»: реальные замеры карточки из store (открыт/закрыт, минуты, этапы). */
function MeasuresPane({ cardId, transport, active }) {
  const { status, measurements, error, load } = useMeasures(cardId, transport, active)

  return (
    <section
      className="drawer-pane pane-measures"
      id="drawer-pane-measures"
      role="tabpanel"
      aria-labelledby="drawer-tab-measures"
      aria-label="Замеры"
    >
      <div className="pane-head">
        <span className="pane-title">Замеры</span>
        {measurements.length ? <span className="measure-count">{measurements.length}</span> : null}
      </div>
      {status === 'idle' || status === 'loading' ? (
        <div className="drawer-loading" role="status"><i className="i i-refresh" aria-hidden="true" />Загрузка замеров…</div>
      ) : null}
      {status === 'error' ? (
        isNotConnected(error) ? <NotConnected tool="measures" /> : (
          <div className="notice notice--danger" role="alert">
            <i className="i i-alert" aria-hidden="true" />
            <span>{error.message}</span>
            <button data-tip="Повторить загрузку замеров" className="btn btn-secondary btn-sm" type="button" onClick={load}>Повторить</button>
          </div>
        )
      ) : null}
      {status === 'ready' && !measurements.length ? <p className="empty-note">Замеров по карточке ещё нет.</p> : null}
      {measurements.length ? (
        <ol className="measure-list" aria-label="Замеры карточки">
          {measurements.map((row) => (
            <li className="measure-item" key={row.key} data-measure-id={row.id ?? undefined}>
              <div className="measure-head">
                <span className="measure-agent">{row.agent || 'без агента'}</span>
                {row.model ? <span className="measure-model">{row.model}</span> : null}
                <span className={'measure-status' + (row.open ? ' measure-status--open' : ' measure-status--closed')}>
                  {row.open ? 'открыт' : 'закрыт'}
                </span>
              </div>
              <div className="measure-meta">
                {row.startTs ? <span>старт: {formatDateTime(row.startTs)}</span> : null}
                {row.finishTs ? <span>финиш: {formatDateTime(row.finishTs)}</span> : null}
                {row.complexity !== null ? <span>сложность: C{row.complexity}</span> : null}
                {row.estimateMin !== null ? <span>оценка: {row.estimateMin} мин</span> : null}
                {row.totalMin !== null ? <span>всего: {row.totalMin} мин</span> : null}
                {row.workMin !== null ? <span>работа: {row.workMin} мин</span> : null}
              </div>
              {row.stages.length ? (
                <ul className="measure-stages" aria-label="Этапы замера">
                  {row.stages.map((stage, index) => (
                    <li className="measure-stage" key={stage.name + '-' + index}>
                      <span className="measure-stage-name">{stage.name}</span>
                      <span className="measure-stage-time">{formatStageSeconds(stage.sec)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  )
}

/** Низ drawer: кнопки этапа - те же переходы, что flow_event из чата. */
function DrawerFooter({ card, transport, onReload }) {
  const { pending, error, run } = useAction()
  const transitions = card.flow?.transitions ?? []
  const canReturn = transitions.includes('return')
  const canAccept = transitions.includes('accept')
  const send = (event, decision) => run(async () => {
    await transport.flowEvent({ card: card.id, event, decision })
    onReload()
  })
  const noTransitions = transitions.length === 0 ? 'На этом этапе переходов нет' : null

  return (
    <footer className="drawer-foot">
      <div className="drawer-foot-group">
        <button data-tip={canReturn ? 'Вернуть карточку на предыдущий этап' : 'Переход «вернуть» недоступен на этом этапе'}
          className="btn btn-secondary"
          type="button"
          disabled={pending || !canReturn}
          title={canReturn ? 'Вернуть карточку на предыдущий этап' : noTransitions ?? 'Переход «вернуть» недоступен на этапе «' + card.flow?.stage + '»'}
          onClick={() => send('return', false)}
        >
          <i className="i i-arrow-left" aria-hidden="true" />Вернуть
        </button>
      </div>
      <div className="drawer-foot-group">
        {error ? <span className="foot-error" role="alert">{error.message}</span> : null}
        <button data-tip={canAccept ? 'Принять работу на этом этапе' : 'Переход «принять» недоступен на этом этапе'}
          className="btn btn-primary"
          type="button"
          disabled={pending || !canAccept}
          title={canAccept ? 'Принять работу на этом этапе' : noTransitions ?? 'Переход «принять» недоступен на этапе «' + card.flow?.stage + '»'}
          onClick={() => send('accept', true)}
        >
          <i className="i i-check" aria-hidden="true" />Принять
        </button>
      </div>
    </footer>
  )
}

/** Колонки завершения: id колонок Done - прогресс стека считает готовность и по ним. */
function doneColumnIds(columns = []) {
  return new Set(columns
    .filter((column) => String(column.title ?? '').trim().toLowerCase() === 'done')
    .map((column) => column.id))
}

/** Прогресс стека: готовые по статусу или по колонке Done, всего и процент полосы. */
function stackProgress(children, doneIds) {
  const done = children.filter((child) => child.status === 'done' || doneIds.has(child.columnId)).length
  return { done, total: children.length, percent: children.length ? Math.round((done / children.length) * 100) : 0 }
}

/** Дети эпика по orderNo из ответа GET /board - тот же порядок, что groupEpics в epic.jsx. */
function childrenFromBoard(data, parent) {
  const byOrder = (a, b) => (a.orderNo ?? Number.MAX_SAFE_INTEGER) - (b.orderNo ?? Number.MAX_SAFE_INTEGER)
    || a.id.localeCompare(b.id)
  return (data?.cards ?? []).filter((item) => item.parent === parent).sort(byOrder)
}

/**
 * Секция «Стек эпика» в описании карточки: дети по orderNo из GET /board,
 * прогресс и переход к ребёнку. Прогресс считается здесь, а не через
 * progressOf из epic.jsx: epic.jsx уже импортирует drawer, обратный импорт - цикл.
 */
function EpicStackSection({ card, transport, onOpenCard }) {
  const hasChildren = (card.children?.length ?? 0) > 0
  const [state, setState] = useState({ status: 'loading' })

  useEffect(() => {
    if (!hasChildren) return undefined
    let alive = true
    setState({ status: 'loading' })
    transport.board()
      .then((data) => {
        if (!alive) return
        const children = childrenFromBoard(data, card.id)
        setState({ status: 'ready', children, progress: stackProgress(children, doneColumnIds(data.columns)) })
      })
      .catch((cause) => {
        if (alive) setState({ status: 'error', message: cause?.message ?? String(cause) })
      })
    return () => { alive = false }
  }, [card.id, hasChildren, transport])

  if (!hasChildren) return null
  const open = (id) => onOpenCard?.(id)

  return (
    <section className="orch-epic" aria-label="Стек эпика">
      <style>{EPIC_CSS}</style>
      <div className="pane-head">
        <span className="pane-title">Стек эпика</span>
      </div>
      {state.status === 'loading' ? <p className="empty-note" role="status">Загрузка стека…</p> : null}
      {state.status === 'error' ? (
        <div className="notice" role="alert">
          <i className="i i-lock" aria-hidden="true" />
          <span>Стек эпика недоступен: {state.message}</span>
        </div>
      ) : null}
      {state.status === 'ready' ? (
        <>
          <div className="epic-progress">
            <span className="epic-progress-text">готово {state.progress.done} из {state.progress.total}</span>
            <span className="epic-progress-percent">{state.progress.percent}%</span>
            <span
              className="epic-progress-bar"
              role="progressbar"
              aria-label="Прогресс эпика"
              aria-valuemin={0}
              aria-valuemax={state.progress.total}
              aria-valuenow={state.progress.done}
            >
              <span className="epic-progress-fill" style={{ width: state.progress.percent + '%' }} />
            </span>
          </div>
          <div className="d1-epic-children-inner">
            {state.children.map((child, index) => (
              <div className={'d1-epic-child' + (child.status === 'running' ? ' is-current' : '')} key={child.id}>
                <span className="d1-order" aria-hidden="true">{index + 1}</span>
                <div
                  className="d1-epic-child-card"
                  role="button"
                  tabIndex={0}
                  aria-label={'Открыть карточку ' + child.id + ': ' + child.title}
                  onClick={() => open(child.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      open(child.id)
                    }
                  }}
                >
                  <div className="d1-child-top">
                    <span className="tc-id">{child.id}</span>
                    <i
                      className="i status-i"
                      data-status={child.status ?? 'waiting'}
                      role="img"
                      aria-label={'Статус: ' + (child.status ?? 'waiting')}
                    />
                    <span className="d1-child-col">{child.column ?? child.columnId ?? ''}</span>
                  </div>
                  <span className="d1-child-title">{child.title}</span>
                </div>
              </div>
            ))}
            {state.children.length === 0 ? <p className="empty-note">В ответе доски детей нет.</p> : null}
          </div>
        </>
      ) : null}
    </section>
  )
}

/**
 * Drawer карточки поверх экрана панели.
 *
 * @param {{cardId: string, transport?: object, onClose?: Function, onOpenCard?: Function}} props
 *   cardId - карточка store; transport - клиент панели (по умолчанию createTransport);
 *   onClose - закрыть drawer; onOpenCard - перейти к другой карточке из меты.
 */
export function CardDrawer({ cardId, transport: provided, onClose, onOpenCard }) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const { status, card, error, reload } = useCard(cardId, transport)
  const [tab, setTabState] = useState(() => {
    const saved = readUiPrefs().drawerTab
    return CARD_TABS.some((item) => item.id === saved) ? saved : CARD_TABS[0].id
  })
  const setTab = useCallback((next) => {
    if (!CARD_TABS.some((item) => item.id === next)) return
    setTabState(next)
    updateUiPrefs((prefs) => ({ ...prefs, drawerTab: next }))
  }, [])
  const [draft, setDraft] = useState('')
  const [confirmClose, setConfirmClose] = useState(false)
  const [statusConfirm, setStatusConfirm] = useState(null)
  const drawerRef = useRef(null)
  const saveAction = useAction()
  const statusAction = useAction()

  const savedNote = card?.note ?? ''
  const dirty = card !== null && draft !== savedNote

  useEffect(() => { setDraft(card?.note ?? '') }, [card?.id, card?.note])
  useEffect(() => { drawerRef.current?.focus?.() }, [card?.id])

  const requestClose = useCallback(() => {
    if (dirty) setConfirmClose(true)
    else onClose?.()
  }, [dirty, onClose])

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Tab') {
        // Верхний слой ловит Tab первым: открытое подтверждение или просмотр вложения.
        const root = drawerRef.current?.closest?.('.orch-card-drawer')
        trapTabKey(root?.querySelector('.card-lightbox, .card-modal') ?? drawerRef.current, event)
        return
      }
      if (event.key !== 'Escape') return
      if (confirmClose) { setConfirmClose(false); return }
      if (document.querySelector('.orch-card-drawer .card-lightbox, .orch-card-drawer .card-modal')) return
      requestClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [confirmClose, requestClose])

  const saveDescription = () => saveAction.run(async () => {
    await transport.call('change', { id: card.id, patch: { note: draft } })
    await reload()
  })

  /** k6006: пауза/возобновление - тот же card_change, что правка полей, с подтверждением. */
  const requestStatus = useCallback((next) => setStatusConfirm({ to: next }), [])

  const confirmStatus = () => {
    if (!statusConfirm || !card) return
    const to = statusConfirm.to
    statusAction.run(async () => {
      await transport.call('change', { id: card.id, patch: statusPatch(to) })
      setStatusConfirm(null)
      await reload()
    })
  }

  const closeWithoutSaving = () => {
    setDraft(savedNote)
    setConfirmClose(false)
    onClose?.()
  }

  const activeState = tab === 'attachments' && !card?.attachments?.length
    ? EMPTY_ATTACHMENTS_STATE
    : tab

  return (
    <div className="orch-card-drawer">
      <style>{DRAWER_CSS}</style>
      <div className="backdrop is-open" aria-hidden="true" onClick={requestClose} />
      <aside
        className="drawer card-drawer is-open"
        data-state={activeState}
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        tabIndex={-1}
      >
        <DrawerHead
          card={card}
          cardId={cardId}
          tab={tab}
          dirty={dirty}
          onTab={setTab}
          onClose={requestClose}
          onStatusToggle={card ? requestStatus : undefined}
        />
        <div className="drawer-body">
          {status === 'loading' ? (
            <div className="drawer-loading" role="status">
              <i className="i i-refresh" aria-hidden="true" />Загрузка карточки…
            </div>
          ) : null}
          {error ? (
            <div className={'notice' + (isNotConnected(error) ? '' : ' notice--danger')} role="alert">
              <i className={'i ' + (isNotConnected(error) ? 'i-lock' : 'i-alert')} aria-hidden="true" />
              <span>{error.message}</span>
              {isNotConnected(error) ? null : <button data-tip="Повторить загрузку карточки" className="btn btn-secondary btn-sm" type="button" onClick={reload}>Повторить</button>}
            </div>
          ) : null}
          {card ? (
            <>
              <DescriptionPane
                draft={draft}
                dirty={dirty}
                pending={saveAction.pending}
                error={saveAction.error}
                onDraft={setDraft}
                onSave={saveDescription}
                onReset={() => setDraft(savedNote)}
                extras={<EpicStackSection card={card} transport={transport} onOpenCard={onOpenCard} />}
              />
              <CommentsPane card={card} transport={transport} onReload={reload} />
              <BriefPane key={cardId} cardId={cardId} transport={transport} active={tab === 'brief'} />
              <HistoryPane card={card} />
              <AttachmentsPane card={card} transport={transport} onReload={reload} />
              <MeasuresPane key={'measures-' + cardId} cardId={cardId} transport={transport} active={tab === 'measures'} />
            </>
          ) : null}
        </div>
        {card ? <DrawerFooter card={card} transport={transport} onReload={reload} /> : null}
      </aside>

      {confirmClose ? (
        <ConfirmDialog
          title="Несохранённые правки"
          text="Есть несохранённые правки описания - закрыть без сохранения?"
          onClose={() => setConfirmClose(false)}
          actions={[
            { label: 'Отмена', onClick: () => setConfirmClose(false) },
            { label: 'Закрыть без сохранения', className: 'btn-ghost-danger', onClick: closeWithoutSaving },
          ]}
        />
      ) : null}
      {statusConfirm ? (
        <ConfirmDialog
          title="Смена статуса"
          text={statusConfirmText(cardId, statusConfirm.to)}
          notice={statusAction.error ? statusAction.error.message : null}
          onClose={() => setStatusConfirm(null)}
          actions={[
            { label: 'Отмена', onClick: () => setStatusConfirm(null) },
            {
              label: statusConfirm.to === 'suspended' ? 'Поставить на паузу' : 'Возобновить',
              className: 'btn-primary',
              onClick: confirmStatus,
            },
          ]}
        />
      ) : null}
    </div>
  )
}

export default CardDrawer
