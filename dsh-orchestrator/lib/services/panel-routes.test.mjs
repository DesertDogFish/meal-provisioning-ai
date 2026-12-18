// k5770: тесты хост-роутов панели на фейковом connection и временном store.
// Доказательства: 5 роутов регистрируются и снимаются, board отдаёт числа store,
// move идёт тем же путём, что card_move (событие manual_move), битые запросы - конверт 400/404.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { openStore } from '../store/index.mjs'
import { createCardTools } from '../tools/cards.mjs'
import { CARD_EVENT_WINDOW, PANEL_ROUTES, registerPanelRoutes } from './panel-routes.mjs'

const HEALTH = '/api/orchestrator/health'
const BOARD = '/api/orchestrator/board'
const CARD = '/api/orchestrator/card'
const MOVE = '/api/orchestrator/card/move'
const COMMENT = '/api/orchestrator/card/comment'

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

/** Временный store с тремя колонками и тремя карточками; закрывается и удаляется всегда. */
async function withRoutes(run, { seed = true } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'panel-routes-'))
  let store
  try {
    store = openStore({ file: join(dir, 'orchestrator.db') })
    if (seed) {
      const columns = [['todo', 'Todo'], ['in_progress', 'In Progress'], ['done', 'Done']]
      columns.forEach(([id, title], position) => store.columns.save({ id, title, position }))
      store.cards.create({ id: 'k1', columnId: 'todo', title: 'Первая' })
      store.cards.create({ id: 'k2', columnId: 'todo', title: 'Вторая' })
      store.cards.create({ id: 'k3', columnId: 'in_progress', title: 'Третья' })
    }
    const tools = createCardTools({ store, actor: 'user' })
    const { connection, routes } = fakeConnection()
    const disposers = registerPanelRoutes({ connection, store, tools })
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

test('регистрирует 5 роутов и снимает их disposer-ами', async () => {
  await withRoutes(async ({ routes, disposers }) => {
    assert.equal(routes.size, 5)
    assert.deepEqual(
      [...routes.keys()].sort(),
      PANEL_ROUTES.map((route) => route.method + ' ' + route.path).sort(),
    )
    assert.equal(disposers.length, 5)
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
      store: { cards: { list: () => [], get() {}, countByColumn: () => 0 }, columns: { list: () => [] } },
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
    assert.equal(body.card.columnId, 'in_progress')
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
    cards: { list() { throw new Error('boom') }, get() {}, countByColumn: () => 0 },
    columns: { list: () => [] },
  }
  registerPanelRoutes({
    connection, store: brokenStore, tools: { find() {}, get() {}, move() {}, comment() {} },
  })
  const response = await routeOf(routes, HEALTH, 'GET').fetch(new Request('http://localhost' + HEALTH))
  assert.equal(response.status, 500)
  const body = await response.json()
  assert.equal(body.ok, false)
  assert.equal(body.code, 'INTERNAL')
})
