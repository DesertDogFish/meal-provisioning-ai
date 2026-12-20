import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

import { DECISIONS, appendResult, readJournal, statusOf, summarize, summary, validateResult } from '../../../dsh-orchestrator/lib/experiments/journal.mjs';

const CLI = fileURLToPath(new URL('../../../dsh-orchestrator/lib/cli/experiments-report.mjs', import.meta.url));
const dirs = [];
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'experiments-journal-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const base = (overrides = {}) => ({
  id: 'exp-1',
  ruleId: 'stages.required',
  decision: 'adopt',
  effectPct: 12.5,
  ci: [3.1, 21],
  nCards: 18,
  nEvents: 64,
  startedAt: '2026-12-01T00:00:00.000Z',
  stoppedAt: '2026-12-10T00:00:00.000Z',
  reason: 'CI не пересекает 0',
  ...overrides,
});

const journalOf = () => path.join(tempDir(), 'tasks', 'experiments.jsonl');

describe('validateResult: схема строки', () => {
  it('нормализует необязательные поля и порядок', () => {
    expect(validateResult({ id: ' e1 ', ruleId: 'r', decision: 'extend', startedAt: '2026-12-01T00:00:00.000Z' })).toEqual({
      id: 'e1', ruleId: 'r', decision: 'extend', effectPct: null, ci: null, nCards: 0, nEvents: 0,
      startedAt: '2026-12-01T00:00:00.000Z', stoppedAt: null, reason: '',
    });
  });

  it('отказ: обязательные поля, типы, согласованность решения и stoppedAt', () => {
    expect(() => validateResult(null)).toThrow(/объектом/);
    expect(() => validateResult(base({ id: '  ' }))).toThrow(/id/);
    expect(() => validateResult(base({ ruleId: 42 }))).toThrow(/ruleId/);
    expect(() => validateResult(base({ decision: 'accepted' }))).toThrow(/decision/);
    expect(() => validateResult(base({ startedAt: 'вчера' }))).toThrow(/startedAt/);
    expect(() => validateResult(base({ stoppedAt: null }))).toThrow(/stoppedAt/);
    expect(() => validateResult(base({ stoppedAt: '2026-11-01T00:00:00.000Z' }))).toThrow(/раньше startedAt/);
    expect(() => validateResult(base({ effectPct: '12%' }))).toThrow(/effectPct/);
    expect(() => validateResult(base({ decision: 'revert', effectPct: null }))).toThrow(/требует effectPct/);
    expect(() => validateResult(base({ ci: [1] }))).toThrow(/ci/);
    expect(() => validateResult(base({ ci: [5, 1] }))).toThrow(/ci/);
    expect(() => validateResult(base({ nCards: -1 }))).toThrow(/nCards/);
    expect(() => validateResult(base({ nEvents: 1.5 }))).toThrow(/nEvents/);
    expect(() => validateResult(base({ reason: 7 }))).toThrow(/reason/);
    expect(() => validateResult(base({ effectPct: 1, extra: true }))).toThrow(/неизвестное поле/);
  });

  it('extend без stoppedAt валиден: эксперимент продолжается', () => {
    expect(validateResult(base({ decision: 'extend', stoppedAt: null })).stoppedAt).toBeNull();
    expect(DECISIONS).toEqual(['adopt', 'revert', 'extend', 'set_aside']);
  });
});

describe('appendResult: атомарная дозапись', () => {
  it('пишет одну полную строку JSONL с переводом строки', () => {
    const file = journalOf();
    const record = appendResult(base(), { file });
    const text = fs.readFileSync(file, 'utf8');
    expect(text.endsWith('\n')).toBe(true);
    expect(text.split('\n').filter(Boolean)).toHaveLength(1);
    expect(JSON.parse(text)).toEqual(record);
    expect(record.id).toBe('exp-1');
  });

  it('дозапись не переписывает прежние байты', () => {
    const file = journalOf();
    appendResult(base(), { file });
    const before = fs.readFileSync(file, 'utf8');
    appendResult(base({ id: 'exp-2', ruleId: 'review.wipLimit', decision: 'revert', effectPct: -4.2 }), { file });
    const after = fs.readFileSync(file, 'utf8');
    expect(after.startsWith(before)).toBe(true);
    expect(readJournal({ file }).records.map((r) => r.id)).toEqual(['exp-1', 'exp-2']);
  });

  it('дубликат id - отказ, файл не меняется', () => {
    const file = journalOf();
    appendResult(base(), { file });
    const before = fs.readFileSync(file, 'utf8');
    expect(() => appendResult(base({ ruleId: 'other.rule' }), { file })).toThrow(/дубликат/);
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
  });

  it('файл без перевода строки в конце не склеивает строки', () => {
    const file = journalOf();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(validateResult(base())), 'utf8');
    appendResult(base({ id: 'exp-2' }), { file });
    const { records, errors } = readJournal({ file });
    expect(errors).toEqual([]);
    expect(records.map((r) => r.id)).toEqual(['exp-1', 'exp-2']);
  });
});

describe('readJournal: битая строка пропускается с предупреждением', () => {
  it('невалидный JSON и невалидная схема дают errors с номерами строк, остальное читается', () => {
    const file = journalOf();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, [
      JSON.stringify(validateResult(base())),
      'это не json',
      JSON.stringify({ id: 'exp-broken' }),
      '',
      JSON.stringify(validateResult(base({ id: 'exp-2', decision: 'set_aside', effectPct: null, ci: null, stoppedAt: '2026-12-11T00:00:00.000Z' }))),
    ].join('\n'), 'utf8');
    const { records, errors } = readJournal({ file });
    expect(records.map((r) => r.id)).toEqual(['exp-1', 'exp-2']);
    expect(errors.map((e) => [e.line, e.code])).toEqual([[2, 'bad-json'], [3, 'bad-schema']]);
    expect(summary({ file }).errors).toBe(2);
  });

  it('нет файла - пустой журнал, а не падение', () => {
    expect(readJournal({ file: path.join(tempDir(), 'нет.jsonl') })).toMatchObject({ records: [], errors: [] });
  });
});

describe('summary: счётчики решений и эффект по правилам', () => {
  it('running/extended различаются по stoppedAt, остальные - по решению', () => {
    const records = [
      validateResult(base()),
      validateResult(base({ id: 'exp-2', decision: 'revert', effectPct: -6 })),
      validateResult(base({ id: 'exp-3', decision: 'extend', stoppedAt: null, effectPct: null, ci: null })),
      validateResult(base({ id: 'exp-4', decision: 'extend', effectPct: 4 })),
      validateResult(base({ id: 'exp-5', decision: 'set_aside', effectPct: null, ci: null })),
    ];
    expect(summarize(records)).toMatchObject({ total: 5, running: 1, adopted: 1, reverted: 1, extended: 1, setAside: 1 });
    expect(statusOf(records[2])).toBe('running');
    expect(statusOf(records[3])).toBe('extended');
  });

  it('эффект по правилу - среднее по замерам, средний эффект принятых - только adopt', () => {
    const records = [
      validateResult(base({ id: 'a', effectPct: 10 })),
      validateResult(base({ id: 'b', effectPct: 20 })),
      validateResult(base({ id: 'c', decision: 'revert', effectPct: -6 })),
      validateResult(base({ id: 'd', ruleId: 'review.wipLimit', decision: 'extend', stoppedAt: null, effectPct: 4, ci: null })),
    ];
    const result = summarize(records);
    expect(result.adoptedEffectPct).toBe(15);
    expect(result.adoptedEffectN).toBe(2);
    const rule = result.byRule.find((r) => r.ruleId === 'stages.required');
    expect(rule).toMatchObject({ total: 3, adopted: 2, reverted: 1, effectPct: 8, effectN: 3, adoptedEffectPct: 15, adoptedEffectN: 2 });
  });
});

describe('experiments-report.mjs: CLI', () => {
  const writeJournal = (lines) => {
    const file = journalOf();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, lines.join('\n') + '\n', 'utf8');
    return file;
  };

  it('таблица решений и средний эффект принятых; битая строка - предупреждение в stderr', () => {
    const file = writeJournal([JSON.stringify(validateResult(base())), 'битая строка']);
    const run = spawnSync(process.execPath, [CLI, '--file', file], { encoding: 'utf8' });
    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/exp-1/);
    expect(run.stdout).toMatch(/adopt/);
    expect(run.stdout).toMatch(/\+12\.5%/);
    expect(run.stdout).toMatch(/средний эффект принятых: \+12\.5% \(n=1\)/);
    expect(run.stderr).toMatch(/предупреждение/);
    expect(run.stderr).toMatch(/:2/);
  });

  it('--json отдаёт сводку, записи и ошибки машинночитаемо', () => {
    const file = writeJournal([
      JSON.stringify(validateResult(base())),
      JSON.stringify(validateResult(base({ id: 'exp-2', ruleId: 'stages.required', decision: 'revert', effectPct: -3 }))),
      'не json',
    ]);
    const out = JSON.parse(execFileSync(process.execPath, [CLI, '--file', file, '--json'], { encoding: 'utf8' }));
    expect(out.summary).toMatchObject({ total: 2, adopted: 1, reverted: 1, errors: 1 });
    expect(out.records).toHaveLength(2);
    expect(out.errors).toEqual([{ line: 3, code: 'bad-json', message: expect.any(String) }]);
    expect(out.summary.byRule[0]).toMatchObject({ ruleId: 'stages.required', total: 2, effectPct: 4.75 });
  });

  it('пустой журнал не падает; --file без значения - отказ', () => {
    const empty = path.join(tempDir(), 'empty.jsonl');
    const out = execFileSync(process.execPath, [CLI, '--file', empty, '--json'], { encoding: 'utf8' });
    expect(JSON.parse(out).summary).toMatchObject({ total: 0, running: 0, errors: 0 });
    const bad = spawnSync(process.execPath, [CLI, '--file'], { encoding: 'utf8' });
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/использование/);
  });
});
