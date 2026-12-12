/**
 * Самотесты чистых функций check.mjs: node --test scripts/parity/lib/check-core.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MEAL_TYPES, checkMealTypes, fieldKey, setDiff } from './check-core.mjs';

test('setDiff: только в макете / только в приложении, дубли схлопываются', () => {
  assert.deepEqual(setDiff(['✕', 'Отмена', 'Добавить'], ['✕', 'Отмена', 'Добавить']), { onlyA: [], onlyB: [] });
  assert.deepEqual(setDiff(['✕', 'Все категории'], ['✕', 'Все категории10']), {
    onlyA: ['Все категории'],
    onlyB: ['Все категории10'],
  });
  assert.deepEqual(setDiff(['a', 'a', 'b'], ['b']), { onlyA: ['a'], onlyB: [] });
});

test('fieldKey: placeholder важнее aria-label, иначе модалка сравнивает не то', () => {
  const mock = { tag: 'input', placeholder: 'Найти блюдо в каталоге…', ariaLabel: '', id: 'm-q' };
  const app = { tag: 'input', placeholder: 'Найти блюдо в каталоге…', ariaLabel: 'Найти блюдо', id: 'm-rec' };
  assert.equal(fieldKey(mock), 'input:Найти блюдо в каталоге…');
  assert.equal(fieldKey(app), 'input:Найти блюдо в каталоге…');
  assert.equal(fieldKey({ tag: 'select', ariaLabel: 'Все категории' }), 'select:Все категории');
  assert.equal(fieldKey({ tag: 'input' }), 'input');
});

test('checkMealTypes: ровно четыре канонических в порядке макета', () => {
  assert.equal(checkMealTypes(MEAL_TYPES, MEAL_TYPES).ok, true);
  const swapped = [...MEAL_TYPES];
  [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
  assert.equal(checkMealTypes(MEAL_TYPES, swapped).ok, false, 'порядок важен');
  assert.equal(checkMealTypes(MEAL_TYPES, MEAL_TYPES.slice(0, 3)).ok, false, 'трёх мало');
  assert.equal(checkMealTypes(MEAL_TYPES, [...MEAL_TYPES, 'Поздний ужин']).ok, false, 'лишний тип');
  assert.equal(checkMealTypes([], MEAL_TYPES).ok, false, 'пустой макет не считается совпадением');
});
