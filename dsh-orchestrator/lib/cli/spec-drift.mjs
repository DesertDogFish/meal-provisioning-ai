#!/usr/bin/env node
// Сверка спеки с кодом: O.1 DDL -> schema.sql, O.2 -> event-registry.mjs, §6.6/O.6 -> settings.mjs.
// Только читает: спеку и код НЕ правит. Единственная запись - отчёт с --write (docs/spec-drift.md).
//
//   node scripts/spec-drift.mjs              дрейф в консоль (совпадающие элементы скрыты)
//   node scripts/spec-drift.mjs --all        все элементы, включая совпадающие
//   node scripts/spec-drift.mjs --json       машиночитаемый отчёт
//   node scripts/spec-drift.mjs --write [путь]  отчёт в docs/spec-drift.md (или путь)
//   node scripts/spec-drift.mjs --check [--json]  exit 1, если отчёт устарел (не совпадает с генератором)
//   node scripts/spec-drift.mjs --strict     exit 1, если есть расхождения
//
// Каждая строка отчёта: элемент | спека | код | статус. Источник формы таблиц - schema.sql; O.1
// ссылается на него (режим ссылки, k5886) или несёт устаревший sql-блок (сверяется построчно).
// Реестр событий (O.2) остаётся в спеке; рекомендация «чинить кодом или спекой» - эвристика для владельца.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Каталоги ядра: пакет dsh-orchestrator - источник правды, scripts/lib/store - legacy-реэкспорты (k5672). */
const STORE_DIRS = Object.freeze(['dsh-orchestrator/lib/store', 'scripts/lib/store']);

/** Файлы ядра, которые читаются из STORE_DIRS. */
const STORE_FILES = Object.freeze({
  schema: 'schema.sql',
  registry: 'event-registry.mjs',
  settings: 'settings.mjs',
  db: 'db.mjs',
});

export const DEFAULT_PATHS = Object.freeze({
  spec: 'tasks/orchestrator-plugin-epic.md',
  backup: 'scripts/lib/backup.mjs',
  report: 'docs/spec-drift.md',
});

/** Путь файла ядра: сначала пакет, затем legacy-каталог; иначе ошибка со всеми проверенными путями. */
export function resolveStoreFile(name, dirs = STORE_DIRS, root = process.cwd()) {
  const tried = dirs.map((dir) => path.join(dir, name));
  const found = tried.find((candidate) => fs.existsSync(path.resolve(root, candidate)));
  if (!found) throw new Error('spec-drift: файл ядра ' + name + ' не найден; проверены пути: ' + tried.join(', '));
  return found;
}

export const STATUS = Object.freeze({
  match: 'совпадает',
  mismatch: 'расхождение',
  missingCode: 'нет в коде',
  missingSpec: 'нет в спеке',
  nonO2: 'вне O.2',
  nonO6: 'вне O.6',
});

const MIB = 1024 * 1024;
const DRIFT = new Set([STATUS.mismatch, STATUS.missingCode, STATUS.missingSpec, STATUS.nonO2, STATUS.nonO6]);

const row = (section, element, spec, code, status, fix = '', why = '') => ({ section, element, spec, code, status, fix, why });

/* ---------- общие разборщики текста ---------- */

/** Разбиение по разделителю верхнего уровня: скобки, кавычки и вложенность не рвут. */
export function splitTopLevel(text, separator = ',') {
  const parts = [];
  let current = '';
  let depth = 0;
  let quote = null;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quote) {
      current += char;
      if (char === '\\') { current += text[i + 1] ?? ''; i += 1; continue; }
      if (char === quote) quote = null;
      continue;
    }
    if (char === "'" || char === '"' || char === String.fromCharCode(96)) { quote = char; current += char; continue; }
    if ('([{'.includes(char)) depth += 1;
    if (')]}'.includes(char)) depth -= 1;
    if (depth === 0 && text.startsWith(separator, i)) { parts.push(current.trim()); current = ''; i += separator.length - 1; continue; }
    current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/** Группа от открывающей скобки: текст внутри и индекс закрывающей. */
function readGroup(text, open) {
  let depth = 0;
  let quote = null;
  for (let i = open; i < text.length; i += 1) {
    const char = text[i];
    if (quote) {
      if (char === '\\') { i += 1; continue; }
      if (char === quote) quote = null;
      continue;
    }
    if (char === "'" || char === '"' || char === String.fromCharCode(96)) { quote = char; continue; }
    if (char === '(') depth += 1;
    else if (char === ')') {
      depth -= 1;
      if (depth === 0) return { inner: text.slice(open + 1, i), end: i };
    }
  }
  return { inner: text.slice(open + 1), end: text.length };
}

/** Строка Markdown-таблицы: экранированный \| остаётся частью ячейки. */
export function splitTableRow(line) {
  const cells = [];
  let current = '';
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '\\' && line[i + 1] === '|') { current += '|'; i += 1; continue; }
    if (char === '|') { cells.push(current); current = ''; continue; }
    current += char;
  }
  cells.push(current);
  return cells.slice(1, -1).map((cell) => cell.trim());
}

/** Секция спеки: строки от заголовка ## <title> до следующего ##. */
function specSection(text, title) {
  const lines = text.split(/\r?\n/);
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- title - константа секции спеки; спецсимволы экранируют вызывающие (O\.1), не пользовательский ввод
  const start = lines.findIndex((line) => new RegExp('^## ' + title + '(?:\\s|$)').test(line));
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^## /.test(lines[i])) { end = i; break; }
  }
  return { lines: lines.slice(start, end), start, all: lines };
}

/* ---------- O.1: DDL спеки и schema.sql ---------- */

const normalizeType = (value) => String(value ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
const normalizeDefault = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const parseSqlList = (values) => splitTopLevel(values, ',').map((item) => item.trim().replace(/^'|'$/g, '')).filter(Boolean);

/**
 * DDL -> { tables: Map(имя -> Map(колонка -> {type, notNull, defaultValue, enumValues})), indexes: Map }.
 * Форма колонки сравнивается по имени, а не по порядку объявления.
 */
export function parseSchemaSql(text) {
  const sql = String(text ?? '').replace(/--[^\n]*/g, '');
  const tables = new Map();
  const indexes = new Map();
  for (const match of sql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z_]\w*)\s*\(/gi)) {
    const { inner } = readGroup(sql, match.index + match[0].length - 1);
    const columns = new Map();
    const tableChecks = [];
    for (const part of splitTopLevel(inner)) {
      const def = part.trim();
      if (!def) continue;
      if (/^(CONSTRAINT|PRIMARY\s+KEY|UNIQUE|CHECK|FOREIGN\s+KEY)\b/i.test(def)) {
        if (/^CHECK\b/i.test(def)) tableChecks.push(def);
        continue;
      }
      const head = /^([A-Za-z_]\w*)\s+([A-Za-z]+(?:\s*\([^)]*\))?)/.exec(def);
      if (!head) continue;
      const rest = def.slice(head[0].length);
      const defaultValue = /\bDEFAULT\s+('(?:[^']|'')*'|\([^)]*\)|[^\s,]+(?:\s*\([^)]*\))?)/i.exec(rest);
      const column = {
        name: head[1],
        type: normalizeType(head[2]),
        notNull: /\bNOT\s+NULL\b/i.test(rest),
        defaultValue: defaultValue ? normalizeDefault(defaultValue[1]) : null,
        enumValues: null,
      };
      const check = /CHECK\s*\(/i.exec(rest);
      if (check) {
        const inMatch = /\bIN\s*\(([^)]*)\)/i.exec(readGroup(rest, check.index + check[0].length - 1).inner);
        if (inMatch) column.enumValues = parseSqlList(inMatch[1]);
      }
      columns.set(column.name, column);
    }
    // CHECK на уровне таблицы (CHECK (status IN (...))) - тот же факт, что inline.
    for (const check of tableChecks) {
      const inMatch = /([A-Za-z_]\w*)\s+IN\s*\(([^)]*)\)/i.exec(check);
      if (inMatch && columns.has(inMatch[1])) columns.get(inMatch[1]).enumValues = parseSqlList(inMatch[2]);
    }
    tables.set(match[1], columns);
  }
  for (const match of sql.matchAll(/CREATE\s+(UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z_]\w*)\s+ON\s+([A-Za-z_]\w*)/gi)) {
    indexes.set(match[2], { unique: Boolean(match[1]), table: match[3] });
  }
  return { tables, indexes };
}

/**
 * O.1 из спеки: версия схемы и источник DDL. Два режима:
 * - sql-фенс (```sql ... ```) - legacy-дубль DDL, сверяется построчно с schema.sql;
 * - без фенса - ссылка на schema.sql (k5886): reference - путь файла-источника формы таблиц.
 */
export function extractO1(specText) {
  const section = specSection(specText, 'O\\.1');
  if (!section) return { found: false, userVersion: null, ddl: '', reference: '' };
  const lines = section.lines;
  const start = lines.findIndex((line) => /^```sql\b/.test(line.trim()));
  let ddl = '';
  if (start >= 0) {
    const end = lines.findIndex((line, index) => index > start && /^```/.test(line.trim()));
    ddl = lines.slice(start + 1, end < 0 ? lines.length : end).join('\n');
  }
  const body = lines.join('\n');
  const version = /PRAGMA\s+user_version\s*=\s*(\d+)/i.exec(ddl || body)
    ?? /SCHEMA_VERSION\s*=\s*(\d+)/i.exec(body);
  const refMatch = /`([^`]*schema\.sql)`/.exec(body);
  return {
    found: true,
    userVersion: version ? Number(version[1]) : null,
    ddl,
    reference: start >= 0 ? '' : (refMatch ? refMatch[1] : ''),
  };
}

const describeColumn = (column) => {
  if (!column) return '—';
  const pieces = [column.type];
  if (column.notNull) pieces.push('NOT NULL');
  if (column.defaultValue !== null) pieces.push('DEFAULT ' + column.defaultValue);
  if (column.enumValues) pieces.push('CHECK IN (' + column.enumValues.join(',') + ')');
  return pieces.join(' ');
};

const sameList = (left, right) => {
  if (!left || !right) return left === right;
  return left.length === right.length && left.every((item, index) => item === right[index]);
};

/**
 * O.1 DDL против schema.sql: таблицы, колонки, типы, NOT NULL, DEFAULT, CHECK IN, индексы, user_version.
 * Режим ссылки (specReference без sql-блока, k5886): одна строка «источник DDL» сверяет путь ссылки
 * с путём schema.sql, построчная сверка DDL не ведётся - дубля в спеке нет.
 */
export function compareDdl({ specDdl, codeDdl, specUserVersion = null, codeSchemaVersion = null, specReference = '', codeSchemaPath = '' }) {
  const spec = parseSchemaSql(specDdl);
  const code = parseSchemaSql(codeDdl);
  const rows = [];
  const normalizePath = (value) => String(value ?? '').replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
  if (!String(specDdl ?? '').trim() && specReference) {
    const expected = codeSchemaPath || 'schema.sql';
    const sameRef = normalizePath(specReference) === normalizePath(expected);
    rows.push(row('O.1 DDL', 'источник DDL', displayPath(specReference), displayPath(expected),
      sameRef ? STATUS.match : STATUS.mismatch,
      sameRef ? '' : 'спека',
      sameRef ? '' : 'O.1 ссылается на другой файл схемы: источник формы таблиц - schema.sql'));
  }
  if (specUserVersion !== null || codeSchemaVersion !== null) {
    const same = specUserVersion === codeSchemaVersion;
    rows.push(row('O.1 DDL', 'PRAGMA user_version',
      specUserVersion === null ? '—' : String(specUserVersion),
      codeSchemaVersion === null ? '—' : String(codeSchemaVersion),
      same ? STATUS.match : STATUS.mismatch,
      'спека',
      same ? '' : 'O.1 описывает одну версию, код уже мигрировал дальше: O.1 обновляет владелец'));
  }
  if (!String(specDdl ?? '').trim() && specReference) return rows;
  for (const table of [...new Set([...spec.tables.keys(), ...code.tables.keys()])]) {
    const specTable = spec.tables.get(table);
    const codeTable = code.tables.get(table);
    if (!specTable) { rows.push(row('O.1 DDL', 'таблица ' + table, '—', codeTable.size + ' колонок', STATUS.missingSpec, 'спека', 'таблицы нет в O.1: дописать в спеку или убрать из кода')); continue; }
    if (!codeTable) { rows.push(row('O.1 DDL', 'таблица ' + table, specTable.size + ' колонок', '—', STATUS.missingCode, 'код', 'таблица O.1 не создана в schema.sql')); continue; }
    for (const column of [...new Set([...specTable.keys(), ...codeTable.keys()])]) {
      const specColumn = specTable.get(column);
      const codeColumn = codeTable.get(column);
      const element = table + '.' + column;
      if (!specColumn) { rows.push(row('O.1 DDL', element, '—', describeColumn(codeColumn), STATUS.missingSpec, 'спека', 'колонки нет в O.1')); continue; }
      if (!codeColumn) { rows.push(row('O.1 DDL', element, describeColumn(specColumn), '—', STATUS.missingCode, 'код', 'колонки O.1 нет в schema.sql')); continue; }
      const specText = describeColumn(specColumn);
      const codeText = describeColumn(codeColumn);
      const problems = [];
      if (specColumn.type !== codeColumn.type) problems.push('тип ' + specColumn.type + ' -> ' + codeColumn.type);
      if (specColumn.notNull !== codeColumn.notNull) problems.push('NOT NULL ' + specColumn.notNull + ' -> ' + codeColumn.notNull);
      if (specColumn.defaultValue !== codeColumn.defaultValue) problems.push('DEFAULT ' + specColumn.defaultValue + ' -> ' + codeColumn.defaultValue);
      if (!sameList(specColumn.enumValues, codeColumn.enumValues)) problems.push('CHECK IN ' + (specColumn.enumValues ?? []).join(',') + ' -> ' + (codeColumn.enumValues ?? []).join(','));
      let status = STATUS.match;
      let fix = '';
      let why = '';
      if (problems.length) {
        status = STATUS.mismatch;
        const enumOnly = problems.length === 1 && problems[0].startsWith('CHECK IN');
        if (enumOnly && codeColumn.enumValues && specColumn.enumValues && codeColumn.enumValues.length > specColumn.enumValues.length) {
          fix = 'спека';
          why = 'код различает больше состояний, чем O.1: CHECK шире - спеку дополняет владелец';
        } else if (specColumn.notNull && !codeColumn.notNull) {
          fix = 'код';
          why = 'schema.sql ослабил NOT NULL из O.1 (waiver в шапке schema.sql - без срока: либо починить код, либо оформить waiver)';
        } else {
          fix = 'код';
          why = 'O.1 - единственный источник формы таблиц (§6.1), расхождение = баг кода';
        }
      }
      rows.push(row('O.1 DDL', element, specText, codeText, status, fix, why));
    }
  }
  for (const index of [...new Set([...spec.indexes.keys(), ...code.indexes.keys()])]) {
    const specIndex = spec.indexes.get(index);
    const codeIndex = code.indexes.get(index);
    const text = (value) => (value ? (value.unique ? 'UNIQUE INDEX' : 'INDEX') + ' ON ' + value.table : '—');
    if (!specIndex) rows.push(row('O.1 DDL', 'индекс ' + index, '—', text(codeIndex), STATUS.missingSpec, 'спека', 'индекса нет в O.1'));
    else if (!codeIndex) rows.push(row('O.1 DDL', 'индекс ' + index, text(specIndex), '—', STATUS.missingCode, 'код', 'индекса O.1 нет в schema.sql'));
    else rows.push(row('O.1 DDL', 'индекс ' + index, text(specIndex), text(codeIndex),
      specIndex.unique === codeIndex.unique && specIndex.table === codeIndex.table ? STATUS.match : STATUS.mismatch,
      specIndex.unique === codeIndex.unique ? '' : 'код', specIndex.unique === codeIndex.unique ? '' : 'уникальность индекса расходится с O.1'));
  }
  return rows;
}

/* ---------- O.2: таблица событий спеки и реестр ---------- */

/** Поля ячейки O.2: "agent, readAck?: string[]" -> [{name, required}]. */
function parseO2Fields(cell) {
  if (!cell || cell === '—' || cell === '-') return [];
  const fields = [];
  for (const token of splitTopLevel(cell, ',')) {
    const cleaned = token.replace(/\s*\([^)]*\)\s*$/, '').trim();
    const match = /^([^?:]+?)(\?)?(?:\s*:\s*(.*))?$/.exec(cleaned);
    if (!match) continue;
    const names = match[1].split('/').map((part) => part.trim()).filter(Boolean);
    const stem = names[0].replace(/[A-Z][a-z]*$/, '');
    for (const [index, name] of names.entries()) {
      const expanded = index > 0 && /^[A-Z][a-z]*$/.test(name) ? stem + name : name;
      fields.push({ name: expanded, required: !match[2] });
    }
  }
  return fields;
}

/** Таблица O.2 спеки: kind -> { fields: Map(имя -> required), cardId: строка колонки card_id }. */
export function extractO2(specText) {
  const section = specSection(specText, 'O\\.2');
  const entries = new Map();
  if (!section) return entries;
  let inTable = false;
  for (const line of section.lines) {
    if (!inTable) { if (/^\|\s*kind\s*\|/.test(line)) inTable = true; continue; }
    if (!line.startsWith('|')) break;
    if (/^\|[\s-]+\|/.test(line)) continue;
    const cells = splitTableRow(line);
    if (cells.length < 2) continue;
    const fields = new Map(parseO2Fields(cells[1]).map((field) => [field.name, field.required]));
    for (const kind of cells[0].split('/').map((part) => part.trim()).filter(Boolean)) {
      entries.set(kind, { fields, cardId: cells[2] ?? '' });
    }
  }
  return entries;
}

/** Намерение спеки по card_id; null - спека сама неоднозначна («да/null», «релиз: null или карта»). */
export function cardRequirementFromSpec(cell) {
  const text = String(cell ?? '').trim().toLowerCase();
  if (!text) return null;
  if (/^null\b/.test(text)) return false;
  if (/^да\b/.test(text) && !text.includes('null')) return true;
  return null;
}

/** O.2 против event-registry.mjs: виды, обязательные поля, card_id, виды вне O.2 с причиной. */
export function compareEvents({ specEvents, registry, nonO2 = {} }) {
  const rows = [];
  const codeKinds = Object.keys(registry);
  for (const [kind, spec] of specEvents) {
    const code = registry[kind];
    if (!code) {
      rows.push(row('O.2 события', kind, 'вид O.2 (' + spec.fields.size + ' полей)', '—', STATUS.missingCode, 'код', 'O.2 - закрытый реестр: вид обязан быть в реестре и валидаторе'));
      continue;
    }
    const specCard = cardRequirementFromSpec(spec.cardId);
    const cardMismatch = specCard !== null && specCard !== code.cardRequired;
    const fieldNames = new Set([...spec.fields.keys(), ...Object.keys(code.fields)]);
    const fieldProblems = [];
    for (const field of fieldNames) {
      const specRequired = spec.fields.get(field);
      const codeField = code.fields[field];
      if (specRequired === undefined && codeField) { if (codeField.required) fieldProblems.push(field + ': обязательное поле вне O.2'); continue; }
      if (!codeField) { fieldProblems.push(field + ': нет в реестре'); continue; }
      if (specRequired !== codeField.required) fieldProblems.push(field + ': required ' + specRequired + ' -> ' + codeField.required);
    }
    const status = cardMismatch || fieldProblems.length ? STATUS.mismatch : STATUS.match;
    rows.push(row('O.2 события', kind,
      'вид, card_id: ' + (spec.cardId || '—') + ', полей ' + spec.fields.size,
      'вид, card_id: ' + Boolean(code.cardRequired) + ', полей ' + Object.keys(code.fields).length,
      status,
      status === STATUS.match ? '' : 'код',
      status === STATUS.match ? '' : [cardMismatch ? 'card_id ' + specCard + ' -> ' + code.cardRequired : '', ...fieldProblems].filter(Boolean).join('; ')));
  }
  for (const kind of [...new Set([...codeKinds, ...Object.keys(nonO2)])]) {
    if (specEvents.has(kind)) continue;
    const known = nonO2[kind];
    if (known) {
      rows.push(row('O.2 события', kind, '—', 'вид с причиной: ' + known.reason, STATUS.nonO2, 'спека', 'вид уже живёт в коде с причиной: дописать в O.2 или убрать писателя'));
    } else {
      rows.push(row('O.2 события', kind, '—', 'вид есть в реестре', STATUS.missingSpec, 'спека', 'новый kind добавляется только записью в O.2 + тестом валидатора'));
    }
  }
  return rows;
}

/* ---------- §6.6 / O.6: настройки ---------- */

/** Ключи ячейки O.6: "storage.eventsDays / measurementDays" -> [storage.eventsDays, storage.measurementDays]. */
export function expandSettingKeys(cell) {
  const keys = [];
  let prefix = '';
  for (const part of splitTopLevel(cell, '/')) {
    const key = part.trim().replace(/\[\]$/, '');
    if (!key) continue;
    if (key.includes('.')) { keys.push(key); prefix = key.slice(0, key.lastIndexOf('.')); } else keys.push(prefix ? prefix + '.' + key : key);
  }
  return keys;
}

/** O.6 спеки: key -> { typeText, defaultText } (тип разложен по ключам составной строки, если можно). */
export function extractO6(specText) {
  const section = specSection(specText, 'O\\.6');
  const settings = new Map();
  if (!section) return settings;
  let inTable = false;
  for (const line of section.lines) {
    if (!inTable) { if (/^\|\s*Ключ\s*\|/.test(line)) inTable = true; continue; }
    if (!line.startsWith('|')) break;
    if (/^\|[\s-]+\|/.test(line)) continue;
    const cells = splitTableRow(line);
    if (cells.length < 2) continue;
    const keys = expandSettingKeys(cells[0]);
    const typeParts = splitTopLevel(cells[1], '/');
    const defaultParts = splitTopLevel(cells[2] ?? '', '/');
    keys.forEach((key, index) => {
      settings.set(key, {
        typeText: typeParts.length === keys.length ? typeParts[index] : cells[1],
        defaultText: defaultParts.length === keys.length ? defaultParts[index] : (cells[2] ?? ''),
      });
    });
  }
  return settings;
}

/** §6.6: числа хранения из прозы (null - число не найдено). */
export function extractStorageSpec(specText) {
  const section = specSection(specText, '6\\.6');
  if (!section) return {};
  const text = section.lines.join('\n');
  const pick = (re) => { const match = re.exec(text); return match ? Number(match[1]) : null; };
  const gib = pick(/хранилища\s+(\d+)\s*ГБ/i);
  return {
    maxBytes: gib === null ? null : gib * 1024 * MIB,
    warnBytes: (() => { const mb = pick(/warn\s*≥\s*(\d+)\s*МБ/i); return mb === null ? null : mb * MIB; })(),
    pruneTriggerBytes: (() => { const mb = pick(/prune\s+триггерится\s*≥\s*(\d+)\s*МБ/i); return mb === null ? null : mb * MIB; })(),
    pruneTargetBytes: (() => { const mb = pick(/цель\s+prune[^.]*?≤\s*(\d+)\s*МБ/i); return mb === null ? null : mb * MIB; })(),
    eventsDays: pick(/events\s+(\d+)\s+дней/i),
    measurementDays: pick(/measurements\s+(\d+)\s+дней/i),
    backupKeep: pick(/храним\s+(\d+)\s+копий/i),
  };
}

/** Сводка схемы настройки для таблицы отчёта. */
export function summarizeSettingSchema(schema) {
  if (!schema) return '—';
  switch (schema.kind) {
    case 'integer': return 'int ' + schema.min + '..' + (schema.max >= Number.MAX_SAFE_INTEGER ? '∞' : schema.max);
    case 'number': return 'число ' + schema.min + '..' + schema.max;
    case 'boolean': return 'bool';
    case 'enum': return 'enum ' + schema.values.join('|');
    case 'string': return schema.nonEmpty === false ? 'строка' : 'непустая строка';
    case 'array': return 'массив';
    case 'object': return 'объект';
    case 'tokenHash': return 'sha256-хэш';
    case 'isoDate': return 'ISO-дата';
    default: return String(schema.kind ?? '?');
  }
}

/** Тип из текста O.6 -> {kind, min, max, values} для сравнения со схемой кода. */
export function classifySpecType(typeText) {
  const text = String(typeText ?? '').trim();
  const lower = text.toLowerCase();
  if (/^bool(?:\s|$)/i.test(lower)) return { kind: 'boolean' };
  if (/\[\]/.test(text) || /^массив(?:\s|$)/i.test(lower)) return { kind: 'array' };
  if (/^объект(?:\s|$)/i.test(lower)) return { kind: 'object' };
  if (/^непустая строка(?:\s|$)/i.test(lower)) return { kind: 'string', nonEmpty: true };
  if (/^строка(?:\s|$)/i.test(lower)) return { kind: 'string', nonEmpty: false };
  if (/^структура(?:\s|$)/i.test(lower)) return { kind: 'array' };
  const bareRange = /^(\d+)\.\.(\d+)\s*(?:,|$)/.exec(text);
  if (bareRange) return { kind: 'integer', min: Number(bareRange[1]), max: Number(bareRange[2]) };
  const intRange = /int\s+(\d+)\.\.(\d+)/i.exec(text);
  if (intRange) return { kind: 'integer', min: Number(intRange[1]), max: Number(intRange[2]) };
  const intMin = /int\s*≥\s*(\d+)/i.exec(text);
  if (intMin) return { kind: 'integer', min: Number(intMin[1]), max: Number.MAX_SAFE_INTEGER };
  const numberRange = /число\s+(\d+(?:\.\d+)?)\.\.(\d+(?:\.\d+)?)/i.exec(text);
  if (numberRange) return { kind: 'number', min: Number(numberRange[1]), max: Number(numberRange[2]) };
  if (/\|/.test(text) && !/\[/.test(text.split('|')[0])) {
    const values = text.replace(/\([^)]*\)/g, '').split('|').map((value) => value.trim()).filter((value) => /^[A-Za-z0-9_.-]+$/.test(value));
    if (values.length > 1) return { kind: 'enum', values };
  }
  return { kind: 'unknown', raw: text };
}

const sameValues = (left, right) => left.length === right.length && left.every((value) => right.includes(value));

/** O.6 против реестра settings.mjs: наличие ключа, тип, диапазон, enum. */
export function compareSettings({ specSettings, schemaFor }) {
  const rows = [];
  for (const [key, spec] of specSettings) {
    const schema = schemaFor(key);
    const specType = classifySpecType(spec.typeText);
    if (!schema) {
      rows.push(row('§6.6 / O.6 настройки', key, spec.typeText, '—', STATUS.missingCode, 'код', 'ключ O.6 не принимается реестром settings'));
      continue;
    }
    const codeText = summarizeSettingSchema(schema);
    let status = STATUS.match;
    let what = '';
    if (specType.kind !== 'unknown') {
      if (specType.kind !== schema.kind) { status = STATUS.mismatch; what = 'тип ' + specType.kind + ' -> ' + schema.kind; }
      else if (specType.kind === 'integer' && (specType.min !== schema.min || specType.max !== schema.max)) {
        status = STATUS.mismatch; what = 'диапазон ' + specType.min + '..' + specType.max + ' -> ' + schema.min + '..' + schema.max;
      } else if (specType.kind === 'number' && (specType.min !== schema.min || specType.max !== schema.max)) {
        status = STATUS.mismatch; what = 'диапазон ' + specType.min + '..' + specType.max + ' -> ' + schema.min + '..' + schema.max;
      } else if (specType.kind === 'enum' && !sameValues(specType.values, schema.values)) {
        status = STATUS.mismatch; what = 'enum ' + specType.values.join('|') + ' -> ' + schema.values.join('|');
      }
    }
    let fix = '';
    let why = '';
    if (status === STATUS.mismatch) {
      const numeric = schema.kind === 'integer' && specType.kind === 'integer';
      const codeWider = numeric && schema.min <= specType.min && schema.max >= specType.max && (schema.min < specType.min || schema.max > specType.max);
      const codeNarrower = numeric && (schema.min > specType.min || schema.max < specType.max);
      if (codeWider && !codeNarrower) { fix = 'спека'; why = 'код принимает шире O.6: либо дописать диапазон в спеку, либо сузить код'; }
      else if (codeNarrower && !codeWider) { fix = 'код'; why = 'код отклоняет значения, допустимые O.6: чинить код'; }
      else if (codeWider && codeNarrower) { fix = 'владелец'; why = 'диапазоны пересекаются частично: код шире снизу и уже сверху - решает владелец'; }
      else { fix = 'код'; why = 'тип или набор значений разошёлся с O.6: чинить код'; }
    }
    rows.push(row('§6.6 / O.6 настройки', key, spec.typeText, codeText, status, fix, what || why));
  }
  return rows;
}

/** Ключи реестра кода вне O.6: O.6 - фрагмент, поэтому это информация, а не приговор. */
export function extraSettingRows({ codeKeys, specSettings }) {
  return codeKeys.filter((key) => !specSettings.has(key)).map((key) =>
    row('§6.6 / O.6 настройки', key, '—', 'есть в реестре', STATUS.nonO6, 'спека', 'O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку'));
}

/** Числа §6.6 против дефолтов кода (DEFAULT_STORAGE_LIMITS, BACKUP_KEEP). */
export function compareStorage({ specStorage, codeStorage }) {
  const rows = [];
  const pairs = [
    ['storage.maxDbBytes (жёсткий лимит)', 'maxBytes', (value) => value + ' МБ'],
    ['warn-порог', 'warnBytes', (value) => value + ' МБ'],
    ['prune-триггер', 'pruneTriggerBytes', (value) => value + ' МБ'],
    ['цель prune', 'pruneTargetBytes', (value) => value + ' МБ'],
    ['storage.eventsDays', 'eventsDays', (value) => value + ' дней'],
    ['storage.measurementDays', 'measurementDays', (value) => value + ' дней'],
    ['окно backup-копий', 'backupKeep', (value) => value + ' копий'],
  ];
  for (const [element, key, show] of pairs) {
    const specValue = specStorage[key];
    const codeValue = codeStorage[key];
    if (specValue === null || specValue === undefined) continue;
    if (codeValue === null || codeValue === undefined) {
      rows.push(row('§6.6 / O.6 настройки', '§6.6 ' + element, show(specValue), '—', STATUS.missingCode, 'код', 'число §6.6 не закреплено в коде ни константой, ни настройкой'));
      continue;
    }
    const same = specValue === codeValue;
    rows.push(row('§6.6 / O.6 настройки', '§6.6 ' + element, show(specValue), show(codeValue), same ? STATUS.match : STATUS.mismatch, same ? '' : 'владелец', same ? '' : 'числа §6.6 утверждает владелец: свести спеку и код к одному числу'));
  }
  return rows;
}

/** DEFAULT_STORAGE_LIMITS из backup.mjs и BACKUP_KEEP из db.mjs без импорта кода. */
export function parseStorageCode({ backupText = '', dbText = '' }) {
  const block = /DEFAULT_STORAGE_LIMITS\s*=\s*Object\.freeze\(\{([\s\S]*?)\}\)/.exec(backupText);
  const values = {};
  if (block) {
    for (const match of block[1].matchAll(/(\w+)\s*:\s*([^,\n]+)/g)) values[match[1]] = evalByteExpr(match[2]);
  }
  const keep = /BACKUP_KEEP\s*=\s*(\d+)/.exec(dbText);
  return {
    maxBytes: values.maxBytes ?? null,
    warnBytes: values.warnBytes ?? null,
    pruneTriggerBytes: values.pruneTriggerBytes ?? null,
    pruneTargetBytes: values.pruneTargetBytes ?? null,
    eventsDays: values.eventsDays ?? null,
    measurementDays: values.measurementDays ?? null,
    backupKeep: keep ? Number(keep[1]) : (values.backupKeep ?? null),
  };
}

/** Числовое выражение константы: "1024 * MIB", "7" (без eval). */
function evalByteExpr(expression) {
  let value = 1;
  for (const part of String(expression).trim().split('*').map((item) => item.trim())) {
    if (part === 'MIB') value *= MIB;
    else if (part === 'KIB') value *= 1024;
    else if (/^\d+$/.test(part)) value *= Number(part);
    else return null;
  }
  return value;
}

/* ---------- отчёт ---------- */

export function summarize(rows) {
  const byStatus = {};
  const bySection = {};
  for (const item of rows) {
    byStatus[item.status] = (byStatus[item.status] ?? 0) + 1;
    bySection[item.section] ??= { total: 0, drift: 0 };
    bySection[item.section].total += 1;
    if (DRIFT.has(item.status)) bySection[item.section].drift += 1;
  }
  return { total: rows.length, drift: rows.filter((item) => DRIFT.has(item.status)).length, byStatus, bySection };
}

/** Полный отчёт: строки всех трёх сверок и сводка. */
export function buildSpecDriftReport({ specText, schemaText, registry, nonO2 = {}, schemaFor, codeKeys = [], dbText = '', backupText = '', schemaPath = '' }) {
  const o1 = extractO1(specText);
  const version = /SCHEMA_VERSION\s*=\s*(\d+)/.exec(dbText);
  const rows = [
    ...compareDdl({
      specDdl: o1.ddl,
      codeDdl: schemaText,
      specUserVersion: o1.userVersion,
      codeSchemaVersion: version ? Number(version[1]) : null,
      specReference: o1.reference,
      codeSchemaPath: schemaPath,
    }),
    ...compareEvents({ specEvents: extractO2(specText), registry, nonO2 }),
    ...compareSettings({ specSettings: extractO6(specText), schemaFor }),
    ...extraSettingRows({ codeKeys, specSettings: extractO6(specText) }),
    ...compareStorage({ specStorage: extractStorageSpec(specText), codeStorage: parseStorageCode({ backupText, dbText }) }),
  ];
  return { rows, summary: summarize(rows) };
}

const cell = (value) => String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const table = (rows) => [
  '| элемент | спека | код | статус |',
  '|---|---|---|---|',
  ...rows.map((item) => '| ' + [item.element, item.spec, item.code, item.status].map(cell).join(' | ') + ' |'),
].join('\n');

const FIX_TITLES = Object.freeze({ код: 'Чинить кодом', спека: 'Чинить спекой', владелец: 'Решение владельца' });

/** Markdown-отчёт: дата, sha спеки, таблицы по секциям, рекомендации. */
export function renderMarkdownReport(report, { date, specPath, specSha, codePaths = [] }) {
  const out = [
    '# Расхождения спеки и кода (spec drift)',
    '',
    '- Дата: ' + date,
    '- Спека: ' + displayPath(specPath) + ' (sha256: ' + specSha + ')',
    '- Код: ' + codePaths.map(displayPath).join(', '),
    '- Сгенерировано: node scripts/spec-drift.mjs --write',
    '',
    'Сводка: элементов ' + report.summary.total + ', расхождений ' + report.summary.drift + '.',
    '',
  ];
  const sections = [...new Set(report.rows.map((item) => item.section))];
  for (const section of sections) {
    const rows = report.rows.filter((item) => item.section === section);
    out.push('## ' + section + ' (' + rows.filter((item) => DRIFT.has(item.status)).length + ' расхождений из ' + rows.length + ')', '', table(rows), '');
  }
  out.push('## Рекомендации', '');
  for (const [fix, title] of Object.entries(FIX_TITLES)) {
    const rows = report.rows.filter((item) => DRIFT.has(item.status) && item.fix === fix);
    out.push('### ' + title + ' (' + rows.length + ')', '');
    if (!rows.length) out.push('- нет', '');
    else {
      for (const item of rows) out.push('- ' + item.element + ' (' + item.section + '): ' + (item.why || item.status));
      out.push('');
    }
  }
  out.push('Рекомендация - эвристика: окончательное решение по каждому элементу за владельцем спеки.', '');
  return out.join('\n');
}

/* ---------- свежесть отчёта ---------- */

/**
 * Путь в отчёте: всегда прямые слэши. Отчёт один на Windows и Linux (CI), иначе сравнение
 * свежести падало бы на разделителе пути, а не на содержимом.
 */
export function displayPath(value) {
  return String(value ?? '').replace(/\\/g, '/');
}

/** Сравнимое содержимое отчёта: без строки даты (меняется ежедневно), с LF и без хвоста. */
export function comparableReport(text) {
  return String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/^- Дата: .*(?:\n|$)/m, '')
    .replace(/\n+$/, '');
}

/** Шапка отчёта для причины устаревания: sha спеки и сводка элементов/расхождений. */
export function reportMeta(text) {
  const source = String(text ?? '');
  const spec = /^- Спека: .*\(sha256: ([0-9a-f]{64})\)\s*$/m.exec(source);
  const summary = /^Сводка: элементов (\d+), расхождений (\d+)\.\s*$/m.exec(source);
  return {
    specSha: spec ? spec[1] : null,
    elements: summary ? Number(summary[1]) : null,
    drift: summary ? Number(summary[2]) : null,
  };
}

/** Первая различающаяся строка отчётов: по ней видно, что поменялось, когда шапка та же. */
function firstDifference(actualText, expectedText) {
  const actual = comparableReport(actualText).split('\n');
  const expected = comparableReport(expectedText).split('\n');
  for (let i = 0; i < Math.max(actual.length, expected.length); i += 1) {
    if ((actual[i] ?? '') !== (expected[i] ?? '')) {
      return { line: i + 1, actual: actual[i] ?? '', expected: expected[i] ?? '' };
    }
  }
  return null;
}

/**
 * Свежесть отчёта: текст совпадает с ожидаемым без строки даты.
 * Причина называется по шапке (sha спеки, элементов, расхождений): видно, что именно
 * поменялось, а не просто «устарел»; при той же шапке называется первая разница строк.
 */
export function reportFreshness({ reportText = '', expectedText = '', path: reportPath = DEFAULT_PATHS.report } = {}) {
  if (!String(reportText ?? '').trim()) {
    return { fresh: false, reason: 'отчёта нет: ' + reportPath + ' отсутствует или пуст' };
  }
  if (comparableReport(reportText) === comparableReport(expectedText)) {
    return { fresh: true, reason: 'совпадает с генератором' };
  }
  const actual = reportMeta(reportText);
  const expected = reportMeta(expectedText);
  const short = (sha) => (sha ? sha.slice(0, 12) + '…' : '—');
  const clip = (text) => (text.length > 80 ? text.slice(0, 79) + '…' : text);
  const parts = [];
  if (actual.specSha !== expected.specSha) parts.push('sha спеки ' + short(actual.specSha) + ' -> ' + short(expected.specSha));
  if (actual.elements !== expected.elements) parts.push('элементов ' + (actual.elements ?? '?') + ' -> ' + (expected.elements ?? '?'));
  if (actual.drift !== expected.drift) parts.push('расхождений ' + (actual.drift ?? '?') + ' -> ' + (expected.drift ?? '?'));
  if (!parts.length) {
    const diff = firstDifference(reportText, expectedText);
    parts.push(diff ? 'строка ' + diff.line + ': «' + clip(diff.actual) + '» -> «' + clip(diff.expected) + '»' : 'текст расходится');
  }
  return { fresh: false, reason: 'устарел: ' + parts.join(', ') };
}

/**
 * Отчёт по дереву проекта: те же файлы и сверки, что у CLI. root - каталог репозитория;
 * пути в отчёте остаются относительными, а чтение идёт от root - проверка не зависит от cwd.
 */
export async function buildProjectReport({ root = process.cwd(), paths = {} } = {}) {
  const rel = {};
  for (const name of ['spec', 'schema', 'registry', 'settings', 'db', 'backup']) {
    rel[name] = paths[name]
      ?? (STORE_FILES[name] ? resolveStoreFile(STORE_FILES[name], STORE_DIRS, root) : DEFAULT_PATHS[name]);
  }
  const at = (file) => path.resolve(root, file);
  const specText = fs.readFileSync(at(rel.spec), 'utf8');
  const schemaText = fs.readFileSync(at(rel.schema), 'utf8');
  const dbText = fs.existsSync(at(rel.db)) ? fs.readFileSync(at(rel.db), 'utf8') : '';
  const backupText = fs.existsSync(at(rel.backup)) ? fs.readFileSync(at(rel.backup), 'utf8') : '';
  const code = await loadCodeModules({ registryPath: at(rel.registry), settingsPath: at(rel.settings) });
  const settingsText = fs.readFileSync(at(rel.settings), 'utf8');
  const report = buildSpecDriftReport({
    specText, schemaText, registry: code.registry, nonO2: code.nonO2, schemaFor: code.schemaFor,
    codeKeys: listRegisteredSettingKeys(settingsText),
    dbText, backupText, schemaPath: rel.schema,
  });
  const meta = {
    date: new Date().toLocaleDateString('sv-SE'),
    specPath: rel.spec,
    specSha: crypto.createHash('sha256').update(specText, 'utf8').digest('hex'),
    codePaths: [rel.schema, rel.registry, rel.settings, ...(dbText ? [rel.db] : []), ...(backupText ? [rel.backup] : [])],
  };
  return { report, meta, markdown: renderMarkdownReport(report, meta), files: rel };
}

/**
 * Свежесть отчёта в дереве (--check): ожидаемый markdown генерируется в память и
 * сравнивается с файлом. Ничего не пишет: отчёт чинит только --write.
 */
export async function checkReportFreshness({ root = process.cwd(), reportPath } = {}) {
  const built = await buildProjectReport({ root });
  const target = path.resolve(root, reportPath ?? DEFAULT_PATHS.report);
  let reportText = '';
  try { reportText = fs.readFileSync(target, 'utf8'); } catch { reportText = ''; }
  const relPath = displayPath(path.relative(root, target));
  return {
    ...reportFreshness({ reportText, expectedText: built.markdown, path: relPath }),
    path: relPath,
    actual: reportMeta(reportText),
    expected: reportMeta(built.markdown),
  };
}

/* ---------- CLI ---------- */

function parseArgs(argv) {
  const options = { flags: new Set(), values: {} };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const name = arg.slice(2);
    const next = argv[i + 1];
    if (name === 'write' && next && !next.startsWith('--')) { options.values.write = next; i += 1; continue; }
    if (['spec', 'schema', 'registry', 'settings', 'db', 'backup', 'json', 'report'].includes(name) && next && !next.startsWith('--')) {
      options.values[name] = next; i += 1; continue;
    }
    options.flags.add(name);
  }
  return options;
}

async function loadCodeModules({ registryPath, settingsPath }) {
  const registryModule = await import(pathToFileURL(path.resolve(registryPath)).href);
  const settingsModule = await import(pathToFileURL(path.resolve(settingsPath)).href);
  return {
    registry: registryModule.O2_EVENT_REGISTRY ?? {},
    nonO2: registryModule.NON_O2_EVENT_KINDS ?? {},
    schemaFor: (key) => settingsModule.settingSchema(key),
  };
}

function printReport(report, { all = false } = {}) {
  for (const section of [...new Set(report.rows.map((item) => item.section))]) {
    const rows = report.rows.filter((item) => item.section === section);
    const drift = rows.filter((item) => DRIFT.has(item.status));
    console.log('=== ' + section + ': ' + drift.length + ' расхождений из ' + rows.length);
    console.log('| элемент | спека | код | статус |');
    console.log('|---|---|---|---|');
    for (const item of all ? rows : drift) {
      console.log('| ' + [item.element, item.spec, item.code, item.status].join(' | ') + ' |');
    }
  }
  console.log('');
  console.log('ИТОГО: элементов ' + report.summary.total + ', расхождений ' + report.summary.drift);
  for (const [status, count] of Object.entries(report.summary.byStatus)) console.log('  ' + status + ': ' + count);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.flags.has('check')) {
    const verdict = await checkReportFreshness({ reportPath: options.values.report });
    if (options.flags.has('json')) process.stdout.write(JSON.stringify(verdict) + '\n');
    else {
      console.log(verdict.path + ' — ' + verdict.reason);
      if (!verdict.fresh) console.log('перегенерируй: node scripts/spec-drift.mjs --write');
    }
    return verdict.fresh ? 0 : 1;
  }
  const built = await buildProjectReport({ paths: options.values });
  const report = built.report;
  if (options.flags.has('json')) {
    process.stdout.write(JSON.stringify(report) + '\n');
    return options.flags.has('strict') && report.summary.drift ? 1 : 0;
  }
  if (options.flags.has('write') || options.values.write) {
    const outPath = options.values.write ?? DEFAULT_PATHS.report;
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, built.markdown, 'utf8');
    console.log('отчёт: ' + outPath + ' (sha спеки ' + built.meta.specSha.slice(0, 12) + '…)');
  }
  printReport(report, { all: options.flags.has('all') });
  return options.flags.has('strict') && report.summary.drift ? 1 : 0;
}

/** Ключи реестра настроек: SETTING_SCHEMAS не экспортирован, берём литералы карты из текста. */
export function listRegisteredSettingKeys(settingsText) {
  const block = /SETTING_SCHEMAS\s*=\s*new Map\(\[([\s\S]*?)\]\)/.exec(settingsText);
  if (!block) return [];
  return [...block[1].matchAll(/^\s*\[\s*'([^']+)'\s*,/gm)].map((match) => match[1]);
}

function isMainModule() {
  const entry = process.argv[1];
  if (!entry) return false;
  const self = fileURLToPath(import.meta.url);
  const norm = (value) => (process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value));
  return norm(entry) === norm(self);
}

if (isMainModule()) {
  main().then((code) => process.exit(code)).catch((error) => { console.error(error.message); process.exit(1); });
}
