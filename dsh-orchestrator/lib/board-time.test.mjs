// k5936: время карточки и сумма колонки на доске.
// Доказательства: P50 единого прогноза важнее estimateMinutes, фолбэк без истории,
// открытый сегмент считается до now, паузы не входят, перерасход не отрицательный
// остаток, карточка без оценки не ломает сумму, Done/Archive без суммы.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { calibrateCoefficients } from './guard/lib/estimate-calibration.mjs';
import { cardTime, columnSumKind, columnTime, elapsedOf } from './board-time.mjs';

const AT = '2026-12-19T12:00:00.000Z';
/** Время в ISO через N минут от опорного момента теста. */
const at = (minutes) => new Date(Date.parse(AT) + minutes * 60000).toISOString();

/** Пара «оценка -> факт» в форме finish-записи: 5 штук дают доверенный глобальный k. */
const finish = (index, { complexity = 2, estimate = 60, fact = 120 } = {}) => ({
  kind: 'finish',
  card: 'c' + index,
  agent: 'coder-1',
  role: 'coder',
  model: 'm1',
  task_kind: 'feat',
  complexity,
  estimate_min: estimate,
  total_min: fact,
  ts: at(-index * 10),
});

/** Калибровка из пяти пар: unit = 120 / C2 = 60, P50 для C2 = 120 мин. */
const CALIBRATION = calibrateCoefficients([1, 2, 3, 4, 5].map((i) => finish(i)), { window: 0 });

const card = (overrides = {}) => ({
  id: 'k1', columnId: 'in_progress', type: 'feat', model: 'm1', agent: null,
  complexity: 2, estimateMinutes: 60, ...overrides,
});

/** Открытый сегмент замера от -minutes до now. */
const openMeasurement = (minutes, overrides = {}) => ({
  cardId: 'k1', agent: 'coder-1', model: 'm1', finishTs: null,
  segments: [{ startTs: at(-minutes), endTs: null }], ...overrides,
});

test('колонка: Triage/Todo - прогноз, идущие - остаток, Done/Archive - без суммы', () => {
  assert.equal(columnSumKind({ id: 'triage', title: 'Triage' }), 'forecast');
  assert.equal(columnSumKind({ id: 'todo', title: 'Todo' }), 'forecast');
  for (const title of ['In Progress', 'Review', 'Testing', 'Pre-release']) {
    assert.equal(columnSumKind({ id: title.toLowerCase().replace(' ', '_'), title }), 'remaining');
  }
  assert.equal(columnSumKind({ id: 'done', title: 'Done' }), null);
  assert.equal(columnSumKind({ id: 'archive', title: 'Archive' }), null);
  // Без заголовка работает id store.
  assert.equal(columnSumKind({ id: 'todo', title: '' }), 'forecast');
  assert.equal(columnSumKind({ id: 'done', title: null }), null);
  // Незнакомая колонка идёт как работающая, а не теряет сумму молча.
  assert.equal(columnSumKind({ id: 'blocked', title: 'Blocked' }), 'remaining');
});

test('не начатая карточка: P50 важнее estimateMinutes, elapsed=0, remaining=прогноз', () => {
  const time = cardTime(card(), [], CALIBRATION, at(0));
  assert.deepEqual(time, {
    forecastMin: 120,
    elapsedMin: 0,
    remainingMin: 120,
    overrunMin: 0,
    started: false,
    source: 'p50',
  });
});

test('нет истории калибровки - фолбэк на estimateMinutes карточки', () => {
  const time = cardTime(card(), [], null, at(0));
  assert.equal(time.forecastMin, 60);
  assert.equal(time.source, 'estimate');
  assert.equal(time.remainingMin, 60);
});

test('нет ни P50, ни estimateMinutes - пусто, карточка не выдумывает число', () => {
  const time = cardTime(card({ complexity: null, estimateMinutes: null }), [], CALIBRATION, at(0));
  assert.deepEqual(time, {
    forecastMin: null,
    elapsedMin: 0,
    remainingMin: null,
    overrunMin: null,
    started: false,
    source: null,
  });
});

test('открытый сегмент: elapsed идёт до now, remaining = прогноз - прошло', () => {
  const time = cardTime(card(), [openMeasurement(35)], null, at(0));
  assert.equal(time.elapsedMin, 35);
  assert.equal(time.started, true);
  assert.equal(time.remainingMin, 25);
  assert.equal(time.overrunMin, 0);
});

test('паузы не входят: считается сумма сегментов, а не календарь', () => {
  const measurement = {
    cardId: 'k1', finishTs: null,
    segments: [{ startTs: at(-60), endTs: at(-50) }, { startTs: at(-40), endTs: at(-30) }],
  };
  const elapsed = elapsedOf([measurement], at(0));
  assert.deepEqual(elapsed, { elapsedMin: 20, started: true });
  const time = cardTime(card(), [measurement], null, at(0));
  assert.equal(time.remainingMin, 40);
  assert.equal(time.overrunMin, 0);
});

test('время вышло - перерасход вместо отрицательного остатка', () => {
  const time = cardTime(card(), [openMeasurement(70)], null, at(0));
  assert.equal(time.elapsedMin, 70);
  assert.equal(time.remainingMin, 0);
  assert.equal(time.overrunMin, 10);
});

test('схлопнутый дубль замера не считается второй раз', () => {
  const elapsed = elapsedOf([openMeasurement(35, { collapsedInto: 7 })], at(0));
  assert.deepEqual(elapsed, { elapsedMin: 0, started: false });
});

test('сумма колонки: Triage/Todo складывают прогноз и считают карточки без оценки', () => {
  const cards = [
    { ...cardTime(card({ id: 'k1' }), [], null, at(0)) },
    { ...cardTime(card({ id: 'k2', estimateMinutes: 45 }), [], null, at(0)) },
    { ...cardTime(card({ id: 'k3', complexity: null, estimateMinutes: null }), [], null, at(0)) },
  ];
  const time = columnTime({ id: 'todo', title: 'Todo' }, cards);
  assert.deepEqual(time, {
    sumKind: 'forecast', sumMin: 105, forecastMin: 105, remainingMin: 105, overrunMin: 0, cards: 3, noEstimate: 1,
  });
});

test('сумма колонки: идущие колонки складывают остаток, перерасход - отдельно', () => {
  const cards = [
    cardTime(card({ id: 'k1' }), [openMeasurement(35)], null, at(0)),
    cardTime(card({ id: 'k2' }), [openMeasurement(70)], null, at(0)),
  ];
  const time = columnTime({ id: 'in_progress', title: 'In Progress' }, cards);
  assert.deepEqual(time, {
    sumKind: 'remaining', sumMin: 25, forecastMin: 120, remainingMin: 25, overrunMin: 10, cards: 2, noEstimate: 0,
  });
});

test('сумма колонки: все без оценки - sumMin null, счётчик без оценки честный', () => {
  const cards = [cardTime(card({ id: 'k1', complexity: null, estimateMinutes: null }), [], null, at(0))];
  const time = columnTime({ id: 'todo', title: 'Todo' }, cards);
  assert.equal(time.sumMin, null);
  assert.equal(time.noEstimate, 1);
  assert.equal(time.cards, 1);
});

test('Done и Archive: суммы нет, но число карточек и без оценки на месте', () => {
  const cards = [cardTime(card({ id: 'k1' }), [], null, at(0))];
  for (const column of [{ id: 'done', title: 'Done' }, { id: 'archive', title: 'Archive' }]) {
    assert.deepEqual(columnTime(column, cards), {
      sumKind: null, sumMin: null, forecastMin: null, remainingMin: null, overrunMin: null, cards: 1, noEstimate: 0,
    });
  }
});
