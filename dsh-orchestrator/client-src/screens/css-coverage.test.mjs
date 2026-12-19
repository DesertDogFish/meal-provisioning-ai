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
const { default: EPIC_CSS } = await import('../styles/epic-css.js')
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

/** Правила CSS без вложенных @scope-обёрток: селектор и тело объявления. */
function cssRules(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selector: match[1].trim(),
    body: match[2],
  }))
}

function selectorParts(rule) {
  return rule.selector.split(',').map((part) => part.trim())
}

function declarations(body) {
  return body.split(';').map((part) => {
    const index = part.indexOf(':')
    if (index < 0) return null
    return [part.slice(0, index).trim().toLowerCase(), part.slice(index + 1).trim()]
  }).filter(Boolean)
}

test('CSS-инварианты: эпик не сжимается, дети в потоке, hover не двигает карточку', () => {
  const rules = cssRules(EPIC_CSS)
  const epicRules = rules.filter((rule) => selectorParts(rule).includes('.d1-epic'))
  assert.ok(epicRules.length > 0, 'нет правила .d1-epic')
  const epicDecls = declarations(epicRules.map((rule) => rule.body).join(';'))
  const epicProp = (name) => epicDecls.filter(([prop]) => prop === name)
  assert.ok(
    epicProp('flex').some(([, value]) => /^none$/i.test(value) || /^0\s+0\s+auto$/i.test(value)) ||
      epicProp('flex-shrink').some(([, value]) => value === '0'),
    '.d1-epic должен быть flex: none (иначе в колонке и .epic-stack он сжимается и дети вылезают на соседей)',
  )
  assert.ok(
    epicProp('min-height').some(([, value]) => value === 'auto'),
    '.d1-epic должен перекрывать min-height: 0 от :scope страницы',
  )
  const scopeMinZero = rules.findIndex((rule) => selectorParts(rule).includes(':scope') &&
    declarations(rule.body).some(([prop, value]) => prop === 'min-height' && value === '0'))
  const epicMinAuto = rules.findIndex((rule) => selectorParts(rule).includes('.d1-epic') &&
    declarations(rule.body).some(([prop, value]) => prop === 'min-height' && value === 'auto'))
  assert.ok(scopeMinZero >= 0 && epicMinAuto > scopeMinZero, 'правило .d1-epic должно идти после :scope и перекрывать min-height: 0')
  assert.ok(
    epicProp('background').some(([, value]) => value === 'none'),
    'фон страницы из :scope не должен красить обёртку стека на доске',
  )

  for (const rule of [...cssRules(EPIC_CSS), ...cssRules(BOARD_CSS)]) {
    const parts = selectorParts(rule)
    if (parts.includes('.d1-epic') || parts.includes('.d1-epic-children')) {
      assert.ok(
        !declarations(rule.body).some(([prop, value]) => ['position', 'top', 'left', 'right', 'bottom'].includes(prop) && /absolute|fixed/.test(value)),
        'стек эпика и его дети должны быть в потоке, без absolute: ' + rule.selector,
      )
    }
    const hoverCard = parts.some((part) => /\.task-card(?:[^\s]*)?:hover/.test(part))
    if (!hoverCard) continue
    const moves = declarations(rule.body).filter(([prop, value]) =>
      prop === 'transform' || prop === 'translate' || prop === 'scale' || prop === 'position' || prop === 'inset' ||
      prop.startsWith('margin') || prop.startsWith('padding') || prop === 'top' || prop === 'left' ||
      prop === 'right' || prop === 'bottom' || prop === 'width' || prop === 'height' || value.includes('translate'),
    )
    assert.deepEqual(moves, [], 'hover не должен двигать карточку (мигание hit-area): ' + rule.selector + ' ' + rule.body.trim())
  }
})
