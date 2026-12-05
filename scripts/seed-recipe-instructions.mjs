#!/usr/bin/env node
/**
 * Задача recipe-instructions-seed: тексты приготовления для старых блюд каталога.
 *
 * Режимы:
 *   node scripts/seed-recipe-instructions.mjs inspect   — сколько блюд без текста
 *   node scripts/seed-recipe-instructions.mjs generate  — собрать scripts/data/recipe-instructions.json
 *   node scripts/seed-recipe-instructions.mjs push      — отправить тексты в backend (PUT /admin/recipes/{id})
 *
 * Зависимостей нет: встроенный fetch (node 18+) и node:fs. Пароль админа берётся
 * из env ADMIN_PASSWORD и никуда не пишется — ни в файл, ни в лог.
 *
 * Текст строится по НАЗВАНИЮ и СОСТАВУ блюда: семейство (каша, суп, сублимат,
 * напиток, перекус …) выбирается по названию, подробности — из ingredients.
 * Общего шаблона «сварите, посолите» нет: у каждого семейства свой сборщик.
 *
 * PUT /admin/recipes/{id} принимает полное тело RecipeRequest, поэтому
 * существующие поля (name, mealType, category, cookMinutes, baseServings,
 * description, ingredients) отправляются обратно без изменений: блюдо меняет
 * только instructions. Это же означает, что push повторяемый (идемпотентный).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { cupForms } from './data/lib/recipe-format.mjs';
import { averageLength, buildAll } from './data/lib/recipe-build.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_FILE = join(__dirname, 'data', 'recipe-instructions.json');
const BASE_URL = process.env.PROVISION_API_URL || 'http://127.0.0.1:18080';
const API = BASE_URL + '/api/v1';

/** Логин админа. Пароль — только из окружения. */
async function login() {
  const email = process.env.ADMIN_EMAIL || 'admin@provision.app';
  const password = process.env.ADMIN_PASSWORD;
  if (!password) throw new Error('ADMIN_PASSWORD не задан в окружении');
  const res = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error('login failed: ' + res.status + ' ' + (await res.text()).slice(0, 200));
  const body = await res.json();
  if (!body.accessToken) throw new Error('login response без accessToken');
  return body.accessToken;
}

async function getRecipes(token) {
  const res = await fetch(API + '/recipes', { headers: { Authorization: 'Bearer ' + token } });
  if (!res.ok) throw new Error('GET /recipes: ' + res.status);
  const list = await res.json();
  if (!Array.isArray(list)) throw new Error('GET /recipes вернул не массив');
  return list;
}

function isEmptyInstructions(r) {
  return !(r.instructions || '').trim();
}

/** Тело PUT: поля как в GET, меняется ТОЛЬКО instructions — description и прочее не трогаем. */
function toPutBody(r, text) {
  return {
    name: r.name,
    mealType: r.mealType,
    category: r.category ?? null,
    cookMinutes: r.cookMinutes ?? null,
    baseServings: r.baseServings,
    caloriesPerServing: r.caloriesPerServing ?? null,
    description: r.description ?? null,
    instructions: text.instructions,
    ingredients: (r.ingredients || []).map((i) => ({ ingredientId: Number(i.ingredientId), amount: i.amount })),
  };
}

async function push(token, items) {
  let ok = 0;
  const failed = [];
  for (const item of items) {
    const res = await fetch(API + '/admin/recipes/' + item.id, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(item.body),
    });
    if (res.ok) ok += 1;
    else failed.push({ id: item.id, name: item.name, status: res.status, detail: (await res.text()).slice(0, 200) });
    if (item.dryRun) break;
  }
  return { ok, failed };
}

async function main() {
  const mode = process.argv[2] || 'inspect';
  const token = mode === 'generate' && !process.env.ADMIN_PASSWORD ? null : await login();
  const recipes = await getRecipes(token || (await login()));
  const empty = recipes.filter(isEmptyInstructions);
  console.log('всего блюд: ' + recipes.length + ', без текста: ' + empty.length);

  if (mode === 'inspect') {
    for (const r of empty) console.log(r.id + '\t' + r.mealType + '\t' + r.category + '\t' + r.name);
    return;
  }

  const built = buildAll(empty);
  const { byFamily, problems } = averageLength(built);
  console.log('семейства: ' + JSON.stringify(byFamily));
  if (problems.length > 0) {
    console.log('вне границ 300–900 символов: ' + problems.length);
    for (const p of problems) console.log('  ' + p.id + ' ' + p.name + ' → ' + p.length);
  }
  if (problems.length > 0 && mode === 'generate') {
    console.error('ТЕКСТЫ НЕ СООТВЕТСТВУЮТ ГРАНИЦАМ — генерация остановлена');
    process.exitCode = 1;
    return;
  }

  if (mode === 'generate') {
    mkdirSync(dirname(DATA_FILE), { recursive: true });
    const payload = built.map((b) => ({ id: b.id, name: b.name, family: b.family, description: b.description, instructions: b.instructions }));
    writeFileSync(DATA_FILE, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    console.log('записано ' + payload.length + ' текстов в ' + DATA_FILE + ' (' + cupForms(payload.length) + ')');
    return;
  }

  if (mode === 'push') {
    const stored = JSON.parse(readFileSync(DATA_FILE, 'utf8'));
    const byId = new Map(stored.map((s) => [String(s.id), s]));
    const items = [];
    for (const r of empty) {
      const text = byId.get(String(r.id));
      if (!text) continue;
      items.push({ id: r.id, name: r.name, body: toPutBody(r, text) });
    }
    console.log('к отправке: ' + items.length);
    const result = await push(token, items);
    console.log('обновлено: ' + result.ok + ', ошибок: ' + result.failed.length);
    for (const f of result.failed) console.log('  FAIL ' + f.id + ' ' + f.name + ' ' + f.status + ' ' + f.detail);
    if (result.failed.length > 0) process.exitCode = 1;
    return;
  }

  throw new Error('неизвестный режим: ' + mode);
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
