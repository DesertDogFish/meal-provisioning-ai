// k5935: детектор лимитов/окон/лестницы cooldown и запись в store.
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import {
  AUTO_PROBE_INTERVAL_MS, COOLDOWN_LADDER, classifyAvailabilityError, ladderStep,
  parseDurationMs, providerRetryAfterMs, recordProbeFailure, recordProviderFailure,
  recordProviderSuccess, splitModelRoute, windowKindForMs,
} from './model-availability.mjs';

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

const httpError = (status, message = 'HTTP ' + status, extra = {}) => Object.assign(new Error(message), { status, ...extra });

describe('разбор маршрута и длительностей', () => {
  it('splitModelRoute: provider до первого слэша, model - остаток', () => {
    assert.deepEqual(splitModelRoute('tokenrouter/deepseek/deepseek-v4.1-flash'), {
      provider: 'tokenrouter', model: 'deepseek/deepseek-v4.1-flash',
    });
    assert.throws(() => splitModelRoute('no-slash'), /provider\/id/);
    assert.throws(() => splitModelRoute('/m'), /provider\/id/);
  });

  it('parseDurationMs: секунды по умолчанию, составные "1m30s", мусор - null', () => {
    assert.equal(parseDurationMs('90'), 90_000);
    assert.equal(parseDurationMs('15s'), 15_000);
    assert.equal(parseDurationMs('1m30s'), 90_000);
    assert.equal(parseDurationMs('2h'), 7_200_000);
    assert.equal(parseDurationMs('garbage'), null);
  });

  it('windowKindForMs: бакеты минута...месяц/custom, until остаётся точной', () => {
    assert.equal(windowKindForMs(7_000), 'minute');
    assert.equal(windowKindForMs(90_000), '5min');
    assert.equal(windowKindForMs(3 * 3_600_000), '5hour');
    assert.equal(windowKindForMs(2 * 86_400_000), 'week');
    assert.equal(windowKindForMs(40 * 86_400_000), 'custom');
  });
});

describe('окно из ответа провайдера или лестница', () => {
  it('лестница: 1 мин -> 5 мин -> 1 ч -> 5 ч -> 1 день -> 7 дней -> 30 дней, дальше потолок', () => {
    assert.deepEqual(COOLDOWN_LADDER.map((step) => step.windowKind), ['minute', '5min', 'hour', '5hour', 'day', 'week', 'month']);
    assert.equal(ladderStep(1).durationMs, 60_000);
    assert.equal(ladderStep(2).durationMs, 5 * 60_000);
    assert.equal(ladderStep(3).durationMs, 3_600_000);
    assert.equal(ladderStep(4).durationMs, 5 * 3_600_000);
    assert.equal(ladderStep(5).durationMs, 86_400_000);
    assert.equal(ladderStep(6).durationMs, 7 * 86_400_000);
    assert.equal(ladderStep(7).durationMs, 30 * 86_400_000);
    assert.equal(ladderStep(99).windowKind, 'month');
    assert.equal(AUTO_PROBE_INTERVAL_MS.minute < AUTO_PROBE_INTERVAL_MS['5min'], true);
    assert.equal(AUTO_PROBE_INTERVAL_MS['5min'] < AUTO_PROBE_INTERVAL_MS.hour, true);
    assert.equal(AUTO_PROBE_INTERVAL_MS.hour < AUTO_PROBE_INTERVAL_MS.day, true);
    assert.equal(AUTO_PROBE_INTERVAL_MS.day < AUTO_PROBE_INTERVAL_MS.month, true);
  });

  it('Retry-After заголовком и полем: окно берётся из ответа провайдера', () => {
    const byHeader = classifyAvailabilityError(httpError(429, 'Too Many Requests', { headers: { 'retry-after': '90' } }), { now: NOW });
    assert.equal(byHeader.cls, 'rate_limit');
    assert.equal(byHeader.reason, '429');
    assert.equal(byHeader.actionable, true);
    assert.equal(byHeader.window.durationMs, 90_000);
    assert.equal(byHeader.window.windowKind, '5min');
    assert.equal(byHeader.window.until, T(90_000));

    const byField = classifyAvailabilityError({ status: 429, retryAfterSec: 7 }, { now: NOW });
    assert.equal(byField.window.durationMs, 7_000);
    assert.equal(byField.window.windowKind, 'minute');
    assert.equal(byField.window.until, T(7_000));

    const dsh = classifyAvailabilityError({ code: 'RATE_LIMIT', status: 429, message: 'slow down', providerRetryAfterMs: 120_000 }, { now: NOW });
    assert.equal(dsh.window.durationMs, 120_000);
    assert.equal(dsh.window.windowKind, '5min');
  });

  it('окно из текста quota/limit: "try again in 3 hours", reset at ISO', () => {
    const quota = classifyAvailabilityError({ status: 429, message: 'Rate limit exceeded. Please try again in 3 hours.' }, { now: NOW });
    assert.equal(quota.cls, 'rate_limit');
    assert.equal(quota.window.durationMs, 3 * 3_600_000);
    assert.equal(quota.window.windowKind, '5hour');
    assert.equal(quota.window.until, T(3 * 3_600_000));

    const reset = classifyAvailabilityError({
      status: 429,
      message: 'Quota exceeded; resets at 2026-12-19T12:30:00Z',
    }, { now: NOW });
    assert.equal(reset.cls, 'quota');
    assert.equal(reset.reason, 'quota');
    assert.equal(reset.window.durationMs, 2.5 * 3_600_000);
    assert.equal(reset.window.until, '2026-12-19T12:30:00.000Z');

    assert.equal(providerRetryAfterMs({ message: 'Retry-After: 45s' }, NOW.getTime()), 45_000);
  });

  it('аккаунтный/провайдерский лимит определяется как provider-wide', () => {
    const account = classifyAvailabilityError({ status: 429, code: 'ACCOUNT_QUOTA', message: 'quota exceeded for account' }, { now: NOW });
    assert.equal(account.cls, 'quota');
    assert.equal(account.providerWide, true);
    const billing = classifyAvailabilityError({ status: 402, message: 'billing limit reached' }, { now: NOW });
    assert.equal(billing.providerWide, true);
    const model = classifyAvailabilityError(httpError(429, 'Too Many Requests', { headers: { 'retry-after': '30' } }), { now: NOW });
    assert.equal(model.providerWide, false);
  });

  it('5xx без окна не блокирует; 5xx с Retry-After - upstream с окном; 401 - не лимит', () => {
    assert.equal(classifyAvailabilityError(httpError(503), { now: NOW }).actionable, false);
    const upstream = classifyAvailabilityError(httpError(503, 'Service Unavailable', { headers: { 'retry-after': '60' } }), { now: NOW });
    assert.equal(upstream.cls, 'upstream');
    assert.equal(upstream.reason, 'upstream');
    assert.equal(upstream.actionable, true);
    assert.equal(upstream.window.durationMs, 60_000);
    assert.equal(classifyAvailabilityError(httpError(401, 'invalid api key'), { now: NOW }).actionable, false);
    assert.equal(classifyAvailabilityError(new Error('boom'), { now: NOW }).actionable, false);
  });
});

describe('recordProviderFailure / recordProviderSuccess в store', () => {
  it('без окна провайдера первая ошибка даёт 1 мин, повтор в активном окне не накручивает лестницу', () => {
    const s = open();
    const first = recordProviderFailure({ store: s, model: 'sub/m1', error: httpError(429), now: NOW });
    assert.equal(first.recorded, true);
    assert.equal(first.streak, 1);
    assert.equal(first.windowKind, 'minute');
    assert.equal(first.until, T(60_000));
    assert.equal(s.modelAvailability.get('sub', 'm1').reason, '429');

    const second = recordProviderFailure({ store: s, model: 'sub/m1', error: httpError(429), now: new Date(NOW.getTime() + 30_000) });
    assert.equal(second.streak, 1, 'в активном окне ступень не растёт');
    assert.equal(second.until, T(90_000));

    const escalated = recordProviderFailure({ store: s, model: 'sub/m1', error: httpError(429), now: new Date(NOW.getTime() + 2 * 60_000) });
    assert.equal(escalated.streak, 2);
    assert.equal(escalated.windowKind, '5min');
    assert.equal(escalated.until, T(2 * 60_000 + 5 * 60_000));
  });

  it('успешный запрос сбрасывает лестницу и снимает недоступность; следующая ошибка снова 1 мин', () => {
    const s = open();
    recordProviderFailure({ store: s, model: 'sub/m1', error: httpError(429), now: NOW });
    recordProviderFailure({ store: s, model: 'sub/m1', error: httpError(429), now: new Date(NOW.getTime() + 2 * 60_000) });
    assert.equal(s.modelAvailability.get('sub', 'm1').streak, 2);

    const ok = recordProviderSuccess({ store: s, model: 'sub/m1', now: new Date(NOW.getTime() + 3 * 60_000) });
    assert.equal(ok.changed, 1);
    assert.equal(s.modelAvailability.get('sub', 'm1').state, 'ok');
    assert.equal(s.modelAvailability.get('sub', 'm1').streak, 0);

    const again = recordProviderFailure({ store: s, model: 'sub/m1', error: httpError(429), now: new Date(NOW.getTime() + 4 * 60_000) });
    assert.equal(again.streak, 1);
    assert.equal(again.windowKind, 'minute');
  });

  it('окно провайдера важнее лестницы', () => {
    const s = open();
    recordProviderFailure({ store: s, model: 'sub/m1', error: httpError(429), now: NOW });
    recordProviderFailure({ store: s, model: 'sub/m1', error: httpError(429), now: new Date(NOW.getTime() + 2 * 60_000) });
    const provider = recordProviderFailure({
      store: s, model: 'sub/m1',
      error: httpError(429, 'Too Many Requests', { headers: { 'retry-after': '15' } }),
      now: new Date(NOW.getTime() + 3 * 60_000),
    });
    assert.equal(provider.windowKind, 'minute');
    assert.equal(provider.until, T(3 * 60_000 + 15_000));
    assert.equal(provider.streak, 2);
  });

  it('провайдерский/аккаунтный лимит помечает весь провайдер; успех любой модели снимает', () => {
    const s = open();
    const wide = recordProviderFailure({
      store: s, model: 'sub/m1',
      error: { status: 429, code: 'ACCOUNT_QUOTA', message: 'quota exceeded for account' },
      now: NOW,
    });
    assert.equal(wide.providerWide, true);
    assert.equal(wide.scope, 'provider');
    assert.equal(s.modelAvailability.get('sub', null).state, 'unavailable');
    assert.equal(s.modelAvailability.get('sub', 'm1'), null);
    for (const model of ['m1', 'm2']) {
      assert.equal(s.modelAvailability.effective('sub', model, { now: new Date(NOW.getTime() + 1000) }).available, false);
    }
    const ok = recordProviderSuccess({ store: s, model: 'sub/m2', now: new Date(NOW.getTime() + 2000) });
    assert.equal(ok.changed, 1);
    assert.equal(s.modelAvailability.effective('sub', 'm1', { now: new Date(NOW.getTime() + 2000) }).available, true);
  });

  it('не лимитные ошибки (401/503 без окна) не записываются; probe config error не меняет окно', () => {
    const s = open();
    assert.equal(recordProviderFailure({ store: s, model: 'sub/m1', error: httpError(401, 'invalid api key'), now: NOW }).recorded, false);
    assert.equal(recordProviderFailure({ store: s, model: 'sub/m1', error: httpError(503), now: NOW }).recorded, false);
    assert.equal(s.modelAvailability.count(), 0);

    recordProviderFailure({ store: s, model: 'sub/m1', error: httpError(429), now: NOW });
    const before = s.modelAvailability.get('sub', 'm1');
    const configErr = Object.assign(new Error('нет адаптера'), { code: 'NO_ADAPTER' });
    const result = recordProbeFailure({ store: s, model: 'sub/m1', error: configErr, now: new Date(NOW.getTime() + 5000) });
    assert.equal(result.state, 'unavailable');
    assert.equal(result.until, before.until);
    assert.equal(result.windowKind, before.windowKind);
    assert.equal(result.lastProbeResult, 'error');

    const probe429 = recordProbeFailure({ store: s, model: 'sub/m1', error: httpError(429, 'Too Many Requests', { headers: { 'retry-after': '40' } }), now: new Date(NOW.getTime() + 10_000) });
    assert.equal(probe429.windowKind, 'minute');
    assert.equal(probe429.until, T(50_000));
    assert.equal(s.modelAvailability.get('sub', 'm1').lastProbeResult, 'fail');
    assert.deepEqual(s.modelAvailability.history({ provider: 'sub', model: 'm1' }).map((h) => h.event).slice(0, 2), ['probe_fail', 'probe_fail']);
  });
});
