// Host part of @local/dsh-orchestrator: the DSH tools of the meal-provisioning
// orchestrator. Every tool is registered on the host `tools` service, so the
// plugin activates only in profiles that mount it (see `inject`).
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import {
  createToolDefinitions, createWorkspaceScope, loadModelCatalog, RegistryToolError,
} from './lib/tools/registry.mjs'
import { createCardTools } from './lib/tools/cards.mjs'
import { registerPanelRoutes } from './lib/services/panel-routes.mjs'
import { mainCheckoutRoot } from './lib/session-files.mjs'

export const name = 'dsh-orchestrator'
export const inject = ['tools']

/** Board file the DSH kanban panel keeps in the project root. */
const BOARD_FILE = '.dsh-kanban.json'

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
 *    a temporary board fixture, then run:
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
 * Read and structurally validate the board file.
 * @param {string} boardPath - absolute path of .dsh-kanban.json.
 * @param {AbortSignal | undefined} signal - caller cancellation.
 * @returns {Promise<{ columns: unknown[], cards: unknown[] }>} parsed board.
 */
async function loadBoard(boardPath, signal) {
  let text
  try {
    text = await readFile(boardPath, { encoding: 'utf8', signal })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    if (error?.code === 'ENOENT') throw new Error(`board file not found: ${boardPath}`, { cause: error })
    throw new Error(`cannot read board ${boardPath}: ${error?.message ?? error}`, { cause: error })
  }
  let board
  try {
    board = JSON.parse(text)
  } catch {
    throw new Error(`board file is not valid JSON: ${boardPath}`)
  }
  if (!Array.isArray(board?.columns) || !Array.isArray(board?.cards)) {
    throw new Error(`board file has no columns/cards arrays: ${boardPath}`)
  }
  return board
}

/**
 * Count cards per column and optionally narrow to one column.
 * @param {{ columns: any[], cards: any[] }} board - parsed board.
 * @param {string} boardPath - resolved board path, echoed in the message.
 * @param {string | undefined} column - column id or title filter.
 */
function summarize(board, boardPath, column) {
  const counts = new Map(board.columns.map(entry => [entry.id, 0]))
  for (const card of board.cards) {
    if (counts.has(card.columnId)) counts.set(card.columnId, counts.get(card.columnId) + 1)
  }
  const columns = board.columns.map(entry => ({
    id: String(entry.id),
    title: String(entry.title ?? entry.id),
    cards: counts.get(entry.id),
  }))
  const totalCards = board.cards.length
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

/** Example tool of the skeleton: a summary of the project board. */
const statusTool = {
  name: 'orchestrator_status',
  description: 'Summarize the project kanban board read from .dsh-kanban.json in the agent workspace: total cards and cards per column. Pass `column` to narrow to one column by id or title.',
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
    const cwd = exec?.agent?.session?.header?.cwd
    if (typeof cwd !== 'string' || cwd === '') {
      return failure('orchestrator_status needs an agent session with a working directory', '')
    }
    const boardPath = join(cwd, BOARD_FILE)
    const column = args?.column
    if (column !== undefined && (typeof column !== 'string' || column.trim() === '')) {
      return failure('`column` must be a non-empty string', boardPath)
    }
    try {
      const board = await loadBoard(boardPath, exec.signal)
      return summarize(board, boardPath, column?.trim())
    } catch (error) {
      if (error?.name === 'AbortError') throw error
      return failure(String(error?.message ?? error), boardPath)
    }
  },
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
  let catalog = async () => {
    throw new RegistryToolError('CONFIG', 'сервис llm недоступен: каталог моделей профиля не прочитан')
  }
  ctx.inject(['llm'], (llmCtx) => {
    catalog = () => loadModelCatalog(llmCtx.llm)
  })

  for (const definition of createToolDefinitions({ workspace, catalog })) {
    ctx.tools.register(definition)
  }
  ctx.tools.register(statusTool)

  // Панель: тот же store, мутации - теми же card-инструментами, но актор - человек из UI.
  // Корень: последний workspace тул-вызова, иначе launch-каталог DSH; наружу отдаётся в /health.
  ctx.inject(['connection', 'workspaceRegistry'], (connectionCtx) => {
    connectionCtx.effect(() => {
      const registry = connectionCtx.workspaceRegistry
      const toolCache = new Map()
      const toolsFor = (store) => {
        if (!toolCache.has(store)) toolCache.set(store, createCardTools({ store, actor: 'user' }))
        return toolCache.get(store)
      }
      // Панель без сессии: проект из workspaceId запроса, иначе workspace с готовым store.
      const resolve = (request) => {
        const root = resolvePanelRoot(ctx, workspace, registry, request)
        const store = workspace.storeFor(root)
        return { store, tools: toolsFor(store) }
      }
      const disposers = registerPanelRoutes({ connection: connectionCtx.connection, resolve })
      return () => { for (const dispose of disposers) dispose() }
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
