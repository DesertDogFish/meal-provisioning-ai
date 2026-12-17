// Тесты scripts/kanban.mjs: CLI доски для субагентов (у них нет kanban_* инструментов).
// Доска подменяется через KANBAN_BOARD_FILE, поэтому реальный .dsh-kanban.json не трогается.
// Проверяем главное для источника правды: переходы с completedAt, комментарии, отказы на
// неверных входах (не молчаливое пропускание) и то, что блокировка снимается.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir = null;
let board = null;

function makeBoard(cards = []) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kcli-'));
  fs.mkdirSync(path.join(dir, 'scripts', 'lib'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'scripts', 'rules'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'kanban.mjs'), path.join(dir, 'scripts', 'kanban.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'board.mjs'), path.join(dir, 'scripts', 'lib', 'board.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'session-files.mjs'), path.join(dir, 'scripts', 'lib', 'session-files.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'rules', 'task-status.mjs'), path.join(dir, 'scripts', 'rules', 'task-status.mjs'));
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
      env: { ...process.env, KANBAN_BOARD_FILE: board },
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

  const captured = (args) => {
    const r = spawnSync(process.execPath, ['scripts/kanban.mjs', ...args], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 60000,
      env: { ...process.env, KANBAN_BOARD_FILE: board },
    });
    return { code: r.status, stdout: r.stdout, stderr: r.stderr };
  };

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
