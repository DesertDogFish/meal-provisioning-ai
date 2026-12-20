// k4868: инструменты пула и настроек - права трёх акторов, реестр O.6, события, секреты.
// Каждый тест работает на временной БД; сеть и git не нужны.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openStore } from '../../../dsh-orchestrator/lib/store/index.mjs';
import { ERROR_CODES as POOL_ERRORS, createPoolTools } from '../../../dsh-orchestrator/lib/tools/pool.mjs';
import { ERROR_CODES as SETTING_ERRORS, REDACTED, createSettingTools } from '../../../dsh-orchestrator/lib/tools/settings.mjs';

const RULES = 'test-rules-1';
const MODEL = 'deepseek/deepseek-v4.1-flash';
const OTHER = 'deepseek/savant';
const NEW_MODEL = 'opencode-go/new-model';
const CATALOG = [MODEL, OTHER];

let dir;
let store;

const makePool = (overrides = {}) => createPoolTools({ store, actor: 'lead', rulesVersion: RULES, modelCatalog: CATALOG, ...overrides });
const makeSettings = (overrides = {}) => createSettingTools({ store, actor: 'lead', rulesVersion: RULES, ...overrides });
const poolValue = () => store.settings.get('pool.models');
const eventsOf = (kind) => store.events.list({ kind, limit: 1000 });

/** Ошибка инструмента с ожидаемым машинным кодом. */
function expectCode(run, code) {
  let caught = null;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).not.toBeNull();
  expect(caught.code).toBe(code);
  return caught;
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pool-settings-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.settings.set('board.mode', 'kanban');
  store.settings.set('pool.models', [
    { model: MODEL, count: 2, maxWorkers: 2, supportsImages: true },
    { model: OTHER, count: 1 },
  ]);
});

afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('pool_show', () => {
  it('состав пула и занятость из открытых замеров', () => {
    const pool = makePool();
    store.measurements.add({ agent: 'coder-1', model: MODEL });
    store.measurements.add({ agent: 'coder-2', model: MODEL });
    const finished = store.measurements.add({ agent: 'coder-3', model: OTHER });
    store.measurements.finish(finished.id);
    expect(pool.poolShow()).toEqual([
      { model: MODEL, count: 2, maxWorkers: 2, supportsImages: true, status: 'active', busy: 2, free: 0 },
      { model: OTHER, count: 1, maxWorkers: 1, supportsImages: false, status: 'active', busy: 0, free: 1 },
    ]);
  });

  it('read-only: агент видит пул, событий нет', () => {
    const pool = makePool({ actor: 'agent' });
    expect(pool.poolShow()).toHaveLength(2);
    expect(store.events.list({ limit: 1000 })).toEqual([]);
  });

  it('модель вне каталога профиля - unregistered', () => {
    const pool = makePool({ modelCatalog: [OTHER] });
    expect(pool.poolShow()[0]).toMatchObject({ model: MODEL, status: 'unregistered' });
  });

  it('без каталога профиля: pool_show деградирует, pool_change отказывает', () => {
    const pool = createPoolTools({ store });
    expect(pool.poolShow()).toEqual([
      expect.objectContaining({ model: MODEL, status: 'unknown', busy: 0, free: 2 }),
      expect.objectContaining({ model: OTHER, status: 'unknown', busy: 0, free: 1 }),
    ]);
    expect(() => pool.poolChange({ model: MODEL, count: 3 })).toThrow(/каталог моделей/);
  });
});

describe('pool_change', () => {
  it('владелец меняет свою модель, чужая запись не меняется', () => {
    const pool = makePool({ actor: 'user' });
    const before = poolValue();
    const answer = pool.poolChange({ model: MODEL, count: 3, maxWorkers: 4 });
    expect(answer).toMatchObject({
      ok: true, changed: true, registered: true, model: MODEL, count: 3, maxWorkers: 4, old: { count: 2, maxWorkers: 2 },
    });
    const after = poolValue();
    expect(after[0]).toEqual({ model: MODEL, count: 3, maxWorkers: 4, supportsImages: true });
    expect(after[1]).toEqual(before[1]);
    const [event] = eventsOf('settings_change');
    expect(event).toMatchObject({ actor: 'user', rulesVersion: RULES });
    expect(event.payload).toMatchObject({ key: 'pool.models', old: before, new: after, ownerInstruction: null });
  });

  it('целые >= 0 и хотя бы одно поле: отрицательное, дробное и пустой вызов отклоняются', () => {
    const pool = makePool({ actor: 'user' });
    expectCode(() => pool.poolChange({ model: MODEL, count: -1 }), POOL_ERRORS.INVALID_POOL);
    expectCode(() => pool.poolChange({ model: MODEL, maxWorkers: 1.5 }), POOL_ERRORS.INVALID_POOL);
    expectCode(() => pool.poolChange({ model: MODEL }), POOL_ERRORS.INVALID_POOL);
    expectCode(() => pool.poolChange({ model: 'без-провайдера', count: 1 }), POOL_ERRORS.INVALID_POOL);
    expect(eventsOf('settings_change')).toEqual([]);
  });

  it('count 0: O.6 допускает 0, реестр store - нет; отказ виден числом', () => {
    const pool = makePool({ actor: 'user' });
    const error = expectCode(() => pool.poolChange({ model: MODEL, count: 0 }), POOL_ERRORS.INVALID_POOL);
    expect(error.message).toMatch(/1\.\.32/);
  });

  it('оркестратор: без инструкции отказ, с инструкцией - меняет', () => {
    const pool = makePool({ actor: 'lead' });
    expectCode(() => pool.poolChange({ model: MODEL, count: 5 }), POOL_ERRORS.NEEDS_OWNER_INSTRUCTION);
    expect(eventsOf('settings_change')).toEqual([]);
    pool.poolChange({ model: MODEL, count: 5, ownerInstruction: 'владелец: добавь слоты flash' });
    expect(poolValue()[0].count).toBe(5);
    expect(eventsOf('settings_change')[0].payload.ownerInstruction).toBe('владелец: добавь слоты flash');
  });

  it('агент потока пул не меняет', () => {
    const pool = makePool({ actor: 'agent' });
    expectCode(() => pool.poolChange({ model: MODEL, count: 1 }), POOL_ERRORS.POOL_FORBIDDEN);
    expect(eventsOf('settings_change')).toEqual([]);
  });

  it('незарегистрированная модель: строка сохранена, ответ registered:false со сниппетом', () => {
    const pool = makePool({ actor: 'user', modelCatalog: [OTHER] });
    const answer = pool.poolChange({ model: MODEL, count: 1 });
    expect(answer).toMatchObject({ ok: true, changed: true, registered: false });
    expect(answer.snippet).toContain('allowedModels');
    expect(answer.snippet).toContain(MODEL);
    expect(poolValue()[0].count).toBe(1);
  });

  it('новая модель из каталога добавляется в конец пула', () => {
    const pool = makePool({ actor: 'user', modelCatalog: [...CATALOG, NEW_MODEL] });
    const answer = pool.poolChange({ model: NEW_MODEL, count: 2 });
    expect(answer).toMatchObject({ registered: true, changed: true, count: 2, maxWorkers: 2 });
    expect(poolValue()).toHaveLength(3);
    expect(poolValue()[2]).toEqual({ model: NEW_MODEL, count: 2 });
  });

  it('повтор с теми же значениями идемпотентен: changed:false и второго события нет', () => {
    const pool = makePool({ actor: 'user' });
    pool.poolChange({ model: MODEL, count: 3 });
    const repeat = pool.poolChange({ model: MODEL, count: 3 });
    expect(repeat.changed).toBe(false);
    expect(eventsOf('settings_change')).toHaveLength(1);
  });
});

describe('setting_show', () => {
  it('один ключ - значение, неизвестный - null', () => {
    const tools = makeSettings();
    expect(tools.settingShow({ key: 'board.mode' })).toEqual({ key: 'board.mode', value: 'kanban' });
    expect(tools.settingShow({ key: 'board.nope' })).toBeNull();
  });

  it('дерево по разделам', () => {
    const tree = makeSettings().settingShow();
    expect(tree.board.mode).toBe('kanban');
    expect(tree.pool.models).toEqual(poolValue());
  });

  it('секреты: только «задан/не задан», ни в ключе, ни в дереве', () => {
    store.settings.set('git.token', 'super-secret-token');
    store.settings.set('secret.apiKey', 'second-secret');
    store.settings.set('access.tokenHash', 'a'.repeat(64));
    const tools = makeSettings();
    expect(tools.settingShow({ key: 'git.token' })).toEqual({ key: 'git.token', secret: true, set: true });
    const tree = tools.settingShow();
    expect(tree.git.token).toEqual({ set: true });
    expect(tree.secret.apiKey).toEqual({ set: true });
    expect(tree.access.tokenHash).toEqual({ set: true });
    const text = JSON.stringify(tree);
    for (const secret of ['super-secret-token', 'second-secret', 'a'.repeat(64)]) expect(text).not.toContain(secret);
  });

  it('незаданный секрет - set:false', () => {
    expect(makeSettings().settingShow({ key: 'git.token' })).toEqual({ key: 'git.token', secret: true, set: false });
  });
});

describe('setting_change', () => {
  it('владелец меняет и пишет settings_change с old/new', () => {
    const tools = makeSettings({ actor: 'user' });
    const answer = tools.settingChange({ key: 'board.mode', value: 'release' });
    expect(answer).toMatchObject({ ok: true, changed: true, key: 'board.mode', old: 'kanban', new: 'release' });
    expect(store.settings.get('board.mode')).toBe('release');
    expect(eventsOf('settings_change')[0].payload).toMatchObject({ key: 'board.mode', old: 'kanban', new: 'release' });
  });

  it('оркестратор без инструкции: NEEDS_OWNER_INSTRUCTION, значение не меняется', () => {
    const tools = makeSettings();
    expectCode(() => tools.settingChange({ key: 'board.mode', value: 'release' }), SETTING_ERRORS.NEEDS_OWNER_INSTRUCTION);
    expect(store.settings.get('board.mode')).toBe('kanban');
    expect(eventsOf('settings_change')).toEqual([]);
  });

  it('оркестратор с инструкцией меняет', () => {
    const tools = makeSettings();
    tools.settingChange({ key: 'board.mode', value: 'release', ownerInstruction: 'переключи в релиз' });
    expect(store.settings.get('board.mode')).toBe('release');
    expect(eventsOf('settings_change')[0].payload.ownerInstruction).toBe('переключи в релиз');
  });

  it('оркестратор без свитча leadCanChangeSettings - только предложение', () => {
    store.settings.set('automation.leadCanChangeSettings', false);
    const tools = makeSettings();
    const answer = tools.settingChange({ key: 'board.mode', value: 'release', ownerInstruction: 'переключи в релиз' });
    expect(answer).toMatchObject({ ok: true, changed: false, proposed: true, byAgent: null });
    expect(store.settings.get('board.mode')).toBe('kanban');
    expect(eventsOf('settings_change')).toEqual([]);
    expect(eventsOf('setting_proposed')).toHaveLength(1);
  });

  it('агент при agentCannotChangeSettings: отказ', () => {
    const tools = makeSettings({ actor: 'agent', agent: 'coder-1' });
    expectCode(() => tools.settingChange({ key: 'board.mode', value: 'release' }), SETTING_ERRORS.SETTINGS_FORBIDDEN);
    expect(eventsOf('setting_proposed')).toEqual([]);
  });

  it('агент без свитча предлагает, но не меняет', () => {
    store.settings.set('automation.agentCannotChangeSettings', false);
    const tools = makeSettings({ actor: 'agent', agent: 'coder-1' });
    const answer = tools.settingChange({ key: 'board.mode', value: 'release' });
    expect(answer).toMatchObject({ proposed: true, changed: false, byAgent: 'coder-1' });
    expect(store.settings.get('board.mode')).toBe('kanban');
    expect(eventsOf('settings_change')).toEqual([]);
    expect(eventsOf('setting_proposed')[0].payload).toMatchObject({ key: 'board.mode', value: 'release', byAgent: 'coder-1' });
  });

  it('невалидное значение и неизвестный ключ отклоняются реестром O.6', () => {
    const tools = makeSettings({ actor: 'user' });
    expectCode(() => tools.settingChange({ key: 'board.mode', value: 'nope' }), SETTING_ERRORS.INVALID_SETTING);
    expectCode(() => tools.settingChange({ key: 'board.nope', value: 1 }), SETTING_ERRORS.INVALID_SETTING);
    expectCode(() => tools.settingChange({ key: 'pool.models', value: [{ model: 'm', count: 0 }] }), SETTING_ERRORS.INVALID_SETTING);
    expect(eventsOf('settings_change')).toEqual([]);
  });

  it('секрет: в ответе и журнале redacted, в store - настоящее значение', () => {
    const tools = makeSettings({ actor: 'user' });
    const answer = tools.settingChange({ key: 'git.token', value: 'ghp-secret' });
    expect(answer.old).toBe(REDACTED);
    expect(answer.new).toBe(REDACTED);
    expect(JSON.stringify(answer)).not.toContain('ghp-secret');
    const [event] = eventsOf('settings_change');
    expect(event.payload.old).toBe(REDACTED);
    expect(event.payload.new).toBe(REDACTED);
    expect(JSON.stringify(event.payload)).not.toContain('ghp-secret');
    expect(store.settings.get('git.token')).toBe('ghp-secret');
  });

  it('агент без имени отклоняется конструктором', () => {
    expect(() => createSettingTools({ store, actor: 'agent' })).toThrow(/agent/);
  });
});
