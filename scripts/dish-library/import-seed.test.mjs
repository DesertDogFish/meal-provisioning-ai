import test from 'node:test';
import assert from 'node:assert/strict';

import { importSeed, UNIT_MAP } from './import-seed.mjs';

const CATALOG = ['Овсяные хлопья', 'Молоко', 'Соль'];

const good = (name = 'Овсяная каша') => ({
  name,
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
  steps: ['Залейте хлопья молоком.', 'Варите до загустения.'],
});

function fakeApi() {
  const db = new Map();
  return {
    db,
    async findRecipe(name) { return db.get(name.trim().toLowerCase()) ?? null; },
    async createRecipe(recipe) { db.set(recipe.name.trim().toLowerCase(), recipe); },
    async ensureProduct() { return 1; },
  };
}

test('идемпотентность: второй прогон ничего не создаёт', async () => {
  const api = fakeApi();
  const seed = { recipes: [good(), good('Овсяная каша на воде')] };

  const first = await importSeed({ seed, catalog: CATALOG, api });
  const second = await importSeed({ seed, catalog: CATALOG, api });

  assert.equal(first.created, 2);
  assert.equal(first.skipped, 0);
  assert.equal(first.rejected, 0);
  assert.equal(second.created, 0);
  assert.equal(second.skipped, 2);
  assert.deepEqual(second.skippedNames, ['Овсяная каша', 'Овсяная каша на воде']);
  assert.equal(api.db.size, 2);
});

test('примерка (dryRun) считает созданные, но не пишет', async () => {
  const api = fakeApi();
  const report = await importSeed({ seed: { recipes: [good()] }, catalog: CATALOG, api, dryRun: true });

  assert.equal(report.created, 1);
  assert.equal(api.db.size, 0);
});

test('недостающий продукт без разрешения - отклонён, не создан', async () => {
  const api = fakeApi();
  const seed = { recipes: [{ ...good(), ingredients: [{ product: 'Манка', qty: 50, unit: 'g' }] }] };
  const report = await importSeed({ seed, catalog: CATALOG, api });

  assert.equal(report.rejected, 1);
  assert.equal(report.created, 0);
  assert.match(report.rejectedDetails.join(), /Манка/);
  assert.equal(api.db.size, 0);
});

test('с --create-products продукт заводится и рецепт создаётся', async () => {
  const api = fakeApi();
  const seed = { recipes: [{ ...good(), ingredients: [{ product: 'Манка', qty: 50, unit: 'g' }] }] };
  const report = await importSeed({ seed, catalog: CATALOG, api, createMissingProducts: true });

  assert.equal(report.productsCreated, 1);
  assert.equal(report.created, 1);
});

test('битый сид не импортируется вовсе', async () => {
  const api = fakeApi();
  const report = await importSeed({ seed: { recipes: [{ ...good(), complexity: 42 }] }, catalog: CATALOG, api });

  assert.equal(report.rejected, 1);
  assert.equal(report.created, 0);
  assert.equal(api.db.size, 0);
});

test('complexity/isTrip доезжают до API создания', async () => {
  const seen = [];
  const api = {
    async findRecipe() { return null; },
    async createRecipe(recipe) { seen.push(recipe); },
    async ensureProduct() { return 1; },
  };
  await importSeed({ seed: { recipes: [good()] }, catalog: CATALOG, api });

  assert.equal(seen.length, 1);
  assert.equal(seen[0].complexity, 2);
  assert.equal(seen[0].isTrip, true);
});

test('единицы сида покрыты UNIT_MAP', () => {
  for (const u of ['g', 'kg', 'ml', 'l', 'шт', 'ст.л.', 'ч.л.', 'стакан', 'щепотка']) assert.ok(UNIT_MAP[u], u);
});
