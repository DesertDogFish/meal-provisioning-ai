#!/usr/bin/env node
/**
 * test_kanban_cli.mjs — тесты CLI доски (scripts/kanban.mjs).
 *
 * Запуск: node scripts/test_kanban_cli.mjs
 *
 * ВАЖНО: настоящий .dsh-kanban.json НЕ трогается. Каждый тест делает копию доски
 * во временном каталоге и гоняет CLI через KANBAN_BOARD_FILE против этой копии.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const CLI = path.join(HERE, 'kanban.mjs');
const REAL_BOARD = path.join(REPO_ROOT, '.dsh-kanban.json');
const REAL_BOARD_REVISION_BEFORE = fs.statSync(REAL_BOARD).mtimeMs + ':' + fs.statSync(REAL_BOARD).size;

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kanban-cli-test-'));
let boardsCreated = 0;

/** Тестовое состояние: одна карточка с посторонними полями, 4 колонки. */
function makeCleanBoard(extra = {}) {
  const file = path.join(tmpRoot, 'board-' + ++boardsCreated + '.json');
  const board = {
    schemaVersion: 6,
    completedColumnId: 'c4',
    columns: [
      { id: 'c1', title: 'Todo' },
      { id: 'c2', title: 'In Progress' },
      { id: 'c3', title: 'Review' },
      { id: 'c4', title: 'Done' },
    ],
    labels: [{ name: 'bug', color: '#f87171' }],
    cards: [
      {
        id: 'k1',
        columnId: 'c1',
        title: 'Существующий тикет',
        note: 'заметка',
        label: 'bug',
        dueDate: null,
        createdAt: '2026-12-01T00:00:00.000Z',
        createdBy: 'agent',
        comments: [{ id: 'm7', content: 'старый комментарий', source: 'agent', createdAt: '2026-12-01T00:01:00.000Z' }],
        images: [{ attachmentId: 'att-1', path: 'fake.png' }],
        customFieldUnknownToCli: { keep: true },
        ...extra,
      },
    ],
  };
  fs.writeFileSync(file, JSON.stringify(board, null, 2) + '\n', 'utf8');
  return file;
}

/** Запуск CLI; возвращает { code, stdout, stderr, json }. */
function runCli(args, board) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      cwd: REPO_ROOT,
      env: { ...process.env, KANBAN_BOARD_FILE: board },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', reject);
    child.on('close', (code) => {
      let json;
      try {
        json = JSON.parse(stdout);
      } catch {
        json = null;
      }
      resolve({ code, stdout, stderr, json });
    });
  });
}

const readBoard = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const cardById = (board, id) => board.cards.find((c) => c.id === id);

/* ---------- тесты ---------- */

test('new: создаёт тикет в c1, id попадает в list', async () => {
  const file = makeCleanBoard();
  const created = await runCli(['new', '--title', 'Новый тикет из теста', '--note', 'заметка теста'], file);
  assert.equal(created.code, 0, 'new упал: ' + created.stderr);
  assert.equal(created.json.command, 'new');
  assert.match(created.json.id, /^k\d+$/, 'id должен быть вида k<число>');
  assert.equal(created.json.columnId, 'c1');

  const listed = await runCli(['list'], file);
  assert.equal(listed.code, 0, listed.stderr);
  const ids = listed.json.cards.map((c) => c.id);
  assert.ok(ids.includes(created.json.id), 'list не содержит новый тикет');
  assert.ok(listed.json.text.includes(created.json.id), 'таблица не содержит id нового тикета');
  assert.ok(listed.json.text.includes('Новый тикет из теста'), 'таблица не содержит заголовок');

  const board = readBoard(file);
  const card = cardById(board, created.json.id);
  assert.equal(card.note, 'заметка теста');
  assert.equal(card.completedAt, null);
  assert.deepEqual(card.comments, []);
});

test('new: --note @file читает заметку из файла', async () => {
  const file = makeCleanBoard();
  const noteFile = path.join(tmpRoot, 'note-' + Date.now() + '.md');
  fs.writeFileSync(noteFile, '# Заголовок\n\nтело из файла\n', 'utf8');
  const created = await runCli(['new', '--title', 'Тикет с note из файла', '--note', '@' + noteFile], file);
  assert.equal(created.code, 0, created.stderr);
  const card = cardById(readBoard(file), created.json.id);
  assert.match(card.note, /тело из файла/);
});

test('comment: добавляет запись с автором subagent:<имя> и уникальным id', async () => {
  const file = makeCleanBoard();
  const res = await runCli(['comment', 'k1', '--author', 'subagent:coder-u', '--text', 'сделано: scripts/kanban.mjs:12'], file);
  assert.equal(res.code, 0, res.stderr);
  assert.equal(res.json.comments, 2, 'комментариев должно стать 2');

  const board = readBoard(file);
  const card = cardById(board, 'k1');
  const added = card.comments[card.comments.length - 1];
  assert.equal(added.content, 'сделано: scripts/kanban.mjs:12');
  assert.equal(added.source, 'agent', 'плагин доски принимает только human|agent');
  assert.equal(added.author, 'subagent:coder-u', 'автор сохраняется отдельным полем');
  assert.ok(added.createdAt, 'нет createdAt у комментария');
  assert.notEqual(added.id, 'm7', 'id комментария должен быть новым');
  assert.equal(card.comments[0].id, 'm7', 'старый комментарий не должен меняться');

  const shown = await runCli(['show', 'k1'], file);
  assert.equal(shown.code, 0, shown.stderr);
  assert.ok(shown.json.text.includes('subagent:coder-u'), 'show не показывает автора');
  assert.ok(shown.json.text.includes('сделано: scripts/kanban.mjs:12'), 'show не показывает текст');
});

test('comment: без --author автор по умолчанию subagent', async () => {
  const file = makeCleanBoard();
  const res = await runCli(['comment', 'k1', '--text', 'без автора'], file);
  assert.equal(res.code, 0, res.stderr);
  const card = cardById(readBoard(file), 'k1');
  // Без --author автор «subagent:subagent», source для плагина всегда human|agent.
  assert.equal(card.comments.at(-1).source, 'agent');
  assert.equal(card.comments.at(-1).author, 'subagent:subagent');
});

test('move: меняет columnId и снимает completedAt при возврате из Done', async () => {
  const file = makeCleanBoard();
  const toReview = await runCli(['move', 'k1', 'c3'], file);
  assert.equal(toReview.code, 0, toReview.stderr);
  assert.equal(cardById(readBoard(file), 'k1').columnId, 'c3');

  await runCli(['move', 'k1', 'c4'], file);
  assert.ok(cardById(readBoard(file), 'k1').completedAt, 'move в c4 должен ставить completedAt');

  const back = await runCli(['move', 'k1', 'c2'], file);
  assert.equal(back.code, 0, back.stderr);
  const card = cardById(readBoard(file), 'k1');
  assert.equal(card.columnId, 'c2');
  assert.equal(card.completedAt, null, 'возврат из Done должен снимать completedAt');
});

test('list --column фильтрует по колонке', async () => {
  const file = makeCleanBoard();
  await runCli(['move', 'k1', 'c3'], file);
  const c1 = await runCli(['list', '--column', 'c1'], file);
  const c3 = await runCli(['list', '--column', 'c3'], file);
  assert.equal(c1.code, 0, c1.stderr);
  assert.equal(c1.json.total, 0);
  assert.equal(c3.json.total, 1);
  assert.equal(c3.json.cards[0].id, 'k1');
});

test('done: ставит c4 и completedAt, комментарий добавляется', async () => {
  const file = makeCleanBoard();
  const res = await runCli(['done', 'k1', '--author', 'subagent:coder-u', '--text', 'готово, тест зелёный'], file);
  assert.equal(res.code, 0, res.stderr);
  const board = readBoard(file);
  const card = cardById(board, 'k1');
  assert.equal(card.columnId, 'c4');
  assert.ok(card.completedAt, 'done должен ставить completedAt');
  assert.ok(!Number.isNaN(Date.parse(card.completedAt)), 'completedAt должен быть валидной датой');
  assert.equal(card.comments.at(-1).content, 'готово, тест зелёный');
  assert.equal(card.comments.at(-1).source, 'agent');
  assert.equal(card.comments.at(-1).author, 'subagent:coder-u');
});

test('done без --text не добавляет комментарий, но закрывает', async () => {
  const file = makeCleanBoard();
  const res = await runCli(['done', 'k1'], file);
  assert.equal(res.code, 0, res.stderr);
  const card = cardById(readBoard(file), 'k1');
  assert.equal(card.columnId, 'c4');
  assert.equal(card.comments.length, 1, 'комментариев не должно прибавиться');
  assert.ok(card.completedAt);
});

test('неизвестная колонка и неизвестный тикет: код 1 и русская ошибка', async () => {
  const file = makeCleanBoard();
  const badCol = await runCli(['move', 'k1', 'c9'], file);
  assert.equal(badCol.code, 1);
  assert.match(badCol.stderr, /Неизвестная колонка «c9»/);
  assert.match(badCol.stderr, /c1, c2, c3, c4/);

  const badId = await runCli(['show', 'k999999'], file);
  assert.equal(badId.code, 1);
  assert.match(badId.stderr, /Тикет «k999999» не найден/);

  const badCmd = await runCli(['frobnicate'], file);
  assert.equal(badCmd.code, 1);
  assert.match(badCmd.stderr, /Неизвестная команда/);

  // Доска после ошибок не должна измениться.
  const board = readBoard(file);
  assert.equal(cardById(board, 'k1').columnId, 'c1');
});

test('не теряет поля, которых CLI не знает (images, createdBy, кастомные)', async () => {
  const file = makeCleanBoard();
  await runCli(['comment', 'k1', '--text', 'проверка сохранности'], file);
  await runCli(['move', 'k1', 'c4'], file);
  const card = cardById(readBoard(file), 'k1');
  assert.deepEqual(card.images, [{ attachmentId: 'att-1', path: 'fake.png' }]);
  assert.equal(card.createdBy, 'agent');
  assert.deepEqual(card.customFieldUnknownToCli, { keep: true });
  assert.equal(card.label, 'bug');
  assert.equal(card.createdAt, '2026-12-01T00:00:00.000Z');

  const board = readBoard(file);
  assert.equal(board.schemaVersion, 6);
  assert.equal(board.completedColumnId, 'c4');
  assert.deepEqual(board.labels, [{ name: 'bug', color: '#f87171' }]);
});

test('5 параллельных comment: все записи на месте, файл валиден', async () => {
  const file = makeCleanBoard();
  const texts = ['альфа', 'бета', 'гамма', 'дельта', 'эпсилон'];
  const results = await Promise.all(
    texts.map((t, i) => runCli(['comment', 'k1', '--author', 'subagent:par-' + i, '--text', t], file)),
  );
  for (const [i, res] of results.entries()) {
    assert.equal(res.code, 0, 'комментарий ' + i + ' упал: ' + res.stderr);
  }

  const raw = fs.readFileSync(file, 'utf8');
  assert.doesNotThrow(() => JSON.parse(raw), 'файл доски после параллельных записей не парсится');
  const card = cardById(JSON.parse(raw), 'k1');
  assert.equal(card.comments.length, 6, 'должно быть 6 комментариев (1 старый + 5 параллельных)');
  const contents = card.comments.map((c) => c.content);
  for (const t of texts) assert.ok(contents.includes(t), 'потерян комментарий «' + t + '»');
  const ids = card.comments.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, 'id комментариев должны быть уникальны');
  assert.deepEqual(card.images, [{ attachmentId: 'att-1', path: 'fake.png' }], 'параллельная запись стёрла images');
  const leftoverLocks = fs.readdirSync(tmpRoot).filter((f) => f.endsWith('.cli-lock'));
  assert.deepEqual(leftoverLocks, [], 'после работы не должно остаться lock-каталогов');
});

test('параллельно из смешанных команд: new+comment+move не портят доску', async () => {
  const file = makeCleanBoard();
  const ops = [
    runCli(['comment', 'k1', '--text', 'c1'], file),
    runCli(['new', '--title', 'параллельный тикет A'], file),
    runCli(['comment', 'k1', '--text', 'c2'], file),
    runCli(['new', '--title', 'параллельный тикет B'], file),
    runCli(['move', 'k1', 'c2'], file),
  ];
  const results = await Promise.all(ops);
  for (const res of results) assert.equal(res.code, 0, res.stderr);

  const board = readBoard(file);
  const flat = board.cards.flatMap((c) => (c.comments || []).map((m) => m.id));
  assert.equal(new Set(flat).size, flat.length, 'id комментариев пересеклись между карточками');
  assert.equal(cardById(board, 'k1').columnId, 'c2');
  assert.equal(board.cards.filter((c) => c.title.startsWith('параллельный тикет')).length, 2);
});

/* ---------- итог: настоящая доска не тронута ---------- */

test.after(() => {
  const after = fs.statSync(REAL_BOARD).mtimeMs + ':' + fs.statSync(REAL_BOARD).size;
  assert.equal(after, REAL_BOARD_REVISION_BEFORE, 'настоящий .dsh-kanban.json изменился во время теста!');
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});
