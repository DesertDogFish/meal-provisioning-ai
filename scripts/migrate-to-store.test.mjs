// k4847: F миграция доски и журналов в store - сверка чисел, идемпотентность, dry-run без записи.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openStore } from '../dsh-orchestrator/lib/store/index.mjs';
import { readMigrationMarker } from '../dsh-orchestrator/lib/store/settings.mjs';
import {
  buildPlan, complexityFromNote, estimateMinutesFromNote, mapPriority, minutesByCard, orderParentsFirst, parentFromNote, parseArgs,
  parseMetricsLog, parseRetroLog, planRetro, planSettings, requiresAck, runMigration, taskFileFromNote, typeFromLabel,
} from '../dsh-orchestrator/lib/cli/migrate-to-store.mjs';
import { SEMANTIC_COLUMN_IDS, semanticColumnId } from '../dsh-orchestrator/lib/guard/lib/board.mjs';
import { LEGACY_COLUMN_IDS as STORE_LEGACY_COLUMN_IDS, SEMANTIC_COLUMN_IDS as STORE_SEMANTIC_COLUMN_IDS } from '../dsh-orchestrator/lib/store/db.mjs';

// 1x1 PNG: store проверяет mime и размер, но файл должен существовать.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

const boardCard = (id, extra = {}) => ({
  id,
  columnId: 'c1',
  title: 'карточка ' + id,
  note: 'Задача: tasks/' + id + '.md',
  priority: 'medium',
  createdAt: '2026-12-01T10:00:00.000Z',
  createdBy: 'agent',
  comments: [],
  images: [],
  ...extra,
});

function boardFixture() {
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
    labels: [{ name: 'bug', color: '#f87171' }, { name: 'tech', color: '#38bdf8' }],
    cards: [
      boardCard('k1', {
        label: 'bug',
        priority: 'high',
        dueDate: '2026-12-20',
        note: 'Задача: tasks/k1.md\nОценка: C3 · 30 мин',
        comments: [
          { id: 'm1', content: 'обязательный отчёт: тесты 3/3', source: 'agent', createdAt: '2026-12-01T11:00:00.000Z' },
          { id: 'm2', content: 'вопрос владельцу', source: 'human', createdAt: '2026-12-01T12:00:00.000Z' },
        ],
        images: [{ attachmentId: 'att-1', path: 'img/shot.png' }],
      }),
      boardCard('k2', {
        columnId: 'c3467',
        priority: null,
        comments: [{ id: 'm3', content: 'длинный: ' + 'x'.repeat(2500), source: 'agent', createdAt: '2026-12-02T11:00:00.000Z' }],
      }),
      boardCard('k3', { columnId: 'c4', priority: 'low', completedAt: '2026-12-04T10:00:00.000Z' }),
      boardCard('k4', { columnId: 'c3', note: 'Задача: tasks/k4.md\nРодитель: k1 (tasks/k1.md)' }),
      boardCard('k5', { columnId: 'c3467', priority: 'urgent', note: 'без файла задачи' }),
    ],
  };
}

const archiveCard = (id, extra = {}) => boardCard(id, {
  columnId: 'c4',
  completedAt: '2026-12-05T10:00:00.000Z',
  archivedAt: '2026-12-06T10:00:00.000Z',
  ...extra,
});

function archiveFixture() {
  return { archivedAt: '2026-12-06T10:00:00.000Z', cards: [archiveCard('k9')] };
}

const METRICS = [
  { kind: 'start', ts: '2026-12-10T09:00:00.000Z', card: 'k1', role: 'coder', agent: 'coder-t', model: 'm/x', estimate_min: 45, complexity: 3 },
  { kind: 'stage', ts: '2026-12-10T09:10:00.000Z', agent: 'coder-t', name: 'study', sec: 600 },
  { kind: 'stage-start', ts: '2026-12-10T09:05:00.000Z', agent: 'coder-t', name: 'implement', mode: ['code'] },
  { kind: 'stage', ts: '2026-12-10T09:20:00.000Z', agent: 'coder-t', name: 'implement', sec: 300, mode: ['code'], start_ts: '2026-12-10T09:05:00.000Z' },
  { kind: 'finish', ts: '2026-12-10T09:45:00.000Z', start_ts: '2026-12-10T09:00:00.000Z', card: 'k1', agent: 'coder-t', work_min: 40, total_min: 45 },
  { kind: 'start', ts: '2026-12-10T10:00:00.000Z', card: 'k-orphan', agent: 'coder-z', model: 'm/y' },
  { kind: 'stage-start', ts: '2026-12-10T10:05:00.000Z', agent: 'coder-z', name: 'tests' },
];

// Одна строка на итерацию: минуты берутся отсюда, когда в тексте ретро их нет.
const METRICS_LOG = [
  '| 2026-12-10 | k3 | 30 | 0 | 1 | 0 | 0 | 5 | — | — | [этапы: не применимо] |',
  '| 2026-12-10 | k9 | 12 | 0 | 1 | 0 | 0 | 5 | — | — | [этапы: не применимо] |',
].join('\n');

const RETRO = [
  '# Журнал улучшений',
  '',
  '## Итерация 401 · k1',
  'Снято: 2026-12-10T12:00:00.000Z',
  '',
  'k1: сделано. Урок: один.',
  '',
  '## Итерация 402 · k2',
  'Снято: 2026-12-10T13:00:00.000Z',
  '',
  'k2: сделано. итого 30 мин.',
  '',
  '## Итерация 403 · k3',
  'Снято: 2026-12-10T14:00:00.000Z',
  '',
  'k3: сделано, без итога минут в тексте.',
  '',
].join('\n');

const CONFIG = {
  pool: { models: [{ model: 'sub/x', count: 1, maxWorkers: 1, supportsImages: false }], branch: 'dev' },
  workers: { reviewWipLimit: 2 },
  agents: { maxSessionMinutes: 60 },
};

let dir;
let boardFile;
let metricsFile;
let retroFile;
let configFile;
let dbFile;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'migrate-to-store-'));
  boardFile = path.join(dir, '.dsh-kanban.json');
  metricsFile = path.join(dir, 'tasks', 'metrics-raw.jsonl');
  retroFile = path.join(dir, 'tasks', 'retro-log.md');
  configFile = path.join(dir, 'scripts', 'process-config.json');
  dbFile = path.join(dir, '.dsh', 'orchestrator.db');
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'img'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'img', 'shot.png'), PNG_1X1);
  fs.writeFileSync(boardFile, JSON.stringify(boardFixture()));
  fs.writeFileSync(metricsFile, METRICS.map((record) => JSON.stringify(record)).join('\n') + '\n');
  fs.writeFileSync(retroFile, RETRO);
  fs.writeFileSync(configFile, JSON.stringify(CONFIG));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const run = (overrides = {}) => runMigration({
  root: dir,
  dbFile,
  boardFile,
  metricsFile,
  retroFile,
  processConfigFile: configFile,
  ...overrides,
});

function dbCounts() {
  const db = new DatabaseSync(dbFile);
  try {
    const one = (sql) => Number(db.prepare(sql).get().n);
    return {
      cards: one('SELECT COUNT(*) AS n FROM cards'),
      comments: one('SELECT COUNT(*) AS n FROM card_comments'),
      attachments: one('SELECT COUNT(*) AS n FROM attachments'),
      measurements: one('SELECT COUNT(*) AS n FROM measurements'),
      settings: one('SELECT COUNT(*) AS n FROM settings'),
      events: one('SELECT COUNT(*) AS n FROM events'),
      receipts: one('SELECT COUNT(*) AS n FROM command_receipts'),
    };
  } finally {
    db.close();
  }
}

describe('преобразования источника', () => {
  it('приоритет доски: high→P0, medium→P1, low→P2, пусто и незнакомое→P2', () => {
    expect(mapPriority('high')).toBe('P0');
    expect(mapPriority('medium')).toBe('P1');
    expect(mapPriority('low')).toBe('P2');
    expect(mapPriority(null)).toBe('P2');
    expect(mapPriority('urgent')).toBe('P2');
  });

  it('C, минуты, родитель и файл задачи берутся из note', () => {
    expect(complexityFromNote('Задача: tasks/k1.md\nОценка: C3 · 30 мин')).toBe(3);
    expect(complexityFromNote('без оценки')).toBeNull();
    expect(estimateMinutesFromNote('Задача: tasks/k1.md\nОценка: C3 · 30 мин')).toBe(30);
    expect(estimateMinutesFromNote('Оценка: C2 · 7,5 мин')).toBe(8);
    expect(estimateMinutesFromNote('без оценки')).toBeNull();
    expect(parentFromNote('Родитель: k2928 (tasks/x.md)')).toBe('k2928');
    expect(parentFromNote('нет родителя')).toBeNull();
    expect(taskFileFromNote('Задача: tasks/k1.md\nКратко: x')).toBe('tasks/k1.md');
    expect(taskFileFromNote('без файла')).toBeNull();
  });

  it('requires_ack - по слову «обязательный», тип - bug по метке', () => {
    expect(requiresAck('обязательный отчёт')).toBe(true);
    expect(requiresAck('ОБЯЗАТЕЛЬНЫЙ шаг')).toBe(true);
    expect(requiresAck('обычный комментарий')).toBe(false);
    expect(typeFromLabel('bug')).toBe('bug');
    expect(typeFromLabel('tech')).toBe('feat');
    expect(typeFromLabel(null)).toBe('feat');
  });

  it('родитель встаёт раньше ребёнка, цикл ломается снятием parent_id', () => {
    const card = (id, parentId) => ({ input: { id, parentId, orderNo: parentId ? 1 : null } });
    const ordered = orderParentsFirst([card('child', 'parent'), card('parent', null)]);
    expect(ordered.cards.map((item) => item.input.id)).toEqual(['parent', 'child']);
    expect(ordered.conflicts).toEqual([]);
    const cycle = orderParentsFirst([card('a', 'b'), card('b', 'a')]);
    expect(cycle.conflicts).toEqual(['a']);
    expect(cycle.cards.find((item) => item.input.id === 'a').input.parentId).toBeNull();
  });
});

describe('план из источников', () => {
  const plan = () => buildPlan({
    board: boardFixture(),
    boardFile,
    metricsRecords: METRICS,
    retroText: RETRO,
    processConfig: CONFIG,
  });

  it('собирает карточки, комментарии, вложения, замеры, события и настройки', () => {
    const p = plan();
    expect(p.cards).toHaveLength(5);
    expect(p.comments).toHaveLength(3);
    expect(p.attachments).toHaveLength(1);
    expect(p.measurements).toHaveLength(2);
    expect(p.settings.map((setting) => setting.key)).toEqual([
      'pool.models', 'pool.branch', 'review.wipLimit', 'agents.maxSessionMinutes',
      'release.sourceBranch', 'release.targetBranch', 'release.branchPattern', 'release.ciTimeoutMin', 'release.pushBy',
    ]);
    // 3 comment_added + 2 started + 2 stage + 2 stage-start + 3 iteration_closed; settings_change пишется при импорте настройки.
    expect(p.events).toHaveLength(12);
    expect(parseRetroLog(RETRO)).toHaveLength(3);
    expect(parseRetroLog(RETRO)[1].totalMin).toBe(30);
  });

  it('карточка: семантическая колонка, priority, C, тип, метка в tags, done_at', () => {
    const p = plan();
    const byId = (id) => p.cards.find((card) => card.input.id === id).input;
    expect(byId('k1')).toMatchObject({
      columnId: 'todo', priority: 'P0', complexity: 3, estimateMin: 30, type: 'bug', tags: ['bug'],
      status: 'waiting', legacySource: 'tasks/k1.md', dueAt: '2026-12-20',
    });
    expect(byId('k2').columnId).toBe('triage');
    expect(byId('k3')).toMatchObject({ columnId: 'done', status: 'done', doneAt: '2026-12-04T10:00:00.000Z' });
    expect(byId('k4')).toMatchObject({ columnId: 'review', parentId: 'k1', orderNo: 1 });
    expect(byId('k5')).toMatchObject({ columnId: 'triage', priority: 'P2', legacySource: null });
  });

  it('поля complexity/estimateMinutes карточки главнее note-строки', () => {
    const board = boardFixture();
    const k1 = board.cards.find((card) => card.id === 'k1');
    k1.complexity = 2;
    k1.estimateMinutes = 10;
    const p = buildPlan({ board, boardFile, metricsRecords: [], retroText: RETRO, processConfig: CONFIG });
    expect(p.cards.find((card) => card.input.id === 'k1').input).toMatchObject({ complexity: 2, estimateMin: 10 });
  });

  it('Archive на доске: карточки попадают в archive, а не в triage (k5763)', () => {
    const board = boardFixture();
    board.columns.push({ id: 'c5287', title: 'Archive' });
    board.cards.push(boardCard('k6', { columnId: 'c5287', completedAt: '2026-12-10T10:00:00.000Z' }));
    const p = buildPlan({ board, boardFile, metricsRecords: [], retroText: RETRO, processConfig: CONFIG });
    expect(p.cards.find((card) => card.input.id === 'k6').input)
      .toMatchObject({ columnId: 'archive', status: 'done', doneAt: '2026-12-10T10:00:00.000Z' });
    expect(p.problems).toEqual([]);
  });

  it('доска без Archive: колонки прежние, triage на месте', () => {
    const p = plan();
    expect(p.columns.map((column) => column.id)).toEqual([...SEMANTIC_COLUMN_IDS]);
    expect(p.cards.find((card) => card.input.id === 'k2').input.columnId).toBe('triage');
  });

  it('пустая колонка без семантики: предупреждение, перенос не остановлен', () => {
    const board = boardFixture();
    board.columns.push({ id: 'c9', title: 'Legacy' });
    const p = buildPlan({ board, boardFile, metricsRecords: [], retroText: RETRO, processConfig: CONFIG });
    expect(p.problems).toEqual([]);
    expect(p.warnings.some((warning) => warning.includes('c9') && warning.includes('семантического id'))).toBe(true);
  });

  it('карточки в колонке без семантики: отказ с именем колонки, не triage', () => {
    const board = boardFixture();
    board.columns.push({ id: 'c9', title: 'Legacy' });
    board.cards.push(boardCard('k6', { columnId: 'c9' }));
    const p = buildPlan({ board, boardFile, metricsRecords: [], retroText: RETRO, processConfig: CONFIG });
    expect(p.problems.join('\n')).toMatch(/c9/);
    expect(p.cards.find((card) => card.input.id === 'k6').input.columnId).toBeNull();
  });

  it('комментарий: author/source, requires_ack, текст не обрезан 2000-лимитом', () => {
    const p = plan();
    const comment = (id) => p.comments.find((row) => row.input.id === id).input;
    expect(comment('m1')).toMatchObject({ source: 'agent', author: 'agent', requiresAck: true });
    expect(comment('m2')).toMatchObject({ source: 'human', author: 'owner', requiresAck: false });
    expect(comment('m3').text.length).toBeGreaterThan(2000);
  });

  it('замер: stage-записи в stages, finish закрывает замер, сирота остаётся без card_id', () => {
    const p = plan();
    const measured = p.measurements.find((row) => row.input.agent === 'coder-t').input;
    expect(measured.cardId).toBe('k1');
    expect(measured.stages.map((stage) => stage.name)).toEqual(['study', 'implement']);
    expect(measured.finishTs).toBe('2026-12-10T09:45:00.000Z');
    expect(measured.estimateMin).toBe(45);
    expect(measured.complexity).toBe(3);
    expect(p.measurements.find((row) => row.input.agent === 'coder-z').input.cardId).toBeNull();
    expect(p.warnings.some((warning) => warning.includes('нет на доске'))).toBe(true);
  });

  it('CLI: --apply и значения ключей разбираются, неизвестный аргумент - ошибка', () => {
    expect(parseArgs(['--apply', '--db', 'x.db', '--json'])).toMatchObject({ apply: true, dbFile: 'x.db', json: true });
    expect(parseArgs([]).apply).toBe(false);
    expect(() => parseArgs(['--wat'])).toThrow(/неизвестный аргумент/);
    expect(() => parseArgs(['--db'])).toThrow(/нужно значение/);
  });
});

describe('dry-run', () => {
  it('по умолчанию ничего не пишет и не создаёт БД', () => {
    const report = run();
    expect(report.mode).toBe('dry-run');
    expect(fs.existsSync(dbFile)).toBe(false);
    expect(report.exitCode).toBe(0);
    expect(report.reconciliation.map((row) => [row.name, row.source, row.db, row.planned])).toEqual([
      ['карточки', 5, 0, 5],
      ['комментарии', 3, 0, 3],
      ['вложения', 1, 0, 1],
      ['замеры', 2, 0, 2],
      ['настройки', 9, 0, 9],
      ['релизы', 1, 0, 1],
      ['привязки к релизам', 1, 0, 1],
      ['события', 12, 0, 12],
    ]);
  });

  it('на существующей БД показывает уже перенесённое и не меняет чисел', () => {
    expect(run({ apply: true }).exitCode).toBe(0);
    const before = dbCounts();
    const report = run();
    expect(report.db).toEqual({ cards: 5, comments: 3, attachments: 1, measurements: 2, settings: 9, releases: 1, releaseLinks: 1, events: 12 });
    expect(report.reconciliation.every((row) => row.planned === 0)).toBe(true);
    expect(dbCounts()).toEqual(before);
  });
});

describe('--apply', () => {
  it('переносит всё со сверкой N→N и снимает снапшот БД', () => {
    const boardBefore = fs.readFileSync(boardFile, 'utf8');
    const report = run({ apply: true });
    expect(report.exitCode).toBe(0);
    expect(report.problems).toEqual([]);
    expect(report.reconciliation.every((row) => row.ok)).toBe(true);
    expect(report.db).toEqual({ cards: 5, comments: 3, attachments: 1, measurements: 2, settings: 9, releases: 1, releaseLinks: 1, events: 12 });
    expect(report.snapshot && fs.existsSync(report.snapshot)).toBe(true);
    expect(report.snapshot.startsWith(path.join(dir, '.dsh', 'backups'))).toBe(true);
    // Доска не второй писатель: файл не изменился.
    expect(fs.readFileSync(boardFile, 'utf8')).toBe(boardBefore);

    const store = openStore({ file: dbFile });
    try {
      expect(store.cards.list()).toHaveLength(5);
      expect(store.cards.listByColumn('triage').map((card) => card.id).sort()).toEqual(['k2', 'k5']);
      expect(store.cards.get('k3').status).toBe('done');
      expect(store.cards.listComments('k1')).toHaveLength(2);
      const [attachment] = store.cards.listAttachments('k1');
      expect(fs.existsSync(path.join(dir, attachment.relPath))).toBe(true);
      expect(store.settings.get('pool.branch')).toBe('dev');
      expect(store.measurements.list()).toHaveLength(2);
      expect(store.columns.list()).toHaveLength(8);
      // 12 событий плана + 9 settings_change от импорта настроек.
      expect(store.events.list({ limit: 100 })).toHaveLength(21);
      expect(store.events.list({ kind: 'stage', limit: 100 }).filter((event) => event.payload?.at)).toHaveLength(2);
      expect(store.cards.releases.list()).toHaveLength(1);
      expect(store.cards.releases.get('legacy-2026-12').status).toBe('done');
      expect(store.cards.get('k3').releaseId).toBe('legacy-2026-12');
    } finally {
      store.close();
    }
  });

  it('повторный запуск не дублирует: created=0, числа те же, receipts не растут', () => {
    expect(run({ apply: true }).exitCode).toBe(0);
    const first = dbCounts();
    const second = run({ apply: true });
    expect(second.exitCode).toBe(0);
    expect(second.applied.cards).toMatchObject({ created: 0, existing: 5 });
    expect(second.applied.comments).toMatchObject({ created: 0, existing: 3 });
    expect(second.applied.measurements).toMatchObject({ created: 0, existing: 2 });
    expect(second.applied.events.created).toBe(0);
    expect(second.applied.settingsEvents).toBe(0);
    expect(second.applied.releases).toMatchObject({ created: 0, existing: 1 });
    expect(dbCounts()).toEqual(first);
  });

  it('после сверки N→N пишет маркер полноты с числами и временем (k4971)', () => {
    const report = run({ apply: true });
    expect(report.exitCode).toBe(0);
    expect(report.marker).toMatchObject({ complete: true, counts: { cards: 5, comments: 3, measurements: 2 } });
    expect(report.marker.at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    const store = openStore({ file: dbFile });
    try {
      expect(readMigrationMarker(store.settings)).toEqual(report.marker);
    } finally {
      store.close();
    }
  });

  it('dry-run маркер не пишет', () => {
    expect(run().marker).toBeNull();
  });

  it('откат транзакции не оставляет маркер: либо всё, либо ничего', () => {
    // Невалидное значение настройки падает уже внутри транзакции - вместе с данными откатывается маркер.
    fs.writeFileSync(configFile, JSON.stringify({ ...CONFIG, pool: { ...CONFIG.pool, branch: '' } }));
    expect(() => run({ apply: true })).toThrow(/pool\.branch/);
    const store = openStore({ file: dbFile });
    try {
      expect(readMigrationMarker(store.settings)).toBeNull();
    } finally {
      store.close();
    }
  });

  it('уже заданную настройку не перезаписывает', () => {
    expect(run({ apply: true }).exitCode).toBe(0);
    const store = openStore({ file: dbFile });
    try {
      store.settings.set('pool.branch', 'owner-branch');
    } finally {
      store.close();
    }
    const report = run({ apply: true });
    expect(report.applied.skippedSettings).toContain('pool.branch');
    const again = openStore({ file: dbFile });
    try {
      expect(again.settings.get('pool.branch')).toBe('owner-branch');
    } finally {
      again.close();
    }
  });

  it('отсутствующий файл вложения - красный стоп без создания БД', () => {
    fs.rmSync(path.join(dir, 'img', 'shot.png'));
    const report = run({ apply: true });
    expect(report.exitCode).toBe(1);
    expect(report.problems.join(' ')).toMatch(/вложение shot\.png: файла нет/);
    expect(fs.existsSync(dbFile)).toBe(false);
  });
});
describe('пробелы бэкфилла (k5002)', () => {
  const plan = (overrides = {}) => buildPlan({
    board: boardFixture(),
    boardFile,
    metricsRecords: [],
    retroText: RETRO,
    processConfig: CONFIG,
    ...overrides,
  });

  it('stage-start: событие stage с at, парный этап с startedAt, открытый - sec null', () => {
    const p = plan({ metricsRecords: METRICS });
    expect(p.events.filter((event) => event.input.payload?.at)).toHaveLength(2);
    const paired = p.measurements.find((row) => row.input.agent === 'coder-t').input;
    expect(paired.stages.find((stage) => stage.name === 'implement'))
      .toMatchObject({ sec: 300, startedAt: '2026-12-10T09:05:00.000Z' });
    const open = p.measurements.find((row) => row.input.agent === 'coder-z').input;
    expect(open.stages).toEqual([{ name: 'tests', sec: null, ts: '2026-12-10T10:05:00.000Z', mode: null, open: true }]);
  });

  it('ретро: totalMin из metrics-log, когда в тексте его нет', () => {
    const p = plan({ metricsLogTexts: [METRICS_LOG] });
    const closed = p.events.filter((event) => event.input.kind === 'iteration_closed');
    expect(closed).toHaveLength(3);
    expect(closed.find((event) => event.input.payload.card === 'k3').input.payload)
      .toMatchObject({ totalMin: 30, minutesSource: 'metrics-log' });
  });

  it('ретро без «Снято»: время из даты metrics-log, источник помечен', () => {
    const minutes = minutesByCard(parseMetricsLog(METRICS_LOG));
    const planned = planRetro([{ iteration: 112, card: 'k3', ts: '', totalMin: null }], { minutes });
    expect(planned.events[0].input.ts).toBe('2026-12-10T00:00:00.000Z');
    expect(planned.events[0].input.payload)
      .toMatchObject({ totalMin: 30, minutesSource: 'metrics-log', tsSource: 'metrics-log' });
  });

  it('карточка из архива доски восстанавливается по ссылке ретро-журнала', () => {
    const retro = RETRO + '\n## Итерация 404 · k9\nСнято: 2026-12-10T15:00:00.000Z\n\nk9: закрыт.\n';
    const p = plan({
      retroText: retro,
      archiveBoards: [{ file: 'tasks/board-archive-fixture.json', board: archiveFixture() }],
    });
    expect(p.cards.find((card) => card.input.id === 'k9').input)
      .toMatchObject({ columnId: 'done', status: 'done', releaseId: 'legacy-2026-12' });
    const closed = p.events.find((event) => event.input.payload?.iteration === 404).input;
    expect(closed.cardId).toBe('k9');
    expect(closed.payload.cardMissing).toBeUndefined();
  });

  it('архив доски с неизвестной колонкой: отказ с именем колонки', () => {
    const retro = RETRO + '\n## Итерация 404 · k9\nСнято: 2026-12-10T15:00:00.000Z\n\nk9: закрыт.\n';
    const archive = { ...archiveFixture(), cards: [archiveCard('k9', { columnId: 'c9' })] };
    const p = plan({ retroText: retro, archiveBoards: [{ file: 'tasks/board-archive-fixture.json', board: archive }] });
    expect(p.problems.join('\n')).toMatch(/c9/);
  });

  it('карточки нет нигде: iteration_closed остаётся с пометкой cardMissing', () => {
    const retro = RETRO + '\n## Итерация 405 · k-nope\nСнято: 2026-12-10T16:00:00.000Z\n\nнет такой карточки.\n';
    const p = plan({ retroText: retro });
    const closed = p.events.find((event) => event.input.payload?.iteration === 405).input;
    expect(closed.cardId).toBeNull();
    expect(closed.payload.cardMissing).toBe(true);
  });

  it('release.*: значения из доки, блок release в конфиге перекрывает', () => {
    const doc = Object.fromEntries(planSettings({ pool: { branch: 'dev' } }).settings.map((setting) => [setting.key, setting.value]));
    expect(doc).toMatchObject({
      'release.sourceBranch': 'dev', 'release.targetBranch': 'main', 'release.branchPattern': 'release-{date}',
      'release.ciTimeoutMin': 10, 'release.pushBy': 'owner',
    });
    const over = Object.fromEntries(planSettings({ pool: { branch: 'trunk' }, release: { pushBy: 'orchestrator', autoPush: true } })
      .settings.map((setting) => [setting.key, setting.value]));
    expect(over).toMatchObject({ 'release.sourceBranch': 'trunk', 'release.pushBy': 'orchestrator', 'release.autoPush': true });
  });

  it('повторный --apply не дублирует релизы и привязки', () => {
    expect(run({ apply: true }).exitCode).toBe(0);
    const second = run({ apply: true });
    expect(second.exitCode).toBe(0);
    expect(second.applied.releases).toMatchObject({ created: 0, existing: 1 });
    expect(second.reconciliation.find((row) => row.name === 'привязки к релизам')).toMatchObject({ source: 1, db: 1, ok: true });
  });
});

describe('догон существующих карточек (k5754)', () => {
  const ZERO_FIELDS = { column: 0, title: 0, label: 0, priority: 0, dueDate: 0, status: 0, release: 0 };
  const readBoard = () => JSON.parse(fs.readFileSync(boardFile, 'utf8'));
  const writeBoard = (board) => fs.writeFileSync(boardFile, JSON.stringify(board));
  const cardOnBoard = (board, id) => board.cards.find((card) => card.id === id);

  it('повторный импорт ничего не обновляет: updated 0, unchanged N, история и updated_at те же', () => {
    expect(run({ apply: true }).exitCode).toBe(0);
    const first = dbCounts();
    const opened = openStore({ file: dbFile });
    let updatedAtBefore;
    try {
      updatedAtBefore = opened.cards.get('k1').updatedAt;
    } finally {
      opened.close();
    }
    const second = run({ apply: true });
    expect(second.exitCode).toBe(0);
    expect(second.applied.cards).toMatchObject({ created: 0, updated: 0, unchanged: 5, existing: 5 });
    expect(second.applied.cards.fields).toEqual(ZERO_FIELDS);
    expect(dbCounts()).toEqual(first);
    const after = openStore({ file: dbFile });
    try {
      expect(after.cards.get('k1').updatedAt).toBe(updatedAtBefore);
    } finally {
      after.close();
    }
  });

  it('доска изменила колонку: updated 1, колонка совпала, история не дублируется', () => {
    expect(run({ apply: true }).exitCode).toBe(0);
    const before = dbCounts();
    const board = readBoard();
    cardOnBoard(board, 'k1').columnId = 'c2'; // Todo → In Progress
    writeBoard(board);
    const report = run({ apply: true });
    expect(report.exitCode).toBe(0);
    expect(report.applied.cards).toMatchObject({ created: 0, updated: 1, unchanged: 4 });
    expect(report.applied.cards.fields).toMatchObject({ column: 1 });
    expect(report.reconciliation.every((row) => row.ok)).toBe(true);
    const after = dbCounts();
    expect(after.cards).toBe(before.cards);
    expect(after.comments).toBe(before.comments);
    expect(after.events).toBe(before.events);
    expect(after.receipts).toBe(before.receipts);
    const opened = openStore({ file: dbFile });
    try {
      expect(opened.cards.get('k1')).toMatchObject({ columnId: 'in_progress', status: 'waiting' });
    } finally {
      opened.close();
    }
    // Догон идемпотентен: третий прогон без правок доски - снова updated 0.
    expect(run({ apply: true }).applied.cards.updated).toBe(0);
  });

  it('изменились title/label/priority/dueDate: diff считает каждое поле', () => {
    expect(run({ apply: true }).exitCode).toBe(0);
    const board = readBoard();
    const k1 = cardOnBoard(board, 'k1');
    k1.title = 'новый заголовок';
    k1.label = 'tech';
    k1.priority = 'low';
    k1.dueDate = '2027-01-15';
    writeBoard(board);
    const report = run({ apply: true });
    expect(report.exitCode).toBe(0);
    expect(report.applied.cards).toMatchObject({ updated: 1, unchanged: 4 });
    expect(report.applied.cards.fields).toEqual({ ...ZERO_FIELDS, title: 1, label: 1, priority: 1, dueDate: 1 });
    const opened = openStore({ file: dbFile });
    try {
      expect(opened.cards.get('k1')).toMatchObject({
        title: 'новый заголовок', tags: ['tech'], type: 'feat', priority: 'P2', dueAt: '2027-01-15',
      });
    } finally {
      opened.close();
    }
  });

  it('карточка переехала в Done: status/done_at/release_id догоняются', () => {
    expect(run({ apply: true }).exitCode).toBe(0);
    const board = readBoard();
    const k1 = cardOnBoard(board, 'k1');
    k1.columnId = 'c4';
    k1.completedAt = '2026-12-04T10:00:00.000Z';
    writeBoard(board);
    const report = run({ apply: true });
    expect(report.exitCode).toBe(0);
    expect(report.applied.cards.fields).toMatchObject({ column: 1, status: 1, release: 1 });
    expect(report.reconciliation.find((row) => row.name === 'привязки к релизам')).toMatchObject({ source: 2, db: 2, ok: true });
    const opened = openStore({ file: dbFile });
    try {
      expect(opened.cards.get('k1')).toMatchObject({
        columnId: 'done', status: 'done', doneAt: '2026-12-04T10:00:00.000Z', releaseId: 'legacy-2026-12',
      });
    } finally {
      opened.close();
    }
  });

  it('dry-run показывает, сколько карточек догонит, и ничего не пишет', () => {
    expect(run({ apply: true }).exitCode).toBe(0);
    const board = readBoard();
    cardOnBoard(board, 'k2').columnId = 'c2'; // Triage → In Progress
    writeBoard(board);
    const before = dbCounts();
    const report = run();
    expect(report.mode).toBe('dry-run');
    expect(report.pending).toMatchObject({ updated: 1, unchanged: 4 });
    expect(report.pending.fields.column).toBe(1);
    expect(dbCounts()).toEqual(before);
  });
});

describe('словарь колонок (k5763)', () => {
  it('board.mjs и store db.mjs не расходятся: те же семантические id и легаси-маппинг', () => {
    expect([...SEMANTIC_COLUMN_IDS]).toEqual([...STORE_SEMANTIC_COLUMN_IDS]);
    for (const [legacy, semantic] of Object.entries(STORE_LEGACY_COLUMN_IDS)) {
      expect(semanticColumnId(legacy)).toBe(semantic);
    }
    expect(semanticColumnId('c5287')).toBe('archive');
  });

  it('неизвестная колонка останавливает прогон: exit 1, БД не создаётся', () => {
    const board = boardFixture();
    board.columns.push({ id: 'c9', title: 'Legacy' });
    board.cards.push(boardCard('k6', { columnId: 'c9' }));
    fs.writeFileSync(boardFile, JSON.stringify(board));
    const report = run({ apply: true });
    expect(report.exitCode).toBe(1);
    expect(report.problems.join(' ')).toMatch(/c9/);
    expect(fs.existsSync(dbFile)).toBe(false);
  });
});
