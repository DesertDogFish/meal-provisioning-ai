/**
 * React-обёртки умного поллинга (ядро - polling.js).
 *
 * useSmartPolling ставит интервал только пока поверхность активна (вкладка
 * видима, окно в фокусе, корень панели в вьюпорте) и делает один догоняющий
 * refresh при возврате. useInView даёт подписке знать, виден ли корень панели:
 * скрытый сайдбар отписывается от источника и не держит таймер.
 */
import { useEffect, useRef, useState } from 'react'

import { createSmartPolling } from './polling.js'

/**
 * Поллинг, который спит, пока на поверхность не смотрят.
 *
 * @param {Function} callback - вызов на каждом тике и на догоне;
 * @param {number} intervalMs - период, мс (0 - поллинг не нужен);
 * @param {object} options
 *   enabled - внешний выключатель; immediate - первый вызов при старте;
 *   rootRef - ref корня панели (IntersectionObserver); document/window - подмена.
 * @returns {{current: (Element|null)}} ref, который надо повесить на корень панели.
 */
export function useSmartPolling(callback, intervalMs, options = {}) {
  const { enabled = true, immediate = false, rootRef: providedRoot, document: doc, window: win } = options
  const callbackRef = useRef(callback)
  callbackRef.current = callback
  const ownRef = useRef(null)
  const rootRef = providedRoot ?? ownRef

  useEffect(() => {
    if (!(intervalMs > 0)) return undefined
    const polling = createSmartPolling({
      callback: () => callbackRef.current?.(),
      intervalMs,
      enabled,
      immediate,
      document: doc,
      window: win,
    })
    polling.setRoot(rootRef.current)
    polling.start()
    return () => polling.stop()
  }, [doc, enabled, immediate, intervalMs, rootRef, win])

  return rootRef
}

/**
 * Виден ли элемент во вьюпорте. Без IntersectionObserver (фейки, старый хост)
 * считаем видимым - поллинг не должен глохнуть из-за неизвестного окружения.
 * @param {{current: (Element|null)}} ref
 * @param {Function} IntersectionObserverImpl - конструктор (подмена в тестах)
 */
export function useInView(ref, IntersectionObserverImpl = globalThis.IntersectionObserver) {
  const [inView, setInView] = useState(true)

  useEffect(() => {
    const element = ref?.current
    if (!element || typeof IntersectionObserverImpl !== 'function') return undefined
    const observer = new IntersectionObserverImpl((entries) => {
      const entry = entries[entries.length - 1]
      if (entry) setInView(entry.isIntersecting !== false)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [IntersectionObserverImpl, ref])

  return inView
}
