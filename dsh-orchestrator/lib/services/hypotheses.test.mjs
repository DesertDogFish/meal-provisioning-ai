// k5887: реестр гипотез - store; Markdown - рендер (фолбэк только пока store пуст).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { readHypothesisRegistry, registryRowOf, renderRegistryText } from './hypotheses.mjs';

const dirs = [];
const tempDb = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hypotheses-store-'));
  dirs.push(dir);
  return path.join(dir, '.dsh', 'orchestrator.db');
};

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const entry = (over = {}) => ({
  id: 'H1', text: 'гипотеза', prediction: 'предсказание', metric: 't_code',
  status: 'проверяется', evidence: '', createdAt: '2026-12-19T10:00:00.000Z',
  updatedAt: '2026-12-19T10:00:00.000Z', observations: [], ...over,
});

describe('k5887: реестр гипотез из store', () => {
  it('строка реестра: дата из createdAt в формате дд.мм, поля store как в Markdown', () => {
    assert.deepEqual(registryRowOf(entry()), {
      id: 'H1', date: '19.12', text: 'гипотеза', prediction: 'предсказание',
      metric: 't_code', status: 'проверяется', evidence: '', deadlineCell: '',
    });
  });

  it('текст реестра из store: H-строки и наблюдения, на которых держатся тренды', () => {
    const text = renderRegistryText([
      entry({ observations: [{ iteration: 5, text: 'n=1, сработало' }] }),
      entry({ id: 'H2', status: 'подтверждена', evidence: '4 из 4' }),
    ]);
    assert.match(text, /^\| # \| дата \| гипотеза \| предсказание \| метрика \| статус \| доказательство \|/m);
    assert.match(text, /^\| H1 \| 19\.12 \|/m);
    assert.match(text, /^- Наблюдение по H1 \(итерация 5\): n=1, сработало$/m);
    assert.match(text, /^\| H2 \| 19\.12 \|.*подтверждена/m);
  });

  it('пустой или отсутствующий store - null: Markdown решает только тогда', () => {
    assert.equal(readHypothesisRegistry({ file: path.join(tempDb(), 'orchestrator.db') }), null);
    const db = tempDb();
    const store = openStore({ file: db });
    store.close();
    assert.equal(readHypothesisRegistry({ file: db }), null);
  });

  it('заполненный store - источник: строки, текст и записи в порядке номеров', () => {
    const db = tempDb();
    const store = openStore({ file: db });
    try {
      store.hypotheses.create(entry({ id: 'H2', text: 'вторая' }));
      store.hypotheses.create(entry({ id: 'H1', text: 'первая' }));
      store.hypotheses.addObservation({ hypothesisId: 'H1', iteration: 3, text: 'замер' });
    } finally {
      store.close();
    }
    const reg = readHypothesisRegistry({ file: db });
    assert.equal(reg.source, 'store');
    assert.deepEqual(reg.rows.map((row) => row.id), ['H1', 'H2']);
    assert.equal(reg.rows[0].text, 'первая');
    assert.match(reg.mdText, /Наблюдение по H1 \(итерация 3\)/);
  });
});
