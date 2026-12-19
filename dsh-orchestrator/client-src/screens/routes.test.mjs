/**
 * 5A.14 · routes.jsx: реестр прочих маршрутов, диспетчер и страница каркаса S1.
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

const { RouteOutlet, SECONDARY_ROUTES, ShellDesignScreen, matchRoute } = await import('./routes.jsx')

const window = new Window()
const h = React.createElement

/** Статическая разметка React -> DOM happy-dom: классы и тексты проверяются селекторами. */
function render(element) {
  const host = window.document.createElement('div')
  host.innerHTML = renderToStaticMarkup(element)
  return host
}

/** Корень экрана каждого маршрута: диспетчер отдал именно его компонент. */
const ROUTE_ROOTS = Object.freeze({
  '/notifications': '.orch-notif-ui',
  '/states': '.orch-states',
  '/epic': '.orch-epic',
  '/new-card': '.orch-nc',
  '/shell': '.orch-shell-design',
})

test('реестр: пути 5A.14 уникальны, у каждого есть подпись и компонент', () => {
  assert.deepEqual(
    SECONDARY_ROUTES.map((route) => route.path),
    ['/notifications', '/states', '/epic', '/new-card', '/shell'],
  )
  assert.equal(new Set(SECONDARY_ROUTES.map((route) => route.path)).size, SECONDARY_ROUTES.length)
  for (const route of SECONDARY_ROUTES) {
    assert.ok(route.path.startsWith('/'), route.path)
    assert.ok(route.label.length > 0, route.path)
    assert.equal(typeof route.Component, 'function', route.path)
  }
})

test('matchRoute: точный путь, подмаршрут и граница сегмента', () => {
  assert.equal(matchRoute('/epic')?.path, '/epic')
  assert.equal(matchRoute('/epic/k155')?.path, '/epic')
  assert.equal(matchRoute('/epic-stack'), null)
  assert.equal(matchRoute('/nope'), null)
  assert.equal(matchRoute(''), null)
  assert.equal(matchRoute(undefined), null)
})

test('страница /shell: разметка 01-shell из макета', () => {
  const host = render(h(ShellDesignScreen))
  assert.ok(host.querySelector('section.surface-panel.frame-panel.orch-shell-design[aria-labelledby="frame-title"]'))
  assert.ok(host.querySelector('style'), 'стили страницы не в разметке')
  assert.equal(host.querySelector('#frame-title').textContent, 'Область контента')
  assert.equal(host.querySelector('.frame-head .eyebrow').textContent, 'S1 · каркас панели')
  assert.deepEqual(
    [...host.querySelectorAll('.frame-tags .tag')].map((node) => node.textContent),
    ['1440 × 900', 'мин. 1024 × 720', 'surface · 14'],
  )
  assert.ok(host.querySelector('.frame-slot-icon .i.i-layers'))
  assert.equal(host.querySelector('.frame-slot-title').textContent, 'Слот выбранной вкладки')
  assert.equal(host.querySelector('.frame-slot-text .mono').textContent, 'bg')
  assert.equal(host.querySelector('iframe'), null)
})

test('RouteOutlet: каждый маршрут открывается своим экраном', () => {
  for (const route of SECONDARY_ROUTES) {
    const host = render(h(RouteOutlet, { path: route.path, transport: {} }))
    assert.ok(host.querySelector(ROUTE_ROOTS[route.path]), route.path)
  }
})

test('RouteOutlet: экраны начинают с загрузки S10', () => {
  const notifications = render(h(RouteOutlet, { path: '/notifications', transport: {} }))
  assert.ok(notifications.querySelector('.notif-state .state-skeleton'))
  const epic = render(h(RouteOutlet, { path: '/epic', transport: {} }))
  assert.ok(epic.querySelector('.epic-states .state-skeleton'))
  const form = render(h(RouteOutlet, { path: '/new-card', transport: {} }))
  assert.ok(form.querySelector('.nc-state .state-skeleton'))
})

test('RouteOutlet: неизвестный путь ничего не рисует', () => {
  const host = render(h(RouteOutlet, { path: '/nope', transport: {} }))
  assert.equal(host.innerHTML, '')
})

test('routes-css: каждый класс страницы /shell имеет правило', () => {
  const host = render(h(ShellDesignScreen))
  const css = host.querySelector('style').textContent
  const shared = new Set(['surface-panel', 'eyebrow', 'mono', 'i'])
  const used = new Set([...host.querySelectorAll('*')].flatMap((node) => [...node.classList]))
  for (const name of used) {
    if (shared.has(name)) continue
    assert.ok(css.includes('.' + name), 'нет правила для .' + name)
  }
})
