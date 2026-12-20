// Инструменты журналов: права, ротация и транзакция закрытия итерации на временном проекте.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { createJournalTools, metricRowOf, problemLine } from './journals.mjs';

const RETRO = '## Итерация 1 · k1\nx\n\n## Итерация 2 · k2\nx\n\n## Итерация 3 · k3\nx\n';

// k5891: t-code/t-review/rounds/gates считаются из замера store, не из рук.
const METRIC = Object.freeze({
  card: 'k2', retro: 'сделано', files: 3,
});
const ROW_METRIC = Object.freeze({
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
  store.measurements.add({
    cardId: 'k2', agent: 'coder-1t', model: 'm/x', startTs: '2026-12-19T10:00:00.000Z',
    finishTs: '2026-12-19T10:10:00.000Z', estimateMin: 10, rounds: 1,
    stages: [{ name: 'implement', sec: 540 }, { name: 'gates', sec: 60 }, { name: 'gates', sec: 60 }],
    stagesSource: 'hooks',
  });
  store.measurements.add({
    cardId: 'k2', agent: 'review-1t', model: 'm/x', startTs: '2026-12-19T10:20:00.000Z',
    finishTs: '2026-12-19T10:25:00.000Z', stages: [], stagesSource: 'agent',
  });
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
  it('чистый guard: метрика из замера и ретро записаны, статус clean', () => {
    // k5887: номер итерации по умолчанию - из store, а не из файла: сеем 1..3 туда.
    for (const n of [1, 2, 3]) {
      store.journals.retros.add({ iteration: String(n), card: 'k' + n, lesson: 'x\n', ts: '2026-12-19T0' + n + ':00:00.000Z' });
    }
    const value = toolset().iterationClose(METRIC);
    assert.equal(value.status, 'clean');
    assert.equal(value.ok, true);
    assert.equal(value.iteration, 4);
    assert.equal(store.journals.iterations.list().length, 1);
    assert.equal(store.journals.retros.list().length, 4);
    assert.match(retroText(), /## Итерация 4 · k2/);
    const [row] = store.journals.iterations.list();
    assert.equal(row.tCode, '10');
    assert.equal(row.tReview, '5');
    assert.equal(row.rounds, '1');
    assert.equal(row.gates, '2');
    assert.equal(row.source, 'measured');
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

  it('ручные t-code/t-review/rounds/gates отклоняются до записи', () => {
    for (const field of ['tCode', 'tReview', 'rounds', 'gates']) {
      assert.throws(() => toolset().iterationClose({ ...METRIC, [field]: '10' }), new RegExp('ручной ввод ' + field));
    }
    // k6021: 0 - тоже ручной ввод, когда замер есть: правило для замеренных карточек не ослаблено.
    assert.throws(() => toolset().iterationClose({ ...METRIC, gates: '0' }), /ручной ввод gates/);
    assert.equal(store.journals.iterations.list().length, 0);
  });

  it('k6021: карточка без замера закрывается с gates 0 и пометкой в ретро', () => {
    store.cards.create({ id: 'k3', columnId: 'todo', title: 'Процессная' });
    const value = toolset().iterationClose({ card: 'k3', retro: 'процессная карточка', files: 1 });
    assert.equal(value.status, 'clean');
    const row = store.journals.iterations.list().find((r) => r.card === 'k3');
    assert.equal(row.gates, '0');
    assert.match(retroText(), /гейтов не было: нет замера/);
  });

  it('неполная метрика (нет files) - отказ до записи', () => {
    assert.throws(() => toolset().iterationClose({ card: 'k2', retro: 'ретро' }), /files: число обязательно/);
    assert.equal(store.journals.iterations.list().length, 0);
  });
});

describe('journal_fix', () => {
  const seedRow = () => store.journals.iterations.add({
    iteration: '1', card: 'k2', date: '2026-12-19', tCode: '0', tReview: '0', rounds: '1',
    gates: '1', flakes: '0', files: '1', tree: '—', outcome: 'PASS', note: 'проверка',
  });

  it('правит строку по id, пишет событие и перерендеривает файл', () => {
    const row = seedRow();
    const value = toolset().journalFix({ id: row.id, set: { note: 'исправлено' } });
    assert.equal(value.ok, true);
    assert.ok(value.eventId > 0);
    assert.equal(store.journals.iterations.get(row.id).note, 'исправлено');
    assert.match(fs.readFileSync(path.join(dir, 'tasks', 'metrics-log.md'), 'utf8'), /исправлено/);
    const [event] = store.events.list({ kind: 'journal_row_changed', limit: 1 });
    assert.equal(event.payload.rowId, row.id);
    assert.equal(event.payload.journal, 'iterations');
  });

  it('удаляет строку; агенту правка запрещена', () => {
    const row = seedRow();
    assert.throws(() => toolset({ actor: 'agent' }).journalFix({ id: row.id, remove: true }), /оркестратор или владелец/);
    const value = toolset().journalFix({ id: row.id, remove: true });
    assert.equal(value.action, 'remove');
    assert.equal(store.journals.iterations.list().length, 0);
    assert.doesNotMatch(fs.readFileSync(path.join(dir, 'tasks', 'metrics-log.md'), 'utf8'), /k2/);
  });

  it('без id или с неизвестным полем - доменный отказ, store не меняется', () => {
    const row = seedRow();
    assert.throws(() => toolset().journalFix({ set: { note: 'x' } }), /целый id/);
    assert.throws(() => toolset().journalFix({ id: row.id, set: { bogus: 'x' } }), /неизвестное поле/);
    assert.equal(store.journals.iterations.get(row.id).note, 'проверка');
    assert.equal(store.events.list({ kind: 'journal_row_changed' }).length, 0);
  });
});

describe('форматирование', () => {
  it('metricRowOf: числа обязательны, flakes по умолчанию от гейтов', () => {
    const row = metricRowOf(ROW_METRIC);
    assert.equal(row.flakes, '0 из 2');
    assert.equal(row.card, 'k2');
    assert.throws(() => metricRowOf({ ...ROW_METRIC, tCode: 'много' }), /tCode/);
  });

  it('problemLine: секция по правилу, текст и починка', () => {
    assert.equal(problemLine({ rule: 'итерации', text: 'долг', fix: 'iteration-close' }), '[journals] итерации: долг → iteration-close');
  });
});
