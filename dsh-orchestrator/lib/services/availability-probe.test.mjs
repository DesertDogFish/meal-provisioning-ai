// k5935: проба реальным минимальным запросом, due-расписание и фоновый проход.
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { createMeasurementLifecycle } from './measurement-lifecycle.mjs';
import { AUTO_PROBE_INTERVAL_MS, classifyAvailabilityError, recordProviderFailure } from '../process/model-availability.mjs';
import {
  PROBE_MAX_TOKENS, createLlmModelProbe, dueProbeTargets, probeModel, runAvailabilityProbes,
} from './availability-probe.mjs';

const NOW = new Date('2026-12-19T10:00:00.000Z');
const T = (ms = 0) => new Date(NOW.getTime() + ms).toISOString();
let store = null;

afterEach(() => {
  store?.close();
  store = null;
});

const open = () => {
  store = openStore({ file: ':memory:' });
  return store;
};

describe('createLlmModelProbe: реальный минимальный запрос', () => {
  it('шлёт крошечный max_tokens, минимальный контекст, без tools/system/sessionId', async () => {
    const calls = [];
    const llm = {
      async *stream(options) {
        calls.push(options);
        yield { type: 'text-delta', index: 0, text: 'p' };
        yield { type: 'finish', reason: { kind: 'stop' } };
      },
    };
    const probe = createLlmModelProbe(() => llm);
    const result = await probe('tokenrouter/deepseek/deepseek-v4.1-flash');
    assert.deepEqual(result, { ok: true });
    assert.equal(calls.length, 1);
    const request = calls[0];
    assert.equal(request.provider, 'tokenrouter');
    assert.equal(request.model, 'deepseek/deepseek-v4.1-flash');
    assert.equal(request.maxTokens, PROBE_MAX_TOKENS);
    assert.equal(request.temperature, 0);
    assert.equal(request.messages.length, 1);
    assert.deepEqual(request.messages[0], { role: 'user', content: [{ type: 'text', text: 'ping' }] });
    assert.equal(request.tools, undefined);
    assert.equal(request.system, undefined);
    assert.equal(request.sessionId, undefined);
    assert.equal(request.purpose, undefined);
  });

  it('finish error сохраняет код/статус/providerRetryAfterMs; нет llm - NO_LLM', async () => {
    const llm = {
      async *stream() {
        yield {
          type: 'finish',
          reason: {
            kind: 'error',
            failure: { code: 'QUOTA', status: 429, message: 'quota exceeded', providerRetryAfterMs: 120_000 },
          },
        };
      },
    };
    const probe = createLlmModelProbe(() => llm);
    const failed = await probe('sub/m1');
    assert.equal(failed.ok, false);
    assert.equal(failed.error.code, 'QUOTA');
    assert.equal(failed.error.status, 429);
    assert.equal(failed.error.providerRetryAfterMs, 120_000);
    const classification = classifyAvailabilityError(failed.error, { now: NOW });
    assert.equal(classification.cls, 'quota');
    assert.equal(classification.window.durationMs, 120_000);

    const missing = await createLlmModelProbe(() => undefined)('sub/m1');
    assert.equal(missing.ok, false);
    assert.equal(missing.error.code, 'NO_LLM');
  });
});

describe('probeModel: успех снимает недоступность, провал обновляет окно', () => {
  it('успех: state ok, streak 0, last_probe=ok, история probe_ok', async () => {
    const s = open();
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'm1', windowKind: 'minute', until: T(60_000),
      reason: '429', source: 'auto', streak: 3, now: NOW,
    });
    const result = await probeModel({
      store: s, model: 'sub/m1', probe: async () => ({ ok: true }), now: new Date(NOW.getTime() + 10_000),
    });
    assert.equal(result.ok, true);
    assert.equal(result.cleared.length, 1);
    assert.equal(result.availability.available, true);
    const row = s.modelAvailability.get('sub', 'm1');
    assert.equal(row.state, 'ok');
    assert.equal(row.streak, 0);
    assert.equal(row.lastProbeAt, T(10_000));
    assert.equal(row.lastProbeResult, 'ok');
    assert.equal(s.modelAvailability.history({ provider: 'sub', model: 'm1' })[0].event, 'probe_ok');
  });

  it('провал 429 с Retry-After: last_probe=fail, окно из ответа, история probe_fail', async () => {
    const s = open();
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'm1', windowKind: 'minute', until: T(60_000), reason: '429', now: NOW,
    });
    const error = Object.assign(new Error('Too Many Requests'), { status: 429, headers: { 'retry-after': '30' } });
    const result = await probeModel({
      store: s, model: 'sub/m1', probe: async () => ({ ok: false, error }), now: new Date(NOW.getTime() + 5_000),
    });
    assert.equal(result.ok, false);
    assert.equal(result.recorded.recorded, true);
    assert.equal(result.recorded.windowKind, 'minute');
    const row = s.modelAvailability.get('sub', 'm1');
    assert.equal(row.state, 'unavailable');
    assert.equal(row.until, T(35_000));
    assert.equal(row.lastProbeAt, T(5_000));
    assert.equal(row.lastProbeResult, 'fail');
    assert.equal(s.modelAvailability.history({ provider: 'sub', model: 'm1' })[0].event, 'probe_fail');
  });

  it('конфигурационная ошибка пробы не ставит cooldown и пишет ошибку последней пробы', async () => {
    const s = open();
    const error = Object.assign(new Error('нет адаптера'), { code: 'NO_ADAPTER' });
    const result = await probeModel({ store: s, model: 'sub/m1', probe: async () => ({ ok: false, error }), now: NOW });
    assert.equal(result.ok, false);
    const row = s.modelAvailability.get('sub', 'm1');
    assert.equal(row.state, 'ok');
    assert.equal(row.lastProbeAt, T(0));
    assert.equal(row.lastProbeResult, 'error');
    assert.equal(s.modelAvailability.effective('sub', 'm1', { now: NOW }).available, true);
  });
});

describe('фоновая проба: адаптивная частота и без спама', () => {
  it('dueProbeTargets: короткие окна чаще длинных; только просроченные', () => {
    const s = open();
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'minute-model', windowKind: 'minute', until: T(60_000), reason: '429', now: NOW, probe: true,
    });
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'five-model', windowKind: '5min', until: T(300_000), reason: '429', now: NOW, probe: true,
    });
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'day-model', windowKind: 'day', until: T(86_400_000), reason: 'quota', now: NOW, probe: true,
    });
    const names = (ms) => dueProbeTargets({ store: s, now: new Date(NOW.getTime() + ms) }).map((target) => target.model);
    assert.deepEqual(names(60_000), ['sub/minute-model']);
    assert.deepEqual(names(2 * 60_000), ['sub/five-model', 'sub/minute-model']);
    assert.equal(names(2 * 60_000).includes('sub/day-model'), false);
    assert.deepEqual(names(AUTO_PROBE_INTERVAL_MS.day + 3 * 60 * 60_000), ['sub/day-model', 'sub/five-model', 'sub/minute-model']);
  });

  it('dueProbeTargets: без прошлой пробы - сразу; provider-wide пробуется моделью пула', () => {
    const s = open();
    recordProviderFailure({
      store: s, model: 'sub/m1',
      error: { status: 429, code: 'ACCOUNT_QUOTA', message: 'account quota' },
      now: new Date(NOW.getTime() - 86_400_000),
    });
    const targets = dueProbeTargets({ store: s, now: NOW, models: ['tokenrouter/x', 'sub/m1'] });
    assert.equal(targets.length, 1);
    assert.equal(targets[0].model, 'sub/m1');
    assert.equal(targets[0].scope, 'provider');
  });

  it('runAvailabilityProbes: чистит историю 60 дней, пробует просроченные, повтор не спамит', async () => {
    const s = open();
    const old = new Date(NOW.getTime() - 61 * 86_400_000).toISOString();
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'old-model', windowKind: 'minute', until: old, reason: '429', now: old,
    });
    s.modelAvailability.markOk({ provider: 'sub', model: 'old-model', now: old, source: 'auto' });
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'm1', windowKind: 'minute', until: T(60_000), reason: '429', now: NOW, probe: true,
    });
    const calls = [];
    const probe = async (route) => {
      calls.push(route);
      return { ok: true };
    };
    const first = await runAvailabilityProbes({ store: s, probe, now: new Date(NOW.getTime() + 60_000) });
    assert.deepEqual(calls, ['sub/m1']);
    assert.equal(first.pruned, 2);
    assert.equal(first.probed.length, 1);
    assert.equal(first.probed[0].ok, true);
    assert.equal(s.modelAvailability.history({}).some((row) => row.model === 'old-model'), false, 'история старше 60 дней очищена');
    assert.equal(s.modelAvailability.get('sub', 'm1').state, 'ok');

    const second = await runAvailabilityProbes({ store: s, probe, now: new Date(NOW.getTime() + 61_000) });
    assert.deepEqual(calls, ['sub/m1'], 'повторный проход без спама');
    assert.equal(second.probed.length, 0);
  });
});


describe('события сессии субагента обновляют доступность модели', () => {
  it('llm/retry с 429/RATE_LIMIT помечает модель, assistant/message снимает', () => {
    const s = open();
    s.columns.save({ id: 'in_progress', title: 'In Progress', position: 0 });
    s.cards.create({ id: 'k1', columnId: 'in_progress', title: 'x' });
    s.agents.register({ name: 'coder-1m', baseName: 'coder-1m', model: 'sub/m1', createdAt: T(0) });
    const lifecycle = createMeasurementLifecycle({ store: s, now: () => NOW });
    lifecycle.onSessionEvent({ id: 's-lead' }, {
      type: 'subagent/catalog', data: { childId: 's-child', name: 'coder-1m' },
    });
    const child = { id: 's-child', header: { origin: 'subagent', parentSession: 's-lead' } };
    lifecycle.onSessionEvent(child, {
      type: 'llm/retry',
      data: { failure: { code: 'RATE_LIMIT', status: 429, message: 'Too Many Requests', providerRetryAfterMs: 60_000 } },
    });
    const row = s.modelAvailability.get('sub', 'm1');
    assert.equal(row.state, 'unavailable');
    assert.equal(row.until, T(60_000));
    assert.equal(row.reason, '429');

    lifecycle.onSessionEvent(child, { type: 'assistant/message', data: {} });
    assert.equal(s.modelAvailability.get('sub', 'm1').state, 'ok');
    assert.equal(s.modelAvailability.effective('sub', 'm1', { now: NOW }).available, true);
  });
});
