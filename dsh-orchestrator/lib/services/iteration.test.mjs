// Закрытие итерации на временном проекте: запись, откат при красном guard, идемпотентность.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { closeIteration, debtOnlyProblems, nextIterationNumber } from './iteration.mjs';

const PATHS = Object.freeze({
  metrics: 'tasks/metrics-log.md',
  retro: 'tasks/retro-log.md',
  cycle: 'tasks/improvement-cycle.md',
  raw: 'tasks/metrics-raw.jsonl',
  reviews: 'tasks/reviews.jsonl',
  archive: 'tasks/archive',
});

const ROW = Object.freeze({
  date: '2026-12-19',
  card: 'k2',
  tCode: '10',
  tReview: '5',
  rounds: '1',
  gates: '2',
  flakes: '0 из 2',
  files: '3',
  tree: '—',
  outcome: 'PASS',
  note: '[модель: m/x]',
});

const RETRO = (iteration) => ({
  iteration: String(iteration),
  card: 'k2',
  lesson: 'урок итерации\n',
  ts: '2026-12-19T10:00:00.000Z',
});

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iteration-service-'));
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), '## Итерация 5 · k1\nстарое ретро\n', 'utf8');
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

const fileText = (name) => {
  try { return fs.readFileSync(path.join(dir, 'tasks', name), 'utf8'); } catch { return null; }
};

describe('closeIteration', () => {
  it('чистый guard: метрика и ретро записаны в store и файлы, журналы зафиксированы', () => {
    let committed = 0;
    const result = closeIteration({
      store,
      root: dir,
      paths: PATHS,
      card: 'k2',
      iteration: 6,
      metric: { row: ROW, model: 'm/x', kind: 'tech' },
      retro: RETRO(6),
      guard: () => ({ ok: true, output: '' }),
      commit: () => { committed += 1; },
    });

    assert.equal(result.status, 'clean');
    assert.equal(result.committed, true);
    assert.equal(committed, 1);
    assert.equal(store.journals.iterations.list().length, 1);
    assert.equal(store.journals.retros.list().length, 1);
    assert.match(fileText('metrics-log.md'), /\| 2026-12-19 \| k2 \| 10 \|/);
    assert.match(fileText('retro-log.md'), /## Итерация 6 · k2/);
  });

  it('красный guard не по долгу: файлы и строки store откатаны, повтор не даёт дубль', () => {
    const before = fileText('retro-log.md');
    const redGuard = () => ({ ok: false, output: 'Проблемы: 1 штука [доска 1].\nПравило: доска' });
    const first = closeIteration({
      store, root: dir, paths: PATHS, card: 'k2', iteration: 6,
      metric: { row: ROW }, retro: RETRO(6), guard: redGuard,
    });

    assert.equal(first.status, 'red');
    assert.equal(first.removed, 2);
    assert.equal(fileText('retro-log.md'), before);
    assert.equal(fileText('metrics-log.md'), null, 'метрик-файла до итерации не было - он удалён');
    assert.equal(store.journals.iterations.list().length, 0);
    assert.equal(store.journals.retros.list().length, 0);

    const second = closeIteration({
      store, root: dir, paths: PATHS, card: 'k2', iteration: 6,
      metric: { row: ROW }, retro: RETRO(6), guard: () => ({ ok: true, output: '' }),
    });
    assert.equal(second.status, 'clean');
    assert.equal(store.journals.iterations.list().length, 1);
    assert.equal(store.journals.retros.list().length, 1);
    assert.equal((fileText('metrics-log.md').match(/\| k2 \|/g) || []).length, 1);
    assert.equal((fileText('retro-log.md').match(/^## Итерация 6 · k2$/gm) || []).length, 1);
  });

  it('долг итераций: записи сохранены, статус iteration-debt, коммита нет', () => {
    let committed = 0;
    const result = closeIteration({
      store, root: dir, paths: PATHS, card: 'k2', iteration: 6,
      metric: { row: ROW }, retro: RETRO(6),
      guard: () => ({ ok: false, output: 'Проблемы: 1 штука [итерации 1].\nПравило: итерации' }),
      isDebtOnly: (text) => text.includes('Правило: итерации'),
      commit: () => { committed += 1; },
    });

    assert.equal(result.status, 'iteration-debt');
    assert.equal(result.committed, false);
    assert.equal(committed, 0);
    assert.equal(store.journals.iterations.list().length, 1);
    assert.equal(store.journals.retros.list().length, 1);
  });

  it('сбой самого guard: записи откатаны, ошибка пробрасывается', () => {
    const before = fileText('retro-log.md');
    assert.throws(() => closeIteration({
      store, root: dir, paths: PATHS, card: 'k2', iteration: 6,
      metric: { row: ROW }, retro: RETRO(6),
      guard: () => { throw new Error('guard упал'); },
    }), /guard упал/);
    assert.equal(fileText('retro-log.md'), before);
    assert.equal(fileText('metrics-log.md'), null);
    assert.equal(store.journals.iterations.list().length, 0);
    assert.equal(store.journals.retros.list().length, 0);
  });

  it('без store или обязательных записей - TypeError до любых записей', () => {
    assert.throws(() => closeIteration({ card: 'k2', iteration: 6, metric: { row: ROW }, retro: RETRO(6) }), TypeError);
    assert.throws(() => closeIteration({ store, card: 'k2', iteration: 6, retro: RETRO(6) }), TypeError);
    assert.throws(() => closeIteration({ store, card: 'k2', iteration: 6, metric: { row: ROW } }), TypeError);
  });
});

describe('nextIterationNumber', () => {
  it('берёт максимум store.journals + 1', () => {
    store.journals.retros.add({ iteration: '5', card: 'k1', lesson: 'старое ретро\n', ts: '2026-12-19T09:00:00.000Z' });
    assert.equal(nextIterationNumber({ root: dir, store }), 6);
  });

  it('без ретро считает строки метрик store', () => {
    store.journals.iterations.add({ ...ROW, card: 'k1' });
    store.journals.iterations.add({ ...ROW, card: 'k2' });
    assert.equal(nextIterationNumber({ root: dir, store }), 3);
  });

  it('файл журнала не влияет: источник - store (k5887)', () => {
    fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), '## Итерация 99 · k9\nстарое\n', 'utf8');
    store.journals.retros.add({ iteration: '7', card: 'k7', lesson: 'из store\n', ts: '2026-12-19T09:00:00.000Z' });
    assert.equal(nextIterationNumber({ root: dir, store }), 8);
  });
});

describe('debtOnlyProblems', () => {
  it('только «итерации» - долг; смесь или пусто - нет', () => {
    assert.equal(debtOnlyProblems([{ rule: 'итерации' }]), true);
    assert.equal(debtOnlyProblems([{ rule: 'итерации' }, { rule: 'итерации' }]), true);
    assert.equal(debtOnlyProblems([{ rule: 'итерации' }, { rule: 'доска' }]), false);
    assert.equal(debtOnlyProblems([{ rules: ['итерации'] }]), true);
    assert.equal(debtOnlyProblems([]), false);
  });
});
