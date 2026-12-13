#!/usr/bin/env node
/**
 * k2112 (подзадача 4): импорт JSON-сида блюд, идемпотентно по имени.
 * usage: node scripts/dish-library/import-seed.mjs --seed recipes.json --catalog products.json [--apply --token <jwt>]
 * Без --apply - примерка: только валидация и отчёт, ничего не пишет.
 * api-адаптер писался под /api/v1/admin/products и /api/v1/recipes: единицы маппятся UNIT_MAP,
 * неизвестная единица - явная ошибка, а не молчаливая запись.
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

import { norm, validateSeed } from './seed-schema.mjs';

/** Единицы сида → UnitOfMeasure API. Расширять по мере появления новых единиц. */
export const UNIT_MAP = {
  g: 'GRAM', kg: 'KILOGRAM', ml: 'MILLILITER', l: 'LITER', 'шт': 'PIECE',
  'ст.л.': 'TABLESPOON', 'ч.л.': 'TEASPOON', 'стакан': 'GLASS', 'щепотка': 'PINCH',
};

/**
 * Ядро импорта, независимое от сети.
 * api: { findRecipe(name): Promise<object|null>, createRecipe(recipe, resolved): Promise<void>, ensureProduct(name): Promise<number> }
 * resolved - ингредиенты с готовыми id продуктов: [{ productId, amount, unit }].
 */
export async function importSeed({ seed, catalog, api, createMissingProducts = false, dryRun = false }) {
  const list = Array.isArray(seed) ? seed : seed?.recipes ?? [];
  const report = {
    total: list.length, created: 0, skipped: 0, rejected: 0, productsCreated: 0, rejectedDetails: [], skippedNames: [],
  };
  // С --create-products каталог расширяем продуктами из сида: их заведёт ensureProduct.
  const catalogNames = catalog.map((p) => (typeof p === 'string' ? p : p.name));
  const declared = createMissingProducts ? list.flatMap((r) => (r.ingredients ?? []).map((i) => i.product)) : [];
  const errors = validateSeed(list, [...catalogNames, ...declared]);
  if (errors.length) {
    report.rejected = list.length;
    report.rejectedDetails = errors.slice(0, 20);
    return report;
  }
  const byName = new Map(catalog.map((p) => [norm(typeof p === 'string' ? p : p.name), typeof p === 'string' ? null : p.id]));
  for (const recipe of list) {
    const existing = await api.findRecipe(recipe.name);
    if (existing) { report.skipped += 1; report.skippedNames.push(recipe.name); continue; }
    const missing = [...new Set(recipe.ingredients.map((i) => i.product).filter((p) => !byName.has(norm(p))))];
    if (missing.length > 0 && !createMissingProducts) {
      report.rejected += 1;
      report.rejectedDetails.push(recipe.name + ': нет продуктов ' + missing.join(', '));
      continue;
    }
    try {
      for (const product of missing) {
        const id = await api.ensureProduct(product);
        byName.set(norm(product), id);
        report.productsCreated += 1;
      }
      const resolved = recipe.ingredients.map((i) => ({
        productId: byName.get(norm(i.product)),
        amount: i.qty,
        unit: UNIT_MAP[i.unit] ?? i.unit,
      }));
      if (!dryRun) await api.createRecipe(recipe, resolved);
      report.created += 1;
    } catch (e) {
      report.rejected += 1;
      report.rejectedDetails.push(recipe.name + ': ' + (e instanceof Error ? e.message : String(e)));
    }
  }
  return report;
}

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : undefined; };
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const seedPath = opt('seed');
  const catalogPath = opt('catalog');
  const apply = args.includes('--apply');
  if (!seedPath || !catalogPath) {
    console.error('usage: node scripts/dish-library/import-seed.mjs --seed <recipes.json> --catalog <products.json> [--apply --token <jwt>]');
    process.exit(2);
  }
  const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const catalogList = Array.isArray(catalog) ? catalog : catalog.content ?? [];
  const token = opt('token') ?? process.env.PROVISION_TOKEN;
  if (apply && !token) {
    console.error('--apply требует --token <jwt> (или PROVISION_TOKEN)');
    process.exit(2);
  }
  const base = (opt('api') ?? process.env.PROVISION_API ?? 'http://127.0.0.1:8080/api/v1');
  const fetchJson = async (path, init = {}) => {
    const r = await fetch(base + path, { ...init, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...(init.headers ?? {}) } });
    if (!r.ok) throw new Error(path + ' ' + r.status);
    return r.status === 204 ? null : r.json();
  };
  const api = {
    async findRecipe(name) {
      for (let page = 0; page < 40; page++) {
        const r = await fetchJson('/recipes?size=100&page=' + page);
        const arr = Array.isArray(r) ? r : r.content ?? [];
        const hit = arr.find((x) => norm(x.name) === norm(name));
        if (hit) return hit;
        if (arr.length < 100) return null;
      }
      return null;
    },
    async ensureProduct(name) {
      const created = await fetchJson('/admin/products', { method: 'POST', body: JSON.stringify({ name, categoryId: 1, unit: 'GRAM', packSize: 1000 }) });
      return created.id;
    },
    async createRecipe(recipe, resolved) {
      return fetchJson('/admin/recipes', {
        method: 'POST',
        body: JSON.stringify({
          name: recipe.name,
          mealType: recipe.mealType ?? 'LUNCH',
          category: recipe.category,
          cookMinutes: recipe.cookMinutes,
          baseServings: recipe.servings,
          description: recipe.cuisine,
          instructions: recipe.steps.join('\n\n'),
          complexity: recipe.complexity,
          isTrip: recipe.isTrip,
          ingredients: resolved.map((i) => ({ ingredientId: i.productId, amount: i.amount, unit: i.unit })),
        }),
      });
    },
  };
  importSeed({ seed, catalog: catalogList, api, createMissingProducts: args.includes('--create-products'), dryRun: !apply })
    .then((report) => console.log(JSON.stringify(report, null, 2)));
}
