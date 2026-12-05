#!/usr/bin/env node
/**
 * Генератор домашних рецептов (k185 «рецепты», часть 2).
 *
 * Что делает:
 *   1. Берёт реальные продукты из GET /api/v1/admin/products (с пагинацией) —
 *      только из них собираются составы, никаких выдуманных id.
 *   2. Удаляет свои же прошлые «домашние» рецепты (source = null и имя из
 *      HOME_NAMES) — прогон повторяемый, дублей не плодит.
 *   3. Создаёт по одному рецепту через POST /api/v1/admin/recipes.
 *   4. Проверяет итог: GET /api/v1/recipes, инструкции > 200 символов, дубли по имени.
 *
 * Запуск (бэкенд должен быть доступен; в compose-сборке он не публикует порт,
 * поэтому запуск через песочницу-прокси на 18080):
 *   API_BASE=http://127.0.0.1:18080/api/v1 \
 *   ADMIN_EMAIL=admin@provision.app ADMIN_PASSWORD=... \
 *   node scripts/seed-home-recipes.mjs [--dry-run] [--limit N]
 *
 * Данные (120 рецептов) — в scripts/data/home-recipes.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(HERE, 'data', 'home-recipes.json');
const base = process.env.API_BASE || 'http://localhost:8080/api/v1';
const dryRun = process.argv.includes('--dry-run');
const limitArg = process.argv.indexOf('--limit');
const LIMIT = limitArg >= 0 ? Number(process.argv[limitArg + 1]) : Infinity;

async function login() {
  const res = await fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }),
  });
  if (!res.ok) throw new Error('login ' + res.status);
  const body = await res.json();
  return body.accessToken;
}

async function fetchCatalog(token) {
  const byName = new Map();
  for (let page = 0; page < 100; page++) {
    const res = await fetch(base + '/admin/products?size=200&page=' + page, {
      headers: { Authorization: 'Bearer ' + token },
    });
    if (!res.ok) throw new Error('admin/products ' + res.status + ' page=' + page);
    const body = await res.json();
    for (const p of body.content) byName.set(p.name, p);
    if (body.last || body.content.length === 0) break;
  }
  return byName;
}

const norm = (s) => s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();

/**
 * Псевдонимы: как продукт называется в тексте рецепта → как он записан в каталоге.
 * Каталог ведётся по-разному («Соль поваренная пищевая», «Масло сливочное»),
 * и рецепты не должны зависеть от этих формулировок.
 */
const ALIASES = {
  'Соль поваренная': 'Соль поваренная пищевая',
  'Масло сливочное 82%': 'Масло сливочное',
  'Хлопья овсяные быстрые': 'Овсяные хлопья',
  'Овсянка': 'Овсяные хлопья',
  'Молоко 2,5%': 'Молоко ультрапастеризованное 2,5% 1 л',
  'Молоко 3,2%': 'Молоко ультрапастеризованное 2,5% 1 л',
  'Мука пшеничная в/с': 'Мука пшеничная',
  'Майонез': 'Майонез «Провансаль» 200 г',
  'Сода пищевая': 'Сода пищевая 500 г',
  'Имбирь молотый': 'Имбирь сушёный молотый',
  'Грибы белые сушёные': 'Грибы сушёные',
  'Горошек зелёный консервированный': 'Горошек зелёный консервированный 400 г',
  'Чернослив копчёный': 'Чернослив',
  'Масло оливковое': 'Масло оливковое 250 мл',
  'Масло растительное рафинированное': 'Масло подсолнечное',
  'Соевый соус': 'Соус соевый 100 мл',
  'Соус соевый': 'Соус соевый 100 мл',
  'Батон': 'Батон пшеничный',
  'Белый хлеб (мякиш)': 'Хлеб пшеничный',
  'Яблоко сушёное': 'Яблоки сушёные',
  'Томаты черри': 'Помидоры черри',
  'Томаты в собственном соку': 'Томатная паста',
  'Панировочные сухари': 'Сухари панировочные',
  'Какао-порошок': 'Какао',
  'Апельсин': 'Мандарин',
  'Вермишель тонкая': 'Макароны',
  'Крекеры солёные 150 г': 'Крекер солёный',
  'Хлеб ржаной «Дарницкий» 400 г': 'Хлеб пшеничный',
  'Рис длиннозёрный пропаренный': 'Рис басмати',
  'Морковь сушёная': 'Морковь',
  'Укроп свежий': 'Укроп сушёный',
  'Петрушка свежая': 'Петрушка сушёная',
  'Мёд': 'Мёд пчелиный натуральный',
  'Огурец тепличный': 'Огурцы тепличные',
  'Разрыхлитель теста': 'Разрыхлитель теста 10 г',
};

/** Ищет продукт по имени: псевдоним, точное, затем без регистра. */
function pick(catalog, rawName, where) {
  const name = ALIASES[rawName] || rawName;
  const exact = catalog.get(name);
  if (exact) return exact;
  const lower = new Map([...catalog.keys()].map((k) => [norm(k), catalog.get(k)]));
  const ci = lower.get(norm(name));
  if (ci) return ci;
  throw new Error(where + ': нет продукта «' + name + '» в справочнике');
}

/** Соотношение «количество по единице продукта» для реалистичной порции. */
function amountFor(product, grams) {
  switch (product.unit) {
    case 'KG':
    case 'L':
      // 3 знака: 150 г — это 0,15 кг, а не 0,1 или 0,2.
      return Math.round((grams / 1000) * 1000) / 1000;
    case 'PCS':
    case 'PACK': {
      const w = Number(product.pieceWeightG);
      if (!(w > 0)) throw new Error('продукт «' + product.name + '» без pieceWeightG');
      return Math.max(1, Math.round(grams / w));
    }
    default:
      throw new Error('неизвестная единица ' + product.unit);
  }
}
function sentences(text) {
  return text.split('\n').filter((l) => /^\d+\./.test(l.trim())).length;
}

function validate(recipe, catalog) {
  const problems = [];
  if (!recipe.name || recipe.name.length > 255) problems.push('имя пустое или длинно');
  if (!['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'].includes(recipe.mealType)) problems.push('mealType');
  if (!(recipe.category && recipe.category.length <= 40)) problems.push('category');
  if (!(recipe.baseServings >= 1 && recipe.baseServings <= 4)) problems.push('baseServings');
  if (!(Number.isInteger(recipe.cookMinutes) && recipe.cookMinutes >= 0)) problems.push('cookMinutes');
  if (!(recipe.ingredients.length >= 3 && recipe.ingredients.length <= 8)) problems.push('ingredients 3–8');
  const steps = sentences(recipe.instructions);
  if (steps < 3 || steps > 6) problems.push('шагов ' + steps + ' (нужно 3–6)');
  if (recipe.instructions.length < 400 || recipe.instructions.length > 1500) {
    problems.push('инструкция ' + recipe.instructions.length + ' симв. (400–1500)');
  }
  if (catalog) {
    for (const [name] of recipe.ingredients) {
      try { pick(catalog, name, recipe.name); } catch (e) { problems.push(e.message); }
    }
  }
  return problems;
}

async function main() {
  if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) {
    throw new Error('нужны ADMIN_EMAIL и ADMIN_PASSWORD в окружении');
  }
  const recipes = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  const token = await login();
  const auth = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };

  // 1. Каталог — единственный источник ingredientId.
  const catalog = await fetchCatalog(token);
  console.log('справочник: ' + catalog.size + ' продуктов');

  // 2. Локальная проверка данных до отправки (имена продуктов проверяются по каталогу).
  const invalid = [];
  for (const r of recipes) {
    const p = validate(r, catalog);
    if (p.length) invalid.push(r.name + ': ' + p.join('; '));
  }
  if (invalid.length) {
    console.error('ДАННЫЕ НЕ ПРОШЛИ ПРОВЕРКУ:\n' + invalid.join('\n'));
    process.exit(1);
  }
  console.log('данные валидны: ' + recipes.length + ' рецептов');

  // 3. Удаляем свои прошлые прогоны, чтобы повторный запуск не плодил дубли.
  const before = await (await fetch(base + '/recipes', { headers: auth })).json();
  const own = before.filter((r) => r.source == null && recipes.some((d) => d.name === r.name));
  for (const r of own) {
    if (dryRun) { console.log('[dry-run] удалил бы #' + r.id + ' ' + r.name); continue; }
    const del = await fetch(base + '/admin/recipes/' + r.id, { method: 'DELETE', headers: auth });
    if (!del.ok) throw new Error('delete ' + r.id + ' -> ' + del.status);
  }
  console.log('своих прошлых рецептов удалено: ' + own.length);

  // 4. Создание.
  const created = [];
  const failed = [];
  for (const r of recipes.slice(0, LIMIT)) {
    const body = {
      name: r.name,
      mealType: r.mealType,
      category: r.category,
      cookMinutes: r.cookMinutes,
      baseServings: r.baseServings,
      description: r.description,
      instructions: r.instructions,
      ingredients: r.ingredients.map(([name, grams]) => {
        const product = pick(catalog, name, r.name);
        return { ingredientId: Number(product.id), amount: amountFor(product, grams) };
      }),
    };
    if (dryRun) { created.push({ id: null, name: r.name }); continue; }
    const res = await fetch(base + '/admin/recipes', { method: 'POST', headers: auth, body: JSON.stringify(body) });
    if (res.status !== 201) {
      failed.push(r.name + ': HTTP ' + res.status + ' ' + (await res.text()).slice(0, 300));
      continue;
    }
    const saved = await res.json();
    created.push({ id: saved.id, name: saved.name });
  }
  console.log('создано: ' + created.length + ', ошибок: ' + failed.length);
  if (failed.length) console.error(failed.join('\n'));

  // 5. Проверка итога.
  if (!dryRun) {
    const after = await (await fetch(base + '/recipes', { headers: auth })).json();
    const byName = new Map();
    for (const r of after) byName.set(r.name, (byName.get(r.name) || 0) + 1);
    const dups = [...byName.entries()].filter(([, n]) => n > 1);
    const mine = after.filter((r) => recipes.some((d) => d.name === r.name));
    const withoutInstructions = mine.filter((r) => !r.instructions || r.instructions.length <= 200);
    console.log(JSON.stringify({
      totalBefore: before.length,
      totalAfter: after.length,
      homeRecipes: mine.length,
      withLongInstructions: mine.length - withoutInstructions.length,
      duplicatesByName: dups.map(([n, c]) => n + ' ×' + c),
      withoutInstructions: withoutInstructions.map((r) => r.name),
    }, null, 2));
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });