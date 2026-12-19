/**
 * Общие компоненты панели - один вход для экранов, без копий.
 * StateView и ToastStack уже живут в states.jsx и notifications.jsx:
 * здесь только переэкспорт. Остальное (чип карточки события, тултип,
 * оверлей drawer с фокус-ловушкой, drawer'ы Triage/релиза) - один раз здесь.
 * CSS - styles/components-css.js (префикс .orch-ui-).
 */
import React, { useEffect, useId, useRef } from 'react'

import { StateSkeleton, StateView } from './states.jsx'
import { ToastStack } from './notifications.jsx'

/** S10 · состояния экрана. Реализация одна - states.jsx. */
export { StateSkeleton, StateView }
/** S8 · тосты. Реализация одна - notifications.jsx. */
export { ToastStack }

/** Что браузер считает фокусируемым для Tab - тот же набор использует ловушка. */
export const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Фокусируемые элементы контейнера в порядке Tab; скрытые от a11y - мимо. */
export function focusableWithin(root) {
  if (!root) return []
  return [...root.querySelectorAll(FOCUSABLE)].filter((node) => node.isConnected && !node.hidden && node.getAttribute('aria-hidden') !== 'true')
}

/** Ловушка Tab: на краю списка фокус идёт по кругу. true - край обработан. */
export function trapTabKey(root, event) {
  if (!root || event.key !== 'Tab') return false
  const nodes = focusableWithin(root)
  if (!nodes.length) {
    event.preventDefault()
    root.focus?.()
    return true
  }
  const first = nodes[0]
  const last = nodes[nodes.length - 1]
  const active = root.ownerDocument?.activeElement
  const outside = !root.contains(active)
  if (event.shiftKey && (outside || active === first)) {
    event.preventDefault()
    last.focus()
    return true
  }
  if (!event.shiftKey && (outside || active === last)) {
    event.preventDefault()
    first.focus()
    return true
  }
  return false
}

/**
 * Оверлей drawer: подложка и диалог с фокус-ловушкой.
 * props: label? или labelledBy? - доступное имя; side - right|left; className -
 * классы панели; onClose - Esc, подложка, крестик; children - тело.
 * Фокус входит в панель, Tab ходит по кругу, при закрытии возвращается на триггер.
 */
export function DrawerOverlay({ label, labelledBy, side = 'right', className = '', onClose, children }) {
  const ref = useRef(null)
  const restore = useRef(null)

  useEffect(() => {
    restore.current = globalThis.document?.activeElement ?? null
    const first = focusableWithin(ref.current)[0] ?? ref.current
    first?.focus?.()
    return () => {
      const target = restore.current
      if (target?.isConnected) target.focus?.()
    }
  }, [])

  const onKeyDown = (event) => {
    if (event.key !== 'Escape') return trapTabKey(ref.current, event)
    event.stopPropagation()
    onClose?.()
  }

  return (
    <div className={'orch-ui-drawer-layer is-' + side}>
      <div className="orch-ui-backdrop" aria-hidden="true" onClick={onClose} />
      <aside
        ref={ref} className={'orch-ui-drawer ' + className} role="dialog" aria-modal="true"
        aria-label={labelledBy ? undefined : label} aria-labelledby={labelledBy}
        tabIndex={-1} onKeyDown={onKeyDown}
      >
        {children}
      </aside>
    </div>
  )
}

/** Крестик закрытия: рисунок i-x макета без зависимости от масок иконок. */
function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

/**
 * Чип cardId в ленте события: кнопка, клик отдаёт карточку и триггер
 * (drawer вернёт на него фокус при закрытии).
 * @param {{cardId: string, onOpen: (cardId: string, trigger: HTMLElement) => void}} props
 */
export function EventCardLink({ cardId, onOpen }) {
  const title = 'Открыть карточку ' + cardId
  return (
    <button
      type="button" className="orch-ui-event-link" title={title} aria-label={title}
      onClick={(event) => { event.stopPropagation(); onOpen(cardId, event.currentTarget) }}
      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation() }}
    >
      {cardId}
    </button>
  )
}

/**
 * Тултип: пузырь на наведении и фокусе, текст связан с триггером
 * через aria-describedby (role="tooltip").
 * @param {{label: string, children: React.ReactElement}} props
 */
export function Tooltip({ label, children }) {
  const id = useId()
  const described = [children.props?.['aria-describedby'], id].filter(Boolean).join(' ')
  return (
    <span className="orch-ui-tip">
      {React.cloneElement(children, { 'aria-describedby': described })}
      <span className="orch-ui-tip-bubble" role="tooltip" id={id}>{label}</span>
    </span>
  )
}

/**
 * Флайаут разбора Triage: левый drawer над доской. Тело (оценка, потоки,
 * декомпозиция) передаёт экран - общий слой отвечает за оверлей, фокус,
 * шапку и низ.
 * @param {{title?: string, count?: number, onClose?: () => void, footer?: React.ReactNode, children: React.ReactNode}} props
 */
export function TriageFlyout({ title = 'Разбор Triage', count, onClose, footer, children }) {
  return (
    <DrawerOverlay label="Разбор карточки в Triage" side="left" className="orch-ui-triage" onClose={onClose}>
      <div className="orch-ui-drawer-head">
        <h2 className="orch-ui-drawer-title">
          {title}
          {count != null ? <span className="orch-ui-count">{count}</span> : null}
        </h2>
        <button className="orch-ui-close" type="button" aria-label="Свернуть Triage" onClick={onClose}><CloseIcon /></button>
      </div>
      <div className="orch-ui-drawer-body">{children}</div>
      {footer ? <div className="orch-ui-drawer-foot">{footer}</div> : null}
    </DrawerOverlay>
  )
}

/**
 * Drawer релиза: версия, статус, метрики и карточки релиза. Данные приходят
 * разобранными экраном релизов - общий слой не знает store.
 * @param {{
 *   release: {id: string, version: string, status: string, statusLabel?: string, meta?: Array<{label: string, value: React.ReactNode}>},
 *   cards?: Array<{cardId: string, title?: string, column?: string}>,
 *   onClose?: () => void,
 *   onOpenCard?: (cardId: string) => void,
 * }} props
 */
export function ReleaseDrawer({ release, cards = [], onClose, onOpenCard }) {
  const titleId = useId()
  return (
    <DrawerOverlay labelledBy={titleId} className="orch-ui-release" onClose={onClose}>
      <div className="orch-ui-drawer-head">
        <span className="orch-ui-card-id">{release.id}</span>
        <span className="orch-ui-status" data-status={release.status}>{release.statusLabel ?? release.status}</span>
        <button className="orch-ui-close" type="button" aria-label="Закрыть" onClick={onClose}><CloseIcon /></button>
        <h2 className="orch-ui-drawer-title" id={titleId}>Релиз {release.version}</h2>
      </div>
      <div className="orch-ui-drawer-body">
        {release.meta?.length ? (
          <dl className="orch-ui-meta" aria-label="Даты и объём релиза">
            {release.meta.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}
          </dl>
        ) : null}
        <h3 className="orch-ui-subtitle">Карточки релиза</h3>
        {cards.length ? (
          <ul className="orch-ui-card-list" aria-label={'Карточки релиза ' + release.version}>
            {cards.map((card) => (
              <li key={card.cardId}>
                <button className="orch-ui-card" type="button" onClick={() => onOpenCard?.(card.cardId)}>
                  <span className="orch-ui-card-id">{card.cardId}</span>
                  <span className="orch-ui-card-title">{card.title || 'Без названия'}</span>
                  {card.column ? <span className="orch-ui-card-meta">{card.column}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="orch-ui-empty" role="status">В релизе нет карточек.</p>}
      </div>
    </DrawerOverlay>
  )
}
