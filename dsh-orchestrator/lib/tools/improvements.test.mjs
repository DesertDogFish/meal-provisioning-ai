// k5894: инструменты улучшений - права актора, фильтры списка, выбор пути, закрытие.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { ImprovementToolError, createImprovementTools } from './improvements.mjs';

const NOW = new Date('2026-12-19T12:00:00.000Z');
const iso = (date) => date.toISOString();

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'improvements-tools-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.columns.save({ id: 'triage', title: 'Triage', position: 0 });
  store.cards.create({ id: 'k1', columnId: 'triage', title: 'Карточка' });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

const openOne = (signal = 'rework') => store.improvements.open({
  signal, title: 'Возвраты', metric: signal, createdAt: iso(NOW),
}).row;

describe('improvement_list', () => {
  it('отдаёт кандидатов и числа статусов, фильтрует по статусу и пути', () => {
    const lead = createImprovementTools({ store, actor: 'lead' });
    const row = openOne();
    store.improvements.choosePath(row.id, {
      path: 'card', pathRef: 'k1', windowFrom: iso(NOW), windowTo: iso(new Date(NOW.getTime() + 86400000)), activatedAt: iso(NOW),
    });
    const all = lead.improvementList({});
    assert.equal(all.ok, true);
    assert.equal(all.candidates.length, 1);
    assert.deepEqual(all.counts, { active: 1 });
    assert.equal(lead.improvementList({ path: 'inject' }).candidates.length, 0);
    assert.equal(lead.improvementList({ status: 'active' }).candidates.length, 1);
    assert.throws(() => lead.improvementList({ status: 'nope' }), (error) => error instanceof ImprovementToolError && /одно из/.test(error.message));
  });

  it('агент поток читает список, но не выбирает путь', () => {
    const row = openOne();
    const agent = createImprovementTools({ store, actor: 'agent' });
    assert.equal(agent.improvementList({}).candidates.length, 1);
    assert.throws(() => agent.improvementChoose({ id: row.id, path: 'practice', ref: 'p' }),
      (error) => error instanceof ImprovementToolError && /только improvement_list/.test(error.message));
  });
});

describe('improvement_choose', () => {
  it('оркестратор выбирает путь: окно пре-регистрируется, событие пишется', () => {
    const lead = createImprovementTools({ store, actor: 'lead' });
    const row = openOne();
    const result = lead.improvementChoose({ id: row.id, path: 'practice', ref: 'practices:rework' });
    assert.equal(result.ok, true);
    assert.equal(result.candidate.status, 'active');
    assert.equal(result.candidate.path, 'practice');
    assert.ok(result.eventId);
  });

  it('аргументы и ссылка проверяются', () => {
    const lead = createImprovementTools({ store, actor: 'lead' });
    const row = openOne();
    assert.throws(() => lead.improvementChoose({ id: row.id, path: 'nope', ref: 'x' }), /одно из inject/);
    assert.throws(() => lead.improvementChoose({ id: row.id, path: 'card', ref: 'k999' }), /не найдена/);
    assert.throws(() => lead.improvementChoose({ id: row.id, path: 'practice' }), /ref: непустая строка/);
  });
});

describe('improvement_close', () => {
  it('без эпитафии оценивает эффект (окно идёт - extend), с эпитафией архивирует', () => {
    const lead = createImprovementTools({ store, actor: 'lead' });
    const row = openOne();
    lead.improvementChoose({ id: row.id, path: 'practice', ref: 'practices:rework' });
    const evaluated = lead.improvementClose({ id: row.id });
    assert.equal(evaluated.ok, true);
    assert.equal(evaluated.decision, 'extend');
    assert.equal(evaluated.changed, false);
    const archived = lead.improvementClose({ id: row.id, epitaph: 'дубль другого правила' });
    assert.equal(archived.candidate.status, 'archived');
    assert.equal(archived.candidate.epitaph, 'дубль другого правила');
    // повтор идемпотентен
    assert.equal(lead.improvementClose({ id: row.id }).changed, false);
  });
});
