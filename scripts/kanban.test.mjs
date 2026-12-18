// Тесты scripts/kanban.mjs: CLI доски для субагентов (у них нет kanban_* инструментов).
// Доска подменяется через KANBAN_BOARD_FILE, поэтому реальный .dsh-kanban.json не трогается.
// Проверяем главное для источника правды: переходы с completedAt, комментарии, отказы на
// неверных входах (не молчаливое пропускание) и то, что блокировка снимается.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openStore } from './lib/store/index.mjs';
import { serializeBoard } from './lib/board.mjs';

const ROOT = process.cwd();
let dir = null;
let board = null;

function makeBoard(cards = []) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kcli-'));
  fs.mkdirSync(path.join(dir, 'scripts', 'lib'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'scripts', 'rules'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'kanban.mjs'), path.join(dir, 'scripts', 'kanban.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'board.mjs'), path.join(dir, 'scripts', 'lib', 'board.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'metrics-raw.mjs'), path.join(dir, 'scripts', 'lib', 'metrics-raw.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'session-files.mjs'), path.join(dir, 'scripts', 'lib', 'session-files.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'worktree-lease.mjs'), path.join(dir, 'scripts', 'lib', 'worktree-lease.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'rules', 'task-status.mjs'), path.join(dir, 'scripts', 'rules', 'task-status.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'rules', 'timer-journal.mjs'), path.join(dir, 'scripts', 'rules', 'timer-journal.mjs'));
  fs.cpSync(path.join(ROOT, 'dsh-orchestrator'), path.join(dir, 'dsh-orchestrator'), { recursive: true });
  board = path.join(dir, '.dsh-kanban.json');
  fs.writeFileSync(
    board,
    JSON.stringify({
      schemaVersion: 6,
      completedColumnId: 'c4',
      columns: [{ id: 'c1', title: 'Todo' }, { id: 'c2', title: 'In Progress' }, { id: 'c3', title: 'Review' }, { id: 'c4', title: 'Done' }],
      labels: [{ name: 'bug' }],
      cards,
      activities: [],
    }),
    'utf8',
  );
  return board;
}

const readBoard = () => JSON.parse(fs.readFileSync(board, 'utf8'));
const cardOf = (id) => readBoard().cards.find((c) => c.id === id);

function run(args) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/kanban.mjs', ...args], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 60000,
      // Node 22 печатает ExperimentalWarning про node:sqlite в stderr; тесты проверяют, что
    // собственная диагностика kanban молчит, поэтому предупреждения рантайма глушим.
    env: { ...process.env, KANBAN_BOARD_FILE: board, NODE_NO_WARNINGS: '1' },
    });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  let json;
  try {
    json = JSON.parse(out);
  } catch {
    json = null;
  }
  return { code, out, json };
}

/** Запуск с захватом stderr: предупреждения CLI не должны ломать JSON в stdout. */
function captured(args) {
  const r = spawnSync(process.execPath, ['scripts/kanban.mjs', ...args], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 60000,
    // Node 22 печатает ExperimentalWarning про node:sqlite в stderr; тесты проверяют, что
    // собственная диагностика kanban молчит, поэтому предупреждения рантайма глушим.
    env: { ...process.env, KANBAN_BOARD_FILE: board, NODE_NO_WARNINGS: '1' },
  });
  let json = null;
  try {
    json = JSON.parse(r.stdout);
  } catch {
    // stdout не JSON (ошибка команды) - оставляем null
  }
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, json };
}

const CARD = (id, columnId = 'c1', extra = {}) => ({ id, columnId, title: id, note: '', comments: [], images: [], ...extra });

describe('kanban.mjs: запись в доску', () => {
  beforeEach(() => {
    dir = null;
    board = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
    board = null;
  });

  it('new создаёт карточку в Todo и нумерует по максимуму, а не по количеству', () => {
    makeBoard([CARD('k7', 'c4'), CARD('k3', 'c1')]);
    const r = run(['new', '--title', 'новая задача']);
    expect(r.code).toBe(0);
    const created = cardOf(r.json.id);
    expect(created).toBeTruthy();
    expect(created.columnId).toBe('c1');
    expect(r.json.id).toBe('k8');
  });

  it('move меняет колонку и ставит completedAt при переходе в Done', () => {
    makeBoard([CARD('k1')]);
    const r = run(['move', 'k1', 'c4']);
    expect(r.code).toBe(0);
    const c = cardOf('k1');
    expect(c.columnId).toBe('c4');
    expect(c.completedAt).toBeTruthy();
  });

  it('move из Done обратно очищает completedAt', () => {
    makeBoard([CARD('k1', 'c4', { completedAt: '2026-12-12T00:00:00Z' })]);
    run(['move', 'k1', 'c2']);
    const c = cardOf('k1');
    expect(c.columnId).toBe('c2');
    expect(c.completedAt).toBeNull();
  });

  it('move в несуществующую колонку отвергается', () => {
    makeBoard([CARD('k1')]);
    const r = run(['move', 'k1', 'c99']);
    expect(r.code).not.toBe(0);
    expect(cardOf('k1').columnId).toBe('c1'); 
  });

  it('delete удаляет карточку через писателя доски', () => {
    makeBoard([CARD('k1', 'c4', { completedAt: '2026-12-12T00:00:00Z' }), CARD('k2')]);
    const r = run(['delete', 'k1']);
    expect(r.code).toBe(0);
    expect(cardOf('k1')).toBeUndefined();
    expect(cardOf('k2')).toBeTruthy();
  });

  it('move несуществующей карточки отвергается', () => {
    makeBoard([CARD('k1')]);
    const r = run(['move', 'k404', 'c2']);
    expect(r.code).not.toBe(0);
  });

  it('comment дописывает комментарий с автором', () => {
    makeBoard([CARD('k1')]);
    const r = run(['comment', 'k1', '--text', 'проверено', '--author', 'subagent:lead']);
    expect(r.code).toBe(0);
    const c = cardOf('k1');
    expect(c.comments.length).toBe(1);
    expect(c.comments[0].content).toBe('проверено');
  });

  it('done переводит в Done, ставит completedAt и пишет доказательство', () => {
    makeBoard([CARD('k1')]);
    const r = run(['done', 'k1', '--text', '12/12 тестов, гейты 0/0/0']);
    expect(r.code).toBe(0);
    const c = cardOf('k1');
    expect(c.columnId).toBe('c4');
    expect(c.completedAt).toBeTruthy();
    expect(c.comments.slice(-1)[0].content).toMatch(/12\/12/);
  });

  it('блокировка снимается после записи (нет .cli-lock)', () => {
    makeBoard([CARD('k1')]);
    run(['move', 'k1', 'c2']);
    expect(fs.existsSync(board + '.cli-lock')).toBe(false);
  });

  it('нет файла доски → ошибка с понятным текстом, а не stack trace', () => {
    makeBoard([CARD('k1')]);
    fs.rmSync(board);
    const r = run(['list']);
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/Файл доски не найден|не найден/);
  });

  it('битый JSON доски → ошибка «повреждён»', () => {
    makeBoard([CARD('k1')]);
    fs.writeFileSync(board, '{broken', 'utf8');
    const r = run(['list']);
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/повреждён|невалидный|JSON/i);
  });
});

describe('kanban.mjs: чтение', () => {
  beforeEach(() => {
    dir = null;
    board = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
    board = null;
  });

  it('list показывает карточки и фильтрует по колонке', () => {
    makeBoard([CARD('k1', 'c1'), CARD('k2', 'c2'), CARD('k3', 'c2')]);
    const all = run(['list']);
    expect(all.code).toBe(0);
    const onlyC2 = run(['list', '--column', 'c2']);
    expect(onlyC2.code).toBe(0);
    expect(onlyC2.out).toMatch(/k2/);
    expect(onlyC2.out).toMatch(/k3/);
    expect(onlyC2.out).not.toMatch(/k1/);
  });

  it('show печатает карточку и её комментарии', () => {
    makeBoard([CARD('k1', 'c2', { comments: [{ id: 'm1', content: 'заметка ревью', createdAt: '2026-12-12T00:00:00Z' }] })]);
    const r = run(['show', 'k1']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/k1/);
    expect(r.out).toMatch(/заметка ревью/);
  });

  it('show несуществующей карточки отвергается', () => {
    makeBoard([CARD('k1')]);
    expect(run(['show', 'k404']).code).not.toBe(0);
  });
});

describe('kanban.mjs: status (Status файла = производное доски)', () => {
  beforeEach(() => {
    dir = null;
    board = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
    board = null;
  });

  const writeTask = (name, body) => {
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tasks', name), body, 'utf8');
    return 'tasks/' + name;
  };

  it('--apply помечает Status маркером и выравнивает по колонке, повтор идемпотентен', () => {
    makeBoard([CARD('k1', 'c2', { note: 'Задача: tasks/t.md' })]);
    const file = writeTask('t.md', '# Задача\nStatus: READY\n');
    const dry = run(['status']);
    expect(dry.code).toBe(0);
    expect(dry.json.changed).toBe(1);
    expect(fs.readFileSync(path.join(dir, file), 'utf8')).toMatch(/Status: READY/);
    const applied = run(['status', '--apply']);
    expect(applied.code).toBe(0);
    expect(fs.readFileSync(path.join(dir, file), 'utf8')).toMatch(/Status: IN_PROGRESS \(генерируется, не править руками\)/);
    const again = run(['status', '--apply']);
    expect(again.json.changed).toBe(0);
  });

  it('алиас align работает тем же телом', () => {
    makeBoard([CARD('k1', 'c1', { note: 'Задача: tasks/t.md' })]);
    writeTask('t.md', '# Задача\nStatus: READY\n');
    const r = run(['align', '--apply']);
    expect(r.code).toBe(0);
    expect(r.json.command).toBe('status');
  });

  it('tasks/done/ и Done-без-переноса не трогаются', () => {
    makeBoard([
      CARD('k1', 'c4', { note: 'Задача: tasks/t.md' }),
      CARD('k2', 'c4', { note: 'Задача: tasks/done/2026-12/old.md' }),
    ]);
    writeTask('t.md', '# Задача\nStatus: REVIEW\n');
    fs.mkdirSync(path.join(dir, 'tasks', 'done', '2026-12'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tasks', 'done', '2026-12', 'old.md'), '# История\nStatus: IN_PROGRESS\n', 'utf8');
    const r = run(['status', '--apply']);
    expect(r.code).toBe(0);
    expect(r.json.pendingMove).toBe(1);
    expect(r.json.skippedDone).toBe(1);
    expect(fs.readFileSync(path.join(dir, 'tasks', 't.md'), 'utf8')).toMatch(/Status: REVIEW/);
    expect(fs.readFileSync(path.join(dir, 'tasks', 'done', '2026-12', 'old.md'), 'utf8')).toMatch(/Status: IN_PROGRESS/);
  });
});

/* ---------- store-режим (k4951): CLI - тонкий клиент .dsh/orchestrator.db ---------- */

const STORE_FILE = () => path.join(dir, '.dsh', 'orchestrator.db');
const stripFile = (json) => {
  const copy = { ...json };
  delete copy.file;
  return copy;
};

/** Импорт-граф CLI в фикстуре: store нужен только когда БД есть (подключается динамически). */
const copyStore = () => {
  fs.cpSync(path.join(ROOT, 'scripts', 'lib', 'store'), path.join(dir, 'scripts', 'lib', 'store'), { recursive: true });
};

const storeCard = (id) => {
  const store = openStore({ file: STORE_FILE() });
  try {
    return store.cards.get(id);
  } finally {
    store.close();
  }
};

/**
 * Temp-проект: доска-файл (2 карточки) и, если db, хранилище в одном из состояний:
 * complete - та же доска (4 колонки, 2 карточки), incomplete - 1 колонка и 16 чужих карточек
 * (как реальная БД главного checkout 18.12), empty - схема без колонок и карточек.
 * Колонки store семантические (как после миграции среза F), CLI показывает их c1..c4.
 */
function makeProject({ db = '', marker = null } = {}) {
  makeBoard([
    CARD('k1', 'c1', { note: 'Задача: tasks/t.md', label: 'bug', priority: 'P2', createdAt: '2026-12-12T00:00:00.000Z' }),
    CARD('k2', 'c2', {
      priority: 'P2',
      createdAt: '2026-12-12T00:01:00.000Z',
      comments: [{ id: 'm1', content: 'заметка ревью', source: 'agent', author: 'subagent:lead', createdAt: '2026-12-12T00:02:00.000Z' }],
    }),
  ]);
  if (!db) return;
  copyStore();
  const store = openStore({ file: STORE_FILE() });
  try {
    if (marker) {
      store.settings.set('migration.complete', marker.complete);
      if (marker.at) store.settings.set('migration.at', marker.at);
      if (marker.counts) store.settings.set('migration.counts', marker.counts);
    }
    if (db === 'complete') {
      [['todo', 'Todo'], ['in_progress', 'In Progress'], ['review', 'Review'], ['done', 'Done']]
        .forEach(([id, title], position) => store.columns.save({ id, title, position }));
      store.cards.create({
        id: 'k1', columnId: 'todo', title: 'k1', priority: 'P2', note: 'Задача: tasks/t.md', tags: ['bug'],
        createdAt: '2026-12-12T00:00:00.000Z',
      });
      store.cards.create({ id: 'k2', columnId: 'in_progress', title: 'k2', priority: 'P2', createdAt: '2026-12-12T00:01:00.000Z' });
      store.cards.addComment({
        id: 'm1', cardId: 'k2', author: 'subagent:lead', source: 'agent', text: 'заметка ревью',
        createdAt: '2026-12-12T00:02:00.000Z',
      });
    } else if (db === 'incomplete') {
      store.columns.save({ id: 'review', title: 'Review', position: 0 });
      for (let i = 1; i <= 16; i++) {
        store.cards.create({
          id: 'k' + (100 + i), columnId: 'review', title: 'чужая карточка ' + i, createdAt: '2026-12-17T23:00:00.000Z',
        });
      }
    }
  } finally {
    store.close();
  }
}

describe('kanban.mjs: store-режим (k4951)', () => {
  beforeEach(() => {
    dir = null;
    board = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
    board = null;
  });

  it('с БД list читает store, файл доски не меняется, вывод тот же, что из файла', () => {
    makeProject({ db: 'complete' });
    const raw = fs.readFileSync(board, 'utf8');
    const viaStore = captured(['list']);
    expect(viaStore.code).toBe(0);
    expect(viaStore.json.file).toBe(STORE_FILE());
    expect(viaStore.stderr).toBe('');
    expect(fs.readFileSync(board, 'utf8')).toBe(raw);
    fs.rmSync(path.join(dir, '.dsh'), { recursive: true, force: true });
    const viaFile = captured(['list']);
    expect(viaFile.code).toBe(0);
    expect(viaFile.json.file).toBe(board);
    expect(stripFile(viaStore.json)).toEqual(stripFile(viaFile.json));
    expect(viaStore.json.text).toBe(viaFile.json.text);
  });

  it('неполная БД (1 колонка, 16 карточек) → работает по файлу с предупреждением', () => {
    makeProject({ db: 'incomplete' });
    const raw = fs.readFileSync(board, 'utf8');
    const r = captured(['list']);
    expect(r.code).toBe(0);
    expect(r.json.file).toBe(board);
    expect(r.stderr).toMatch(/перенесена неполно/);
    expect(r.stderr).toMatch(/карточек в store 16, на доске 2/);
    expect(fs.readFileSync(board, 'utf8')).toBe(raw);
    // Запись тоже идёт в файл, а не в неполную БД.
    expect(run(['move', 'k1', 'c2']).code).toBe(0);
    expect(cardOf('k1').columnId).toBe('c2');
    const store = openStore({ file: STORE_FILE() });
    try {
      expect(store.cards.list().length).toBe(16);
      expect(store.cards.get('k1')).toBeNull();
    } finally {
      store.close();
    }
  });

  it('пустая БД → работает по файлу с предупреждением', () => {
    makeProject({ db: 'empty' });
    const r = captured(['list']);
    expect(r.code).toBe(0);
    expect(r.json.file).toBe(board);
    expect(r.stderr).toMatch(/перенесена неполно/);
    expect(r.stderr).toMatch(/ни одной колонки/);
  });

  it('маркер миграции главнее чисел: migration.complete=true → store, даже если карточек меньше', () => {
    makeProject({
      db: 'incomplete',
      marker: { complete: true, at: '2026-12-18T00:00:00.000Z', counts: { cards: 16, comments: 0, measurements: 0 } },
    });
    const r = captured(['list']);
    expect(r.code).toBe(0);
    expect(r.json.file).toBe(STORE_FILE());
    expect(r.stderr).toBe('');
  });

  it('маркер false → файл доски даже при совпадающих числах', () => {
    makeProject({ db: 'complete', marker: { complete: false } });
    const r = captured(['list']);
    expect(r.code).toBe(0);
    expect(r.json.file).toBe(board);
    expect(r.stderr).toMatch(/маркер миграции неполный/);
  });

  it('без БД list читает файл доски и не создаёт хранилище', () => {
    makeProject();
    const r = run(['list']);
    expect(r.code).toBe(0);
    expect(r.json.file).toBe(board);
    expect(fs.existsSync(STORE_FILE())).toBe(false);
  });

  it('с БД move пишет в store (c2 -> in_progress), файл доски не меняется', () => {
    makeProject({ db: 'complete' });
    const raw = fs.readFileSync(board, 'utf8');
    const r = run(['move', 'k1', 'c2']);
    expect(r.code).toBe(0);
    expect(r.json).toMatchObject({ id: 'k1', from: 'c1', to: 'c2' });
    expect(fs.readFileSync(board, 'utf8')).toBe(raw);
    expect(storeCard('k1').columnId).toBe('in_progress');
  });

  it('без БД move пишет в файл доски', () => {
    makeProject();
    const r = run(['move', 'k1', 'c2']);
    expect(r.code).toBe(0);
    expect(cardOf('k1').columnId).toBe('c2');
    expect(fs.existsSync(STORE_FILE())).toBe(false);
  });

  it('с БД comment и done пишут только в store', () => {
    makeProject({ db: 'complete' });
    const raw = fs.readFileSync(board, 'utf8');
    expect(run(['comment', 'k1', '--text', 'проверено', '--author', 'subagent:lead']).code).toBe(0);
    const done = run(['done', 'k2', '--text', '12/12 тестов']);
    expect(done.code).toBe(0);
    expect(fs.readFileSync(board, 'utf8')).toBe(raw);
    expect(cardOf('k1').comments.length).toBe(0);
    const store = openStore({ file: STORE_FILE() });
    try {
      expect(store.cards.listComments('k1').map((c) => c.text)).toContain('проверено');
      expect(store.cards.get('k2').columnId).toBe('done');
      expect(store.cards.get('k2').doneAt).toBeTruthy();
    } finally {
      store.close();
    }
  });

  it('с БД new создаёт карточку в todo store', () => {
    makeProject({ db: 'complete' });
    const raw = fs.readFileSync(board, 'utf8');
    const r = run(['new', '--title', 'новая задача']);
    expect(r.code).toBe(0);
    expect(r.json).toMatchObject({ id: 'k3', columnId: 'c1', title: 'новая задача' });
    expect(storeCard('k3').columnId).toBe('todo');
    expect(fs.readFileSync(board, 'utf8')).toBe(raw);
  });

  it('с БД status --apply берёт колонки store, файл доски не трогает', () => {
    makeProject({ db: 'complete' });
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tasks', 't.md'), '# Задача\nStatus: READY\n', 'utf8');
    const raw = fs.readFileSync(board, 'utf8');
    const r = run(['status', '--apply']);
    expect(r.code).toBe(0);
    expect(r.json.changed).toBe(1);
    expect(fs.readFileSync(path.join(dir, 'tasks', 't.md'), 'utf8')).toMatch(/Status: READY \(генерируется/);
    expect(fs.readFileSync(board, 'utf8')).toBe(raw);
  });

  it('с БД summarize --apply дописывает «Кратко» в note store', () => {
    makeProject({ db: 'complete' });
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tasks', 't.md'), '# Задача\n\nТонкий клиент store для CLI доски: операции идут в репозитории.\n', 'utf8');
    const raw = fs.readFileSync(board, 'utf8');
    const r = run(['summarize', '--apply']);
    expect(r.code).toBe(0);
    expect(r.json.changed).toBe(1);
    expect(storeCard('k1').note).toMatch(/Кратко: Тонкий клиент store для CLI доски/);
    expect(fs.readFileSync(board, 'utf8')).toBe(raw);
  });

  it('с БД normalize схему БД не ломает и ничего не переписывает', () => {
    makeProject({ db: 'complete' });
    const raw = fs.readFileSync(board, 'utf8');
    const r = run(['normalize']);
    expect(r.code).toBe(0);
    expect(r.json.comments).toBe(1);
    expect(r.json.source).toBe(0);
    expect(fs.readFileSync(board, 'utf8')).toBe(raw);
  });

  it('с БД verify отвечает по store без снимков файла', () => {
    makeProject({ db: 'complete' });
    const r = run(['verify']);
    expect(r.code).toBe(0);
    expect(r.json.valid).toBe(true);
    expect(r.json.file).toBe(STORE_FILE());
    expect(r.json.loss.ok).toBe(true);
  });

  it('БД есть, но не открывается → exit 1, файл доски не трогается', () => {
    makeProject();
    copyStore();
    fs.mkdirSync(path.join(dir, '.dsh'), { recursive: true });
    fs.writeFileSync(STORE_FILE(), 'это не база', 'utf8');
    const raw = fs.readFileSync(board, 'utf8');
    const r = run(['list']);
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/не открывается/);
    expect(fs.readFileSync(board, 'utf8')).toBe(raw);
  });
});

/* ---------- import (k5280): привести доску к файлу, план +N ~M -K ---------- */

describe('kanban.mjs: import', () => {
  beforeEach(() => {
    dir = null;
    board = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
    board = null;
  });

  /** Файл импорта рядом с доской: источник пишется как есть. */
  const importFile = (source) => {
    const file = path.join(dir, 'import.json');
    fs.writeFileSync(file, JSON.stringify(source), 'utf8');
    return file;
  };

  /** Текущая доска как объект импорта с подменёнными карточками. */
  const desiredBoard = (cards) => ({ ...readBoard(), cards });

  it('план без изменений: +0 ~0 -0, доска не тронута', () => {
    makeBoard([CARD('k1'), CARD('k2', 'c2')]);
    const file = importFile(readBoard());
    const raw = fs.readFileSync(board, 'utf8');
    const r = run(['import', '--file', file]);
    expect(r.code).toBe(0);
    expect(r.json.summary).toBe('+0 ~0 -0');
    expect(r.json.counts).toEqual({ added: 0, changed: 0, removed: 0 });
    expect(r.json.written).toBe(false);
    expect(fs.readFileSync(board, 'utf8')).toBe(raw);
  });

  it('план с именами: + новая, ~ изменённая (колонка/заголовок), - удалённая; без --apply не пишет', () => {
    makeBoard([CARD('k1', 'c1', { title: 'старый' }), CARD('k2', 'c2')]);
    const cards = readBoard().cards;
    const file = importFile(desiredBoard([
      { ...cards[0], columnId: 'c3', title: 'новый' },
      CARD('k9', 'c1', { title: 'новая' }),
    ]));
    const raw = fs.readFileSync(board, 'utf8');
    const r = run(['import', '--file', file]);
    expect(r.code).toBe(0);
    expect(r.json.summary).toBe('+1 ~1 -1');
    expect(r.json.text).toMatch(/\n\+ k9 «новая» \(c1\)/);
    expect(r.json.text).toMatch(/\n~ k1 колонка c1→c3; заголовок «старый» → «новый»/);
    expect(r.json.text).toMatch(/\n- k2 «k2» \(c2\)/);
    expect(r.json.written).toBe(false);
    expect(fs.readFileSync(board, 'utf8')).toBe(raw);
  });

  it('--apply пишет, сохраняет чужие поля и идемпотентен при повторе', () => {
    makeBoard([
      CARD('k1', 'c1', {
        title: 'старый',
        note: 'живой note',
        comments: [{ id: 'm1', content: 'живой комментарий', source: 'agent', author: 'subagent:lead', createdAt: '2026-12-12T00:00:00.000Z' }],
      }),
      CARD('k2', 'c2'),
    ]);
    const cards = readBoard().cards;
    const file = importFile(desiredBoard([
      { ...cards[0], columnId: 'c3', title: 'новый' },
      CARD('k9', 'c1', { title: 'новая' }),
    ]));
    const first = run(['import', '--file', file, '--apply']);
    expect(first.code).toBe(0);
    expect(first.json.written).toBe(true);
    expect(first.json.applied.counts).toEqual({ added: 1, changed: 1, removed: 1 });
    const after = readBoard();
    expect(after.cards.map((c) => c.id).sort()).toEqual(['k1', 'k9']);
    expect(cardOf('k1')).toMatchObject({ columnId: 'c3', title: 'новый', note: 'живой note' });
    expect(cardOf('k1').comments).toHaveLength(1);
    const revision = after.revision;
    const second = run(['import', '--file', file, '--apply']);
    expect(second.code).toBe(0);
    expect(second.json.summary).toBe('+0 ~0 -0');
    expect(second.json.written).toBe(false);
    expect(readBoard().revision).toBe(revision);
  });

  it('битый JSON - отказ, доска не тронута', () => {
    makeBoard([CARD('k1')]);
    const file = path.join(dir, 'broken.json');
    fs.writeFileSync(file, '{ это не json', 'utf8');
    const raw = fs.readFileSync(board, 'utf8');
    const r = run(['import', '--file', file]);
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/не читается как JSON/);
    expect(fs.readFileSync(board, 'utf8')).toBe(raw);
  });

  it('карточка в неизвестной колонке - отказ с именем колонки', () => {
    makeBoard([CARD('k1')]);
    const desired = desiredBoard([...readBoard().cards, CARD('k9', 'c9')]);
    desired.columns = [...desired.columns, { id: 'c9', title: 'Чужая' }];
    const file = importFile(desired);
    const raw = fs.readFileSync(board, 'utf8');
    const r = run(['import', '--file', file, '--apply']);
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/c9/);
    expect(fs.readFileSync(board, 'utf8')).toBe(raw);
  });

  it('в store-режиме --apply пишет в store и не трогает файл доски', () => {
    // Маркер миграции: после импорта карточек в store больше, чем в файле, и без маркера
    // CLI честно вернулся бы к файлу («доска в store перенесена неполно»).
    makeProject({ db: 'complete', marker: { complete: true } });
    const raw = fs.readFileSync(board, 'utf8');
    const cards = readBoard().cards;
    const file = importFile(desiredBoard([
      { ...cards[0], columnId: 'c3' },
      cards[1],
      CARD('k3', 'c2', { title: 'новая в store' }),
    ]));
    const r = run(['import', '--file', file, '--apply']);
    expect(r.code).toBe(0);
    expect(r.json.written).toBe(true);
    expect(fs.readFileSync(board, 'utf8')).toBe(raw);
    expect(storeCard('k1').columnId).toBe('review');
    expect(storeCard('k3').columnId).toBe('in_progress');
    const again = run(['import', '--file', file, '--apply']);
    expect(again.code).toBe(0);
    expect(again.json.summary).toBe('+0 ~0 -0');
  });
});

/* ---------- export (k5252): доска через serializeBoard, фильтр колонки, файл ---------- */

describe('kanban.mjs: export', () => {
  beforeEach(() => {
    dir = null;
    board = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
    board = null;
  });

  it('полный экспорт байт-в-байт равен .dsh-kanban.json', () => {
    makeBoard([
      CARD('k1', 'c1'),
      CARD('k2', 'c2', {
        priority: 'P2',
        comments: [{ id: 'm1', content: 'заметка ревью', source: 'agent', author: 'subagent:lead', createdAt: '2026-12-12T00:00:00.000Z' }],
      }),
    ]);
    const raw = fs.readFileSync(board, 'utf8');
    const r = captured(['export']);
    expect(r.code).toBe(0);
    expect(r.stdout).toBe(raw);
    expect(r.stdout).toBe(serializeBoard(JSON.parse(raw)));
    expect(r.stderr).toBe('');
  });

  it('--column фильтрует карточки по id и по заголовку, колонки остаются', () => {
    makeBoard([CARD('k1', 'c1'), CARD('k2', 'c2'), CARD('k3', 'c2')]);
    const byId = JSON.parse(captured(['export', '--column', 'c2']).stdout);
    expect(byId.cards.map((c) => c.id)).toEqual(['k2', 'k3']);
    expect(byId.columns.length).toBe(4);
    const byTitle = JSON.parse(captured(['export', '--column', 'In Progress']).stdout);
    expect(byTitle.cards.map((c) => c.id)).toEqual(['k2', 'k3']);
  });

  it('неизвестная колонка отвергается со списком колонок', () => {
    makeBoard([CARD('k1')]);
    const r = captured(['export', '--column', 'c99']);
    expect(r.code).not.toBe(0);
    expect(r.stderr).toMatch(/Колонка «c99» не найдена/);
    expect(r.stderr).toMatch(/c1 \(Todo\)/);
  });

  it('--json отдаёт валидный pretty JSON всей доски', () => {
    makeBoard([CARD('k1', 'c1')]);
    const r = captured(['export', '--json']);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('\n  ');
    expect(JSON.parse(r.stdout)).toEqual(readBoard());
  });

  it('--out пишет файл и не меняет доску', () => {
    makeBoard([CARD('k1', 'c1'), CARD('k2', 'c2')]);
    const raw = fs.readFileSync(board, 'utf8');
    const out = path.join(dir, 'exported.json');
    const r = captured(['export', '--out', out]);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout).out).toBe(out);
    expect(fs.readFileSync(out, 'utf8')).toBe(raw);
    expect(fs.readFileSync(board, 'utf8')).toBe(raw);
    expect(readBoard().cards.length).toBe(2);
  });

  it('в store-режиме экспортирует доску store, файл доски не трогает', () => {
    makeProject({ db: 'complete' });
    const raw = fs.readFileSync(board, 'utf8');
    const r = captured(['export']);
    expect(r.code).toBe(0);
    const exported = JSON.parse(r.stdout);
    expect(exported.cards.map((c) => c.id)).toEqual(['k1', 'k2']);
    expect(exported.columns.map((c) => c.id)).toEqual(['c1', 'c2', 'c3', 'c4']);
    expect(fs.readFileSync(board, 'utf8')).toBe(raw);
    expect(r.stderr).toBe('');
  });
});

/* ---------- релизы (k5260): kanban release list/show ---------- */

/** Релизы store: два релиза, две карточки в первом - для чисел и колонок в выводе. */
const seedReleases = () => {
  const store = openStore({ file: STORE_FILE() });
  try {
    store.cards.releases.create({
      id: 'rel-1', name: '2026-12', sourceBranch: 'dev', releaseBranch: 'release-2026-12', targetBranch: 'main',
      status: 'running', createdAt: '2026-12-01T10:00:00.000Z',
    });
    store.cards.releases.create({
      id: 'rel-2', name: '2026-11', sourceBranch: 'dev', releaseBranch: 'release-2026-11', targetBranch: 'main',
      status: 'done', createdAt: '2026-11-01T10:00:00.000Z', pushedAt: '2026-11-05T12:00:00.000Z',
    });
    store.cards.update('k1', { releaseId: 'rel-1' });
    store.cards.update('k2', { releaseId: 'rel-1' });
  } finally {
    store.close();
  }
};

describe('kanban.mjs: релизы (k5260)', () => {
  beforeEach(() => {
    dir = null;
    board = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
    board = null;
  });

  it('release list показывает релизы store с числом карточек и датами', () => {
    makeProject({ db: 'complete' });
    seedReleases();
    const r = captured(['release', 'list']);
    expect(r.code).toBe(0);
    expect(r.json.file).toBe(STORE_FILE());
    expect(r.json.count).toBe(2);
    // store отдаёт релизы по created_at: старый rel-2 (2026-11) идёт первым.
    expect(r.json.releases).toEqual([
      expect.objectContaining({
        id: 'rel-2', name: '2026-11', status: 'done', cards: 0, pushedAt: '2026-11-05T12:00:00.000Z',
      }),
      expect.objectContaining({
        id: 'rel-1', name: '2026-12', status: 'running', cards: 2, createdAt: '2026-12-01T10:00:00.000Z', pushedAt: null,
      }),
    ]);
    expect(r.json.text).toMatch(/rel-1/);
    expect(r.json.text).toMatch(/2026-12/);
    expect(r.json.text).toMatch(/2026-12-01T10:00:00.000Z/);
  });

  it('release list --json отдаёт данные без текстовой таблицы', () => {
    makeProject({ db: 'complete' });
    seedReleases();
    const r = run(['release', 'list', '--json']);
    expect(r.code).toBe(0);
    expect(r.json.text).toBeUndefined();
    expect(r.json.releases).toHaveLength(2);
  });

  it('release list без релизов - пустая таблица с подсказкой', () => {
    makeProject({ db: 'complete' });
    const r = run(['release', 'list']);
    expect(r.code).toBe(0);
    expect(r.json.count).toBe(0);
    expect(r.json.releases).toEqual([]);
    expect(r.json.text).toMatch(/id\s+версия\s+статус/);
    expect(r.json.text).toMatch(/релизов нет/);
  });

  it('release show отдаёт релиз и его карточки с колонками', () => {
    makeProject({ db: 'complete' });
    seedReleases();
    const r = run(['release', 'show', 'rel-1']);
    expect(r.code).toBe(0);
    expect(r.json.release).toMatchObject({
      id: 'rel-1', name: '2026-12', status: 'running', sourceBranch: 'dev', releaseBranch: 'release-2026-12', targetBranch: 'main',
    });
    expect(r.json.cards).toEqual([
      expect.objectContaining({ id: 'k1', columnId: 'todo', columnTitle: 'Todo' }),
      expect.objectContaining({ id: 'k2', columnId: 'in_progress', columnTitle: 'In Progress' }),
    ]);
    expect(r.json.text).toMatch(/Релиз rel-1 «2026-12» \[running\]/);
    expect(r.json.text).toMatch(/k1\s+\[todo\/Todo\]/);
  });

  it('release show --json без текста', () => {
    makeProject({ db: 'complete' });
    seedReleases();
    const r = run(['release', 'show', 'rel-1', '--json']);
    expect(r.code).toBe(0);
    expect(r.json.text).toBeUndefined();
    expect(r.json.cards).toHaveLength(2);
  });

  it('release show неизвестного id - отказ с кодом 2', () => {
    makeProject({ db: 'complete' });
    seedReleases();
    const r = run(['release', 'show', 'rel-404']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/не найден/);
  });

  it('release list без store - отказ: релизы живут только в store', () => {
    makeProject();
    const r = run(['release', 'list']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/только в store/);
  });

  it('release без подкоманды - отказ код 2', () => {
    makeProject({ db: 'complete' });
    const r = run(['release']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/подкоманда release/);
  });
});

/* ---------- история карточки (k5284): kanban history ---------- */

/** События store: три у k1 (разные виды и акторы) и одно у k2 - для порядка, --limit и пустой карточки. */
const seedEvents = () => {
  const store = openStore({ file: STORE_FILE() });
  try {
    store.events.append({
      kind: 'started', cardId: 'k1', agent: 'coder-1', actor: 'agent', payload: { agent: 'coder-1' }, ts: '2026-12-18T10:00:00.000Z',
    });
    store.events.append({
      kind: 'stage', cardId: 'k1', actor: 'agent', payload: { stage: 'implement', sec: 120 }, ts: '2026-12-18T10:05:00.000Z',
    });
    store.events.append({ kind: 'done', cardId: 'k1', actor: 'lead', ts: '2026-12-18T10:10:00.000Z' });
    store.events.append({
      kind: 'blocked', cardId: 'k2', actor: 'system', payload: { reason: 'стенд' }, ts: '2026-12-18T10:15:00.000Z',
    });
  } finally {
    store.close();
  }
};

describe('kanban.mjs: история карточки (k5284)', () => {
  beforeEach(() => {
    dir = null;
    board = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
    board = null;
  });

  it('history - лента карточки по возрастанию id: время, тип, актор, payload', () => {
    makeProject({ db: 'complete' });
    seedEvents();
    const r = run(['history', 'k1']);
    expect(r.code).toBe(0);
    expect(r.json.count).toBe(3);
    expect(r.json.events.map((e) => e.id)).toEqual([1, 2, 3]);
    expect(r.json.events.map((e) => e.kind)).toEqual(['started', 'stage', 'done']);
    expect(r.json.text).toMatch(/#1\s+2026-12-18T10:00:00\.000Z\s+started\s+agent/);
    expect(r.json.text).toMatch(/"stage":"implement"/);
    expect(r.json.text).toMatch(/#3\s+\S+\s+done\s+lead/);
    // Чужая карточка в ленту не попадает.
    expect(r.json.text).not.toMatch(/blocked/);
  });

  it('history --limit отдаёт первые N событий', () => {
    makeProject({ db: 'complete' });
    seedEvents();
    const r = run(['history', 'k1', '--limit', '2']);
    expect(r.code).toBe(0);
    expect(r.json.count).toBe(2);
    expect(r.json.events.map((e) => e.kind)).toEqual(['started', 'stage']);
  });

  it('history --json отдаёт события без текстовой ленты', () => {
    makeProject({ db: 'complete' });
    seedEvents();
    const r = run(['history', 'k1', '--json']);
    expect(r.code).toBe(0);
    expect(r.json.text).toBeUndefined();
    expect(r.json.events).toHaveLength(3);
    expect(r.json.events[1]).toMatchObject({ kind: 'stage', actor: 'agent', payload: { stage: 'implement', sec: 120 } });
  });

  it('history карточки без событий - «событий нет» и код 0', () => {
    makeProject({ db: 'complete' });
    const r = run(['history', 'k2']);
    expect(r.code).toBe(0);
    expect(r.json.count).toBe(0);
    expect(r.json.events).toEqual([]);
    expect(r.json.text).toMatch(/событий нет/);
  });

  it('history неизвестной карточки - отказ с кодом 2', () => {
    makeProject({ db: 'complete' });
    const r = run(['history', 'k404']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/не найден/);
  });

  it('history --limit без числа - отказ код 2', () => {
    makeProject({ db: 'complete' });
    seedEvents();
    const r = run(['history', 'k1', '--limit']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/--limit/);
  });

  it('history без store - отказ: события живут только в store', () => {
    makeProject();
    const r = run(['history', 'k1']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/только в store/);
  });
});

describe('kanban.mjs: предупреждение о панели (k4576)', () => {
  beforeEach(() => {
    dir = null;
    board = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
    board = null;
  });

  it('пишущая команда предупреждает в stderr, stdout остаётся JSON', () => {
    makeBoard([CARD('k1')]);
    const r = captured(['move', 'k1', 'c2']);
    expect(r.code).toBe(0);
    expect(r.stderr).toMatch(/панель доски - единственный писатель/);
    expect(JSON.parse(r.stdout).to).toBe('c2');
  });

  it('чтение не предупреждает', () => {
    makeBoard([CARD('k1')]);
    const r = captured(['list']);
    expect(r.code).toBe(0);
    expect(r.stderr).toBe('');
  });

  it('status без --apply не предупреждает, с --apply предупреждает', () => {
    makeBoard([CARD('k1', 'c2', { note: 'Задача: tasks/t.md' })]);
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tasks', 't.md'), '# Задача\nStatus: READY\n', 'utf8');
    expect(captured(['status']).stderr).toBe('');
    expect(captured(['status', '--apply']).stderr).toMatch(/панель доски - единственный писатель/);
  });
});
