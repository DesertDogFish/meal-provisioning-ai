// k5082: payload-контракт O.2 для attachment_added в реестре событий store.
// k5125: tail - хвост журнала по курсору id с фильтрами и ограниченной страницей.
// k5229: comment_deleted в реестре O.2 и откат на card_updated, пока вид не заведён.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildPlan } from '../../../dsh-orchestrator/lib/cli/migrate-to-store.mjs';
import { createAttachmentTools } from '../../../dsh-orchestrator/lib/tools/attachments.mjs';
import { ENFORCED_KINDS, NON_O2_EVENT_KINDS, O2_EVENT_REGISTRY } from '../../../dsh-orchestrator/lib/store/event-registry.mjs';
import { EVENT_PAYLOADS, PAYLOAD_FIELD_TYPES, validateEventPayload } from '../../../dsh-orchestrator/lib/store/events.mjs';
import { openStore } from '../../../dsh-orchestrator/lib/store/index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const EPIC = path.join(ROOT, 'tasks', 'orchestrator-plugin-epic.md');

const PAYLOAD = Object.freeze({ attachmentId: 'att-1', name: 'photo.png', mime: 'image/png', size: 128 });

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'events-o2-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  store.cards.create({ id: 'k1', columnId: 'todo', title: 'карточка' });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe('реестр O.2: attachment_added', () => {
  it('тип есть: контракт - поля реального писателя, карточка обязательна', () => {
    expect(EVENT_PAYLOADS.attachment_added).toBeDefined();
    expect(EVENT_PAYLOADS.attachment_added.cardRequired).toBe(true);
    expect(Object.keys(EVENT_PAYLOADS.attachment_added.fields)).toEqual(['attachmentId', 'name', 'mime', 'size']);
    expect(Object.isFrozen(EVENT_PAYLOADS.attachment_added)).toBe(true);
  });

  it('без cardId событие отклоняется и не пишется', () => {
    expect(() => store.events.append({ kind: 'attachment_added', payload: PAYLOAD }))
      .toThrow(/attachment_added\.cardId/);
    expect(store.events.list({ kind: 'attachment_added' })).toEqual([]);
  });

  it('payload обязателен и полон: нет поля или мусор - отказ без записи', () => {
    expect(() => store.events.append({ kind: 'attachment_added', cardId: 'k1' }))
      .toThrow(/payload: нужен объект/);
    expect(() => store.events.append({ kind: 'attachment_added', cardId: 'k1', payload: {} }))
      .toThrow(/payload\.attachmentId: обязательное поле/);
    expect(() => store.events.append({ kind: 'attachment_added', cardId: 'k1', payload: { ...PAYLOAD, name: ' ' } }))
      .toThrow(/payload\.name/);
    expect(() => store.events.append({ kind: 'attachment_added', cardId: 'k1', payload: { ...PAYLOAD, size: '128' } }))
      .toThrow(/payload\.size/);
    expect(() => store.events.append({ kind: 'attachment_added', cardId: 'k1', payload: { ...PAYLOAD, size: 0 } }))
      .toThrow(/payload\.size/);
    expect(store.events.list({ kind: 'attachment_added' })).toEqual([]);
  });

  it('cardId - колонка события, payload читается обратно без потерь', () => {
    const event = store.events.append({ kind: 'attachment_added', cardId: 'k1', payload: PAYLOAD });
    expect(event).toMatchObject({ kind: 'attachment_added', cardId: 'k1', payload: PAYLOAD });
    expect(store.events.get(event.id).payload).toEqual(PAYLOAD);
  });

  it('мягкий вид пишется без обязательных полей O.2: живой журнал не ломается (исключения отчёта)', () => {
    // stage в O.2 требует payload.stage, но существующие писатели его не передают -
    // жёсткая проверка включается видом в ENFORCED_KINDS, а не по всей таблице сразу.
    expect(() => store.events.append({ kind: 'stage', rulesVersion: 'v1' })).not.toThrow();
    expect(() => store.events.append({ kind: 'card_created', cardId: 'k1', payload: { changes: { title: 'x' } } }))
      .not.toThrow();
  });

  it('реальный писатель card_attach проходит реестр своим payload', () => {
    const source = path.join(dir, 'photo.png');
    fs.writeFileSync(source, Buffer.alloc(128, 1));
    const added = createAttachmentTools({ store, root: dir }).attach({ id: 'k1', path: source });

    const [event] = store.events.list({ kind: 'attachment_added', cardId: 'k1' });
    expect(event.payload).toEqual({ attachmentId: added.id, name: 'photo.png', mime: 'image/png', size: 128 });
    expect(() => validateEventPayload(event.kind, event.payload, { cardId: event.cardId })).not.toThrow();
  });

  it('мигратор проходит: его события валидны, вложение он пишет через store, а не событием', () => {
    const boardFile = path.join(dir, '.dsh-kanban.json');
    fs.mkdirSync(path.join(dir, 'img'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'img', 'shot.png'), Buffer.alloc(10, 1));
    const board = {
      columns: [{ id: 'c1', title: 'Todo' }],
      cards: [{
        id: 'k1',
        columnId: 'c1',
        title: 'карточка',
        createdAt: '2026-12-18T00:00:00.000Z',
        images: [{ attachmentId: 'att-1', path: 'img/shot.png' }],
        comments: [{ id: 'm1', content: 'обязательный комментарий', createdAt: '2026-12-18T00:00:00.000Z' }],
      }],
    };

    const plan = buildPlan({ board, boardFile });
    expect(plan.attachments).toHaveLength(1);
    // Проверенный факт: мигратор вложений не событием, а строкой store (migrate-to-store.mjs, importAttachments).
    expect(plan.events.filter((event) => event.input.kind === 'attachment_added')).toEqual([]);
    expect(plan.events.length).toBeGreaterThan(0);
    for (const event of plan.events) {
      expect(() => validateEventPayload(event.input.kind, event.input.payload, { cardId: event.input.cardId }))
        .not.toThrow();
    }
  });
});

describe('реестр O.2: comment_deleted', () => {
  it('тип есть: payload - commentId, карточка обязательна', () => {
    expect(EVENT_PAYLOADS.comment_deleted).toBeDefined();
    expect(EVENT_PAYLOADS.comment_deleted.cardRequired).toBe(true);
    expect(Object.keys(EVENT_PAYLOADS.comment_deleted.fields)).toEqual(['commentId', 'author']);
    expect(Object.isFrozen(EVENT_PAYLOADS.comment_deleted)).toBe(true);
  });

  it('без cardId или commentId событие отклоняется и не пишется', () => {
    expect(() => store.events.append({ kind: 'comment_deleted', payload: { commentId: 'm1' } }))
      .toThrow(/comment_deleted\.cardId/);
    expect(() => store.events.append({ kind: 'comment_deleted', cardId: 'k1' }))
      .toThrow(/payload: нужен объект/);
    expect(() => store.events.append({ kind: 'comment_deleted', cardId: 'k1', payload: {} }))
      .toThrow(/comment_deleted\.payload\.commentId: обязательное поле/);
    expect(() => store.events.append({ kind: 'comment_deleted', cardId: 'k1', payload: { commentId: ' ' } }))
      .toThrow(/comment_deleted\.payload\.commentId: нужно непустая строка/);
    expect(store.events.list({ kind: 'comment_deleted' })).toEqual([]);
  });

  it('commentDeleted пишет comment_deleted с валидным payload; author необязателен', () => {
    const event = store.events.commentDeleted({
      cardId: 'k1', commentId: 'm1', author: 'subagent:lead', actor: 'lead', rulesVersion: '1',
    });
    expect(event).toMatchObject({
      kind: 'comment_deleted', cardId: 'k1', actor: 'lead', rulesVersion: '1',
      payload: { commentId: 'm1', author: 'subagent:lead' },
    });
    expect(() => validateEventPayload(event.kind, event.payload, { cardId: event.cardId })).not.toThrow();

    const withoutAuthor = store.events.commentDeleted({ cardId: 'k1', commentId: 'm2' });
    expect(withoutAuthor.payload).toEqual({ commentId: 'm2' });
    expect(store.events.list({ kind: 'comment_deleted' })).toHaveLength(2);
  });

  it('реестр вида не знает - откат на card_updated, а не падение', () => {
    const event = store.events.commentDeleted({ cardId: 'k1', commentId: 'm1', actor: 'lead' }, {});
    expect(event).toMatchObject({
      kind: 'card_updated', cardId: 'k1', payload: { changes: { commentDeleted: 'm1' } },
    });
    expect(store.events.list({ kind: 'comment_deleted' })).toEqual([]);
  });
});

describe('реестр O.2: journal_row_changed', () => {
  it('payload правки/удаления валиден, мусор и пропуск обязательного поля отклоняются', () => {
    const event = store.events.append({
      kind: 'journal_row_changed', actor: 'lead',
      payload: { journal: 'iterations', action: 'update', rowId: 3, iteration: '12', card: 'k1', changes: { note: { from: 'a', to: 'b' } } },
    });
    expect(event.payload.rowId).toBe(3);
    expect(store.events.get(event.id).payload.changes).toEqual({ note: { from: 'a', to: 'b' } });

    expect(() => store.events.append({ kind: 'journal_row_changed', payload: { journal: 'iterations', action: 'update' } }))
      .toThrow(/rowId: обязательное поле/);
    expect(() => store.events.append({ kind: 'journal_row_changed', payload: { journal: 'iterations', action: 'update', rowId: 0 } }))
      .toThrow(/rowId/);
    expect(() => store.events.append({ kind: 'journal_row_changed', payload: { journal: 'iterations', action: 'update', rowId: 1, changes: 'x' } }))
      .toThrow(/changes/);
    expect(store.events.list({ kind: 'journal_row_changed' })).toHaveLength(1);
  });
});

describe('tail: хвост журнала по курсору', () => {
  const append = (kind, extra = {}) => store.events.append({ kind, rulesVersion: 'v1', ...extra });

  it('пустой журнал: пустая страница и нулевой курсор', () => {
    expect(store.events.tail()).toEqual({ events: [], cursor: 0 });
  });

  it('порядок по id, а не по времени: ts может идти назад', () => {
    const late = append('started', { ts: '2026-01-03T00:00:00.000Z' });
    const early = append('done', { ts: '2026-01-01T00:00:00.000Z' });
    const middle = append('stage', { ts: '2026-01-02T00:00:00.000Z' });
    expect(store.events.tail().events.map((event) => event.id)).toEqual([late.id, early.id, middle.id]);
  });

  it('курсор: страницы без пропусков и повторов, пустая страница его не двигает', () => {
    const ids = Array.from({ length: 5 }, () => append('stage').id);
    const first = store.events.tail({ limit: 2 });
    expect(first.events.map((event) => event.id)).toEqual(ids.slice(0, 2));
    expect(first.events[0]).toMatchObject({ kind: 'stage', rulesVersion: 'v1' });
    expect(first.cursor).toBe(ids[1]);
    const second = store.events.tail({ since: first.cursor, limit: 2 });
    expect(second.events.map((event) => event.id)).toEqual(ids.slice(2, 4));
    const third = store.events.tail({ since: second.cursor, limit: 2 });
    expect(third.events.map((event) => event.id)).toEqual(ids.slice(4));
    expect(third.cursor).toBe(ids[4]);
    expect(store.events.tail({ since: third.cursor, limit: 2 })).toEqual({ events: [], cursor: ids[4] });
  });

  it('лимит: по умолчанию страница 100, явный лимит меньше', () => {
    for (let i = 0; i < 105; i += 1) append('stage');
    expect(store.events.tail().events).toHaveLength(100);
    expect(store.events.tail({ limit: 7 }).events).toHaveLength(7);
  });

  it('фильтры kind/actor/cardId - по отдельности и вместе с курсором', () => {
    store.cards.create({ id: 'k2', columnId: 'todo', title: 'вторая' });
    const a = append('stage', { actor: 'agent', cardId: 'k1' });
    const b = append('done', { actor: 'lead', cardId: 'k2' });
    const c = append('stage', { actor: 'lead', cardId: 'k1' });
    expect(store.events.tail({ kind: 'stage' }).events.map((event) => event.id)).toEqual([a.id, c.id]);
    expect(store.events.tail({ actor: 'lead' }).events.map((event) => event.id)).toEqual([b.id, c.id]);
    expect(store.events.tail({ cardId: 'k2' }).events.map((event) => event.id)).toEqual([b.id]);
    expect(store.events.tail({ kind: 'stage', actor: 'lead', cardId: 'k1' }).events.map((event) => event.id))
      .toEqual([c.id]);
    expect(store.events.tail({ since: a.id, kind: 'stage' }).events.map((event) => event.id)).toEqual([c.id]);
    expect(store.events.tail({ since: c.id, kind: 'stage' })).toEqual({ events: [], cursor: c.id });
  });

  it('since и limit валидируются: мусор - RangeError, а не весь остаток журнала', () => {
    append('stage');
    for (const since of [-1, 1.5, null, '1']) {
      expect(() => store.events.tail({ since })).toThrow(/events\.tail\.since/);
    }
    for (const limit of [0, -1, 1.5, null]) {
      expect(() => store.events.tail({ limit })).toThrow(/events\.tail\.limit/);
    }
  });
});


// ---------- полнота реестра O.2 (k5245) ----------

/** Ячейки строки Markdown-таблицы: экранированный \| - часть ячейки, а не разделитель. */
function splitTableRow(line) {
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

/** Разбиение по запятой верхнего уровня: вложенные {}, [], () и строки не рвутся. */
function splitTopLevel(text) {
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
    if (char === "'" || char === '"' || char === '\u0060') { quote = char; current += char; continue; }
    if ('{[('.includes(char)) depth += 1;
    if ('}])'.includes(char)) depth -= 1;
    if (char === ',' && depth === 0) { parts.push(current.trim()); current = ''; continue; }
    current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/** Поля одной ячейки O.2: "agent, readAck?: string[]" -> [{name, required}]. */
function parseFieldCell(cell) {
  if (!cell || cell === '—' || cell === '-') return [];
  const fields = [];
  for (const token of splitTopLevel(cell)) {
    const cleaned = token.replace(/\s*\([^)]*\)\s*$/, '').trim();
    const match = /^([^?:]+?)(\?)?(?:\s*:\s*(.*))?$/.exec(cleaned);
    if (!match) continue;
    const names = match[1].split('/').map((part) => part.trim()).filter(Boolean);
    const stem = names[0].replace(/[A-Z][a-z]*$/, '');
    for (const [index, name] of names.entries()) {
      // Сокращение O.2 «sizeBytesBefore/After»: второй элемент - общий суффикс.
      const expanded = index > 0 && /^[A-Z][a-z]*$/.test(name) ? stem + name : name;
      fields.push({ name: expanded, required: !match[2] });
    }
  }
  return fields;
}

/** Таблица O.2 из спеки: kind -> [{name, required}]. */
function parseO2(epicText) {
  const lines = epicText.split(/\r?\n/);
  const start = lines.findIndex((line) => /^## O\.2 /.test(line));
  if (start < 0) throw new Error('O.2 не найден в ' + EPIC);
  const entries = new Map();
  let inTable = false;
  for (let i = start; i < lines.length; i += 1) {
    const line = lines[i];
    if (!inTable) { if (/^\|\s*kind\s*\|/.test(line)) inTable = true; continue; }
    if (!line.startsWith('|')) break;
    if (/^\|[\s-]+\|/.test(line)) continue;
    const cells = splitTableRow(line);
    if (cells.length < 2) continue;
    const fields = parseFieldCell(cells[1]);
    for (const kind of cells[0].split('/').map((part) => part.trim()).filter(Boolean)) entries.set(kind, fields);
  }
  return entries;
}

/** Все .mjs источники (тесты не источники: они пишут синтетические payload'ы). */
function listSources(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (['node_modules', 'tmp', 'coverage', '.git', 'dist'].includes(entry.name)) continue;
      out.push(...listSources(path.join(dir, entry.name)));
    } else if (entry.name.endsWith('.mjs') && !entry.name.endsWith('.test.mjs')) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

/** Сбалансированный объект от «{»: строки и вложенность учитываются. */
function balanced(text, open) {
  let depth = 0;
  let quote = null;
  for (let i = open; i < text.length; i += 1) {
    const char = text[i];
    if (quote) {
      if (char === '\\') { i += 1; continue; }
      if (char === quote) quote = null;
      continue;
    }
    if (char === "'" || char === '"' || char === '\u0060') { quote = char; continue; }
    if (char === '{') depth += 1;
    else if (char === '}') { depth -= 1; if (depth === 0) return text.slice(open, i + 1); }
  }
  return null;
}

/** Ключи верхнего уровня объектного литерала: shorthand входит, spread - нет. */
function objectKeys(objectText) {
  const keys = [];
  for (const part of splitTopLevel(objectText.slice(1, -1))) {
    if (part.startsWith('...')) continue;
    const named = /^([A-Za-z_$][\w$]*)\s*(?::|$)/.exec(part);
    if (named) keys.push(named[1]);
  }
  return keys;
}

/** Константы файла: карты {key: 'value'} и строковые константы - для kind: MAP.key. */
function fileConstants(text) {
  const constants = {};
  for (const match of text.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:Object\.freeze\()?\{([^{}]*)\}/g)) {
    const entries = [...match[2].matchAll(/([A-Za-z_$][\w$]*)\s*:\s*'([^']*)'/g)];
    if (entries.length) constants[match[1]] = Object.fromEntries(entries.map(([, key, value]) => [key, value]));
  }
  for (const match of text.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*'([^']*)'/g)) constants[match[1]] = match[2];
  return constants;
}

function resolveKind(expression, constants) {
  const value = String(expression ?? '').trim();
  const literal = /^'([^']+)'$/.exec(value);
  if (literal) return literal[1];
  const member = /^([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)$/.exec(value);
  if (member) return constants[member[1]]?.[member[2]] ?? null;
  if (/^[A-Za-z_$][\w$]*$/.test(value) && typeof constants[value] === 'string') return constants[value];
  return null;
}

/** Аргументы вызова от «(»: верхний уровень, вложенные скобки и строки не рвут. */
function callArguments(text, open) {
  const args = [];
  let current = '';
  let depth = 0;
  let quote = null;
  for (let i = open + 1; i < text.length; i += 1) {
    const char = text[i];
    if (quote) {
      current += char;
      if (char === '\\') { current += text[i + 1] ?? ''; i += 1; continue; }
      if (char === quote) quote = null;
      continue;
    }
    if (char === "'" || char === '"' || char === '\u0060') { quote = char; current += char; continue; }
    if ('([{'.includes(char)) depth += 1;
    if (')]}'.includes(char)) {
      if (char === ')' && depth === 0) { args.push(current.trim()); return args; }
      depth -= 1;
    }
    if (char === ',' && depth === 0) { args.push(current.trim()); current = ''; continue; }
    current += char;
  }
  return args;
}

/** Первый объектный литерал аргументов вызова: null, если до «)» его нет. */
function firstObjectArgument(text, open) {
  for (let i = open + 1; i < text.length; i += 1) {
    if (text[i] === '{') return balanced(text, i);
    if (text[i] === ')') return null;
  }
  return null;
}

/**
 * Что реально пишут источники: Map kind -> Set(payload-ключей).
 * Разбираются прямые вызовы (events.append/writeEvent/emit/...) и локальные хелперы
 * вида const append = (...) => store.events.append({kind, ..., payload}).
 */
function scanSources(dir) {
  const found = new Map();
  const add = (kind, keys) => {
    if (!kind) return;
    const entry = found.get(kind) ?? new Set();
    for (const key of keys) entry.add(key);
    found.set(kind, entry);
  };
  const scanCalls = (text, constants, pattern) => {
    for (const match of text.matchAll(pattern)) {
      const open = match.index + match[0].length - 1;
      const object = firstObjectArgument(text, open);
      if (!object) continue;
      const parts = splitTopLevel(object.slice(1, -1));
      const kindPart = parts.find((part) => /^kind\s*:/.test(part));
      const kind = kindPart ? resolveKind(kindPart.replace(/^kind\s*:/, ''), constants) : null;
      const payloadPart = parts.find((part) => /^payload\s*:/.test(part));
      const payloadValue = payloadPart ? payloadPart.replace(/^payload\s*:/, '').trim() : '';
      add(kind, payloadValue.startsWith('{') ? objectKeys(payloadValue) : []);
    }
  };
  for (const file of listSources(dir)) {
    const text = fs.readFileSync(file, 'utf8');
    const constants = fileConstants(text);
    scanCalls(text, constants, /(?:events\.append|events\.columnMove|events\.commentDeleted|writeEvent|appendEvent)\s*\(/g);
    if (/\b(?:function emit|const emit)\b/.test(text)) scanCalls(text, constants, /\bemit\s*\(/g);
    for (const def of text.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*\(([^)]*)\)\s*=>\s*store\.events\.append\(\s*\{/g)) {
      const name = def[1];
      const params = def[2].split(',').map((part) => part.trim().split(/[=\s]/)[0]).filter(Boolean);
      const open = text.indexOf('{', def.index + def[0].length - 1);
      const object = balanced(text, open);
      if (!object) continue;
      let kindParam = null;
      let payloadParam = null;
      let fixedKind = null;
      for (const part of splitTopLevel(object.slice(1, -1))) {
        const kindMatch = /^kind\s*(?::\s*(.+))?$/.exec(part);
        if (kindMatch) {
          if (kindMatch[1]) fixedKind = resolveKind(kindMatch[1], constants);
          else kindParam = 'kind';
          continue;
        }
        const payloadMatch = /^payload\s*(?::\s*(.+))?$/.exec(part);
        if (payloadMatch) payloadParam = payloadMatch[1] ? payloadMatch[1].trim() : 'payload';
      }
      if (!payloadParam && !kindParam && !fixedKind) continue;
      // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- name - JS-идентификатор, захваченный шаблоном [A-Za-z_$][\w$]* из исходника репозитория
      const callRe = new RegExp('(?<![\\w$.])' + name + '\\(', 'g');
      for (const call of text.matchAll(callRe)) {
        if (call.index === def.index) continue;
        const args = callArguments(text, call.index + call[0].length - 1);
        const kind = fixedKind ?? (kindParam ? resolveKind(args[params.indexOf(kindParam)], constants) : null);
        const payloadArg = payloadParam ? args[params.indexOf(payloadParam)] ?? '' : '';
        add(kind, payloadArg.startsWith('{') ? objectKeys(payloadArg) : []);
      }
    }
  }
  return found;
}

describe('полнота реестра O.2 (k5245)', () => {
  const O2 = parseO2(fs.readFileSync(EPIC, 'utf8'));
  const sources = scanSources(path.join(ROOT, 'scripts'));

  it('каждый kind O.2 есть в реестре, лишних O.2-видов нет', () => {
    expect([...O2.keys()].filter((kind) => !(kind in O2_EVENT_REGISTRY))).toEqual([]);
    expect(Object.keys(O2_EVENT_REGISTRY).filter((kind) => !O2.has(kind))).toEqual([]);
  });

  it('виды вне O.2 перечислены с причиной и попадают в единую таблицу', () => {
    for (const [kind, entry] of Object.entries(NON_O2_EVENT_KINDS)) {
      expect(entry.reason, kind).toMatch(/\S/);
      expect(O2.has(kind), kind).toBe(false);
      expect(EVENT_PAYLOADS[kind], kind).toBe(entry.contract);
    }
  });

  it('поля O.2: все ключи в реестре, required совпадает', () => {
    const problems = [];
    for (const [kind, fields] of O2) {
      const contractEntry = O2_EVENT_REGISTRY[kind];
      if (!contractEntry) { problems.push(kind + ': вида нет в реестре'); continue; }
      for (const field of fields) {
        const spec = contractEntry.fields[field.name];
        if (!spec) problems.push(kind + '.' + field.name + ': поля нет в реестре');
        else if (spec.required !== field.required) problems.push(kind + '.' + field.name + ': required ' + spec.required + ', в O.2 ' + field.required);
      }
    }
    expect(problems).toEqual([]);
  });

  it('источники пишут только известные виды и payload-ключи', () => {
    const problems = [];
    for (const [kind, keys] of sources) {
      const contractEntry = EVENT_PAYLOADS[kind];
      if (!contractEntry) { problems.push('kind ' + kind + ': нет в реестре'); continue; }
      for (const key of keys) if (!contractEntry.fields[key]) problems.push('kind ' + kind + ': ключ ' + key + ' вне схемы');
    }
    expect(problems).toEqual([]);
  });

  it('типы полей реестра понимает валидатор, жёсткие виды - из реестра', () => {
    const unknown = [];
    for (const [kind, contractEntry] of Object.entries(EVENT_PAYLOADS)) {
      for (const [field, spec] of Object.entries(contractEntry.fields)) {
        if (!PAYLOAD_FIELD_TYPES.includes(spec.type)) unknown.push(kind + '.' + field + ': ' + spec.type);
      }
    }
    expect(unknown).toEqual([]);
    expect(ENFORCED_KINDS.filter((kind) => !EVENT_PAYLOADS[kind])).toEqual([]);
  });

  it('вид без схемы в реестре - ошибка валидатора, событие не пишется', () => {
    expect(() => validateEventPayload('mystery_event', {})).toThrow(/mystery_event: неизвестный вид/);
    expect(() => store.events.append({ kind: 'mystery_event', cardId: 'k1', payload: {} })).toThrow(/mystery_event/);
    expect(store.events.list({ kind: 'mystery_event' })).toEqual([]);
  });
});
