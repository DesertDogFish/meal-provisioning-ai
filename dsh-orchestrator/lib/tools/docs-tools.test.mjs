import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { createToolDefinitions, createWorkspaceScope } from './registry.mjs'
import { createStatusTool } from '../../index.js'
import { PRESET_NAMES, preset } from '../flow-engine/presets.mjs'
import { SEMANTIC_COLUMN_IDS } from '../store/db.mjs'

const DOCS = new URL('../../instructions/dsh-orchestrator/docs/tools.md', import.meta.url)
const SKILL = new URL('../../instructions/dsh-orchestrator/SKILL.md', import.meta.url)
const README = new URL('../../instructions/dsh-orchestrator/README.md', import.meta.url)

/** Every tool the plugin registers on the host: registry definitions + orchestrator_status. */
function registeredTools() {
  const workspace = createWorkspaceScope()
  try {
    const definitions = createToolDefinitions({ workspace, catalog: async () => ['sub/model'] })
    return [...definitions, createStatusTool(workspace)]
  } finally {
    workspace.dispose()
  }
}

/** Split a Markdown table row on unescaped pipes; unescape \\| inside cells. */
function splitRow(line) {
  const cells = []
  let current = ''
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    if (char === '\\' && line[index + 1] === '|') {
      current += '|'
      index += 1
    } else if (char === '|') {
      cells.push(current)
      current = ''
    } else {
      current += char
    }
  }
  cells.push(current)
  return cells.slice(1, -1).map((cell) => cell.trim())
}

/** Tool rows of every canonical table whose first header is «Инструмент». */
function parseToolTables(markdown) {
  const lines = markdown.split(/\r?\n/)
  const rows = []
  for (let index = 0; index < lines.length; index += 1) {
    if (!/^\|\s*Инструмент\s*\|/.test(lines[index])) continue
    assert.match(lines[index + 1] ?? '', /^\|(?:---\|)+$/, 'таблица инструментов: строка-разделитель')
    for (let rowIndex = index + 2; rowIndex < lines.length && lines[rowIndex].startsWith('|'); rowIndex += 1) {
      const cells = splitRow(lines[rowIndex])
      assert.equal(cells.length, 6, 'строка таблицы инструментов: 6 колонок: ' + lines[rowIndex].slice(0, 80))
      const match = /^`([a-z][a-z0-9_]+)`$/.exec(cells[0])
      assert.ok(match, 'первая колонка — имя инструмента в обратных кавычках: ' + cells[0])
      rows.push({
        name: match[1],
        description: cells[1],
        details: cells[2],
        argsCell: cells[3],
        response: cells[4],
        rights: cells[5],
        line: rowIndex + 1,
      })
    }
  }
  return rows
}

/** Parsed args cell: Map(name -> required) plus a check that no prose leaked into the cell. */
function parseArgs(cell, name) {
  const args = new Map()
  for (const match of cell.matchAll(/`([A-Za-z][A-Za-z0-9_]*)`(\*)?/g)) {
    assert.ok(!args.has(match[1]), name + ': аргумент ' + match[1] + ' указан дважды')
    args.set(match[1], match[2] === '*')
  }
  const rest = cell
    .replace(/`[A-Za-z][A-Za-z0-9_]*`\*?/g, '')
    .replace(/[,\s—]/g, '')
  assert.equal(rest, '', name + ': в колонке аргументов только имена и *: «' + cell + '»')
  return args
}

/** Tool-like identifiers (snake_case with at least one underscore) named in a document. */
function toolLikeTokens(markdown) {
  const tokens = new Set()
  for (const match of markdown.matchAll(/`([a-z][a-z0-9]*(?:_[a-z0-9]+)+)`/g)) tokens.add(match[1])
  return tokens
}

/** Non-tool identifiers (events, fields, DSH host tools) that legitimately appear in SKILL/README. */
const NON_TOOL_TOKENS = Object.freeze({
  skill: new Set([
    'agent_stall', 'flow_transition', 'list_agents', 'manual_move', 'ops_edit_file', 'ops_write_file',
    'ready_for_accept', 'run_code', 'send_message', 'work_unknown', 'worktree_cleanup_failed',
  ]),
  readme: new Set(['install_bundle', 'list_plugins', 'plugin_manager', 'run_code']),
})

test('docs/tools.md: каждая строка таблиц — зарегистрированный инструмент, без дублей', async () => {
  const definitions = registeredTools()
  const byName = new Map(definitions.map((definition) => [definition.name, definition]))
  const markdown = await readFile(DOCS, 'utf8')
  const rows = parseToolTables(markdown)
  assert.ok(rows.length > 0, 'в docs/tools.md есть таблицы инструментов')

  const seen = new Set()
  for (const row of rows) {
    assert.ok(!seen.has(row.name), 'инструмент ' + row.name + ' описан дважды (строка ' + row.line + ')')
    seen.add(row.name)
    assert.ok(byName.has(row.name), 'docs/tools.md описывает незарегистрированный инструмент «' + row.name + '»')
  }
  const undocumented = [...byName.keys()].filter((name) => !seen.has(name))
  assert.deepEqual(undocumented, [], 'инструменты без строки в docs/tools.md: ' + undocumented.join(', '))
})

test('docs/tools.md: description, аргументы, ответ и права совпадают с реестром', async () => {
  const definitions = registeredTools()
  const byName = new Map(definitions.map((definition) => [definition.name, definition]))
  const rows = new Map(parseToolTables(await readFile(DOCS, 'utf8')).map((row) => [row.name, row]))

  for (const [name, definition] of byName) {
    const row = rows.get(name)
    assert.ok(row, name + ': строка есть')
    assert.equal(row.description, definition.description,
      name + ': колонка «Что делает» дословно совпадает с description tool definition')
    assert.ok(row.details.length > 0, name + ': заполнено «Когда звать и детали»')

    const documented = parseArgs(row.argsCell, name)
    const properties = Object.keys(definition.parameters.properties ?? {})
    const required = new Set(definition.parameters.required ?? [])
    assert.deepEqual([...documented.keys()].sort(), [...properties].sort(),
      name + ': аргументы в docs совпадают со свойствами JSON Schema')
    assert.deepEqual([...documented.keys()].filter((key) => documented.get(key)).sort(), [...required].sort(),
      name + ': * в docs стоит ровно на обязательных аргументах')

    assert.ok(row.response.length > 0 && row.response !== '—', name + ': в docs описан ответ')
    assert.ok(row.rights.length > 0, name + ': в docs описаны права')
    assert.match(row.rights, /(user|lead|agent|system|все)/, name + ': права называют актора/кто может звать')
  }
})

test('SKILL.md и README.md: называют каждый зарегистрированный инструмент и не обещают чужих', async () => {
  const definitions = registeredTools()
  const names = new Set(definitions.map((definition) => definition.name))
  for (const [label, url, allowKey] of [['SKILL.md', SKILL, 'skill'], ['README.md', README, 'readme']]) {
    const markdown = await readFile(url, 'utf8')
    const missing = [...names].filter((name) => !markdown.includes(name))
    assert.deepEqual(missing, [], label + ': не упомянуты зарегистрированные инструменты: ' + missing.join(', '))
    const allowed = NON_TOOL_TOKENS[allowKey]
    const unknown = [...toolLikeTokens(markdown)].filter((token) => !names.has(token) && !allowed.has(token))
    assert.deepEqual(unknown.sort(), [], label + ': упомянуты инструменты вне реестра (или обновите allowlist не-инструментов): ' + unknown.join(', '))
  }
})

/** Rows of the «Флоу карточки» preset table: preset name -> stage ids from the second cell. */
function parseFlowPresetTable(markdown) {
  const lines = markdown.split(/\r?\n/)
  const start = lines.findIndex((line) => line.trim() === '## Флоу карточки')
  assert.notEqual(start, -1, 'в docs/tools.md есть раздел «Флоу карточки»')
  const rows = new Map()
  for (let index = start + 1; index < lines.length && !/^## /.test(lines[index]); index += 1) {
    const match = /^\|\s*`([a-z]+)`\s*\|([^|]*)\|/.exec(lines[index])
    if (!match) continue
    // «(In Progress)» - пояснение колонки, не этап: скобки из цепочки убираются.
    const chain = match[2].replace(/\([^)]*\)/g, '')
    rows.set(match[1], [...chain.matchAll(/[a-z][a-z0-9_]*/g)].map((token) => token[0]))
  }
  return rows
}

test('docs/tools.md: таблица флоу совпадает с пресетами движка', async () => {
  const rows = parseFlowPresetTable(await readFile(DOCS, 'utf8'))
  assert.deepEqual([...rows.keys()].sort(), [...PRESET_NAMES].sort(), 'пресеты в доке = пресеты движка')
  for (const name of PRESET_NAMES) {
    // Этапы пресета - в порядке колонок доски (§6.2): так цепочку читает оркестратор.
    const chain = Object.values(preset(name).stages)
      .sort((left, right) => SEMANTIC_COLUMN_IDS.indexOf(left.column) - SEMANTIC_COLUMN_IDS.indexOf(right.column))
      .map((stage) => stage.id)
    assert.deepEqual(rows.get(name), chain, name + ': цепочка этапов в доке = цепочка пресета')
  }
})

