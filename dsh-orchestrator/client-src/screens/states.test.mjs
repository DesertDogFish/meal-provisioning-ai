/**
 * S10 · states.jsx: статическая разметка каждого служебного состояния.
 * node:test + happy-dom + react-dom/server; JSX модуля грузится esbuild-хуком.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'

import { transformSync } from 'esbuild'
import { Window } from 'happy-dom'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

registerHooks({
  load(url, context, nextLoad) {
    if (!new URL(url).pathname.endsWith('.jsx')) return nextLoad(url, context)
    const { code } = transformSync(fs.readFileSync(new URL(url), 'utf8'), {
      loader: 'jsx',
      jsx: 'transform',
      jsxFactory: 'React.createElement',
      jsxFragment: 'React.Fragment',
      format: 'esm',
    })
    return { format: 'module', source: code, shortCircuit: true }
  },
})

const { Component, StateView, default: screen, label, path } = await import('./states.jsx')

const window = new Window()
const h = React.createElement

/** Статическая разметка React -> DOM happy-dom: проверяем классы и тексты селекторами. */
function render(element) {
  const html = renderToStaticMarkup(element)
  const host = window.document.createElement('div')
  host.innerHTML = html
  return host
}

test('экран: дескриптор маршрута /states', () => {
  assert.equal(path, '/states')
  assert.equal(label, 'Состояния')
  assert.equal(typeof Component, 'function')
  assert.equal(screen.path, '/states')
  assert.equal(screen.label, 'Состояния')
  assert.equal(screen.Component, Component)
})

test('loading: скелетон доски - три колонки с карточками', () => {
  const host = render(h(StateView, { state: { status: 'loading' }, skeleton: 'board' }))
  const root = host.querySelector('.state-skeleton.is-board')
  assert.ok(root, 'нет скелетона доски')
  assert.equal(root.getAttribute('aria-busy'), 'true')
  assert.equal(root.getAttribute('aria-label'), 'Загрузка доски')
  assert.equal(host.querySelectorAll('.sk-col').length, 3)
  assert.equal(host.querySelectorAll('.sk-card').length, 6)
  assert.ok(host.querySelector('.sk-card .sk-title.short'))
})

test('loading: строки списка и таблицы', () => {
  const list = render(h(StateView, { state: { status: 'loading' } }))
  assert.ok(list.querySelector('.state-skeleton.is-lines'))
  assert.equal(list.querySelectorAll('.sk-line').length, 4)
  assert.ok(list.querySelector('.sk-line.sk-w80'))

  const table = render(h(StateView, { state: { status: 'loading' }, skeleton: 'table' }))
  assert.equal(table.querySelectorAll('.sk-line').length, 6)
})

test('loading: прошлый снимок остаётся вместо скелетона, без снимка - скелетон', () => {
  const withSnapshot = render(h(StateView, {
    state: { status: 'loading', lastData: 5 },
    skeleton: 'table',
    children: (value) => h('p', { className: 'snapshot' }, 'снимок ' + value),
  }))
  assert.equal(withSnapshot.querySelector('.state-skeleton'), null, 'скелетон не должен гасить снимок')
  assert.equal(withSnapshot.querySelector('.snapshot').textContent, 'снимок 5')

  const noSnapshot = render(h(StateView, {
    state: { status: 'loading', lastData: undefined },
    skeleton: 'table',
    children: () => h('p', { className: 'snapshot' }, 'не должно рисоваться'),
  }))
  assert.ok(noSnapshot.querySelector('.state-skeleton.is-lines'), 'без снимка нужен скелетон')
  assert.equal(noSnapshot.querySelector('.snapshot'), null)
})

test('empty: иллюстрация, копия, причина и действие', () => {
  const host = render(h(StateView, {
    state: { status: 'empty', reason: 'событий нет' },
    empty: {
      title: 'Журнал пуст',
      text: 'Событий пока нет',
      action: h('button', { type: 'button' }, 'Создать'),
    },
  }))
  assert.ok(host.querySelector('.state-body.is-center'))
  assert.ok(host.querySelector('.empty-art[role="img"]'))
  assert.equal(host.querySelector('.state-title').textContent, 'Журнал пуст')
  assert.ok(host.textContent.includes('Событий пока нет'))
  assert.equal(host.querySelector('.state-hint').textContent, 'событий нет')
  assert.equal(host.querySelector('button').textContent, 'Создать')
})

test('error: причина, подсказка, Повторить и Показать лог', () => {
  const host = render(h(StateView, {
    state: { status: 'error', error: { message: 'Сервис не отвечает', hint: 'повтори позже' } },
    onRetry: () => {},
    onShowLog: () => {},
  }))
  assert.ok(host.querySelector('.error-icon'))
  assert.equal(host.querySelector('.state-title').textContent, 'Не удалось загрузить данные')
  assert.ok(host.textContent.includes('Сервис не отвечает'))
  assert.equal(host.querySelector('.state-hint').textContent, 'повтори позже')
  const buttons = [...host.querySelectorAll('.error-actions button')].map((button) => button.textContent)
  assert.deepEqual(buttons, ['Повторить', 'Показать лог'])
})

test('error: последний снимок остаётся под полосой ошибки', () => {
  const host = render(h(StateView, {
    state: { status: 'error', error: { message: 'boom' }, lastData: 4 },
    onRetry: () => {},
    onShowLog: () => {},
    children: (value) => h('p', { className: 'snapshot' }, 'снимок ' + value),
  }))
  assert.ok(host.querySelector('.offline-bar.is-error[role="alert"]'))
  assert.ok(host.textContent.includes('Не удалось обновить: boom'))
  assert.ok(host.querySelector('.offline-bar .btn'))
  assert.equal(host.querySelector('.snapshot').textContent, 'снимок 4')
})

test('offline: полоса и последний снимок', () => {
  const host = render(h(StateView, {
    state: { status: 'offline', lastData: 3 },
    onRetry: () => {},
    children: (value) => h('p', { className: 'snapshot' }, 'снимок ' + value),
  }))
  assert.ok(host.querySelector('.offline-bar[role="status"]'))
  assert.ok(host.textContent.includes('Нет связи с плагином'))
  assert.ok(host.querySelector('.offline-bar .btn'))
  assert.equal(host.querySelector('.snapshot').textContent, 'снимок 3')

  const noData = render(h(StateView, { state: { status: 'offline' } }))
  assert.ok(noData.querySelector('.state-note'))
  assert.ok(noData.textContent.includes('Данные не загружены'))
})

test('ready: рендерит детей с данными', () => {
  const host = render(h(StateView, {
    state: { status: 'ready', data: 7 },
    children: (value) => h('p', null, 'данные ' + value),
  }))
  assert.equal(host.textContent, 'данные 7')
})

test('экран S10: четыре панели состояний и стили', () => {
  const host = render(h(Component))
  assert.ok(host.querySelector('style'), 'стили экрана не в разметке')
  assert.equal(host.querySelector('h1').textContent, 'Служебные состояния')
  assert.deepEqual(
    [...host.querySelectorAll('.state-label')].map((node) => node.textContent),
    ['Загрузка', 'Пусто', 'Ошибка', 'Нет связи'],
  )
  assert.equal(host.querySelectorAll('.state-panel').length, 4)
  for (const text of ['Разбирать нечего', 'Создать карточку', 'Не удалось загрузить доску', 'Показать лог', 'In Progress', 'Review', 'Доска остаётся по последнему снимку']) {
    assert.ok(host.textContent.includes(text), 'нет текста: ' + text)
  }
})
