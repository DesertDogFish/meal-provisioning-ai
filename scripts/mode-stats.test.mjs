import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { estimateModes, median, modeCombinations, modeStats, modeTokens, modeTrend, parseModeEntries, quantile, readModeEntries } from '../dsh-orchestrator/lib/process/mode-stats.mjs';

const START = { kind: 'start', ts: '2026-12-12T10:00:00Z', agent: 'a1', card: 'k1' };
const stage = (min, mode) => ({ kind: 'stage', ts: `2026-12-12T10:${String(min).padStart(2, '0')}:00Z`, agent: 'a1', name: 'x', sec: min * 60, ...(mode ? { mode } : {}) });

describe('mode-stats', () => {
  it('modeTokens: строка, массив, пусто', () => {
    expect(modeTokens('code,tests')).toEqual(['code', 'tests']);
    expect(modeTokens(['plan', 'code'])).toEqual(['plan', 'code']);
    expect(modeTokens(undefined)).toEqual(['unknown']);
  });

  it('parseModeEntries: привязка к карточке, массив делит время, нет mode - unknown', () => {
    const e = parseModeEntries([START, stage(10, ['code', 'plan']), stage(11), stage(12, 'tests')]);
    expect(e.filter((x) => x.mode === 'code')[0].sec).toBe(300);
    expect(e.filter((x) => x.mode === 'plan')[0].sec).toBe(300);
    expect(e.filter((x) => x.mode === 'tests')[0].sec).toBe(720);
    expect(e.filter((x) => x.mode === 'unknown')[0].sec).toBe(660);
  });

  it('quantile/median', () => {
    expect(median([1, 2, 3])).toBe(2);
    expect(quantile([1, 2, 3, 4], 0.25)).toBe(1.8);
    expect(quantile([5], 0.5)).toBe(5);
    expect(quantile([], 0.5)).toBe(0);
  });

  it('modeStats: n, медиана, среднее, p25-p75', () => {
    const e = parseModeEntries([START, stage(10, 'code'), stage(20, 'code'), stage(31, 'code')]);
    const code = modeStats(e).find((m) => m.mode === 'code');
    expect(code.n).toBe(3);
    expect(code.median).toBe(20);
    expect(code.mean).toBe(20.3);
    expect(code.p25).toBe(15);
    expect(code.p75).toBe(25.5);
  });

  it('modeTrend: между последними карточками', () => {
    const e = [
      { card: 'k1', mode: 'code', sec: 600 },
      { card: 'k2', mode: 'code', sec: 1200 },
      { card: 'k2', mode: 'tests', sec: 300 },
    ];
    const t = modeTrend(e);
    expect(t.prevCard).toBe('k1');
    expect(t.card).toBe('k2');
    expect(t.moved.map((m) => m.mode + m.prevMedian + '→' + m.median).sort()).toEqual(['code10→20', 'tests0→5']);
  });

  it('modeCombinations: одна комбинация на две карточки', () => {
    const e = [
      { card: 'k1', mode: 'code', sec: 600 },
      { card: 'k1', mode: 'tests', sec: 300 },
      { card: 'k2', mode: 'tests', sec: 300 },
      { card: 'k2', mode: 'code', sec: 900 },
    ];
    const combos = modeCombinations(e);
    expect(combos).toHaveLength(1);
    expect(combos[0]).toMatchObject({ key: 'code+tests', count: 2, min: 35 });
  });

  it('estimateModes: сумма медиан, интервал, n и мало данных', () => {
    const e = [
      { card: 'k1', mode: 'code', sec: 600 }, { card: 'k1', mode: 'tests', sec: 300 },
      { card: 'k2', mode: 'code', sec: 1200 },
    ];
    const est = estimateModes(e, ['code', 'tests']);
    expect(est.perMode.find((m) => m.mode === 'code').median).toBe(15);
    expect(est.totalMedian).toBe(20);
    expect(est.n).toBe(2);
    expect(est.lowData).toEqual(['code', 'tests']);
  });

  it('readModeEntries: нет файла - пусто, есть - читает', () => {
    expect(readModeEntries(path.join(os.tmpdir(), 'nope-xxx.jsonl'))).toEqual([]);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ms-'));
    const file = path.join(dir, 'raw.jsonl');
    fs.writeFileSync(file, [START, stage(5, 'code')].map((r) => JSON.stringify(r)).join('\n'));
    expect(readModeEntries(file)).toEqual([{ card: 'k1', mode: 'code', sec: 300 }]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
