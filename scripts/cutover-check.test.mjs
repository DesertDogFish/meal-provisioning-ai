// k4975: cutover-чеклист - фикстуры полной/неполной/битой БД, панель старой доски и статус CI.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openDatabase } from './lib/store/db.mjs';
import { openStore } from './lib/store/index.mjs';
import {
  DEFAULT_QUIET_MIN, boardCommentCount, ciVerdict, compareMigrationCounts, cutoverPlan,
  panelVerdict, parseArgs, renderReport, runCutoverCheck,
} from './cutover-check.mjs';

// Фиксированное «сейчас»: mtime доски и свежесть CI считаются от него, а не от часов прогона.
const NOW = new Date('2026-12-18T12:00:00.000Z');
const MIN = 60_000;

const card = (id, columnId, extra = {}) => ({
  id,
  columnId,
  title: 'карточка ' + id,
  note: 'Задача: tasks/' + id + '.md',
  priority: 'medium',
  createdAt: '2026-12-01T10:00:00.000Z',
  comments: [],
  images: [],
  ...extra,
});

function boardFixture(cards = [
  card('k1', 'c1', {
    comments: [
      { id: 'm1', content: 'отчёт: тесты 3/3', source: 'agent', createdAt: '2026-12-01T11:00:00.000Z' },
      { id: 'm2', content: 'вопрос владельцу', source: 'human', createdAt: '2026-12-01T12:00:00.000Z' },
    ],
  }),
  card('k2', 'c2'),
  card('k3', 'c3'),
]) {
  return {
    schemaVersion: 6,
    completedColumnId: 'c4',
    columns: [
      { id: 'c3467', title: 'Triage' },
      { id: 'c1', title: 'Todo' },
      { id: 'c2', title: 'In Progress' },
      { id: 'c3', title: 'Review' },
      { id: 'c4', title: 'Done' },
    ],
    labels: [],
    cards,
  };
}

const TASK_FILES = {
  k1: '# Задача k1\n\nStatus: READY\n',
  k2: '# Задача k2\n\nStatus: IN_PROGRESS\n',
  k3: '# Задача k3\n\nStatus: REVIEW\n',
};

let dir;
let dbFile;
let boardFile;
let ciFile;

const writeBoard = (board = boardFixture()) => fs.writeFileSync(boardFile, JSON.stringify(board));
const setBoardAge = (minutes) => {
  const t = new Date(NOW.getTime() - minutes * MIN);
  fs.utimesSync(boardFile, t, t);
};
const writeCi = (status) => fs.writeFileSync(ciFile, JSON.stringify(status));
const greenCi = () => ({ red: false, conclusion: 'success', jobs: [], sha: 'abc123def456', at: NOW.toISOString(), runUrl: 'https://ci/run/1' });

/**
 * БД в состоянии «миграция прошла»: колонки, карточки как на доске, комментарии m1/m2,
 * открытый замер k2 и маркер migration.complete/counts в settings.
 */
function seedDb({
  cards = [['k1', 'todo'], ['k2', 'in_progress'], ['k3', 'review']],
  openMeasurements = ['k2'],
  marker = true,
  counts = { cards: 3, comments: 2, measurements: 1 },
  comments = ['m1', 'm2'],
} = {}) {
  const store = openStore({ file: dbFile });
  for (const [id, position] of [['todo', 0], ['in_progress', 1], ['review', 2], ['done', 3]]) {
    store.columns.save({ id, title: id, position });
  }
  for (const [id, columnId] of cards) {
    store.cards.create({ id, columnId, title: 'карточка ' + id, createdAt: '2026-12-01T10:00:00.000Z' });
  }
  for (const id of comments) {
    store.cards.addComment({ id, cardId: 'k1', author: 'agent', source: 'agent', text: 'комментарий ' + id, createdAt: '2026-12-01T11:00:00.000Z' });
  }
  for (const id of openMeasurements) {
    store.measurements.add({ cardId: id, agent: 'coder-' + id, startTs: '2026-12-18T10:00:00.000Z' });
  }
  store.close();
  const raw = openDatabase({ file: dbFile });
  const put = (key, value) => raw.prepare('INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)')
    .run(key, JSON.stringify(value), NOW.toISOString());
  if (marker !== null) put('migration.complete', marker);
  if (counts !== null) put('migration.counts', counts);
  raw.close();
}

const run = (overrides = {}) => runCutoverCheck({
  root: dir, dbFile, boardFile, ciStatusFile: ciFile, panelOff: true, now: NOW, headSha: 'abc123def456', ...overrides,
});

const checkById = (report, id) => report.checks.find((check) => check.id === id);

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cutover-check-'));
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
  dbFile = path.join(dir, '.dsh', 'orchestrator.db');
  boardFile = path.join(dir, '.dsh-kanban.json');
  ciFile = path.join(dir, 'tmp', 'ci-status.json');
  for (const [id, text] of Object.entries(TASK_FILES)) fs.writeFileSync(path.join(dir, 'tasks', id + '.md'), text);
  writeBoard();
  setBoardAge(30);
  writeCi(greenCi());
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('runCutoverCheck: фикстуры', () => {
  it('полная БД → ГОТОВО, все проверки ок, exit 0', () => {
    seedDb();
    const report = run();
    expect(report.ready).toBe(true);
    expect(report.exitCode).toBe(0);
    expect(report.summary).toBe('ГОТОВО');
    expect(report.fails).toBe(0);
    expect(report.checks.map((check) => check.id)).toEqual(['db', 'marker', 'counts', 'status-drift', 'panel', 'in-progress', 'ci']);
    expect(report.checks.filter((check) => check.status !== 'ok')).toEqual([]);
  });

  it('не меняет БД и доску: read-only соединение и чтение файлов', () => {
    seedDb();
    const dbBefore = fs.readFileSync(dbFile);
    const boardBefore = fs.readFileSync(boardFile);
    run();
    expect(fs.readFileSync(dbFile).equals(dbBefore)).toBe(true);
    expect(fs.readFileSync(boardFile).equals(boardBefore)).toBe(true);
  });

  it('неполная БД → НЕ ГОТОВО с пунктами и exit 1', () => {
    seedDb({ openMeasurements: [], marker: false, counts: { cards: 5, comments: 2, measurements: 3 } });
    const report = run();
    expect(report.ready).toBe(false);
    expect(report.exitCode).toBe(1);
    expect(report.summary).toMatch(/^НЕ ГОТОВО: /);
    expect(checkById(report, 'db').status).toBe('ok');
    expect(checkById(report, 'marker').status).toBe('fail');
    expect(checkById(report, 'marker').detail).toContain('migration.complete');
    expect(checkById(report, 'counts').status).toBe('fail');
    expect(checkById(report, 'counts').detail).toContain('карточки: migration.counts=5, в БД=3');
    expect(checkById(report, 'counts').detail).toContain('карточки: migration.counts=5, на доске=3');
    expect(checkById(report, 'in-progress').status).toBe('fail');
    expect(checkById(report, 'in-progress').detail).toContain('k2');
  });

  it('нет маркера migration.counts → counts fail даже при сходящейся БД', () => {
    seedDb({ counts: null });
    const report = run();
    expect(checkById(report, 'marker').status).toBe('ok');
    expect(checkById(report, 'counts').status).toBe('fail');
    expect(checkById(report, 'counts').detail).toContain('migration.counts');
  });

  it('свежий mtime доски → panel fail; --panel-off снимает проверку', () => {
    seedDb();
    setBoardAge(1);
    const blocked = run({ panelOff: false });
    expect(blocked.ready).toBe(false);
    expect(checkById(blocked, 'panel').status).toBe('fail');
    const off = run({ panelOff: true });
    expect(off.ready).toBe(true);
    expect(checkById(off, 'panel').detail).toContain('--panel-off');
  });

  it('битая БД → fail «не открывается», остальные проверки «не проверить»', () => {
    fs.mkdirSync(path.dirname(dbFile), { recursive: true });
    fs.writeFileSync(dbFile, 'это не sqlite, а просто текст');
    const report = run();
    expect(report.ready).toBe(false);
    expect(checkById(report, 'db').status).toBe('fail');
    expect(checkById(report, 'db').detail).toMatch(/не открывается/);
    expect(checkById(report, 'marker').detail).toContain('не проверить');
    expect(checkById(report, 'counts').detail).toContain('не проверить');
    expect(checkById(report, 'in-progress').detail).toContain('не проверить');
  });

  it('нет файла БД → fail с путём', () => {
    const report = run();
    expect(checkById(report, 'db').status).toBe('fail');
    expect(checkById(report, 'db').detail).toContain(dbFile);
    expect(report.ready).toBe(false);
  });

  it('ручной Status расходится с колонкой → status-drift fail', () => {
    seedDb();
    fs.writeFileSync(path.join(dir, 'tasks', 'k1.md'), '# k1\n\nStatus: IN_PROGRESS\n');
    const report = run();
    expect(checkById(report, 'status-drift').status).toBe('fail');
    expect(checkById(report, 'status-drift').detail).toContain('k1');
    expect(report.ready).toBe(false);
  });

  it('красный свежий CI → fail; отсутствующий статус → warn и ГОТОВО', () => {
    seedDb();
    writeCi({ red: true, conclusion: 'failure', jobs: ['frontend-tests'], sha: 'abc123def456', at: NOW.toISOString() });
    const red = run();
    expect(checkById(red, 'ci').status).toBe('fail');
    expect(checkById(red, 'ci').detail).toContain('frontend-tests');
    expect(red.ready).toBe(false);
    fs.rmSync(ciFile);
    const absent = run();
    expect(checkById(absent, 'ci').status).toBe('warn');
    expect(absent.ready).toBe(true);
    expect(absent.summary).toBe('ГОТОВО');
  });
});

describe('чистые правила', () => {
  it('compareMigrationCounts печатает числа обеих сторон и требует все три ключа', () => {
    const mismatch = compareMigrationCounts({
      markerCounts: { cards: 2, comments: 1, measurements: 1 },
      dbCounts: { cards: 3, comments: 0, measurements: 2 },
      boardCounts: { cards: 3, comments: 0 },
    });
    expect(mismatch.ok).toBe(false);
    expect(mismatch.problems).toEqual([
      'карточки: migration.counts=2, в БД=3',
      'карточки: migration.counts=2, на доске=3',
      'комментарии: migration.counts=1, в БД=0',
      'комментарии: migration.counts=1, на доске=0',
      'замеры: migration.counts=1, в БД=2',
    ]);
    const missing = compareMigrationCounts({ markerCounts: { cards: 3 }, dbCounts: { cards: 3, comments: 0, measurements: 0 } });
    expect(missing.ok).toBe(false);
    expect(missing.problems.join(' ')).toContain('нет целого comments');
    expect(missing.problems.join(' ')).toContain('нет целого measurements');
    expect(compareMigrationCounts({ markerCounts: null }).ok).toBe(false);
    const clean = compareMigrationCounts({
      markerCounts: { cards: 3, comments: 2, measurements: 1 },
      dbCounts: { cards: 3, comments: 2, measurements: 1 },
      boardCounts: { cards: 3, comments: 2 },
    });
    expect(clean).toMatchObject({ ok: true, problems: [] });
  });

  it('panelVerdict: порог тишины, явный флаг, отсутствие mtime', () => {
    expect(panelVerdict({ mtimeMs: NOW.getTime() - 5 * MIN, now: NOW }).status).toBe('fail');
    expect(panelVerdict({ mtimeMs: NOW.getTime() - DEFAULT_QUIET_MIN * MIN, now: NOW }).status).toBe('ok');
    expect(panelVerdict({ panelOff: true, mtimeMs: NOW.getTime(), now: NOW }).status).toBe('ok');
    expect(panelVerdict({ mtimeMs: null, now: NOW }).status).toBe('fail');
  });

  it('ciVerdict: красный свежий - fail, устаревший/чужой/идущий/пустой - warn', () => {
    const fresh = { at: NOW.toISOString(), sha: 'aaa', red: true, jobs: ['e2e'] };
    expect(ciVerdict(null, { now: NOW }).status).toBe('warn');
    expect(ciVerdict(fresh, { now: NOW }).status).toBe('fail');
    expect(ciVerdict(fresh, { now: NOW, headSha: 'bbb' }).status).toBe('warn');
    expect(ciVerdict(fresh, { now: new Date(NOW.getTime() + 2 * 86_400_000) }).status).toBe('warn');
    expect(ciVerdict({ red: false, conclusion: 'in_progress', at: NOW.toISOString() }, { now: NOW }).status).toBe('warn');
    expect(ciVerdict({ red: false, conclusion: 'success', at: NOW.toISOString() }, { now: NOW }).status).toBe('ok');
    expect(ciVerdict({ red: false, conclusion: 'success', at: NOW.toISOString(), sha: 'aaa' }, { now: NOW, headSha: 'bbb' }).status).toBe('warn');
  });

  it('parseArgs: дефолты, флаги и ошибки', () => {
    expect(parseArgs([])).toMatchObject({ json: false, panelOff: false, quietMin: DEFAULT_QUIET_MIN });
    expect(parseArgs(['--json', '--panel-off', '--quiet-min', '15', '--db', 'a.db', '--board', 'b.json']))
      .toMatchObject({ json: true, panelOff: true, quietMin: 15, dbFile: 'a.db', boardFile: 'b.json' });
    expect(() => parseArgs(['--quiet-min', 'abc'])).toThrow(/quiet-min/);
    expect(() => parseArgs(['--unknown'])).toThrow(/неизвестный аргумент/);
    expect(() => parseArgs(['--db'])).toThrow(/нужно значение/);
  });

  it('boardCommentCount суммирует комментарии карточек', () => {
    expect(boardCommentCount(boardFixture())).toBe(2);
    expect(boardCommentCount({ cards: [{}, { comments: [1] }, { comments: [1, 2] }] })).toBe(3);
    expect(boardCommentCount(null)).toBe(0);
  });

  it('план переключения содержит backup, откат и запрет коммита БД', () => {
    const plan = cutoverPlan();
    expect(plan.switch.length).toBeGreaterThanOrEqual(3);
    expect(plan.switch.join(' ')).toContain('backup');
    expect(plan.rollback.join(' ')).toMatch(/restore|восстановить/);
    expect(plan.commit.join(' ')).toContain('.dsh/orchestrator.db');
  });

  it('renderReport печатает таблицу, итог и план', () => {
    seedDb();
    const lines = renderReport(run());
    const text = lines.join('\n');
    expect(text).toContain('ИТОГ: ГОТОВО');
    expect(text).toContain('проверка');
    expect(text).toContain('План переключения:');
    expect(text).toContain('Откат:');
  });
});

describe('CLI', () => {
  it('--json печатает только JSON, exit 1 при fail и exit 0 при готовности', () => {
    const script = path.resolve('scripts/cutover-check.mjs');
    const args = [script, '--json', '--panel-off', '--root', dir, '--db', dbFile, '--board', boardFile, '--ci-status', ciFile];
    const missing = spawnSync(process.execPath, args, { encoding: 'utf8' });
    expect(missing.status).toBe(1);
    const parsed = JSON.parse(missing.stdout);
    expect(parsed.ready).toBe(false);

    seedDb();
    const ready = spawnSync(process.execPath, args, { encoding: 'utf8' });
    expect(ready.status).toBe(0);
    expect(JSON.parse(ready.stdout).summary).toBe('ГОТОВО');
  });
});
