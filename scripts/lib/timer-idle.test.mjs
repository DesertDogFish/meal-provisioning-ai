import { test } from 'vitest';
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

test('heartbeat дробит разрыв на короткие куски - паузы нет', () => {
  // старт 0 → heartbeat 15 → 30 → 45: ни один разрыв не больше порога
  assert.equal(pausedMinutes([t(0), t(15), t(30), t(45)], 30), 0);
});

test('без heartbeat тот же интервал - пауза 15', () => {
  assert.equal(pausedMinutes([t(0), t(45)], 30), 15);
});

test('редкий heartbeat уменьшает паузу, но не убирает', () => {
  // 0 → 60 → 120: два разрыва по 60 при пороге 30 дают 2*30 = 60 (без heartbeat было бы 90)
  assert.equal(pausedMinutes([t(0), t(60), t(120)], 30), 60);
});
