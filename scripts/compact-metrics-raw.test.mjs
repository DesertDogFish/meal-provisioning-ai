// k2618: сжатие metrics-raw - окно дословно, агрегаты этапов, идемпотентность, защита от гонки.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  commonSuffixPrefix,
  findCutoff,
  linesOf,
  planCompaction,
  sha256,
  splitAggregate,
  stageAggregates,
  windowCards,
  writeAtomic,
  writeAtomicIfUnchanged,
} from './compact-metrics-raw.mjs';

const at = (i) => new Date(Date.UTC(2026, 11, 12, 10, 0, i)).toISOString();

function fullJournal(n = 12) {
  const records = [];
  for (let i = 1; i <= n; i++) {
    records.push({ kind: 'start', ts: at(i * 3), card: 'k' + i, agent: 'a' + i, model: 'm/x', brief: 'tmp/b.md' });
    records.push({ kind: 'stage', ts: at(i * 3 + 1), agent: 'a' + i, name: i % 2 ? 'implement' : 'study', sec: i * 60 });
    records.push({ kind: 'finish', ts: at(i * 3 + 2), card: 'k' + i, agent: 'a' + i });
  }
  return records;
}

const textOf = (records) => records.map((r) => JSON.stringify(r)).join('\n') + '\n';
const metricsText = (n = 12) => '# Метрики\n\n| дата | карточка |\n|---|---|\n'
  + Array.from({ length: n }, (_, j) => '| 2026-12-12 | k' + (j + 1) + ' | x |').join('\n') + '\n';

const plan = (extra = {}) => {
  const records = fullJournal();
  return planCompaction({ liveText: textOf(records), metricsText: metricsText(), ...extra });
};

const aggregateStages = (text) => linesOf(text).map((l) => { try { return JSON.parse(l); } catch { return null; } })
  .filter((r) => r && r.aggregate && r.kind === 'stage');

let dir;
afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe('окно 10 итераций', () => {
  it('последние 10 итераций остаются дословно', () => {
    const records = fullJournal();
    const p = plan();
    expect(linesOf(p.outputText).slice(-30)).toEqual(linesOf(textOf(records)).slice(-30));
    expect(p.stats.window.iterations).toBe(10);
    expect(p.stats.window.start).toBe('k3');
    expect(p.stats.window.end).toBe('k12');
  });

  it('--window 5 сужает окно', () => {
    const p = plan({ window: 5 });
    expect(p.stats.window.cards).toEqual(['k8', 'k9', 'k10', 'k11', 'k12']);
    expect(p.stats.window.tailRecords).toBe(15);
  });

  it('битая строка в хвосте не теряется', () => {
    const records = fullJournal();
    const liveText = textOf(records) + 'не json\n';
    const p = planCompaction({ liveText, metricsText: metricsText() });
    expect(linesOf(p.outputText).at(-1)).toBe('не json');
  });
});

describe('агрегаты', () => {
  it('суммы секунд по этапам сохраняются', () => {
    const p = plan();
    const stages = aggregateStages(p.outputText);
    const byName = Object.fromEntries(stages.map((s) => [s.name, s.sec]));
    expect(byName.implement).toBe(60);
    expect(byName.study).toBe(120);
    expect(stages.map((s) => s.n).reduce((a, b) => a + b, 0)).toBe(2);
  });

  it('баланс start/finish в хвосте совпадает с исходным', () => {
    const records = fullJournal();
    const p = plan();
    const out = linesOf(p.outputText).map((l) => { try { return JSON.parse(l); } catch { return null; } });
    const delta = out.filter((r) => r && r.kind === 'start').length - out.filter((r) => r && r.kind === 'finish').length;
    const source = records.filter((r) => r.kind === 'start').length - records.filter((r) => r.kind === 'finish').length;
    expect(delta).toBe(source);
  });

  it('архив - полная копия исходника с sha256', () => {
    const records = fullJournal();
    const full = textOf(records);
    const p = plan();
    expect(p.archiveText).toBe(full);
    expect(p.stats.archive.sha256).toBe(sha256(full));
    expect(p.stats.archive.lines).toBe(records.length);
  });
});

describe('идемпотентность', () => {
  it('повторный прогон по сжатому журналу ничего не меняет', () => {
    const p1 = plan();
    const p2 = planCompaction({ liveText: p1.outputText, archiveText: p1.archiveText, metricsText: metricsText() });
    expect(p2.outputText).toBe(p1.outputText);
    expect(p2.archiveText).toBe(p1.archiveText);
    expect(p2.stats.archive.updated).toBe(false);
  });

  it('новые записи после сжатия не теряются и не дублируют агрегаты', () => {
    const p1 = plan();
    const extra = [
      { kind: 'start', ts: at(100), card: 'k13', agent: 'a13' },
      { kind: 'stage', ts: at(101), agent: 'a13', name: 'tests', sec: 300 },
      { kind: 'finish', ts: at(102), card: 'k13', agent: 'a13' },
    ];
    const live2 = p1.outputText + textOf(extra);
    const p2 = planCompaction({ liveText: live2, archiveText: p1.archiveText, metricsText: metricsText(13) });
    expect(linesOf(p2.outputText).slice(-3)).toEqual(extra.map((r) => JSON.stringify(r)));
    expect(p2.stats.window.cards).toEqual(['k4', 'k5', 'k6', 'k7', 'k8', 'k9', 'k10', 'k11', 'k12', 'k13']);
    expect(p2.stats.window.tailRecords).toBe(30);
    const stages = aggregateStages(p2.outputText);
    expect(stages.find((s) => s.name === 'implement').sec).toBe(240);
    expect(stages.find((s) => s.name === 'study').sec).toBe(120);
    expect(p2.stats.archive.lines).toBe(39);
  });
});

describe('защита от гонки и мусора', () => {
  it('расходящийся архив - отказ', () => {
    expect(() => plan({ archiveText: '{"kind":"start"}\n' })).toThrow(/архив/);
  });

  it('сжатый журнал без архива - отказ', () => {
    const p = plan();
    expect(() => planCompaction({ liveText: p.outputText, metricsText: metricsText() })).toThrow(/архива нет/);
  });

  it('writeAtomicIfUnchanged не пишет, если файл изменился', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compact-raw-'));
    const file = path.join(dir, 'j.jsonl');
    fs.writeFileSync(file, 'old\n', 'utf8');
    expect(() => writeAtomicIfUnchanged(file, 'new\n', sha256('other'))).toThrow(/изменился/);
    expect(fs.readFileSync(file, 'utf8')).toBe('old\n');
  });

  it('writeAtomic пишет целиком и не оставляет временный файл', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compact-raw-'));
    const file = path.join(dir, 'j.jsonl');
    writeAtomic(file, 'one\ntwo\n');
    expect(fs.readFileSync(file, 'utf8')).toBe('one\ntwo\n');
    expect(fs.readdirSync(dir)).toEqual(['j.jsonl']);
  });
});

describe('разбор', () => {
  it('splitAggregate отделяет блок агрегатов', () => {
    const lines = ['{"kind":"archive","aggregate":true}', '{"kind":"stage","aggregate":true,"sec":1}', '{"kind":"start"}'];
    expect(splitAggregate(lines)).toMatchObject({ aggregate: true, tailLines: ['{"kind":"start"}'] });
  });

  it('commonSuffixPrefix находит общий стык', () => {
    expect(commonSuffixPrefix(['a', 'b', 'c'], ['b', 'c', 'd'])).toBe(2);
    expect(commonSuffixPrefix(['a'], ['x'])).toBe(0);
  });

  it('windowCards берёт последние строки журнала метрик', () => {
    expect(windowCards(metricsText(12), 10)).toEqual(['k3', 'k4', 'k5', 'k6', 'k7', 'k8', 'k9', 'k10', 'k11', 'k12']);
  });

  it('findCutoff отодвигается назад ради баланса', () => {
    const records = fullJournal();
    const { cutoff, windowStart, sourceDelta, tailDelta } = findCutoff(records, ['k3']);
    expect(windowStart).toBe(6);
    expect(cutoff).toBeLessThanOrEqual(windowStart);
    expect(tailDelta).toBe(sourceDelta);
  });

  it('stageAggregates без stage-записей даёт пусто', () => {
    expect(stageAggregates([{ kind: 'start' }], 1)).toEqual([]);
  });
});
