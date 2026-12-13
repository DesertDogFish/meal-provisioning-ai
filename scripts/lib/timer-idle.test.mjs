import test from 'node:test';
import assert from 'node:assert/strict';

import { idleSince, pausedMinutes } from './timer-idle.mjs';

const t = (min) => new Date(Date.UTC(2026, 11, 13, 10, min)).toISOString();

test('короткие разрывы не считаются паузой', () => {
  assert.equal(pausedMinutes([t(0), t(5), t(12), t(20)]), 0);
});

test('разрыв больше порога даёт паузу сверх порога', () => {
  // 0 -> 90 минут при пороге 30: пауза 60
  assert.equal(pausedMinutes([t(0), t(90)], 30), 60);
});

test('несколько разрывов суммируются', () => {
  assert.equal(pausedMinutes([t(0), t(60), t(120)], 30), 60);
});

test('порядок событий не важен', () => {
  assert.equal(pausedMinutes([t(120), t(0), t(60)], 30), 60);
});

test('битые метки времени игнорируются', () => {
  assert.equal(pausedMinutes(['не дата', t(0), t(90)], 30), 60);
});

test('idleSince: живой агент не в паузе', () => {
  assert.deepEqual(idleSince(t(0), t(10), 30), { idleMin: 10, paused: false });
});

test('idleSince: мёртвый агент в паузе', () => {
  assert.deepEqual(idleSince(t(0), t(120), 30), { idleMin: 120, paused: true });
});
