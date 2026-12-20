/**
 * Фокус-ловушка диалогов панели: один набор фокусируемых элементов для Tab.
 * Отдельный модуль, потому что drawer нужен trapTabKey, а components.jsx
 * тянет notifications.jsx, который снова тянет drawer - получался цикл.
 */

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
  // Фокус на самом контейнере - тоже край: Shift+Tab с него не должен уходить наружу.
  const onRoot = active === root
  if (event.shiftKey && (outside || onRoot || active === first)) {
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