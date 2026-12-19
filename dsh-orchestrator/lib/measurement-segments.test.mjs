// k5930: сегменты замера - работа наборами интервалов, паузы отдельно.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  isPaused, normalizeSegments, openSegmentIndex, pauseMinutes, segmentSummary, segmentsOf, workMinutes, workMs,
} from './measurement-segments.mjs';

const T0 = Date.parse('2026-12-19T10:00:00.000Z');
const at = (min) => new Date(T0 + min * 60000).toISOString();

describe('normalizeSegments: интервалы работы', () => {
  it('сливает перекрытия и стыки, сортирует, открытый конец - последний', () => {
    const segments = normalizeSegments([
      { startTs: at(10), endTs: at(20) },
      { startTs: at(0), endTs: at(5) },
      { startTs: at(5), endTs: at(12) },
    ]);
    assert.deepEqual(segments, [{ startTs: at(0), endTs: at(20) }]);
    const open = normalizeSegments([
      { startTs: at(5), endTs: null },
      { startTs: at(0), endTs: at(2) },
    ]);
    assert.deepEqual(open, [{ startTs: at(0), endTs: at(2) }, { startTs: at(5), endTs: null }]);
    const absorbed = normalizeSegments([
      { startTs: at(0), endTs: null },
      { startTs: at(5), endTs: at(9) },
    ]);
    assert.deepEqual(absorbed, [{ startTs: at(0), endTs: null }]);
  });

  it('пустой набор - один сегмент из start/finish (старые записи), мусор отбрасывается', () => {
    assert.deepEqual(normalizeSegments([], { startTs: at(0), finishTs: at(30) }), [{ startTs: at(0), endTs: at(30) }]);
    assert.deepEqual(normalizeSegments([], { startTs: at(0) }), [{ startTs: at(0), endTs: null }]);
    assert.deepEqual(normalizeSegments([{ startTs: 'мусор' }], { startTs: null }), []);
    assert.deepEqual(normalizeSegments(null, { startTs: at(0), finishTs: at(1) }), [{ startTs: at(0), endTs: at(1) }]);
  });

  it('конец раньше начала подрезается к началу', () => {
    assert.deepEqual(normalizeSegments([{ startTs: at(10), endTs: at(3) }]), [{ startTs: at(10), endTs: at(10) }]);
  });
});

describe('работа/паузы/календарь', () => {
  const paused = {
    startTs: at(0),
    finishTs: null,
    segments: [
      { startTs: at(0), endTs: at(10) },
      { startTs: at(15), endTs: at(20) },
      { startTs: at(25), endTs: at(32) },
    ],
  };

  it('работа - сумма сегментов, пауза - промежутки между ними, календарь = работа + паузы', () => {
    assert.equal(workMinutes(paused, at(40)), 22);
    assert.equal(pauseMinutes(paused, at(40)), 18); // 40 - 22
    const summary = segmentSummary(paused, at(40));
    assert.deepEqual(summary, { segments: 3, open: false, paused: true, workMin: 22, pauseMin: 18, calendarMin: 40 });
    assert.equal(isPaused(paused), true);
    assert.equal(openSegmentIndex(paused.segments), -1);
  });

  it('открытый сегмент считается до now и делает замер идущим, а не паузой', () => {
    const running = { startTs: at(0), finishTs: null, segments: [{ startTs: at(0), endTs: at(10) }, { startTs: at(20), endTs: null }] };
    assert.equal(workMinutes(running, at(30)), 20);
    assert.equal(pauseMinutes(running, at(30)), 10);
    assert.equal(isPaused(running), false);
    assert.equal(openSegmentIndex(running.segments), 1);
    assert.equal(workMs(running, at(30)), 20 * 60000);
  });

  it('законченный замер без сегментов читается как один интервал', () => {
    const legacy = { startTs: at(0), finishTs: at(12) };
    assert.deepEqual(segmentsOf(legacy), [{ startTs: at(0), endTs: at(12) }]);
    assert.equal(workMinutes(legacy), 12);
    assert.equal(pauseMinutes(legacy), 0);
  });
});
