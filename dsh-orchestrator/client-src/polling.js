/**
 * Умный поллинг панели: интервал живёт только пока на поверхность смотрят.
 *
 * Поверхность активна, когда вкладка видима, окно в фокусе и (если задан корень
 * панели) корень пересекается с вьюпортом. На hidden/blur/уход из вьюпорта
 * таймер снимается; на возврате делается один догоняющий refresh и таймер
 * ставится снова. Так фоновые опросы не грузят систему, а вернувшаяся панель
 * быстро показывает свежие данные.
 *
 * Чистое ядро без React: события, таймеры, часы и IntersectionObserver
 * подменяются в тестах (client-src/polling.test.mjs).
 */

/** Документ видим: visibilityState, с фолбэком на hidden (старые хосты и фейки). */
export function isDocumentVisible(doc = globalThis.document) {
  if (!doc) return true
  // hidden - старый универсальный флаг; если он говорит «скрыто», не спорим с visibilityState.
  if (doc.hidden === true) return false
  if (typeof doc.visibilityState === 'string') return doc.visibilityState === 'visible'
  return true
}

/**
 * Окно в фокусе. В iframe панели document.hasFocus() ложно, когда фокус в
 * родительском окне, а «окно без фокуса» - это про верхнее окно: сначала
 * спрашиваем его. Чужой origin или отсутствие hasFocus - считаем окно фокусным,
 * чтобы не глушить поллинг из-за неизвестного окружения.
 */
export function isWindowFocused(doc = globalThis.document, win = globalThis.window) {
  let target = doc
  try {
    const topDocument = win?.top?.document
    if (topDocument) target = topDocument
  } catch { /* чужой origin: остаётся собственный документ */ }
  return typeof target?.hasFocus === 'function' ? target.hasFocus() : true
}

/** На поверхность смотрят: вкладка видима и окно в фокусе. */
export function isSurfaceActive(doc = globalThis.document, win = globalThis.window) {
  return isDocumentVisible(doc) && isWindowFocused(doc, win)
}

/**
 * Контроллер поллинга поверхности.
 *
 * @param {object} options
 *   callback - что делать на каждом тике;
 *   intervalMs - период, мс (<= 0 - поллинг выключен вызывающим);
 *   document/window - события вкладки и фокуса;
 *   setInterval/clearInterval - таймеры (подмена в тестах);
 *   now - часы для minGapMs;
 *   minGapMs - минимальный зазор между автоматическими вызовами (0 - без зазора);
 *   immediate - первый вызов сразу при старте, если поверхность активна;
 *   enabled - внешний выключатель (например, пока действие в полёте);
 *   root - корень панели для IntersectionObserver (необязателен);
 *   IntersectionObserver - конструктор (подмена в тестах).
 */
export function createSmartPolling(options = {}) {
  const {
    callback,
    intervalMs,
    document: doc = globalThis.document,
    window: win = globalThis.window,
    now = () => Date.now(),
    setInterval: setTimer = (fn, ms) => globalThis.setInterval(fn, ms),
    clearInterval: clearTimer = (id) => globalThis.clearInterval(id),
    minGapMs = 0,
    immediate = false,
    enabled = true,
    root = null,
    IntersectionObserver: Observer = globalThis.IntersectionObserver,
  } = options

  let started = false
  let timer = null
  let lastRunAt = 0
  let inView = true
  let observer = null
  let observedRoot = null
  let isEnabled = enabled
  // Фокус держим по событиям: hasFocus() в момент blur мог ещё не обновиться.
  let windowFocused = isWindowFocused(doc, win)

  const active = () => intervalMs > 0 && isEnabled && inView && windowFocused && isDocumentVisible(doc)

  /** Один вызов с зазором: догон и тик не дублируют запрос сразу после ручного. */
  function run() {
    const at = now()
    if (minGapMs && lastRunAt && at - lastRunAt < minGapMs) return false
    lastRunAt = at
    callback()
    return true
  }

  function stopTimer() {
    if (timer === null) return
    clearTimer(timer)
    timer = null
  }

  function tick() {
    if (active()) run()
  }

  /** Привести состояние к активности: пауза снимает таймер, старт его ставит. */
  function sync({ catchUp = false } = {}) {
    if (!started) return
    if (!active()) {
      stopTimer()
      return
    }
    if (timer !== null) return
    if (catchUp) run()
    timer = setTimer(tick, intervalMs)
  }

  /** Возврат на поверхность: один догоняющий refresh и таймер, без второго интервала. */
  function wake() {
    if (!started) return
    if (!active()) {
      stopTimer()
      return
    }
    run()
    if (timer === null) timer = setTimer(tick, intervalMs)
  }

  function onVisibility() {
    if (!isDocumentVisible(doc)) {
      sync()
      return
    }
    // Возврат вкладки: фокус мог вернуться без отдельного события focus.
    windowFocused = isWindowFocused(doc, win)
    if (windowFocused) wake()
    else sync()
  }

  function onFocus() {
    windowFocused = true
    wake()
  }

  function onBlur() {
    windowFocused = false
    sync()
  }

  /** Наблюдение за корнем панели: скрытый/вне вьюпорта корень останавливает поллинг. */
  function setRoot(element) {
    const next = element ?? null
    if (next === observedRoot) return
    observer?.disconnect?.()
    observer = null
    observedRoot = next
    inView = true
    if (next && typeof Observer === 'function') {
      observer = new Observer((entries) => {
        const entry = entries[entries.length - 1]
        if (!entry) return
        const nextInView = entry.isIntersecting !== false
        if (nextInView === inView) return
        inView = nextInView
        if (inView) wake()
        else sync()
      })
      observer.observe?.(next)
    }
    sync()
  }

  function setEnabled(value) {
    if (isEnabled === Boolean(value)) return
    isEnabled = Boolean(value)
    sync()
  }

  function start() {
    if (started) return
    started = true
    // Старт после паузы: фокус мог вернуться без события - сверяемся с документом.
    windowFocused = isWindowFocused(doc, win)
    doc?.addEventListener?.('visibilitychange', onVisibility)
    win?.addEventListener?.('focus', onFocus)
    win?.addEventListener?.('blur', onBlur)
    if (root != null && root !== observedRoot) setRoot(root)
    sync({ catchUp: immediate })
  }

  function stop() {
    if (!started) return
    started = false
    doc?.removeEventListener?.('visibilitychange', onVisibility)
    win?.removeEventListener?.('focus', onFocus)
    win?.removeEventListener?.('blur', onBlur)
    stopTimer()
    observer?.disconnect?.()
    observer = null
    observedRoot = null
  }

  return {
    start,
    stop,
    setRoot,
    setEnabled,
    isActive: active,
    isPolling: () => timer !== null,
  }
}

/**
 * Один запуск, когда поверхность впервые станет активной: вкладка видима и
 * окно в фокусе. Если уже активна - запускает сразу. Возвращает функцию отмены.
 * Нужен для прогрева лент при открытии панели: в фоне ничего не запрашиваем.
 *
 * @param {Function} callback - что выполнить один раз;
 * @param {object} options - document/window (подмена в тестах).
 */
export function runWhenActive(callback, options = {}) {
  const { document: doc = globalThis.document, window: win = globalThis.window } = options

  let done = false
  let focused = isWindowFocused(doc, win)

  const active = () => focused && isDocumentVisible(doc)

  function cleanup() {
    doc?.removeEventListener?.('visibilitychange', onVisibility)
    win?.removeEventListener?.('focus', onFocus)
    win?.removeEventListener?.('blur', onBlur)
  }

  function check() {
    if (done || !active()) return
    done = true
    cleanup()
    callback()
  }

  function onVisibility() {
    focused = isWindowFocused(doc, win)
    check()
  }
  function onFocus() {
    focused = true
    check()
  }
  function onBlur() { focused = false }

  doc?.addEventListener?.('visibilitychange', onVisibility)
  win?.addEventListener?.('focus', onFocus)
  win?.addEventListener?.('blur', onBlur)

  check()
  return () => {
    done = true
    cleanup()
  }
}

