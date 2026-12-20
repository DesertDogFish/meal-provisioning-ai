// Единый владелец оценки: только поля карточки complexity/estimateMinutes; note не читается (k5928).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { calibrationRecordsFromStore, readEstimate } from './estimate.mjs';
import { TRUST, calibrateCoefficients, parseCardEstimate, predictFor } from './guard/lib/estimate-calibration.mjs';
import { parseRawRecords } from './guard/lib/metrics-raw.mjs';
import { openStore } from './store/index.mjs';
import { createCardTools } from './tools/cards.mjs';

const card = (over = {}) => ({ id: 'k1', note: '', complexity: null, estimateMinutes: null, ...over });

describe('readEstimate: только поля карточки', () => {
  it('complexity и estimateMinutes из полей', () => {
    assert.deepEqual(
      readEstimate(card({ complexity: 4, estimateMinutes: 30, note: 'Задача: tasks/x.md' })),
      { complexity: 4, minutes: 30 },
    );
  });

  it('store-поле estimateMin - то же значение минут', () => {
    assert.deepEqual(readEstimate({ complexity: 3, estimateMin: 45 }), { complexity: 3, minutes: 45 });
    // битое estimateMinutes не прячет валидный estimateMin: это одно значение под двумя именами
    assert.deepEqual(readEstimate({ complexity: 3, estimateMinutes: 0, estimateMin: 45 }), { complexity: 3, minutes: 45 });
  });

  it('строка «Оценка: …» в note не считается оценкой', () => {
    assert.equal(readEstimate(card({ note: 'Задача: tasks/x.md\nОценка: C2 · 7.5 мин' })), null);
  });

  it('неполное или битое поле - «нет оценки», а не note-фолбэк', () => {
    assert.equal(readEstimate(card({ complexity: 5, note: 'Оценка: C2 · 10 мин' })), null);
    assert.equal(readEstimate(card({ complexity: 9, estimateMinutes: 20, note: 'Оценка: C1 · 5 мин' })), null);
    assert.equal(readEstimate(card({ complexity: 3, estimateMinutes: 0, note: 'Оценка: C2 · 10 мин' })), null);
    assert.equal(readEstimate(card({ estimateMinutes: 20 })), null);
  });

  it('пустая карточка, не объект и строка note - null', () => {
    assert.equal(readEstimate(card()), null);
    assert.equal(readEstimate(null), null);
    assert.equal(readEstimate('Оценка: C2 · 10 мин'), null);
  });
});

describe('parseCardEstimate: поля карточки, note не источник', () => {
  it('объект карточки читает поля complexity/estimateMinutes и estimateMin', () => {
    assert.deepEqual(parseCardEstimate({ complexity: 4, estimateMinutes: 30, note: 'Оценка: C2 · 10 мин' }), { complexity: 4, min: 30 });
    assert.deepEqual(parseCardEstimate({ complexity: 3, estimateMin: 45, note: '' }), { complexity: 3, min: 45 });
  });

  it('неполное поле и note-строка - null', () => {
    assert.equal(parseCardEstimate({ complexity: 3, note: 'Оценка: C1 · 5 мин' }), null);
    assert.equal(parseCardEstimate({ note: 'Задача: tasks/x.md\nОценка: C2 · 7.5 мин' }), null);
    assert.equal(parseCardEstimate('Задача: tasks/x.md\nОценка: C2 · 7.5 мин'), null);
  });
});

describe('predictFor: коэффициент уровня C сильнее глобального k', () => {
  const finish = (card, complexity, totalMin, model, role = 'coder') => ({
    kind: 'finish', card, agent: 'coder-1', role, model, task_kind: 'feat',
    complexity, estimate_min: complexity * 3, total_min: totalMin, ts: '2026-12-18T10:00:00.000Z',
  });
  const models = ['m-a', 'm-b', 'm-c', 'm-d', 'm-e'];
  const records = [
    ...models.map((model, i) => finish('a' + i, 1, 15, model)),
    ...models.map((model, i) => finish('b' + i, 2, 12, model, i === models.length - 1 ? 'reviewer' : 'coder')),
    ...models.map((model, i) => finish('c' + i, 3, 60, model)),
  ];

  it('C2 n=5: прогноз берёт коэффициент C2 (10), а не глобальный 15', () => {
    const calibration = calibrateCoefficients(records);
    assert.equal(calibration.global, 15);
    assert.equal(calibration.levels[2].coefficient, 10);
    const prediction = predictFor(2, { model: 'm-a', kind: 'feat', role: 'coder' }, calibration);
    assert.equal(prediction.trust, TRUST.level);
    assert.equal(prediction.k, 10);
    assert.equal(prediction.n, 5);
    assert.equal(prediction.minutes, 20);
    assert.notEqual(prediction.minutes, Math.round(2 * calibration.global));
    assert.ok(prediction.p80 >= prediction.minutes);
  });

  it('C2 n=2 < MIN_TRUST: честный fallback на глобальный k с уровнем доверия и n', () => {
    const small = [
      finish('b1', 2, 8, 'm-a'), finish('b2', 2, 8, 'm-b'),
      finish('c1', 3, 30, 'm-a'), finish('c2', 3, 30, 'm-b'), finish('c3', 3, 30, 'm-c'),
    ];
    const calibration = calibrateCoefficients(small);
    assert.equal(calibration.global, 10);
    const prediction = predictFor(2, { model: 'm-a', kind: 'feat', role: 'coder' }, calibration);
    assert.equal(prediction.trust, TRUST.global);
    assert.equal(prediction.k, 10);
    assert.equal(prediction.minutes, 20);
    assert.equal(prediction.n, 5);
  });
});

describe('card_create/card_change: complexity и estimateMinutes доезжают до store', () => {
  let dir;
  let store;
  let cardTools;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estimate-card-'));
    store = openStore({ file: path.join(dir, 'orchestrator.db') });
    store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
    cardTools = createCardTools({ store, actor: 'lead', rulesVersion: 'test-rules' });
  });

  afterEach(() => {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('create пишет оба поля и отдаёт их в карточке', () => {
    const created = cardTools.create({ title: 'С оценкой', complexity: 'C3', estimateMinutes: 45 });
    assert.equal(created.complexity, 3);
    assert.equal(created.estimateMinutes, 45);
    assert.equal(store.cards.get(created.id).estimateMin, 45);
    assert.deepEqual(readEstimate(created), { complexity: 3, minutes: 45 });
  });

  it('create: одно поле без другого - отказ, карточка не создана', () => {
    assert.throws(() => cardTools.create({ title: 'Половина', complexity: 3 }), /парой/);
    assert.throws(() => cardTools.create({ title: 'Половина', estimateMinutes: 30 }), /парой/);
    assert.equal(store.cards.list().length, 0);
  });

  it('create: явные null - осознанное «без оценки»', () => {
    const created = cardTools.create({ title: 'Без оценки', complexity: null, estimateMinutes: null });
    assert.equal(created.complexity, null);
    assert.equal(created.estimateMinutes, null);
  });

  it('create: вне колонки приёма без оценки нельзя, в колонке приёма можно', () => {
    store.columns.save({ id: 'work', title: 'In Progress', position: 1 });
    assert.throws(() => cardTools.create({ title: 'Сразу в работу', column: 'work' }), /с оценкой/);
    const created = cardTools.create({ title: 'Сразу в работу', column: 'work', complexity: 2, estimateMinutes: 20 });
    assert.equal(created.complexity, 2);
    assert.equal(created.estimateMinutes, 20);
    // первая колонка - приём: там карточка может ждать разбора без оценки
    assert.equal(cardTools.create({ title: 'В приём' }).complexity, null);
  });

  it('create: мусор отклоняется', () => {
    assert.throws(() => cardTools.create({ title: 'x', complexity: 9, estimateMinutes: 30 }), /complexity/);
    assert.throws(() => cardTools.create({ title: 'x', complexity: 2, estimateMinutes: 0 }), /estimateMinutes/);
    assert.throws(() => cardTools.create({ title: 'x', complexity: 2, estimateMinutes: 7.5 }), /estimateMinutes/);
    assert.equal(store.cards.list().length, 0);
  });

  it('change пишет оба поля и отдаёт их в карточке', () => {
    const created = cardTools.create({ title: 'Базовая' });
    const changed = cardTools.update(created.id, { complexity: 'C3', estimateMinutes: 45 });
    assert.equal(changed.complexity, 3);
    assert.equal(changed.estimateMinutes, 45);
    assert.equal(store.cards.get(created.id).estimateMin, 45);
    assert.deepEqual(readEstimate(changed), { complexity: 3, minutes: 45 });
  });

  it('change: null очищает поле, мусор отклоняется', () => {
    const created = cardTools.create({ title: 'Базовая' });
    cardTools.update(created.id, { estimateMinutes: 30 });
    assert.equal(cardTools.update(created.id, { estimateMinutes: null }).estimateMinutes, null);
    assert.throws(() => cardTools.update(created.id, { estimateMinutes: 0 }), /estimateMinutes/);
    assert.throws(() => cardTools.update(created.id, { estimateMinutes: 7.5 }), /estimateMinutes/);
    assert.equal(store.cards.get(created.id).estimateMin, null);
  });
});

describe('calibrationRecordsFromStore: store - тот же факт, что журнал', () => {
  let dir;
  let store;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estimate-records-'));
    store = openStore({ file: path.join(dir, 'orchestrator.db') });
    store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  });

  afterEach(() => {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  const START = '2026-12-18T10:00:00.000Z';
  const at = (minutes) => new Date(Date.parse(START) + minutes * 60000).toISOString();

  /** Один и тот же факт двумя путями: замер в store и finish-строка журнала. */
  const CASES = [
    { card: 'k1', complexity: 1, estimateMin: 10, minutes: 10, stages: [{ name: 'implement', sec: 600 }] },
    { card: 'k2', complexity: 2, estimateMin: 20, minutes: 30, stages: [{ name: 'implement', sec: 1800 }] },
    { card: 'k3', complexity: 3, estimateMin: 30, minutes: 40, stages: [{ name: 'study', sec: 600 }, { name: 'implement', sec: 1800 }] },
    { card: 'k4', complexity: 4, estimateMin: 40, minutes: 60, stages: [{ name: 'implement', sec: 3600 }] },
  ];

  const seed = () => {
    for (const c of CASES) {
      store.cards.create({ id: c.card, columnId: 'todo', title: c.card });
      store.measurements.add({
        cardId: c.card, agent: 'coder-1', model: 'sub/model', complexity: c.complexity,
        startTs: START, finishTs: at(c.minutes), estimateMin: c.estimateMin, stages: c.stages,
      });
    }
  };

  /** Те же замеры глазами журнала: finish-строка, как её пишет таймер. */
  const journal = () => CASES.map((c) => JSON.stringify({
    kind: 'finish', card: c.card, agent: 'coder-1', role: 'coder', model: 'sub/model',
    complexity: c.complexity, estimate_min: c.estimateMin, total_min: c.minutes,
    stage_min: Object.fromEntries(c.stages.map((s) => [s.name, s.sec / 60])),
    ts: at(c.minutes),
  })).join('\n');

  it('k из store равен k из файла на одинаковых данных', () => {
    seed();
    const fromStore = calibrateCoefficients(calibrationRecordsFromStore(store), { window: 30 });
    const fromFile = calibrateCoefficients(parseRawRecords(journal()), { window: 30 });
    const units = (calibration) => Object.fromEntries(calibration.pairs.map((p) => [p.card, p.unit]));
    assert.deepEqual(units(fromStore), units(fromFile));
    assert.equal(fromStore.n, fromFile.n);
    assert.equal(fromStore.global, fromFile.global);
  });

  it('пустой замер не входит ни из store, ни из файла', () => {
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'k1' });
    store.measurements.add({
      cardId: 'k1', agent: 'coder-1', complexity: 1, estimateMin: 10,
      startTs: START, finishTs: at(0.3), stages: [{ name: 'other', sec: 20 }],
    });
    assert.deepEqual(calibrationRecordsFromStore(store), []);
    const raw = JSON.stringify({
      kind: 'finish', card: 'k1', agent: 'coder-1', role: 'coder', complexity: 1,
      estimate_min: 10, total_min: 0.3, stage_min: { other: 0.3 }, ts: at(0.3),
    });
    assert.equal(calibrateCoefficients(parseRawRecords(raw)).excludedEmpty, 1);
  });

  it('без карточки, без оценки и незакрытый замер пропускаются', () => {
    seed();
    store.measurements.add({ agent: 'coder-1', startTs: START, finishTs: at(5), estimateMin: 10 });
    store.measurements.add({ cardId: 'k1', agent: 'coder-1', startTs: START, finishTs: at(5) });
    store.measurements.add({ cardId: 'k1', agent: 'coder-1', startTs: START, estimateMin: 10 });
    assert.equal(calibrationRecordsFromStore(store).length, CASES.length);
  });

  it('k5887: замер на паузе - факт калибровки, работа - сумма сегментов (store богаче файла)', () => {
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'k1' });
    const paused = store.measurements.add({
      cardId: 'k1', agent: 'coder-1', complexity: 2, estimateMin: 20, startTs: at(0),
      stages: [{ name: 'implement', sec: 300 }],
    });
    store.measurements.closeSegment(paused.id, at(5));
    store.measurements.openSegment(paused.id, at(10));
    store.measurements.closeSegment(paused.id, at(20));
    const records = calibrationRecordsFromStore(store);
    assert.equal(records.length, 1);
    assert.equal(records[0].card, 'k1');
    // сегменты 5 + 10 мин: файл знает только последний finish-интервал (10), store - всю работу
    assert.equal(records[0].total_min, 15);
    assert.equal(records[0].ts, at(20));
    // факт пары - именованная работа этапов (5 мин), а total_min - все сегменты (15): store богаче файла
    assert.equal(calibrateCoefficients(records).pairs[0].fact, 5);
    // идущий сегмент - ещё не факт: пока замер не на паузе, записи нет
    store.measurements.openSegment(paused.id, at(25));
    assert.equal(calibrationRecordsFromStore(store).length, 0);
  });

  it('k5887: записи хронологические по ts - дедуп берёт последний finish, а не последнюю строку списка', () => {
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'k1' });
    // старт раньше, финиш позже: list отдаёт новые старты первыми, калибровке нужен порядок времени
    store.measurements.add({ cardId: 'k1', agent: 'coder-1', complexity: 2, estimateMin: 20, startTs: at(0), finishTs: at(100) });
    store.measurements.add({ cardId: 'k1', agent: 'coder-1', complexity: 2, estimateMin: 20, startTs: at(50), finishTs: at(60) });
    const records = calibrationRecordsFromStore(store);
    assert.deepEqual(records.map((r) => r.ts), [at(60), at(100)]);
    assert.equal(calibrateCoefficients(records).pairs[0].fact, 100);
  });
});

