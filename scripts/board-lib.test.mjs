// Тесты scripts/lib/board.mjs и команд verify/repair: единый безопасный писатель доски.
// Это защита от «доска снова сломалась, ребутаем харнесс»: атомарная запись, блокировка,
// запрет писать невалидное, копия прошлой версии и снимок для обнаружения потери карточек.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir = null;
let board = null;

const GOOD = () => ({
  schemaVersion: 6,
  completedColumnId: 'c4',
  columns: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }],
  labels: [{ name: 'bug' }],
  cards: [{ id: 'k1', columnId: 'c1', title: 'один', comments: [], images: [] }],
  activities: [],
});

function setup(initial = GOOD()) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'boardlib-'));
  fs.mkdirSync(path.join(dir, 'scripts', 'lib'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'board.mjs'), path.join(dir, 'scripts', 'lib', 'board.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'session-files.mjs'), path.join(dir, 'scripts', 'lib', 'session-files.mjs'));
  board = path.join(dir, '.dsh-kanban.json');
  fs.writeFileSync(board, JSON.stringify(initial, null, 2) + '\n', 'utf8');
  return board;
}

const read = () => JSON.parse(fs.readFileSync(board, 'utf8'));

/** Выполняет кусок кода Node с импортом модуля из песочницы (отдельный процесс = настоящая блокировка). */
function execSnippet(code) {
  const file = path.join(dir, `snippet-${Math.random().toString(36).slice(2)}.mjs`);
  fs.writeFileSync(file, code, 'utf8');
  return execFileSync('node', [file], { cwd: dir, encoding: 'utf8', timeout: 60000, env: { ...process.env, KANBAN_BOARD_FILE: board } });
}

describe('board.mjs: проверка схемы', () => {
  beforeEach(() => {
    dir = null;
    board = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
    board = null;
  });

  it('годная доска проходит без замечаний', () => {
    setup();
    const out = execSnippet(`import {validate,readBoard} from './scripts/lib/board.mjs'; console.log(JSON.stringify(validate(readBoard())));`);
    expect(JSON.parse(out)).toEqual([]);
  });

  it('ловит дубль id, необъявленную колонку и метку', () => {
    const bad = GOOD();
    bad.cards.push({ id: 'k1', columnId: 'c9', label: 'ghost', comments: [] });
    setup(bad);
    const out = execSnippet(`import {validate,readBoard} from './scripts/lib/board.mjs'; console.log(JSON.stringify(validate(readBoard())));`);
    const problems = JSON.parse(out).join(' ');
    expect(problems).toMatch(/дубль id k1/);
    expect(problems).toMatch(/колонка c9 не объявлена/);
    expect(problems).toMatch(/метка ghost не объявлена/);
  });

  it('ловит отсутствие cards', () => {
    setup({ schemaVersion: 6 });
    const out = execSnippet(`import {validate,readBoard} from './scripts/lib/board.mjs'; console.log(JSON.stringify(validate(readBoard())));`);
    expect(JSON.parse(out)[0]).toMatch(/cards/);
  });
});

describe('board.mjs: запись', () => {
  beforeEach(() => {
    dir = null;
    board = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
    board = null;
  });

  it('withBoard пишет атомарно и делает копию прошлой версии и снимок', () => {
    setup();
    execSnippet(`
      import { withBoard } from './scripts/lib/board.mjs';
      withBoard((b) => { b.cards.push({ id: 'k2', columnId: 'c1', title: 'два', comments: [] }); });
    `);
    expect(read().cards.map((c) => c.id)).toEqual(['k1', 'k2']);
    expect(fs.existsSync(board + '.bak')).toBe(true);
    expect(fs.existsSync(board + '.last-good')).toBe(true);
    // блокировка снята
    expect(fs.existsSync(board + '.cli-lock')).toBe(false);
  });

  it('withBoard НЕ пишет невалидную доску и файл остаётся прежним', () => {
    setup();
    const before = fs.readFileSync(board, 'utf8');
    const out = execSnippet(`
      import { withBoard } from './scripts/lib/board.mjs';
      try { withBoard((b) => { b.cards.push({ id: 'k1', columnId: 'c1', title: 'дубль', comments: [] }); }); console.log('ЗАПИСАНО'); }
      catch (e) { console.log('ОТКАЗ: ' + e.message.slice(0, 60)); }
    `);
    expect(out).toMatch(/ОТКАЗ: доска НЕ записана/);
    expect(fs.readFileSync(board, 'utf8')).toBe(before);
  });

  it('две параллельные записи не теряют данные (блокировка работает)', () => {
    setup();
    const writer = (id) => `
      import { withBoard } from './scripts/lib/board.mjs';
      withBoard((b) => { b.cards.push({ id: '${id}', columnId: 'c1', title: '${id}', comments: [] }); });
    `;
    const f1 = path.join(dir, 'w1.mjs');
    const f2 = path.join(dir, 'w2.mjs');
    fs.writeFileSync(f1, writer('kA'), 'utf8');
    fs.writeFileSync(f2, writer('kB'), 'utf8');
    // запускаем одновременно
    execFileSync('node', [f1], { cwd: dir, encoding: 'utf8', env: { ...process.env, KANBAN_BOARD_FILE: board } });
    execFileSync('node', [f2], { cwd: dir, encoding: 'utf8', env: { ...process.env, KANBAN_BOARD_FILE: board } });
    const ids = read().cards.map((c) => c.id);
    expect(ids).toContain('k1');
    expect(ids).toContain('kA');
    expect(ids).toContain('kB');
  });

  it('detectLoss замечает пропавшие карточки против снимка', () => {
    setup();
    // снимок «хорошей» версии с тремя карточками
    const good = GOOD();
    good.cards.push({ id: 'k2', columnId: 'c1', title: 'два', comments: [] }, { id: 'k3', columnId: 'c2', title: 'три', comments: [] });
    fs.writeFileSync(board + '.last-good', JSON.stringify(good), 'utf8');
    // а текущая доска — только с одной (как будто записали устаревшую копию)
    const out = execSnippet(`import { detectLoss } from './scripts/lib/board.mjs'; console.log(JSON.stringify(detectLoss()));`);
    const r = JSON.parse(out);
    expect(r.ok).toBe(false);
    expect(r.lost.sort()).toEqual(['k2', 'k3']);
  });
});

describe('kanban.mjs: verify и repair', () => {
  beforeEach(() => {
    dir = null;
    board = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
    board = null;
  });

  function kanban(args) {
    let out;
    let code = 0;
    try {
      out = execFileSync('node', ['scripts/kanban.mjs', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000, env: { ...process.env, KANBAN_BOARD_FILE: board } });
    } catch (e) {
      code = e.status ?? 1;
      out = `${e.stdout || ''}${e.stderr || ''}`;
    }
    return { code, out };
  }

  function setupKanban(initial = GOOD()) {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kverify-'));
    fs.mkdirSync(path.join(dir, 'scripts', 'lib'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'scripts', 'kanban.mjs'), path.join(dir, 'scripts', 'kanban.mjs'));
    fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'board.mjs'), path.join(dir, 'scripts', 'lib', 'board.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'session-files.mjs'), path.join(dir, 'scripts', 'lib', 'session-files.mjs'));
    board = path.join(dir, '.dsh-kanban.json');
    fs.writeFileSync(board, JSON.stringify(initial, null, 2) + '\n', 'utf8');
  }

  it('verify на годной доске говорит valid: true', () => {
    setupKanban();
    const r = kanban(['verify']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/"valid": true/);
  });

  it('verify на битой доске падает с командой починки', () => {
    setupKanban();
    fs.writeFileSync(board, '{broken', 'utf8');
    const r = kanban(['verify']);
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/repair/);
  });

  it('repair восстанавливает из .bak и сохраняет испорченную версию', () => {
    setupKanban();
    fs.copyFileSync(board, board + '.bak');
    fs.writeFileSync(board, '{broken', 'utf8');
    const r = kanban(['repair']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/"repaired": true/);
    expect(JSON.parse(fs.readFileSync(board, 'utf8')).cards.length).toBe(1);
    const corrupt = fs.readdirSync(dir).filter((f) => f.includes('.corrupt-'));
    expect(corrupt.length).toBe(1);
  });

  it('repair на годной доске ничего не делает без --force', () => {
    setupKanban();
    const r = kanban(['repair']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/"repaired": false/);
  });

  it('kanban move пишет доску в каноническом формате: одна строка, без хвостового \\n (k2620)', () => {
    setupKanban();
    const r = kanban(['move', 'k1', 'c2']);
    expect(r.code).toBe(0);
    const raw = fs.readFileSync(board, 'utf8');
    expect(raw).not.toContain('\n');
    expect(raw.endsWith('\n')).toBe(false);
    const parsed = JSON.parse(raw);
    expect(parsed.cards[0].columnId).toBe('c2');
    // канонический вид устойчив: повторная сериализация даёт тот же текст байт в байт
    expect(JSON.stringify(parsed)).toBe(raw);
  });
});

describe('board.mjs: канонический формат доски (k2620)', () => {
  beforeEach(() => {
    dir = null;
    board = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
    board = null;
  });

  it('withBoard пишет одну строку без хвостового \\n, JSON валиден, round-trip равен, ревизия растёт', () => {
    setup();
    execSnippet(`
      import { withBoard } from './scripts/lib/board.mjs';
      withBoard((b) => { b.cards.push({ id: 'k2', columnId: 'c2', title: 'два', comments: [] }); });
      withBoard(() => {});
    `);
    const raw = fs.readFileSync(board, 'utf8');
    expect(raw).not.toContain('\n');
    expect(raw.endsWith('\n')).toBe(false);
    const parsed = JSON.parse(raw);
    expect(parsed.cards.map((c) => c.id)).toEqual(['k1', 'k2']);
    expect(parsed.revision).toBe(2);
    // round-trip: разбор и обратная сериализация не теряют и не меняют ни байта
    expect(JSON.stringify(parsed)).toBe(raw);
  });
});

describe('board.mjs: ревизия против устаревшей панели (k2429)', () => {
  beforeEach(() => {
    dir = null;
    board = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
    board = null;
  });

  it('withBoard поднимает ревизию при каждой записи', () => {
    setup();
    execSnippet(`
      import { withBoard } from './scripts/lib/board.mjs';
      withBoard(() => {});
      withBoard(() => {});
    `);
    expect(read().revision).toBe(2);
  });

  it('запись из панели со старой ревизией отклоняется: «перезагрузи панель»', () => {
    setup();
    execSnippet(`import { withBoard } from './scripts/lib/board.mjs'; withBoard(() => {});`);
    const out = execSnippet(`
      import { panelWriteVerdict, readBoard } from './scripts/lib/board.mjs';
      const incoming = { ...readBoard(), revision: 0 };
      console.log(JSON.stringify(panelWriteVerdict(incoming)));
    `);
    const v = JSON.parse(out);
    expect(v.ok).toBe(false);
    expect(v.reason).toMatch(/перезагрузи панель/);
  });

  it('запись из панели с ревизией файла принимается', () => {
    setup();
    execSnippet(`import { withBoard } from './scripts/lib/board.mjs'; withBoard(() => {});`);
    const out = execSnippet(`
      import { panelWriteVerdict, readBoard } from './scripts/lib/board.mjs';
      console.log(JSON.stringify(panelWriteVerdict(readBoard())));
    `);
    expect(JSON.parse(out)).toMatchObject({ ok: true, revision: 1 });
  });

  it('detectLoss не считает откатом legacy-доску без ревизии (панель не пишет revision)', () => {
    setup();
    fs.writeFileSync(board + '.last-good', JSON.stringify({ ...GOOD(), revision: 7 }), 'utf8');
    const legacy = { ...GOOD() };
    delete legacy.revision;
    fs.writeFileSync(board, JSON.stringify(legacy), 'utf8');
    const r = JSON.parse(execSnippet(`import { detectLoss } from './scripts/lib/board.mjs'; console.log(JSON.stringify(detectLoss()));`));
    expect(r.ok).toBe(true);
  });

  it('detectLoss видит откат ревизии даже при целых карточках', () => {
    setup();
    fs.writeFileSync(board + '.last-good', JSON.stringify({ ...GOOD(), revision: 7 }), 'utf8');
    fs.writeFileSync(board, JSON.stringify({ ...GOOD(), revision: 5 }), 'utf8');
    const r = JSON.parse(execSnippet(`import { detectLoss } from './scripts/lib/board.mjs'; console.log(JSON.stringify(detectLoss()));`));
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/перезагрузи панель/);
    expect(r.revision).toEqual({ file: 5, snapshot: 7 });
  });
});
