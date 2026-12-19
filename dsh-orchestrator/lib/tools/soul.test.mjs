// Инструменты Соула: права слоёв (§17.2) и версии на временном store.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { SoulToolError, createSoulTools } from './soul.mjs';

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soul-tools-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

const toolsFor = (actor, agent = null) => createSoulTools({ store, actor, agent });

/** Код отказа инструмента: 'OK', если вызов прошёл. */
const codeOf = (call) => {
  try {
    call();
  } catch (error) {
    assert.ok(error instanceof SoulToolError, error?.stack);
    return error.code;
  }
  return 'OK';
};

describe('soul_show', () => {
  it('отдаёт текст Соула, вставки и историю версий', () => {
    store.settings.set('role.soul.coder', 'Ты кодер.');
    store.settings.set('role.insertions.coder', [
      { author: 'lead', text: 'Сначала тесты.', ts: '2026-01-01T00:00:00.000Z' },
    ]);
    store.settings.souls.add({ role: 'coder', soulText: 'Ты кодер.', changedBy: 'user' });

    const shown = toolsFor('lead').soulShow({ role: 'coder' });

    assert.equal(shown.role, 'coder');
    assert.equal(shown.soul, 'Ты кодер.');
    assert.deepEqual(shown.insertions.map((item) => item.text), ['Сначала тесты.']);
    assert.deepEqual(shown.versions.map((item) => item.version), [1]);
  });

  it('незнакомая роль - ROLE_UNKNOWN', () => {
    assert.equal(codeOf(() => toolsFor('lead').soulShow({ role: 'chef' })), 'ROLE_UNKNOWN');
  });
});

describe('soul_insert', () => {
  it('lead вставляет в роль воркера, не трогая Соул владельца', () => {
    store.settings.set('role.soul.coder', 'Ты кодер.');

    const result = toolsFor('lead').soulInsert({ role: 'coder', text: 'Сначала тесты.' });

    assert.equal(result.ok, true);
    assert.equal(result.insertion.author, 'lead');
    assert.equal(store.settings.get('role.soul.coder'), 'Ты кодер.');
    assert.deepEqual(store.settings.get('role.insertions.coder').map((item) => item.text), ['Сначала тесты.']);
    assert.equal(store.events.list({ kind: 'soul_inserted' }).length, 1);
  });

  it('в Соул оркестратора - только по команде владельца', () => {
    const lead = toolsFor('lead');

    assert.equal(codeOf(() => lead.soulInsert({ role: 'orchestrator', text: 'решение' })), 'SOUL_FORBIDDEN');
    assert.equal(lead.soulInsert({ role: 'orchestrator', text: 'решение', ownerInstruction: 'владелец: запиши' }).ok, true);
  });
});

describe('soul_remove', () => {
  it('lead убирает вставку по индексу, остальные сохраняют порядок', () => {
    const lead = toolsFor('lead');
    lead.soulInsert({ role: 'coder', text: 'первая' });
    lead.soulInsert({ role: 'coder', text: 'вторая' });

    const result = lead.soulRemove({ role: 'coder', index: 0 });

    assert.equal(result.ok, true);
    assert.equal(result.removed.text, 'первая');
    assert.deepEqual(result.insertions.map((item) => item.text), ['вторая']);
    assert.equal(store.settings.get('role.insertions.coder').length, 1);
    assert.equal(store.events.list({ kind: 'soul_remove' }).length, 1);
  });

  it('неверный индекс отклонён, список не меняется', () => {
    const lead = toolsFor('lead');
    lead.soulInsert({ role: 'coder', text: 'одна' });

    assert.equal(codeOf(() => lead.soulRemove({ role: 'coder', index: 3 })), 'INVALID_ARGUMENT');
    assert.equal(codeOf(() => lead.soulRemove({ role: 'coder', index: -1 })), 'INVALID_ARGUMENT');
    assert.equal(codeOf(() => lead.soulRemove({ role: 'coder', index: 'ноль' })), 'INVALID_ARGUMENT');
    assert.deepEqual(store.settings.get('role.insertions.coder').map((item) => item.text), ['одна']);
    assert.equal(store.events.list({ kind: 'soul_remove' }).length, 0);
  });

  it('в Соул оркестратора - только по команде владельца', () => {
    const lead = toolsFor('lead');
    lead.soulInsert({ role: 'orchestrator', text: 'решение', ownerInstruction: 'владелец: запиши' });

    assert.equal(codeOf(() => lead.soulRemove({ role: 'orchestrator', index: 0 })), 'SOUL_FORBIDDEN');
    assert.equal(store.settings.get('role.insertions.orchestrator').length, 1);

    const removed = lead.soulRemove({ role: 'orchestrator', index: 0, ownerInstruction: 'владелец: убери' });

    assert.equal(removed.removed.text, 'решение');
    assert.deepEqual(removed.insertions, []);
  });
});

describe('soul_set', () => {
  it('lead запрещён: текст владельца не меняется', () => {
    store.settings.set('role.soul.coder', 'Ты кодер.');

    assert.equal(codeOf(() => toolsFor('lead').soulSet({ role: 'coder', text: 'другое' })), 'SOUL_FORBIDDEN');
    assert.equal(store.settings.get('role.soul.coder'), 'Ты кодер.');
  });

  it('user меняет текст и получает версию снапшота', () => {
    const result = toolsFor('user').soulSet({ role: 'coder', text: 'Ты кодер v2.' });

    assert.equal(result.version, 1);
    assert.equal(store.settings.get('role.soul.coder'), 'Ты кодер v2.');
    assert.equal(store.settings.souls.get('coder', 1).soulText, 'Ты кодер v2.');
    assert.equal(store.events.list({ kind: 'soul_saved' }).length, 1);
  });
});

describe('soul_restore', () => {
  it('user откатывает версию, и откат пишется новой версией', () => {
    const owner = toolsFor('user');
    owner.soulSet({ role: 'coder', text: 'первый' });
    owner.soulSet({ role: 'coder', text: 'второй' });

    const restored = owner.soulRestore({ role: 'coder', version: 1 });

    assert.equal(restored.soul, 'первый');
    assert.equal(restored.version, 3);
    assert.equal(store.settings.get('role.soul.coder'), 'первый');
    assert.deepEqual(store.settings.souls.list('coder').map((item) => item.soulText), ['первый', 'второй', 'первый']);
  });

  it('lead запрещён, отсутствующая версия - VERSION_NOT_FOUND', () => {
    toolsFor('user').soulSet({ role: 'coder', text: 'первый' });

    assert.equal(codeOf(() => toolsFor('lead').soulRestore({ role: 'coder', version: 1 })), 'SOUL_FORBIDDEN');
    assert.equal(codeOf(() => toolsFor('user').soulRestore({ role: 'coder', version: 9 })), 'VERSION_NOT_FOUND');
  });
});
