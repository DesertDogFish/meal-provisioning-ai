/**
 * k5971: транспорт панели - реестр роутов и вызовы поверх fetch без браузера.
 * Проверяем подключение поиска (GET /search), разбор ошибок конверта и честный
 * NOT_CONNECTED для инструмента без роута.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createTransport, isNotConnected, notConnected, NOT_CONNECTED, PANEL_BASE, ROUTES, ToolError,
} from './transport.js'

/** fetch-фейк: запоминает запрос и отдаёт заданный ответ; сеть не нужна. */
function fakeFetch({ status = 200, body = '{}' } = {}) {
  const calls = []
  return {
    calls,
    fetchImpl: async (url, init) => {
      calls.push({ url, init })
      return { ok: status >= 200 && status < 300, status, text: async () => body }
    },
  }
}

test('search подключён в ROUTES как GET /search и шлёт query + workspaceId', async () => {
  assert.deepEqual(ROUTES.search, { method: 'GET', path: '/search' })
  const fake = fakeFetch({ body: JSON.stringify({ cards: [{ cardId: 'k1' }] }) })
  const transport = createTransport({ fetchImpl: fake.fetchImpl, location: { search: '?workspaceId=ws-1' } })

  const value = await transport.search({ query: 'k1', limit: 8 })

  assert.deepEqual(value, { cards: [{ cardId: 'k1' }] })
  assert.equal(fake.calls.length, 1)
  assert.equal(fake.calls[0].url, PANEL_BASE + '/search?query=k1&limit=8&workspaceId=ws-1')
  assert.equal(fake.calls[0].init.method, 'GET')
  assert.equal(fake.calls[0].init.body, undefined)
  assert.equal(fake.calls[0].init.credentials, 'same-origin')
})

test('POST-роут шлёт JSON-тело и не тащит query из аргументов', async () => {
  const fake = fakeFetch({ body: JSON.stringify({ ok: true }) })
  const transport = createTransport({ fetchImpl: fake.fetchImpl })

  await transport.comment('k1', 'текст')

  assert.equal(fake.calls[0].url, PANEL_BASE + '/card/comment')
  assert.equal(fake.calls[0].init.method, 'POST')
  assert.equal(fake.calls[0].init.headers['content-type'], 'application/json')
  assert.deepEqual(JSON.parse(fake.calls[0].init.body), { id: 'k1', content: 'текст' })
})

test('инструмент без роута - NOT_CONNECTED без обращения к сети', async () => {
  let fetched = false
  const transport = createTransport({ fetchImpl: async () => { fetched = true; throw new Error('сеть не нужна') } })

  await assert.rejects(
    transport.call('experimentReport'),
    (error) => error instanceof ToolError && error.code === NOT_CONNECTED && isNotConnected(error)
      && error.message.includes('experimentReport'),
  )
  assert.equal(fetched, false)
})

test('отказы: сеть - OFFLINE, не-JSON - MALFORMED, конверт хоста - его код, HTTP - статус', async () => {
  const offline = createTransport({ fetchImpl: async () => { throw new Error('ECONNREFUSED') } })
  await assert.rejects(offline.call('search', { query: 'k' }), (error) => error.code === 'OFFLINE' && /ECONNREFUSED/.test(error.message))

  const malformed = createTransport({ fetchImpl: fakeFetch({ body: '<html>нет' }).fetchImpl })
  await assert.rejects(malformed.call('search', { query: 'k' }), (error) => error.code === 'MALFORMED')

  const refused = createTransport({
    fetchImpl: fakeFetch({ status: 200, body: JSON.stringify({ ok: false, code: 'INVALID_ARGUMENT', message: 'query обязателен' }) }).fetchImpl,
  })
  await assert.rejects(refused.call('search', {}), (error) => error.code === 'INVALID_ARGUMENT' && /query обязателен/.test(error.message))

  const httpError = createTransport({ fetchImpl: fakeFetch({ status: 503, body: '{}' }).fetchImpl })
  await assert.rejects(httpError.call('search', { query: 'k' }), (error) => error.code === 'HTTP_503')
})

test('notConnected: один и тот же текст с именем инструмента и префиксом панели', () => {
  const error = notConnected('search')
  assert.equal(error.code, NOT_CONNECTED)
  assert.equal(error.name, 'ToolError')
  assert.ok(error.message.includes('«search»'))
  assert.ok(error.message.includes(PANEL_BASE))
  assert.equal(isNotConnected(new ToolError('OFFLINE', 'нет связи')), false)
})
