// Тесты scripts/metrics.mjs: сводка по доске — цикл «создана → закрыта», возраст открытых,
// метки и фильтр --stale.
// Это прибор, по которому судят о скорости процесса, поэтому проверяем не «запустился»,
// а ЧИСЛА: что попадает в цикл, что нет, и как считается медиана.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir = null;

const MIN = 60_000;
const iso = (offsetMin) => new Date(Date.now() + offsetMin * MIN).toISOString();

/** Карточка: createdAt/closedAfterMin задаются в минутах ОТНОСИТЕЛЬНО сейчас. */
const card = (id, columnId, { createdMin = -100, closedMin = null, label = null, title = id } = {}) => ({
  id,
  columnId,
  title,
  label,
  note: '',
  comments: [],
  images: [],
  createdAt: iso(createdMin),
  ...(closedMin === null ? {} : { completedAt: iso(closedMin) }),
});

function makeBoard(cards) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-'));
  fs.mkdirSync(path.join(dir, 'scripts', 'lib'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'metrics.mjs'), path.join(dir, 'scripts', 'metrics.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'board.mjs'), path.join(dir, 'scripts', 'lib', 'board.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'session-files.mjs'), path.join(dir, 'scripts', 'lib', 'session-files.mjs'));
  const board = path.join(dir, '.dsh-kanban.json');
  fs.writeFileSync(board, JSON.stringify({ schemaVersion: 6, completedColumnId: 'c4', columns: [], labels: [], cards }), 'utf8');
  return board;
}

function run(args = ['--json']) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/metrics.mjs', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  let json = null;
  try {
    json = JSON.parse(out);
  } catch {
    /* не JSON (текстовый режим или ошибка) */
  }
  return { code, json, raw: out };
}

describe('metrics.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('считает карточки по колонкам', () => {
    makeBoard([card('k1', 'c1'), card('k2', 'c2'), card('k3', 'c4', { closedMin: -10 }), card('k4', 'c4', { closedMin: -5 })]);
    const j = run().json;
    expect(j.total).toBe(4);
    expect(j.byColumn).toEqual({ c1: 1, c2: 1, c4: 2 });
  });

  it('цикл считается только по карточкам Done с ОБОИМИ датами', () => {
    makeBoard([
      card('k1', 'c4', { createdMin: -100, closedMin: -40 }), // 60 мин
      card('k2', 'c4', { createdMin: -50, closedMin: -30 }), // 20 мин
      card('k3', 'c4', { createdMin: -80 }), // закрыта, но без completedAt → не в цикле
      card('k4', 'c2', { createdMin: -90, closedMin: -10 }), // не Done → не в цикле
    ]);
    const j = run().json;
    expect(j.cycleMinutes.n).toBe(2);
    expect(j.cycleMinutes.min).toBe(20);
    expect(j.cycleMinutes.max).toBe(60);
  });

  it('отрицательный цикл (closedAt раньше createdAt) отбрасывается', () => {
    makeBoard([
      card('k1', 'c4', { createdMin: -10, closedMin: -50 }), // «−40»
      card('k2', 'c4', { createdMin: -100, closedMin: -80 }), // 20
    ]);
    const j = run().json;
    expect(j.cycleMinutes.n).toBe(1);
    expect(j.cycleMinutes.min).toBe(20);
  });

  it('медиана для чётного n берётся верхняя (поведение stat, закрепляем как есть)', () => {
    // значения 10 и 40 → s[floor(2/2)] = s[1] = 40
    makeBoard([
      card('k1', 'c4', { createdMin: -50, closedMin: -40 }), // 10
      card('k2', 'c4', { createdMin: -100, closedMin: -60 }), // 40
    ]);
    const j = run().json;
    expect(j.cycleMinutes.median).toBe(40);
    expect(j.cycleMinutes.avg).toBe(25);
  });

  it('группирует цикл по меткам', () => {
    makeBoard([
      card('k1', 'c4', { createdMin: -100, closedMin: -70, label: 'bug' }), // 30
      card('k2', 'c4', { createdMin: -100, closedMin: -80, label: 'bug' }), // 20
      card('k3', 'c4', { createdMin: -100, closedMin: -90, label: 'New Feature' }), // 10
      card('k4', 'c4', { createdMin: -100, closedMin: -95 }), // без метки
    ]);
    const j = run().json;
    expect(j.byLabel.bug.n).toBe(2);
    expect(j.byLabel.bug.min).toBe(20);
    expect(j.byLabel['New Feature'].n).toBe(1);
    expect(j.byLabel['-'].n).toBe(1); // без метки
  });

  it('открытые: возраст есть, oldest отсортированы по возрасту и не больше пяти', () => {
    const cards = [];
    for (let i = 1; i <= 7; i++) cards.push(card(`k${i}`, 'c1', { createdMin: -i * 10 }));
    makeBoard(cards);
    const j = run().json;
    expect(j.open.count).toBe(7);
    expect(j.open.oldest.length).toBe(5);
    const ages = j.open.oldest.map((c) => c.ageMin);
    expect(ages).toEqual([...ages].sort((a, b) => b - a));
    expect(ages[0]).toBeGreaterThanOrEqual(70);
  });

  it('--stale отбирает застрявшие по возрасту', () => {
    makeBoard([card('k1', 'c1', { createdMin: -120 }), card('k2', 'c2', { createdMin: -5 })]);
    const j = run(['--json', '--stale', '60']).json;
    expect(j.open.stale.length).toBe(1);
    expect(j.open.stale[0]).toMatch(/k1/);
  });

  it('без --stale список застрявших пуст', () => {
    makeBoard([card('k1', 'c1', { createdMin: -120 })]);
    expect(run().json.open.stale).toEqual([]);
  });

  it('KANBAN_BOARD_FILE переопределяет путь к доске', () => {
    makeBoard([card('k1', 'c1')]);
    const other = path.join(dir, 'other-board.json');
    fs.writeFileSync(other, JSON.stringify({ cards: [card('z1', 'c2'), card('z2', 'c3')] }), 'utf8');
    const out = execFileSync('node', ['scripts/metrics.mjs', '--json'], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, KANBAN_BOARD_FILE: other },
    });
    expect(JSON.parse(out).total).toBe(2);
  });

  it('текстовый режим печатает сводку по колонкам', () => {
    makeBoard([card('k1', 'c1'), card('k2', 'c4', { closedMin: -5 })]);
    const r = run([]);
    expect(r.code).toBe(0);
    expect(r.raw).toMatch(/доска: 2 карточек/);
    expect(r.raw).toMatch(/Todo 1/);
    expect(r.raw).toMatch(/открытых: 1/);
  });
});
