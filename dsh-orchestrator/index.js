// Host part of @local/dsh-orchestrator: the DSH tools of the meal-provisioning
// orchestrator. Every tool is registered on the host `tools` service, so the
// plugin activates only in profiles that mount it (see `inject`).
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

import {
  createModelCatalog, createToolDefinitions, createWorkspaceScope,
} from './lib/tools/registry.mjs'
import { createCardTools } from './lib/tools/cards.mjs'
import { registerPanelRoutes } from './lib/services/panel-routes.mjs'
import { createSessionAgents } from './lib/services/session-agents.mjs'
import { createSpawnTools } from './lib/tools/spawn.mjs'
import { createMeasurementLifecycle } from './lib/services/measurement-lifecycle.mjs'
import { TICK_KINDS, tick } from './lib/services/tick.mjs'
import { projectRootOfStore } from './lib/services/guard.mjs'
import { refreshAllSessionLiveness } from './lib/services/agent-live.mjs'
import { mainCheckoutRoot } from './lib/session-files.mjs'
import { createLlmModelProbe, runAvailabilityProbes } from './lib/services/availability-probe.mjs'
import { createAutoIterationSupervisor } from './lib/services/auto-iteration-supervisor.mjs'

export const name = 'dsh-orchestrator'
// timer обязателен: тик использует ctx.interval, а Cordis отдаёт таймеры только через
// объявленный inject (без него чтение ctx.interval падает и цикл тика не стартует, k5943).
export const inject = ['tools', 'timer']

/*
 * How to add the next tool
 * ------------------------
 * 1. Declare the arguments as raw JSON Schema (`parameters`) and the canonical
 *    result as `output.schema`; `output.render(args, value)` returns the
 *    model-facing content blocks.
 * 2. Write `execute(args, exec)`. The workspace is `exec.agent.session.header.cwd`,
 *    cancellation is `exec.signal`. Raw JSON-Schema tools own their input
 *    validation, so check argument constraints yourself. Return only the declared
 *    canonical value; an expected failure is `{ ok: false, message }`, not a
 *    throw (rethrow AbortError so cancellation stays cancellation).
 * 3. Register the definition in `apply`: `ctx.tools.register(definition)`.
 *    Registration is an effect of the plugin fiber - unloading removes it.
 * 4. Test on a stub context (`ctx.tools.register` captures the definition) with
 *    a temporary store fixture, then run:
 *    `node --test dsh-orchestrator/index.test.mjs`,
 *    `node --check dsh-orchestrator/index.js`, `npm pack` in dsh-orchestrator.
 */

/** Arguments of `orchestrator_status`; the implicit root is closed. */
const statusParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    column: {
      type: 'string',
      description: 'Optional column id (c2) or title (In Progress, case-insensitive) to narrow the summary to one column.',
    },
  },
}

/** Canonical result of `orchestrator_status`; failure keeps the same shape. */
const statusOutputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['ok', 'message', 'boardPath', 'totalCards', 'columns'],
  properties: {
    ok: { type: 'boolean' },
    message: { type: 'string' },
    boardPath: { type: 'string' },
    totalCards: { type: 'integer' },
    columns: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'title', 'cards'],
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          cards: { type: 'integer' },
        },
      },
    },
  },
}

/**
 * Uniform failure value: the same shape as a success, with no columns counted.
 * @param {string} message - what failed, readable by the model.
 * @param {string} boardPath - resolved board path, or '' when it is unknown.
 */
function failure(message, boardPath) {
  return { ok: false, message, boardPath, totalCards: 0, columns: [] }
}

/**
 * Count cards per column and optionally narrow to one column.
 * @param {{ id: string, title: string, cards: number }[]} columns - store columns with their card counts.
 * @param {string} boardPath - store file, echoed in the message.
 * @param {string | undefined} column - column id or title filter.
 */
function summarize(columns, boardPath, column) {
  const totalCards = columns.reduce((sum, entry) => sum + entry.cards, 0)
  if (column === undefined) {
    return { ok: true, message: `Board ${boardPath}: ${totalCards} cards in ${columns.length} columns`, boardPath, totalCards, columns }
  }
  const needle = column.toLowerCase()
  const selected = columns.find(entry => entry.id.toLowerCase() === needle)
    ?? columns.find(entry => entry.title.toLowerCase() === needle)
  if (selected === undefined) {
    return failure(`Column "${column}" not found; known columns: ${columns.map(entry => entry.title).join(', ')}`, boardPath)
  }
  return {
    ok: true,
    message: `Board ${boardPath}: ${totalCards} cards; column "${selected.title}" (${selected.id}): ${selected.cards}`,
    boardPath,
    totalCards,
    columns: [selected],
  }
}

/**
 * `orchestrator_status`: the project board summary from the store, not the archived board file.
 * @param {ReturnType<typeof createWorkspaceScope>} workspace - one store per project root.
 */
export function createStatusTool(workspace) {
  return {
    name: 'orchestrator_status',
    description: 'Summarize the project kanban board from the orchestrator store (.dsh/orchestrator.db): total cards and cards per column. Pass `column` to narrow to one column by id or title.',
    parameters: statusParameters,
    output: {
      schema: statusOutputSchema,
      render: (_args, value) => {
        const lines = [value.message]
        for (const column of value.columns) lines.push(`· ${column.title} (${column.id}): ${column.cards}`)
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(args, exec) {
      const column = args?.column
      if (column !== undefined && (typeof column !== 'string' || column.trim() === '')) {
        return failure('`column` must be a non-empty string', '')
      }
      let boardPath = ''
      try {
        exec?.signal?.throwIfAborted?.()
        const store = workspace.storeFor(workspace.rootOf(exec))
        boardPath = store.file
        const columns = store.columns.list().map(entry => ({
          id: String(entry.id),
          title: String(entry.title ?? entry.id),
          cards: store.cards.countByColumn(entry.id),
        }))
        return summarize(columns, boardPath, column?.trim())
      } catch (error) {
        if (error?.name === 'AbortError') throw error
        return failure(String(error?.message ?? error), boardPath)
      }
    },
  }
}

/** Дефолт интервала фонового тика (O.6: tick.intervalSec, 1..3600 секунд). */
export const DEFAULT_TICK_INTERVAL_SEC = 60

/**
 * Интервал тика из настроек store в миллисекундах. Невалидное значение даёт дефолт:
 * битая настройка не должна выключать обслуживание доски.
 * @param {object} store - открытый store (settings.get).
 */
function tickIntervalMs(store) {
  const seconds = Number(store.settings.get('tick.intervalSec', DEFAULT_TICK_INTERVAL_SEC))
  return (Number.isFinite(seconds) && seconds > 0 ? seconds : DEFAULT_TICK_INTERVAL_SEC) * 1000
}

/**
 * Сбой прохода тика не роняет фибру: событие tick_error в журнал того же store (O.2).
 * Если и журнал отказал (закрытая БД), остаётся только stderr - из интервала не бросаем.
 * @param {object} store - открытый store (events.append).
 * @param {unknown} error - что бросил тик.
 */
function reportTickError(store, error) {
  const message = (error instanceof Error ? error.message : String(error)) || 'тик упал без сообщения'
  try {
    store.events.append({ kind: TICK_KINDS.tickError, actor: 'system', payload: { step: 'tick_loop', message } })
  } catch (appendError) {
    console.error('[dsh-orchestrator] tick_error не записан:', message, appendError)
  }
}

/**
 * Фоновый тик на фибре: ctx.interval - эффект фибры, поэтому dispose очищает интервал.
 * Интервал берётся из настроек store при старте; runTick - сам проход (tick), передан
 * явно, чтобы цикл проверялся без настоящего store.
 * @param {{ fiber: { interval: (callback: () => void, ms: number) => () => void }, store: object, runTick: (params: { store: object }) => unknown }} params
 * @returns {() => void} dispose интервала.
 */
export function startTickLoop({ fiber, store, runTick }) {
  return fiber.interval(() => {
    try {
      runTick({ store })
    } catch (error) {
      reportTickError(store, error)
    }
  }, tickIntervalMs(store))
}

/**
 * Register the plugin's tools on the host tool registry.
 * @param {{ tools: { register: (definition: object) => () => void } }} ctx - DSH plugin context.
 */
export function apply(ctx) {
  // Один store на корень проекта и закрытие при выгрузке фибры (ctx.effect снимается dispose'ом).
  const workspace = createWorkspaceScope()
  ctx.effect(() => () => workspace.dispose())

  // Пул требует каталог моделей профиля; без сервиса llm карточки работают, пул честно отказывает CONFIG.
  // ctx.get в момент вызова: в корне профиля inject(['llm']) не срабатывает, хотя сервис доступен.
  const catalog = createModelCatalog(() => ctx.get('llm'))
  // Живые субагенты сессии DSH (k5884): agent_status/agent_ping видят дерево хоста, а не только store.
  const liveAgents = createSessionAgents({
    subagents: () => ctx.get?.('subagents') ?? null,
    agents: () => ctx.get?.('agents') ?? null,
  })
  // k5971: header.cwd неизменен (у worktree-сессии там исходный проект), а рабочая
  // директория живёт в проекции workingDirectory - её и отдаём git-инструментам среза.
  const cwdOf = (exec) => {
    const session = exec?.agent?.session
    if (!session) return null
    try {
      const directory = ctx.get?.('workingDirectory')?.get?.(session)
      return typeof directory === 'string' && directory.trim() ? directory : null
    } catch {
      return null
    }
  }
  // k5935: проба модели - реальный минимальный запрос через llm профиля (без контекста/инструментов).
  const modelProbe = createLlmModelProbe(() => ctx.get?.('llm'))
  const catalogOrNull = async () => {
    try { return await catalog() } catch { return null }
  }

  for (const definition of createToolDefinitions({ workspace, catalog, liveAgents, modelProbe, agentNameOf: liveAgents.nameOf, cwdOf })) {
    ctx.tools.register(definition)
  }
  ctx.tools.register(createStatusTool(workspace))

  // Панель: тот же store, мутации - теми же card-инструментами, но актор - человек из UI.
  // Корень: последний workspace тул-вызова, иначе launch-каталог DSH; наружу отдаётся в /health.
  ctx.inject(['connection', 'workspaceRegistry'], (connectionCtx) => {
    connectionCtx.effect(() => {
      const registry = connectionCtx.workspaceRegistry
      const toolCache = new Map()
      const toolsFor = (store) => {
        if (!toolCache.has(store)) {
          toolCache.set(store, createCardTools({ store, actor: 'user', root: projectRootOfStore(store) }))
        }
        return toolCache.get(store)
      }
      // Панель без сессии: проект из workspaceId запроса, иначе workspace с готовым store.
      const resolve = (request) => {
        const root = resolvePanelRoot(ctx, workspace, registry, request)
        const store = workspace.storeFor(root)
        // k5899: панельный agentStatus видит живых субагентов сессии, как DSH-тулы.
        // k5935: панель пула получает каталог моделей и адаптер реальной пробы.
        return { store, root, tools: toolsFor(store), liveAgents, modelCatalog: catalogOrNull, modelProbe }
      }
      const disposers = registerPanelRoutes({ connection: connectionCtx.connection, resolve })
      return () => { for (const dispose of disposers) dispose() }
    })
  })

  // Фоновый тик (k4711): тот же корень store, что у панели (workspaceRegistry), но своя фибра -
  // её dispose очищает интервал, а сбой прохода не роняет фибру (событие tick_error).
  ctx.inject(['workspaceRegistry', 'timer'], (registryCtx) => {
    registryCtx.effect(() => {
      const store = workspace.storeFor(resolvePanelRoot(ctx, workspace, registryCtx.workspaceRegistry))
      // k5890: снимок живых субагентов сессии для синхронного guard/drift CLI:
      // обновляем на каждом тике (и сразу при старте), пока плагин жив.
      const root = projectRootOfStore(store)
      // k6002: автозакрытие Done-итераций - тик только ставит задание в очередь и запускает
      // отдельный worker-процесс; тяжёлые git/guard/metrics живут в нём, не здесь.
      const autoIteration = createAutoIterationSupervisor()
      const rootIdOf = (agent) => {
        const id = agent?.session?.header?.id ?? agent?.session?.id ?? agent?.id
        return typeof id === 'string' && id.trim() ? id.trim() : null
      }
      const isRootAgent = (agent) => {
        const header = agent?.session?.header ?? {}
        if (header.origin === 'subagent' || header.parentSession !== undefined) return false
        return !(Number.isInteger(header.delegationDepth) && header.delegationDepth > 0)
      }
      const liveRootAgents = () => {
        let list = []
        try { list = ctx.get?.('agents')?.list?.() ?? [] } catch { list = [] }
        return list.filter(isRootAgent)
      }
      // k6003: корневой Agent для пинга доски. Ссылку держим из agent/created - только
      // запоминаем: recovery на этом событии по-прежнему запрещён (k6002). Disposal ссылку
      // снимает, а существующий корень находится уже на старте плагина.
      let rootAgentRef = null
      const rememberRootAgent = (agent) => {
        if (!isRootAgent(agent)) return
        rootAgentRef = agent
      }
      for (const agent of liveRootAgents()) rememberRootAgent(agent)
      const offAgentCreated = typeof ctx.on === 'function'
        ? ctx.on('agent/created', ({ agent }) => rememberRootAgent(agent))
        : null
      const offAgentDisposed = typeof ctx.on === 'function'
        ? ctx.on('agent/disposed', ({ agent }) => { if (rootAgentRef === agent) rootAgentRef = null })
        : null
      const currentRootAgent = () => rootAgentRef ?? liveRootAgents()[0] ?? null
      const boundLive = (caller) => ({
        list: () => liveAgents.list(caller),
        send: (name, text) => liveAgents.send(caller, name, text),
        ...(typeof liveAgents.start === 'function' ? { start: (spec) => liveAgents.start(caller, spec) } : {}),
        ...(typeof liveAgents.stop === 'function' ? { stop: (name) => liveAgents.stop(caller, name) } : {}),
        ownerOf: () => liveAgents.ownerOf(caller),
      })
      // k5950: агенты с возобновляемыми inactive-сессиями DSH (по каталогам сессий) -
      // тик не считает их мёртвыми и не закрывает их замеры, пока идёт восстановление.
      let resumable = new Set()
      const refreshLiveSnapshot = async () => {
        // k5932: heartbeat всех запомненных сессий в общий store + снимок объединением.
        await refreshAllSessionLiveness({ store, adapter: liveAgents, root }).catch(() => {})
        const rows = []
        const seen = new Set()
        for (const caller of liveAgents.callers()) {
          const ownerId = liveAgents.ownerOf(caller)?.owner ?? null
          if (ownerId) seen.add(ownerId)
          try { rows.push(...(await liveAgents.list(caller))) } catch { /* сессия недоступна */ }
        }
        const owners = new Set()
        try {
          for (const row of store.agentLive?.list?.({ now: new Date().toISOString(), ttlMin: 60 * 24 * 365 }) ?? []) {
            if (row?.owner) owners.add(row.owner)
          }
        } catch { /* store без heartbeat */ }
        for (const agent of liveRootAgents()) {
          const id = rootIdOf(agent)
          if (id) owners.add(id)
        }
        for (const ownerId of owners) {
          if (seen.has(ownerId)) continue
          try { rows.push(...(await liveAgents.listByRoot(ownerId))) } catch { /* каталог сессии недоступен */ }
        }
        resumable = new Set(rows.filter((row) => row?.name && row.status !== 'running').map((row) => row.name))
      }
      // k5950/k6002: восстановление после краша/рестарта DSH - один раз на корневую сессию
      // при старте плагина. Авто-режим только возобновляет существующие сессии (без handover/spawn).
      const recoveredRoots = new Set()
      const recoverRoot = async (rootAgent, trigger) => {
        if (!rootAgent) return null
        const id = rootIdOf(rootAgent)
        if (!id || recoveredRoots.has(id)) return null
        recoveredRoots.add(id)
        liveAgents.remember?.(rootAgent)
        try {
          const spawnTools = createSpawnTools({ store, actor: 'lead', liveAgents: boundLive(rootAgent), root })
          // k6002: авто-восстановление только возобновляет существующие сессии. Handover
          // запрещён: новый агент в момент agent/created ещё не виден в дереве сессий,
          // и повторный recovery порождал бесконечную цепочку handover/spawn.
          const result = await spawnTools.recoverAgents({ allowHandover: false })
          if (result?.counts?.plans) {
            console.log('[dsh-orchestrator] recovery (' + trigger + '):', JSON.stringify(result.counts))
          }
          return result
        } catch (error) {
          recoveredRoots.delete(id)
          console.error('[dsh-orchestrator] recovery (' + trigger + '):', error)
          return null
        } finally {
          void refreshLiveSnapshot()
        }
      }
      refreshLiveSnapshot()
      for (const rootAgent of liveRootAgents()) void recoverRoot(rootAgent, 'startup')
      /**
       * k6003: доставка пинга корневому агенту. followup будит агента и ставит сообщение в
       * inbox; без корневого агента (старт до agent/created) пинг пропускается - false,
       * а не ошибка. Сообщение собирается здесь: id у inbox-сообщения обязателен.
       */
      const deliverBoardPing = (text) => {
        const inbox = currentRootAgent()?.inbox
        if (!inbox || typeof inbox.followup !== 'function') return false
        inbox.followup({
          id: randomUUID(),
          role: 'user',
          content: [{ type: 'text', text }],
          source: { kind: 'board-ping' },
        })
        return true
      }
      /** k6003: ёмкость дерева субагентов (running/limit) - для честного числа свободных слотов. */
      const subagentCapacity = () => {
        const agent = currentRootAgent()
        if (!agent) return null
        try {
          const service = ctx.get?.('subagents')
          if (!service || typeof service.capacityOf !== 'function') return null
          const capacity = service.capacityOf(agent)
          const running = Number(capacity?.running)
          const limit = Number(capacity?.limit)
          return Number.isFinite(running) && Number.isFinite(limit) ? { running, limit } : null
        } catch {
          return null
        }
      }
      // k5935: фоновая проба просроченных cooldown - в тике, без наложения проходов.
      let availabilityProbing = false
      const runTick = (params) => {
        refreshLiveSnapshot()
        // k5931: корень проекта нужен тику для обнаружения зависших агентов (lease/worktree).
        // k5950: resumable - возобновляемые сессии, тик их не хоронит (agent_fail/retire/TTL).
        const recovery = { ...(params.config?.recovery ?? {}), resumable: [...resumable] }
        const result = tick({
          ...params,
          config: {
            ...(params.config ?? {}),
            root: params.config?.root ?? root,
            recovery,
            autoIteration: { ...(params.config?.autoIteration ?? {}), supervisor: params.config?.autoIteration?.supervisor ?? autoIteration },
            // k6003: пинг доски - порт followup корневого агента и ёмкость дерева субагентов.
            boardPing: { ...(params.config?.boardPing ?? {}), deliver: deliverBoardPing, subagentCapacity: subagentCapacity() },
          },
        })
        if (!availabilityProbing) {
          availabilityProbing = true
          let models = []
          try {
            const rows = store.settings?.get?.('pool.models', [])
            models = Array.isArray(rows) ? rows.map((row) => row?.model).filter((model) => typeof model === 'string' && model) : []
          } catch { models = [] }
          void runAvailabilityProbes({ store, probe: modelProbe, models, now: new Date() })
            .catch(() => {})
            .finally(() => { availabilityProbing = false })
        }
        return result
      }
      // k5891: жизненный цикл замера из session-событий DSH (§10.4, §14.1).
      // Плагин пресета видит события родительской и дочерних сессий; subagent/catalog
      // даёт имя агента для session id, subagent/end (или disposal) закрывает замер.
      const lifecycle = createMeasurementLifecycle({ store })
      const safely = (label, fn) => {
        try { fn() } catch (error) { console.error('[dsh-orchestrator] ' + label + ':', error) }
      }
      const offSession = typeof ctx.on === 'function'
        ? ctx.on('session/event', (session, event) => safely('measurement session/event', () => lifecycle.onSessionEvent(session, event)))
        : null
      const offSubagentEnd = typeof ctx.on === 'function'
        ? ctx.on('subagent/end', (info) => safely('measurement subagent/end', () => lifecycle.onSubagentEnd(info)))
        : null
      const offDisposed = typeof ctx.on === 'function'
        ? ctx.on('session/disposed', (session) => safely('measurement session/disposed', () => lifecycle.onSessionDisposed(session)))
        : null
      registryCtx.effect(() => () => {
        for (const off of [offSession, offSubagentEnd, offDisposed]) if (typeof off === 'function') off()
      })
      const stopTick = startTickLoop({ fiber: registryCtx, store, runTick })
      return () => {
        if (typeof offAgentCreated === 'function') offAgentCreated()
        if (typeof offAgentDisposed === 'function') offAgentDisposed()
        stopTick()
        autoIteration.dispose()
      }
    })
  })
}

/**
 * Корень проекта для HTTP-роутов панели: у запроса нет agent-сессии, поэтому берём
 * workspaceId из URL, иначе workspace из реестра (тот, где уже лежит store), и только
 * затем последний корень тул-вызова и каталог запуска DSH.
 */
function resolvePanelRoot(ctx, workspace, registry, request) {
  let workspaces = []
  try { workspaces = typeof registry?.list === 'function' ? registry.list() : [] } catch { /* реестр недоступен */ }
  let requested = ''
  try { requested = new URL(request?.url ?? '', 'http://orchestrator.local').searchParams.get('workspaceId') ?? '' } catch { /* нет URL */ }
  const fromRequest = requested
    ? workspaces.find(entry => entry?.id === requested || entry?.workspaceId === requested)
    : undefined
  const withStore = workspaces.find(entry => entry?.path && existsSync(join(entry.path, '.dsh', 'orchestrator.db')))
  const chosen = fromRequest ?? withStore ?? workspaces[0]
  if (chosen?.path) return mainCheckoutRoot(chosen.path)
  if (workspace.lastRoot) return workspace.lastRoot
  let base = process.cwd()
  try { base = ctx.workingDirectory?.defaultDirectory ?? base } catch { /* сервис не смонтирован */ }
  return mainCheckoutRoot(base)
}
