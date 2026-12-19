// k5947: пул поддерживает count 0 - модель выключена, запись остаётся.
// pool_change принимает 0, pool_show отдаёт 0 слотов, планировщик модель не выбирает.
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { validateSetting } from '../store/settings.mjs';
import { chooseForStage, poolSlots } from '../services/spawn.mjs';
import { createPoolTools } from './pool.mjs';

const NOW = new Date('2026-12-19T10:00:00.000Z');
const COLUMNS = ['todo', 'in_progress', 'review', 'testing', 'done'];
let store = null;

afterEach(() => {
  store?.close();
  store = null;
});

function open(models) {
  store = openStore({ file: ':memory:' });
  for (const [position, id] of COLUMNS.entries()) store.columns.save({ id, title: id, position });
  store.settings.set('pool.models', models);
  return store;
}

const poolTools = (actor = 'user') => createPoolTools({
  store, actor, modelCatalog: ['sub/alpha', 'sub/beta'], now: () => NOW,
});

describe('схема pool.models: count 0 разрешён', () => {
  it('принимает count 0 и maxWorkers 0, отрицательные и дробные - нет', () => {
    const models = [{ model: 'sub/alpha', count: 0, maxWorkers: 0, supportsImages: true }];
    assert.deepEqual(validateSetting('pool.models', models), models);
    assert.throws(() => validateSetting('pool.models', [{ model: 'sub/alpha', count: -1 }]), RangeError);
    assert.throws(() => validateSetting('pool.models', [{ model: 'sub/alpha', count: 1, maxWorkers: -1 }]), RangeError);
    assert.throws(() => validateSetting('pool.models', [{ model: 'sub/alpha', count: 0.5 }]), TypeError);
  });
});

describe('pool_change: поставить модели 0', () => {
  it('count 0 меняет настройку, пишет событие и сохраняет запись в пуле', () => {
    open([{ model: 'sub/alpha', count: 2, maxWorkers: 2 }]);
    const answer = poolTools().poolChange({ model: 'sub/alpha', count: 0, ownerInstruction: 'владелец: пока пул 0' });

    assert.deepEqual([answer.ok, answer.changed, answer.count, answer.maxWorkers], [true, true, 0, 0]);
    assert.ok(answer.eventId);
    // maxWorkers в записи не переписывается: включение обратно вернёт прежний предел.
    assert.deepEqual(store.settings.get('pool.models'), [{ model: 'sub/alpha', count: 0, maxWorkers: 2 }]);
    const [event] = store.events.list({ kind: 'settings_change', limit: 10 });
    assert.deepEqual(event.payload.new, [{ model: 'sub/alpha', count: 0, maxWorkers: 2 }]);
  });

  it('повторный count 0 - changed false без нового события', () => {
    open([{ model: 'sub/alpha', count: 0, maxWorkers: 0 }]);
    const answer = poolTools().poolChange({ model: 'sub/alpha', count: 0 });

    assert.deepEqual([answer.changed, answer.count, answer.maxWorkers], [false, 0, 0]);
    assert.equal(store.events.list({ kind: 'settings_change', limit: 10 }).length, 0);
  });

  it('добавляет модель с count 0 и maxWorkers 0, если её ещё нет в пуле', () => {
    open([{ model: 'sub/alpha', count: 1 }]);
    const answer = poolTools().poolChange({ model: 'sub/beta', count: 0, maxWorkers: 0 });

    assert.deepEqual([answer.changed, answer.count, answer.maxWorkers], [true, 0, 0]);
    assert.deepEqual(store.settings.get('pool.models')[1], { model: 'sub/beta', count: 0, maxWorkers: 0 });
  });
});

describe('pool_show: выключенная модель', () => {
  it('0 слотов и 0 свободных мест, даже если в записи остался старый maxWorkers', () => {
    open([
      { model: 'sub/alpha', count: 0, maxWorkers: 2 },
      { model: 'sub/beta', count: 1 },
    ]);
    const [alpha, beta] = poolTools().poolShow();

    assert.deepEqual([alpha.count, alpha.maxWorkers, alpha.free], [0, 0, 0]);
    assert.deepEqual([beta.count, beta.maxWorkers, beta.free], [1, 1, 1]);
  });
});

describe('планировщик не выбирает выключенную модель', () => {
  it('назначается следующая включённая модель пула', () => {
    const s = open([{ model: 'sub/alpha', count: 0, maxWorkers: 0 }, { model: 'sub/beta', count: 1 }]);
    s.cards.create({ id: 'k1', columnId: 'todo', title: 'Задача' });

    const outcome = chooseForStage(s.cards.get('k1'), 'coder', { store: s, now: NOW });

    assert.equal(outcome.assigned.model, 'sub/beta');
    assert.equal(s.cards.get('k1').columnId, 'in_progress');
  });

  it('все модели выключены - idle no_slots с причиной, карточка остаётся в Todo', () => {
    const s = open([{ model: 'sub/alpha', count: 0, maxWorkers: 0 }]);
    s.cards.create({ id: 'k2', columnId: 'todo', title: 'Ждёт' });

    const outcome = chooseForStage(s.cards.get('k2'), 'coder', { store: s, now: NOW });

    assert.equal(outcome.idle.reason, 'no_slots');
    assert.match(outcome.idle.detail, /выключены/);
    assert.equal(s.cards.get('k2').columnId, 'todo');
  });

  it('poolSlots: count 0 не даёт слотов и в pair-семантике', () => {
    const slots = poolSlots({
      pool: [
        { model: 'sub/alpha', count: 0, maxWorkers: 5 },
        { model: 'sub/beta', count: 2, maxWorkers: 0 },
      ],
      semantics: 'pair',
    });

    assert.deepEqual(slots.map((slot) => [slot.model, slot.freeCoders, slot.freeAll]), [
      ['sub/alpha', 0, 0],
      ['sub/beta', 1, 2],
    ]);
  });
});
