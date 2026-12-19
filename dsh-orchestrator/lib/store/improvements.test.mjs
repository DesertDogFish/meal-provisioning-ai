// k5894: репозиторий жизненного цикла улучшения - один живой кандидат на сигнал,
// ровно один путь, эффект, архив с эпитафией.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { SCHEMA_VERSION } from './db.mjs';
import { openStore } from './index.mjs';

const T0 = '2026-12-19T10:00:00.000Z';
const at = (h) => new Date(Date.parse(T0) + h * 3600000).toISOString();

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'improvements-store-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

const openOne = (patch = {}) => store.improvements.open({
  signal: 'rework',
  title: 'Возвраты с ревью',
  metric: 'rework',
  unit: 'ratio',
  baselineFrom: at(-24),
  baselineTo: at(0),
  evidence: [10, 11],
  createdAt: at(0),
  ...patch,
});

describe('improvements.open', () => {
  it('один живой кандидат на сигнал: повтор возвращает существующего', () => {
    const first = openOne();
    assert.equal(first.created, true);
    const again = openOne();
    assert.equal(again.created, false);
    assert.equal(again.row.id, first.row.id);
    assert.deepEqual(again.row.evidence, [10, 11]);
    assert.equal(store.improvements.list().length, 1);
  });

  it('после архива сигнал может открыть нового кандидата', () => {
    const first = openOne();
    store.improvements.archive(first.row.id, { epitaph: 'нет эффекта', archivedAt: at(2) });
    const second = openOne({ createdAt: at(3) });
    assert.equal(second.created, true);
    assert.notEqual(second.row.id, first.row.id);
  });
});

describe('improvements.choosePath: ровно один путь', () => {
  it('выбирает путь, активирует и пре-регистрирует окно', () => {
    const { row } = openOne();
    const chosen = store.improvements.choosePath(row.id, {
      path: 'inject', pathRef: 'inj-1', windowFrom: at(0), windowTo: at(48), activatedAt: at(0),
    });
    assert.equal(chosen.status, 'active');
    assert.equal(chosen.path, 'inject');
    assert.equal(chosen.pathRef, 'inj-1');
    assert.equal(chosen.activatedAt, at(0));
    assert.equal(chosen.windowTo, at(48));
    assert.throws(() => store.improvements.choosePath(row.id, {
      path: 'card', pathRef: 'k1', windowFrom: at(1), windowTo: at(48), activatedAt: at(1),
    }), /уже не open/);
  });

  it('окно не начинается раньше включения и заканчивается позже начала', () => {
    const { row } = openOne();
    assert.throws(() => store.improvements.choosePath(row.id, {
      path: 'practice', pathRef: 'p', windowFrom: at(-1), windowTo: at(48), activatedAt: at(0),
    }), /не раньше даты включения/);
    assert.throws(() => store.improvements.choosePath(row.id, {
      path: 'practice', pathRef: 'p', windowFrom: at(0), windowTo: at(0), activatedAt: at(0),
    }), /позже/);
  });
});

describe('improvements.recordEffect и archive', () => {
  const active = () => {
    const { row } = openOne();
    return store.improvements.choosePath(row.id, {
      path: 'practice', pathRef: 'practices:rework', windowFrom: at(0), windowTo: at(48), activatedAt: at(0),
    });
  };

  it('подтверждённый эффект оставляет улучшение живым', () => {
    const row = active();
    const updated = store.improvements.recordEffect(row.id, {
      decision: 'confirmed', effect: 0.3, ci: [0.1, 0.5], nA: 5, nB: 6, decidedAt: at(49),
    });
    assert.equal(updated.status, 'confirmed');
    assert.equal(updated.effect.decision, 'confirmed');
    assert.equal(updated.epitaph, null);
  });

  it('неэффективный архивируется только с эпитафией', () => {
    const row = active();
    assert.throws(() => store.improvements.recordEffect(row.id, {
      decision: 'reverted', effect: -0.1, ci: [-0.3, 0.1], decidedAt: at(49), archive: true,
    }), /epitaph/);
    const updated = store.improvements.recordEffect(row.id, {
      decision: 'reverted', effect: -0.1, ci: [-0.3, 0.1], decidedAt: at(49), archive: true,
      epitaph: 'CI пересекает 0 - откатить практику',
    });
    assert.equal(updated.status, 'archived');
    assert.equal(updated.archivedAt, at(49));
    assert.match(updated.epitaph, /CI пересекает 0/);
    assert.equal(updated.effect.decision, 'reverted');
  });

  it('эффект пишется один раз по активному окну', () => {
    const row = active();
    store.improvements.recordEffect(row.id, { decision: 'confirmed', decidedAt: at(49) });
    assert.throws(() => store.improvements.recordEffect(row.id, { decision: 'reverted', decidedAt: at(50) }), /не active/);
  });
});

describe('миграция схемы', () => {
  it('старая БД без таблицы улучшений получает её при открытии', () => {
    store.close();
    const file = path.join(dir, 'orchestrator.db');
    const raw = new DatabaseSync(file);
    raw.exec('DROP TABLE improvement_candidates');
    raw.exec('PRAGMA user_version = 13');
    raw.close();
    store = openStore({ file });
    assert.deepEqual(store.improvements.list(), []);
    assert.deepEqual(store.improvements.counts(), {});
    const version = new DatabaseSync(file, { readOnly: true });
    assert.equal(Number(version.prepare('PRAGMA user_version').get().user_version), SCHEMA_VERSION);
    version.close();
  });
});

describe('счётчики для бюджета и панели', () => {
  it('countWorkingPath считает действующие и подтверждённые, counts - по статусам', () => {
    const a = openOne({ signal: 'rework' });
    store.improvements.choosePath(a.row.id, {
      path: 'inject', pathRef: 'inj-1', windowFrom: at(0), windowTo: at(48), activatedAt: at(0),
    });
    const b = openOne({ signal: 'guard_hit', createdAt: at(1) });
    store.improvements.choosePath(b.row.id, {
      path: 'inject', pathRef: 'inj-2', windowFrom: at(1), windowTo: at(48), activatedAt: at(1),
    });
    store.improvements.recordEffect(b.row.id, { decision: 'confirmed', decidedAt: at(49) });
    const c = openOne({ signal: 'respawn', createdAt: at(2) });
    assert.equal(store.improvements.countWorkingPath('inject'), 2);
    assert.equal(store.improvements.countWorkingPath('card'), 0);
    assert.deepEqual(store.improvements.counts(), { open: 1, active: 1, confirmed: 1 });
    assert.equal(store.improvements.get(c.row.id).signal, 'respawn');
  });
});
