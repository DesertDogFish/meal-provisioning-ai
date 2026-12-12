import test from 'node:test';
import assert from 'node:assert/strict';

import { validateSeed, validateRecipe } from './seed-schema.mjs';

const CATALOG = ['Овсяные хлопья', 'Молоко', 'Соль'];

const good = () => ({
  name: 'Овсяная каша',
  cuisine: 'русская',
  category: 'каши',
  complexity: 2,
  isTrip: true,
  servings: 2,
  cookMinutes: 15,
  ingredients: [
    { product: 'Овсяные хлопья', qty: 100, unit: 'g' },
    { product: 'Молоко', qty: 300, unit: 'ml' },
  ],
  steps: ['Залейте хлопья молоком.', 'Варите до загустения, посолите.'],
});

const errors = (recipe) => validateSeed({ recipes: [recipe] }, CATALOG);

test('валидный рецепт проходит без ошибок', () => {
  assert.deepEqual(errors(good()), []);
});

test('complexity: 0 и 11 отклоняются, 1 и 10 проходят', () => {
  assert.match(errors({ ...good(), complexity: 0 }).join(), /complexity/);
  assert.match(errors({ ...good(), complexity: 11 }).join(), /complexity/);
  assert.deepEqual(errors({ ...good(), complexity: 1 }), []);
  assert.deepEqual(errors({ ...good(), complexity: 10 }), []);
});

test('isTrip обязателен и boolean', () => {
  assert.match(errors({ ...good(), isTrip: undefined }).join(), /isTrip/);
  assert.match(errors({ ...good(), isTrip: 'да' }).join(), /isTrip/);
});

test('продукт вне каталога отклоняется (регистр и ё не важны)', () => {
  assert.match(errors({ ...good(), ingredients: [{ product: 'Манка', qty: 100, unit: 'g' }] }).join(), /нет в каталоге/);
  assert.deepEqual(errors({ ...good(), ingredients: [{ product: '  овсяные  ХЛОПЬЯ ', qty: 100, unit: 'g' }] }), []);
});

test('шаг с числом отклоняется', () => {
  const e = errors({ ...good(), steps: ['Варите 5 минут.'] }).join();
  assert.match(e, /steps\[0\]/);
  assert.match(e, /число/);
});

test('единица вне списка и неположительное количество отклоняются', () => {
  const e = errors({ ...good(), ingredients: [{ product: 'Молоко', qty: 0, unit: 'ложка' }] }).join();
  assert.match(e, /qty/);
  assert.match(e, /unit/);
});

test('дубль имени рецепта отклоняется', () => {
  const e = validateSeed({ recipes: [good(), { ...good(), name: 'овсяная  каша' }] }, CATALOG).join();
  assert.match(e, /дубль/);
});

test('дубль ингредиента в рецепте отклоняется', () => {
  const e = errors({ ...good(), ingredients: [{ product: 'Молоко', qty: 100, unit: 'ml' }, { product: 'Молоко', qty: 50, unit: 'ml' }] }).join();
  assert.match(e, /дубль ингредиента/);
});

test('пустые ингредиенты и шаги отклоняются', () => {
  const e = errors({ ...good(), ingredients: [], steps: [] }).join();
  assert.match(e, /ingredients/);
  assert.match(e, /steps/);
});

test('сложность и признак походного доезжают в валидный объект', () => {
  assert.deepEqual(validateRecipe(good(), new Set(['овсяные хлопья', 'молоко'])), []);
});
