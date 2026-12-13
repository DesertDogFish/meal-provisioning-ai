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

test('шаг с количеством отклоняется (время теперь можно)', () => {
  const e = errors({ ...good(), steps: ['Добавьте 5 g соли.'] }).join();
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

test('k2140: время и температуру в шагах можно числом и словом', () => {
  const base = {
    name: 'Проба', cuisine: 'русская', category: 'супы', complexity: 2, servings: 2, cookMinutes: 10, isTrip: false,
    ingredients: [{ product: 'Соль', qty: 1, unit: 'ч.л.' }],
    steps: ['Доведите до 180 °C и запекайте 20 минут.', 'Варите 2 ч на малом огне.'],
  };
  assert.deepEqual(validateRecipe(base, new Set(['соль'])), []);
});

test('k2140: количество в граммах в шаге по-прежнему ошибка', () => {
  const bad = {
    name: 'Проба', cuisine: 'русская', category: 'супы', complexity: 2, servings: 2, cookMinutes: 10, isTrip: false,
    ingredients: [{ product: 'Соль', qty: 1, unit: 'ч.л.' }],
    steps: ['Добавьте 200 g соли.'],
  };
  assert.equal(validateRecipe(bad, new Set(['соль'])).length, 1);
});
