// setting_propose на временном store: предложение не меняет значение, событие O.2, отказы реестра, права.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { ERROR_CODES, REDACTED, SettingToolError, createSettingTools } from './settings.mjs';

const RULES = 'test-rules-1';

let dir;
let store;

const make = (actor = 'agent', agent = 'coder-1') => createSettingTools({ store, actor, agent, rulesVersion: RULES });
const eventsOf = (kind) => store.events.list({ kind, limit: 100 });
const codeOf = (run) => {
  try {
    run();
  } catch (error) {
    return error instanceof SettingToolError ? error.code : error.name;
  }
  return null;
};

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'setting-propose-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.settings.set('board.mode', 'kanban');
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

describe('setting_propose', () => {
  it('agent предлагает: значение не меняется, событие setting_proposed с reason', () => {
    const answer = make().settingPropose({ key: 'board.mode', value: 'release', reason: 'работаем релизами' });

    assert.deepEqual(answer, { ok: true, proposed: true, key: 'board.mode', value: 'release' });
    assert.equal(store.settings.get('board.mode'), 'kanban');
    assert.equal(eventsOf('settings_change').length, 0);
    const [event] = eventsOf('setting_proposed');
    assert.equal(event.actor, 'agent');
    assert.equal(event.agent, 'coder-1');
    assert.equal(event.rulesVersion, RULES);
    assert.deepEqual(event.payload, { key: 'board.mode', value: 'release', byAgent: 'coder-1', reason: 'работаем релизами' });
  });

  it('lead тоже может propose: byAgent null, значение не меняется', () => {
    const answer = make('lead', null).settingPropose({ key: 'board.mode', value: 'release' });

    assert.deepEqual(answer, { ok: true, proposed: true, key: 'board.mode', value: 'release' });
    assert.equal(store.settings.get('board.mode'), 'kanban');
    const [event] = eventsOf('setting_proposed');
    assert.equal(event.actor, 'lead');
    assert.deepEqual(event.payload, { key: 'board.mode', value: 'release', byAgent: null });
  });

  it('неизвестный ключ - SETTING_UNKNOWN, событие не пишется', () => {
    assert.equal(codeOf(() => make().settingPropose({ key: 'board.nope', value: 1 })), ERROR_CODES.SETTING_UNKNOWN);
    assert.deepEqual(eventsOf('setting_proposed'), []);
  });

  it('невалидное значение - INVALID_ARGUMENT, событие не пишется', () => {
    assert.equal(codeOf(() => make().settingPropose({ key: 'board.mode', value: 'nope' })), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(
      codeOf(() => make().settingPropose({ key: 'pool.models', value: [{ model: 'm', count: 0 }] })),
      ERROR_CODES.INVALID_ARGUMENT,
    );
    assert.deepEqual(eventsOf('setting_proposed'), []);
  });

  it('аргументы: не объект, без ключа, без значения, пустая причина - INVALID_ARGUMENT', () => {
    const tools = make();
    assert.equal(codeOf(() => tools.settingPropose('board.mode')), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(codeOf(() => tools.settingPropose({})), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(codeOf(() => tools.settingPropose({ key: '   ', value: 1 })), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(codeOf(() => tools.settingPropose({ key: 'board.mode' })), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(codeOf(() => tools.settingPropose({ key: 'board.mode', value: 'release', reason: '  ' })), ERROR_CODES.INVALID_ARGUMENT);
    assert.deepEqual(eventsOf('setting_proposed'), []);
  });

  it('секрет: в ответе и событии REDACTED, в store значение не появляется', () => {
    const answer = make().settingPropose({ key: 'git.token', value: 'ghp-secret', reason: 'нужен токен' });

    assert.deepEqual(answer, { ok: true, proposed: true, key: 'git.token', value: REDACTED });
    assert.equal(store.settings.get('git.token', null), null);
    const [event] = eventsOf('setting_proposed');
    assert.equal(event.payload.value, REDACTED);
    assert.equal(JSON.stringify(event.payload).includes('ghp-secret'), false);
  });
});

describe('settingRegistry', () => {
  it('плоский реестр: source store, тип по схеме, секция и editable', () => {
    store.settings.set('board.theme', 'dark');
    store.settings.set('git.token', 'super-secret');
    const entries = make('user').settingRegistry();
    const byKey = new Map(entries.map((entry) => [entry.key, entry]));

    assert.equal(byKey.get('board.mode').source, 'store');
    assert.equal(byKey.get('board.mode').value, 'kanban');
    assert.equal(byKey.get('board.mode').type, 'select');
    assert.equal(byKey.get('board.mode').section, 'board');
    assert.equal(byKey.get('board.mode').editable, true);
    assert.equal(byKey.get('board.theme').type, 'select');
    assert.equal(byKey.get('git.token').type, 'secret');
    assert.deepEqual(byKey.get('git.token').value, { set: true });
    assert.equal(entries.some((entry) => JSON.stringify(entry).includes('super-secret')), false);
  });

  it('чужие ключи: секция по префиксу, editable только у настоящих настроек', () => {
    store.settings.set('access.tokenHash', '');
    store.settings.set('role.soul.coder', 'текст');
    const entries = make('user').settingRegistry();
    const byKey = new Map(entries.map((entry) => [entry.key, entry]));

    assert.equal(byKey.get('access.tokenHash').editable, false);
    assert.equal(byKey.get('role.soul.coder').editable, false);
    assert.equal(byKey.get('role.soul.coder').section, 'soul');
  });
});
