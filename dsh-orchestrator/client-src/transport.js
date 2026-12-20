/**
 * HTTP-транспорт панели оркестратора: единственное место, где клиент знает роуты
 * /api/orchestrator/*. Конверт хоста {ok:false, code, message} становится ToolError,
 * а инструмент без роута честно отвечает NOT_CONNECTED - панель не выдумывает данные.
 */

/** Префикс клиентских роутов плагина (совпадает с PANEL_BASE хоста). */
export const PANEL_BASE = '/api/orchestrator'

/** Код отказа «у инструмента нет роута панели». */
export const NOT_CONNECTED = 'NOT_CONNECTED'

/** Ошибка вызова: code - машинный код хоста или NOT_CONNECTED, message - для человека. */
export class ToolError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'ToolError'
    this.code = code
  }
}

/**
 * Роуты панели: имя инструмента -> метод и путь. Список совпадает с PANEL_ROUTES хоста
 * (dsh-orchestrator/lib/services/panel-routes.mjs); чего здесь нет - панелью не подключено.
 */
export const ROUTES = Object.freeze({
  board: Object.freeze({ method: 'GET', path: '/board' }),
  card: Object.freeze({ method: 'GET', path: '/card' }),
  brief: Object.freeze({ method: 'GET', path: '/card/brief' }),
  briefs: Object.freeze({ method: 'GET', path: '/card/briefs' }),
  measures: Object.freeze({ method: 'GET', path: '/card/measures' }),
  change: Object.freeze({ method: 'POST', path: '/card/change' }),
  settingsChange: Object.freeze({ method: 'POST', path: '/settings/change' }),
  move: Object.freeze({ method: 'POST', path: '/card/move' }),
  comment: Object.freeze({ method: 'POST', path: '/card/comment' }),
  ack: Object.freeze({ method: 'POST', path: '/card/ack' }),
  attach: Object.freeze({ method: 'POST', path: '/card/attach' }),
  detach: Object.freeze({ method: 'POST', path: '/card/detach' }),
  flowEvent: Object.freeze({ method: 'POST', path: '/flow/event' }),
  metrics: Object.freeze({ method: 'GET', path: '/metrics' }),
  journal: Object.freeze({ method: 'GET', path: '/journal' }),
  settings: Object.freeze({ method: 'GET', path: '/settings' }),
  soul: Object.freeze({ method: 'GET', path: '/soul' }),
  soulInsert: Object.freeze({ method: 'POST', path: '/soul/insert' }),
  soulRemove: Object.freeze({ method: 'POST', path: '/soul/remove' }),
  soulSet: Object.freeze({ method: 'POST', path: '/soul/set' }),
  soulRestore: Object.freeze({ method: 'POST', path: '/soul/restore' }),
  // §5A.16: агенты, релизы, эксперименты и поиск - те же пути, что у PANEL_ROUTES хоста.
  agentStatus: Object.freeze({ method: 'GET', path: '/agents' }),
  agentPing: Object.freeze({ method: 'POST', path: '/agents/ping' }),
  agentStop: Object.freeze({ method: 'POST', path: '/agents/stop' }),
  agentHandover: Object.freeze({ method: 'POST', path: '/agents/handover' }),
  agentRetire: Object.freeze({ method: 'POST', path: '/agents/retire' }),
  // k5935: подвкладка «Пул» - доступность моделей и ручная проба.
  pool: Object.freeze({ method: 'GET', path: '/pool' }),
  poolProbe: Object.freeze({ method: 'POST', path: '/pool/probe' }),
  releaseList: Object.freeze({ method: 'GET', path: '/releases' }),
  releaseShow: Object.freeze({ method: 'GET', path: '/releases/show' }),
  releaseScope: Object.freeze({ method: 'POST', path: '/releases/scope' }),
  releaseChecks: Object.freeze({ method: 'POST', path: '/releases/checks' }),
  releasePush: Object.freeze({ method: 'POST', path: '/releases/push' }),
  releaseBlock: Object.freeze({ method: 'POST', path: '/releases/block' }),
  releaseUnblock: Object.freeze({ method: 'POST', path: '/releases/unblock' }),
  releaseCancel: Object.freeze({ method: 'POST', path: '/releases/cancel' }),
  experimentList: Object.freeze({ method: 'GET', path: '/experiments' }),
  experimentStart: Object.freeze({ method: 'POST', path: '/experiments/start' }),
  experimentStop: Object.freeze({ method: 'POST', path: '/experiments/stop' }),
  // k5971: глобальный поиск шапки - тот же GET /search, что отдаёт PANEL_ROUTES хоста.
  search: Object.freeze({ method: 'GET', path: '/search' }),
  // S8: уведомления - те же имена, что ждёт экран (NOTIFICATION_ROUTES).
  notifications: Object.freeze({ method: 'GET', path: '/notifications' }),
  notificationAck: Object.freeze({ method: 'POST', path: '/notifications/ack' }),
  notificationsAck: Object.freeze({ method: 'POST', path: '/notifications/ack-all' }),
  // k5897: экран улучшений - те же пути, что у PANEL_ROUTES хоста.
  improvementSignals: Object.freeze({ method: 'GET', path: '/improvements/signals' }),
  improvementCandidates: Object.freeze({ method: 'GET', path: '/improvements/candidates' }),
  improvementInject: Object.freeze({ method: 'GET', path: '/improvements/inject' }),
  improvementArchive: Object.freeze({ method: 'GET', path: '/improvements/archive' }),
})

/** Отказ инструмента, которого нет в ROUTES: одинаковый текст для всех неподключённых. */
export function notConnected(tool) {
  return new ToolError(NOT_CONNECTED, 'Инструмент «' + tool + '» не подключён к панели: у него нет роута ' + PANEL_BASE)
}

/** true для отказа «нет роута» - экран показывает отдельное состояние, а не ошибку связи. */
export function isNotConnected(error) {
  return error instanceof ToolError && error.code === NOT_CONNECTED
}

/** workspaceId страницы: хост обслуживает несколько workspace и выбирает проект по нему. */
function workspaceOf(location) {
  try {
    return new URLSearchParams(location?.search ?? '').get('workspaceId') ?? ''
  } catch {
    return ''
  }
}

/** Query из аргументов: пустые значения не отправляются, массив - через запятую (контракт queryArgs хоста). */
function toQuery(args) {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(args ?? {})) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) {
      if (value.length) params.set(name, value.join(','))
      continue
    }
    params.set(name, String(value))
  }
  return params
}

/**
 * Клиент роутов панели.
 * @param {{fetchImpl?: Function, baseUrl?: string, location?: Location}} options
 *   fetchImpl - подмена fetch в тестах; baseUrl - префикс роутов; location - источник workspaceId.
 */
export function createTransport({ fetchImpl, baseUrl = PANEL_BASE, location = globalThis.location } = {}) {
  const doFetch = fetchImpl ?? ((input, init) => globalThis.fetch(input, init))

  function urlOf(route, args) {
    const params = toQuery(args)
    const workspace = workspaceOf(location)
    if (workspace) params.set('workspaceId', workspace)
    const query = params.toString()
    return baseUrl + route.path + (query ? '?' + query : '')
  }

  async function call(tool, args = {}) {
    const route = ROUTES[tool]
    if (route === undefined) throw notConnected(tool)

    const init = { method: route.method, credentials: 'same-origin', headers: { accept: 'application/json' } }
    if (route.method === 'POST') {
      init.headers['content-type'] = 'application/json'
      init.body = JSON.stringify(args ?? {})
    }

    let response
    try {
      response = await doFetch(urlOf(route, route.method === 'GET' ? args : {}), init)
    } catch (cause) {
      throw new ToolError('OFFLINE', 'Нет связи с панелью оркестратора: ' + (cause?.message ?? cause))
    }

    const text = await response.text()
    let value
    try {
      value = text ? JSON.parse(text) : {}
    } catch {
      throw new ToolError('MALFORMED', 'Ответ панели - не JSON (HTTP ' + response.status + ')')
    }
    if (value?.ok === false) throw new ToolError(value.code ?? 'ERROR', value.message ?? 'Панель отказала без описания')
    if (!response.ok) throw new ToolError('HTTP_' + response.status, 'Панель ответила HTTP ' + response.status)
    return value
  }

  return Object.freeze({
    call,
    board: () => call('board'),
    card: (id) => call('card', { id }),
    brief: (id) => call('brief', { id }),
    briefs: (id) => call('briefs', { id }),
    measures: (id) => call('measures', { id }),
    move: (params) => call('move', params),
    comment: (id, content) => call('comment', { id, content }),
    ack: (id, commentId) => call('ack', { id, commentId }),
    attach: (params) => call('attach', params),
    detach: (id, attachmentId) => call('detach', { id, attachmentId }),
    flowEvent: (params) => call('flowEvent', params),
    metrics: (params = {}) => call('metrics', params),
    experimentList: (params = {}) => call('experimentList', params),
    search: (params = {}) => call('search', params),
    journal: (params = {}) => call('journal', params),
    settings: () => call('settings'),
    settingsChange: (params) => call('settingsChange', params),
    releases: () => call('releaseList'),
    releaseChecks: (params) => call('releaseChecks', params),
    releasePush: (params) => call('releasePush', params),
    releaseBlock: (params) => call('releaseBlock', params),
    releaseUnblock: (params) => call('releaseUnblock', params),
    soul: (role) => call('soul', { role }),
    notifications: (params = {}) => call('notifications', params),
    notificationAck: (id) => call('notificationAck', { id }),
    notificationsAck: () => call('notificationsAck'),
    pool: () => call('pool'),
    poolProbe: (params = {}) => call('poolProbe', params),
    improvementSignals: (params = {}) => call('improvementSignals', params),
    improvementCandidates: (params = {}) => call('improvementCandidates', params),
    improvementInject: (params = {}) => call('improvementInject', params),
    improvementArchive: (params = {}) => call('improvementArchive', params),
  })
}
