/**
 * S8 · Уведомления, перенесённые из макета provisions/orchestrator-panel-app
 * (components/NotificationCenter.tsx, components/Toasts.tsx, screens/raw/08-notifications.*
 * и styles/app.css): тост-стек, чат-строка, центр уведомлений из колокола и страница
 * предпочтений - матрица «событие × канал», выбор звука и громкость.
 *
 * Данные - только реальный транспорт client-src/transport.js: роуты уведомлений
 * есть в панели (panel-routes.mjs, S8) - список, отметка одного и отметка всех,
 * имена собраны в NOTIFICATION_ROUTES. «Не подключено» экран показывает только
 * по настоящему отказу NOT_CONNECTED (старая панель без роутов), а не всегда.
 * Предпочтения доставки (матрица каналов, звук, громкость) - настройки браузера
 * в localStorage (panel.notifications), а не серверные ключи notifications.*.
 *
 * CSS живёт строкой в styles/notifications-css.js: сборка клиента - esbuild без
 * CSS-загрузчика. Все селекторы скоупятся корнем .orch-notif-ui.
 */
import React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { CardDrawer } from './drawer.jsx'
import { STATES_CSS, StateView } from './states.jsx'
import { ToolError, createTransport } from '../transport.js'
import NOTIFICATIONS_CSS from '../styles/notifications-css.js'

/* ---------- роуты уведомлений ---------- */

/** Имена инструментов транспорта для S8: список, отметка одного, отметка всех (совпадают с ROUTES транспорта). */
export const NOTIFICATION_ROUTES = Object.freeze({
  list: 'notifications',
  read: 'notificationAck',
  readAll: 'notificationsAck',
})

/* ---------- модель уведомления ---------- */

const KINDS = Object.freeze(['danger', 'warning', 'success', 'accent'])
const SEVERITY_KIND = Object.freeze({ danger: 'danger', warning: 'warning', success: 'success', action: 'warning', info: 'accent' })

/** Иконка тона уведомления: общая для списка, чат-строки и тоста. */
export const KIND_ICON = Object.freeze({ danger: 'i-alert', warning: 'i-alert', success: 'i-check', accent: 'i-activity' })

const MINUTE = 60_000

/** Подпись времени из ISO createdAt (UI-DATA-MODEL §2.9): «2 мин назад». */
export function timeAgo(iso, now = Date.now()) {
  const at = Date.parse(iso)
  if (!Number.isFinite(at)) return ''
  const diff = Math.max(0, now - at)
  if (diff < MINUTE) return 'сейчас'
  if (diff < 60 * MINUTE) return Math.floor(diff / MINUTE) + ' мин назад'
  if (diff < 24 * 60 * MINUTE) return Math.floor(diff / (60 * MINUTE)) + ' ч назад'
  return Math.floor(diff / (24 * 60 * MINUTE)) + ' дн назад'
}

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Уведомление с провода в виде, который рисует экран: id, тон, текст, время, read, cardId.
 * Форма - Notification из UI-DATA-MODEL §2.9; time принимается как готовая подпись
 * (так его отдаёт макет), иначе время считается из createdAt.
 * Неверная форма - ToolError MALFORMED, а не тихая пустая строка.
 */
export function parseNotification(raw, now = Date.now()) {
  if (!isObject(raw)) throw new ToolError('MALFORMED', 'Уведомление - не объект')
  const id = typeof raw.id === 'string' ? raw.id : typeof raw.id === 'number' ? String(raw.id) : ''
  if (!id) throw new ToolError('MALFORMED', 'У уведомления нет id')
  const text = [raw.text, raw.title].find((value) => typeof value === 'string' && value.trim())
  if (!text) throw new ToolError('MALFORMED', 'У уведомления ' + id + ' нет текста')
  const kind = KINDS.includes(raw.kind) ? raw.kind : SEVERITY_KIND[raw.severity] ?? 'accent'
  const time = typeof raw.time === 'string' && raw.time
    ? raw.time
    : typeof raw.createdAt === 'string' ? timeAgo(raw.createdAt, now) : ''
  return {
    id,
    kind,
    text: text.trim(),
    time,
    read: raw.read === true,
    cardId: typeof raw.cardId === 'string' && raw.cardId ? raw.cardId : null,
  }
}

/** Ответ роута списка - { notifications: [...] } (контракт панели, см. шапку). */
export function parseNotifications(response, now = Date.now()) {
  if (!isObject(response) || !Array.isArray(response.notifications)) {
    throw new ToolError('MALFORMED', 'Ответ уведомлений без списка notifications')
  }
  return response.notifications.map((raw) => parseNotification(raw, now))
}

/* ---------- данные: роуты транспорта ---------- */

export async function loadNotifications(transport, now = Date.now()) {
  return parseNotifications(await transport.call(NOTIFICATION_ROUTES.list), now)
}

/** Отметить одно прочитанным; отказ не глотается - экран покажет причину. */
export async function markNotificationRead(transport, id) {
  await transport.call(NOTIFICATION_ROUTES.read, { id })
}

export async function markAllNotificationsRead(transport) {
  await transport.call(NOTIFICATION_ROUTES.readAll)
}

/** Ошибка транспорта -> копия состояния S10: заголовок, причина, подсказка. */
export function describeNotificationsError(cause) {
  const message = cause?.message ?? String(cause)
  if (cause?.code === 'NOT_CONNECTED') {
    return {
      title: 'Уведомления не подключены',
      message,
      hint: 'Роут уведомлений не зарегистрирован: проверьте, что плагин оркестратора загружен, и обновите панель.',
    }
  }
  return { title: 'Не удалось загрузить уведомления', message }
}

function actionErrorText(cause) {
  return describeNotificationsError(cause).title + ': ' + (cause?.message ?? cause)
}

/**
 * Уведомления из транспорта: loading -> ready | empty, сбой -> error | offline.
 * При сбое последний снимок остаётся в lastData, чтобы S10 показал его под полосой.
 * Отметки идут в те же роуты; отказ отметки не теряется в actionError.
 */
export function useNotifications(transport) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [actionError, setActionError] = useState(null)
  const [busy, setBusy] = useState(null)

  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    let alive = true
    setState((prev) => (prev.data || prev.lastData ? prev : { status: 'loading' }))
    loadNotifications(transport)
      .then((list) => {
        if (alive) setState(list.length ? { status: 'ready', data: list } : { status: 'empty', data: list })
      })
      .catch((cause) => {
        if (!alive) return
        setState((prev) => ({
          status: cause?.code === 'OFFLINE' ? 'offline' : 'error',
          error: describeNotificationsError(cause),
          lastData: prev.data ?? prev.lastData,
        }))
      })
    return () => { alive = false }
  }, [transport, attempt])

  const markRead = useCallback(async (id) => {
    setBusy(id)
    setActionError(null)
    try {
      await markNotificationRead(transport, id)
      setState((prev) => ({
        ...prev,
        data: (prev.data ?? []).map((item) => (item.id === id ? { ...item, read: true } : item)),
      }))
    } catch (cause) {
      setActionError(actionErrorText(cause))
    } finally {
      setBusy(null)
    }
  }, [transport])

  const readAll = useCallback(async () => {
    setBusy('all')
    setActionError(null)
    try {
      await markAllNotificationsRead(transport)
      setState((prev) => ({ ...prev, data: (prev.data ?? []).map((item) => ({ ...item, read: true })) }))
    } catch (cause) {
      setActionError(actionErrorText(cause))
    } finally {
      setBusy(null)
    }
  }, [transport])

  return { state, list: state.data ?? state.lastData ?? [], reload, markRead, readAll, busy, actionError }
}

/* ---------- тосты ---------- */

export const TOAST_HIDE_MS = 6000
export const TOAST_DEDUPE_MS = 10 * 60_000
export const TOAST_LIMIT = 4

/** Ключ дедупа: одно событие с одинаковым текстом схлопывается в один тост. */
export function toastKey(toast) {
  return toast.kind + '|' + toast.title + '|' + (toast.text ?? '')
}

/**
 * Схлопывает повторы одного события: пока с первого показа не прошло окно дедупа,
 * повтор обновляет существующий тост (счётчик растёт), а не плодит новый.
 * firstSeen - время появления первого тоста группы (at ставит очередь).
 */
export function dedupeToasts(toasts, now = Date.now(), windowMs = TOAST_DEDUPE_MS) {
  const groups = []
  for (const toast of toasts) {
    const key = toastKey(toast)
    const group = groups.find((item) => item.key === key && now - item.firstSeen < windowMs)
    if (group) {
      group.toast = toast
      group.ids.push(toast.id)
      group.count += 1
      continue
    }
    groups.push({ key, toast, ids: [toast.id], count: 1, firstSeen: toast.at ?? now })
  }
  return groups
}

/** Очередь тостов экрана: id и время появления ставит она, а не вызывающий. */
export function useToastQueue(limit = TOAST_LIMIT) {
  const [toasts, setToasts] = useState([])
  const nextId = useRef(1)
  const push = useCallback((toast) => {
    const item = { ...toast, id: nextId.current, at: Date.now() }
    nextId.current += 1
    setToasts((prev) => [...prev, item].slice(-limit))
  }, [limit])
  const dismiss = useCallback((id) => setToasts((prev) => prev.filter((toast) => toast.id !== id)), [])
  return { toasts, push, dismiss }
}

function ToastActionButton({ action, onDismiss, onOpenCard }) {
  if (action.href) {
    return <a data-tip={'Перейти: ' + action.label} className="btn btn-ghost btn-accent" href={action.href}>{action.label}</a>
  }
  return (
    <button data-tip={action.cardId ? 'Открыть карточку ' + action.cardId : 'Закрыть уведомление'}
      className={'btn btn-ghost' + (action.cardId ? ' btn-accent' : '')}
      type="button"
      onClick={() => {
        if (action.cardId) onOpenCard?.(action.cardId)
        else onDismiss()
      }}
    >
      {action.label}
    </button>
  )
}

function ToastItem({ group, hideMs, onDismiss, onOpenCard }) {
  const { toast, count } = group
  const dismissRef = useRef(onDismiss)
  dismissRef.current = onDismiss

  useEffect(() => {
    const timer = window.setTimeout(() => dismissRef.current(), hideMs)
    return () => window.clearTimeout(timer)
  }, [toast.id, hideMs])

  const actions = toast.actions?.length
    ? toast.actions.slice(0, 2)
    : [...(toast.cardId ? [{ label: 'Открыть', cardId: toast.cardId }] : []), { label: 'Скрыть' }].slice(0, 2)

  return (
    <div className={'toast toast--' + toast.kind} role="status">
      <button data-tip="Закрыть уведомление" className="toast-close" type="button" aria-label="Закрыть уведомление" onClick={onDismiss}>
        <i className="i i-x" aria-hidden="true" />
      </button>
      <div className="toast-head">
        <i className={'i toast-icon ' + KIND_ICON[toast.kind]} aria-hidden="true" />
        <span className="toast-title">
          {toast.title}
          {count > 1 ? <span className="toast-count">×{count}</span> : null}
        </span>
      </div>
      {toast.text || actions.length ? (
        <div className="toast-row">
          {toast.text ? <span className="toast-text">{toast.text}</span> : null}
          {actions.length ? (
            <span className="toast-actions">
              {actions.map((action) => (
                <ToastActionButton key={action.label} action={action} onDismiss={onDismiss} onOpenCard={onOpenCard} />
              ))}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/** Стек тостов: новые снизу, автоскрытие и дедуп у каждого элемента. */
export function ToastStack({ toasts, onDismiss, onOpenCard, hideMs = TOAST_HIDE_MS }) {
  const groups = dedupeToasts(toasts)
  return (
    <div className="toast-stack" aria-live="polite" aria-label="Уведомления">
      {groups.map((group) => (
        <ToastItem
          key={group.toast.id}
          group={group}
          hideMs={hideMs}
          onDismiss={() => group.ids.forEach(onDismiss)}
          onOpenCard={onOpenCard}
        />
      ))}
    </div>
  )
}

/** Плавающий слой тостов для каркаса: тот же стек в правом нижнем углу (app.css макета). */
export function ToastLayer(props) {
  return (
    <div className="orch-notif-ui toast-layer">
      <style>{NOTIFICATIONS_CSS}</style>
      <ToastStack {...props} />
    </div>
  )
}

/* ---------- чат-строка ---------- */

/** Короткая строка с иконкой и цветом тона: «k4694 завершена · 43 мин». */
export function ChatLine({ kind = 'accent', text }) {
  return (
    <div className={'chat-line is-' + kind}>
      <i className={'i ' + KIND_ICON[kind]} aria-hidden="true" />
      <span>{text}</span>
    </div>
  )
}

/* ---------- центр уведомлений ---------- */

function unreadOf(list) {
  return list.filter((item) => !item.read).length
}

function NotifHead({ unread, busy, onReadAll }) {
  return (
    <div className="notif-head">
      <span className="notif-title">Уведомления</span>
      <button data-tip="Отметить все уведомления прочитанными" className="notif-readall" type="button" onClick={onReadAll} disabled={!unread || busy}>
        Прочитать все
      </button>
    </div>
  )
}

/** Список уведомлений центра: иконка тона, текст, время, точка непрочитанного. */
export function NotificationList({ notifications, onOpen, busyId = null }) {
  return (
    <div className="notif-list">
      {notifications.map((item) => (
        <button data-tip="Открыть уведомление и отметить прочитанным"
          key={item.id}
          className="notif-item"
          type="button"
          disabled={busyId === item.id}
          onClick={() => onOpen(item)}
        >
          <span className={'notif-icon is-' + item.kind} aria-hidden="true">
            <i className={'i ' + KIND_ICON[item.kind]} />
          </span>
          <span className="notif-body">
            <span className="notif-text">{item.text}</span>
            <span className="notif-time">{item.time}</span>
          </span>
          {item.read ? null : <span className="notif-dot" aria-label="Непрочитанное" />}
        </button>
      ))}
    </div>
  )
}

/** Фильтр центра: все уведомления или только непрочитанные, с числами. */
function UnreadFilter({ total, unread, unreadOnly, onChange }) {
  return (
    <div className="notif-filter" role="group" aria-label="Фильтр уведомлений">
      <button
        data-tip="Показать все уведомления"
        className={'notif-filter-btn' + (unreadOnly ? '' : ' is-active')}
        type="button"
        aria-pressed={!unreadOnly}
        onClick={() => onChange(false)}
      >
        Все · {total}
      </button>
      <button
        data-tip="Показать только непрочитанные"
        className={'notif-filter-btn' + (unreadOnly ? ' is-active' : '')}
        type="button"
        aria-pressed={unreadOnly}
        onClick={() => onChange(true)}
      >
        Непрочитанные · {unread}
      </button>
    </div>
  )
}

/** Центр на странице S8: полный список с фильтром и состояниями S10. */
function NotificationCenterPanel({ model, onOpen }) {
  const [unreadOnly, setUnreadOnly] = useState(false)
  const unread = unreadOf(model.list)
  return (
    <div className="notif-center">
      <NotifHead unread={unread} busy={model.busy !== null} onReadAll={model.readAll} />
      <UnreadFilter total={model.list.length} unread={unread} unreadOnly={unreadOnly} onChange={setUnreadOnly} />
      <div className="orch-states notif-state">
        <style>{STATES_CSS}</style>
        <StateView
          state={model.state}
          onRetry={model.reload}
          empty={{ title: 'Уведомлений нет', text: 'Панель ещё не записала ни одного события.' }}
        >
          {(list) => {
            const visible = unreadOnly ? list.filter((item) => !item.read) : list
            return visible.length
              ? <NotificationList notifications={visible} onOpen={onOpen} busyId={model.busy} />
              : <p className="notif-hint">Непрочитанных нет</p>
          }}
        </StateView>
      </div>
      {model.actionError ? <p className="notif-hint is-error" role="alert">{model.actionError}</p> : null}
    </div>
  )
}

/** Компактный статус поповера: в 360 px полноэкранные состояния S10 не помещаются. */
function BellStatus({ state, onRetry }) {
  if (state.status === 'loading') return <p className="notif-hint">Загрузка…</p>
  if (state.status === 'empty') return <p className="notif-hint">Уведомлений нет</p>
  if (state.status === 'ready') return null
  return (
    <div className="notif-hint is-error" role="alert">
      <span>{state.error?.title}: {state.error?.message}</span>
      <button data-tip="Повторить загрузку уведомлений" className="btn btn-ghost btn-sm" type="button" onClick={onRetry}>Повторить</button>
    </div>
  )
}

/**
 * Поповер колокола: шапка, компактный статус, список, отказ действия и переход
 * на полный экран. onOpenAll - hash-навигация каркаса; без неё работает обычная ссылка.
 */
function BellPopover({ model, unread, onOpen, onOpenAll }) {
  return (
    <div className="notif-center notif-pop" role="dialog" aria-label="Центр уведомлений">
      <NotifHead unread={unread} busy={model.busy !== null} onReadAll={model.readAll} />
      <BellStatus state={model.state} onRetry={model.reload} />
      {model.list.length ? <NotificationList notifications={model.list} onOpen={onOpen} busyId={model.busy} /> : null}
      {model.actionError ? <p className="notif-hint is-error" role="alert">{model.actionError}</p> : null}
      <a
        className="notif-all"
        href="#/notifications"
        onClick={onOpenAll ? (event) => { event.preventDefault(); onOpenAll() } : undefined}
      >
        Все уведомления
      </a>
    </div>
  )
}

/**
 * Колокол шапки: бейдж непрочитанных и поповер центра.
 * onOpenCard - отдать открытие карточки каркасу (drawer поверх панели);
 * без него колокол рисует drawer сам. onOpenAll - переход на полный экран.
 */
export function NotificationBell({ transport: provided, onOpenCard, onOpenAll }) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const model = useNotifications(transport)
  const [open, setOpen] = useState(false)
  const [openCardId, setOpenCardId] = useState(null)
  const wrapRef = useRef(null)
  const unread = unreadOf(model.list)

  useEffect(() => {
    if (!open) return undefined
    const onDown = (event) => { if (!wrapRef.current?.contains(event.target)) setOpen(false) }
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const openNotification = (item) => {
    if (item.cardId) {
      if (onOpenCard) onOpenCard(item.cardId)
      else setOpenCardId(item.cardId)
    }
    setOpen(false)
    void model.markRead(item.id)
  }

  /** Открытие перечитывает список: бейдж не должен показывать устаревшие непрочитанные. */
  const toggle = () => {
    if (!open) model.reload()
    setOpen((value) => !value)
  }

  return (
    <div className="orch-notif-ui notif-bell" ref={wrapRef}>
      <style>{NOTIFICATIONS_CSS}</style>
      <button data-tip={open ? 'Свернуть уведомления' : 'Открыть уведомления: ' + unread + ' непрочитанных'}
        className="app-bell"
        type="button"
        aria-label={'Уведомления, ' + unread + ' непрочитанных'}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={toggle}
      >
        <i className="i i-bell" aria-hidden="true" />
        {unread ? <span className="app-bell-count" aria-hidden="true">{unread}</span> : null}
      </button>
      {open ? <BellPopover model={model} unread={unread} onOpen={openNotification} onOpenAll={onOpenAll} /> : null}
      {openCardId ? <CardDrawer cardId={openCardId} transport={transport} onClose={() => setOpenCardId(null)} /> : null}
    </div>
  )
}

/* ---------- предпочтения: матрица, звук, громкость ---------- */

/**
 * Примеры событий матрицы: в макете они ссылались на демо-доску (k-id),
 * в проде такой карточки может не быть - поэтому без id и без действия «Открыть».
 */
export const NOTIF_EVENTS = Object.freeze([
  Object.freeze({ id: 'decision_needed', label: 'Нужно решение оркестратора', example: 'нужно решение · Pre-release', tone: 'warning' }),
  Object.freeze({ id: 'ci_red', label: 'CI красный (PR / ветка)', example: 'CI на ПР красный', tone: 'danger' }),
  Object.freeze({ id: 'release_ready', label: 'Релиз готов к пушу', example: 'Релиз готов к пушу: проверки зелёные', tone: 'success' }),
  Object.freeze({ id: 'provider_error', label: 'Сбой провайдера / поток встал', example: 'Провайдер исчерпал повторы: поток встал', tone: 'danger' }),
  Object.freeze({ id: 'agent_fail', label: 'Пересоздание агента не удалось', example: 'Пересоздание агента не удалось', tone: 'danger' }),
  Object.freeze({ id: 'gate_failed', label: 'Релизная проверка упала', example: 'Релизная проверка упала: tests', tone: 'warning' }),
  Object.freeze({ id: 'card_done', label: 'Карточка завершена / переход стадии', example: 'карточка завершена · 43 мин', tone: 'success' }),
  Object.freeze({ id: 'integrate_refusal', label: 'Отказ интеграции / guard', example: 'Отказ интеграции: скоуп не закреплён', tone: 'accent' }),
])

const NOTIF_EVENT_BY_ID = Object.freeze(Object.fromEntries(NOTIF_EVENTS.map((event) => [event.id, event])))

/** Каналы доставки одного события (Приложение G спеки). */
export const CHANNELS = Object.freeze([
  Object.freeze({ id: 'chat', label: 'чат' }),
  Object.freeze({ id: 'toast', label: 'тост' }),
  Object.freeze({ id: 'sound', label: 'звук' }),
])

function frozenMatrix(matrix) {
  for (const channels of Object.values(matrix)) Object.freeze(channels)
  return Object.freeze(matrix)
}

/** Матрица по умолчанию - Приложение G: да/да/да для требующих действия, без звука для сбоев. */
export const DEFAULT_MATRIX = frozenMatrix({
  decision_needed: { chat: true, toast: true, sound: true },
  ci_red: { chat: true, toast: true, sound: true },
  release_ready: { chat: true, toast: true, sound: true },
  provider_error: { chat: true, toast: true, sound: false },
  agent_fail: { chat: true, toast: true, sound: false },
  gate_failed: { chat: true, toast: true, sound: false },
  card_done: { chat: false, toast: false, sound: false },
  integrate_refusal: { chat: false, toast: false, sound: false },
})

export const SOUND_OPTIONS = Object.freeze([
  Object.freeze({ id: 'click', label: 'Щелчок' }),
  Object.freeze({ id: 'uwu', label: 'Уву' }),
  Object.freeze({ id: 'none', label: 'Без звука' }),
])

const SOUND_IDS = SOUND_OPTIONS.map((option) => option.id)

export const DEFAULT_PREFS = Object.freeze({ matrix: DEFAULT_MATRIX, sound: 'click', volume: 0.6 })

export const NOTIF_STORAGE_KEY = 'panel.notifications'

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function cloneMatrix(matrix) {
  return Object.fromEntries(Object.keys(matrix).map((key) => [key, { ...matrix[key] }]))
}

function defaultPrefs() {
  return { ...DEFAULT_PREFS, matrix: cloneMatrix(DEFAULT_MATRIX) }
}

/** Настройки из localStorage: битый JSON и чужие значения не роняют экран - берутся дефолты. */
export function readPrefs(storage = defaultStorage()) {
  try {
    const raw = storage?.getItem(NOTIF_STORAGE_KEY)
    if (!raw) return defaultPrefs()
    const parsed = JSON.parse(raw)
    const matrix = cloneMatrix(DEFAULT_MATRIX)
    for (const key of Object.keys(matrix)) {
      const saved = parsed.matrix?.[key]
      if (saved) matrix[key] = { ...matrix[key], ...saved }
    }
    return {
      matrix,
      sound: SOUND_IDS.includes(parsed.sound) ? parsed.sound : DEFAULT_PREFS.sound,
      volume: typeof parsed.volume === 'number' ? Math.min(1, Math.max(0, parsed.volume)) : DEFAULT_PREFS.volume,
    }
  } catch {
    return defaultPrefs()
  }
}

export function writePrefs(prefs, storage = defaultStorage()) {
  try {
    storage?.setItem(NOTIF_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    /* приватный режим без localStorage */
  }
}

/* ---------- звук ---------- */

let audioContext = null

function audio() {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext ?? window.webkitAudioContext
  if (!Ctor) return null
  if (!audioContext) audioContext = new Ctor()
  return audioContext
}

/** Звук уведомления; false - проиграть нельзя (нет звука, нет WebAudio или контекст ещё заблокирован). */
export function playNotificationSound(sound, volume) {
  if (sound === 'none') return false
  const ctx = audio()
  if (!ctx || ctx.state === 'suspended') return false
  const gain = ctx.createGain()
  gain.gain.value = Math.min(1, Math.max(0, volume)) * 0.2
  gain.connect(ctx.destination)
  const osc = ctx.createOscillator()
  osc.connect(gain)
  if (sound === 'click') {
    osc.type = 'square'
    osc.frequency.value = 880
    osc.start()
    osc.stop(ctx.currentTime + 0.04)
  } else {
    osc.type = 'sine'
    osc.frequency.setValueAtTime(620, ctx.currentTime)
    osc.frequency.linearRampToValueAtTime(920, ctx.currentTime + 0.12)
    osc.start()
    osc.stop(ctx.currentTime + 0.14)
  }
  return true
}

/** Звук разрешён только после первого жеста пользователя и только если канал включён. */
export function shouldPlaySound(unlocked, channels, sound) {
  return unlocked && channels.sound && sound !== 'none'
}

/** Разблокировка звука первым жестом: браузер не даёт играть до него. */
export function useAudioUnlock() {
  const [unlocked, setUnlocked] = useState(false)

  useEffect(() => {
    if (unlocked) return undefined
    const onGesture = () => setUnlocked(true)
    document.addEventListener('pointerdown', onGesture, { once: true })
    document.addEventListener('keydown', onGesture, { once: true })
    return () => {
      document.removeEventListener('pointerdown', onGesture)
      document.removeEventListener('keydown', onGesture)
    }
  }, [unlocked])

  return { unlocked, unlock: () => setUnlocked(true) }
}

/**
 * Один шаг доставки события: матрица решает, какие каналы сработают.
 * deps - приёмники каналов (чат, тост, звук) и признак разблокированного звука.
 */
export function deliverNotification(eventId, prefs, deps) {
  const info = NOTIF_EVENT_BY_ID[eventId]
  if (!info) throw new Error('deliverNotification: неизвестное событие «' + eventId + '»')
  const channels = prefs.matrix[eventId]

  if (channels.chat) deps.notify({ kind: info.tone, text: info.example })
  if (channels.toast) {
    deps.toast(info.tone, info.label, info.example, { actions: [{ label: 'Скрыть' }] })
  }
  const sound = shouldPlaySound(deps.unlocked, channels, prefs.sound)
  if (sound) deps.play(prefs.sound, prefs.volume)
  return { chat: channels.chat, toast: channels.toast, sound }
}

/* ---------- куски страницы ---------- */

function emptyChatText(status, error) {
  if (status === 'loading') return 'загрузка…'
  if (status === 'error' || status === 'offline') return error?.title ?? 'уведомления не подключены'
  return 'уведомлений нет'
}

function ChatSurface({ lines, status, error }) {
  return (
    <div className="chat-surface">
      {lines.length
        ? lines.map((line) => <ChatLine key={line.key} kind={line.kind} text={line.text} />)
        : (
          <div className="chat-line">
            <i className="i i-bell" aria-hidden="true" />
            <span>{emptyChatText(status, error)}</span>
          </div>
        )}
    </div>
  )
}

function MatrixTable({ prefs, onToggle, onShow }) {
  return (
    <table className="notif-matrix">
      <thead>
        <tr>
          <th scope="col">событие</th>
          {CHANNELS.map((channel) => <th key={channel.id} scope="col">{channel.label}</th>)}
          <th scope="col"><span className="orch-visually-hidden">действие</span></th>
        </tr>
      </thead>
      <tbody>
        {NOTIF_EVENTS.map((event) => (
          <tr key={event.id}>
            <td>{event.label}</td>
            {CHANNELS.map((channel) => (
              <td key={channel.id}>
                <input data-tip={event.label + ': ' + channel.label + (prefs.matrix[event.id][channel.id] ? ' · включено' : ' · выключено')}
                  type="checkbox"
                  aria-label={event.label + ': ' + channel.label}
                  checked={prefs.matrix[event.id][channel.id]}
                  onChange={() => onToggle(event.id, channel.id)}
                />
              </td>
            ))}
            <td className="notif-matrix-action">
              <button data-tip={'Показать пример уведомления «' + event.label + '»'} className="btn btn-ghost btn-sm" type="button" onClick={() => onShow(event.id)}>Показать</button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function deliveryText(result) {
  if (!result) return 'нажми «Показать» - каналы возьмутся из матрицы'
  return 'последняя доставка: чат ' + (result.chat ? 'да' : 'нет')
    + ' · тост ' + (result.toast ? 'да' : 'нет')
    + ' · звук ' + (result.sound ? 'да' : 'нет')
}

function SoundControls({ prefs, onChange, onPlay }) {
  return (
    <div className="notif-sound">
      <div className="field">
        <label className="field-label" htmlFor="sound-id">Сигнал</label>
        <div className="select-wrap">
          <select data-tip="Выбор звука уведомлений" className="select" id="sound-id" value={prefs.sound} onChange={(event) => onChange({ ...prefs, sound: event.target.value })}>
            {SOUND_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
          <i className="i i-chev-down" aria-hidden="true" />
        </div>
      </div>
      <div className="field">
        <label className="field-label" htmlFor="sound-volume">Громкость {Math.round(prefs.volume * 100)}%</label>
        <input data-tip="Громкость сигнала"
          id="sound-volume"
          type="range"
          min="0"
          max="1"
          step="0.1"
          value={prefs.volume}
          onChange={(event) => onChange({ ...prefs, volume: Number(event.target.value) })}
        />
      </div>
      <button data-tip="Проиграть выбранный сигнал" className="btn btn-secondary btn-sm" type="button" onClick={onPlay}>
        <i className="i i-play" aria-hidden="true" />Прослушать
      </button>
    </div>
  )
}

/** Левая колонка S8: чат-строки, матрица каналов и звук. */
function ChannelsSection({ model }) {
  const { lines, status, error, prefs, lastDelivery, unlocked, onToggle, onShow, onChange, onPlay } = model
  return (
    <section className="spec-col" aria-label="Чат-строки, каналы и звук">
      <div className="spec-label">Чат-строки</div>
      <ChatSurface lines={lines} status={status} error={error} />

      <div className="spec-label">Матрица «событие × канал»</div>
      <MatrixTable prefs={prefs} onToggle={onToggle} onShow={onShow} />
      <p className="notif-hint">{deliveryText(lastDelivery)}</p>

      <div className="spec-label">Звук</div>
      <SoundControls prefs={prefs} onChange={onChange} onPlay={onPlay} />
      <p className="notif-hint">
        {unlocked ? 'жест был: звук разрешён' : 'звук молчит до первого клика - это ограничение браузера'}
      </p>
    </section>
  )
}

/** Правая колонка S8: центр уведомлений и живой тост-стек. */
function CenterColumn({ model, toasts, onOpen, onOpenCard, onDismiss }) {
  return (
    <div className="notif-col">
      <section aria-label="Центр уведомлений">
        <div className="spec-label">Центр уведомлений</div>
        <NotificationCenterPanel model={model} onOpen={onOpen} />
      </section>

      <section aria-label="Тост">
        <div className="spec-label">Тост</div>
        <ToastStack toasts={toasts} onDismiss={onDismiss} onOpenCard={onOpenCard} />
        {toasts.length ? null : (
          <p className="notif-hint">Тостов нет: включи событие в матрице и нажми «Показать» - тост появится здесь и скроется через 6 с.</p>
        )}
      </section>
    </div>
  )
}

/**
 * Экран S8 «Уведомления»: центр у колокола, тост-стек, чат-строка и предпочтения.
 * transport - клиент панели (по умолчанию createTransport).
 */
export function NotificationsPage({ transport: provided }) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const model = useNotifications(transport)
  const [openCardId, setOpenCardId] = useState(null)
  const [prefs, setPrefs] = useState(readPrefs)
  const { unlocked, unlock } = useAudioUnlock()
  const { toasts, push, dismiss } = useToastQueue()
  const [lines, setLines] = useState([])
  const [lastDelivery, setLastDelivery] = useState(null)
  const lineSeq = useRef(0)

  function update(next) {
    setPrefs(next)
    writePrefs(next)
  }

  function toggleChannel(eventId, channel) {
    update({
      ...prefs,
      matrix: { ...prefs.matrix, [eventId]: { ...prefs.matrix[eventId], [channel]: !prefs.matrix[eventId][channel] } },
    })
  }

  function showEvent(eventId) {
    setLastDelivery(deliverNotification(eventId, prefs, {
      notify: (item) => setLines((prev) => [{ key: 'demo-' + lineSeq.current++, ...item }, ...prev].slice(0, 5)),
      toast: (kind, title, text, extra) => push({ kind, title, text, ...extra }),
      play: playNotificationSound,
      unlocked,
    }))
  }

  function openNotification(item) {
    if (item.cardId) setOpenCardId(item.cardId)
    void model.markRead(item.id)
  }

  const chatLines = [
    ...lines,
    ...model.list.slice(0, 3).map((item) => ({ key: item.id, kind: item.kind, text: item.text })),
  ]

  return (
    <main className="orch-notif-ui notif-page">
      <style>{NOTIFICATIONS_CSS}</style>
      <div className="notif-wrap">
        <header className="notif-page-head">
          <span className="eyebrow">S8 · уведомления</span>
          <h1>Уведомления</h1>
          <p>Тост, чат-строка и центр уведомлений.</p>
        </header>

        <div className="notif-grid">
          <ChannelsSection
            model={{
              lines: chatLines,
              status: model.state.status,
              error: model.state.error,
              prefs,
              lastDelivery,
              unlocked,
              onToggle: toggleChannel,
              onShow: showEvent,
              onChange: update,
              onPlay: () => { unlock(); playNotificationSound(prefs.sound, prefs.volume) },
            }}
          />
          <CenterColumn
            model={model}
            toasts={toasts}
            onOpen={openNotification}
            onOpenCard={setOpenCardId}
            onDismiss={dismiss}
          />
        </div>
      </div>

      {openCardId ? <CardDrawer cardId={openCardId} transport={transport} onClose={() => setOpenCardId(null)} /> : null}
    </main>
  )
}

export const path = '/notifications'
export const label = 'Уведомления'
export const Component = NotificationsPage

export default { path, label, Component }
