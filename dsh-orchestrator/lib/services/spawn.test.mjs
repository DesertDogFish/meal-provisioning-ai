// Сбои провайдера при спавне (§13.4): классификация ошибки, повторы 10/30/60,
// failover модели только по настройке, blocked с уведомлением владельцу и открытый замер.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import {
  PROVIDER_RETRY_DELAYS, classifyProviderError, providerFailureText, providerRetryDelays, runWithProviderRetry,
} from './spawn.mjs';

const CARD = 'k7001';
const AGENT = 'coder-1t';
const MODEL = 'sub/subq-savant-1.4';
const RESERVE = 'sub/other-model';
const START = '2026-12-19T09:00:00.000Z';
const NOW = new Date('2026-12-19T10:00:00.000Z');
const COLUMNS = ['todo', 'in_progress', 'review', 'testing', 'done']
  .map((id, position) => ({ id, title: id, position }));

let dir;
let store;
let clock;
let sleeps;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spawn-provider-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  for (const column of COLUMNS) store.columns.save(column);
  store.cards.create({ id: CARD, columnId: 'in_progress', title: 'Сбой провайдера' });
  store.agents.register({ name: AGENT, baseName: 'coder-1t', model: MODEL, createdAt: START });
  store.measurements.add({ cardId: CARD, agent: AGENT, model: MODEL, startTs: START });
  store.settings.set('pool.models', [{ model: MODEL, count: 1 }, { model: RESERVE, count: 1 }]);
  clock = new Date(NOW);
  sleeps = [];
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

const now = () => clock;
const sleep = async (seconds) => {
  sleeps.push(seconds);
  clock = new Date(clock.getTime() + seconds * 1000);
};
const httpError = (status, message = 'HTTP ' + status) => Object.assign(new Error(message), { status });

/** Попытка с записью вызовов: handler решает, упасть или пройти. */
function recorder(handler) {
  const calls = [];
  const attempt = async (args) => {
    calls.push(args);
    return handler(args, calls.length);
  };
  attempt.calls = calls;
  return attempt;
}

const providerEvents = (kind) => store.events.list({ cardId: CARD, kind, limit: 100 });
const run = (options) => runWithProviderRetry({ store, cardId: CARD, agent: AGENT, model: MODEL, sleep, now, ...options });

describe('classifyProviderError', () => {
  it('429 - rate_limit, 401/403 - auth, 5xx/408/timeout - server', () => {
    assert.equal(classifyProviderError(httpError(429)).kind, 'rate_limit');
    assert.equal(classifyProviderError(httpError(401)).kind, 'auth');
    assert.equal(classifyProviderError(httpError(403)).kind, 'auth');
    assert.equal(classifyProviderError(httpError(500)).kind, 'server');
    assert.equal(classifyProviderError(httpError(503)).kind, 'server');
    assert.equal(classifyProviderError(httpError(408)).kind, 'server');
    assert.equal(classifyProviderError(Object.assign(new Error('request timed out'), { code: 'ETIMEDOUT' })).kind, 'server');
  });

  it('код и текст без HTTP-статуса тоже классифицируются', () => {
    assert.equal(classifyProviderError(new Error('Too Many Requests')).kind, 'rate_limit');
    assert.equal(classifyProviderError(new Error('invalid api key')).kind, 'auth');
    assert.equal(classifyProviderError(new Error('socket hang up')).kind, 'server');
    assert.equal(classifyProviderError(new Error('boom')).kind, 'unknown');
  });

  it('retryAfterSec - из Retry-After провайдера, мусор - null', () => {
    assert.equal(classifyProviderError({ status: 429, headers: { 'retry-after': '7' } }).retryAfterSec, 7);
    assert.equal(classifyProviderError({ status: 429, retryAfterSec: 12 }).retryAfterSec, 12);
    assert.equal(classifyProviderError(httpError(500)).retryAfterSec, null);
  });
});

describe('настройки и шаблон', () => {
  it('расписание повторов - из retry.backoff с дефолтом 10/30/60', () => {
    assert.deepEqual(PROVIDER_RETRY_DELAYS, [10, 30, 60]);
    assert.deepEqual(providerRetryDelays({}), [10, 30, 60]);
    assert.deepEqual(providerRetryDelays({ 'retry.backoff': '30/60/120' }), [30, 60, 120]);
    assert.throws(() => providerRetryDelays({ 'retry.backoff': '10/x' }), /retry\.backoff/);
  });

  it('пинок - шаблонная строка с причиной и что делать, без модели', () => {
    const text = providerFailureText({ kind: 'auth', model: MODEL, retries: 3 });
    assert.match(text, /^\[provider\] sub\/subq-savant-1\.4: отказ доступа \(401\/403\)/);
    assert.match(text, /Повторы исчерпаны \(3\)/);
    assert.match(text, /токен/);
  });
});

describe('runWithProviderRetry', () => {
  it('429: три повтора 10/30/60, затем blocked, три события и уведомление владельцу', async () => {
    const attempt = recorder(() => { throw httpError(429); });

    const result = await run({ attempt });

    assert.equal(result.blocked.kind, 'rate_limit');
    assert.deepEqual(sleeps, [10, 30, 60]);
    assert.equal(attempt.calls.length, 4);
    const errors = providerEvents('provider_error');
    assert.equal(errors.length, 3);
    assert.deepEqual(errors.map((event) => event.payload.retries), [3, 2, 1]);
    assert.ok(errors.every((event) => event.payload.cls === 'rate_limit' && event.model === MODEL));
    assert.equal(providerEvents('provider_recovered').length, 0);
    assert.equal(store.cards.get(CARD).status, 'blocked');
    assert.match(store.cards.get(CARD).blockedReason, /лимит частоты/);
    const notifications = store.notifications.list();
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].kind, 'provider_error');
    assert.equal(notifications[0].cardId, CARD);
    assert.match(notifications[0].payload.text, /429/);
  });

  it('5xx: повтор после 10 с и provider_recovered, замер остаётся открытым', async () => {
    const attempt = recorder(() => { if (attempt.calls.length === 1) throw httpError(503); return { ok: true }; });

    const result = await run({ attempt });

    assert.equal(result.ok, true);
    assert.equal(result.model, MODEL);
    assert.equal(result.retries, 1);
    assert.equal(result.durationSec, 10);
    assert.deepEqual(sleeps, [10]);
    const errors = providerEvents('provider_error');
    assert.equal(errors.length, 1);
    assert.equal(errors[0].payload.cls, 'server');
    const recovered = providerEvents('provider_recovered');
    assert.equal(recovered.length, 1);
    assert.equal(recovered[0].payload.cls, 'server');
    assert.equal(recovered[0].payload.retries, 1);
    assert.equal(recovered[0].payload.durationSec, 10);
    assert.equal(store.cards.get(CARD).status, 'waiting');
    const open = store.measurements.activeFor(AGENT);
    assert.ok(open, 'замер агента не закрыт');
    assert.equal(open.finishTs, null);
    assert.equal(providerEvents('guard_hit').length, 0, 'сбой провайдера не красит guard');
  });

  it('failover=true: после исчерпания повторов берёт следующую модель пула и восстанавливается', async () => {
    store.settings.set('automation.failoverModels', true);
    const attempt = recorder(({ model }) => {
      if (model === MODEL) throw httpError(500);
      return { ok: true };
    });

    const result = await run({ attempt, settings: store.settings.all() });

    assert.deepEqual(attempt.calls.map((call) => call.model), [MODEL, MODEL, MODEL, MODEL, RESERVE]);
    assert.equal(result.ok, true);
    assert.equal(result.model, RESERVE);
    assert.equal(result.retries, 3);
    const errors = providerEvents('provider_error');
    assert.equal(errors.length, 3);
    assert.ok(errors.every((event) => event.model === MODEL));
    const recovered = providerEvents('provider_recovered');
    assert.equal(recovered.length, 1);
    assert.equal(recovered[0].model, RESERVE);
    assert.equal(store.cards.get(CARD).status, 'waiting');
    assert.ok(store.measurements.activeFor(AGENT));
  });

  it('failover=false: резервная модель пула не подменяет текущую, поток встаёт', async () => {
    const attempt = recorder(() => { throw httpError(503); });

    const result = await run({ attempt });

    assert.equal(result.blocked.model, MODEL);
    assert.ok(attempt.calls.every((call) => call.model === MODEL));
    assert.equal(store.measurements.activeFor(AGENT).finishTs, null);
  });

  it('отмена (AbortError) не повторяется и не пишет события', async () => {
    const abort = Object.assign(new Error('cancelled'), { name: 'AbortError' });
    const attempt = recorder(() => { throw abort; });

    await assert.rejects(() => run({ attempt }), /cancelled/);

    assert.equal(attempt.calls.length, 1);
    assert.deepEqual(sleeps, []);
    assert.equal(store.events.list({ cardId: CARD, limit: 100 }).length, 0);
  });
});
