/**
 * Кеш лент между перемонтированиями: снимок по паре «транспорт + ресурс»,
 * изоляция транспортов и сброс одного ресурса или всего кеша.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { clearFeedCache, readFeedCache, writeFeedCache } from './feed-cache.js'

test('запись и чтение снимка по ресурсу', () => {
  const transport = {}
  assert.equal(readFeedCache(transport, 'agents'), undefined)
  writeFeedCache(transport, 'agents', { agents: [{ id: 'lead' }], cursor: 7 })
  assert.deepEqual(readFeedCache(transport, 'agents'), { agents: [{ id: 'lead' }], cursor: 7 })
  assert.equal(readFeedCache(transport, 'pool'), undefined, 'другой ресурс не видит чужой снимок')
})

test('кеш изолирован по транспорту: вкладки одного окна делят, разные окна - нет', () => {
  const first = {}
  const second = {}
  writeFeedCache(first, 'journal', { events: [{ id: 1 }], cursor: 1, complete: true })
  assert.equal(readFeedCache(second, 'journal'), undefined)
  assert.ok(readFeedCache(first, 'journal'))
})

test('сброс: один ресурс или весь кеш транспорта', () => {
  const transport = {}
  writeFeedCache(transport, 'agents', { agents: [] })
  writeFeedCache(transport, 'pool', { models: [] })
  clearFeedCache(transport, 'agents')
  assert.equal(readFeedCache(transport, 'agents'), undefined)
  assert.ok(readFeedCache(transport, 'pool'))
  clearFeedCache(transport)
  assert.equal(readFeedCache(transport, 'pool'), undefined)
})

test('непригодный транспорт не ломает кеш', () => {
  assert.equal(readFeedCache(null, 'agents'), undefined)
  assert.doesNotThrow(() => writeFeedCache(undefined, 'agents', {}))
  assert.doesNotThrow(() => clearFeedCache(null))
})
