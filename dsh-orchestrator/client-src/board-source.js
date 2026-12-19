/**
 * Единый источник доски для панелей: один снимок /board на всех подписчиков
 * (Доска и боковая панель в одном окне), тихое обновление по интервалу, по
 * возврату вкладки/фокусу и после мутаций.
 *
 * Снимок не гасится на время повтора (stale-while-revalidate): сбой обновления
 * оставляет последнюю доску на экране с пометкой stale, а не переводит экран в
 * ошибку. Ошибка - только когда показывать ещё нечего.
 */
import { useMemo, useSyncExternalStore } from 'react'

import { normalizeBoard } from './board-data.js'

/** Интервал тихого обновления: 8 с - в диапазоне карточки (5-10 с). */
export const BOARD_REFRESH_MS = 8000

/** Минимальный зазор между автоматическими запросами: focus после клика не дублирует поллинг. */
export const BOARD_MIN_GAP_MS = 1000

/** Ошибка транспорта -> копия состояния S10: заголовок, причина, подсказка. */
function describeError(cause) {
  const message = cause?.message ?? String(cause)
  if (cause?.code === 'NOT_CONNECTED') {
    return {
      title: 'Доска не подключена',
      message,
      hint: 'У инструмента board нет роута панели: проверьте, что плагин оркестратора загружен.',
    }
  }
  return { title: 'Не удалось загрузить доску', message }
}

/**
 * Источник доски: подписки, снимок и обновления.
 * @param {object} transport - клиент панели, у него есть board().
 * @param {object} options - intervalMs, document/window (события вкладки), now,
 *   setInterval/clearInterval (подмена таймеров в тестах), minRefreshGapMs.
 */
export function createBoardSource(transport, options = {}) {
  const {
    intervalMs = BOARD_REFRESH_MS,
    document: doc = globalThis.document,
    window: win = globalThis.window,
    now = () => Date.now(),
    setInterval: setTimer = (callback, ms) => globalThis.setInterval(callback, ms),
    clearInterval: clearTimer = (id) => globalThis.clearInterval(id),
    minRefreshGapMs = BOARD_MIN_GAP_MS,
  } = options

  const listeners = new Set()
  let snapshot = { status: 'loading' }
  let inflight = null
  let lastStartedAt = 0
  let timer = null
  let listening = false

  function publish(next) {
    snapshot = next
    for (const listener of [...listeners]) listener()
  }

  /** Запрос /board: один на всех, с зазором для автоматических повторов. */
  function load({ force = false } = {}) {
    if (inflight) return inflight
    const startedAt = now()
    if (!force && lastStartedAt && startedAt - lastStartedAt < minRefreshGapMs) return Promise.resolve(snapshot)
    lastStartedAt = startedAt
    inflight = Promise.resolve()
      .then(() => transport.board())
      .then((answer) => {
        const data = normalizeBoard(answer)
        publish({
          status: data.columns.length ? 'ready' : 'empty',
          data,
          error: null,
          updatedAt: now(),
          stale: false,
        })
        return data
      })
      .catch((cause) => {
        const error = describeError(cause)
        // SWR: снимок под ошибкой не гасится, доска остаётся до восстановления связи.
        publish(snapshot.data
          ? { ...snapshot, stale: true, error }
          : { status: cause?.code === 'OFFLINE' ? 'offline' : 'error', error, updatedAt: 0 })
        return null
      })
      .finally(() => { inflight = null })
    return inflight
  }

  /** Принудительное обновление: ручная кнопка, повтор после ошибки, мутация. */
  const refresh = () => load({ force: true })

  function onVisibility() {
    if (!doc?.hidden) load()
  }

  function onFocus() {
    load()
  }

  function listen() {
    if (listening) return
    listening = true
    doc?.addEventListener?.('visibilitychange', onVisibility)
    win?.addEventListener?.('focus', onFocus)
    timer = setTimer(() => { if (!doc?.hidden) load() }, intervalMs)
  }

  function unlisten() {
    if (!listening) return
    listening = false
    doc?.removeEventListener?.('visibilitychange', onVisibility)
    win?.removeEventListener?.('focus', onFocus)
    if (timer !== null) clearTimer(timer)
    timer = null
  }

  /** Первая загрузка или проверка свежести уже имеющегося снимка. */
  function ensureFresh() {
    if (!snapshot.data) return load()
    if (now() - (snapshot.updatedAt ?? 0) >= intervalMs) return load()
    return Promise.resolve(snapshot)
  }

  function subscribe(listener) {
    listeners.add(listener)
    if (listeners.size === 1) listen()
    // Каждая новая подписка проверяет свежесть: источник мог простаивать без слушателей.
    ensureFresh()
    return () => {
      listeners.delete(listener)
      if (listeners.size === 0) unlisten()
    }
  }

  return Object.freeze({
    subscribe,
    getSnapshot: () => snapshot,
    refresh,
    /** Закрыть источник вручную (тесты и выгрузка экрана): таймер и события снимаются. */
    stop: unlisten,
  })
}

const shared = new WeakMap()

/**
 * Один источник на транспорт: Доска и боковая панель, смонтированные в одном
 * окне с общим транспортом, видят один снимок и одно обновление. Разные окна
 * (standalone-сайдбар) сходятся поллингом за интервал.
 */
export function sharedBoardSource(transport) {
  if (transport === null || (typeof transport !== 'object' && typeof transport !== 'function')) {
    return createBoardSource(transport)
  }
  let source = shared.get(transport)
  if (!source) {
    source = createBoardSource(transport)
    shared.set(transport, source)
  }
  return source
}

/** Хук снимка доски: [state, refresh]; state - {status, data?, error?, updatedAt?, stale?}. */
export function useBoardSource(transport) {
  const source = useMemo(() => sharedBoardSource(transport), [transport])
  const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot)
  return [snapshot, source.refresh]
}
