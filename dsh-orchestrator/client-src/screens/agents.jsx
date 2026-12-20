/**
 * 5A.2 · Агенты: live-статус пула - таблица «агент · статус · карточка · модель ·
 * последний контакт · действия», фильтр по статусу и автообновление с курсора.
 *
 * Порт страницы 5A.2 макета provisions/orchestrator-panel-app (Agents.tsx и его
 * AGENTS_CSS) на транспорт панели (../transport.js). Клиентские имена агентских
 * роутов - в AGENT_TOOLS; пока роутов нет, транспорт отвечает NOT_CONNECTED, и
 * экран честно пишет «Агенты не подключены», а не выдумывает пул. Мок-транспорт
 * в плагине запрещён: данные - только из /api/orchestrator/*.
 *
 * Контракт роутов (аргументы - как у инструментов хоста):
 *   agentStatus {}                -> { agents: Agent[], cursor?, at? }
 *   agentPing   { agent }         -> строка агента или { agent: Agent }
 *   agentRetire { agent, reason } -> строка агента или { agent: Agent }
 * Agent - строка live-статуса: id (или name), status running|idle|stale|dead|retired,
 * cardId, model, lastContactAt (или lastSeenAt/lastActionAt), arm 0|1|null.
 *
 * CSS живёт строкой в ../styles/agents-css.js: esbuild не грузит .css.
 */
import React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { readFeedCache, writeFeedCache } from '../feed-cache.js'
import { useSmartPolling } from '../polling-hooks.js'
import AGENTS_CSS from '../styles/agents-css.js'
import { createTransport, isNotConnected, ToolError } from '../transport.js'
import { readUiPrefs, updateUiPrefs } from '../ui-prefs.js'
import { StateView, STATES_CSS } from './states.jsx'

/* ---------- контракт и словари ---------- */

/** Период автообновления: live-статус меняется минутами, не секундами. */
export const AGENT_REFRESH_MS = 5000

/** Живые статусы §13.6 плюс терминальный retired (схема v4, k4831). */
export const AGENT_STATUSES = Object.freeze(['running', 'idle', 'stale', 'dead', 'retired'])

export const AGENT_STATUS_LABELS = Object.freeze({
  running: 'идёт',
  idle: 'ждёт',
  stale: 'висит',
  dead: 'упал',
  retired: 'выведен',
})

/** Клиентские имена агентских роутов в ROUTES транспорта (camelCase, как flowEvent). */
export const AGENT_TOOLS = Object.freeze({
  list: 'agentStatus',
  ping: 'agentPing',
  stop: 'agentStop',
  handover: 'agentHandover',
  retire: 'agentRetire',
})

/** Роуты подвкладки «Пул» (k5935): список доступности моделей и ручная проба. */
export const POOL_TOOLS = Object.freeze({
  list: 'pool',
  probe: 'poolProbe',
})

/** Подписи видов окна лимита провайдера. */
export const AVAILABILITY_WINDOW_LABELS = Object.freeze({
  minute: 'минута',
  '5min': '5 минут',
  hour: 'час',
  '5hour': '5 часов',
  day: 'день',
  week: 'неделя',
  month: 'месяц',
  custom: 'своё окно',
})

/** Статусы модели в подвкладке «Пул». */
export const POOL_STATE_LABELS = Object.freeze({
  active: 'активна',
  cooldown: 'cooldown',
})

export class PoolDataError extends Error {
  constructor(message) {
    super(message)
    this.name = 'PoolDataError'
    this.code = 'MALFORMED'
  }
}

const poolMalformed = (message) => {
  throw new PoolDataError(message)
}

/** Число секунд остатка -> компактная строка «1 мин 30 с», «2 ч 5 мин», «3 д 4 ч». */
export function formatRemaining(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '—'
  const total = Math.round(seconds)
  if (total < 60) return total + ' с'
  if (total < 3600) {
    const min = Math.floor(total / 60)
    const sec = total % 60
    return sec ? min + ' мин ' + sec + ' с' : min + ' мин'
  }
  if (total < 86400) {
    const hours = Math.floor(total / 3600)
    const min = Math.floor((total % 3600) / 60)
    return min ? hours + ' ч ' + min + ' мин' : hours + ' ч'
  }
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  return hours ? days + ' д ' + hours + ' ч' : days + ' д'
}

const pad2 = (n) => String(n).padStart(2, '0')

/** Момент until: сегодня - HH:MM, другой день - DD.MM HH:MM (локальное время). */
export function formatUntil(iso, now = Date.now()) {
  const ms = Date.parse(iso ?? '')
  if (!Number.isFinite(ms)) return '—'
  const date = new Date(ms)
  const current = new Date(now)
  const time = pad2(date.getHours()) + ':' + pad2(date.getMinutes())
  if (date.getFullYear() === current.getFullYear() && date.getMonth() === current.getMonth() && date.getDate() === current.getDate()) {
    return time
  }
  return pad2(date.getDate()) + '.' + pad2(date.getMonth() + 1) + ' ' + time
}

/** Итог последней пробы для строки пула. */
export function formatProbeResult(result) {
  if (result === 'ok') return 'ок'
  if (result === 'fail') return 'сбой'
  if (result === 'error') return 'ошибка'
  return '—'
}

function parsePoolAvailability(value) {
  if (value === undefined || value === null) {
    return {
      available: true, state: 'active', scope: null, until: null, remainingSec: null,
      windowKind: null, reason: '', detail: '', source: null, streak: 0,
      lastProbeAt: null, lastProbeResult: null, lastProbeDetail: null,
    }
  }
  if (!isObject(value)) poolMalformed('Доступность модели - не объект')
  const state = value.state === 'cooldown' || value.available === false ? 'cooldown' : 'active'
  const remainingSec = typeof value.remainingSec === 'number' && Number.isFinite(value.remainingSec) ? value.remainingSec : null
  const until = textOf(value.until)
  return {
    available: state === 'active',
    state,
    scope: textOf(value.scope),
    until,
    remainingSec: state === 'cooldown' ? remainingSec : null,
    windowKind: textOf(value.windowKind),
    reason: typeof value.reason === 'string' ? value.reason : '',
    detail: typeof value.detail === 'string' ? value.detail : '',
    source: textOf(value.source),
    streak: typeof value.streak === 'number' && Number.isFinite(value.streak) ? value.streak : 0,
    lastProbeAt: textOf(value.lastProbeAt),
    lastProbeResult: textOf(value.lastProbeResult),
    lastProbeDetail: textOf(value.lastProbeDetail),
  }
}

/** Строка модели пула из GET /pool. */
export function parsePoolModel(value) {
  if (!isObject(value)) poolMalformed('Модель пула - не объект')
  const model = textOf(value.model)
  if (!model) poolMalformed('У модели пула нет имени')
  const count = Number.isFinite(value.count) ? value.count : 0
  return {
    model,
    count,
    maxWorkers: Number.isFinite(value.maxWorkers) ? value.maxWorkers : count,
    supportsImages: value.supportsImages === true,
    status: textOf(value.status) ?? 'unknown',
    busy: Number.isFinite(value.busy) ? value.busy : 0,
    free: Number.isFinite(value.free) ? value.free : 0,
    availability: parsePoolAvailability(value.availability),
  }
}

/** Ответ GET /pool: {at, models: [...]}. */
export function parsePoolResponse(payload) {
  if (!isObject(payload)) poolMalformed('Ответ пула - не объект')
  if (!Array.isArray(payload.models)) poolMalformed('Ответ пула без списка моделей')
  return { at: textOf(payload.at), models: payload.models.map(parsePoolModel) }
}

/** Один снимок пула: общий вход экрана и прогрева кеша при открытии панели. */
export async function loadPoolFeed(transport) {
  return parsePoolResponse(await transport.call(POOL_TOOLS.list, {}))
}

/** Ошибка транспорта подвкладки «Пул» -> состояние S10. */
export function describePoolError(cause) {
  const message = cause?.message ?? String(cause)
  if (isNotConnected(cause)) {
    return {
      title: 'Пул не подключён',
      message,
      hint: 'У пуловых роутов нет панели: экран заполнится, когда оркестратор подключит pool/poolProbe.',
      notConnected: true,
    }
  }
  if (cause?.code === 'MALFORMED') {
    return { title: 'Ответ пула не по контракту', message, hint: 'Обновите панель и плагин оркестратора.' }
  }
  return { message }
}

/** Ошибка разбора ответа агентов: код MALFORMED, как у остальных экранов панели. */
export class AgentDataError extends Error {
  constructor(message) {
    super(message)
    this.name = 'AgentDataError'
    this.code = 'MALFORMED'
  }
}

const malformed = (message) => {
  throw new AgentDataError(message)
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

const textOf = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null)

export const isAgentStatus = (value) => typeof value === 'string' && AGENT_STATUSES.includes(value)

/* ---------- разбор ответов ---------- */

/**
 * Строка агента: id - имя экземпляра (store отдаёт name), lastContactAt - самый
 * свежий контакт; отсутствие необязательного поля честный null, а не догадка.
 */
export function parseAgent(value) {
  if (!isObject(value)) malformed('Агент - не объект')
  const id = textOf(value.id) ?? textOf(value.name)
  if (!id) malformed('У агента нет id')
  if (!isAgentStatus(value.status)) malformed('У агента ' + id + ' неизвестный статус')
  const arm = value.arm
  const stalled = value.stalled === true
    ? {
      stalled: true,
      stallMinutes: typeof value.stallMinutes === 'number' && Number.isFinite(value.stallMinutes) ? value.stallMinutes : null,
    }
    : {}
  const owner = textOf(value.owner)
  const ownerLabel = textOf(value.ownerLabel) ?? owner
  const sessionId = textOf(value.sessionId)
  const ownership = {
    ...(owner ? { owner } : {}),
    ...(ownerLabel ? { ownerLabel } : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(value.remote === true ? { remote: true } : {}),
    ...(value.live === false ? { live: false } : {}),
    ...(value.heartbeatStale === true ? { heartbeatStale: true } : {}),
  }
  return {
    id,
    status: value.status,
    cardId: textOf(value.cardId),
    model: textOf(value.model),
    lastContactAt: textOf(value.lastContactAt) ?? textOf(value.lastSeenAt) ?? textOf(value.lastActionAt),
    arm: arm === 0 || arm === 1 ? arm : null,
    ...ownership,
    ...stalled,
  }
}

/** Ответ списка: конверт с agents и необязательным курсором (у agent_status его нет). */
export function parseAgentsPage(payload) {
  if (!isObject(payload)) malformed('Ответ agentStatus - не объект')
  if (!Array.isArray(payload.agents)) malformed('Ответ agentStatus без списка агентов')
  const cursor = typeof payload.cursor === 'number' && Number.isFinite(payload.cursor) ? payload.cursor : null
  return { agents: payload.agents.map(parseAgent), cursor }
}

/** Строки без дублей по id: остаётся последняя версия, порядок - первого появления. */
export function dedupeById(items) {
  const byId = new Map()
  for (const item of items) byId.set(item.id, item)
  return [...byId.values()]
}

/** Относительное время контакта: «только что», «12 мин назад», «3 ч назад», «2 дн назад». */
export function formatContact(iso, now = Date.now()) {
  if (!iso) return '—'
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return '—'
  const ageMin = Math.floor((now - ms) / 60000)
  if (ageMin < 1) return 'только что'
  if (ageMin < 60) return ageMin + ' мин назад'
  const hours = Math.floor(ageMin / 60)
  if (hours < 24) return hours + ' ч назад'
  return Math.floor(hours / 24) + ' дн назад'
}

/** Счётчики фильтра: каждый статус, нули остаются - шкала видна целиком. */
export function statusCounts(agents) {
  const counts = { running: 0, idle: 0, stale: 0, dead: 0, retired: 0 }
  for (const agent of agents) counts[agent.status] += 1
  return counts
}

/* ---------- данные транспорта ---------- */

/** Список пула: курсор прошлого ответа уходит в следующий вызов. */
export async function loadAgents(transport, cursor = null) {
  const payload = await transport.call(AGENT_TOOLS.list, cursor === null ? {} : { cursor })
  return parseAgentsPage(payload)
}

/* ---------- состояния S10 ---------- */

/** Ошибка транспорта -> копия состояния S10: заголовок, причина, подсказка. */
export function describeError(cause) {
  const message = cause?.message ?? String(cause)
  if (isNotConnected(cause)) {
    return {
      title: 'Агенты не подключены',
      message,
      hint: 'У агентских инструментов нет роутов панели: экран заполнится, когда оркестратор подключит agentStatus/agentPing.',
      notConnected: true,
    }
  }
  if (cause?.code === 'MALFORMED') {
    return { title: 'Ответ агентов не по контракту', message, hint: 'Обновите панель и плагин оркестратора.' }
  }
  return { message }
}

/** Последний снимок: данные ready или сохранённые при ошибке/офлайне. */
function dataOf(state) {
  return state.status === 'ready' ? state.data : state.lastData
}

/** Ошибка вызова -> ToolError: у фейков и чужих ошибок код и текст тоже сохраняются. */
function toToolError(error) {
  if (error instanceof ToolError) return error
  return new ToolError(error?.code ?? 'ERROR', error?.message ?? String(error))
}

/** Строка агента в снимке экрана: замена по id, остальные строки не трогаются. */
function replaceAgent(state, next) {
  if (state.status !== 'ready') return state
  return { ...state, data: state.data.map((agent) => (agent.id === next.id ? next : agent)) }
}

/**
 * Загрузка пула с фоновым обновлением: тихий повтор не гасит таблицу скелетоном.
 * Пока действие в полёте, ответ списка не затирает оптимистичную строку.
 */
function useAgentsFeed(transport, refreshMs) {
  // Кеш ленты: возврат на экран показывает прошлый снимок сразу и тихо его обновляет.
  const cached = readFeedCache(transport, 'agents')
  const [state, setState] = useState(() => (cached ? { status: 'ready', data: cached.agents } : { status: 'loading' }))
  const [cursor, setCursor] = useState(cached?.cursor ?? null)
  const [refreshing, setRefreshing] = useState(false)
  const [pending, setPending] = useState({})
  const [actionError, setActionError] = useState(null)
  const cursorRef = useRef(cached?.cursor ?? null)
  const aliveRef = useRef(true)
  const inFlightRef = useRef(false)
  // Зеркало pending: защищает от двойного клика до перерисовки и от ответа поллинга в полёте.
  const pendingRef = useRef({})

  const load = useCallback(async (silent) => {
    if (inFlightRef.current) return
    inFlightRef.current = true
    if (silent) setRefreshing(true)
    else setState((prev) => ({ status: 'loading', lastData: dataOf(prev) }))
    try {
      const page = await loadAgents(transport, cursorRef.current)
      if (!aliveRef.current) return
      cursorRef.current = page.cursor
      setCursor(page.cursor)
      if (Object.keys(pendingRef.current).length) return
      // Строка агента уникальна по id: повтор в ответе сервера не размножает таблицу.
      const agents = dedupeById(page.agents)
      writeFeedCache(transport, 'agents', { agents, cursor: page.cursor })
      setState(agents.length ? { status: 'ready', data: agents } : { status: 'empty' })
    } catch (cause) {
      if (!aliveRef.current) return
      setState((prev) => ({
        status: cause?.code === 'OFFLINE' ? 'offline' : 'error',
        error: describeError(cause),
        lastData: dataOf(prev),
      }))
    } finally {
      inFlightRef.current = false
      if (aliveRef.current) setRefreshing(false)
    }
  }, [transport])

  const setPendingFor = useCallback((id, action) => {
    const next = { ...pendingRef.current }
    if (action) next[id] = action
    else delete next[id]
    pendingRef.current = next
    setPending(next)
  }, [])

  const applyAgent = useCallback((agent) => {
    setState((prev) => replaceAgent(prev, agent))
  }, [])

  /** Действие строки -> ответ инструмента -> откат снимка строки при ошибке. */
  const runAgentAction = useCallback(async (agent, action, run) => {
    if (pendingRef.current[agent.id]) return null
    setActionError(null)
    setPendingFor(agent.id, action)
    // Ретайр сразу показывает терминальный статус; пинг оставляет статус и помечается «пинг…».
    if (action === 'retire') applyAgent({ ...agent, status: 'retired', cardId: null })
    let failure = null
    try {
      await run()
    } catch (error) {
      failure = toToolError(error)
    } finally {
      setPendingFor(agent.id, null)
    }
    if (failure) {
      if (action === 'retire') applyAgent(agent)
      return failure
    }
    await load(true)
    return null
  }, [applyAgent, load, setPendingFor])

  const ping = useCallback(async (agent) => {
    const failure = await runAgentAction(agent, 'ping', () => transport.call(AGENT_TOOLS.ping, { agent: agent.id }))
    if (failure) setActionError(failure.message)
  }, [runAgentAction, transport])

  const retire = useCallback(
    (agent, reason) => runAgentAction(agent, 'retire', () => transport.call(AGENT_TOOLS.retire, { agent: agent.id, reason })),
    [runAgentAction, transport],
  )

  const stop = useCallback(
    (agent) => runAgentAction(agent, 'stop', () => transport.call(AGENT_TOOLS.stop, { agent: agent.id })),
    [runAgentAction, transport],
  )

  const handover = useCallback(async (agent, { reason, nextAgent }) => {
    if (pendingRef.current[agent.id]) return null
    setActionError(null)
    setPendingFor(agent.id, 'handover')
    let failure = null
    try {
      await transport.call(AGENT_TOOLS.handover, {
        card: agent.cardId,
        reason,
        ...(nextAgent ? { agent: nextAgent } : {}),
      })
    } catch (error) {
      failure = toToolError(error)
    } finally {
      setPendingFor(agent.id, null)
    }
    if (failure) return failure
    await load(true)
    return null
  }, [load, setPendingFor, transport])

  useEffect(() => {
    aliveRef.current = true
    // С кешем первый повтор тихий: таблица уже на экране, скелетон не мигает.
    void load(readFeedCache(transport, 'agents') !== undefined)
    return () => {
      aliveRef.current = false
    }
  }, [load, transport])

  const pendingCount = Object.keys(pending).length
  // Фоновое обновление идёт только пока на экран смотрят; пока действие в полёте - пауза.
  const pollRef = useSmartPolling(() => { void load(true) }, refreshMs, { enabled: pendingCount === 0 })

  // Ручное обновление: при наличии снимка - тихий повтор (таблица не гаснет,
  // кнопка показывает занятость); скелетон только на первой загрузке.
  const reload = useCallback(() => {
    void load(dataOf(state) !== undefined)
  }, [load, state])

  const dismissActionError = useCallback(() => setActionError(null), [])

  return { state, cursor, refreshing, reload, pending, actionError, dismissActionError, ping, stop, handover, retire, pollRef }
}

/* ---------- части экрана ---------- */

/**
 * Бейдж канала: у панели нет realtime-клиента, поэтому он показывает то же,
 * что realtimeBadge('idle', null) макета - «канал выкл», без выдуманного live.
 */
const CHANNEL_BADGE = Object.freeze({
  label: 'канал выкл',
  title: 'Realtime-канал не подключён',
  style: Object.freeze({
    display: 'inline-flex',
    alignItems: 'center',
    height: 20,
    padding: '0 6px',
    borderRadius: 'var(--r-chip)',
    fontSize: 'var(--fs-micro)',
    lineHeight: 'var(--lh-micro)',
    fontWeight: 600,
    whiteSpace: 'nowrap',
    background: 'var(--surface-2)',
    color: 'var(--text-muted)',
  }),
})

function AgentStatusCell({ agent, pending }) {
  return (
    <>
      <span className={'agent-status is-' + agent.status}>{AGENT_STATUS_LABELS[agent.status]}</span>
      {agent.stalled ? (
        <span className="agent-stall" title="Нет действий, файлов и отчёта дольше порога agents.stallMin">
          завис {agent.stallMinutes ?? '?'} мин
        </span>
      ) : null}
      {pending === 'ping' ? <span className="agents-pending" aria-live="polite">пинг…</span> : null}
      {pending === 'stop' ? <span className="agents-pending" aria-live="polite">стоп…</span> : null}
      {pending === 'handover' ? <span className="agents-pending" aria-live="polite">перехват…</span> : null}
    </>
  )
}

function AgentTable({ agents, pending, onPing, onStop, onHandover, onRetire }) {
  return (
    <div className="table-scroll agents-scroll">
      <table className="agents-table" aria-label="Агенты">
        <thead>
          <tr>
            <th scope="col">агент</th>
            <th scope="col">статус</th>
            <th scope="col">сессия / лид</th>
            <th scope="col">карточка</th>
            <th scope="col">модель</th>
            <th scope="col">последний контакт</th>
            <th scope="col">действия</th>
          </tr>
        </thead>
        <tbody>
          {agents.map((agent) => (
            <tr key={agent.id}>
              <td className="mono agents-name">
                {agent.id}
                {agent.arm === null ? null : <span className="agents-arm">arm {agent.arm}</span>}
              </td>
              <td><AgentStatusCell agent={agent} pending={pending[agent.id]} /></td>
              <td className="mono agents-owner" title={agent.owner || agent.sessionId || 'сессия не указана'}>
                {agent.ownerLabel ?? agent.owner ?? agent.sessionId ?? '—'}
                {agent.remote ? <span className="agents-remote">другая сессия</span> : null}
              </td>
              <td className="mono">{agent.cardId ?? '—'}</td>
              <td className="agents-model">{agent.model ?? '—'}</td>
              <td>
                <time dateTime={agent.lastContactAt ?? undefined} title={agent.lastContactAt ?? 'контакта не было'}>
                  {formatContact(agent.lastContactAt)}
                </time>
              </td>
              <td className="agents-actions">
                {agent.status === 'retired' ? null : (
                  <>
                    <button data-tip="Пинг агенту: проверить, что он жив и отвечает"
                      className="btn btn-secondary btn-sm"
                      type="button"
                      onClick={() => onPing(agent)}
                      disabled={Boolean(pending[agent.id])}
                      aria-busy={pending[agent.id] === 'ping'}
                    >
                      {pending[agent.id] === 'ping' ? 'Пинг…' : 'Пинг'}
                    </button>
                    <button data-tip="Остановить текущий заход агента, не закрывая слот пула"
                      className="btn btn-secondary btn-sm"
                      type="button"
                      onClick={() => onStop(agent)}
                      disabled={Boolean(pending[agent.id])}
                    >
                      {pending[agent.id] === 'stop' ? 'Стоп…' : 'Стоп'}
                    </button>
                    {agent.cardId ? (
                      <button data-tip="Передать карточку новому агенту в том же worktree"
                        className="btn btn-secondary btn-sm"
                        type="button"
                        onClick={() => onHandover(agent)}
                        disabled={Boolean(pending[agent.id])}
                      >
                        Перехват
                      </button>
                    ) : null}
                    <button data-tip="Вывести агента из пула после остановки"
                      className="btn btn-secondary btn-sm"
                      type="button"
                      onClick={() => onRetire(agent)}
                      disabled={Boolean(pending[agent.id])}
                    >
                      Ретайр
                    </button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Подтверждение вывода: причина обязательна, ошибка инструмента не закрывает модалку. */
function RetireDialog({ agent, onClose, onSubmit }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape' && !busy) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  async function submit() {
    const trimmed = reason.trim()
    if (!trimmed) {
      setError('Причина обязательна: без неё агент не выводится')
      return
    }
    setBusy(true)
    setError(null)
    const failure = await onSubmit(trimmed)
    setBusy(false)
    if (failure) setError(failure.message)
    else onClose()
  }

  return (
    <>
      <div className="modal-backdrop" aria-hidden="true" onClick={() => { if (!busy) onClose() }} />
      <div className="modal agents-modal" role="alertdialog" aria-modal="true" aria-labelledby="agents-retire-title">
        <div className="modal-head">
          <h1 className="modal-title" id="agents-retire-title">Вывести агента</h1>
        </div>
        <div className="modal-body">
          <p>
            Агент <span className="mono">{agent.id}</span> получит статус «выведен»: строка останется в пуле, а действия станут
            недоступны.
          </p>
          <div>
            <label className="field-label" htmlFor="agents-retire-reason">Причина</label>
            <textarea
              className="input agents-retire-reason"
              id="agents-retire-reason"
              value={reason}
              placeholder="Например: слот освобождён, модель больше не в пуле"
              onChange={(event) => {
                setReason(event.target.value)
                if (error) setError(null)
              }}
              disabled={busy}
              autoFocus
            />
          </div>
          {error ? <p className="agents-retire-error" role="alert">{error}</p> : null}
        </div>
        <div className="modal-foot">
          <div className="agents-modal-actions">
            <button data-tip="Закрыть без ретайра" className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>
              Отмена
            </button>
            <button data-tip="Подтвердить ретайр: агент выходит из пула" className="btn btn-danger" type="button" onClick={() => { void submit() }} disabled={busy} aria-busy={busy}>
              {busy ? 'Ретайр…' : 'Ретайр'}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

/** Перехват: причина обязательна, имя нового агента можно оставить пустым (следующий суффикс). */
function HandoverDialog({ agent, onClose, onSubmit }) {
  const [reason, setReason] = useState('')
  const [nextAgent, setNextAgent] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape' && !busy) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  async function submit() {
    const trimmed = reason.trim()
    if (!trimmed) {
      setError('Причина обязательна: без неё перехват не выполняется')
      return
    }
    setBusy(true)
    setError(null)
    const failure = await onSubmit({ reason: trimmed, nextAgent: nextAgent.trim() })
    setBusy(false)
    if (failure) setError(failure.message)
    else onClose()
  }

  return (
    <>
      <div className="modal-backdrop" aria-hidden="true" onClick={() => { if (!busy) onClose() }} />
      <div className="modal agents-modal" role="alertdialog" aria-modal="true" aria-labelledby="agents-handover-title">
        <div className="modal-head">
          <h1 className="modal-title" id="agents-handover-title">Перехват потока</h1>
        </div>
        <div className="modal-body">
          <p>
            Карточка <span className="mono">{agent.cardId}</span> перейдёт к новому агенту в том же worktree:
            правки и lease сохраняются, замеры старого агента закрываются, его сессия останавливается.
          </p>
          <div>
            <label className="field-label" htmlFor="agents-handover-reason">Причина</label>
            <textarea
              className="input agents-retire-reason"
              id="agents-handover-reason"
              value={reason}
              placeholder="Например: нет действий и файлов дольше 20 минут"
              onChange={(event) => {
                setReason(event.target.value)
                if (error) setError(null)
              }}
              disabled={busy}
              autoFocus
            />
          </div>
          <div>
            <label className="field-label" htmlFor="agents-handover-name">Новый агент (необязательно)</label>
            <input
              className="input"
              id="agents-handover-name"
              value={nextAgent}
              placeholder="пусто - следующий суффикс"
              onChange={(event) => setNextAgent(event.target.value)}
              disabled={busy}
            />
          </div>
          {error ? <p className="agents-retire-error" role="alert">{error}</p> : null}
        </div>
        <div className="modal-foot">
          <div className="agents-modal-actions">
            <button data-tip="Закрыть без перехвата" className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>
              Отмена
            </button>
            <button data-tip="Передать карточку новому агенту в том же worktree" className="btn btn-primary" type="button" onClick={() => { void submit() }} disabled={busy} aria-busy={busy}>
              {busy ? 'Перехват…' : 'Перехватить'}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

/* ---------- подвкладка «Пул» (k5935) ---------- */

function PoolRow({ entry, pending, onProbe }) {
  const a = entry.availability
  const cooldown = a.state === 'cooldown'
  const busyHere = pending === entry.model
  const windowLabel = a.windowKind ? (AVAILABILITY_WINDOW_LABELS[a.windowKind] ?? a.windowKind) : '—'
  const probeText = a.lastProbeAt
    ? formatProbeResult(a.lastProbeResult) + ' · ' + formatContact(a.lastProbeAt)
    : '—'
  return (
    <tr>
      <td className="mono pool-model">{entry.model}</td>
      <td className="pool-slots">
        {entry.count}/{entry.maxWorkers} · занято {entry.busy} · свободно {entry.free}
        {entry.count === 0 ? <span className="pool-scope">выключена</span> : null}
      </td>
      <td>
        <span className={'pool-status is-' + a.state}>
          {POOL_STATE_LABELS[a.state]}
        </span>
        {cooldown && a.scope === 'provider' ? <span className="pool-scope">весь провайдер</span> : null}
      </td>
      <td className="pool-window">
        {cooldown ? (
          <>
            <span>{windowLabel}</span>
            <span className="pool-until">
              до {formatUntil(a.until)} · осталось {formatRemaining(a.remainingSec)}
            </span>
          </>
        ) : '—'}
      </td>
      <td className="pool-reason" title={a.detail || a.reason || undefined}>
        {cooldown ? (a.reason || 'limit') : '—'}
      </td>
      <td className="pool-probe" title={a.lastProbeDetail || undefined}>{probeText}</td>
      <td className="agents-actions">
        <button data-tip="Проверить модель реальным запросом и снять cooldown"
          className="btn btn-secondary btn-sm"
          type="button"
          onClick={() => onProbe(entry.model)}
          disabled={Boolean(pending)}
          aria-busy={busyHere}
        >
          {busyHere ? 'Проверяю…' : 'Проверить сейчас'}
        </button>
      </td>
    </tr>
  )
}

function PoolPanel({ transport, refreshMs }) {
  // Тот же кеш ленты: вкладка «Пул» открывается без скелетона, если снимок уже был.
  const cached = readFeedCache(transport, 'pool')
  const [state, setState] = useState(() => (cached
    ? { status: cached.models.length ? 'ready' : 'empty', data: cached.models, at: cached.at }
    : { status: 'loading' }))
  const [refreshing, setRefreshing] = useState(false)
  const [pending, setPending] = useState(null)
  const [actionError, setActionError] = useState(null)
  const aliveRef = useRef(true)
  const inFlightRef = useRef(false)
  const pendingRef = useRef(null)

  const load = useCallback(async (silent) => {
    if (inFlightRef.current) return
    inFlightRef.current = true
    if (silent) setRefreshing(true)
    else setState((prev) => ({ status: 'loading', lastData: prev.status === 'ready' ? prev.data : prev.lastData }))
    try {
      const page = await loadPoolFeed(transport)
      if (!aliveRef.current) return
      if (pendingRef.current) return
      writeFeedCache(transport, 'pool', { models: page.models, at: page.at })
      setState(page.models.length ? { status: 'ready', data: page.models, at: page.at } : { status: 'empty' })
    } catch (cause) {
      if (!aliveRef.current) return
      setState((prev) => ({
        status: cause?.code === 'OFFLINE' ? 'offline' : 'error',
        error: describePoolError(cause),
        lastData: prev.status === 'ready' ? prev.data : prev.lastData,
      }))
    } finally {
      inFlightRef.current = false
      if (aliveRef.current) setRefreshing(false)
    }
  }, [transport])

  useEffect(() => {
    aliveRef.current = true
    // С кешем первый повтор тихий: таблица уже на экране, скелетон не мигает.
    void load(readFeedCache(transport, 'pool') !== undefined)
    return () => { aliveRef.current = false }
  }, [load, transport])

  // Фоновый опрос - только на видимой панели с фокусом окна.
  const pollRef = useSmartPolling(() => { void load(true) }, refreshMs, { enabled: !pending })

  const probe = useCallback(async (model = null) => {
    if (pendingRef.current) return
    const key = model ?? '__all__'
    pendingRef.current = key
    setPending(key)
    setActionError(null)
    try {
      await transport.call(POOL_TOOLS.probe, model ? { model } : {})
    } catch (error) {
      if (aliveRef.current) setActionError(toToolError(error).message)
    } finally {
      pendingRef.current = null
      if (aliveRef.current) setPending(null)
    }
    if (aliveRef.current) await load(true)
  }, [load, transport])

  // Та же логика, что у ленты агентов: со снимком - тихий повтор без скелетона.
  const reload = useCallback(() => { void load(state.status === 'ready' || state.lastData !== undefined) }, [load, state])
  const data = state.status === 'ready' ? state.data : state.lastData
  const cooldownCount = Array.isArray(data) ? data.filter((entry) => !entry.availability.available).length : 0

  return (
    <div className="orch-states agents-state pool-state" ref={pollRef}>
      <StateView
        state={state}
        onRetry={reload}
        skeleton="table"
        empty={{ title: 'Пул пуст', text: 'В настройках pool.models нет моделей — список слотов появится после добавления.' }}
      >
        {(models) => (
          <>
            <div className="agents-toolbar pool-toolbar">
              <span className="feed-hint">
                моделей {models.length} · в cooldown {models.filter((entry) => !entry.availability.available).length}
              </span>
              <button data-tip="Проверить сейчас все модели в cooldown реальным запросом"
                className="btn btn-secondary btn-sm"
                type="button"
                onClick={() => { void probe(null) }}
                disabled={Boolean(pending) || cooldownCount === 0}
                aria-busy={pending === '__all__'}
              >
                {pending === '__all__' ? 'Проверяю…' : 'Проверить сейчас'}
              </button>
              <button data-tip="Перезапросить пул моделей" className="btn btn-secondary btn-sm" type="button" onClick={reload} disabled={refreshing} aria-busy={refreshing}>
                <i className="i i-refresh" aria-hidden="true" />Обновить
              </button>
            </div>
            {actionError ? (
              <div className="agents-action-error" role="alert">
                <span>{actionError}</span>
                <button data-tip="Убрать сообщение об ошибке" className="btn btn-secondary btn-sm" type="button" onClick={() => setActionError(null)}>
                  Понятно
                </button>
              </div>
            ) : null}
            <div className="table-scroll agents-scroll pool-scroll">
              <table className="agents-table pool-table" aria-label="Пул">
                <thead>
                  <tr>
                    <th scope="col">модель</th>
                    <th scope="col">слоты</th>
                    <th scope="col">статус</th>
                    <th scope="col">окно / до</th>
                    <th scope="col">причина</th>
                    <th scope="col">последняя проба</th>
                    <th scope="col">действия</th>
                  </tr>
                </thead>
                <tbody>
                  {models.map((entry) => (
                    <PoolRow
                      key={entry.model}
                      entry={entry}
                      pending={pending}
                      onProbe={(model) => { void probe(model) }}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </StateView>
    </div>
  )
}

/* ---------- экран ---------- */

/**
 * Экран 5A.2 «Агенты».
 *
 * @param {{transport?: object, refreshMs?: number}} props transport - клиент панели из
 *   shell.jsx (в тестах - фейк; по умолчанию createTransport настоящих роутов),
 *   refreshMs - период автообновления, 0 - только ручное обновление.
 */
export function AgentsScreen({ transport, refreshMs = AGENT_REFRESH_MS } = {}) {
  const api = useMemo(() => transport ?? createTransport(), [transport])
  const { state, cursor, refreshing, reload, pending, actionError, dismissActionError, ping, stop, handover, retire, pollRef } = useAgentsFeed(api, refreshMs)
  const [tab, setTab] = useState('agents')
  // Выбранный статус-фильтр переживает уход с экрана и перезагрузку панели (panel.ui).
  const [status, setStatus] = useState(() => readUiPrefs().agentsStatus)
  const changeStatus = useCallback((value) => {
    setStatus(value)
    updateUiPrefs((prefs) => ({ ...prefs, agentsStatus: value }))
  }, [])
  const [retireTarget, setRetireTarget] = useState(null)
  const [handoverTarget, setHandoverTarget] = useState(null)
  const countLabel = state.status === 'ready'
    ? state.data.length + ' агентов'
    : state.status === 'empty'
      ? '0 агентов'
      : state.error?.notConnected ? 'не подключено' : '…'
  const refreshLabel = refreshMs > 0 ? 'каждые ' + Math.round(refreshMs / 1000) + ' с' : 'вручную'

  return (
    <section className="surface-panel orch-agents" aria-label="Агенты" ref={pollRef}>
      <style>{AGENTS_CSS}</style>
      <style>{STATES_CSS}</style>
      <div className="dash">
        <div className="dash-head">
          <div>
            <h1>Агенты</h1>
            <p className="dash-sub">
              {tab === 'agents' ? (
                <>
                  live-статус пула · {countLabel} · обновление {refreshLabel}
                  {cursor === null ? '' : ' · курсор ' + cursor}
                </>
              ) : (
                <>модели пула · доступность и проба · обновление {refreshLabel}</>
              )}
            </p>
          </div>
          {tab === 'agents' ? (
            <div className="agents-toolbar" style={{ margin: 0 }}>
              <span role="status" aria-live="polite" title={CHANNEL_BADGE.title} style={CHANNEL_BADGE.style}>{CHANNEL_BADGE.label}</span>
              <button data-tip="Перезапросить агентов и их статусы" className="btn btn-secondary btn-sm" type="button" onClick={reload} disabled={refreshing} aria-busy={refreshing}>
                <i className="i i-refresh" aria-hidden="true" />Обновить
              </button>
            </div>
          ) : null}
        </div>

        <div className="agents-tabs" role="tablist" aria-label="Разделы агентов">
          <button data-tip="Live-статусы агентов и действия над ними"
            type="button"
            role="tab"
            aria-selected={tab === 'agents'}
            className={tab === 'agents' ? 'agents-tab is-active' : 'agents-tab'}
            onClick={() => setTab('agents')}
          >
            Агенты
          </button>
          <button data-tip="Модели пула: слоты, занятость и cooldown"
            type="button"
            role="tab"
            aria-selected={tab === 'pool'}
            className={tab === 'pool' ? 'agents-tab is-active' : 'agents-tab'}
            onClick={() => setTab('pool')}
          >
            Пул
          </button>
        </div>

        {tab === 'agents' ? (
        <div className="orch-states agents-state">
          <StateView
            state={state}
            onRetry={reload}
            skeleton="table"
            empty={{ title: 'Агентов нет', text: 'Пул пуст - агент появится после старта спавна.' }}
          >
            {(data) => {
              const counts = statusCounts(data)
              const visible = status === 'all' ? data : data.filter((agent) => agent.status === status)
              return (
                <>
                  <div className="agents-toolbar">
                    <div className="seg" role="group" aria-label="Фильтр по статусу">
                      <button data-tip="Показать всех агентов" type="button" className={status === 'all' ? 'is-active' : undefined} aria-pressed={status === 'all'} onClick={() => changeStatus('all')}>
                        все <span className="agents-count">{data.length}</span>
                      </button>
                      {AGENT_STATUSES.map((value) => (
                        <button data-tip={'Только агенты со статусом «' + AGENT_STATUS_LABELS[value] + '»'}
                          key={value}
                          type="button"
                          className={status === value ? 'is-active' : undefined}
                          aria-pressed={status === value}
                          onClick={() => changeStatus(value)}
                        >
                          {AGENT_STATUS_LABELS[value]} <span className="agents-count">{counts[value]}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  {actionError ? (
                    <div className="agents-action-error" role="alert">
                      <span>{actionError}</span>
                      <button data-tip="Убрать сообщение об ошибке" className="btn btn-secondary btn-sm" type="button" onClick={dismissActionError}>
                        Понятно
                      </button>
                    </div>
                  ) : null}
                  {visible.length ? (
                    <AgentTable
                      agents={visible}
                      pending={pending}
                      onPing={(agent) => { void ping(agent) }}
                      onStop={(agent) => { void stop(agent) }}
                      onHandover={setHandoverTarget}
                      onRetire={setRetireTarget}
                    />
                  ) : (
                    <div className="agents-filter-empty" role="status">
                      <p className="feed-hint">{status === 'all' ? 'Агентов нет' : 'Нет агентов со статусом «' + AGENT_STATUS_LABELS[status] + '»'}</p>
                      <button data-tip="Показать всех агентов" className="btn btn-secondary btn-sm" type="button" onClick={() => changeStatus('all')}>Сбросить фильтр</button>
                    </div>
                  )}
                </>
              )
            }}
          </StateView>
        </div>
        ) : (
          <PoolPanel transport={api} refreshMs={refreshMs} />
        )}
      </div>
      {retireTarget ? (
        <RetireDialog
          agent={retireTarget}
          onClose={() => setRetireTarget(null)}
          onSubmit={(reason) => retire(retireTarget, reason)}
        />
      ) : null}
      {handoverTarget ? (
        <HandoverDialog
          agent={handoverTarget}
          onClose={() => setHandoverTarget(null)}
          onSubmit={(options) => handover(handoverTarget, options)}
        />
      ) : null}
    </section>
  )
}

export const path = '/agents'
export const label = 'Агенты'
export const Component = AgentsScreen
export default { path, label, Component }
