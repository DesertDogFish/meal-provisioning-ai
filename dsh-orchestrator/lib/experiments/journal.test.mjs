// Журнал экспериментов на node:test - порт scripts/lib/experiments/journal.test.mjs.
// CLI experiments-report.mjs остаётся в основном репозитории, поэтому его кейсы проверяют
// те же данные через summary()/readJournal(): форматирование таблицы и разбор argv
// покрывает исходный тест CLI.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';

import { DECISIONS, appendResult, readJournal, statusOf, summarize, summary, validateResult } from './journal.mjs';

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
const writeJournal = (lines) => {
  const file = journalOf();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, lines.join('\n') + '\n', 'utf8');
  return file;
};

describe('validateResult: схема строки', () => {
  it('нормализует необязательные поля и порядок', () => {
    assert.deepEqual(validateResult({ id: ' e1 ', ruleId: 'r', decision: 'extend', startedAt: '2026-12-01T00:00:00.000Z' }), {
      id: 'e1', ruleId: 'r', decision: 'extend', effectPct: null, ci: null, nCards: 0, nEvents: 0,
      startedAt: '2026-12-01T00:00:00.000Z', stoppedAt: null, reason: '',
    });
  });

  it('отказ: обязательные поля, типы, согласованность решения и stoppedAt', () => {
    assert.throws(() => validateResult(null), /объектом/);
    assert.throws(() => validateResult(base({ id: '  ' })), /id/);
    assert.throws(() => validateResult(base({ ruleId: 42 })), /ruleId/);
    assert.throws(() => validateResult(base({ decision: 'accepted' })), /decision/);
    assert.throws(() => validateResult(base({ startedAt: 'вчера' })), /startedAt/);
    assert.throws(() => validateResult(base({ stoppedAt: null })), /stoppedAt/);
    assert.throws(() => validateResult(base({ stoppedAt: '2026-11-01T00:00:00.000Z' })), /раньше startedAt/);
    assert.throws(() => validateResult(base({ effectPct: '12%' })), /effectPct/);
    assert.throws(() => validateResult(base({ decision: 'revert', effectPct: null })), /требует effectPct/);
    assert.throws(() => validateResult(base({ ci: [1] })), /ci/);
    assert.throws(() => validateResult(base({ ci: [5, 1] })), /ci/);
    assert.throws(() => validateResult(base({ nCards: -1 })), /nCards/);
    assert.throws(() => validateResult(base({ nEvents: 1.5 })), /nEvents/);
    assert.throws(() => validateResult(base({ reason: 7 })), /reason/);
    assert.throws(() => validateResult(base({ effectPct: 1, extra: true })), /неизвестное поле/);
  });

  it('extend без stoppedAt валиден: эксперимент продолжается', () => {
    assert.equal(validateResult(base({ decision: 'extend', stoppedAt: null })).stoppedAt, null);
    assert.deepEqual(DECISIONS, ['adopt', 'revert', 'extend', 'set_aside']);
  });
});

describe('appendResult: атомарная дозапись', () => {
  it('пишет одну полную строку JSONL с переводом строки', () => {
    const file = journalOf();
    const record = appendResult(base(), { file });
    const text = fs.readFileSync(file, 'utf8');
    assert.equal(text.endsWith('\n'), true);
    assert.equal(text.split('\n').filter(Boolean).length, 1);
    assert.deepEqual(JSON.parse(text), record);
    assert.equal(record.id, 'exp-1');
  });

  it('дозапись не переписывает прежние байты', () => {
    const file = journalOf();
    appendResult(base(), { file });
    const before = fs.readFileSync(file, 'utf8');
    appendResult(base({ id: 'exp-2', ruleId: 'review.wipLimit', decision: 'revert', effectPct: -4.2 }), { file });
    const after = fs.readFileSync(file, 'utf8');
    assert.equal(after.startsWith(before), true);
    assert.deepEqual(readJournal({ file }).records.map((r) => r.id), ['exp-1', 'exp-2']);
  });

  it('дубликат id - отказ, файл не меняется', () => {
    const file = journalOf();
    appendResult(base(), { file });
    const before = fs.readFileSync(file, 'utf8');
    assert.throws(() => appendResult(base({ ruleId: 'other.rule' }), { file }), /дубликат/);
    assert.equal(fs.readFileSync(file, 'utf8'), before);
  });

  it('файл без перевода строки в конце не склеивает строки', () => {
    const file = journalOf();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(validateResult(base())), 'utf8');
    appendResult(base({ id: 'exp-2' }), { file });
    const { records, errors } = readJournal({ file });
    assert.deepEqual(errors, []);
    assert.deepEqual(records.map((r) => r.id), ['exp-1', 'exp-2']);
  });
});

describe('readJournal: битая строка пропускается с предупреждением', () => {
  it('невалидный JSON и невалидная схема дают errors с номерами строк, остальное читается', () => {
    const file = writeJournal([
      JSON.stringify(validateResult(base())),
      'это не json',
      JSON.stringify({ id: 'exp-broken' }),
      '',
      JSON.stringify(validateResult(base({ id: 'exp-2', decision: 'set_aside', effectPct: null, ci: null, stoppedAt: '2026-12-11T00:00:00.000Z' }))),
    ]);
    const { records, errors } = readJournal({ file });
    assert.deepEqual(records.map((r) => r.id), ['exp-1', 'exp-2']);
    assert.deepEqual(errors.map((e) => [e.line, e.code]), [[2, 'bad-json'], [3, 'bad-schema']]);
    assert.equal(summary({ file }).errors, 2);
  });

  it('нет файла - пустой журнал, а не падение', () => {
    const journal = readJournal({ file: path.join(tempDir(), 'нет.jsonl') });
    assert.deepEqual(journal.records, []);
    assert.deepEqual(journal.errors, []);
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
    const result = summarize(records);
    assert.deepEqual(
      { total: result.total, running: result.running, adopted: result.adopted, reverted: result.reverted, extended: result.extended, setAside: result.setAside },
      { total: 5, running: 1, adopted: 1, reverted: 1, extended: 1, setAside: 1 },
    );
    assert.equal(statusOf(records[2]), 'running');
    assert.equal(statusOf(records[3]), 'extended');
  });

  it('эффект по правилу - среднее по замерам, средний эффект принятых - только adopt', () => {
    const records = [
      validateResult(base({ id: 'a', effectPct: 10 })),
      validateResult(base({ id: 'b', effectPct: 20 })),
      validateResult(base({ id: 'c', decision: 'revert', effectPct: -6 })),
      validateResult(base({ id: 'd', ruleId: 'review.wipLimit', decision: 'extend', stoppedAt: null, effectPct: 4, ci: null })),
    ];
    const result = summarize(records);
    assert.equal(result.adoptedEffectPct, 15);
    assert.equal(result.adoptedEffectN, 2);
    const rule = result.byRule.find((r) => r.ruleId === 'stages.required');
    assert.deepEqual(
      { total: rule.total, adopted: rule.adopted, reverted: rule.reverted, effectPct: rule.effectPct, effectN: rule.effectN, adoptedEffectPct: rule.adoptedEffectPct, adoptedEffectN: rule.adoptedEffectN },
      { total: 3, adopted: 2, reverted: 1, effectPct: 8, effectN: 3, adoptedEffectPct: 15, adoptedEffectN: 2 },
    );
  });
});

describe('experiments-report.mjs: данные отчёта (CLI вне пакета)', () => {
  // Табличное форматирование и разбор argv проверяет исходный тест CLI; здесь - его данные.
  it('таблица решений и средний эффект принятых; битая строка - предупреждение', () => {
    const file = writeJournal([JSON.stringify(validateResult(base())), 'битая строка']);
    const result = summary({ file });
    assert.equal(result.total, 1);
    assert.equal(result.adopted, 1);
    assert.equal(result.adoptedEffectPct, 12.5);
    assert.equal(result.adoptedEffectN, 1);
    assert.equal(result.errors, 1);
  });

  it('--json отдаёт сводку, записи и ошибки машинночитаемо', () => {
    const file = writeJournal([
      JSON.stringify(validateResult(base())),
      JSON.stringify(validateResult(base({ id: 'exp-2', ruleId: 'stages.required', decision: 'revert', effectPct: -3 }))),
      'не json',
    ]);
    const { records, errors } = readJournal({ file });
    const result = summary({ file });
    assert.deepEqual(
      { total: result.total, adopted: result.adopted, reverted: result.reverted, errors: result.errors },
      { total: 2, adopted: 1, reverted: 1, errors: 1 },
    );
    assert.equal(records.length, 2);
    assert.deepEqual(errors.map((e) => ({ line: e.line, code: e.code })), [{ line: 3, code: 'bad-json' }]);
    assert.equal(typeof errors[0].message, 'string');
    assert.deepEqual(
      { ruleId: result.byRule[0].ruleId, total: result.byRule[0].total, effectPct: result.byRule[0].effectPct },
      { ruleId: 'stages.required', total: 2, effectPct: 4.75 },
    );
  });

  it('пустой журнал не падает', () => {
    const empty = path.join(tempDir(), 'empty.jsonl');
    const result = summary({ file: empty });
    assert.deepEqual({ total: result.total, running: result.running, errors: result.errors }, { total: 0, running: 0, errors: 0 });
  });
});
