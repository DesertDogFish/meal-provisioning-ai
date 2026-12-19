// k5935: store временной недоступности моделей/провайдеров: схема v18, методы, история, миграция.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, it } from 'node:test';

import { openStore } from './index.mjs';
import { SCHEMA_VERSION } from './db.mjs';
import { AVAILABILITY_HISTORY_DAYS } from './model-availability.mjs';

const NOW = '2026-12-19T10:00:00.000Z';
const T = (shiftMs) => new Date(Date.parse(NOW) + shiftMs).toISOString();
let store = null;
let dir = null;

afterEach(() => {
  store?.close();
  store = null;
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

const open = () => {
  store = openStore({ file: ':memory:' });
  return store;
};

describe('modelAvailability repo', () => {
  it('markUnavailable/effective: модель в cooldown, остаток секунд, окно и причина', () => {
    const s = open();
    const row = s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'subq-savant-1.4', windowKind: 'minute',
      until: T(60_000), reason: '429', detail: 'Too Many Requests',
      source: 'auto', evidence: { cardId: 'k1' }, streak: 1, now: NOW,
    });
    assert.equal(row.state, 'unavailable');
    assert.equal(row.streak, 1);
    assert.equal(row.windowKind, 'minute');
    assert.deepEqual(row.evidence, { cardId: 'k1' });

    const eff = s.modelAvailability.effective('sub', 'subq-savant-1.4', { now: new Date(T(15_000)) });
    assert.equal(eff.available, false);
    assert.equal(eff.state, 'cooldown');
    assert.equal(eff.scope, 'model');
    assert.equal(eff.remainingSec, 45);
    assert.equal(eff.reason, '429');
    assert.equal(eff.until, T(60_000));

    const after = s.modelAvailability.effective('sub', 'subq-savant-1.4', { now: new Date(T(61_000)) });
    assert.equal(after.available, true, 'истёкшее окно не блокирует');
    assert.equal(after.state, 'active');
    assert.equal(after.remainingSec, null);
  });

  it('provider-wide (model=null) помечает все модели провайдера; другая модель и провайдер активны', () => {
    const s = open();
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: null, windowKind: 'day', until: T(86_400_000),
      reason: 'quota', detail: 'account quota', source: 'auto', streak: 1, now: NOW,
    });
    const first = s.modelAvailability.effective('sub', 'any-model', { now: new Date(T(1000)) });
    const second = s.modelAvailability.effective('sub', 'other', { now: new Date(T(1000)) });
    const foreign = s.modelAvailability.effective('tokenrouter', 'any-model', { now: new Date(T(1000)) });
    assert.equal(first.available, false);
    assert.equal(first.scope, 'provider');
    assert.equal(second.available, false);
    assert.equal(foreign.available, true);
    assert.equal(s.modelAvailability.list({ now: T(1000), activeOnly: true }).length, 1);
    assert.equal(s.modelAvailability.get('sub', null).model, null);
  });

  it('markProbing оставляет окно активным, markOk(probe) снимает и пишет last_probe/историю', () => {
    const s = open();
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'm1', windowKind: 'minute', until: T(60_000),
      reason: '429', source: 'auto', streak: 2, now: NOW,
    });
    const probing = s.modelAvailability.markProbing({ provider: 'sub', model: 'm1', now: T(5000) });
    assert.equal(probing.state, 'probing');
    assert.equal(s.modelAvailability.effective('sub', 'm1', { now: new Date(T(6000)) }).available, false);

    const ok = s.modelAvailability.markOk({
      provider: 'sub', model: 'm1', now: T(10_000), source: 'probe', probe: true,
      evidence: { trigger: 'manual' },
    });
    assert.equal(ok.changed, 1);
    assert.equal(ok.cleared[0].state, 'ok');
    assert.equal(ok.cleared[0].streak, 0);
    assert.equal(ok.cleared[0].until, null);
    assert.equal(ok.cleared[0].lastProbeAt, T(10_000));
    assert.equal(ok.cleared[0].lastProbeResult, 'ok');
    const eff = s.modelAvailability.effective('sub', 'm1', { now: new Date(T(10_000)) });
    assert.equal(eff.available, true);
    assert.equal(eff.lastProbeAt, T(10_000));
    assert.equal(eff.lastProbeResult, 'ok');
    const history = s.modelAvailability.history({ provider: 'sub', model: 'm1' });
    assert.deepEqual(history.map((item) => item.event), ['probe_ok', 'failure']);
  });

  it('markOk модели снимает и provider-wide; успех сбрасывает лестницу', () => {
    const s = open();
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: null, windowKind: 'month', until: T(30 * 86_400_000),
      reason: 'quota', source: 'auto', streak: 4, now: NOW,
    });
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'm1', windowKind: 'minute', until: T(60_000),
      reason: '429', source: 'auto', streak: 1, now: NOW,
    });
    const ok = s.modelAvailability.markOk({ provider: 'sub', model: 'm1', now: T(15_000), source: 'auto' });
    assert.equal(ok.changed, 2);
    assert.equal(s.modelAvailability.get('sub', null).state, 'ok');
    assert.equal(s.modelAvailability.get('sub', 'm1').state, 'ok');
    assert.equal(s.modelAvailability.get('sub', null).streak, 0);
    assert.equal(s.modelAvailability.effective('sub', 'other', { now: new Date(T(15_000)) }).available, true);
    assert.deepEqual(s.modelAvailability.history({ provider: 'sub', model: 'm1' }).map((h) => h.event), ['recovered', 'failure']);
  });

  it('recordProbeError пишет last_probe/историю, но не меняет окно и состояние', () => {
    const s = open();
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'm1', windowKind: '5min', until: T(300_000),
      reason: '429', source: 'auto', streak: 2, now: NOW,
    });
    const row = s.modelAvailability.recordProbeError({
      provider: 'sub', model: 'm1', detail: 'нет адаптера', now: T(20_000),
    });
    assert.equal(row.state, 'unavailable');
    assert.equal(row.windowKind, '5min');
    assert.equal(row.until, T(300_000));
    assert.equal(row.streak, 2);
    assert.equal(row.lastProbeAt, T(20_000));
    assert.equal(row.lastProbeResult, 'error');
    const history = s.modelAvailability.history({ provider: 'sub', model: 'm1' });
    assert.equal(history[0].event, 'probe_fail');
    assert.equal(history[0].result, 'error');
  });

  it('prune удаляет историю старше 60 дней; фильтры истории по модели/provider-wide', () => {
    const s = open();
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: 'm1', windowKind: 'minute', until: T(60_000), reason: '429', now: NOW,
    });
    s.modelAvailability.markUnavailable({
      provider: 'sub', model: null, windowKind: 'day', until: T(86_400_000), reason: 'quota', now: NOW,
    });
    assert.equal(AVAILABILITY_HISTORY_DAYS, 60);
    const removed = s.modelAvailability.prune({ now: new Date(Date.parse(NOW) + 61 * 86_400_000) });
    assert.equal(removed, 2);
    assert.equal(s.modelAvailability.history({}).length, 0);
  });
});

describe('миграция схемы v17 -> v18', () => {
  it('создаёт таблицы доступности и сохраняет данные; версия 18', () => {
    assert.equal(SCHEMA_VERSION, 19);
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'model-availability-'));
    const file = path.join(dir, 'orchestrator.db');
    store = openStore({ file });
    store.settings.set('pool.models', [{ model: 'sub/m1', count: 1 }]);
    store.modelAvailability.markUnavailable({
      provider: 'sub', model: 'm1', windowKind: 'minute', until: T(60_000), reason: '429', now: NOW,
    });
    store.close();
    store = null;
    const raw = new DatabaseSync(file);
    raw.exec('DROP TABLE model_availability_history');
    raw.exec('DROP TABLE model_availability');
    raw.exec('PRAGMA user_version = 17');
    raw.close();

    store = openStore({ file });
    const check = new DatabaseSync(file, { readOnly: true });
    assert.equal(Number(check.prepare('PRAGMA user_version').get().user_version), 19);
    const tables = check.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'model_availability%' ORDER BY name").all().map((row) => row.name);
    assert.deepEqual(tables, ['model_availability', 'model_availability_history']);
    check.close();
    assert.deepEqual(store.settings.get('pool.models', []), [{ model: 'sub/m1', count: 1 }]);
    store.modelAvailability.markUnavailable({
      provider: 'sub', model: 'm1', windowKind: 'minute', until: T(120_000), reason: '429', now: NOW,
    });
    assert.equal(store.modelAvailability.get('sub', 'm1').state, 'unavailable');
  });
});
