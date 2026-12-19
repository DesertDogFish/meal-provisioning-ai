// Инструменты журналов: права, ротация и транзакция закрытия итерации на временном проекте.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { createJournalTools, metricRowOf, problemLine } from './journals.mjs';

const RETRO = '## Итерация 1 · k1\nx\n\n## Итерация 2 · k2\nx\n\n## Итерация 3 · k3\nx\n';

const METRIC = Object.freeze({
  card: 'k2', retro: 'сделано', tCode: 10, tReview: 5, rounds: 1, gates: 2, files: 3,
});

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'journal-tools-'));
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.dsh'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), RETRO, 'utf8');
  store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  store.cards.create({ id: 'k2', columnId: 'todo', title: 'Срез' });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

const toolset = (options = {}) => createJournalTools({ root: dir, store, actor: 'lead', guard: () => ({ ok: true, problems: [] }), ...options });
const retroText = () => fs.readFileSync(path.join(dir, 'tasks', 'retro-log.md'), 'utf8');

describe('journal_rotate', () => {
  it('по умолчанию план: файл не меняется', () => {
    const value = toolset().journalRotate({ keep: 1 });
    assert.equal(value.ok, true);
    assert.equal(value.changed, true);
    assert.equal(value.applied, false);
    assert.equal(retroText(), RETRO);
  });

  it('агенту-исполнителю apply запрещён, план разрешён', () => {
    const agentTools = toolset({ actor: 'agent' });
    assert.throws(() => agentTools.journalRotate({ keep: 1, apply: true }), /оркестратор или владелец/);
    assert.equal(agentTools.journalRotate({ keep: 1 }).changed, true);
  });

  it('apply переносит в архив и повтор идемпотентен', () => {
    const tools = toolset();
    const applied = tools.journalRotate({ keep: 1, apply: true });
    assert.equal(applied.applied, true);
    assert.match(applied.archive, /tasks\/archive\//);
    assert.match(retroText(), /## Итерация 3/);
    assert.doesNotMatch(retroText(), /## Итерация 1/);
    assert.equal(tools.journalRotate({ keep: 1, apply: true }).changed, false);
  });
});

describe('iteration_close', () => {
  it('чистый guard: метрика и ретро записаны, статус clean', () => {
    const value = toolset().iterationClose(METRIC);
    assert.equal(value.status, 'clean');
    assert.equal(value.ok, true);
    assert.equal(value.iteration, 4);
    assert.equal(store.journals.iterations.list().length, 1);
    assert.equal(store.journals.retros.list().length, 1);
    assert.match(retroText(), /## Итерация 4 · k2/);
  });

  it('красный guard: записи откатаны, статус red', () => {
    const before = retroText();
    const value = toolset({
      guard: () => ({ problems: [{ rule: 'доска', text: 'карточка не в колонке', fix: 'card_move' }] }),
    }).iterationClose(METRIC);
    assert.equal(value.status, 'red');
    assert.equal(value.ok, false);
    assert.equal(value.removed, 2);
    assert.equal(retroText(), before);
    assert.equal(store.journals.iterations.list().length, 0);
    assert.equal(store.journals.retros.list().length, 0);
  });

  it('долг итераций: записи сохранены, статус iteration-debt', () => {
    const value = toolset({ guard: () => ({ problems: [{ rule: 'итерации', text: 'долг итераций' }] }) }).iterationClose(METRIC);
    assert.equal(value.status, 'iteration-debt');
    assert.equal(value.ok, true);
    assert.equal(store.journals.iterations.list().length, 1);
  });

  it('агенту закрытие запрещено; без карточки - CARD_NOT_FOUND', () => {
    assert.throws(() => toolset({ actor: 'agent' }).iterationClose(METRIC), /оркестратор или владелец/);
    assert.throws(() => toolset().iterationClose({ ...METRIC, card: 'k999' }), /нет в доске/);
  });

  it('неполная метрика - отказ до записи', () => {
    assert.throws(() => toolset().iterationClose({ ...METRIC, gates: undefined }), /gates: число обязательно/);
    assert.equal(store.journals.iterations.list().length, 0);
  });
});

describe('форматирование', () => {
  it('metricRowOf: числа обязательны, flakes по умолчанию от гейтов', () => {
    const row = metricRowOf(METRIC);
    assert.equal(row.flakes, '0 из 2');
    assert.equal(row.card, 'k2');
    assert.throws(() => metricRowOf({ ...METRIC, tCode: 'много' }), /tCode/);
  });

  it('problemLine: секция по правилу, текст и починка', () => {
    assert.equal(problemLine({ rule: 'итерации', text: 'долг', fix: 'iteration-close' }), '[journals] итерации: долг → iteration-close');
  });
});
