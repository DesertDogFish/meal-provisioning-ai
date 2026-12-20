// k5770: тесты хост-роутов панели на фейковом connection и временном store.
// Доказательства: все PANEL_ROUTES регистрируются и снимаются, board отдаёт числа store,
// move идёт тем же путём, что card_move (событие manual_move), битые запросы - конверт 400/404.
// §5A.16: агенты, релизы, эксперименты и поиск отвечают контрактами инструментов, а
// неподключённый инструмент клиента отказывает NOT_CONNECTED со своим именем.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

import { collectSettings } from '../guard/lib/process-settings.mjs'
import { writeLiveAgentsSnapshot } from '../live-agents-snapshot.mjs'
import { ATTACHMENT_MAX_BYTES } from '../store/cards.mjs'
import { openStore } from '../store/index.mjs'
import { createReleasesRepository } from '../store/releases.mjs'
import { createCardTools } from '../tools/cards.mjs'
import { createSettingTools, sectionOfSettingKey } from '../tools/settings.mjs'
import { createSoulTools } from '../tools/soul.mjs'
import { createSpawnTools } from '../tools/spawn.mjs'
import {
  CARD_EVENT_WINDOW, PANEL_BASE, PANEL_ROUTES, PROCESS_SECTIONS, processSectionOf, registerPanelRoutes,
} from './panel-routes.mjs'
import { NOT_CONNECTED, ROUTES, createTransport } from '../../client-src/transport.js'

const HEALTH = '/api/orchestrator/health'
const BOARD = '/api/orchestrator/board'
const CARD = '/api/orchestrator/card'
const BRIEF = '/api/orchestrator/card/brief'
const BRIEFS = '/api/orchestrator/card/briefs'
const MEASURES = '/api/orchestrator/card/measures'
const MOVE = '/api/orchestrator/card/move'
const COMMENT = '/api/orchestrator/card/comment'
const CHANGE = '/api/orchestrator/card/change'
const ACK = '/api/orchestrator/card/ack'
const ATTACH = '/api/orchestrator/card/attach'
const DETACH = '/api/orchestrator/card/detach'
const ATTACHMENT = '/api/orchestrator/card/attachment'
const FLOW = '/api/orchestrator/flow/event'
const SETTINGS = '/api/orchestrator/settings'
const SETTINGS_CHANGE = '/api/orchestrator/settings/change'
const SOUL = '/api/orchestrator/soul'
const SOUL_INSERT = '/api/orchestrator/soul/insert'
const SOUL_REMOVE = '/api/orchestrator/soul/remove'
const SOUL_SET = '/api/orchestrator/soul/set'
const SOUL_RESTORE = '/api/orchestrator/soul/restore'
const METRICS = '/api/orchestrator/metrics'
const JOURNAL = '/api/orchestrator/journal'
const AGENTS = '/api/orchestrator/agents'
const AGENTS_PING = AGENTS + '/ping'
const AGENTS_RETIRE = AGENTS + '/retire'
const RELEASES = '/api/orchestrator/releases'
const RELEASES_SHOW = RELEASES + '/show'
const RELEASES_SCOPE = RELEASES + '/scope'
const RELEASES_CHECKS = RELEASES + '/checks'
const RELEASES_PUSH = RELEASES + '/push'
const RELEASES_BLOCK = RELEASES + '/block'
const RELEASES_UNBLOCK = RELEASES + '/unblock'
const RELEASES_CANCEL = RELEASES + '/cancel'
const EXPERIMENTS = '/api/orchestrator/experiments'
const EXPERIMENTS_START = EXPERIMENTS + '/start'
const EXPERIMENTS_STOP = EXPERIMENTS + '/stop'
const SEARCH = '/api/orchestrator/search'
const NOTIFICATIONS = '/api/orchestrator/notifications'
const NOTIFICATIONS_ACK = NOTIFICATIONS + '/ack'
const NOTIFICATIONS_ACK_ALL = NOTIFICATIONS + '/ack-all'
const POOL = '/api/orchestrator/pool'
const POOL_PROBE = POOL + '/probe'

/** Фейковый connection: запоминает роуты и умеет их снимать, как fetch.register DSH. */
function fakeConnection() {
  const routes = new Map()
  return {
    routes,
    connection: {
      fetch: {
        register(route) {
          const key = route.methods.join(',') + ' ' + route.path
          if (routes.has(key)) throw new Error('двойная регистрация: ' + key)
          routes.set(key, route)
          return () => routes.delete(key)
        },
      },
    },
  }
}

/** Базовая доска теста: три колонки и три карточки. */
function seedSmall(store) {
  const columns = [['todo', 'Todo'], ['in_progress', 'In Progress'], ['done', 'Done']]
  columns.forEach(([id, title], position) => store.columns.save({ id, title, position }))
  store.cards.create({ id: 'k1', columnId: 'todo', title: 'Первая' })
  store.cards.create({ id: 'k2', columnId: 'todo', title: 'Вторая' })
  store.cards.create({ id: 'k3', columnId: 'in_progress', title: 'Третья' })
}

/** Шесть колонок и 219 карточек: больше дефолтного лимита find (50), как живой store проекта. */
const LARGE_COLUMNS = Object.freeze([
  ['triage', 'Triage'], ['todo', 'Todo'], ['in_progress', 'In Progress'],
  ['review', 'Review'], ['done', 'Done'], ['archive', 'Archive'],
])
const LARGE_CARDS = 219

function seedLarge(store) {
  store.transaction(() => {
    LARGE_COLUMNS.forEach(([id, title], position) => store.columns.save({ id, title, position }))
    for (let i = 1; i <= LARGE_CARDS; i += 1) {
      store.cards.create({ id: 'k' + i, columnId: LARGE_COLUMNS[i % LARGE_COLUMNS.length][0], title: 'Карточка ' + i })
    }
  })
}

/** Временный store; seed - наполнение (false отключает); deps - свои инструменты или функция от store. */
async function withRoutes(run, { seed = seedSmall, deps = {} } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'panel-routes-'))
  let store
  try {
    store = openStore({ file: join(dir, 'orchestrator.db') })
    if (seed) seed(store)
    const tools = createCardTools({ store, actor: 'user' })
    const { connection, routes } = fakeConnection()
    const extra = typeof deps === 'function' ? deps({ store, tools }) : deps
    const disposers = registerPanelRoutes({ connection, store, tools, ...extra })
    return await run({ store, tools, routes, disposers })
  } finally {
    store?.close()
    await rm(dir, { recursive: true, force: true })
  }
}

/** Роут по методу и пути (query часть запроса в реестр не входит). */
function routeOf(routes, path, method = 'GET') {
  const route = routes.get(method + ' ' + path.split('?')[0])
  assert.ok(route, 'роут не зарегистрирован: ' + method + ' ' + path)
  return route
}

/** Вызов роута как из браузера: JSON-тело, разбор конверта, HTTP-код отдельно. */
async function call(routes, path, { method = 'GET', body, raw, headers = {} } = {}) {
  const init = { method, headers: { ...headers } }
  if (body !== undefined) {
    init.headers['content-type'] = 'application/json'
    init.body = JSON.stringify(body)
  }
  if (raw !== undefined) {
    init.headers['content-type'] = 'application/json'
    init.body = raw
  }
  const response = await routeOf(routes, path, method).fetch(new Request('http://localhost' + path, init))
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null }
}

test('регистрирует все PANEL_ROUTES и снимает их disposer-ами', async () => {
  await withRoutes(async ({ routes, disposers }) => {
    assert.equal(routes.size, PANEL_ROUTES.length)
    assert.deepEqual(
      [...routes.keys()].sort(),
      PANEL_ROUTES.map((route) => route.method + ' ' + route.path).sort(),
    )
    assert.equal(disposers.length, PANEL_ROUTES.length)
    for (const dispose of disposers) dispose()
    assert.equal(routes.size, 0)
  })
})

test('без зависимостей - TypeError с именем параметра', () => {
  assert.throws(() => registerPanelRoutes({}), { name: 'TypeError', message: /connection/ })
  assert.throws(
    () => registerPanelRoutes({ connection: { fetch: { register() {} } } }),
    { name: 'TypeError', message: /store/ },
  )
  assert.throws(
    () => registerPanelRoutes({
      connection: { fetch: { register() {} } },
      store: {
        cards: {
          list: () => [], get() {}, countByColumn: () => 0, listAcks: () => [],
          listAttachments: () => [], getAttachment: () => null, addAttachment() {}, removeAttachment() {},
        },
        columns: { list: () => [] },
        events: { tail: () => ({ events: [], cursor: 0 }) },
        measurements: { list: () => [] },
      },
    }),
    { name: 'TypeError', message: /tools/ },
  )
})

test('health отдаёт версию схемы и число карточек store', async () => {
  await withRoutes(async ({ routes }) => {
    const { status, body } = await call(routes, HEALTH)
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.equal(body.cards, 3)
    assert.equal(typeof body.schemaVersion, 'number')
  })
})

test('board отдаёт колонки со счётчиками и все краткие карточки', async () => {
  await withRoutes(async ({ routes }) => {
    const { status, body } = await call(routes, BOARD)
    assert.equal(status, 200)
    assert.deepEqual(body.columns.map((column) => [column.id, column.cards]), [
      ['todo', 2],
      ['in_progress', 1],
      ['done', 0],
    ])
    assert.equal(body.cards.length, 3)
    for (const card of body.cards) {
      assert.equal(typeof card.id, 'string')
      assert.equal(typeof card.title, 'string')
      assert.equal(typeof card.columnId, 'string')
    }
  })
})

test('пустой store - пустая доска, а не ошибка', async () => {
  await withRoutes(async ({ routes }) => {
    const { status, body } = await call(routes, BOARD)
    assert.equal(status, 200)
    assert.deepEqual(body, { columns: [], cards: [] })
  }, { seed: false })
})

test('card отдаёт карточку, комментарии и хвост событий', async () => {
  await withRoutes(async ({ routes, tools }) => {
    tools.comment('k1', 'Первый комментарий')
    const { status, body } = await call(routes, CARD + '?id=k1')
    assert.equal(status, 200)
    assert.equal(body.id, 'k1')
    assert.equal(body.comments.length, 1)
    assert.deepEqual(body.comments[0].acks, [])
    assert.deepEqual(body.flow, { stage: 'todo', owner: false, transitions: ['start'] })
    assert.ok(body.events.length > 0)
    assert.ok(body.events.length <= CARD_EVENT_WINDOW)
  })
})

test('card без id - 400, неизвестная карточка - 404', async () => {
  await withRoutes(async ({ routes }) => {
    const missing = await call(routes, CARD)
    assert.equal(missing.status, 400)
    assert.equal(missing.body.code, 'MISSING_FIELD')
    const unknown = await call(routes, CARD + '?id=k404')
    assert.equal(unknown.status, 404)
    assert.equal(unknown.body.code, 'CARD_NOT_FOUND')
    assert.equal(unknown.body.ok, false)
  })
})

test('move меняет колонку и пишет manual_move от актора user', async () => {
  await withRoutes(async ({ routes, store }) => {
    const { status, body } = await call(routes, MOVE, { method: 'POST', body: { id: 'k1', columnId: 'in_progress' } })
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.deepEqual([body.from, body.to], ['todo', 'in_progress'])
    assert.equal(typeof body.event, 'number')
    assert.equal(store.cards.get('k1').columnId, 'in_progress')
    const event = store.events.list({ cardId: 'k1', kind: 'manual_move', limit: 1 })[0]
    assert.equal(event.actor, 'user')
  })
})

test('move: неизвестная колонка - 400, неизвестная карточка - 404, нет поля - 400', async () => {
  await withRoutes(async ({ routes }) => {
    const column = await call(routes, MOVE, { method: 'POST', body: { id: 'k1', columnId: 'nope' } })
    assert.equal(column.status, 400)
    assert.equal(column.body.code, 'UNKNOWN_COLUMN')
    const card = await call(routes, MOVE, { method: 'POST', body: { id: 'k404', columnId: 'todo' } })
    assert.equal(card.status, 404)
    assert.equal(card.body.code, 'CARD_NOT_FOUND')
    const field = await call(routes, MOVE, { method: 'POST', body: { id: 'k1' } })
    assert.equal(field.status, 400)
    assert.equal(field.body.code, 'MISSING_FIELD')
  })
})

test('move в Done требует confirm, повтор с ним проходит', async () => {
  await withRoutes(async ({ routes }) => {
    const refused = await call(routes, MOVE, { method: 'POST', body: { id: 'k2', columnId: 'done' } })
    assert.equal(refused.status, 400)
    assert.equal(refused.body.code, 'CONFIRM_REQUIRED')
    const confirmed = await call(routes, MOVE, { method: 'POST', body: { id: 'k2', columnId: 'done', confirm: true } })
    assert.equal(confirmed.status, 200)
  })
})

test('битый JSON и не объект - разные коды 400', async () => {
  await withRoutes(async ({ routes }) => {
    const broken = await call(routes, MOVE, { method: 'POST', raw: '{ not json' })
    assert.equal(broken.status, 400)
    assert.equal(broken.body.code, 'INVALID_JSON')
    const notObject = await call(routes, MOVE, { method: 'POST', raw: '[1,2]' })
    assert.equal(notObject.status, 400)
    assert.equal(notObject.body.code, 'INVALID_BODY')
  })
})

test('comment пишет комментарий и событие comment_added', async () => {
  await withRoutes(async ({ routes, store }) => {
    const { status, body } = await call(routes, COMMENT, { method: 'POST', body: { id: 'k2', content: 'Заметка' } })
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.equal(store.cards.listComments('k2').length, 1)
    assert.equal(store.events.list({ cardId: 'k2', kind: 'comment_added', limit: 1 }).length, 1)
  })
})

test('comment: пустой текст и длиннее 2000 - 400', async () => {
  await withRoutes(async ({ routes, store }) => {
    const empty = await call(routes, COMMENT, { method: 'POST', body: { id: 'k2', content: '  ' } })
    assert.equal(empty.status, 400)
    assert.equal(empty.body.code, 'MISSING_FIELD')
    const long = await call(routes, COMMENT, { method: 'POST', body: { id: 'k2', content: 'x'.repeat(2001) } })
    assert.equal(long.status, 400)
    assert.equal(long.body.code, 'COMMENT_TOO_LONG')
    assert.equal(store.cards.listComments('k2').length, 0)
  })
})

test('POST с чужого origin - 403 и без записи, свой origin проходит', async () => {
  await withRoutes(async ({ routes, store }) => {
    const denied = await call(routes, COMMENT, {
      method: 'POST', body: { id: 'k2', content: 'чужой' }, headers: { origin: 'http://evil.example' },
    })
    assert.equal(denied.status, 403)
    assert.equal(denied.body.code, 'CROSS_ORIGIN')
    assert.equal(store.cards.listComments('k2').length, 0)
    const allowed = await call(routes, COMMENT, {
      method: 'POST', body: { id: 'k2', content: 'свой' }, headers: { origin: 'http://localhost' },
    })
    assert.equal(allowed.status, 200)
  })
})

test('change сохраняет описание через card_change и пишет card_updated от user', async () => {
  await withRoutes(async ({ routes, store }) => {
    const { status, body } = await call(routes, CHANGE, { method: 'POST', body: { id: 'k1', patch: { note: 'Новое описание' } } })
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.equal(body.card.note, 'Новое описание')
    assert.equal(store.cards.get('k1').note, 'Новое описание')
    const event = store.events.list({ cardId: 'k1', kind: 'card_updated', limit: 1 })[0]
    assert.equal(event.actor, 'user')
    assert.deepEqual(event.payload.changes, { note: 'Новое описание' })
    const card = await call(routes, CARD + '?id=k1')
    assert.equal(card.body.note, 'Новое описание')
  })
})

test('k6006: change статуса карточкой пишет status_change от user и отдаёт новый статус', async () => {
  await withRoutes(async ({ routes, store }) => {
    store.cards.update('k1', { status: 'running' })
    const { status, body } = await call(routes, CHANGE, {
      method: 'POST', body: { id: 'k1', patch: { status: 'suspended', statusReason: 'manual' } },
    })
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.equal(body.card.status, 'suspended')
    assert.equal(body.card.statusReason, 'manual')
    const event = store.events.list({ cardId: 'k1', kind: 'status_change', limit: 1 })[0]
    assert.equal(event.actor, 'user')
    assert.deepEqual(event.payload, { from: 'running', to: 'suspended', reason: 'manual' })
  })
})

test('change: без patch - 400, неизвестная карточка - 404', async () => {
  await withRoutes(async ({ routes }) => {
    const missing = await call(routes, CHANGE, { method: 'POST', body: { id: 'k1' } })
    assert.equal(missing.status, 400)
    assert.equal(missing.body.code, 'MISSING_FIELD')
    const unknown = await call(routes, CHANGE, { method: 'POST', body: { id: 'k404', patch: { note: 'x' } } })
    assert.equal(unknown.status, 404)
    assert.equal(unknown.body.code, 'CARD_NOT_FOUND')
  })
})

test('ack подтверждает прочтение через card_ack и пишет comment_ack', async () => {
  await withRoutes(async ({ routes, store, tools }) => {
    const comment = tools.comment('k1', 'Прочитай меня', { requiresAck: true })
    const other = tools.comment('k1', 'И меня', { requiresAck: true })
    const before = await call(routes, CARD + '?id=k1')
    assert.equal(before.body.comments[0].requiresAck, true)
    assert.deepEqual(before.body.comments[0].acks, [])
    const { status, body } = await call(routes, ACK, { method: 'POST', body: { id: 'k1', commentId: comment.id } })
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.deepEqual(body.ackPending, [other.id], 'неподтверждённый комментарий остаётся в очереди')
    assert.deepEqual(store.cards.listAcks(comment.id).map((ack) => ack.agent), ['user'])
    assert.equal(store.events.list({ cardId: 'k1', kind: 'comment_ack', limit: 1 }).length, 1)
    const after = await call(routes, CARD + '?id=k1')
    assert.deepEqual(after.body.comments[0].acks.map((ack) => ack.agent), ['user'])
  })
})

test('ack: неизвестный комментарий - 404 конвертом', async () => {
  await withRoutes(async ({ routes }) => {
    const { status, body } = await call(routes, ACK, { method: 'POST', body: { id: 'k1', commentId: 'c404' } })
    assert.equal(status, 404)
    assert.equal(body.code, 'COMMENT_NOT_FOUND')
  })
})

/* ---------- D2b: вложения карточки ---------- */

/** 1x1 png (70 байт): настоящая сигнатура PNG, чтобы attach проверял файл, а не заглушку. */
const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

test('attach сохраняет png из base64: вложение в store, url в card, байты по url', async () => {
  await withRoutes(async ({ routes, store }) => {
    const { status, body } = await call(routes, ATTACH, {
      method: 'POST', body: { id: 'k1', name: 'dot.png', dataBase64: PNG_1PX },
    })
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.equal(body.attachment.name, 'dot.png')
    assert.equal(body.attachment.mime, 'image/png')
    assert.equal(body.attachment.size, Buffer.from(PNG_1PX, 'base64').length)
    assert.equal(store.cards.listAttachments('k1').length, 1)

    const card = await call(routes, CARD + '?id=k1')
    assert.equal(card.body.attachments.length, 1)
    assert.equal(card.body.attachments[0].id, body.attachment.id)
    assert.equal(card.body.attachments[0].relPath, undefined, 'путь на диске не уходит клиенту')
    assert.equal(card.body.attachments[0].url, ATTACHMENT + '?id=' + encodeURIComponent(body.attachment.id))

    const response = await routeOf(routes, ATTACHMENT, 'GET')
      .fetch(new Request('http://localhost' + ATTACHMENT + '?id=' + encodeURIComponent(body.attachment.id)))
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'image/png')
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), Buffer.from(PNG_1PX, 'base64'))
  })
})

test('attach: слишком большой файл - 413 и без записи', async () => {
  await withRoutes(async ({ routes, store }) => {
    const big = Buffer.alloc(ATTACHMENT_MAX_BYTES + 1).toString('base64')
    const { status, body } = await call(routes, ATTACH, { method: 'POST', body: { id: 'k1', name: 'big.png', dataBase64: big } })
    assert.equal(status, 413)
    assert.equal(body.code, 'ATTACHMENT_TOO_LARGE')
    assert.equal(store.cards.listAttachments('k1').length, 0)
  })
})

test('attach: битые данные, не картинка и неизвестная карточка - отказ конвертом', async () => {
  await withRoutes(async ({ routes }) => {
    const broken = await call(routes, ATTACH, { method: 'POST', body: { id: 'k1', name: 'x.png', dataBase64: 'не base64!' } })
    assert.equal(broken.status, 400)
    assert.equal(broken.body.code, 'INVALID_ARGUMENT')
    const empty = await call(routes, ATTACH, { method: 'POST', body: { id: 'k1', name: 'x.png', dataBase64: '' } })
    assert.equal(empty.status, 400)
    assert.equal(empty.body.code, 'MISSING_FIELD')
    const noName = await call(routes, ATTACH, { method: 'POST', body: { id: 'k1', dataBase64: PNG_1PX } })
    assert.equal(noName.status, 400)
    assert.equal(noName.body.code, 'MISSING_FIELD')
    const notImage = await call(routes, ATTACH, { method: 'POST', body: { id: 'k1', name: 'note.txt', dataBase64: PNG_1PX } })
    assert.equal(notImage.status, 400)
    assert.equal(notImage.body.code, 'ATTACHMENT_MIME')
    const unknown = await call(routes, ATTACH, { method: 'POST', body: { id: 'k404', name: 'dot.png', dataBase64: PNG_1PX } })
    assert.equal(unknown.status, 404)
    assert.equal(unknown.body.code, 'CARD_NOT_FOUND')
  })
})

test('detach удаляет вложение; повтор и неизвестная карточка - 404', async () => {
  await withRoutes(async ({ routes, store }) => {
    const added = await call(routes, ATTACH, { method: 'POST', body: { id: 'k1', name: 'dot.png', dataBase64: PNG_1PX } })
    const attachmentId = added.body.attachment.id
    const detached = await call(routes, DETACH, { method: 'POST', body: { id: 'k1', attachmentId } })
    assert.equal(detached.status, 200)
    assert.equal(detached.body.ok, true)
    assert.equal(detached.body.removed, true)
    assert.equal(store.cards.listAttachments('k1').length, 0)
    const card = await call(routes, CARD + '?id=k1')
    assert.deepEqual(card.body.attachments, [])
    const again = await call(routes, DETACH, { method: 'POST', body: { id: 'k1', attachmentId } })
    assert.equal(again.status, 404)
    assert.equal(again.body.code, 'ATTACHMENT_NOT_FOUND')
    const unknown = await call(routes, DETACH, { method: 'POST', body: { id: 'k404', attachmentId } })
    assert.equal(unknown.status, 404)
    assert.equal(unknown.body.code, 'CARD_NOT_FOUND')
  })
})

test('attachment: без id - 400, неизвестное вложение - 404', async () => {
  await withRoutes(async ({ routes }) => {
    const missing = await call(routes, ATTACHMENT)
    assert.equal(missing.status, 400)
    assert.equal(missing.body.code, 'MISSING_FIELD')
    const unknown = await call(routes, ATTACHMENT + '?id=nope')
    assert.equal(unknown.status, 404)
    assert.equal(unknown.body.code, 'ATTACHMENT_NOT_FOUND')
  })
})

test('flow/event: переход идёт тем же инструментом, отказ - с reason, state и checks', async () => {
  await withRoutes(async ({ routes, store }) => {
    // k5990: тип по умолчанию (feat) идёт полным пресетом - testing существует как колонка.
    store.columns.save({ id: 'review', title: 'Review', position: 3 })
    store.columns.save({ id: 'testing', title: 'Testing', position: 4 })
    const started = await call(routes, FLOW, { method: 'POST', body: { card: 'k1', event: 'start' } })
    assert.equal(started.status, 200)
    assert.equal(started.body.ok, true)
    assert.equal(started.body.from, 'todo')
    assert.equal(started.body.to, 'coding')
    assert.equal(store.cards.get('k1').columnId, 'in_progress')

    const review = await call(routes, FLOW, { method: 'POST', body: { card: 'k1', event: 'submit' } })
    assert.equal(review.status, 200)
    assert.equal(review.body.ok, true)
    assert.equal(review.body.to, 'review')
    assert.equal(store.cards.get('k1').columnId, 'review')

    const testing = await call(routes, FLOW, { method: 'POST', body: { card: 'k1', event: 'accept' } })
    assert.equal(testing.status, 200)
    assert.equal(testing.body.ok, true)
    assert.equal(testing.body.to, 'testing')
    assert.equal(store.cards.get('k1').columnId, 'testing')

    const done = await call(routes, FLOW, { method: 'POST', body: { card: 'k1', event: 'pass' } })
    assert.equal(done.status, 200)
    assert.equal(done.body.ok, true)
    assert.equal(done.body.to, 'done')
    assert.equal(store.cards.get('k1').columnId, 'done')
  })
})

test('flow/event: неизвестное событие и неверное decision - отказы конвертом', async () => {
  await withRoutes(async ({ routes }) => {
    const unknown = await call(routes, FLOW, { method: 'POST', body: { card: 'k1', event: 'nonsense' } })
    assert.equal(unknown.status, 200)
    assert.equal(unknown.body.ok, false)
    assert.match(unknown.body.reason, /^UNKNOWN_EVENT:/)
    const decision = await call(routes, FLOW, { method: 'POST', body: { card: 'k1', event: 'start', decision: 'yes' } })
    assert.equal(decision.status, 400)
    assert.equal(decision.body.code, 'INVALID_ARGUMENT')
  })
})

test('чужой метод - 405 конвертом', async () => {
  await withRoutes(async ({ routes }) => {
    const route = routeOf(routes, BOARD, 'GET')
    const response = await route.fetch(new Request('http://localhost' + BOARD, { method: 'POST' }))
    assert.equal(response.status, 405)
    assert.equal((await response.json()).code, 'METHOD_NOT_ALLOWED')
  })
})

test('неожиданный сбой store - 500 конвертом, а не throw', async () => {
  const { connection, routes } = fakeConnection()
  const brokenStore = {
    cards: {
      list() { throw new Error('boom') }, get() {}, countByColumn: () => 0, listAcks: () => [],
      listAttachments: () => [], getAttachment: () => null, addAttachment() {}, removeAttachment() {},
    },
    columns: { list: () => [] },
    events: { tail: () => ({ events: [], cursor: 0 }) },
    measurements: { list: () => [] },
    agents: { list: () => [] },
    releases: { list: () => [] },
    settings: { experiments: { list: () => [] } },
  }
  registerPanelRoutes({
    connection, store: brokenStore, tools: { find() {}, get() {}, move() {}, comment() {}, update() {}, ack() {} },
  })
  const response = await routeOf(routes, HEALTH, 'GET').fetch(new Request('http://localhost' + HEALTH))
  assert.equal(response.status, 500)
  const body = await response.json()
  assert.equal(body.ok, false)
  assert.equal(body.code, 'INTERNAL')
})

test('board: 6 колонок и 219 карточек store - все в ответе, find не обрезает', async () => {
  await withRoutes(async ({ routes }) => {
    const { status, body } = await call(routes, BOARD)
    assert.equal(status, 200)
    assert.deepEqual(body.columns.map((column) => column.id), LARGE_COLUMNS.map(([id]) => id))
    assert.equal(body.cards.length, LARGE_CARDS)
    const expectedIds = Array.from({ length: LARGE_CARDS }, (_, i) => 'k' + (i + 1))
    assert.deepEqual(body.cards.map((card) => card.id).sort(), expectedIds.sort())
    const counts = new Map(body.columns.map((column) => [column.id, 0]))
    for (const card of body.cards) counts.set(card.columnId, counts.get(card.columnId) + 1)
    assert.deepEqual(body.columns.map((column) => [column.id, column.cards]), [...counts])
    assert.equal([...counts.values()].reduce((sum, n) => sum + n, 0), LARGE_CARDS)
    for (const n of counts.values()) assert.ok(n > 0)
    const health = await call(routes, HEALTH)
    assert.equal(health.body.cards, LARGE_CARDS)
  }, { seed: seedLarge })
})

test('board: карточка колонки без записи в columns не теряется', async () => {
  const { connection, routes } = fakeConnection()
  const cards = [
    { id: 'k1', columnId: 'todo', title: 'Видимая' },
    { id: 'k9', columnId: 'ghost', title: 'Сирота' },
  ]
  const store = {
    cards: {
      list: () => cards, get: () => null, countByColumn: (id) => cards.filter((card) => card.columnId === id).length,
      listAcks: () => [], listAttachments: () => [], getAttachment: () => null,
      addAttachment() {}, removeAttachment() {},
    },
    columns: { list: () => [{ id: 'todo', title: 'Todo', position: 0, wipLimit: null }] },
    events: { tail: () => ({ events: [], cursor: 0 }) },
    measurements: { list: () => [] },
    agents: { list: () => [] },
    releases: { list: () => [] },
    settings: { experiments: { list: () => [] } },
  }
  const tools = { find: () => cards.map((card) => ({ ...card })), get() {}, move() {}, comment() {}, update() {}, ack() {} }
  registerPanelRoutes({ connection, store, tools })
  const { status, body } = await call(routes, BOARD)
  assert.equal(status, 200)
  assert.deepEqual(body.columns.map((column) => column.id), ['todo'])
  assert.deepEqual(body.cards.map((card) => card.id), ['k1', 'k9'])
})

/** Доска времени k5936: колонки всех видов, карточки с оценками и замерами, калибровка. */
function seedTimeBoard(store) {
  const columns = [
    ['triage', 'Triage'], ['todo', 'Todo'], ['in_progress', 'In Progress'],
    ['review', 'Review'], ['done', 'Done'], ['archive', 'Archive'],
  ]
  columns.forEach(([id, title], position) => store.columns.save({ id, title, position }))
  const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60000).toISOString()
  // Пять пар «оценка 60 -> факт 120 при C2»: доверенный глобальный k = 60, P50 для C2 = 120.
  for (let i = 1; i <= 5; i += 1) {
    store.cards.create({ id: 'c' + i, columnId: 'done', title: 'Калибровка ' + i, type: 'feat', complexity: 2, estimateMin: 60 })
    store.measurements.add({
      cardId: 'c' + i, agent: 'coder-x', model: 'm1', startTs: minutesAgo(300 + i), finishTs: minutesAgo(180 + i),
      estimateMin: 60, complexity: 2,
    })
  }
  store.cards.create({ id: 'k1', columnId: 'todo', title: 'Todo с оценкой', type: 'feat', complexity: 2, estimateMin: 60 })
  store.cards.create({ id: 'k2', columnId: 'todo', title: 'Todo без оценки' })
  store.cards.create({ id: 'k3', columnId: 'in_progress', title: 'В работе 35 минут', type: 'feat', complexity: 2, estimateMin: 60 })
  store.measurements.add({ cardId: 'k3', agent: 'coder-x', model: 'm1', startTs: minutesAgo(35) })
  store.cards.create({ id: 'k4', columnId: 'in_progress', title: 'Перерасход', estimateMin: 60 })
  store.measurements.add({ cardId: 'k4', agent: 'coder-y', model: 'm1', startTs: minutesAgo(70) })
  store.cards.create({ id: 'k5', columnId: 'review', title: 'Пауза не входит', estimateMin: 45 })
  store.measurements.add({
    cardId: 'k5', agent: 'coder-z', model: 'm1', startTs: minutesAgo(60),
    segments: [{ startTs: minutesAgo(60), endTs: minutesAgo(50) }, { startTs: minutesAgo(40), endTs: minutesAgo(30) }],
  })
  store.cards.create({ id: 'k6', columnId: 'done', title: 'Готовая', type: 'feat', complexity: 2, estimateMin: 60 })
  store.measurements.add({
    cardId: 'k6', agent: 'coder-x', model: 'm1', startTs: minutesAgo(30), finishTs: minutesAgo(20), estimateMin: 60, complexity: 2,
  })
  store.cards.create({ id: 'k7', columnId: 'archive', title: 'Архив без оценки' })
}

test('board k5936: время карточки из P50/оценки и работы, суммы колонок, Done/Archive без суммы', async () => {
  await withRoutes(async ({ routes }) => {
    const { status, body } = await call(routes, BOARD)
    assert.equal(status, 200)
    const cardOf = (id) => body.cards.find((card) => card.id === id)
    const columnOf = (id) => body.columns.find((column) => column.id === id)

    // Не начатая карточка: P50 калибровки (120) важнее estimateMinutes (60), source честный.
    assert.deepEqual(
      [cardOf('k1').forecastMin, cardOf('k1').elapsedMin, cardOf('k1').remainingMin, cardOf('k1').overrunMin, cardOf('k1').started, cardOf('k1').source],
      [120, 0, 120, 0, false, 'p50'],
    )
    // Нет ни истории, ни estimateMinutes - пусто, но поля есть.
    assert.deepEqual(
      [cardOf('k2').forecastMin, cardOf('k2').remainingMin, cardOf('k2').overrunMin, cardOf('k2').started, cardOf('k2').source],
      [null, null, null, false, null],
    )
    // Открытый сегмент: 35 минут работы вычтены из прогноза.
    assert.deepEqual(
      [cardOf('k3').forecastMin, cardOf('k3').elapsedMin, cardOf('k3').remainingMin, cardOf('k3').overrunMin, cardOf('k3').started],
      [120, 35, 85, 0, true],
    )
    // Время вышло: остаток 0, перерасход 10, фолбэк на оценку 60.
    assert.deepEqual(
      [cardOf('k4').forecastMin, cardOf('k4').elapsedMin, cardOf('k4').remainingMin, cardOf('k4').overrunMin, cardOf('k4').source],
      [60, 70, 0, 10, 'estimate'],
    )
    // Пауза (два сегмента по 10 минут) не входит в прошедшее время.
    assert.deepEqual(
      [cardOf('k5').elapsedMin, cardOf('k5').remainingMin, cardOf('k5').started],
      [20, 25, true],
    )

    // Triage/Todo складывают прогноз; карточка без оценки не ломает сумму, но считается.
    assert.deepEqual(columnOf('triage').time, {
      sumKind: 'forecast', sumMin: null, forecastMin: 0, remainingMin: 0, overrunMin: 0, cards: 0, noEstimate: 0,
    })
    assert.deepEqual(columnOf('todo').time, {
      sumKind: 'forecast', sumMin: 120, forecastMin: 120, remainingMin: 120, overrunMin: 0, cards: 2, noEstimate: 1,
    })
    // Идущие колонки складывают остаток; перерасход виден отдельной суммой.
    assert.deepEqual(columnOf('in_progress').time, {
      sumKind: 'remaining', sumMin: 85, forecastMin: 180, remainingMin: 85, overrunMin: 10, cards: 2, noEstimate: 0,
    })
    assert.deepEqual(columnOf('review').time, {
      sumKind: 'remaining', sumMin: 25, forecastMin: 45, remainingMin: 25, overrunMin: 0, cards: 1, noEstimate: 0,
    })
    // Done/Archive - суммы нет (число карточек и без оценки остаются).
    assert.equal(columnOf('done').time.sumKind, null)
    assert.equal(columnOf('done').time.sumMin, null)
    assert.equal(columnOf('done').time.forecastMin, null)
    assert.equal(columnOf('archive').time.sumMin, null)
    assert.equal(columnOf('archive').time.noEstimate, 1)
    assert.equal(columnOf('done').time.cards, 6)
  }, { seed: seedTimeBoard })
})

test('move и comment с панели видны на доске и в карточке', async () => {
  await withRoutes(async ({ routes }) => {
    const moved = await call(routes, MOVE, { method: 'POST', body: { id: 'k1', columnId: 'done', confirm: true } })
    assert.equal(moved.status, 200)
    let board = await call(routes, BOARD)
    assert.equal(board.body.cards.find((card) => card.id === 'k1').columnId, 'done')
    assert.deepEqual(board.body.columns.map((column) => [column.id, column.cards]), [
      ['todo', 1], ['in_progress', 1], ['done', 1],
    ])
    const commented = await call(routes, COMMENT, { method: 'POST', body: { id: 'k1', content: 'после переноса' } })
    assert.equal(commented.status, 200)
    board = await call(routes, BOARD)
    assert.equal(board.body.cards.find((card) => card.id === 'k1').title, 'Первая')
    const card = await call(routes, CARD + '?id=k1')
    assert.equal(card.body.column, 'Done')
    assert.equal(card.body.comments.length, 1)
  })
})

test('settings отдаёт дерево ключей, секреты - маркером без значения', async () => {
  await withRoutes(async ({ routes, store }) => {
    store.settings.set('board.theme', 'light')
    store.settings.set('git.token', 'super-secret-token')
    const { status, body } = await call(routes, SETTINGS)
    assert.equal(status, 200)
    assert.equal(body.settings.board.theme, 'light')
    assert.deepEqual(body.settings.git.token, { set: true })
    assert.equal(JSON.stringify(body).includes('super-secret-token'), false)
  })
})

test('settings: реестр S6 объединяет store, колонки и процесс с источниками', async () => {
  await withRoutes(async ({ routes, store }) => {
    // k5954: board.theme устарел (readonly) - живой select проверяем на board.mode.
    store.settings.set('board.mode', 'release')
    store.settings.set('git.token', 'super-secret-token')
    const { status, body } = await call(routes, SETTINGS)
    assert.equal(status, 200)
    assert.equal(body.settings.board.mode, 'release')

    const byKey = new Map(body.registry.map((entry) => [entry.key, entry]))
    const mode = byKey.get('board.mode')
    assert.deepEqual([mode.source, mode.type, mode.section, mode.editable], ['store', 'select', 'board', true])
    assert.deepEqual(byKey.get('git.token').value, { set: true })
    assert.equal(JSON.stringify(body).includes('super-secret-token'), false)

    const columns = byKey.get('board.columns')
    assert.equal(columns.source, 'store')
    assert.deepEqual(columns.value.map((column) => column.id), ['todo', 'in_progress', 'done'])
    assert.equal(columns.editable, false)

    const wip = byKey.get('process.processWipLimit')
    assert.equal(wip.source, 'store')
    assert.equal(wip.section, 'models')
    assert.equal(wip.editable, false)
    assert.equal(byKey.get('process.pool.size').source, 'store')
    assert.equal(byKey.get('process.doneLimit').section, 'board')

    // Каждая строка реестра живёт в своей вкладке S6: процесс - только в PROCESS_SECTIONS,
    // store - везде, кроме намеренно нередактируемых.
    for (const entry of body.registry) {
      if (entry.key.startsWith('process.')) {
        assert.ok(PROCESS_SECTIONS.includes(entry.section), entry.key + ' → ' + entry.section)
      } else if (entry.editable) {
        assert.notEqual(entry.section, 'all', entry.key)
      }
    }
  })
})

test('processSectionOf: каждое семейство строк процесса видит свою вкладку S6', () => {
  const expected = [
    ['pool.models:sub/subq-savant-1.4', 'models'],
    ['pool.branch', 'models'],
    ['processWipLimit', 'models'],
    ['reviewFirst', 'models'],
    ['doneLimit', 'board'],
    ['gates.unpushedMainMinutes', 'release'],
    ['liteWork.maxFiles', 'automation'],
    ['staleMin', 'automation'],
    ['blockedMin', 'automation'],
    ['treeDirtyMax', 'automation'],
    ['verdictN', 'experiments'],
    ['deadlineRounds', 'experiments'],
    ['staleAfter', 'experiments'],
    ['reviewPeriod', 'experiments'],
    ['rotationRounds', 'experiments'],
    ['calibrationWindow', 'experiments'],
    ['calibrationWarnFactor', 'experiments'],
    ['flakesWindow', 'experiments'],
    ['flakesDefaultMax', 'experiments'],
    ['feedbackOpenMax', 'experiments'],
    ['quarantineMaxDays', 'experiments'],
    ['practices.maxKb', 'flow'],
    ['practicesCandidateWindow', 'flow'],
    ['injectBlocks', 'data'],
    ['journalKb:tasks/retro-log.md', 'data'],
    ['journalKeepIterations', 'data'],
    ['finishedWithoutMetricMin', 'data'],
    ['lint:complexity', 'data'],
    ['dep:no-circular', 'data'],
    ['dup:percentage', 'data'],
    ['coverage-front:pages', 'data'],
    ['coverage-back:LINE', 'data'],
    ['bundle:baseline', 'data'],
  ]
  for (const [key, section] of expected) assert.equal(processSectionOf(key), section, key)
})

test('processSectionOf: ни один ключ реестра процесса не остаётся в «Все настройки»', () => {
  const rows = collectSettings()
  assert.ok(rows.length > 0)
  for (const row of rows) {
    const section = processSectionOf(row.key)
    assert.notEqual(section, 'all', row.key)
    assert.ok(PROCESS_SECTIONS.includes(section), row.key + ' → ' + section)
  }
})

test('sectionOfSettingKey: store-ключи получают вкладку, нередактируемый легаси-алиас - нет', () => {
  const expected = [
    ['pool.branch', 'models'],
    ['review.wipLimit', 'models'],
    ['agents.maxSessionMinutes', 'models'],
    ['git.token', 'access'],
    ['secretKeySource', 'access'],
    ['board.mode', 'board'],
    ['flow.manualMode', 'flow'],
    ['release.autoPush', 'release'],
    ['integrate.preCheck', 'release'],
    ['automation.autoRetry', 'automation'],
    ['tick.intervalSec', 'automation'],
    ['notifications.sound', 'notifications'],
    ['experiments.maxConcurrent', 'experiments'],
    ['storage.backupKeep', 'data'],
    ['migration.complete', 'data'],
    ['role.soul.coder', 'soul'],
  ]
  for (const [key, section] of expected) assert.equal(sectionOfSettingKey(key), section, key)
  // Легаси-алиас нередактируем (READONLY_SETTING_KEYS) - единственный store-ключ в «Все настройки».
  assert.equal(sectionOfSettingKey('agentCannotChangeSettings'), 'all')
})

test('settings/change меняет значение, невалидное и неизвестное - отказ без записи', async () => {
  await withRoutes(async ({ routes, store }) => {
    const changed = await call(routes, SETTINGS_CHANGE, { method: 'POST', body: { key: 'board.mode', value: 'release' } })
    assert.equal(changed.status, 200)
    assert.equal(changed.body.ok, true)
    assert.equal(store.settings.get('board.mode'), 'release')
    const invalid = await call(routes, SETTINGS_CHANGE, { method: 'POST', body: { key: 'board.mode', value: 'neon' } })
    assert.equal(invalid.status, 400)
    assert.equal(invalid.body.code, 'INVALID_SETTING')
    assert.equal(store.settings.get('board.mode'), 'release')
    const unknown = await call(routes, SETTINGS_CHANGE, { method: 'POST', body: { key: 'nope.key', value: 1 } })
    assert.equal(unknown.status, 400)
    assert.equal(store.settings.has('nope.key'), false)
  })
})

test('settings/change: ownerInstruction null меняет рычаги панели, GET /settings показывает новое', async () => {
  await withRoutes(async ({ routes, store }) => {
    const changes = [
      ['board.mode', 'release'],
      ['board.intakeOpen', false],
      ['flow.manualMode', true],
      ['board.stop', true],
    ]
    for (const [key, value] of changes) {
      const res = await call(routes, SETTINGS_CHANGE, { method: 'POST', body: { key, value, ownerInstruction: null } })
      assert.equal(res.status, 200)
      assert.equal(res.body.ok, true)
      assert.equal(store.settings.get(key), value)
    }
    const shown = await call(routes, SETTINGS)
    assert.equal(shown.status, 200)
    assert.equal(shown.body.settings.board.mode, 'release')
    assert.equal(shown.body.settings.board.intakeOpen, false)
    assert.equal(shown.body.settings.flow.manualMode, true)
    assert.equal(shown.body.settings.board.stop, true)
  })
})

test('soul: показ, вставка, установка текста и откат версии', async () => {
  await withRoutes(async ({ routes, store }) => {
    const empty = await call(routes, SOUL + '?role=coder')
    assert.equal(empty.status, 200)
    assert.deepEqual(empty.body, { role: 'coder', soul: '', insertions: [], versions: [] })

    const first = await call(routes, SOUL_SET, { method: 'POST', body: { role: 'coder', text: 'Первый Соул' } })
    assert.equal(first.status, 200)
    assert.equal(first.body.version, 1)

    const inserted = await call(routes, SOUL_INSERT, { method: 'POST', body: { role: 'coder', text: 'Вставка оркестратора' } })
    assert.equal(inserted.status, 200)
    assert.equal(inserted.body.insertions.length, 1)
    assert.equal(inserted.body.insertions[0].author, 'user')

    const removed = await call(routes, SOUL_REMOVE, { method: 'POST', body: { role: 'coder', index: 0 } })
    assert.equal(removed.status, 200)
    assert.equal(removed.body.removed.text, 'Вставка оркестратора')
    assert.equal(removed.body.insertions.length, 0)

    const second = await call(routes, SOUL_SET, { method: 'POST', body: { role: 'coder', text: 'Второй Соул' } })
    assert.equal(second.body.version, 2)

    const restored = await call(routes, SOUL_RESTORE, { method: 'POST', body: { role: 'coder', version: 1 } })
    assert.equal(restored.status, 200)
    assert.equal(restored.body.restoredFrom, 1)
    assert.equal(restored.body.version, 3)
    assert.equal(restored.body.soul, 'Первый Соул')
    assert.equal(store.settings.get('role.soul.coder'), 'Первый Соул')

    const shown = await call(routes, SOUL + '?role=coder')
    assert.equal(shown.body.soul, 'Первый Соул')
    assert.deepEqual(shown.body.versions.map((item) => item.version), [3, 2, 1])
  })
})

test('soul: без role, неизвестная роль и версия - отказы конвертом', async () => {
  await withRoutes(async ({ routes }) => {
    const missing = await call(routes, SOUL)
    assert.equal(missing.status, 400)
    assert.equal(missing.body.code, 'MISSING_FIELD')
    const role = await call(routes, SOUL + '?role=nope')
    assert.equal(role.status, 400)
    assert.equal(role.body.code, 'ROLE_UNKNOWN')
    const version = await call(routes, SOUL_RESTORE, { method: 'POST', body: { role: 'coder', version: 99 } })
    assert.equal(version.status, 404)
    assert.equal(version.body.code, 'VERSION_NOT_FOUND')
  })
})

test('чужие права: lead не меняет текст Соула, agent не меняет настройку', async () => {
  await withRoutes(async ({ routes, store }) => {
    const soul = await call(routes, SOUL_SET, { method: 'POST', body: { role: 'coder', text: 'Чужой' } })
    assert.equal(soul.status, 403)
    assert.equal(soul.body.code, 'SOUL_FORBIDDEN')
    const setting = await call(routes, SETTINGS_CHANGE, { method: 'POST', body: { key: 'board.mode', value: 'release' } })
    assert.equal(setting.status, 403)
    assert.equal(setting.body.code, 'SETTINGS_FORBIDDEN')
    assert.equal(store.settings.get('role.soul.coder'), null)
    assert.equal(store.settings.get('board.mode'), null)
  }, {
    deps: ({ store }) => ({
      soulTools: createSoulTools({ store, actor: 'lead' }),
      settingTools: createSettingTools({ store, actor: 'agent', agent: 'coder-test' }),
    }),
  })
})


/* ---------- D4: метрики и журнал ---------- */

const FROM = '2026-01-01T00:00:00.000Z'
const TO = '2026-01-02T00:00:00.000Z'
const windowQuery = '?from=' + encodeURIComponent(FROM) + '&to=' + encodeURIComponent(TO)

/** 2 карточки, 3 события и 2 замера (закрытый на 40 минут и открытый) - всё внутри FROM..TO. */
function seedWindow(store) {
  store.columns.save({ id: 'todo', title: 'Todo', position: 1 })
  store.columns.save({ id: 'done', title: 'Done', position: 2 })
  store.cards.create({ id: 'k1', columnId: 'todo', title: 'Первая', status: 'waiting', createdAt: FROM })
  store.cards.create({ id: 'k2', columnId: 'done', title: 'Вторая', status: 'done', createdAt: '2026-01-01T10:00:00.000Z' })
  store.events.append({ kind: 'tick', ts: '2026-01-01T09:30:00.000Z', actor: 'system' })
  store.events.append({ kind: 'done', ts: '2026-01-01T11:00:00.000Z', cardId: 'k2', actor: 'lead', payload: {} })
  store.events.append({
    kind: 'stage', ts: '2026-01-01T12:00:00.000Z', cardId: 'k1', agent: 'coder-1', actor: 'agent', payload: { stage: 'code' },
  })
  store.measurements.add({
    cardId: 'k1', agent: 'coder-1', model: 'pool/model',
    startTs: '2026-01-01T09:05:00.000Z', finishTs: '2026-01-01T09:45:00.000Z',
  })
  store.measurements.add({ cardId: 'k2', agent: 'coder-2', model: 'pool/model', startTs: '2026-01-01T10:00:00.000Z' })
}

test('metrics отдаёт числа окна: карточки по колонкам/статусам, события по kind, замеры', async () => {
  await withRoutes(async ({ routes, store }) => {
    const before = store.events.list({ afterId: 0 }).length
    const { status, body } = await call(routes, METRICS + windowQuery)
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.deepEqual(body.window, { from: FROM, to: TO })
    assert.deepEqual(body.metrics.cards.byColumn, { done: 1, todo: 1 })
    assert.deepEqual(body.metrics.cards.byStatus, { done: 1, waiting: 1 })
    assert.deepEqual(body.metrics.events.byKind, { done: 1, stage: 1, tick: 1 })
    assert.deepEqual(body.metrics.measurements, { count: 2, totalMin: 40 })
    assert.equal(store.events.list({ afterId: 0 }).length, before, 'чтение не пишет события')
  }, { seed: seedWindow })
})

test('metrics: derived §14.2 добавлены аддитивно рядом с агрегатами окна', async () => {
  await withRoutes(async ({ routes }) => {
    const { status, body } = await call(routes, METRICS + windowQuery)
    assert.equal(status, 200)
    assert.deepEqual(body.derived.window, { from: FROM, to: TO })
    assert.equal(Object.keys(body.derived.metrics).length, 16)
    assert.equal(body.derived.metrics.throughput.status, 'ok')
    assert.equal(body.derived.metrics.throughput.value, 1)
    assert.equal(body.derived.metrics.throughput.n, 1)
    assert.equal(body.derived.metrics.leadTime.status, 'ok')
    assert.equal(body.derived.metrics.leadTime.value, 60)
    // Метрика без источника в этом окне честно помечена причиной, а не нулём.
    assert.equal(body.derived.metrics.changeFailureRate.status, 'no-data')
    assert.match(body.derived.metrics.changeFailureRate.reason, /push/)
    // Агрегаты metric_show не изменились.
    assert.deepEqual(body.metrics.measurements, { count: 2, totalMin: 40 })
  }, { seed: seedWindow })
})

test('metrics: фильтр агрегатов через запятую оставляет только названные', async () => {
  await withRoutes(async ({ routes }) => {
    const { body } = await call(routes, METRICS + windowQuery + '&metrics=' + encodeURIComponent('cards.byStatus,measurements.count'))
    assert.deepEqual(body.metrics, {
      cards: { byStatus: { done: 1, waiting: 1 } },
      measurements: { count: 2 },
    })
  }, { seed: seedWindow })
})

test('metrics: битые параметры - 400 конвертом с кодом инструмента', async () => {
  await withRoutes(async ({ routes }) => {
    const date = await call(routes, METRICS + '?from=' + encodeURIComponent('не дата'))
    assert.equal(date.status, 400)
    assert.equal(date.body.code, 'INVALID_ARGUMENT')
    const aggregate = await call(routes, METRICS + '?metrics=cards.unknown')
    assert.equal(aggregate.status, 400)
    assert.equal(aggregate.body.code, 'INVALID_ARGUMENT')
    const reversed = await call(routes, METRICS + '?from=' + encodeURIComponent(TO) + '&to=' + encodeURIComponent(FROM))
    assert.equal(reversed.status, 400)
    assert.equal(reversed.body.code, 'INVALID_ARGUMENT')
  }, { seed: seedWindow })
})

test('metrics: окно калибровки 0 из store - вся история, не подменяется дефолтом 180', async () => {
  const seed = (store) => {
    seedWindow(store)
    store.settings.set('experiments.calibrationWindow', 0)
    for (let i = 0; i < 3; i += 1) {
      store.cards.create({ id: 'cal' + i, columnId: 'todo', title: 'Замер ' + i })
      store.measurements.add({
        cardId: 'cal' + i, agent: 'coder-1', model: 'pool/model', complexity: 2, estimateMin: 6,
        startTs: `2026-01-01T0${i}:00:00.000Z`, finishTs: `2026-01-01T0${i}:20:00.000Z`,
      })
    }
  }
  await withRoutes(async ({ routes }) => {
    const { status, body } = await call(routes, METRICS + windowQuery)
    assert.equal(status, 200)
    assert.equal(body.calibration.window, 0)
    assert.equal(body.calibration.n, 3)
  }, { seed })
})

test('k5933: metrics отдаёт долю work_unknown (other) и счётчики именованных этапов', async () => {
  const seed = (store) => {
    seedWindow(store)
    store.cards.create({ id: 'cal-w', columnId: 'todo', title: 'Работа' })
    store.cards.create({ id: 'cal-u', columnId: 'todo', title: 'Other' })
    store.measurements.add({
      cardId: 'cal-w', agent: 'coder-1', model: 'pool/model', complexity: 2, estimateMin: 12,
      startTs: '2026-01-01T02:00:00.000Z', finishTs: '2026-01-01T02:12:00.000Z',
      stages: [{ name: 'implement', sec: 720 }], stagesSource: 'hooks',
    })
    store.measurements.add({
      cardId: 'cal-u', agent: 'coder-1', model: 'pool/model', complexity: 2, estimateMin: 12,
      startTs: '2026-01-01T03:00:00.000Z', finishTs: '2026-01-01T03:12:00.000Z',
      stages: [{ name: 'other', sec: 720 }],
    })
  }
  await withRoutes(async ({ routes }) => {
    const { status, body } = await call(routes, METRICS + windowQuery)
    assert.equal(status, 200)
    assert.equal(body.calibration.withC, 2)
    assert.equal(body.calibration.namedWork, 1)
    assert.equal(body.calibration.excludedUnknownWork, 1)
    assert.equal(body.calibration.unknownShare, 50)
  }, { seed })
})

test('journal отдаёт хвост по возрастанию id, курсор и фильтры kind/card', async () => {
  await withRoutes(async ({ routes }) => {
    const first = await call(routes, JOURNAL + '?limit=2')
    assert.equal(first.status, 200)
    assert.deepEqual(first.body.events.map((event) => event.kind), ['tick', 'done'])
    assert.equal(first.body.cursor, first.body.events.at(-1).id)

    const second = await call(routes, JOURNAL + '?since=' + first.body.cursor + '&limit=2')
    assert.deepEqual(second.body.events.map((event) => event.kind), ['stage'])

    const empty = await call(routes, JOURNAL + '?since=' + second.body.cursor)
    assert.deepEqual(empty.body.events, [])
    assert.equal(empty.body.cursor, second.body.cursor, 'пустая страница не откатывает курсор')

    const byKind = await call(routes, JOURNAL + '?kind=done')
    assert.deepEqual(byKind.body.events.map((event) => event.kind), ['done'])
    const byCard = await call(routes, JOURNAL + '?card=k1')
    assert.deepEqual(byCard.body.events.map((event) => event.kind), ['stage'])
    const byActor = await call(routes, JOURNAL + '?actor=lead')
    assert.deepEqual(byActor.body.events.map((event) => event.kind), ['done'])

    // latest - последняя страница, before - страница старее oldest: журнал листается вглубь.
    const latest = await call(routes, JOURNAL + '?latest=true&limit=2')
    assert.deepEqual(latest.body.events.map((event) => event.kind), ['done', 'stage'])
    assert.equal(latest.body.hasMore, true)
    const older = await call(routes, JOURNAL + '?before=' + latest.body.oldest + '&limit=2')
    assert.deepEqual(older.body.events.map((event) => event.kind), ['tick'])
    assert.equal(older.body.hasMore, false)
  }, { seed: seedWindow })
})

test('journal: битые since/limit - 400 конвертом', async () => {
  await withRoutes(async ({ routes }) => {
    const text = await call(routes, JOURNAL + '?since=abc')
    assert.equal(text.status, 400)
    assert.equal(text.body.code, 'INVALID_ARGUMENT')
    const negative = await call(routes, JOURNAL + '?since=-1')
    assert.equal(negative.status, 400)
    assert.equal(negative.body.code, 'INVALID_ARGUMENT')
    const zero = await call(routes, JOURNAL + '?limit=0')
    assert.equal(zero.status, 400)
    assert.equal(zero.body.code, 'INVALID_ARGUMENT')
    const before = await call(routes, JOURNAL + '?before=abc')
    assert.equal(before.status, 400)
    assert.equal(before.body.code, 'INVALID_ARGUMENT')
    const latest = await call(routes, JOURNAL + '?latest=maybe')
    assert.equal(latest.status, 400)
    assert.equal(latest.body.code, 'INVALID_ARGUMENT')
  }, { seed: seedWindow })
})

/* ---------- §5A.16: агенты, релизы, эксперименты, поиск ---------- */

/** Агент пула: live-статус считается по createdAt, журналу и замерам store. */
function seedAgents(store, names = ['coder-1']) {
  for (const name of names) store.agents.register({ name, baseName: 'coder', model: 'pool/model' })
}

/** Релиз и одна карточка в Pre-release: скоуп закреплён, проверок ещё нет. */
function seedRelease(store) {
  store.columns.save({ id: 'pre_release', title: 'Pre-release', position: 4 })
  store.cards.create({ id: 'r1', columnId: 'pre_release', title: 'В релиз' })
  store.releases.create({
    id: 'rel-1', name: 'Релиз 1', sourceBranch: 'dev', releaseBranch: 'release-1', targetBranch: 'main',
  })
}

test('agents: список отдаёт live-статус store страницами по курсору', async () => {
  await withRoutes(async ({ routes, store }) => {
    seedAgents(store, ['coder-1', 'coder-2', 'coder-3'])
    const first = await call(routes, AGENTS + '?limit=2')
    assert.equal(first.status, 200)
    assert.deepEqual(first.body.agents.map((agent) => agent.name), ['coder-1', 'coder-2'])
    assert.equal(first.body.cursor, 2)
    assert.ok(first.body.agents.every((agent) => typeof agent.status === 'string'))
    const second = await call(routes, AGENTS + '?limit=2&cursor=' + first.body.cursor)
    assert.deepEqual(second.body.agents.map((agent) => agent.name), ['coder-3'])
    assert.equal(second.body.cursor, null)
    const broken = await call(routes, AGENTS + '?cursor=-1')
    assert.equal(broken.status, 400)
    assert.equal(broken.body.code, 'INVALID_ARGUMENT')
  })
})

test('agents: живой снимок сессии добавляет субагентов и перекрывает dead - 4 running', async () => {
  await withRoutes(async ({ routes, store }) => {
    seedAgents(store, ['coder-1', 'coder-2'])
    const old = new Date(Date.now() - 120 * 60000).toISOString()
    store.agents.register({ name: 'coder-3', baseName: 'coder', model: 'pool/model', createdAt: old })
    writeLiveAgentsSnapshot({
      root: dirname(store.file),
      rows: [
        { name: 'coder-1', status: 'running' },
        { name: 'coder-2', status: 'running' },
        { name: 'coder-3', status: 'running' },
        { name: 'coder-4', status: 'running' },
      ],
    })
    const list = await call(routes, AGENTS)
    assert.equal(list.status, 200)
    assert.deepEqual(list.body.agents.map((agent) => agent.name).sort(), ['coder-1', 'coder-2', 'coder-3', 'coder-4'])
    assert.equal(list.body.agents.filter((agent) => agent.status === 'running').length, 4)
    assert.deepEqual(list.body.failures, [])
    assert.deepEqual(list.body.pings, [])
    const ping = await call(routes, AGENTS_PING, { method: 'POST', body: { agent: 'coder-4' } })
    assert.equal(ping.status, 200)
    assert.equal(ping.body.agent, 'coder-4')
    assert.equal(ping.body.status, 'running')
  })
})

test('agents: без снимка живой статус считается по реестру store - dead виден без провала', async () => {
  await withRoutes(async ({ routes, store }) => {
    seedAgents(store, ['coder-1', 'coder-2'])
    const old = new Date(Date.now() - 120 * 60000).toISOString()
    store.agents.register({ name: 'coder-old', baseName: 'coder', model: 'pool/model', createdAt: old })
    const list = await call(routes, AGENTS)
    assert.equal(list.status, 200)
    assert.deepEqual(list.body.agents.map((agent) => agent.name).sort(), ['coder-1', 'coder-2', 'coder-old'])
    assert.equal(list.body.agents.find((agent) => agent.name === 'coder-old').status, 'dead')
    // k5946: провал - только потеря открытой работы; мёртвый без замера/карточки - не провал.
    assert.deepEqual(list.body.failures, [])
  })
})

test('agents: пинг отдаёт шаблон сообщения, неизвестный агент - 404', async () => {
  await withRoutes(async ({ routes, store }) => {
    seedAgents(store)
    const ping = await call(routes, AGENTS_PING, { method: 'POST', body: { agent: 'coder-1' } })
    assert.equal(ping.status, 200)
    assert.equal(ping.body.agent, 'coder-1')
    assert.match(ping.body.message, /coder-1/)
    const unknown = await call(routes, AGENTS_PING, { method: 'POST', body: { agent: 'nope' } })
    assert.equal(unknown.status, 404)
    assert.equal(unknown.body.code, 'AGENT_NOT_FOUND')
    const missing = await call(routes, AGENTS_PING, { method: 'POST', body: {} })
    assert.equal(missing.status, 400)
    assert.equal(missing.body.code, 'MISSING_FIELD')
    const foreign = await call(routes, AGENTS_PING, {
      method: 'POST', body: { agent: 'coder-1' }, headers: { origin: 'http://evil.example' },
    })
    assert.equal(foreign.status, 403)
    assert.equal(foreign.body.code, 'CROSS_ORIGIN')
  })
})

test('agents: retire помечает агента и пишет жизненный цикл с причиной', async () => {
  await withRoutes(async ({ routes, store }) => {
    seedAgents(store)
    const retired = await call(routes, AGENTS_RETIRE, { method: 'POST', body: { agent: 'coder-1', reason: 'смена пула' } })
    assert.equal(retired.status, 200)
    assert.equal(retired.body.agent.status, 'retired')
    assert.ok(retired.body.agent.retiredAt)
    const event = store.events.list({ kind: 'agent_ttl', limit: 1 })[0]
    assert.match(event.payload.reason, /смена пула/)
    const again = await call(routes, AGENTS_RETIRE, { method: 'POST', body: { agent: 'coder-1', reason: 'ещё раз' } })
    assert.equal(again.status, 409)
    assert.equal(again.body.code, 'AGENT_ALREADY_RETIRED')
    const noReason = await call(routes, AGENTS_RETIRE, { method: 'POST', body: { agent: 'coder-1' } })
    assert.equal(noReason.status, 400)
    assert.equal(noReason.body.code, 'MISSING_FIELD')
  })
})

test('k6020: retire работающего агента отклоняется без изменений', async () => {
  await withRoutes(async ({ routes, store }) => {
    seedAgents(store)
    store.agentLive.replaceOwner({ owner: 'lead-session', rows: [{ name: 'coder-1', status: 'running' }] })
    store.cards.update('k3', { status: 'running', currentAgent: 'coder-1', currentModel: 'pool/model' })
    const measurement = store.measurements.add({
      cardId: 'k3', agent: 'coder-1', model: 'pool/model', startTs: new Date().toISOString(),
    })
    const refused = await call(routes, AGENTS_RETIRE, { method: 'POST', body: { agent: 'coder-1', reason: 'по ошибке' } })
    assert.equal(refused.status, 409)
    assert.equal(refused.body.code, 'AGENT_RUNNING')
    assert.match(refused.body.message, /останови|перехвати/)
    assert.equal(store.agents.get('coder-1').retiredAt, null)
    assert.equal(store.measurements.activeFor('coder-1').id, measurement.id)
    assert.equal(store.cards.get('k3').status, 'running')
    assert.equal(store.cards.get('k3').currentAgent, 'coder-1')
    assert.equal(store.events.list({ kind: 'agent_ttl' }).length, 0)
  })
})

test('k6020: retire ушедшего агента освобождает слот, повторный spawn - новый замер', async () => {
  await withRoutes(async ({ routes, store }) => {
    seedAgents(store)
    store.settings.set('pool.models', [{ model: 'pool/model', count: 1 }])
    store.cards.update('k3', { status: 'running', currentAgent: 'coder-1', currentModel: 'pool/model' })
    const measurement = store.measurements.add({
      cardId: 'k3', agent: 'coder-1', model: 'pool/model', startTs: new Date().toISOString(),
    })
    // heartbeat нет: сессия агента ушла, а работа и замер остались - их держит слот
    const retired = await call(routes, AGENTS_RETIRE, { method: 'POST', body: { agent: 'coder-1', reason: 'сессия ушла' } })
    assert.equal(retired.status, 200)
    assert.equal(retired.body.agent.status, 'retired')
    assert.ok(store.agents.get('coder-1').retiredAt)
    assert.equal(store.measurements.activeFor('coder-1'), null)
    const card = store.cards.get('k3')
    assert.equal(card.status, 'waiting')
    assert.equal(card.currentAgent, null)
    const change = store.events.list({ cardId: 'k3', kind: 'status_change' })[0]
    assert.equal(change.payload.from, 'running')
    assert.equal(change.payload.to, 'waiting')

    const next = createSpawnTools({ store }).spawnRequest({ card: 'k3', role: 'coder' })
    assert.equal(next.decision, 'assigned')
    const fresh = store.measurements.activeFor(next.agent)
    assert.ok(fresh)
    assert.notEqual(fresh.id, measurement.id)
    assert.equal(store.measurements.list({ cardId: 'k3', open: true }).length, 1)
  })
})

test('releases: список и карточка релиза с карточками, скоупом и проверками', async () => {
  await withRoutes(async ({ routes }) => {
    const list = await call(routes, RELEASES)
    assert.equal(list.status, 200)
    assert.deepEqual(list.body.releases.map((release) => release.id), ['rel-1'])
    const show = await call(routes, RELEASES_SHOW + '?release=rel-1')
    assert.equal(show.status, 200)
    assert.equal(show.body.id, 'rel-1')
    assert.deepEqual(show.body.cards.map((card) => card.id), ['r1'])
    assert.equal(show.body.scopeLocked, true)
    assert.deepEqual(show.body.checks, [])
    assert.equal(show.body.active, false)
  }, { seed: (store) => { seedRelease(store); createReleasesRepository(store).addCards('rel-1', ['r1']) } })
})

test('releases: scope набирает карточки, повтор - пропуск', async () => {
  await withRoutes(async ({ routes, store }) => {
    const first = await call(routes, RELEASES_SCOPE, { method: 'POST', body: { release: 'rel-1', cards: ['r1'] } })
    assert.equal(first.status, 200)
    assert.deepEqual(first.body.added.map((card) => card.id), ['r1'])
    assert.deepEqual(first.body.skipped, [])
    assert.equal(store.cards.get('r1').releaseId, 'rel-1')
    const again = await call(routes, RELEASES_SCOPE, { method: 'POST', body: { release: 'rel-1', cards: ['r1'] } })
    assert.deepEqual(again.body.added, [])
    assert.deepEqual(again.body.skipped, ['r1'])
  }, { seed: seedRelease })
})

test('releases: неизвестный релиз - 404, пустой скоуп и cancel без confirm - 400', async () => {
  await withRoutes(async ({ routes }) => {
    const show = await call(routes, RELEASES_SHOW + '?release=nope')
    assert.equal(show.status, 404)
    assert.equal(show.body.code, 'RELEASE_NOT_FOUND')
    const noCards = await call(routes, RELEASES_SCOPE, { method: 'POST', body: { release: 'rel-1', cards: [] } })
    assert.equal(noCards.status, 400)
    assert.equal(noCards.body.code, 'MISSING_FIELD')
    const cancel = await call(routes, RELEASES_CANCEL, { method: 'POST', body: { release: 'rel-1' } })
    assert.equal(cancel.status, 400)
    assert.equal(cancel.body.code, 'CONFIRM_REQUIRED')
  }, { seed: seedRelease })
})

test('releases: block, unblock и cancel меняют релиз, повтор отмены - отказ', async () => {
  await withRoutes(async ({ routes, store }) => {
    const blocked = await call(routes, RELEASES_BLOCK, { method: 'POST', body: { release: 'rel-1', reason: 'стенд' } })
    assert.equal(blocked.status, 200)
    assert.equal(blocked.body.blocked, true)
    assert.equal(blocked.body.blockReason, 'стенд')
    const unblocked = await call(routes, RELEASES_UNBLOCK, { method: 'POST', body: { release: 'rel-1' } })
    assert.equal(unblocked.status, 200)
    assert.equal(unblocked.body.blocked, false)
    assert.equal(unblocked.body.blockReason, null)
    assert.deepEqual(store.events.list({ kind: 'release_unblock', limit: 1 })[0].payload, { releaseId: 'rel-1', reason: 'стенд' })
    // Повторная блокировка перед отменой: отмена терминальна, снимает флаг и пишет снятую причину.
    await call(routes, RELEASES_BLOCK, { method: 'POST', body: { release: 'rel-1', reason: 'стенд' } })
    const cancelled = await call(routes, RELEASES_CANCEL, { method: 'POST', body: { release: 'rel-1', confirm: true } })
    assert.equal(cancelled.status, 200)
    assert.equal(cancelled.body.status, 'cancelled')
    assert.equal(cancelled.body.blocked, false)
    assert.equal(cancelled.body.blockReason, null)
    assert.equal(store.releases.get('rel-1').status, 'cancelled')
    assert.deepEqual(store.events.list({ kind: 'release_cancelled', limit: 1 })[0].payload, { releaseId: 'rel-1', reason: 'стенд' })
    const again = await call(routes, RELEASES_CANCEL, { method: 'POST', body: { release: 'rel-1', confirm: true } })
    assert.equal(again.status, 400)
    assert.equal(again.body.code, 'INVALID_STATE')
  }, { seed: seedRelease })
})

test('releases: checks прогоняет команды release.checks и пишет результаты в store', async () => {
  await withRoutes(async ({ routes, store }) => {
    store.settings.set('release.checks', [
      { name: 'ok', command: 'node --version', required: true, timeoutMin: 1, when: 'pre-push' },
      { name: 'bad', command: 'node --definitely-not-a-flag', required: false, timeoutMin: 1, when: 'pre-push' },
    ])
    const result = await call(routes, RELEASES_CHECKS, { method: 'POST', body: { release: 'rel-1' } })
    assert.equal(result.status, 200)
    assert.equal(result.body.ok, true)
    assert.deepEqual(result.body.checks.map((run) => [run.name, run.ok]), [['ok', true], ['bad', false]])
    assert.equal(result.body.passed, 1)
    assert.equal(result.body.failed, 1)
    assert.deepEqual(result.body.failedRequired, [])
    assert.deepEqual(store.releases.checks('rel-1').map((run) => [run.name, run.ok]), [['ok', true], ['bad', false]])
  }, { seed: (store) => { seedRelease(store); createReleasesRepository(store).addCards('rel-1', ['r1']) } })
})

test('releases: push без confirm - 400, с упавшей обязательной проверкой - RELEASE_CHECKS_FAILED', async () => {
  await withRoutes(async ({ routes, store }) => {
    store.settings.set('release.checks', [
      { name: 'unit', command: 'node --definitely-not-a-flag', required: true, timeoutMin: 1, when: 'pre-push' },
    ])
    const noConfirm = await call(routes, RELEASES_PUSH, { method: 'POST', body: { release: 'rel-1' } })
    assert.equal(noConfirm.status, 400)
    assert.equal(noConfirm.body.code, 'CONFIRM_REQUIRED')
    const checks = await call(routes, RELEASES_CHECKS, { method: 'POST', body: { release: 'rel-1' } })
    assert.equal(checks.body.ok, false)
    assert.deepEqual(checks.body.failedRequired, ['unit'])
    // До git-пуша дело не доходит: обязательная проверка красная, push отказывает кодом инструмента.
    const push = await call(routes, RELEASES_PUSH, { method: 'POST', body: { release: 'rel-1', confirm: true } })
    assert.equal(push.status, 400)
    assert.equal(push.body.code, 'RELEASE_CHECKS_FAILED')
    assert.match(push.body.message, /unit/)
  }, { seed: (store) => { seedRelease(store); createReleasesRepository(store).addCards('rel-1', ['r1']) } })
})

test('experiments: старт с заметкой, список и стоп идут инструментами и журналом', async () => {
  await withRoutes(async ({ routes }) => {
    const started = await call(routes, EXPERIMENTS_START, { method: 'POST', body: { ruleId: 'review.wipLimit', note: 'проверяем WIP' } })
    assert.equal(started.status, 200)
    assert.equal(started.body.experiment.ruleId, 'review.wipLimit')
    assert.equal(started.body.experiment.status, 'running')
    assert.equal(typeof started.body.eventId, 'number')

    const list = await call(routes, EXPERIMENTS)
    assert.equal(list.status, 200)
    assert.equal(list.body.experiments.length, 1)
    assert.deepEqual(list.body.experiments[0], started.body.experiment)
    assert.deepEqual(list.body.history.map((entry) => entry.kind), ['start', 'settings'])
    assert.match(list.body.history[1].text, /проверяем WIP/)

    const stopped = await call(routes, EXPERIMENTS_STOP, { method: 'POST', body: { id: started.body.experiment.id, reason: 'достаточно данных' } })
    assert.equal(stopped.status, 200)
    assert.equal(stopped.body.experiment.status, 'reverted')
    assert.equal(stopped.body.experiment.decision, 'revert')
    const again = await call(routes, EXPERIMENTS_STOP, { method: 'POST', body: { id: started.body.experiment.id, reason: 'повтор' } })
    assert.equal(again.status, 400)
    assert.equal(again.body.code, 'INVALID_ARGUMENT')
  })
})

test('experiments: старт без ruleId, стоп неизвестного и чужой статус - отказы', async () => {
  await withRoutes(async ({ routes }) => {
    const missing = await call(routes, EXPERIMENTS_START, { method: 'POST', body: {} })
    assert.equal(missing.status, 400)
    assert.equal(missing.body.code, 'MISSING_FIELD')
    const unknown = await call(routes, EXPERIMENTS_STOP, { method: 'POST', body: { id: 'exp-nope', reason: 'x' } })
    assert.equal(unknown.status, 404)
    assert.equal(unknown.body.code, 'EXPERIMENT_NOT_FOUND')
    const status = await call(routes, EXPERIMENTS + '?status=nope')
    assert.equal(status.status, 400)
    assert.equal(status.body.code, 'INVALID_ARGUMENT')
  })
})

test('search ищет тем же card_find и размечает совпадение id/title', async () => {
  await withRoutes(async ({ routes }) => {
    const byId = await call(routes, SEARCH + '?query=k1')
    assert.equal(byId.status, 200)
    assert.deepEqual(byId.body.cards, [{ cardId: 'k1', title: 'Первая', column: 'todo', matchType: 'id' }])
    const byTitle = await call(routes, SEARCH + '?query=' + encodeURIComponent('Вторая'))
    assert.deepEqual(byTitle.body.cards.map((card) => [card.cardId, card.matchType]), [['k2', 'title']])
  })
})

test('search: без query и с битым limit - 400 конвертом', async () => {
  await withRoutes(async ({ routes }) => {
    const missing = await call(routes, SEARCH)
    assert.equal(missing.status, 400)
    assert.equal(missing.body.code, 'MISSING_FIELD')
    const zero = await call(routes, SEARCH + '?query=k&limit=0')
    assert.equal(zero.status, 400)
    assert.equal(zero.body.code, 'INVALID_ARGUMENT')
    const text = await call(routes, SEARCH + '?query=k&limit=abc')
    assert.equal(text.status, 400)
    assert.equal(text.body.code, 'INVALID_ARGUMENT')
  })
})

test('notifications: список с текстом и read, unackedOnly из query', async () => {
  await withRoutes(async ({ routes, store }) => {
    store.notifications.create({ id: 'n1', kind: 'ci_red', payload: { text: 'CI красный' }, createdAt: '2026-01-01T00:00:00.000Z' })
    store.notifications.create({ id: 'n2', kind: 'card_done', cardId: 'k1', payload: { text: 'k1 готова' }, createdAt: '2026-01-02T00:00:00.000Z' })

    const list = await call(routes, NOTIFICATIONS)
    assert.equal(list.status, 200)
    assert.equal(list.body.unackedCount, 2)
    assert.deepEqual(list.body.notifications.map((item) => [item.id, item.text, item.read, item.severity]), [
      ['n2', 'k1 готова', false, 'success'],
      ['n1', 'CI красный', false, 'danger'],
    ])
    assert.equal(list.body.notifications[0].cardId, 'k1')

    store.notifications.ack('n1', 'lead', '2026-01-03T00:00:00.000Z')
    const unacked = await call(routes, NOTIFICATIONS + '?unackedOnly=true')
    assert.deepEqual(unacked.body.notifications.map((item) => item.id), ['n2'])
    assert.equal(unacked.body.unackedCount, 1)
    const all = await call(routes, NOTIFICATIONS + '?unackedOnly=false')
    assert.deepEqual(all.body.notifications.map((item) => [item.id, item.read]), [['n2', false], ['n1', true]])

    const bad = await call(routes, NOTIFICATIONS + '?unackedOnly=да')
    assert.equal(bad.status, 400)
    assert.equal(bad.body.code, 'INVALID_ARGUMENT')
  })
})

test('notifications/ack: уменьшает unackedCount, повтор идемпотентен, неизвестный - 404', async () => {
  await withRoutes(async ({ routes, store }) => {
    store.notifications.create({ id: 'n1', kind: 'ci_red' })

    const first = await call(routes, NOTIFICATIONS_ACK, { method: 'POST', body: { id: 'n1' } })
    assert.equal(first.status, 200)
    assert.equal(first.body.ok, true)
    assert.equal(first.body.unackedCount, 0)

    const second = await call(routes, NOTIFICATIONS_ACK, { method: 'POST', body: { id: 'n1' } })
    assert.equal(second.status, 200)
    assert.equal(second.body.ackedAt, first.body.ackedAt)
    assert.equal(second.body.unackedCount, 0)

    const unknown = await call(routes, NOTIFICATIONS_ACK, { method: 'POST', body: { id: 'нет-такого' } })
    assert.equal(unknown.status, 404)
    assert.equal(unknown.body.code, 'NOTIFICATION_NOT_FOUND')
    const missing = await call(routes, NOTIFICATIONS_ACK, { method: 'POST', body: {} })
    assert.equal(missing.status, 400)
    assert.equal(missing.body.code, 'MISSING_FIELD')
  })
})

test('notifications/ack-all: отмечает все разом, повтор ничего не меняет', async () => {
  await withRoutes(async ({ routes, store }) => {
    store.notifications.create({ id: 'n1', kind: 'ci_red' })
    store.notifications.create({ id: 'n2', kind: 'card_done' })

    const first = await call(routes, NOTIFICATIONS_ACK_ALL, { method: 'POST', body: {} })
    assert.equal(first.status, 200)
    assert.deepEqual(first.body.acked.sort(), ['n1', 'n2'])
    assert.equal(first.body.unackedCount, 0)
    assert.equal(store.notifications.unackedCount(), 0)

    const second = await call(routes, NOTIFICATIONS_ACK_ALL, { method: 'POST', body: {} })
    assert.deepEqual(second.body.acked, [])
    assert.equal(second.body.unackedCount, 0)
  })
})

test('транспорт уведомлений: три метода зовут свои пути и методы', async () => {
  const calls = []
  const transport = createTransport({
    fetchImpl: async (url, init) => {
      calls.push([init.method, url])
      return new Response(JSON.stringify({ ok: true, notifications: [], unackedCount: 0 }), { status: 200 })
    },
  })
  await transport.notifications({ unackedOnly: true })
  await transport.notificationAck('n1')
  await transport.notificationsAck()
  assert.deepEqual(calls, [
    ['GET', PANEL_BASE + '/notifications?unackedOnly=true'],
    ['POST', PANEL_BASE + '/notifications/ack'],
    ['POST', PANEL_BASE + '/notifications/ack-all'],
  ])
})

test('card/brief и card/briefs: текущий бриф и версии из store, пусто - 200, неизвестная - 404', async () => {
  await withRoutes(async ({ routes, store }) => {
    const emptyBrief = await call(routes, BRIEF + '?id=k1')
    assert.equal(emptyBrief.status, 200)
    assert.deepEqual(emptyBrief.body, { ok: true, brief: null })
    const emptyList = await call(routes, BRIEFS + '?id=k1')
    assert.equal(emptyList.status, 200)
    assert.deepEqual(emptyList.body, { ok: true, card: 'k1', briefs: [] })

    const first = store.briefs.add({ cardId: 'k1', agent: 'lead', text: 'первая версия', createdAt: '2026-12-18T10:00:00.000Z' })
    const second = store.briefs.add({ cardId: 'k1', agent: 'coder-1', text: 'вторая версия', createdAt: '2026-12-18T11:00:00.000Z' })

    const current = await call(routes, BRIEF + '?id=k1')
    assert.equal(current.status, 200)
    assert.equal(current.body.ok, true)
    assert.equal(current.body.brief.version, 2)
    assert.equal(current.body.brief.text, 'вторая версия')
    assert.equal(current.body.brief.agent, 'coder-1')
    assert.equal(current.body.brief.hash, second.hash)

    const list = await call(routes, BRIEFS + '?id=k1')
    assert.equal(list.status, 200)
    assert.equal(list.body.ok, true)
    assert.equal(list.body.card, 'k1')
    assert.deepEqual(list.body.briefs.map((row) => [row.version, row.text]), [[2, 'вторая версия'], [1, 'первая версия']])
    assert.equal(list.body.briefs[1].hash, first.hash)

    const unknownBrief = await call(routes, BRIEF + '?id=k404')
    assert.equal(unknownBrief.status, 404)
    assert.equal(unknownBrief.body.code, 'CARD_NOT_FOUND')
    const unknownList = await call(routes, BRIEFS + '?id=k404')
    assert.equal(unknownList.status, 404)
    assert.equal(unknownList.body.code, 'CARD_NOT_FOUND')
    const missing = await call(routes, BRIEF)
    assert.equal(missing.status, 400)
    assert.equal(missing.body.code, 'MISSING_FIELD')
    const missingList = await call(routes, BRIEFS + '?id=')
    assert.equal(missingList.status, 400)
    assert.equal(missingList.body.code, 'MISSING_FIELD')
  })
})

test('card/measures: замеры карточки из store, новые сверху, пусто - [], неизвестная - 404', async () => {
  await withRoutes(async ({ routes, store }) => {
    const empty = await call(routes, MEASURES + '?id=k1')
    assert.equal(empty.status, 200)
    assert.deepEqual(empty.body, { ok: true, card: 'k1', measurements: [] })

    const closed = store.measurements.add({
      cardId: 'k1', agent: 'coder-1', model: 'pool/model',
      startTs: '2026-12-18T09:00:00.000Z', finishTs: '2026-12-18T09:40:00.000Z',
      estimateMin: 45, complexity: 'C3',
      stages: [{ name: 'study', sec: 600 }, { name: 'implement', sec: 1200 }, { name: 'blocked', sec: 300 }],
    })
    const open = store.measurements.add({
      cardId: 'k1', agent: 'coder-2', model: 'pool/other',
      startTs: '2026-12-18T10:00:00.000Z',
      stages: [{ name: 'study', sec: 600 }],
    })
    store.measurements.add({ cardId: 'k2', agent: 'other', startTs: '2026-12-18T12:00:00.000Z' })

    const { status, body } = await call(routes, MEASURES + '?id=k1')
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.equal(body.card, 'k1')
    assert.deepEqual(body.measurements.map((row) => row.id), [open.id, closed.id])
    assert.deepEqual(body.measurements[0], {
      id: open.id, card: 'k1', agent: 'coder-2', model: 'pool/other',
      startTs: '2026-12-18T10:00:00.000Z', finishTs: null,
      estimateMin: null, complexity: null,
      totalMin: null, workMin: 10,
      pauseMin: 0, segmentCount: 1, paused: false,
      stages: [{ name: 'study', sec: 600 }],
      stagesSource: 'agent',
      open: true, status: 'open',
    })
    assert.deepEqual(body.measurements[1], {
      id: closed.id, card: 'k1', agent: 'coder-1', model: 'pool/model',
      startTs: '2026-12-18T09:00:00.000Z', finishTs: '2026-12-18T09:40:00.000Z',
      estimateMin: 45, complexity: 3,
      totalMin: 40, workMin: 30,
      pauseMin: 0, segmentCount: 1, paused: false,
      stages: [{ name: 'study', sec: 600 }, { name: 'implement', sec: 1200 }, { name: 'blocked', sec: 300 }],
      stagesSource: 'agent',
      open: false, status: 'closed',
    })

    const unknown = await call(routes, MEASURES + '?id=k404')
    assert.equal(unknown.status, 404)
    assert.equal(unknown.body.code, 'CARD_NOT_FOUND')
    const missing = await call(routes, MEASURES)
    assert.equal(missing.status, 400)
    assert.equal(missing.body.code, 'MISSING_FIELD')
  })
})

test('транспорт карточки: brief, briefs и measures зовут свои GET-пути', async () => {
  const calls = []
  const transport = createTransport({
    fetchImpl: async (url, init) => {
      calls.push([init.method, url])
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    },
  })
  await transport.call('brief', { id: 'k1' })
  await transport.call('briefs', { id: 'k1' })
  await transport.call('measures', { id: 'k1' })
  assert.deepEqual(calls, [
    ['GET', PANEL_BASE + '/card/brief?id=k1'],
    ['GET', PANEL_BASE + '/card/briefs?id=k1'],
    ['GET', PANEL_BASE + '/card/measures?id=k1'],
  ])
})

test('транспорт релиза: checks и push идут POST-путями с телом', async () => {
  const calls = []
  const transport = createTransport({
    fetchImpl: async (url, init) => {
      calls.push([init.method, url, init.body])
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    },
  })
  await transport.releaseChecks({ release: 'rel-1' })
  await transport.releasePush({ release: 'rel-1', confirm: true })
  await transport.releaseUnblock({ release: 'rel-1' })
  assert.deepEqual(calls, [
    ['POST', PANEL_BASE + '/releases/checks', JSON.stringify({ release: 'rel-1' })],
    ['POST', PANEL_BASE + '/releases/push', JSON.stringify({ release: 'rel-1', confirm: true })],
    ['POST', PANEL_BASE + '/releases/unblock', JSON.stringify({ release: 'rel-1' })],
  ])
})

test('транспорт: каждый клиентский роут объявлен на хосте, неподключённый инструмент называет себя', async () => {
  const host = new Set(PANEL_ROUTES.map((route) => route.method + ' ' + route.path))
  for (const [name, route] of Object.entries(ROUTES)) {
    assert.ok(host.has(route.method + ' ' + PANEL_BASE + route.path), 'роут ' + name + ' не объявлен на хосте')
  }
  const transport = createTransport({ fetchImpl: async () => { throw new Error('сеть не нужна') } })
  await assert.rejects(
    transport.call('experimentReport'),
    (error) => error.code === NOT_CONNECTED && error.message.includes('experimentReport'),
  )
})

test('pool: GET отдаёт модели пула с доступностью, cooldown и last_probe (k5935)', async () => {
  const NOW = new Date('2026-12-19T10:00:00.000Z')
  const until = new Date(NOW.getTime() + 120_000).toISOString()
  const poolModels = [{ model: 'sub/alpha', count: 1 }, { model: 'tokenrouter/beta', count: 2 }]
  await withRoutes(async ({ store, routes }) => {
    store.settings.set('pool.models', poolModels)
    store.modelAvailability.markUnavailable({
      provider: 'sub', model: 'alpha', windowKind: '5min', until,
      reason: '429', detail: 'Too Many Requests', source: 'auto', streak: 1, now: NOW, probe: true,
    })
    const { status, body } = await call(routes, POOL)
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    const alpha = body.models.find((row) => row.model === 'sub/alpha')
    assert.equal(alpha.free, 0)
    assert.equal(alpha.availability.available, false)
    assert.equal(alpha.availability.state, 'cooldown')
    assert.equal(alpha.availability.until, until)
    assert.equal(alpha.availability.remainingSec, 120)
    assert.equal(alpha.availability.windowKind, '5min')
    assert.equal(alpha.availability.reason, '429')
    assert.equal(alpha.availability.lastProbeResult, 'fail')
    const beta = body.models.find((row) => row.model === 'tokenrouter/beta')
    assert.equal(beta.availability.available, true)
    assert.equal(beta.free, 2)
  }, {
    deps: ({ store, tools }) => ({
      resolve: () => ({
        store, tools,
        modelCatalog: ['sub/alpha', 'tokenrouter/beta'],
        now: () => NOW,
        modelProbe: async () => ({ ok: true }),
      }),
    }),
  })
})

test('pool/probe: POST «Проверить сейчас» пробует модель/все недоступные и снимает cooldown', async () => {
  const NOW = new Date('2026-12-19T10:00:00.000Z')
  const until = new Date(NOW.getTime() + 60_000).toISOString()
  const calls = []
  const modelProbe = async (route, options) => {
    calls.push({ route, options })
    return { ok: true }
  }
  await withRoutes(async ({ store, routes }) => {
    store.settings.set('pool.models', [{ model: 'sub/alpha', count: 1 }, { model: 'tokenrouter/beta', count: 1 }])
    for (const [provider, model] of [['sub', 'alpha'], ['tokenrouter', 'beta']]) {
      store.modelAvailability.markUnavailable({
        provider, model, windowKind: 'minute', until, reason: '429', now: NOW,
      })
    }
    const one = await call(routes, POOL_PROBE, { method: 'POST', body: { model: 'sub/alpha' } })
    assert.equal(one.status, 200)
    assert.equal(one.body.ok, true)
    assert.equal(one.body.count, 1)
    assert.equal(one.body.results[0].ok, true)
    assert.deepEqual(calls.map((call) => call.route), ['sub/alpha'])
    assert.equal(calls[0].options.maxTokens, 8)
    assert.equal(store.modelAvailability.get('sub', 'alpha').state, 'ok')
    assert.equal(store.modelAvailability.get('tokenrouter', 'beta').state, 'unavailable')

    const rest = await call(routes, POOL_PROBE, { method: 'POST', body: {} })
    assert.equal(rest.status, 200)
    assert.equal(rest.body.count, 1)
    assert.deepEqual(calls.map((call) => call.route), ['sub/alpha', 'tokenrouter/beta'])
    assert.equal(store.modelAvailability.get('tokenrouter', 'beta').state, 'ok')

    const invalid = await call(routes, POOL_PROBE, { method: 'POST', body: { model: 123 } })
    assert.equal(invalid.status, 400)
    assert.equal(invalid.body.code, 'INVALID_ARGUMENT')
  }, {
    deps: ({ store, tools }) => ({
      resolve: () => ({
        store, tools,
        modelCatalog: ['sub/alpha', 'tokenrouter/beta'],
        now: () => NOW,
        modelProbe,
      }),
    }),
  })
})

/* ---------- k5897: экран улучшений - сигналы, кандидаты, инжект, архив ---------- */

const IMPROVEMENTS = '/api/orchestrator/improvements'
const IMPROVEMENTS_SIGNALS = IMPROVEMENTS + '/signals'
const IMPROVEMENTS_CANDIDATES = IMPROVEMENTS + '/candidates'
const IMPROVEMENTS_INJECT = IMPROVEMENTS + '/inject'
const IMPROVEMENTS_ARCHIVE = IMPROVEMENTS + '/archive'

/**
 * Фикстура петли улучшения в store: наблюдение сигнала и открытый сигнал-кандидат,
 * правила инжекта (active/paused/archived), кандидат с путём inject и подтверждённым
 * эффектом, открытый кандидат без пути и архивный кандидат пути card с эпитафией.
 */
function seedImprovements(store) {
  const NOW_ISO = '2026-12-19T10:00:00.000Z'
  const EARLIER = '2026-12-18T10:00:00.000Z'
  const observation = store.signals.addObservation({
    signal: 'rework', bucket: '2026-12-19T10',
    windowFrom: '2026-12-12T10:00:00.000Z', windowTo: NOW_ISO,
    n: 4, value: 0.5, share: 0.5, trend: 'up', unit: 'ratio',
    evidence: [1, 2], detail: {}, repeatable: true, createdAt: EARLIER,
  }).row
  const signalCandidate = store.signals.openCandidate({
    signal: 'rework', observationId: observation.id, title: 'Возвраты с ревью',
    value: 0.5, n: 4, threshold: 0.2, evidence: [1, 2], createdAt: EARLIER,
  }).row
  store.injects.add({
    id: 'inj-rework', text: 'Правило: проверять возвраты до ready_for_accept',
    condition: { role: 'coder' }, status: 'active', evidence: 'rework n=4', score: 2.5, createdAt: EARLIER,
  })
  store.injects.add({
    id: 'inj-old', text: 'Старое правило', condition: {}, status: 'archived',
    evidence: 'old', score: 0, reason: 'нет эффекта за окно', createdAt: EARLIER,
  })
  store.injects.add({
    id: 'inj-paused', text: 'Вытесненное правило', condition: { type: 'bug' }, status: 'paused',
    evidence: 'x', score: 0.5, reason: 'вытеснено бюджетом', createdAt: EARLIER,
  })
  const confirmed = store.improvements.open({
    signal: 'rework', signalCandidateId: signalCandidate.id, title: 'Возвраты с ревью',
    metric: 'rework', direction: 'down', unit: 'ratio',
    baselineFrom: '2026-12-12T10:00:00.000Z', baselineTo: EARLIER, evidence: [1, 2], createdAt: EARLIER,
  }).row
  store.improvements.choosePath(confirmed.id, {
    path: 'inject', pathRef: 'inj-rework', metric: 'rework', direction: 'down',
    windowFrom: NOW_ISO, windowTo: '2026-12-26T10:00:00.000Z', activatedAt: NOW_ISO,
  })
  store.improvements.recordEffect(confirmed.id, {
    decision: 'confirmed', effect: 0.1, ci: [0.02, 0.2], relativePct: -12.5, pPositive: 0.97,
    nA: 4, nB: 5, reason: 'CI не пересекает 0 в пользу', decidedAt: NOW_ISO,
  })
  const open = store.improvements.open({
    signal: 'respawn', title: 'Переспавны агентов', metric: 'respawn', direction: 'down',
    unit: 'events', evidence: [3], createdAt: EARLIER,
  }).row
  const archived = store.improvements.open({
    signal: 'test_failure', title: 'Провалы тестов', metric: 'test_failure', direction: 'down',
    unit: 'ratio', baselineFrom: '2026-12-12T10:00:00.000Z', baselineTo: EARLIER,
    evidence: [4], createdAt: EARLIER,
  }).row
  store.improvements.choosePath(archived.id, {
    path: 'card', pathRef: 'k1', metric: 'test_failure', direction: 'down',
    windowFrom: NOW_ISO, windowTo: '2026-12-26T10:00:00.000Z', activatedAt: NOW_ISO,
  })
  store.improvements.recordEffect(archived.id, {
    decision: 'reverted', effect: -0.05, ci: [-0.2, 0.1], relativePct: -3.2, pPositive: 0.4,
    nA: 4, nB: 4, reason: 'эффект не подтверждён', decidedAt: NOW_ISO,
    archive: true, epitaph: 'эффект не подтверждён: -3.2% CI [-0.2, 0.1] - откатить card k1',
  })
  return { observation, signalCandidate, confirmed, open, archived }
}

/** withRoutes с детерминированным now для роутов улучшений. */
async function withImprovements(run) {
  const NOW = new Date('2026-12-19T10:00:00.000Z')
  return withRoutes(async (ctx) => {
    const seeded = seedImprovements(ctx.store)
    return run({ ...ctx, seeded, NOW })
  }, {
    deps: ({ store, tools }) => ({
      resolve: () => ({ store, tools, now: () => NOW }),
    }),
  })
}

test('улучшения/сигналы: реальные наблюдения store, открытые сигнал-кандидаты и числа окна', async () => {
  await withImprovements(async ({ routes, seeded, NOW }) => {
    const { status, body } = await call(routes, IMPROVEMENTS_SIGNALS)
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.equal(body.at, NOW.toISOString())
    assert.ok(Array.isArray(body.signals) && body.signals.length >= 10)
    assert.ok(body.signals.every((signal) => typeof signal.id === 'string' && typeof signal.n === 'number'))
    assert.ok(Date.parse(body.window.since) < Date.parse(body.window.until))
    const observation = body.observations.find((row) => row.id === seeded.observation.id)
    assert.ok(observation)
    assert.equal(observation.signal, 'rework')
    assert.equal(observation.value, 0.5)
    assert.equal(observation.n, 4)
    const candidate = body.candidates.find((row) => row.id === seeded.signalCandidate.id)
    assert.ok(candidate)
    assert.equal(candidate.signal, 'rework')
    assert.equal(candidate.status, 'open')
    assert.equal(candidate.title, 'Возвраты с ревью')
  })
})

test('улучшения/кандидаты: реальные строки store, фильтр по статусу и пути, отказ на чужой статус', async () => {
  await withImprovements(async ({ routes, seeded }) => {
    const all = await call(routes, IMPROVEMENTS_CANDIDATES)
    assert.equal(all.status, 200)
    assert.equal(all.body.ok, true)
    assert.equal(all.body.candidates.length, 3)
    assert.deepEqual(all.body.counts, { open: 1, confirmed: 1, archived: 1 })
    assert.deepEqual(all.body.paths, ['inject', 'card', 'practice'])
    assert.deepEqual(all.body.statuses, ['open', 'active', 'confirmed', 'reverted', 'archived'])

    const archived = await call(routes, IMPROVEMENTS_CANDIDATES + '?status=archived')
    assert.equal(archived.status, 200)
    assert.deepEqual(archived.body.candidates.map((row) => row.id), [seeded.archived.id])
    assert.equal(archived.body.candidates[0].path, 'card')
    assert.equal(archived.body.candidates[0].pathRef, 'k1')
    assert.equal(archived.body.candidates[0].effect.decision, 'reverted')
    assert.match(archived.body.candidates[0].epitaph, /эффект не подтверждён/)

    const inject = await call(routes, IMPROVEMENTS_CANDIDATES + '?path=inject')
    assert.equal(inject.status, 200)
    assert.deepEqual(inject.body.candidates.map((row) => row.id), [seeded.confirmed.id])
    assert.equal(inject.body.candidates[0].effect.decision, 'confirmed')
    assert.equal(inject.body.candidates[0].effect.effect, 0.1)

    const both = await call(routes, IMPROVEMENTS_CANDIDATES + '?status=open&path=card')
    assert.equal(both.status, 200)
    assert.deepEqual(both.body.candidates, [])

    const invalid = await call(routes, IMPROVEMENTS_CANDIDATES + '?status=unknown')
    assert.equal(invalid.status, 400)
    assert.equal(invalid.body.code, 'INVALID_ARGUMENT')
    assert.match(invalid.body.message, /improvement_list\.status/)

    const badPath = await call(routes, IMPROVEMENTS_CANDIDATES + '?path=teleport')
    assert.equal(badPath.status, 400)
    assert.equal(badPath.body.code, 'INVALID_ARGUMENT')
  })
})

test('улучшения/инжект: правила inject_rules, бюджет k5895 и эффект кандидатов пути inject', async () => {
  await withImprovements(async ({ routes, seeded, NOW }) => {
    const { status, body } = await call(routes, IMPROVEMENTS_INJECT)
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.equal(body.at, NOW.toISOString())
    assert.ok(body.budget && typeof body.budget === 'object')
    assert.equal(typeof body.budget.limitBlocks, 'number')
    assert.equal(typeof body.budget.blocks, 'number')
    assert.equal(typeof body.budget.pct, 'number')
    assert.ok(Array.isArray(body.budget.excluded))
    assert.deepEqual(body.rules.map((rule) => rule.id).sort(), ['inj-old', 'inj-paused', 'inj-rework'])
    const active = body.rules.find((rule) => rule.id === 'inj-rework')
    assert.equal(active.status, 'active')
    assert.equal(active.score, 2.5)
    assert.deepEqual(active.condition.role, ['coder'])
    assert.deepEqual(body.injections.map((row) => row.id), [seeded.confirmed.id])
    assert.equal(body.injections[0].status, 'confirmed')
    assert.equal(body.injections[0].pathRef, 'inj-rework')
    assert.equal(body.injections[0].effect.decision, 'confirmed')
    assert.equal(body.injections[0].effect.relativePct, -12.5)
    assert.equal(body.counts.confirmed, 1)
  })
})

test('улучшения/архив: только archived-кандидаты с эпитафией и архивные правила инжекта', async () => {
  await withImprovements(async ({ routes, seeded }) => {
    const { status, body } = await call(routes, IMPROVEMENTS_ARCHIVE)
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.deepEqual(body.improvements.map((row) => row.id), [seeded.archived.id])
    assert.equal(body.improvements[0].status, 'archived')
    assert.match(body.improvements[0].epitaph, /откатить card k1/)
    assert.equal(body.improvements[0].effect.decision, 'reverted')
    assert.deepEqual(body.injectRules.map((rule) => rule.id), ['inj-old'])
    assert.equal(body.injectRules[0].status, 'archived')
    assert.equal(body.injectRules[0].reason, 'нет эффекта за окно')
    assert.equal(body.counts.archived, 1)
  })
})


