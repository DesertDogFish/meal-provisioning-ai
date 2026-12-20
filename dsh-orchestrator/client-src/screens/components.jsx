/**
 * Общие компоненты панели - один вход для экранов, без копий.
 * StateView и ToastStack уже живут в states.jsx и notifications.jsx:
 * здесь только переэкспорт. Остальное (чип карточки события, тултип,
 * оверлей drawer с фокус-ловушкой, drawer'ы Triage/релиза) - один раз здесь.
 * CSS - styles/components-css.js (префикс .orch-ui-).
 */
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

import { StateSkeleton, StateView } from './states.jsx'
import { ToastStack } from './notifications.jsx'
import { TOOLTIP_CSS } from '../styles/components-css.js'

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
    <button data-tip={title}
      type="button" className="orch-ui-event-link" title={title} aria-label={title}
      onClick={(event) => { event.stopPropagation(); onOpen(cardId, event.currentTarget) }}
      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation() }}
    >
      {cardId}
    </button>
  )
}

/** id пузыря подсказки: стабилен на инстанс слоя и годится как IDREF. */
function tooltipIdOf(id) {
  return 'orch-tooltip-' + String(id).replace(/[^a-zA-Z0-9_-]/g, '')
}

/** Ближайший триггер подсказки: data-tip можно вешать и на обёртку (label тумблера). */
function tipTriggerOf(target) {
  const explicit = target?.closest?.('[data-tip]')
  if (explicit) return explicit
  return target?.closest?.('button[aria-label], a[aria-label], summary[aria-label], [role="button"][aria-label], [role="switch"][aria-label], [role="tab"][aria-label]') ?? null
}

/** Элемент, который получает описание: у label-обёртки это вложенный контрол (его и фокусят). */
function describedTargetOf(trigger) {
  return trigger?.matches?.('label')
    ? trigger.querySelector('input, select, textarea, button') ?? trigger
    : trigger
}

/**
 * Текст подсказки: явный data-tip главнее; у интерактивного элемента без него
 * показываем готовый aria-label как визуальную подсказку (имя уже озвучено -
 * не дублируем его в aria-describedby).
 */
function tipTextOf(trigger) {
  const explicit = trigger.getAttribute('data-tip')
  if (explicit) return { text: explicit, described: true }
  const role = trigger.getAttribute('role')
  const control = trigger.tagName === 'BUTTON' || trigger.tagName === 'A' || trigger.tagName === 'SUMMARY' || role === 'button' || role === 'switch' || role === 'tab'
  const label = trigger.getAttribute('aria-label')
  return control && label ? { text: label, described: false } : null
}

/** aria-describedby с id подсказки (или без него): чужие id сохраняются, дублей нет. */
function withDescribedBy(element, id, on) {
  const ids = (element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
  const rest = ids.filter((item) => item !== id)
  const next = on ? [...rest, id] : rest
  if (next.length) element.setAttribute('aria-describedby', next.join(' '))
  else element.removeAttribute('aria-describedby')
}

/**
 * Тултип: тонкая обёртка над data-tip - сам пузырь рисует TooltipLayer.
 * @param {{label: string, children: React.ReactElement}} props
 */
export function Tooltip({ label, children }) {
  return React.cloneElement(children, { 'data-tip': label })
}

/**
 * Слой подсказок: один на корень панели. Слушает document, поэтому подсказка
 * работает у любого элемента с data-tip без обёрток и порталов:
 * - наведение мыши (с задержкой, чтобы не мигало на быстром проходе),
 * - фокус с клавиатуры (сразу; клик мышью подсказку не открывает),
 * - удержание пальцем или стилусом (~0.45 с, контекстное меню не мешает),
 * - Esc, прокрутка и resize скрывают; пузырь position: fixed, его не режут
 *   overflow-контейнеры, а по краям окна он переворачивается и прижимается.
 * Текст связан с активным триггером через aria-describedby (role="tooltip"),
 * при скрытии атрибут снимается, чужие aria-describedby не задеваются.
 */
export function TooltipLayer({ showDelay = 120, hideDelay = 60, holdDelay = 450 } = {}) {
  const [tip, setTip] = useState(null)
  const [position, setPosition] = useState(null)
  const bubbleRef = useRef(null)
  const tipId = tooltipIdOf(useId())

  useEffect(() => {
    const doc = globalThis.document
    if (!doc?.addEventListener) return undefined
    let showTimer = null
    let hideTimer = null
    let holdTimer = null
    let current = null
    let currentDescribed = false
    let touchTrigger = null
    let pointerActive = false

    const clearShow = () => { if (showTimer) clearTimeout(showTimer); showTimer = null }
    const clearHide = () => { if (hideTimer) clearTimeout(hideTimer); hideTimer = null }
    const clearHold = () => { if (holdTimer) clearTimeout(holdTimer); holdTimer = null }

    const hide = () => {
      clearShow(); clearHide(); clearHold()
      if (current && currentDescribed) withDescribedBy(describedTargetOf(current), tipId, false)
      current = null
      currentDescribed = false
      setTip(null)
    }

    const show = (trigger) => {
      const resolved = tipTextOf(trigger)
      if (!resolved || current === trigger) return
      clearShow(); clearHide()
      if (current && currentDescribed) withDescribedBy(describedTargetOf(current), tipId, false)
      current = trigger
      currentDescribed = resolved.described
      if (resolved.described) withDescribedBy(describedTargetOf(trigger), tipId, true)
      setTip({ text: resolved.text, described: resolved.described, rect: trigger.getBoundingClientRect() })
    }

    const scheduleShow = (trigger, delay) => {
      if (current === trigger) return
      clearShow(); clearHide()
      showTimer = setTimeout(() => { showTimer = null; show(trigger) }, delay)
    }

    const scheduleHide = (delay = hideDelay) => {
      clearShow(); clearHold(); clearHide()
      hideTimer = setTimeout(() => { hideTimer = null; hide() }, delay)
    }

    const onPointerOver = (event) => {
      if (pointerActive) return
      const trigger = tipTriggerOf(event.target)
      if (trigger) scheduleShow(trigger, showDelay)
    }
    const onPointerOut = (event) => {
      const trigger = tipTriggerOf(event.target)
      if (!trigger) return
      if (event.relatedTarget && trigger.contains(event.relatedTarget)) return
      if (current === trigger) scheduleHide()
    }
    const onFocusIn = (event) => {
      if (pointerActive) return
      const trigger = tipTriggerOf(event.target)
      if (trigger) scheduleShow(trigger, 0)
    }
    const onFocusOut = (event) => {
      const trigger = tipTriggerOf(event.target)
      if (!trigger) return
      if (event.relatedTarget && trigger.contains(event.relatedTarget)) return
      if (current === trigger) scheduleHide(0)
    }
    const onPointerDown = (event) => {
      pointerActive = true
      if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return
      const trigger = tipTriggerOf(event.target)
      if (!trigger) return
      touchTrigger = trigger
      clearHold()
      holdTimer = setTimeout(() => { holdTimer = null; show(trigger) }, holdDelay)
    }
    const onPointerUp = () => {
      pointerActive = false
      clearHold()
      if (!touchTrigger) return
      touchTrigger = null
      scheduleHide(0)
    }
    const onKeyDown = (event) => {
      pointerActive = false
      if (event.key !== 'Escape' || !current) return
      event.preventDefault?.()
      hide()
    }
    const onScroll = () => { if (current) hide() }
    const onContextMenu = (event) => {
      if (current && touchTrigger) event.preventDefault()
    }

    doc.addEventListener('pointerover', onPointerOver)
    doc.addEventListener('pointerout', onPointerOut)
    doc.addEventListener('pointerdown', onPointerDown)
    doc.addEventListener('pointerup', onPointerUp)
    doc.addEventListener('pointercancel', onPointerUp)
    doc.addEventListener('focusin', onFocusIn)
    doc.addEventListener('focusout', onFocusOut)
    doc.addEventListener('keydown', onKeyDown)
    doc.addEventListener('scroll', onScroll, true)
    doc.addEventListener('contextmenu', onContextMenu)
    globalThis.addEventListener?.('resize', onScroll)
    return () => {
      clearShow(); clearHide(); clearHold()
      if (current && currentDescribed) withDescribedBy(describedTargetOf(current), tipId, false)
      current = null
      doc.removeEventListener('pointerover', onPointerOver)
      doc.removeEventListener('pointerout', onPointerOut)
      doc.removeEventListener('pointerdown', onPointerDown)
      doc.removeEventListener('pointerup', onPointerUp)
      doc.removeEventListener('pointercancel', onPointerUp)
      doc.removeEventListener('focusin', onFocusIn)
      doc.removeEventListener('focusout', onFocusOut)
      doc.removeEventListener('keydown', onKeyDown)
      doc.removeEventListener('scroll', onScroll, true)
      doc.removeEventListener('contextmenu', onContextMenu)
      globalThis.removeEventListener?.('resize', onScroll)
    }
  }, [showDelay, hideDelay, holdDelay, tipId])

  // Пузырь измеряется после рендера: сверху, если места хватает, иначе снизу;
  // по горизонтали прижимается к окну, чтобы не уезжать за край.
  useLayoutEffect(() => {
    if (!tip || !bubbleRef.current || !globalThis.document) return
    const width = globalThis.document.documentElement?.clientWidth || globalThis.innerWidth || 0
    const box = bubbleRef.current.getBoundingClientRect()
    const gap = 8
    const margin = 8
    const above = tip.rect.top - box.height - gap
    const place = above >= margin ? 'top' : 'bottom'
    const top = place === 'top' ? above : tip.rect.bottom + gap
    const centered = tip.rect.left + tip.rect.width / 2 - box.width / 2
    const left = width > 0
      ? Math.min(Math.max(margin, centered), Math.max(margin, width - box.width - margin))
      : centered
    setPosition((prev) => (prev && prev.top === top && prev.left === left && prev.place === place ? prev : { top, left, place }))
  }, [tip])

  return (
    <>
      <style>{TOOLTIP_CSS}</style>
      {tip ? (
        <div
          ref={bubbleRef} id={tipId} role="tooltip" aria-hidden={tip.described ? undefined : 'true'} className="orch-ui-tooltip"
          data-placement={position?.place ?? 'top'}
          style={{ top: position?.top ?? 0, left: position?.left ?? 0 }}
        >
          {tip.text}
        </div>
      ) : null}
    </>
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
                <button data-tip={'Открыть карточку ' + card.cardId} className="orch-ui-card" type="button" onClick={() => onOpenCard?.(card.cardId)}>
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
