import { test } from 'vitest';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { changedSeedFiles, hookBody } from './hooks.mjs';

test('в изменённых берутся только сид-файлы библиотеки блюд', () => {
  assert.deepEqual(
    changedSeedFiles(['src/a.ts', 'scripts/dish-library/recipes-batch2.json', 'tasks/x.md']),
    ['scripts/dish-library/recipes-batch2.json'],
  );
});

test('хук прогоняет валидатор по изменённым сидам', () => {
  const body = hookBody();
  assert.match(body, /validate-seed\.mjs/);
  assert.match(body, /git diff --cached --name-only/);
  assert.match(body, /changed_seeds/);
});

const catalog = existsSync('tmp/catalog.json');
const validate = (file) => execFileSync('node', ['scripts/dish-library/validate-seed.mjs', '--seed', file, '--catalog', 'tmp/catalog.json'], { encoding: 'utf8', stdio: 'pipe' });

test('плохой сид - валидатор красный', { skip: !catalog && 'нет tmp/catalog.json' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'hook-'));
  const file = join(dir, 'bad.json');
  writeFileSync(file, JSON.stringify({ recipes: [{
    name: 'Проба хука', cuisine: 'русская', category: 'супы', complexity: 2, servings: 2, cookMinutes: 10, isTrip: false,
    ingredients: [{ product: 'Несуществующий продукт xyz', qty: 1, unit: 'g' }], steps: ['Сварите.'],
  }] }), 'utf8');
  assert.throws(() => validate(file));
});

test('хороший сид - валидатор зелёный', { skip: !catalog && 'нет tmp/catalog.json' }, () => {
  assert.match(validate('scripts/dish-library/recipes-batch27.json'), /✓/);
});
