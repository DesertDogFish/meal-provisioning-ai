#!/usr/bin/env node
/**
 * k2112 (подзадача 4): проверка JSON-сида блюд перед импортом.
 * usage: node scripts/dish-library/validate-seed.mjs --seed <recipes.json> --catalog <products.json>
 * catalog - массив продуктов из API или объект с полем content (как отдаёт /admin/products).
 */
import fs from 'node:fs';

import { validateSeed } from './seed-schema.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : undefined; };
const seedPath = opt('seed');
const catalogPath = opt('catalog');
if (!seedPath || !catalogPath) {
  console.error('usage: node scripts/dish-library/validate-seed.mjs --seed <recipes.json> --catalog <products.json>');
  process.exit(2);
}
const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
const rawCatalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
const catalog = (Array.isArray(rawCatalog) ? rawCatalog : rawCatalog.content ?? [])
  .map((p) => (typeof p === 'string' ? p : p.name));
const errors = validateSeed(seed, catalog);
const recipes = Array.isArray(seed) ? seed.length : seed?.recipes?.length ?? 0;
if (errors.length) {
  for (const e of errors.slice(0, 50)) console.error('✗ ' + e);
  if (errors.length > 50) console.error('… и ещё ' + (errors.length - 50));
  console.error('\n' + errors.length + ' ошибок в ' + recipes + ' рецептах');
  process.exit(1);
}
console.log('✓ ' + recipes + ' рецептов, продуктов в каталоге ' + catalog.length);
