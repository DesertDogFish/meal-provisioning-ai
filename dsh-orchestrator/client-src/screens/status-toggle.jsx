/**
 * k6006: кликабельная метка статуса - общее поведение доски и drawer.
 * Владелец ставит карточку на паузу и возобновляет её из панели: здесь решается,
 * какие статусы переключаются, какой патч уходит в card_change и как действие называется.
 * Метка - кнопка только там, где действие есть; остальные статусы - иконка без клика.
 */
import React from 'react'

/** Статусы владельческого переключения: работа и пауза. */
const WORKING = 'running'
const PAUSED = 'suspended'

/** Подписи статусов карточки для людей - те же, что в макете панели. */
export const STATUS_LABELS = Object.freeze({
  running: 'работает',
  suspended: 'приостановлена',
  blocked: 'заблокирована',
  waiting: 'ждёт',
  done: 'готово',
  failed: 'сбой',
})

const statusLabel = (status) => STATUS_LABELS[status] ?? status

/** Следующий статус метки: running -> suspended, suspended -> running, иначе null (клика нет). */
export function nextStatus(status) {
  if (status === WORKING) return PAUSED
  if (status === PAUSED) return WORKING
  return null
}

/** Патч card_change для смены статуса: пауза - ручная причина, возобновление - без причины. */
export function statusPatch(status) {
  return { status, statusReason: status === PAUSED ? 'manual' : null }
}

/** Название действия метки - title, aria-label и кнопка подтверждения.
 * Обратный статус неизвестен: у running действие - пауза, у всего остального - возобновление. */
export function statusActionTitle(status) {
  return status === WORKING ? 'Поставить на паузу' : 'Возобновить'
}

/** Вопрос подтверждения: карточка названа, действие - в инфинитиве. */
export function statusConfirmText(cardId, status) {
  return status === PAUSED ? 'Поставить ' + cardId + ' на паузу?' : 'Возобновить ' + cardId + '?'
}

/**
 * Метка статуса: running/suspended с onToggle - кнопка, остальные (и без обработчика) - иконка.
 * iconClass - стиль размера иконки экрана (tc-status, status-i--lg), data-status - канон статуса.
 */
export function StatusMark({ status = 'waiting', statusReason, iconClass = '', onToggle }) {
  const icon = 'i status-i' + (iconClass ? ' ' + iconClass : '')
  const next = onToggle ? nextStatus(status) : null
  if (!next) {
    return <i className={icon} data-status={status} role="img" aria-label={'Статус: ' + statusLabel(status)} title={statusReason || undefined} />
  }
  const title = statusActionTitle(status)
  return (
    <button data-tip={title}
      type="button"
      className="status-toggle"
      data-status={status}
      aria-label={'Статус: ' + statusLabel(status) + ' - ' + title}
      title={title}
      onClick={(event) => { event.stopPropagation(); onToggle(next) }}
    >
      <i className={icon} data-status={status} aria-hidden="true" />
    </button>
  )
}