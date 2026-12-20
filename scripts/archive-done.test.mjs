// Тесты scripts/archive-done.mjs (k2615): Done сверх лимита уходят в Archive через store,
// занятые файлы задач остаются, dry-run считает по store, а не по файлу доски.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { archiveDone, planArchive, splitDone } from '../dsh-orchestrator/lib/cli/archive-done.mjs';
import { openStore } from '../dsh-orchestrator/lib/store/index.mjs';
import { seedBoardStore } from './tests/seed-board-store.mjs';

let dir = null;
let tasks = null;
let storeFile = null;

const card = (id, columnId, extra = {}) => ({ id, columnId, title: id, note: '', comments: [], ...extra });
const COLUMNS = [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }, { id: 'c5287', title: 'Archive' }];
const doneCard = (id, minutes, extra = {}) =>
  card(id, 'c4', { completedAt: new Date(Date.UTC(2026, 11, 1, 0, minutes)).toISOString(), ...extra });
const doneCards = (n, extraOf = () => ({})) => Array.from({ length: n }, (_, i) => doneCard('k' + (i + 1), i, extraOf(i)));

function setup(cards, { activeFiles = [], doneFiles = [], columns = COLUMNS } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-done-'));
  tasks = path.join(dir, 'tasks');
  fs.mkdirSync(path.join(tasks, 'done', '2026-12'), { recursive: true });
  for (const f of activeFiles) fs.writeFileSync(path.join(tasks, f), '# ' + f + '\n', 'utf8');
  for (const f of doneFiles) fs.writeFileSync(path.join(tasks, 'done', '2026-12', f), '# ' + f + '\n', 'utf8');
  storeFile = path.join(dir, '.dsh', 'orchestrator.db');
  seedBoardStore({
    board: { schemaVersion: 6, completedColumnId: 'c4', columns, labels: [], cards, activities: [] },
    storeFile,
  });
}

/** Store напрямую: тест проверяет, что перенос реально случился в БД, а не в отчёте. */
function readStore() {
  const store = openStore({ file: storeFile });
  try {
    const cards = store.cards.list();
    return {
      done: cards.filter((c) => c.columnId === 'done'),
      archive: cards.filter((c) => c.columnId === 'archive'),
    };
  } finally {
    store.close();
  }
}

describe('archive-done: Done через store', () => {
  beforeEach(() => { dir = null; });
  afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = null; });

  it('20 Done -> в Archive 5 старейших, а занятая файлом задачи остаётся', () => {
    const cards = doneCards(20, (i) => (i === 0 ? { note: 'Задача: tasks/live.md' } : {}));
    setup(cards, { activeFiles: ['live.md'] });

    const r = archiveDone({ storeFile, tasksDir: tasks, limit: 15 });

    expect(r).toMatchObject({ source: 'store', limit: 15, doneBefore: 20, wouldArchive: 5, archived: 5, doneAfter: 15 });
    const store = readStore();
    expect(store.done.map((c) => c.id)).toContain('k1');
    expect(store.done).toHaveLength(15);
    // k1 удержан, поэтому взята следующая по возрасту - Done всё равно опустился до лимита.
    expect(store.archive.map((c) => c.id).sort()).toEqual(['k2', 'k3', 'k4', 'k5', 'k6']);
    // doneAt - история завершения, перенос в терминальную колонку её не стирает.
    expect(store.archive.every((c) => c.doneAt)).toBe(true);
    expect(store.archive.find((c) => c.id === 'k2').doneAt).toBe(cards[1].completedAt);
    expect(store.done.find((c) => c.id === 'k1').doneAt).toBe(cards[0].completedAt);
  });

  it('dry-run показывает числа store и ничего не пишет', () => {
    setup(doneCards(20));

    const r = archiveDone({ storeFile, tasksDir: tasks, limit: 15, dryRun: true });

    expect(r).toMatchObject({ dryRun: true, source: 'store', doneBefore: 20, wouldArchive: 5, archived: 0 });
    expect(readStore().done).toHaveLength(20);
    expect(readStore().archive).toHaveLength(0);
  });

  it('Done в пределах лимита не трогается', () => {
    setup(doneCards(15));

    const r = archiveDone({ storeFile, tasksDir: tasks, limit: 15 });

    expect(r.archived).toBe(0);
    expect(readStore().done).toHaveLength(15);
    expect(readStore().archive).toHaveLength(0);
  });

  it('--force не удерживает карточку с активным файлом задачи', () => {
    setup(doneCards(16, (i) => (i === 0 ? { note: 'Задача: tasks/live.md' } : {})), { activeFiles: ['live.md'] });

    const r = archiveDone({ storeFile, tasksDir: tasks, limit: 15, keepActive: false });

    expect(r.archived).toBe(1);
    expect(readStore().archive.map((c) => c.id)).toEqual(['k1']);
  });

  it('повторный прогон не переносит карточки второй раз', () => {
    setup(doneCards(20));
    archiveDone({ storeFile, tasksDir: tasks, limit: 15 });

    const r = archiveDone({ storeFile, tasksDir: tasks, limit: 15 });

    expect(r.archived).toBe(0);
    expect(readStore().archive).toHaveLength(5);
  });

  it('без колонки Archive перенос невозможен - ошибка, а не потеря Done', () => {
    setup(doneCards(20), { columns: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }] });

    expect(() => archiveDone({ storeFile, tasksDir: tasks, limit: 15 })).toThrow(/Archive/);
    expect(readStore().done).toHaveLength(20);
  });
});

describe('archive-done: правило активных файлов задач', () => {
  beforeEach(() => { dir = null; });
  afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = null; });

  it('Done с активным файлом задачи (только эта карточка) удерживается', () => {
    setup([], { activeFiles: ['live.md'] });
    const board = { completedColumnId: 'c4', columns: [], cards: [card('k1', 'c4', { note: 'Задача: tasks/live.md' })] };

    const preview = splitDone(board, { tasksDir: tasks });

    expect(preview.remove).toHaveLength(0);
    expect(preview.kept).toMatchObject([{ id: 'k1', taskFile: 'live.md' }]);
  });

  it('если активный файл уже покрыт открытой карточкой, Done можно архивировать', () => {
    setup([], { activeFiles: ['live.md'] });
    const board = {
      completedColumnId: 'c4',
      columns: [],
      cards: [card('k1', 'c4', { note: 'Задача: tasks/live.md' }), card('k2', 'c1', { note: 'Задача: tasks/live.md' })],
    };

    const preview = splitDone(board, { tasksDir: tasks });

    expect(preview.remove.map((c) => c.id)).toEqual(['k1']);
  });

  it('план архивации удержанную не отдаёт, а место в лимите занимает следующая', () => {
    setup([], { activeFiles: ['live.md'] });
    const board = {
      completedColumnId: 'c4',
      columns: [],
      cards: doneCards(16, (i) => (i === 0 ? { note: 'Задача: tasks/live.md' } : {})),
    };

    const plan = planArchive(board, { tasksDir: tasks, limit: 15 });

    expect(plan.kept.map((k) => k.id)).toEqual(['k1']);
    expect(plan.ids).toEqual(['k2']);
  });
});

describe('archive-done: CLI', () => {
  beforeEach(() => { dir = null; });
  afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = null; });

  // Node 22 печатает ExperimentalWarning про node:sqlite в stderr - тест проверяет свой вывод, не чужой шум.
  const cli = (...extra) =>
    spawnSync(process.execPath, ['dsh-orchestrator/lib/cli/archive-done.mjs', '--store', storeFile, '--tasks', tasks, '--limit', '15', ...extra], {
      cwd: process.cwd(),
      encoding: 'utf8',
      timeout: 60000,
      env: { ...process.env, NODE_NO_WARNINGS: '1' },
    });

  it('запись предупреждает о панели, --dry-run молчит и считает store', () => {
    setup(doneCards(20));

    const dry = cli('--dry-run');
    expect(dry.status).toBe(0);
    expect(dry.stderr).toBe('');
    expect(JSON.parse(dry.stdout)).toMatchObject({ dryRun: true, doneBefore: 20, wouldArchive: 5, archived: 0 });

    const write = cli();
    expect(write.status).toBe(0);
    expect(write.stderr).toMatch(/панель доски - единственный писатель/);
    expect(JSON.parse(write.stdout).archived).toBe(5);
  });
});
