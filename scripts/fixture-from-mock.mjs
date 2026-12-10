/**
 * Фикстура «как в макете»: создаёт поход, данные которого повторяют демо-данные
 * `provisions/design-lab/trip-web.html` (дни, блюда, продукты, количества, отметки «куплено»,
 * ручные позиции). Нужна, чтобы гейт паритета и ревьюеры сравнивали ОДИНАКОВЫЕ данные,
 * а не макет с демо-поездкой против живого похода с другими числами.
 *
 *   node scripts/fixture-from-mock.mjs            # создать/пересоздать фикстуру
 *   node scripts/fixture-from-mock.mjs --print    # только показать, что распознано из макета
 *
 * Печатает id похода: его можно прибить в гейте — `node scripts/parity/full-diff.mjs --screen m-trip-menu --trip <id>`.
 * Походы владельца не трогает: создаёт свой и работает только с ним.
 */

import fs from 'node:fs';
import path from 'node:path';

const API = process.env.PARITY_API || 'http://localhost:8080/api/v1';
const EMAIL = process.env.PARITY_EMAIL || 'review@provision.app';
const PASSWORD = process.env.PARITY_PASSWORD || 'review12345';
const MOCK = path.join(process.cwd(), 'provisions/design-lab/trip-web.html');
const NAME = 'MOCK PARITY — Ладога 2026';

const PRINT_ONLY = process.argv.includes('--print');

/** Достаёт `var X=[...];` из мока и вычисляет как данные. */
function extractArray(html, name) {
  const start = html.indexOf(`var ${name}=[`);
  if (start < 0) return null;
  let i = html.indexOf('[', start);
  let depth = 0;
  for (let j = i; j < html.length; j += 1) {
    const ch = html[j];
    if (ch === '[') depth += 1;
    else if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        const src = html.slice(i, j + 1);
        try {
          // eslint-disable-next-line no-new-func
          return new Function(`return (${src});`)();
        } catch (e) {
          console.error(`не удалось разобрать ${name}:`, e.message);
          return null;
        }
      }
    }
  }
  return null;
}

async function token() {
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!r.ok) throw new Error(`логин: ${r.status}`);
  const j = await r.json();
  return j.accessToken || j.token;
}

const MEAL_TYPE = {
  Завтрак: 'BREAKFAST',
  Обед: 'LUNCH',
  Ужин: 'DINNER',
  Перекус: 'SNACK',
};

async function main() {
  const html = fs.readFileSync(MOCK, 'utf8');
  const DAYS = extractArray(html, 'DAYS') || [];
  const SHOP = extractArray(html, 'SHOP') || [];
  const MANUAL = extractArray(html, 'MANUAL') || [];
  console.log(`макет: дней ${DAYS.length}, блюд ${DAYS.reduce((n, d) => n + (d.meals?.length || 0), 0)}, продуктов ${SHOP.length}, ручных ${MANUAL.length}`);
  if (!DAYS.length) throw new Error('в макете не найдены DAYS');
  if (PRINT_ONLY) {
    console.log(JSON.stringify({ DAYS, SHOP, MANUAL }, null, 2).slice(0, 2000));
    return;
  }

  const t = await token();
  const H = { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' };
  const call = async (method, url, body) => {
    const r = await fetch(API + url, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* не json */ }
    return { status: r.status, json, text };
  };

  // 1) поход
  const created = await call('POST', '/trips', {
    name: NAME,
    startDate: '2026-05-01',
    endDate: '2026-05-04',
    defaultPeople: 4,
    notes: 'Фикстура паритета: данные повторяют provisions/design-lab/trip-web.html',
  });
  if (created.status >= 300) throw new Error(`POST /trips: ${created.status} ${created.text}`);
  const tripId = created.json.id;
  console.log('поход создан:', tripId);

  const trip = (await call('GET', `/trips/${tripId}`)).json;
  const dayIds = (trip.days || []).map((d) => d.id);
  if (dayIds.length < DAYS.length) console.warn(`дней в походе ${dayIds.length}, в макете ${DAYS.length}`);

  // 2) люди по дням
  for (let i = 0; i < Math.min(dayIds.length, DAYS.length); i += 1) {
    await call('PUT', `/trips/${tripId}/days/${dayIds[i]}`, { peopleOverride: DAYS[i].people ?? null });
  }

  // 3) блюда: рецепт ищем по имени
  let mealsCreated = 0;
  const recipes = new Map();
  for (let i = 0; i < Math.min(dayIds.length, DAYS.length); i += 1) {
    const meals = DAYS[i].meals || [];
    for (const m of meals) {
      let recipe = recipes.get(m.recipe);
      if (recipe === undefined) {
        const found = await call('GET', `/recipes?search=${encodeURIComponent(m.recipe)}`);
        const list = Array.isArray(found.json) ? found.json : found.json?.content || [];
        const exact = list.find((r) => (r.name || '').toLowerCase() === m.recipe.toLowerCase());
        recipe = exact ? exact.id : null;
        recipes.set(m.recipe, recipe);
      }
      if (!recipe) {
        console.warn('рецепт не найден:', m.recipe);
        continue;
      }
      const r = await call('POST', `/trips/${tripId}/days/${dayIds[i]}/meals`, {
        recipeId: recipe,
        mealType: MEAL_TYPE[m.type] || 'BREAKFAST',
        peopleOverride: null,
      });
      if (r.status < 300) mealsCreated += 1;
      else console.warn('блюдо не создано:', m.recipe, r.status);
    }
  }
  console.log('блюд создано:', mealsCreated);

  // 4) количества и отметки «куплено» — по названиям из закупки
  const summary = await call('GET', `/trips/${tripId}/summary/shopping`);
  const items = summary.json?.items || [];
  const byName = new Map(items.map((i) => [String(i.ingredientName).toLowerCase(), i]));
  let overrides = 0;
  const boughtIds = [];
  for (const s of SHOP) {
    const item = byName.get(String(s.n).toLowerCase());
    if (!item) {
      console.warn('в закупке нет продукта:', s.n);
      continue;
    }
    if (typeof s.a === 'number' && Number(item.totalAmount) !== s.a) {
      const r = await call('PUT', `/trips/${tripId}/amount-overrides/${item.ingredientId}`, { amount: s.a });
      if (r.status < 300) overrides += 1;
    }
    if (s.bought) boughtIds.push({ ingredientId: String(item.ingredientId), neededStamp: item.neededStamp ?? null });
  }
  console.log('правок количества:', overrides);
  if (boughtIds.length) {
    const b = await call('PUT', `/trips/${tripId}/checklist-bought`, { items: boughtIds });
    console.log('отметок «куплено»:', b.status < 300 ? boughtIds.length : `ошибка ${b.status}`);
  }

  // 5) ручные позиции
  let manual = 0;
  const products = (await call('GET', '/products')).json || [];
  const productByName = new Map(products.map((p) => [String(p.name).toLowerCase(), p]));
  for (const m of MANUAL) {
    const p = productByName.get(String(m.n).toLowerCase());
    if (!p) {
      console.warn('продукт для ручной позиции не найден:', m.n);
      continue;
    }
    const dayMatch = String(m.place || '').match(/День (\d+)/);
    const body = {
      ingredientId: p.ingredientId ?? p.id,
      amount: m.amt,
      dayId: dayMatch ? dayIds[Number(dayMatch[1]) - 1] || null : null,
      note: m.u ? `ед. ${m.u}` : null,
    };
    const r = await call('POST', `/trips/${tripId}/manual-items`, body);
    if (r.status < 300) manual += 1;
    else console.warn('ручная позиция не создана:', m.n, r.status, r.text.slice(0, 120));
  }
  console.log('ручных позиций:', manual);

  console.log('\nфикстура готова. Поход id =', tripId);
  console.log('гейт с прибитой фикстурой: node scripts/parity/full-diff.mjs --screen m-trip-menu --trip', tripId);
}

main().catch((e) => {
  console.error('фикстура не создана:', e.message);
  process.exit(2);
});
