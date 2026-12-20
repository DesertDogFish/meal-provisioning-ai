// k4855: board_export / board_import - дамп store и восстановление с отчётом сверки.
// Каждый тест работает на временной БД: доска проекта не трогается.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openStore } from '../../../dsh-orchestrator/lib/store/index.mjs';
import { readMigrationMarker } from '../../../dsh-orchestrator/lib/store/settings.mjs';
import { BoardIoError, DUMP_FORMAT, DUMP_VERSION, ERROR_CODES, createBoardIoTools } from '../../../dsh-orchestrator/lib/tools/board-io.mjs';

const RULES = 'test-rules-1';
const NOW = new Date('2026-12-18T09:00:00.000Z');
const SECRET_VALUE = 'ghp_super_secret_token_123';
const CUSTOM_SECRET = 'custom-secret-value-456';
const TOKEN_HASH = 'a'.repeat(64);
const COLUMNS = [
  { id: 'triage', title: 'Triage', position: 0 },
  { id: 'todo', title: 'Todo', position: 1 },
  { id: 'in_progress', title: 'In Progress', position: 2 },
  { id: 'review', title: 'Review', position: 3 },
  { id: 'testing', title: 'Testing', position: 4 },
  { id: 'pre_release', title: 'Pre-release', position: 5 },
  { id: 'done', title: 'Done', position: 6 },
  { id: 'archive', title: 'Archive', position: 7 },
];

let dir;
let dbFile;
let store;
let tools;
let extras;

const makeTools = (targetStore, actor = 'lead') => createBoardIoTools({ store: targetStore, actor, now: () => NOW });

/** Наполнение: все таблицы дампа непустые, включая секреты в settings. */
const seed = (target = store) => {
  for (const column of COLUMNS) target.columns.save(column);
  target.cards.create({ id: 'k1', columnId: 'todo', title: 'Первая', createdAt: '2026-12-01T10:00:00.000Z' });
  target.cards.create({
    id: 'k2', columnId: 'in_progress', title: 'Вторая', priority: 'P1', tags: ['ui'],
    createdAt: '2026-12-02T10:00:00.000Z',
  });
  target.cards.create({
    id: 'k3', columnId: 'todo', title: 'Дочерняя', parentId: 'k1', orderNo: 1,
    createdAt: '2026-12-03T10:00:00.000Z',
  });
  target.cards.create({
    id: 'k4', columnId: 'todo', title: 'Следующая', parentId: 'k1', orderNo: 2, prevId: 'k3',
    createdAt: '2026-12-04T10:00:00.000Z',
  });
  const comment = target.cards.addComment({
    cardId: 'k1', author: 'owner', source: 'human', text: 'Заметка', requiresAck: true,
    createdAt: '2026-12-05T10:00:00.000Z',
  });
  target.cards.ackComment(comment.id, 'coder-1', '2026-12-05T11:00:00.000Z');
  target.cards.releases.create({
    id: 'rel-1', name: 'Релиз 1', sourceBranch: 'dev', releaseBranch: 'release-1', targetBranch: 'main',
    createdAt: '2026-12-06T10:00:00.000Z',
  });
  target.cards.releases.addCheckRun({
    releaseId: 'rel-1', name: 'unit', ok: true, numbers: { passed: 5 }, durationSec: 3,
    ts: '2026-12-06T11:00:00.000Z',
  });
  target.settings.set('board.theme', 'dark');
  target.settings.set('git.token', SECRET_VALUE);
  target.settings.set('secret.custom', CUSTOM_SECRET);
  target.settings.set('access.tokenHash', TOKEN_HASH);
  target.events.append({
    kind: 'card_created', cardId: 'k1', actor: 'lead', rulesVersion: RULES,
    payload: { changes: { title: 'Первая' } }, ts: '2026-12-10T10:00:00.000Z',
  });
  target.events.append({
    kind: 'settings_change', actor: 'user', rulesVersion: RULES,
    payload: { key: 'board.theme', old: 'system', new: 'dark' }, ts: '2026-12-11T10:00:00.000Z',
  });
  target.measurements.add({
    cardId: 'k1', agent: 'coder-1', model: 'savant', startTs: '2026-12-10T09:00:00.000Z',
    finishTs: '2026-12-10T09:30:00.000Z', stages: [{ name: 'code', sec: 600 }], stagesSource: 'agent',
    tokensIn: 100, tokensOut: 50,
  });
};

/** Отдельная БД-приёмник (импорт не должен писать в источник). */
const makeTarget = (actor = 'lead') => {
  const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-io-target-'));
  const target = openStore({ file: path.join(targetDir, 'orchestrator.db') });
  extras.push({ store: target, dir: targetDir });
  return { store: target, tools: makeTools(target, actor) };
};

const exportToFile = (name = 'dump.json') => {
  const file = path.join(dir, name);
  tools.boardExport({ path: file });
  return file;
};

const readDump = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

const writeDump = (file, dump) => fs.writeFileSync(file, JSON.stringify(dump, null, 2), 'utf8');

const errorOf = (fn) => {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('ожидалась ошибка, её нет');
};

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-io-'));
  dbFile = path.join(dir, 'orchestrator.db');
  store = openStore({ file: dbFile });
  tools = makeTools(store);
  extras = [];
});

afterEach(() => {
  for (const extra of extras.splice(0)) {
    extra.store.close();
    fs.rmSync(extra.dir, { recursive: true, force: true });
  }
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('board_export', () => {
  it('дамп: все таблицы store с числами', () => {
    seed();
    const result = tools.boardExport();
    expect(result.dump.format).toBe(DUMP_FORMAT);
    expect(result.dump.version).toBe(DUMP_VERSION);
    expect(result.dump.exportedAt).toBe(NOW.toISOString());
    expect(result.dump.tables.columns).toHaveLength(8);
    expect(result.dump.tables.cards).toHaveLength(4);
    expect(result.dump.counts).toMatchObject({
      columns: 8, releases: 1, release_check_runs: 1, cards: 4, card_comments: 1,
      card_comment_acks: 1, settings: 1, events: 2, measurements: 1,
    });
    expect(result.dump.tables.cards.find((card) => card.id === 'k4')).toMatchObject({ parentId: 'k1', prevId: 'k3' });
    expect(result.dump.tables.events[0]).toMatchObject({ kind: 'settings_change', actor: 'user' });
  });

  it('секреты не попадают в файл', () => {
    seed();
    const file = path.join(dir, 'export.json');
    const result = tools.boardExport({ path: file });
    const text = fs.readFileSync(file, 'utf8');
    expect(text).not.toContain(SECRET_VALUE);
    expect(text).not.toContain(CUSTOM_SECRET);
    expect(text).not.toContain(TOKEN_HASH);
    expect(text).not.toContain('enc:v1:');
    const dump = JSON.parse(text);
    expect(dump.tables.settings).toEqual({ 'board.theme': 'dark' });
    expect(result.path).toBe(file);
    expect(result.counts.settings).toBe(1);
  });

  it('экспорт read-only: store не меняется', () => {
    seed();
    const before = {
      cards: store.cards.list().length,
      events: store.events.list({ limit: 1000 }).length,
      measurements: store.measurements.list({ limit: 1000 }).length,
    };
    tools.boardExport();
    tools.boardExport({ path: path.join(dir, 'again.json') });
    expect(store.cards.list()).toHaveLength(before.cards);
    expect(store.events.list({ limit: 1000 })).toHaveLength(before.events);
    expect(store.measurements.list({ limit: 1000 })).toHaveLength(before.measurements);
  });

  it('окно событий: days отсекает старое, limit ограничивает', () => {
    store.columns.save(COLUMNS[0]);
    store.events.append({ kind: 'tick', actor: 'system', rulesVersion: RULES, ts: '2026-11-01T00:00:00.000Z' });
    store.events.append({ kind: 'tick', actor: 'system', rulesVersion: RULES, ts: '2026-12-17T00:00:00.000Z' });
    store.events.append({ kind: 'tick', actor: 'system', rulesVersion: RULES, ts: '2026-12-18T00:00:00.000Z' });
    const windowed = tools.boardExport({ eventsDays: 2 });
    expect(windowed.dump.tables.events).toHaveLength(2);
    expect(windowed.dump.eventsWindow).toMatchObject({ days: 2, since: '2026-12-16T09:00:00.000Z', returned: 2 });
    const limited = tools.boardExport({ eventsDays: 30, eventsLimit: 1 });
    expect(limited.dump.tables.events).toHaveLength(1);
    expect(limited.dump.eventsWindow.returned).toBe(1);
  });

  it('без path дамп возвращается объектом, с path пишется файлом', () => {
    seed();
    const memory = tools.boardExport();
    expect(memory.path).toBeUndefined();
    expect(memory.dump.tables.cards).toHaveLength(4);
    const file = path.join(dir, 'nested', 'board.json');
    const written = tools.boardExport({ path: file });
    expect(fs.existsSync(file)).toBe(true);
    expect(written.path).toBe(file);
    expect(written.dump).toBeUndefined();
  });

  it('аргументы проверяются', () => {
    expect(() => tools.boardExport({ eventsDays: 0 })).toThrow(/eventsDays/);
    expect(() => tools.boardExport({ eventsLimit: 1.5 })).toThrow(/eventsLimit/);
    expect(() => tools.boardExport({ path: '   ' })).toThrow(/path/);
  });
});

describe('board_import', () => {
  it('без confirm - только отчёт сверки, записей нет', () => {
    seed();
    const file = exportToFile();
    const { store: target, tools: targetTools } = makeTarget();
    const result = targetTools.boardImport({ path: file });
    expect(result.dryRun).toBe(true);
    expect(result.confirmRequired).toBe(true);
    expect(result.alreadyImported).toBe(false);
    expect(result.report.tables.cards).toMatchObject({
      file: 4, before: 0, inserted: 4, skipped: 0, after: 4, complete: true, match: true,
    });
    expect(result.report.ok).toBe(true);
    expect(target.cards.list()).toHaveLength(0);
    expect(target.columns.list()).toHaveLength(0);
  });

  it('экспорт → импорт в чистую БД: те же числа N→N', () => {
    seed();
    const file = exportToFile();
    const { store: target, tools: targetTools } = makeTarget('user');
    const result = targetTools.boardImport({ path: file, confirm: true });
    expect(result.replayed).toBe(false);
    expect(result.report.ok).toBe(true);
    expect(result.report.countsMatch).toBe(true);
    for (const [name, table] of Object.entries(result.report.tables)) {
      expect(table.after, name).toBe(table.file);
      expect(table.inserted, name).toBe(table.file);
    }
    expect(target.cards.get('k1').title).toBe('Первая');
    expect(target.cards.get('k3')).toMatchObject({ parentId: 'k1' });
    expect(target.cards.get('k4')).toMatchObject({ parentId: 'k1', prevId: 'k3' });
    expect(target.cards.listComments('k1')[0]).toMatchObject({ text: 'Заметка', requiresAck: true });
    expect(target.cards.listAcks(target.cards.listComments('k1')[0].id)).toHaveLength(1);
    expect(target.cards.releases.listCheckRuns('rel-1')).toHaveLength(1);
    expect(target.settings.get('board.theme')).toBe('dark');
    expect(target.measurements.list({ limit: 10 })).toHaveLength(1);
    expect(target.events.list({ limit: 10 })).toHaveLength(2);
  });

  it('полный импорт ставит маркер миграции, а дамп его не переносит', () => {
    seed();
    const file = exportToFile();
    expect(readDump(file).tables.settings['migration.complete']).toBeUndefined();
    const { store: target, tools: targetTools } = makeTarget('user');
    const result = targetTools.boardImport({ path: file, confirm: true });
    expect(result.report.countsMatch).toBe(true);
    expect(readMigrationMarker(target.settings)).toEqual({
      complete: true,
      at: NOW.toISOString(),
      counts: { cards: 4, comments: 1, measurements: 1 },
    });
    const again = makeTools(target, 'user').boardExport();
    expect(again.dump.tables.settings['migration.complete']).toBeUndefined();
  });

  it('неполный импорт снимает старый маркер: числа не сошлись - CLI не должен верить', () => {
    seed();
    const file = exportToFile();
    const { store: target, tools: targetTools } = makeTarget('user');
    targetTools.boardImport({ path: file, confirm: true });
    expect(readMigrationMarker(target.settings).complete).toBe(true);
    target.cards.create({ id: 'extra', columnId: COLUMNS[0].id, title: 'Лишняя', createdAt: '2026-12-18T00:00:00.000Z' });
    const second = path.join(dir, 'second.json');
    const dump = readDump(file);
    dump.exportedAt = '2026-12-18T10:00:00.000Z';
    writeDump(second, dump);
    const result = targetTools.boardImport({ path: second, confirm: true });
    expect(result.report.countsMatch).toBe(false);
    expect(readMigrationMarker(target.settings).complete).toBe(false);
  });

  it('parent/prev восстанавливаются даже когда ребёнок в дампе раньше родителя', () => {
    seed();
    const file = exportToFile();
    const dump = readDump(file);
    dump.tables.cards.reverse();
    writeDump(file, dump);
    const { store: target, tools: targetTools } = makeTarget('user');
    targetTools.boardImport({ path: file, confirm: true });
    expect(target.cards.get('k3').parentId).toBe('k1');
    expect(target.cards.get('k4').prevId).toBe('k3');
  });

  it('повторный импорт не дублирует: receipt по хэшу файла', () => {
    seed();
    const file = exportToFile();
    const { store: target, tools: targetTools } = makeTarget('user');
    const first = targetTools.boardImport({ path: file, confirm: true });
    const cardsAfterFirst = target.cards.list().length;
    const again = targetTools.boardImport({ path: file, confirm: true });
    expect(again.replayed).toBe(true);
    expect(again.report.tables.cards.after).toBe(first.report.tables.cards.after);
    expect(target.cards.list()).toHaveLength(cardsAfterFirst);
    expect(target.events.list({ limit: 10 })).toHaveLength(2);
  });

  it('тот же дамп другим файлом не дублирует строки', () => {
    seed();
    const file = exportToFile('a.json');
    const dump = readDump(file);
    dump.exportedAt = '2026-12-18T10:00:00.000Z';
    const second = path.join(dir, 'b.json');
    writeDump(second, dump);
    const { store: target, tools: targetTools } = makeTarget('user');
    targetTools.boardImport({ path: file, confirm: true });
    const cardsBefore = target.cards.list().length;
    const result = targetTools.boardImport({ path: second, confirm: true });
    expect(result.replayed).toBe(false);
    expect(result.report.tables.cards).toMatchObject({ inserted: 0, skipped: 4 });
    expect(result.report.tables.events).toMatchObject({ inserted: 0, skipped: 2 });
    expect(result.report.tables.measurements).toMatchObject({ inserted: 0, skipped: 1 });
    expect(target.cards.list()).toHaveLength(cardsBefore);
    expect(target.events.list({ limit: 10 })).toHaveLength(2);
  });

  it('агент не может импортировать даже в dry-run', () => {
    seed();
    const file = exportToFile();
    const { tools: agentTools } = makeTarget('agent');
    const error = errorOf(() => agentTools.boardImport({ path: file }));
    expect(error).toBeInstanceOf(BoardIoError);
    expect(error.code).toBe(ERROR_CODES.IMPORT_FORBIDDEN);
  });

  it('оркестратор без automation.leadCanChangeSettings не импортирует', () => {
    seed();
    const file = exportToFile();
    const { store: target, tools: targetTools } = makeTarget('lead');
    target.settings.set('automation.leadCanChangeSettings', false);
    const error = errorOf(() => targetTools.boardImport({ path: file, confirm: true }));
    expect(error.code).toBe(ERROR_CODES.IMPORT_FORBIDDEN);
    expect(error.message).toMatch(/leadCanChangeSettings/);
  });

  it('несовпадение версии схемы - отказ', () => {
    seed();
    const file = exportToFile();
    const dump = readDump(file);
    dump.version += 1;
    writeDump(file, dump);
    const { tools: targetTools } = makeTarget('user');
    const error = errorOf(() => targetTools.boardImport({ path: file, confirm: true }));
    expect(error.code).toBe(ERROR_CODES.SCHEMA_MISMATCH);
  });

  it('секрет в дампе - отказ без значения секрета', () => {
    seed();
    const file = exportToFile();
    const dump = readDump(file);
    dump.tables.settings['git.token'] = 'leaked-secret';
    writeDump(file, dump);
    const { tools: targetTools } = makeTarget('user');
    const error = errorOf(() => targetTools.boardImport({ path: file, confirm: true }));
    expect(error.code).toBe(ERROR_CODES.SECRETS_IN_DUMP);
    expect(error.message).toContain('git.token');
    expect(error.message).not.toContain('leaked-secret');
  });

  it('битый дамп: не JSON, не дамп доски, нет таблицы, битая ссылка', () => {
    seed();
    const file = exportToFile();
    const { tools: targetTools } = makeTarget('user');
    fs.writeFileSync(file, 'not json', 'utf8');
    expect(errorOf(() => targetTools.boardImport({ path: file })).code).toBe(ERROR_CODES.INVALID_DUMP);
    writeDump(file, { hello: 1 });
    expect(errorOf(() => targetTools.boardImport({ path: file })).message).toMatch(/format/);
    const dump = readDump(exportToFile('valid.json'));
    delete dump.tables.cards;
    writeDump(file, dump);
    expect(errorOf(() => targetTools.boardImport({ path: file })).message).toMatch(/cards/);
    const broken = readDump(exportToFile('valid2.json'));
    broken.tables.cards[0].columnId = 'no-such-column';
    writeDump(file, broken);
    expect(errorOf(() => targetTools.boardImport({ path: file })).message).toMatch(/no-such-column/);
  });

  it('аргументы проверяются', () => {
    expect(() => tools.boardImport({})).toThrow(/path/);
    expect(() => tools.boardImport({ path: ' ' })).toThrow(/path/);
  });
});

describe('createBoardIoTools', () => {
  it('проверяет store, актора и часы', () => {
    expect(() => createBoardIoTools({})).toThrow(/store/);
    expect(() => createBoardIoTools({ store, actor: 'root' })).toThrow(/actor/);
    expect(() => createBoardIoTools({ store, now: 'soon' })).toThrow(/now/);
    expect(() => createBoardIoTools({ store, actor: 'user' })).not.toThrow();
  });
});
