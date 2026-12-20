/**
 * Аудит подсказок панели: у каждой кнопки, ссылки-кнопки, раскрывашки и
 * тумблера есть data-tip или aria-label (TooltipLayer показывает aria-label
 * как визуальную подсказку); у чекбокса/range - data-tip на нём или на его label.
 * Обход рекурсивный от client-src: shell.jsx - тоже панель.
 * Новый контрол без подсказки краснеет здесь, а не у владельца.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'

const ROOT = new URL('../', import.meta.url)

/** Все JSX панели рекурсивно от client-src, с путём для сообщений. */
function jsxFiles(dir, prefix = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return jsxFiles(new URL(entry.name + '/', dir), prefix + entry.name + '/')
    return entry.name.endsWith('.jsx') ? [{ url: new URL(entry.name, dir), name: prefix + entry.name }] : []
  })
}

const FILES = jsxFiles(ROOT)

/**
 * Открывающие теги <tag ...>: от <tag до > на нулевой глубине скобок и вне строк.
 * Без регулярных выражений по телу: в атрибутах бывают => и сравнения.
 */
function openingTags(source, tag) {
  const needle = '<' + tag
  const tags = []
  let from = 0
  for (;;) {
    const start = source.indexOf(needle, from)
    if (start < 0) break
    const next = source[start + needle.length]
    if (next && /[A-Za-z0-9_-]/.test(next)) { from = start + needle.length; continue }
    let depth = 0
    let quote = null
    let end = start
    for (; end < source.length; end += 1) {
      const char = source[end]
      if (quote) { if (char === quote) quote = null; continue }
      if (char === '"' || char === "'" || char.charCodeAt(0) === 96) { quote = char; continue }
      if (char === '{') depth += 1
      else if (char === '}') depth -= 1
      else if (char === '>' && depth === 0) break
    }
    tags.push({ text: source.slice(start, end + 1), start, line: source.slice(0, start).split('\n').length })
    from = end + 1
  }
  return tags
}

/** Атрибут есть и не пустой: data-tip="", data-tip={''} и aria-label={undefined} не считаются. */
function hasHint(tagText, attribute) {
  const marker = attribute + '='
  const index = tagText.indexOf(marker)
  if (index < 0) return false
  const value = tagText.slice(index + marker.length).trim()
  if (value.startsWith('""') || value.startsWith("''")) return false
  if (value.startsWith('{')) {
    const body = value.slice(1, value.indexOf('}')).trim()
    return body.length > 0 && body !== "''" && body !== '""' && body !== 'undefined' && body !== 'null'
  }
  return value.length > 0
}

/** Ссылка выглядит кнопкой, если у неё класс btn/btn-icon: подсказка нужна как у button. */
function isButtonStyled(tagText) {
  const match = tagText.match(/className=(?:"([^"]*)"|\{([^}]*)\})/)
  return Boolean(match && /\b(?:btn|btn-icon)\b/.test(match[1] ?? match[2] ?? ''))
}

function problemsOf(source, name) {
  const problems = []
  for (const tag of openingTags(source, 'button')) {
    if (!hasHint(tag.text, 'data-tip') && !hasHint(tag.text, 'aria-label')) {
      problems.push(name + ':' + tag.line + ' - кнопка без data-tip/aria-label')
    }
  }
  for (const tag of openingTags(source, 'input')) {
    if (!tag.text.includes('type="checkbox"') && !tag.text.includes('type="range"')) continue
    if (hasHint(tag.text, 'data-tip')) continue
    const before = source.slice(0, tag.start).split('\n').slice(-10).join('\n')
    const label = before.lastIndexOf('<label')
    const labelText = label < 0 ? '' : before.slice(label)
    if (!hasHint(labelText, 'data-tip')) {
      problems.push(name + ':' + tag.line + ' - тумблер без подсказки')
    }
  }
  for (const tag of openingTags(source, 'a')) {
    if (!isButtonStyled(tag.text)) continue
    if (!hasHint(tag.text, 'data-tip') && !hasHint(tag.text, 'aria-label')) problems.push(name + ':' + tag.line + ' - ссылка-кнопка без подсказки')
  }
  for (const tag of openingTags(source, 'summary')) {
    if (!hasHint(tag.text, 'data-tip') && !hasHint(tag.text, 'aria-label')) problems.push(name + ':' + tag.line + ' - раскрывашка без подсказки')
  }
  return problems
}

test('подсказки: каждая кнопка, ссылка-кнопка, раскрывашка и тумблер панели объяснены', () => {
  const problems = []
  for (const file of FILES) {
    const source = fs.readFileSync(file.url, 'utf8')
    problems.push(...problemsOf(source, file.name))
  }
  assert.deepEqual(problems, [])
})

test('разбор тегов: многострочный button с => и вложенными скобками не обрывается', () => {
  const source = [
    '<div className="x">',
    '  <button',
    '    type="button"',
    '    onClick={() => { if (a > b) go({ x: 1 }) }}',
    '    aria-label="Открыть"',
    '  >ok</button>',
    '</div>',
  ].join('\n')
  const tags = openingTags(source, 'button')
  assert.equal(tags.length, 1)
  assert.equal(tags[0].line, 2)
  assert.ok(hasHint(tags[0].text, 'aria-label'))
})

test('ссылка-кнопка отличается от обычной ссылки, summary всегда требует подсказку', () => {
  const source = [
    '<a className="btn btn-secondary" href="#/x">Отмена</a>',
    '<a className="link" href="#/y">подробнее</a>',
    '<summary className="brief-summary">История</summary>',
  ].join('\n')
  const links = openingTags(source, 'a')
  assert.equal(isButtonStyled(links[0].text), true)
  assert.equal(isButtonStyled(links[1].text), false)
  const problems = problemsOf(source, 'x.jsx')
  assert.deepEqual(problems, ['x.jsx:1 - ссылка-кнопка без подсказки', 'x.jsx:3 - раскрывашка без подсказки'])
})
