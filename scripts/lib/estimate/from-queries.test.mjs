// k5929: from-queries стал тонкой обёрткой над единым estimate-calibration (методика k5926):
// прогноз из store тем же predictFor, что guard/бриф/тик/панель/таймер.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { openStore } from '../../../dsh-orchestrator/lib/store/index.mjs';
import { copyScriptsFixture } from '../test-fixtures.mjs';
import { DEFAULT_WINDOW, EMPTY, MIN_TRUST, TRUST, estimateFor, sampleOf } from '../../../dsh-orchestrator/lib/process/estimate/from-queries.mjs';

const MODEL = 'sub/subq-savant-1.4';
const OTHER = 'opencode-go/deepseek-v4.1-flash';
const NOW = '2026-12-17T12:00:00.000Z';
const dirs = [];
const stores = [];

function makeStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estimate-db-'));
  dirs.push(dir);
  const store = openStore({ file: path.join(dir, 'orchestrator.db') });
  stores.push(store);
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  return store;
}

let seq = 0;
const measure = (store, { complexity = 3, model = MODEL, stages = [{ name: 'implement', sec: 1800 }], cardId = null, estimateMin = 30 } = {}) => {
  const id = cardId ?? ('m' + (++seq));
  if (!store.cards.get(id)) store.cards.create({ id, columnId: 'todo', title: id });
  return store.measurements.add({ cardId: id, agent: 'coder-1', model, complexity, estimateMin, startTs: NOW, finishTs: NOW, stages });
};

afterEach(() => {
  while (stores.length) stores.pop().close();
  while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true });
});

describe('sampleOf: совместимый старый помощник', () => {
  it('суммирует этапы без blocked; пусто - null; разгон >50% - null', () => {
    expect(sampleOf({ stages: [{ name: 'study', sec: 600 }, { name: 'implement', sec: 1200 }] })).toBe(30);
    expect(sampleOf({ stages: [{ name: 'study', sec: 600 }, { name: 'blocked', sec: 600 }] })).toBe(10);
    expect(sampleOf({ stages: [] })).toBeNull();
    expect(sampleOf({ stages: [{ name: 'blocked', sec: 300 }] })).toBeNull();
    expect(sampleOf({ stages: [{ name: 'bootstrap', sec: 2400 }, { name: 'implement', sec: 600 }] })).toBeNull();
    expect(sampleOf({ stages: [{ name: 'other', sec: 1800 }, { name: 'implement', sec: 600 }] })).toBeNull();
  });
});

describe('estimateFor: единый predictFor на store', () => {
  it('n=5: P50/P80/интервал, доверие и n в минутах', () => {
    const store = makeStore();
    for (let i = 0; i < 5; i += 1) measure(store);
    const result = estimateFor({ store, complexity: 3, model: MODEL });
    expect(result).toMatchObject({ medianMin: 30, p50Min: 30, p80Min: 30, p10Min: 30, n: 5, level: TRUST.model, trust: TRUST.model, lowData: false });
  });

  it('хвост: [30,60,90,120,150] единиц C3 - P50 из усадки, P80 шире P50', () => {
    const store = makeStore();
    for (const workMin of [30, 60, 90, 120, 150]) measure(store, { stages: [{ name: 'implement', sec: workMin * 60 }] });
    const result = estimateFor({ store, complexity: 3, model: MODEL });
    expect(result.n).toBe(5);
    expect(result.medianMin).toBe(90); // unit [10..50], медиана 30 × C3
    expect(result.p80Min).toBe(126);
    expect(result.p10Min).toBe(42);
  });

  it('роль×C и группа: мало данных спускаются по иерархии, без истории - честный EMPTY', () => {
    const store = makeStore();
    for (let i = 0; i < 5; i += 1) measure(store);
    const other = estimateFor({ store, complexity: 3, model: 'other-model' });
    expect(other.level).toBe(TRUST.role);
    expect(other.n).toBe(5);
    const two = makeStore();
    measure(two);
    measure(two);
    const empty = estimateFor({ store: two, complexity: 4, model: MODEL });
    expect(empty).toMatchObject({ medianMin: null, p80Min: null, n: 0, level: null, lowData: true });
    expect(EMPTY.lowData).toBe(true);
  });

  it('тип карточки сужает выборку; без C прогноза нет; пустое хранилище - EMPTY', () => {
    const store = makeStore();
    for (let i = 0; i < 5; i += 1) {
      store.cards.create({ id: 'bug' + i, columnId: 'todo', title: 'баг', type: 'bug' });
      store.cards.create({ id: 'feat' + i, columnId: 'todo', title: 'фича', type: 'feat' });
    }
    for (let i = 0; i < 5; i += 1) measure(store, { cardId: 'bug' + i, stages: [{ name: 'implement', sec: 600 }] });
    for (let i = 0; i < 5; i += 1) measure(store, { cardId: 'feat' + i, stages: [{ name: 'implement', sec: 3600 }] });
    const bugs = estimateFor({ store, complexity: 3, type: 'bug' });
    expect(bugs.n).toBe(5);
    expect(bugs.medianMin).toBe(10);
    const all = estimateFor({ store, complexity: 3 });
    expect(all.n).toBe(10);
    expect(all.medianMin).toBe(35);
    expect(estimateFor({ store, complexity: null })).toEqual(EMPTY);
    expect(estimateFor({ store: makeStore(), complexity: 3, model: MODEL })).toEqual(EMPTY);
    expect(() => estimateFor({ store: {}, complexity: 3 })).toThrow(/measurements/);
  });

  it('окно и MIN_TRUST - те же константы', () => {
    expect(DEFAULT_WINDOW).toBe(180);
    expect(MIN_TRUST).toBe(5);
  });
});

describe('agent-timer start: единый прогноз', () => {
  const HISTORY = Array.from({ length: 5 }, (_, i) => ({
    kind: 'finish', card: 'k' + (i + 1), role: 'coder', agent: 'a1', model: MODEL, complexity: 3,
    estimate_min: 30, total_min: 30, ts: '2026-12-14T10:0' + i + ':00.000Z',
  }));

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
      store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
      for (let i = 0; i < count; i += 1) measure(store);
    } finally {
      store.close();
    }
  }

  function seedHistory(project) {
    fs.writeFileSync(path.join(project, 'tasks', 'metrics-raw.jsonl'), HISTORY.map((r) => JSON.stringify(r)).join('\n') + '\n');
  }

  const run = (project, extra = []) => execFileSync('node',
    ['scripts/agent-timer.mjs', 'start', '--card', 'k1', '--agent', 'c1', '--complexity', '3', '--model', MODEL, ...extra],
    { cwd: project, encoding: 'utf8' });

  it('БД с n >= 5 - полный прогноз P50/P80/интервал', () => {
    const project = makeProject();
    seedDb(project, 5);
    const out = run(project);
    expect(out).toContain('прогноз: P50 30 мин');
    expect(out).toContain('P80');
    expect(out).toContain('80%-й интервал');
    expect(out).toContain('n=5');
  });

  it('БД нет - журнал не источник калибровки: честное «нет истории»', () => {
    const project = makeProject();
    seedHistory(project);
    const out = run(project);
    expect(out).toContain('нет истории');
    expect(out).not.toContain('P50 30');
  });

  it('БД есть, но замеров мало - честное «нет истории», без выдуманного k', () => {
    const project = makeProject();
    seedDb(project, 3);
    seedHistory(project);
    const out = run(project);
    expect(out).toContain('нет истории');
    expect(out).not.toContain('P50 30');
  });
});
