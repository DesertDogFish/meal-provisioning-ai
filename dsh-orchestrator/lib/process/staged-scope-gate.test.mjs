// k5984: staged-scope в бандле - то же правило, что у продуктового check-staged-scope (k5928),
// но доска читается из store, а файл задачи - note самой карточки.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';

import { ACTIVE_COLUMN_IDS, activePatterns, gate, isActiveCard } from './staged-scope-gate.mjs';
import { openStore } from '../store/index.mjs';

const dirs = [];
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'staged-scope-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe('staged-scope-gate: активные карточки', () => {
  const columns = [
    { id: 'todo', title: 'Todo' },
    { id: 'c2', title: 'In Progress' },
    { id: 'review', title: 'Review' },
    { id: 'done', title: 'Done' },
  ];

  it('семантический id колонки - активная', () => {
    for (const id of ACTIVE_COLUMN_IDS) assert.equal(isActiveCard({ columnId: id }, columns), true, id);
  });

  it('старая доска: колонка узнаётся по названию', () => {
    assert.equal(isActiveCard({ columnId: 'c2' }, columns), true);
    assert.equal(isActiveCard({ columnId: 'review' }, columns), true);
  });

  it('Todo, Done и неизвестная колонка - не активные', () => {
    for (const columnId of ['todo', 'done', 'c9']) assert.equal(isActiveCard({ columnId }, columns), false, columnId);
  });
});

describe('staged-scope-gate: шаблоны из store', () => {
  it('собирает «файлы:» только активных карточек', () => {
    const dir = tempDir();
    const file = path.join(dir, '.dsh', 'orchestrator.db');
    const store = openStore({ file });
    try {
      store.columns.save({ id: 'in_progress', title: 'In Progress', position: 1 });
      store.columns.save({ id: 'done', title: 'Done', position: 2 });
      store.cards.create({ id: 'k1', columnId: 'in_progress', title: 'в работе', note: 'файлы: src/a.ts, backend/b.java' });
      store.cards.create({ id: 'k2', columnId: 'done', title: 'готово', note: 'файлы: src/c.ts' });
    } finally {
      store.close();
    }
    assert.deepEqual(activePatterns({ storeFile: file }), ['src/a.ts', 'backend/b.java']);
  });

  it('store недоступен - пусто (продуктовые пути блокируются с подсказкой)', () => {
    assert.deepEqual(activePatterns({ storeFile: path.join(tempDir(), 'нет', 'store.db') }), []);
  });
});

describe('staged-scope-gate: решение', () => {
  const product = () => ['src/', 'backend/', 'e2e/'];

  it('override владельца пропускает, пустая строка - нет', () => {
    const git = () => ['src/a.ts'];
    assert.equal(gate({ env: { DSH_OWNER_COMMIT_REASON: '  ' }, git, patterns: () => [] }).code, 1);
    const over = gate({ env: { DSH_OWNER_COMMIT_REASON: 'осознанный коммит' }, git, patterns: () => [] });
    assert.equal(over.code, 0);
    assert.match(over.lines[0], /override владельца: осознанный коммит/);
  });

  it('git недоступен - проверка пропущена', () => {
    assert.equal(gate({ env: {}, git: () => null, patterns: () => [] }).code, 0);
  });

  it('процессные пути проходят без карточки, продуктовые - блокируются', () => {
    const git = () => ['dsh-orchestrator/lib/x.mjs', 'src/a.ts'];
    assert.equal(gate({ env: {}, git, patterns: () => [] }).code, 1);
    const lines = gate({ env: {}, git, patterns: () => [] }).lines;
    assert.match(lines[0], /staged вне файлов активных карточек/);
    assert.ok(lines.includes('  src/a.ts'));
    assert.ok(!lines.some((line) => line.includes('dsh-orchestrator')));
  });

  it('файл карточки в шаблонах - проходит', () => {
    const git = () => ['src/a.ts'];
    assert.equal(gate({ env: {}, git, patterns: () => ['src/*.ts'] }).code, 0);
  });
});
