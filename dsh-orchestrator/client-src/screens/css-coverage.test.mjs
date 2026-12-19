/**
 * Полнота классов экранов панели: каждый статический className из JSX экранов
 * имеет селектор в CSS панели - экранном CSS, PANEL_CSS или STATES_CSS.
 * Стили экранов грузятся вместе с их компонентами (Access живёт внутри Settings,
 * drawer внутри доски), поэтому проверка общая по панели, а не по файлу:
 * цель - ни один класс не остался без стиля нигде.
 * Классы-обрывки (`is-` + state) и выражения шаблонов не проверяются:
 * динамический хвост стилизуется префиксом, его полноту статикой не доказать.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

import { transformSync } from 'esbuild'

import { cssClasses, usedClasses } from './class-coverage.mjs'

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

const STYLES_DIR = new URL('../styles/', import.meta.url)
const SCREENS_DIR = new URL('.', import.meta.url)

// JSX-модули и стили - динамически, после регистрации загрузчика JSX.
const { BOARD_CSS } = await import('./board.jsx')
const { STATES_CSS } = await import('./states.jsx')
const { PANEL_CSS } = await import('../shell.jsx')
const STYLE_CSS = await Promise.all(
  fs.readdirSync(STYLES_DIR)
    .filter((name) => name.endsWith('.js'))
    .map((name) => import(new URL(name, STYLES_DIR)).then((module) => module.default)),
)

const SCREEN_FILES = fs.readdirSync(SCREENS_DIR).filter((name) => name.endsWith('.jsx'))

test('полнота: каждый статический className экранов панели имеет стиль', () => {
  assert.ok(SCREEN_FILES.length >= 20, 'экраны не найдены: ' + SCREEN_FILES.length)
  const styled = new Set([...STYLE_CSS, BOARD_CSS, STATES_CSS, PANEL_CSS].flatMap((css) => [...cssClasses(css)]))
  const problems = []
  for (const screen of SCREEN_FILES) {
    const source = fs.readFileSync(new URL(screen, SCREENS_DIR), 'utf8')
    const used = usedClasses(source)
    assert.ok(used.size > 0, screen + ': парсер className ничего не нашёл')
    const missing = [...used].filter((name) => !styled.has(name)).sort()
    if (missing.length) problems.push(screen + ': ' + missing.join(', '))
  }
  assert.deepEqual(problems, [], 'классы без стиля:\n' + problems.join('\n'))
})
