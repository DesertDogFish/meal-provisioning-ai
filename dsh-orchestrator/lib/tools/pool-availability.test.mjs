// k5935: пул и планировщик учитывают cooldown; pool_probe - ручная реальная проба.
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { chooseForStage } from '../services/spawn.mjs';
import { PoolToolError, createPoolTools } from './pool.mjs';

const NOW = new Date('2026-12-19T10:00:00.000Z');
const T = (ms = 0) => new Date(NOW.getTime() + ms).toISOString();
const COLUMNS = ['todo', 'in_progress', 'review', 'testing', 'done'];
let store = null;

afterEach(() => {
  store?.close();
  store = null;
});

function open() {
  store = openStore({ file: ':memory:' });
  for (const [position, id] of COLUMNS.entries()) store.columns.save({ id, title: id, position });
  store.settings.set('pool.models', [
    { model: 'sub/alpha', count: 1 },
    { model: 'tokenrouter/beta', count: 1 },
  ]);
  return store;
}

const http429 = (headers = {}) => Object.assign(new Error('Too Many Requests'), { status: 429, headers });

describe('планировщик: spawn_request обходит модели в cooldown', () => {
  it('модель в cooldown пропускается - назначается другая доступная', () => {
    const s = open();
    s.cards.create({ id: 'k1', columnId: 'todo', title: 'Задача' });
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'alpha', windowKind: 'minute', until: T(60_000),
      reason: '429', source: 'auto', streak: 1, now: NOW,
    });
    const outcome = chooseForStage(s.cards.get('k1'), 'coder', { store: s, now: NOW });
    assert.equal(outcome.assigned.model, 'tokenrouter/beta');
    assert.equal(s.cards.get('k1').columnId, 'in_progress');
    assert.equal(s.cards.get('k1').currentModel, 'tokenrouter/beta');
    const assigned = s.events.list({ cardId: 'k1', kind: 'spawn_assigned' });
    assert.equal(assigned[0].payload.model, 'tokenrouter/beta');
  });

  it('все модели в cooldown - idle no_slots с причиной/до какого времени', () => {
    const s = open();
    s.cards.create({ id: 'k2', columnId: 'todo', title: 'Ждёт лимит' });
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'alpha', windowKind: 'hour', until: T(3_600_000),
      reason: '429', source: 'auto', streak: 1, now: NOW,
    });
    s.modelAvailability.markUnavailable({
      provider: 'tokenrouter', model: null, windowKind: 'day', until: T(86_400_000),
      reason: 'quota', source: 'auto', streak: 1, now: NOW,
    });
    const outcome = chooseForStage(s.cards.get('k2'), 'coder', { store: s, now: NOW });
    assert.equal(outcome.idle.reason, 'no_slots');
    assert.match(outcome.idle.detail, /cooldown/);
    assert.match(outcome.idle.detail, /sub\/alpha/);
    assert.match(outcome.idle.detail, /tokenrouter\/beta/);
    assert.equal(s.cards.get('k2').columnId, 'todo');
    const idle = s.events.list({ cardId: 'k2', kind: 'spawn_idle' });
    assert.equal(idle.length, 1);
    assert.equal(idle[0].payload.reason, 'no_slots');
    assert.match(idle[0].payload.detail, /весь провайдер/);
  });

  it('после until окно истекло - модель снова назначается', () => {
    const s = open();
    s.cards.create({ id: 'k3', columnId: 'todo', title: 'После окна' });
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'alpha', windowKind: 'minute', until: T(60_000), reason: '429', now: NOW,
    });
    s.modelAvailability.markUnavailable({
      provider: 'tokenrouter', model: 'beta', windowKind: 'minute', until: T(60_000), reason: '429', now: NOW,
    });
    assert.equal(chooseForStage(s.cards.get('k3'), 'coder', { store: s, now: NOW }).idle.reason, 'no_slots');
    const later = chooseForStage(s.cards.get('k3'), 'coder', { store: s, now: new Date(NOW.getTime() + 61_000) });
    assert.equal(later.assigned.model, 'sub/alpha');
  });
});

describe('pool_show и pool_probe', () => {
  it('pool_show отдаёт availability (cooldown, until, остаток, окно, причина, last_probe) и free=0', () => {
    const s = open();
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'alpha', windowKind: 'minute', until: T(45_000),
      reason: '429', detail: 'Too Many Requests', source: 'auto', streak: 2, now: NOW, probe: true,
    });
    s.modelAvailability.markUnavailable({
      provider: 'tokenrouter', model: null, windowKind: 'day', until: T(86_400_000),
      reason: 'quota', source: 'auto', streak: 1, now: NOW,
    });
    const tools = createPoolTools({ store: s, actor: 'user', modelCatalog: ['sub/alpha', 'tokenrouter/beta'], now: () => NOW });
    const rows = tools.poolShow();
    const alpha = rows.find((row) => row.model === 'sub/alpha');
    assert.equal(alpha.free, 0);
    assert.equal(alpha.availability.available, false);
    assert.equal(alpha.availability.state, 'cooldown');
    assert.equal(alpha.availability.until, T(45_000));
    assert.equal(alpha.availability.remainingSec, 45);
    assert.equal(alpha.availability.windowKind, 'minute');
    assert.equal(alpha.availability.reason, '429');
    assert.equal(alpha.availability.streak, 2);
    assert.equal(alpha.availability.lastProbeAt, T(0));
    assert.equal(alpha.availability.lastProbeResult, 'fail');

    const beta = rows.find((row) => row.model === 'tokenrouter/beta');
    assert.equal(beta.free, 0);
    assert.equal(beta.availability.available, false);
    assert.equal(beta.availability.scope, 'provider');
    assert.equal(beta.availability.windowKind, 'day');
    assert.equal(beta.availability.reason, 'quota');
  });

  it('pool_probe без model пробует все недоступные модели пула; с model - одну; успех снимает', async () => {
    const s = open();
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'alpha', windowKind: 'minute', until: T(60_000), reason: '429', now: NOW,
    });
    s.modelAvailability.markUnavailable({
      provider: 'tokenrouter', model: 'beta', windowKind: 'minute', until: T(60_000), reason: '429', now: NOW,
    });
    const calls = [];
    const probe = async (route, options) => {
      calls.push({ route, options });
      return { ok: true };
    };
    const tools = createPoolTools({ store: s, actor: 'user', probe, modelCatalog: ['sub/alpha', 'tokenrouter/beta'], now: () => NOW });
    const one = await tools.poolProbe({ model: 'sub/alpha' });
    assert.equal(one.count, 1);
    assert.equal(one.results[0].ok, true);
    assert.deepEqual(calls.map((call) => call.route), ['sub/alpha']);
    assert.equal(calls[0].options.maxTokens, 8);
    assert.equal(calls[0].options.trigger, 'manual');
    assert.equal(s.modelAvailability.get('sub', 'alpha').state, 'ok');
    assert.equal(s.modelAvailability.get('tokenrouter', 'beta').state, 'unavailable');

    const rest = await tools.poolProbe({});
    assert.equal(rest.count, 1);
    assert.equal(rest.results[0].ok, true);
    assert.deepEqual(calls.map((call) => call.route), ['sub/alpha', 'tokenrouter/beta']);
    assert.equal(s.modelAvailability.get('tokenrouter', 'beta').state, 'ok');

    // Ручная проба с явной моделью принудительна даже для активной модели.
    const forced = await tools.poolProbe({ model: 'sub/alpha' });
    assert.equal(forced.count, 1);
    assert.equal(calls.length, 3);
    assert.equal(calls[2].route, 'sub/alpha');
  });

  it('pool_probe: провал обновляет окно; агент и отсутствие пробы - отказ', async () => {
    const s = open();
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'alpha', windowKind: 'minute', until: T(60_000), reason: '429', now: NOW,
    });
    const probe = async () => ({ ok: false, error: http429({ 'retry-after': '20' }) });
    const tools = createPoolTools({ store: s, actor: 'user', probe, modelCatalog: ['sub/alpha', 'tokenrouter/beta'], now: () => NOW });
    const failed = await tools.poolProbe({ model: 'sub/alpha' });
    assert.equal(failed.results[0].ok, false);
    const row = s.modelAvailability.get('sub', 'alpha');
    assert.equal(row.state, 'unavailable');
    assert.equal(row.until, T(20_000));
    assert.equal(row.lastProbeResult, 'fail');
    assert.equal(s.modelAvailability.history({ provider: 'sub', model: 'alpha' })[0].event, 'probe_fail');

    const agentTools = createPoolTools({ store: s, actor: 'agent', probe, modelCatalog: ['sub/alpha'], now: () => NOW });
    await assert.rejects(() => agentTools.poolProbe({ model: 'sub/alpha' }), (error) => error instanceof PoolToolError && error.code === 'POOL_FORBIDDEN');
    const noProbe = createPoolTools({ store: s, actor: 'user', probe: null, modelCatalog: ['sub/alpha'], now: () => NOW });
    await assert.rejects(() => noProbe.poolProbe({ model: 'sub/alpha' }), (error) => error instanceof PoolToolError && error.code === 'CONFIG');
  });

  it('k5975: pool_probe на тексте tokenharbor ставит week до 26.12, pool_show и spawn ждут окно', async () => {
    const resetNow = new Date('2026-12-20T10:00:00.000Z');
    const target = '2026-12-26T15:52:00.000Z';
    const s = open();
    s.settings.set('pool.models', [{ model: 'tokenrouter/beta', count: 1 }]);
    s.cards.create({ id: 'k4', columnId: 'todo', title: 'Ждёт free-tier' });
    const error = Object.assign(new Error('free_tier_limit_reached: Your next rolling 7-day period starts on 26 Dec 2026 at 15:52 UTC'), {
      status: 429, code: 'free_tier_limit_reached',
    });
    const probe = async () => ({ ok: false, error });
    const tools = createPoolTools({ store: s, actor: 'user', probe, modelCatalog: ['tokenrouter/beta'], now: () => resetNow });
    const failed = await tools.poolProbe({ model: 'tokenrouter/beta' });
    assert.equal(failed.results[0].ok, false);
    const recorded = failed.results[0].recorded;
    assert.equal(recorded.recorded, true);
    assert.equal(recorded.providerWide, true);
    assert.equal(recorded.scope, 'provider');
    assert.equal(recorded.windowKind, 'week');
    assert.equal(recorded.until, target);
    assert.equal(recorded.streak, 1);

    const rows = tools.poolShow();
    const beta = rows.find((row) => row.model === 'tokenrouter/beta');
    assert.equal(beta.free, 0);
    assert.equal(beta.availability.available, false);
    assert.equal(beta.availability.state, 'cooldown');
    assert.equal(beta.availability.scope, 'provider');
    assert.equal(beta.availability.until, target);
    assert.equal(beta.availability.windowKind, 'week');
    assert.equal(beta.availability.reason, 'quota');

    for (const at of [resetNow, new Date(Date.parse(target) - 1000)]) {
      const outcome = chooseForStage(s.cards.get('k4'), 'coder', { store: s, now: at });
      assert.equal(outcome.idle.reason, 'no_slots');
      assert.match(outcome.idle.detail, /tokenrouter\/beta/);
      assert.match(outcome.idle.detail, /cooldown/);
      assert.match(outcome.idle.detail, /15:52 UTC/);
      assert.equal(s.cards.get('k4').columnId, 'todo');
    }
    const after = chooseForStage(s.cards.get('k4'), 'coder', { store: s, now: new Date(Date.parse(target) + 1) });
    assert.equal(after.assigned.model, 'tokenrouter/beta');
  });
});
