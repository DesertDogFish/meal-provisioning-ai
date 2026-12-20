// k4982: пустой замер (<1 мин без содержательной работы) не входит в медианы и k,
// а короткий содержательный замер остаётся фактом; маркер empty виден в журнале.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { EMPTY_MAX_SEC, MEANINGFUL_STAGES, isEmptyMeasure } from '../../dsh-orchestrator/lib/guard/lib/measure-empty.mjs';
import { calibrateCoefficients, estimatePairs } from '../../dsh-orchestrator/lib/guard/lib/estimate-calibration.mjs';
import { estimateFor } from '../../dsh-orchestrator/lib/process/estimate/from-queries.mjs';
import { copyScriptsFixture } from './test-fixtures.mjs';

const NOW = '2026-12-18T10:00:00.000Z';
const finish = (over = {}) => ({
  kind: 'finish', card: 'k1', role: 'coder', agent: 'c1', model: 'm1', task_kind: 'bug',
  complexity: 2, estimate_min: 20, total_min: 20, ts: NOW, ...over,
});
const measurement = (over = {}) => ({
  startTs: NOW, finishTs: '2026-12-18T10:00:20.000Z', stages: [], ...over,
});

const dirs = [];
function tempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true });
});

describe('isEmptyMeasure: правило', () => {
  it('меньше минуты и только other/bootstrap - пустой', () => {
    expect(isEmptyMeasure(finish({ total_min: 0.2, stages: ['other'], stage_min: { other: 0.2 } }))).toBe(true);
    expect(isEmptyMeasure(finish({ total_min: 0.5, stages: ['bootstrap'], stage_min: { bootstrap: 0.5 } }))).toBe(true);
    expect(isEmptyMeasure(finish({ total_min: 0.4, stages: [], stage_min: {} }))).toBe(true);
  });

  it('содержательный этап делает короткий замер фактом', () => {
    for (const name of MEANINGFUL_STAGES) {
      expect(isEmptyMeasure(finish({ total_min: 0.5, stages: [name], stage_min: { [name]: 0.5 } }))).toBe(false);
    }
  });

  it('минута и дольше - не пустой даже без этапов: порог строгий', () => {
    expect(isEmptyMeasure(finish({ total_min: EMPTY_MAX_SEC / 60, stages: ['other'] }))).toBe(false);
    expect(isEmptyMeasure(finish({ total_min: 2, stages: ['other'], stage_min: { other: 2 } }))).toBe(false);
  });

  it('длительность неизвестна - не пустой: «не замерено» ≠ 0', () => {
    expect(isEmptyMeasure(finish({ total_min: null }))).toBe(false);
    expect(isEmptyMeasure({ stages: ['other'] })).toBe(false);
    expect(isEmptyMeasure(null)).toBe(false);
  });

  it('нулевая длительность без этапов - исторический факт «быстрее полминуты», не перенос', () => {
    expect(isEmptyMeasure(finish({ total_min: 0 }))).toBe(false);
  });

  it('замер хранилища: длительность по startTs/finishTs, этапы объектами', () => {
    expect(isEmptyMeasure(measurement({ stages: [{ name: 'other', sec: 20 }] }))).toBe(true);
    expect(isEmptyMeasure(measurement({ stages: [{ name: 'tests', sec: 20 }] }))).toBe(false);
    expect(isEmptyMeasure(measurement({ finishTs: '2026-12-18T10:05:00.000Z', stages: [{ name: 'other', sec: 300 }] }))).toBe(false);
  });
});

describe('estimate-calibration: пустые замеры не входят в медианы и k', () => {
  it('пустой finish исключён из пар, медиан и коэффициента; счётчик возвращён', () => {
    const records = [
      finish({ card: 'a', complexity: 2, estimate_min: 20, total_min: 20, ts: '2026-12-18T09:00:00.000Z' }),
      finish({ card: 'b', complexity: 2, estimate_min: 20, total_min: 20, ts: '2026-12-18T09:10:00.000Z' }),
      finish({ card: 'c', complexity: 5, estimate_min: 5, total_min: 0.2, stages: ['other'], stage_min: { other: 0.2 }, ts: '2026-12-18T09:20:00.000Z' }),
    ];
    expect(estimatePairs(records)).toHaveLength(2);
    const calibration = calibrateCoefficients(records);
    expect(calibration.excludedEmpty).toBe(1);
    expect(calibration.n).toBe(2);
    expect(calibration.global).toBe(10);
    expect(calibration.pairs.map((p) => p.card)).toEqual(['a', 'b']);
    expect(calibration.groups.find((g) => g.complexity === 5)).toBeUndefined();
  });

  it('содержательный 0.5-мин замер (tests) остаётся: короткий ≠ пустой', () => {
    const short = finish({ card: 't', complexity: 1, estimate_min: 1, total_min: 0.5, stages: ['tests'], stage_min: { tests: 0.4 } });
    const pair = estimatePairs([short])[0];
    expect(pair).toBeDefined();
    expect(pair.fact).toBe(0.4);
    expect(calibrateCoefficients([short]).excludedEmpty).toBe(0);
  });

  it('последний finish пустой, а раньше был содержательный - фактом остаётся работа', () => {
    const records = [
      finish({ card: 'd', complexity: 2, estimate_min: 20, total_min: 20, ts: '2026-12-18T09:00:00.000Z' }),
      finish({ card: 'd', complexity: 2, estimate_min: 20, total_min: 0.1, stages: ['other'], stage_min: { other: 0.1 }, ts: '2026-12-18T09:30:00.000Z' }),
    ];
    const pairs = estimatePairs(records);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].total).toBe(20);
    expect(calibrateCoefficients(records).excludedEmpty).toBe(1);
  });
});

describe('from-queries: пустые замеры не входят в прогноз', () => {
  const store = (measurements) => ({ measurements: { list: () => measurements }, cards: { list: () => [] } });

  it('пустой замер исключён и посчитан, содержательный короткий остался', () => {
    const result = estimateFor({
      store: store([
        { complexity: 1, startTs: NOW, finishTs: '2026-12-18T10:00:20.000Z', stages: [{ name: 'other', sec: 20 }] },
        { complexity: 1, startTs: NOW, finishTs: '2026-12-18T10:00:30.000Z', stages: [{ name: 'tests', sec: 30 }] },
      ]),
      complexity: 1,
    });
    expect(result.excludedEmpty).toBe(1);
    expect(result.n).toBe(1);
    expect(result.medianMin).toBe(0.5);
  });

  it('длинный замер с other не пустой: отсев - по длительности', () => {
    const result = estimateFor({
      store: store([{ complexity: 1, startTs: NOW, finishTs: '2026-12-18T10:05:00.000Z', stages: [{ name: 'other', sec: 60 }, { name: 'gates', sec: 240 }] }]),
      complexity: 1,
    });
    expect(result.excludedEmpty).toBeUndefined();
    expect(result.medianMin).toBe(5);
  });
});

describe('agent-timer finish: пустой замер помечается в журнале', () => {
  const journalOf = (dir) => fs.readFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), 'utf8')
    .split('\n').filter(Boolean).map((line) => JSON.parse(line));

  it('empty: true у пустого, у содержательного маркера нет', () => {
    const dir = tempDir('timer-empty-');
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    copyScriptsFixture(dir, ['agent-timer.mjs']);
    const journal = path.join(dir, 'tasks', 'metrics-raw.jsonl');
    const isoAgo = (sec) => new Date(Date.now() - sec * 1000).toISOString();
    const write = (records) => fs.writeFileSync(journal, records.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
    const run = (...args) => execFileSync(process.execPath, ['scripts/agent-timer.mjs', ...args], { cwd: dir, encoding: 'utf8' });

    write([{ kind: 'start', ts: isoAgo(20), card: 'k1', role: 'coder', agent: 'c1', model: '', brief: '', estimate_min: 10, complexity: 2 }]);
    run('finish', '--agent', 'c1', '--outcome', 'PASS');
    expect(journalOf(dir).find((r) => r.kind === 'finish').empty).toBe(true);

    write([
      { kind: 'start', ts: isoAgo(20), card: 'k2', role: 'coder', agent: 'c2', model: '', brief: '', estimate_min: 10, complexity: 2 },
      { kind: 'stage', ts: isoAgo(10), agent: 'c2', name: 'tests', sec: 120 },
    ]);
    run('finish', '--agent', 'c2', '--outcome', 'PASS');
    expect(journalOf(dir).filter((r) => r.kind === 'finish').at(-1).empty).toBeUndefined();
  });
});

describe('metrics-report: счётчик исключённых пустых замеров', () => {
  it('текстовый отчёт печатает число исключённых', () => {
    const dir = tempDir('mrep-empty-');
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    copyScriptsFixture(dir, ['metrics-report.mjs']);
    const records = [
      finish({ card: 'a', complexity: 2, estimate_min: 20, total_min: 20 }),
      finish({ card: 'b', complexity: 2, estimate_min: 20, total_min: 0.2, stages: ['other'], stage_min: { other: 0.2 } }),
    ];
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), records.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
    const out = execFileSync(process.execPath, ['scripts/metrics-report.mjs'], { cwd: dir, encoding: 'utf8' });
    expect(out).toContain('исключено пустых: 1');
    expect(out).toContain('пар в окне 1');
  });
});
