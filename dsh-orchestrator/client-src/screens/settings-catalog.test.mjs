/**
 * k5955: каталог настроек - чистые правила показа строки.
 * Уровень (ручная/панель/алиас/производная/устаревшая), причина read-only,
 * диапазон, эффект, зеркала process.* и стартовые значения контролов.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  canonicalKeyOf, defaultDraft, derivedGroupOf, derivedGroupTitle, describeEffect, describeRange,
  partitionEntries, readonlyReasonOf, settingMeta, tierOf,
} from './settings-catalog.mjs'

const metaOf = (key, value, entry = {}) => settingMeta(key, value, { key, ...entry })

test('уровень строки: ручная, панель, алиас, производная, устаревшая', () => {
  assert.equal(tierOf('workers.reviewWipLimit', metaOf('workers.reviewWipLimit', 3), { editable: true }), 'manual')
  assert.equal(tierOf('board.mode', metaOf('board.mode', 'kanban'), { editable: true }), 'panel')
  assert.equal(tierOf('review.wipLimit', metaOf('review.wipLimit', 2), { editable: true }), 'alias')
  assert.equal(tierOf('board.doneLimit', metaOf('board.doneLimit', 20), { editable: true }), 'deprecated')
  assert.equal(tierOf('process.pool.size', metaOf('process.pool.size', 4, { section: 'models', type: 'number' }), { editable: false }), 'derived')
  assert.equal(tierOf('access.tokenHash', metaOf('access.tokenHash', ''), { editable: false }), 'derived')
  // «не задано» известного ключа остаётся ручной строкой: значение можно задать.
  assert.equal(tierOf('workers.reviewFirst', metaOf('workers.reviewFirst', undefined), { missing: true, editable: false }), 'manual')
})

test('канон: алиасы store и зеркала process.*', () => {
  assert.equal(canonicalKeyOf('review.wipLimit'), 'workers.reviewWipLimit')
  assert.equal(canonicalKeyOf('injectKb'), 'brief.injectKb')
  assert.equal(canonicalKeyOf('process.reviewWipLimit'), 'workers.reviewWipLimit')
  assert.equal(canonicalKeyOf('pool.branch'), null)
})

test('разложение реестра: зеркало process.* прячется, значение показывается у канона', () => {
  const parts = partitionEntries([
    { key: 'pool.branch', value: 'dev', source: 'store' },
    { key: 'process.pool.branch', value: 'dev', source: 'store → pool', section: 'models', type: 'string', editable: false },
  ])
  assert.deepEqual(parts.manual.map((entry) => entry.key), ['pool.branch'])
  assert.equal(parts.derived.length, 0)
  assert.equal(parts.manual[0].effective, undefined)
})

test('разложение реестра: если канон не задан, действующее значение зеркала видно', () => {
  const parts = partitionEntries([
    { key: 'pool.branch', value: undefined, missing: true, source: 'store', editable: false },
    { key: 'process.pool.branch', value: 'dev', source: 'store → pool', section: 'models', type: 'string', editable: false },
  ])
  assert.deepEqual(parts.manual.map((entry) => entry.key), ['pool.branch'])
  assert.deepEqual(parts.manual[0].effective, { value: 'dev', source: 'store → pool', from: 'process.pool.branch' })
})

test('разложение реестра: производное из файла процесса не прячется', () => {
  const parts = partitionEntries([
    { key: 'process.injectKb', value: 8, source: 'scripts/process-budget.json', section: 'data', type: 'number', editable: false },
  ])
  assert.deepEqual(parts.derived.map((entry) => entry.key), ['process.injectKb'])
})

test('диапазон: число с единицей, выбор с подписями, флаг и JSON', () => {
  assert.equal(describeRange({ kind: 'number', min: 1, max: 10, unit: 'мин' }), 'от 1 до 10 мин')
  assert.equal(describeRange({ kind: 'number', min: 0 }), 'не меньше 0')
  assert.equal(describeRange({ kind: 'select', options: ['a', 'b'], labels: { a: 'А' } }), 'a (А) · b')
  assert.equal(describeRange({ kind: 'boolean' }), 'вкл / выкл')
  assert.equal(describeRange({ kind: 'json', valueType: 'array' }), 'JSON-массив')
  assert.equal(describeRange({ kind: 'readonly' }), 'только просмотр')
})

test('эффект: панель, устаревшее, алиас и обычная настройка', () => {
  assert.match(describeEffect('board.mode', metaOf('board.mode', 'kanban'), {}), /отображение панели/)
  assert.match(describeEffect('board.doneLimit', metaOf('board.doneLimit', 20), {}), /Ничего/)
  assert.match(describeEffect('review.wipLimit', metaOf('review.wipLimit', 2), {}), /канон workers\.reviewWipLimit/)
  assert.match(describeEffect('workers.reviewWipLimit', metaOf('workers.reviewWipLimit', 3), {}), /Review/)
})

test('причина read-only: устарело, алиас, процесс, служебные ключи и отсутствие в store', () => {
  assert.match(readonlyReasonOf('board.doneLimit', metaOf('board.doneLimit', 20), {}), /Устарело/)
  assert.match(readonlyReasonOf('review.wipLimit', metaOf('review.wipLimit', 2), {}), /канон workers\.reviewWipLimit/)
  assert.match(readonlyReasonOf('process.pool.size', metaOf('process.pool.size', 4, { section: 'models', type: 'number' }), { source: 'store → pool', editable: false }), /Производное значение процесса/)
  assert.match(readonlyReasonOf('board.columns', metaOf('board.columns', []), { editable: false }), /таблице колонок/)
  assert.match(readonlyReasonOf('migration.complete', metaOf('migration.complete', true), {}), /Маркер миграции/)
  assert.match(readonlyReasonOf('access.tokenHash', metaOf('access.tokenHash', ''), {}), /Хэш data-токена/)
  assert.match(readonlyReasonOf('role.soul.coder', metaOf('role.soul.coder', 'текст'), {}), /Роли и Соул/)
  assert.match(readonlyReasonOf('pool.branch', metaOf('pool.branch', undefined), { missing: true }), /по умолчанию/)
  assert.equal(readonlyReasonOf('workers.reviewWipLimit', metaOf('workers.reviewWipLimit', 3), { editable: true }), null)
})

test('k6012: устаревший ключ уведомлений остаётся в своей секции и без контрола', () => {
  const meta = metaOf('notifications.volume', 0.5)
  assert.equal(meta.section, 'notifications')
  assert.equal(meta.kind, 'readonly')
  assert.match(meta.hint, /Устарело/)
  assert.equal(tierOf('notifications.volume', meta, {}), 'deprecated')
  assert.equal(settingMeta('notifications.sound', 'click', { section: 'notifications', type: 'string', editable: true }).kind, 'readonly')
})

test('стартовый черновик для «не задано» и группа производных', () => {
  assert.equal(defaultDraft({ kind: 'boolean' }), false)
  assert.equal(defaultDraft({ kind: 'number', min: 5 }), 5)
  assert.equal(defaultDraft({ kind: 'select', options: ['a', 'b'] }), 'a')
  assert.equal(defaultDraft({ kind: 'json', valueType: 'array' }), '[]')
  assert.equal(defaultDraft({ kind: 'json', valueType: 'object' }), '{}')
  assert.equal(derivedGroupOf({ key: 'process.pool.size' }), 'process:pool')
  assert.equal(derivedGroupOf({ key: 'board.columns' }), 'board')
  assert.equal(derivedGroupTitle('process:pool'), 'Пул (производное)')
})
