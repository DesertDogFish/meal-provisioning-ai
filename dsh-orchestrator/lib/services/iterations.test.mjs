// Нумерация итераций сервисом пакета: разбор журналов и пути из workspace-конфига.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { analyzeJournals, main, parseMetricRows } from './iterations.mjs';

let dir;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iterations-service-'));
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

const RETRO = '## Итерация 1 · k1\nx\n\n## Итерация 2 · k2\nx\n\n';

describe('analyzeJournals', () => {
  it('читает дефолтные tasks/*: номера, дубли, строки метрик', () => {
    fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), RETRO + '## Итерация 2 · k3\nx\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| дата | карточка |\n|---|---|\n| 2026-12-19 | k1 | 1 |\n| 2026-12-19 | k2 | 2 |\n', 'utf8');

    const a = analyzeJournals({ root: dir });

    assert.equal(a.entriesCount, 3);
    assert.equal(a.uniqueCount, 2);
    assert.equal(a.last, 2);
    assert.deepEqual(a.dups.map((d) => d.number), ['2']);
    assert.equal(a.metrics.length, 2);
  });

  it('пути журналов из store сильнее дефолтов', () => {
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      store.settings.set('journals.retro', 'logs/retro.md');
      store.settings.set('journals.metrics', 'logs/metrics.md');
    } finally { store.close(); }
    fs.mkdirSync(path.join(dir, 'logs'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'logs', 'retro.md'), '## Итерация 7 · k7\nx\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'logs', 'metrics.md'), '| 2026-12-19 | k7 | 1 |\n', 'utf8');

    const a = analyzeJournals({ root: dir });

    assert.equal(a.last, 7);
    assert.equal(a.metrics.length, 1);
  });

  it('--check на чистой нумерации возвращает 0, на дубле - 1', () => {
    const lines = [];
    fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), RETRO, 'utf8');
    assert.equal(main(['--check'], { root: dir, log: (line) => lines.push(line) }), 0);
    fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), RETRO + '## Итерация 2 · k3\nx\n', 'utf8');
    assert.equal(main(['--check'], { root: dir, log: () => {} }), 1);
  });
});

describe('parseMetricRows', () => {
  it('берёт только строки таблицы и не падает на пустом журнале', () => {
    assert.deepEqual(parseMetricRows(''), []);
    assert.deepEqual(parseMetricRows('шапка\n| 2026-12-19 | k1 | 5 | 2 |'), [{ date: '2026-12-19', card: 'k1', tCode: '5', tReview: '2' }]);
  });
});
