// Тесты scripts/archive-done.mjs (k2615): Done уходят в архив, открытые не трогаются,
// ревизия растёт, .last-good согласован, активные файлы задач не остаются без карточки.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { archiveDone, defaultArchiveFile, splitDone } from './archive-done.mjs';

let dir = null;
let board = null;
let archive = null;
let tasks = null;

const card = (id, columnId, extra = {}) => ({ id, columnId, title: id, note: '', comments: [], ...extra });

function setup(cards, { archiveCards = [], activeFiles = [], doneFiles = [] } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-done-'));
  tasks = path.join(dir, 'tasks');
  fs.mkdirSync(path.join(tasks, 'done', '2026-12'), { recursive: true });
  for (const f of activeFiles) fs.writeFileSync(path.join(tasks, f), '# ' + f + '\n', 'utf8');
  for (const f of doneFiles) fs.writeFileSync(path.join(tasks, 'done', '2026-12', f), '# ' + f + '\n', 'utf8');
  board = path.join(dir, '.dsh-kanban.json');
  archive = path.join(tasks, 'board-archive-2026-12.json');
  fs.writeFileSync(board, JSON.stringify({ schemaVersion: 6, completedColumnId: 'c4', columns: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }], labels: [], cards, activities: [] }, null, 2) + '\n', 'utf8');
  if (archiveCards.length) fs.writeFileSync(archive, JSON.stringify({ archivedAt: '2026-11-01T00:00:00.000Z', cards: archiveCards }, null, 2), 'utf8');
}

const readBoard = () => JSON.parse(fs.readFileSync(board, 'utf8'));
const readArchive = () => (fs.existsSync(archive) ? JSON.parse(fs.readFileSync(archive, 'utf8')) : null);

describe('archive-done: архивация Done', () => {
  beforeEach(() => { dir = null; });
  afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = null; });

  it('Done уходят в архив, открытые карточки не меняются', () => {
    const open = card('k2', 'c1', { note: 'Задача: tasks/open.md' });
    setup([card('k1', 'c4', { completedAt: '2026-12-01T00:00:00Z', comments: [{ text: 'готово' }] }), open], { doneFiles: ['old.md'] });
    const r = archiveDone({ file: board, archiveFile: archive, tasksDir: tasks });
    expect(r.archived).toBe(1);
    expect(r.doneBefore).toBe(1);
    expect(r.doneAfter).toBe(0);
    expect(readArchive().cards.map((c) => c.id)).toEqual(['k1']);
    expect(readArchive().cards[0].comments).toEqual([{ text: 'готово' }]);
    expect(readBoard().cards).toEqual([open]);
  });

  it('ревизия растёт, .last-good согласован с новой доской', () => {
    setup([card('k1', 'c4')], { doneFiles: ['old.md'] });
    const r = archiveDone({ file: board, archiveFile: archive, tasksDir: tasks });
    expect(r.revisionBefore).toBe(0);
    expect(r.revisionAfter).toBe(1);
    expect(readBoard().revision).toBe(1);
    const lastGood = JSON.parse(fs.readFileSync(board + '.last-good', 'utf8'));
    expect(lastGood.revision).toBe(1);
    expect(lastGood.cards.map((c) => c.id)).toEqual(readBoard().cards.map((c) => c.id));
  });

  it('dry-run ничего не пишет', () => {
    setup([card('k1', 'c4')], { doneFiles: ['old.md'] });
    const before = fs.readFileSync(board, 'utf8');
    const r = archiveDone({ file: board, archiveFile: archive, tasksDir: tasks, dryRun: true });
    expect(r.wouldArchive).toBe(1);
    expect(fs.readFileSync(board, 'utf8')).toBe(before);
    expect(fs.existsSync(archive)).toBe(false);
  });

  it('повторный прогон идемпотентен: 0 архивных, ревизия не растёт, старый архив цел', () => {
    setup([card('k1', 'c4'), card('k2', 'c1')], { doneFiles: ['old.md'], archiveCards: [{ id: 'k0', columnId: 'c4', title: 'старая' }] });
    archiveDone({ file: board, archiveFile: archive, tasksDir: tasks });
    const rev = readBoard().revision;
    const r2 = archiveDone({ file: board, archiveFile: archive, tasksDir: tasks });
    expect(r2.archived).toBe(0);
    expect(readBoard().revision).toBe(rev);
    expect(readArchive().cards.map((c) => c.id).sort()).toEqual(['k0', 'k1']);
  });
});

describe('archive-done: active task files', () => {
  beforeEach(() => { dir = null; });
  afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = null; });

  it('Done с активным файлом задачи (только эта карточка) удерживается, а не ломает guard', () => {
    setup([card('k1', 'c4', { note: 'Задача: tasks/live.md' })], { activeFiles: ['live.md'] });
    const preview = splitDone(readBoard(), { tasksDir: tasks });
    expect(preview.remove).toHaveLength(0);
    expect(preview.kept).toMatchObject([{ id: 'k1', taskFile: 'live.md' }]);
    const r = archiveDone({ file: board, archiveFile: archive, tasksDir: tasks });
    expect(r.archived).toBe(0);
    expect(readBoard().cards.map((c) => c.id)).toEqual(['k1']);
    expect(readArchive()).toBe(null);
  });

  it('--force архивирует удержанную карточку', () => {
    setup([card('k1', 'c4', { note: 'Задача: tasks/live.md' })], { activeFiles: ['live.md'] });
    const r = archiveDone({ file: board, archiveFile: archive, tasksDir: tasks, keepActive: false });
    expect(r.archived).toBe(1);
    expect(readBoard().cards).toEqual([]);
    expect(readArchive().cards.map((c) => c.id)).toEqual(['k1']);
  });

  it('если активный файл уже покрыт открытой карточкой, Done можно архивировать', () => {
    setup([card('k1', 'c4', { note: 'Задача: tasks/live.md' }), card('k2', 'c1', { note: 'Задача: tasks/live.md' })], { activeFiles: ['live.md'] });
    const r = archiveDone({ file: board, archiveFile: archive, tasksDir: tasks });
    expect(r.archived).toBe(1);
    expect(readBoard().cards.map((c) => c.id)).toEqual(['k2']);
  });

  it('дефолтное имя архива зависит от месяца', () => {
    expect(defaultArchiveFile('tasks', new Date(2026, 11, 14))).toMatch(/board-archive-2026-12\.json$/);
  });
});

describe('archive-done: CLI предупреждает о панели (k4576)', () => {
  beforeEach(() => { dir = null; });
  afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = null; });

  const cli = (...extra) =>
    spawnSync(process.execPath, ['scripts/archive-done.mjs', '--board', board, '--archive', archive, '--tasks', tasks, ...extra], {
      cwd: process.cwd(),
      encoding: 'utf8',
      timeout: 60000,
    });

  it('запись предупреждает в stderr, --dry-run молчит', () => {
    setup([card('k1', 'c4')], { doneFiles: ['old.md'] });
    const dry = cli('--dry-run');
    expect(dry.status).toBe(0);
    expect(dry.stderr).toBe('');
    const write = cli();
    expect(write.status).toBe(0);
    expect(write.stderr).toMatch(/панель доски - единственный писатель/);
    expect(JSON.parse(write.stdout).archived).toBe(1);
  });
});
