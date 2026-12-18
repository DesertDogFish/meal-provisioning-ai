// k4883: прогноз из БД - фикстура хранилища, деградация доверия, отсев разгона,
// совместимость со старым путём agent-timer по metrics-raw.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { openStore } from '../store/index.mjs';
import { copyScriptsFixture } from '../test-fixtures.mjs';
import { EMPTY, MIN_TRUST, TRUST, estimateFor, sampleOf } from './from-queries.mjs';

const MODEL = 'sub/subq-savant-1.4';
const OTHER = 'opencode-go/deepseek-v4.1-flash';
const NOW = '2026-12-17T12:00:00.000Z';

const dirs = [];
const stores = [];

/** Фикстура БД: настоящее хранилище в temp-каталоге, а не самодельная таблица. */
function makeStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estimate-db-'));
  dirs.push(dir);
  const store = openStore({ file: path.join(dir, 'orchestrator.db') });
  stores.push(store);
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  return store;
}

const measure = (store, { complexity = 3, model = MODEL, stages = [{ name: 'implement', sec: 1800 }], cardId = null } = {}) =>
  store.measurements.add({ cardId, model, complexity, startTs: NOW, finishTs: NOW, stages });

afterEach(() => {
  while (stores.length) stores.pop().close();
  while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true });
});

describe('sampleOf: stage-работа и отсев разгона', () => {
  it('суммирует этапы и не считает blocked работой', () => {
    expect(sampleOf({ stages: [{ name: 'study', sec: 600 }, { name: 'implement', sec: 1200 }] })).toBe(30);
    expect(sampleOf({ stages: [{ name: 'study', sec: 600 }, { name: 'blocked', sec: 600 }] })).toBe(10);
  });

  it('этапов нет - замера нет (null, а не ноль)', () => {
    expect(sampleOf({ stages: [] })).toBeNull();
    expect(sampleOf({})).toBeNull();
    expect(sampleOf({ stages: [{ name: 'blocked', sec: 300 }] })).toBeNull();
  });

  it('разгон больше половины этапов - замер не входит', () => {
    expect(sampleOf({ stages: [{ name: 'bootstrap', sec: 2400 }, { name: 'implement', sec: 600 }] })).toBeNull();
    expect(sampleOf({ stages: [{ name: 'other', sec: 1800 }, { name: 'implement', sec: 600 }] })).toBeNull();
  });

  it('ровно половина разгона - ещё работа: порог строгий (больше 50%)', () => {
    expect(sampleOf({ stages: [{ name: 'other', sec: 900 }, { name: 'implement', sec: 900 }] })).toBe(30);
  });
});

describe('estimateFor: C×модель → C → глобальный', () => {
  it('группа C×модель: медиана и p90 в минутах, n и уровень', () => {
    const store = makeStore();
    for (let i = 0; i < 6; i += 1) measure(store);
    expect(estimateFor({ store, complexity: 3, model: MODEL }))
      .toEqual({ medianMin: 30, p90Min: 30, n: 6, level: TRUST.group });
  });

  it('p90 - хвост, а не медиана: [30,60,90,120,150] → медиана 90, p90 138', () => {
    const store = makeStore();
    for (const workMin of [30, 60, 90, 120, 150]) measure(store, { stages: [{ name: 'implement', sec: workMin * 60 }] });
    const result = estimateFor({ store, complexity: 3, model: MODEL });
    expect(result.medianMin).toBe(90);
    expect(result.p90Min).toBe(138);
    expect(result.n).toBe(5);
  });

  it('мало данных в группе - спускается к C, а не выдумывает группу', () => {
    const store = makeStore();
    for (let i = 0; i < 4; i += 1) measure(store, { model: MODEL });
    for (let i = 0; i < 3; i += 1) measure(store, { model: OTHER });
    const result = estimateFor({ store, complexity: 3, model: MODEL });
    expect(result.level).toBe(TRUST.level);
    expect(result.n).toBe(7);
  });

  it('мало везде - глобальный уровень с честным n (решает вызывающий)', () => {
    const store = makeStore();
    measure(store, { complexity: 4, stages: [{ name: 'implement', sec: 2400 }] });
    measure(store, { complexity: 4, stages: [{ name: 'implement', sec: 2400 }] });
    const result = estimateFor({ store, complexity: 4, model: MODEL });
    expect(result.level).toBe(TRUST.global);
    expect(result.n).toBe(2);
    expect(result.n).toBeLessThan(MIN_TRUST);
    expect(result.medianMin).toBe(40);
  });

  it('граница доверия: ровно n=5 принимается, n=4 - деградация на уровень C', () => {
    const store = makeStore();
    for (let i = 0; i < 4; i += 1) measure(store, { model: MODEL });
    measure(store, { model: OTHER });

    const degraded = estimateFor({ store, complexity: 3, model: MODEL });
    expect(degraded.level).toBe(TRUST.level);
    expect(degraded.n).toBe(5);

    measure(store, { model: MODEL });
    const trusted = estimateFor({ store, complexity: 3, model: MODEL });
    expect(trusted.level).toBe(TRUST.group);
    expect(trusted.n).toBe(5);
  });

  it('все замеры с разгоном: в выборке пусто - честный пустой прогноз, а не уровень', () => {
    const store = makeStore();
    for (let i = 0; i < 6; i += 1) {
      measure(store, { stages: [{ name: 'bootstrap', sec: 1200 }, { name: 'implement', sec: 600 }] });
    }
    expect(estimateFor({ store, complexity: 3, model: MODEL })).toEqual(EMPTY);
  });

  it('все замеры группы с разгоном: группа пуста - глобальный уровень', () => {
    const store = makeStore();
    for (let i = 0; i < 6; i += 1) {
      measure(store, { stages: [{ name: 'bootstrap', sec: 1200 }, { name: 'implement', sec: 600 }] });
    }
    for (let i = 0; i < 5; i += 1) measure(store, { complexity: 4, stages: [{ name: 'implement', sec: 2400 }] });

    const result = estimateFor({ store, complexity: 3, model: MODEL });
    expect(result.level).toBe(TRUST.global);
    expect(result.n).toBe(5);
  });

  it('без модели группа C×модель не строится - сразу C', () => {
    const store = makeStore();
    for (let i = 0; i < 5; i += 1) measure(store);
    expect(estimateFor({ store, complexity: 3 }).level).toBe(TRUST.level);
  });

  it('тип карточки сужает выборку, если передан', () => {
    const store = makeStore();
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'баг', type: 'bug' });
    store.cards.create({ id: 'k2', columnId: 'todo', title: 'фича', type: 'feat' });
    for (let i = 0; i < 5; i += 1) measure(store, { cardId: 'k1', stages: [{ name: 'implement', sec: 600 }] });
    for (let i = 0; i < 5; i += 1) measure(store, { cardId: 'k2', stages: [{ name: 'implement', sec: 3600 }] });
    const bugs = estimateFor({ store, complexity: 3, type: 'bug' });
    expect(bugs.n).toBe(5);
    expect(bugs.medianMin).toBe(10);
    const all = estimateFor({ store, complexity: 3 });
    expect(all.n).toBe(10);
    expect(all.medianMin).toBe(35);
  });

  it('пустое хранилище - пустой прогноз, а не ноль', () => {
    const store = makeStore();
    expect(estimateFor({ store, complexity: 3, model: MODEL })).toEqual(EMPTY);
  });

  it('без C прогноза нет; хранилище без measurements - ошибка входа', () => {
    const store = makeStore();
    expect(estimateFor({ store, complexity: null })).toEqual(EMPTY);
    expect(() => estimateFor({ store: {}, complexity: 3 })).toThrow(/measurements/);
  });
});

describe('agent-timer start: новый путь не ломает старый', () => {
  const HISTORY = [
    { kind: 'finish', card: 'k1', role: 'coder', agent: 'a1', model: MODEL, complexity: 3, estimate_min: 30, total_min: 30 },
    { kind: 'finish', card: 'k2', role: 'coder', agent: 'a1', model: MODEL, complexity: 3, estimate_min: 30, total_min: 30 },
  ];

  function makeProject() {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), 'estimate-timer-'));
    dirs.push(project);
    fs.mkdirSync(path.join(project, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(project, 'tasks'), { recursive: true });
    copyScriptsFixture(project, ['agent-timer.mjs']);
    return project;
  }

  function seedDb(project, count) {
    const file = path.join(project, '.dsh', 'orchestrator.db');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const store = openStore({ file });
    try {
      for (let i = 0; i < count; i += 1) measure(store);
    } finally {
      store.close();
    }
  }

  function seedHistory(project) {
    fs.writeFileSync(path.join(project, 'tasks', 'metrics-raw.jsonl'), HISTORY.map((r) => JSON.stringify(r)).join('\n') + '\n');
  }

  const start = (project) => execFileSync('node',
    ['scripts/agent-timer.mjs', 'start', '--card', 'k1', '--agent', 'c1', '--complexity', '3', '--model', MODEL],
    { cwd: project, encoding: 'utf8' });

  it('БД с n >= 5 - прогноз из БД вместо старого', () => {
    const project = makeProject();
    seedDb(project, MIN_TRUST + 1);
    seedHistory(project);
    const out = start(project);
    expect(out).toContain('прогноз (БД): C3');
    expect(out).toContain('n=6');
    expect(out).not.toContain('  прогноз: C3');
  });

  it('БД нет - старое поведение по metrics-raw', () => {
    const project = makeProject();
    seedHistory(project);
    expect(start(project)).toContain('прогноз: C3');
  });

  it('БД есть, но замеров мало - старый путь с пометкой', () => {
    const project = makeProject();
    seedDb(project, 3);
    seedHistory(project);
    const out = start(project);
    expect(out).toContain(`мало замеров (n=3 < ${MIN_TRUST})`);
    expect(out).toContain('прогноз: C3');
  });
});
