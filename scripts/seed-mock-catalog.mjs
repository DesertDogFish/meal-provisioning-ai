/**
 * k1688: демо-каталог под макет «Ладога 2026».
 *
 * Гейт паритета сравнивает макет с приложением, а в каталоге нет демо-продуктов и
 * демо-рецептов макета — фикстура (`scripts/fixture-from-mock.mjs`) оставалась без блюд
 * и ручных позиций, и гейт показывал пропуски по данным, а не по вёрстке.
 * Владелец решил: данные создать (правило «нельзя сравнивать форму с данными и форму
 * без данных»). Этот скрипт создаёт ровно те имена, что в `SHOP`/`DAYS` макета.
 *
 *   node scripts/seed-mock-catalog.mjs             # создать недостающее, существующее переиспользовать
 *   node scripts/seed-mock-catalog.mjs --print     # только показать, что будет создано
 *
 * Идемпотентно: продукт/рецепт с таким именем не дублируется (печатается «есть»),
 * цена добавляется только если у продукта цен нет. Имена — точно как в макете
 * (префиксов нет, иначе гейт не сопоставит), пометка «демо» — в `description`.
 * Категории/единицы — из макета: кг/л/шт/уп → KG/L/PCS/PACK.
 */

import fs from 'node:fs';
import path from 'node:path';

const API = process.env.PARITY_API || 'http://localhost:8080/api/v1';
const EMAIL = process.env.PARITY_EMAIL || 'review@provision.app';
const PASSWORD = process.env.PARITY_PASSWORD || 'review12345';
const MOCK = path.join(process.cwd(), 'provisions/design-lab/trip-web.html');
const MARK = 'Демо-каталог k1688 (фикстура паритета «Ладога 2026»): данные для сверки с макетом, не для реальных походов.';

const PRINT_ONLY = process.argv.includes('--print');
const UNIT = { кг: 'KG', л: 'L', шт: 'PCS', уп: 'PACK' };
/** Вес штуки для PCS/PACK: правило product-nomenclature п.1 требует > 0 (бэкфилл V67). */
const PIECE_WEIGHT = { 'батон нарезной': 400, 'газ в баллоне': 350, 'салфетки': 100 };

/** Достаёт `var X=[...];` из мока (тот же разбор, что у фикстуры). */
function extractArray(html, name) {
  const start = html.indexOf(`var ${name}=[`);
  if (start < 0) return null;
  const i = html.indexOf('[', start);
  let depth = 0;
  for (let j = i; j < html.length; j += 1) {
    const ch = html[j];
    if (ch === '[') depth += 1;
    else if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        try {
          return new Function(`return (${html.slice(i, j + 1)});`)();
        } catch (e) {
          console.error(`не удалось разобрать ${name}: ${e.message}`);
          return null;
        }
      }
    }
  }
  return null;
}

const norm = (s) => String(s ?? '')
  .toLowerCase()
  .replace(/ё/g, 'е')
  .replace(/[«»„“”"']/g, '')
  .replace(/[‐‑‒–—―]/g, '-')
  .replace(/\s+/g, ' ')
  .trim();

/**
 * Демо-рецепты: имена — точно из `DAYS` макета (7 уникальных имён на 9 блюд),
 * состав — только из продуктов `SHOP` (других в демо-каталоге нет), на 1 порцию.
 *
 * Количества посчитаны так, чтобы ЗАКУПКА СОВПАЛА С МАКЕТОМ БЕЗ ПРАВОК:
 * вклад блюда = amount × люди дня (день 1 — 4, день 2 — 4, день 3 — 3), сумма по всем
 * блюдам с продуктом равна `a` из `SHOP`. Это важно: `amount-overrides` меняют не только
 * число, но и состояние строки (в «Составе» появляется «Сбросить к расчёту»), и гейт
 * сравнивал бы разные состояния (skills/design-parity.md §12).
 */
const RECIPES = [
  {
    // 0.2 × (день1:4 + день3:3) + 0.1 × день2:4 = 1.4 + 0.4 = 1.8 ✔
    name: 'Овсянка с сухофруктами', mealType: 'BREAKFAST', category: 'Завтраки', cookMinutes: 10,
    ingredients: [
      ['Овсяные хлопья Геркулес', 0.2],
      ['Молоко сухое', 0.04],
      ['Вода питьевая', 0.2],
    ],
  },
  {
    // 0.225 × 4 = 0.9 ✔; тушёнка 0.1 × 4 = 0.4
    name: 'Гречка с тушёнкой', mealType: 'LUNCH', category: 'ВТОРОЕ', cookMinutes: 25,
    ingredients: [
      ['Крупа гречневая', 0.225],
      ['Тушёнка говяжья', 0.1],
      ['Вода питьевая', 0.5],
    ],
  },
  {
    // тушёнка 0.1 × (4 + 3) = 0.7; вода 0.4 × 7 = 2.8
    name: 'Суп борщ походный', mealType: 'DINNER', category: 'СУПЫ', cookMinutes: 20,
    ingredients: [
      ['Тушёнка говяжья', 0.1],
      ['Вода питьевая', 0.4],
    ],
  },
  {
    // хлопья 0.1 × 4 = 0.4; молоко 0.05 × 4 = 0.2; сахар 0.05 × 4 = 0.2
    name: 'Сырники замороженные', mealType: 'BREAKFAST', category: 'ВТОРОЕ', cookMinutes: 15,
    ingredients: [
      ['Овсяные хлопья Геркулес', 0.1],
      ['Молоко сухое', 0.05],
      ['Сахар-песок', 0.05],
    ],
  },
  {
    // рис 0.2 × 4 = 0.8 ✔
    name: 'Рис с курицей', mealType: 'LUNCH', category: 'ВТОРОЕ', cookMinutes: 25,
    ingredients: [
      ['Рис шлифованный', 0.2],
      ['Вода питьевая', 0.45],
    ],
  },
  {
    // тушёнка 0.025 × 4 = 0.1; сахар 0.05 × 4 = 0.2
    name: 'Макароны с тушёнкой', mealType: 'DINNER', category: 'ВТОРОЕ', cookMinutes: 20,
    ingredients: [
      ['Тушёнка говяжья', 0.025],
      ['Вода питьевая', 1],
      ['Сахар-песок', 0.05],
    ],
  },
  {
    // в SHOP макета нет орехов/сухофруктов — состав только из его же продуктов:
    // сахар 0.025 × 4 = 0.1; молоко 0.03 × 4 = 0.12
    name: 'Орехи и сухофрукты', mealType: 'SNACK', category: 'ПЕРЕКУСЫ', cookMinutes: 0,
    ingredients: [
      ['Сахар-песок', 0.025],
      ['Молоко сухое', 0.03],
    ],
  },
];

/* ----------------------------------------------------------------- API */

async function login() {
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!r.ok) throw new Error(`логин ${EMAIL}: ${r.status}`);
  const j = await r.json();
  const token = j.accessToken || j.token;
  if (!token) throw new Error('логин: ответ без токена');
  return token;
}

function client(token) {
  const call = async (method, url, body) => {
    const r = await fetch(API + url, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await r.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* не json */ }
    return { status: r.status, json, text };
  };

  /** Массив или постраничный объект `{content, totalPages, …}` → плоский список. */
  const getAll = async (url) => {
    const first = await call('GET', url);
    if (Array.isArray(first.json)) return first.json;
    const page = first.json;
    if (!page || !Array.isArray(page.content)) return [];
    const out = [...page.content];
    const sep = url.includes('?') ? '&' : '?';
    for (let p = 1; p < Number(page.totalPages ?? 1); p += 1) {
      const next = await call('GET', `${url}${sep}page=${p}`);
      if (!Array.isArray(next.json?.content) || !next.json.content.length) break;
      out.push(...next.json.content);
    }
    return out;
  };

  return { call, getAll };
}

const width = (s) => [...String(s)].length;
function table(head, rows) {
  const widths = head.map((h, i) => Math.max(width(h), ...rows.map((r) => width(r[i] ?? ''))));
  const line = (cells) => cells.map((c, i) => String(c ?? '').padEnd(widths[i])).join('  ').replace(/\s+$/, '');
  console.log(line(head));
  console.log(widths.map((w) => '─'.repeat(w)).join('  '));
  for (const r of rows) console.log(line(r));
}

const round2 = (n) => Math.round(n * 100) / 100;

/* --------------------------------------------------------------- прогон */

async function main() {
  const html = fs.readFileSync(MOCK, 'utf8');
  const SHOP = extractArray(html, 'SHOP') || [];
  const DAYS = extractArray(html, 'DAYS') || [];
  const mealCount = DAYS.reduce((n, d) => n + (d.meals?.length || 0), 0);
  console.log(`макет ${path.basename(MOCK)}: продуктов ${SHOP.length}, блюд ${mealCount} (уникальных имён рецептов ${RECIPES.length})`);

  if (PRINT_ONLY) {
    table(['продукт', 'ед.', 'категория', 'цена за ед.'],
      SHOP.map((s) => [s.n, s.u, s.c, `${round2((s.est ?? 0) / (s.a || 1))} ₽`]));
    console.log('');
    table(['рецепт', 'тип', 'категория', 'состав'],
      RECIPES.map((r) => [r.name, r.mealType, r.category, r.ingredients.map(([n, a]) => `${n} ${a}`).join(', ')]));
    return;
  }

  const token = await login();
  const api = client(token);

  // категории продуктов — по именам из макета (создавать категории нечем и не нужно)
  const categories = await api.getAll('/product-categories');
  const catByName = new Map(categories.map((c) => [norm(c.name), c]));

  // продукты: имена точно из SHOP
  let products = await api.getAll('/admin/products?size=200');
  const byName = new Map(products.map((p) => [norm(p.name), p]));
  const productRows = [];
  let productsCreated = 0;
  let pricesAdded = 0;
  const mismatched = [];
  for (const s of SHOP) {
    const unit = UNIT[s.u] || 'KG';
    const cat = catByName.get(norm(s.c));
    if (!cat) throw new Error(`нет категории продукта «${s.c}» (макет) — создайте её в справочнике`);
    let p = byName.get(norm(s.n));
    let status = 'есть';
    if (p) {
      if (p.unit !== unit) {
        mismatched.push([s.n, `${s.u}/${unit}`, `${p.unit}`]);
      }
    } else {
      const piece = unit === 'PCS' || unit === 'PACK';
      const pieceWeightG = piece ? PIECE_WEIGHT[norm(s.n)] : null;
      if (piece && !pieceWeightG) throw new Error(`нет веса штуки для «${s.n}» (${unit}) — добавьте в PIECE_WEIGHT`);
      const body = {
        name: s.n,
        categoryId: Number(cat.id),
        unit,
        packSize: null,
        roundToPacks: false,
        kcalPer100g: null,
        pieceWeightG,
        description: MARK,
      };
      const r = await api.call('POST', '/admin/products', body);
      if (r.status >= 300) throw new Error(`POST /admin/products «${s.n}»: ${r.status} ${r.text.slice(0, 200)}`);
      p = r.json;
      byName.set(norm(s.n), p);
      productsCreated += 1;
      status = 'создан';
    }
    // цена: из `est` макета за количество `a` → за единицу. Своих цен не перебиваем.
    const existingPrices = await api.call('GET', `/admin/ingredient-prices/ingredient/${p.id}`);
    if (Array.isArray(existingPrices.json) && existingPrices.json.length === 0) {
      const pricePerUnit = round2((Number(s.est) || 0) / (Number(s.a) || 1));
      const r = await api.call('POST', '/admin/ingredient-prices', {
        ingredientId: Number(p.id),
        pricePerUnit,
        effectiveFrom: new Date().toISOString().slice(0, 10),
        currency: 'RUB',
      });
      if (r.status < 300) pricesAdded += 1;
      else console.warn(`  цена не добавлена: «${s.n}» → ${r.status} ${r.text.slice(0, 120)}`);
    }
    productRows.push([s.n, `${s.u}→${unit}`, cat.name, status, String(p.id)]);
  }
  table(['продукт (макет)', 'ед.', 'категория', 'статус', 'id'], productRows);
  console.log(`продуктов: создано ${productsCreated}, переиспользовано ${SHOP.length - productsCreated}, цен добавлено ${pricesAdded}`);

  // рецепты: имена точно из DAYS; существующий демо-рецепт приводим к целевому составу
  // (иначе после правки таблицы количеств в каталоге остался бы старый состав).
  const recipes = await api.getAll('/recipes');
  const recipeByName = new Map(recipes.map((r) => [norm(r.name), r]));
  const prodByName = new Map(
    (await api.getAll('/admin/products?size=200')).map((p) => [norm(p.name), p]),
  );
  const recipeRows = [];
  let recipesCreated = 0;
  let recipesUpdated = 0;
  for (const r of RECIPES) {
    const ingredients = r.ingredients.map(([name, amount]) => {
      const p = prodByName.get(norm(name));
      if (!p) throw new Error(`рецепт «${r.name}»: нет продукта «${name}» в каталоге`);
      return { ingredientId: Number(p.id), amount };
    });
    const body = {
      name: r.name,
      mealType: r.mealType,
      category: r.category,
      cookMinutes: r.cookMinutes,
      baseServings: 1,
      caloriesPerServing: null,
      description: MARK,
      instructions: '1. Подготовьте продукты.\n2. Приготовьте на костре.\n3. Разложите по порциям.',
      ingredients,
    };
    const exists = recipeByName.get(norm(r.name));
    if (exists) {
      const current = (await api.call('GET', `/recipes/${exists.id}`)).json;
      const currentMap = new Map((current?.ingredients || []).map((ri) => [String(ri.ingredientId), Number(ri.amount)]));
      const same = currentMap.size === ingredients.length
        && ingredients.every((ri) => Math.abs((currentMap.get(String(ri.ingredientId)) ?? -1) - ri.amount) < 1e-9);
      if (same) {
        recipeRows.push([r.name, 'есть', String(exists.id), currentMap.size]);
        continue;
      }
      const res = await api.call('PUT', `/admin/recipes/${exists.id}`, body);
      if (res.status >= 300) throw new Error(`PUT /admin/recipes «${r.name}»: ${res.status} ${res.text.slice(0, 200)}`);
      recipeRows.push([r.name, 'обновлён', String(exists.id), ingredients.length]);
      recipesUpdated += 1;
      continue;
    }
    const res = await api.call('POST', '/admin/recipes', body);
    if (res.status >= 300) throw new Error(`POST /admin/recipes «${r.name}»: ${res.status} ${res.text.slice(0, 200)}`);
    recipeRows.push([r.name, 'создан', String(res.json.id), ingredients.length]);
    recipesCreated += 1;
  }
  table(['рецепт (макет)', 'статус', 'id', 'продуктов'], recipeRows);
  console.log(`рецептов: создано ${recipesCreated}, обновлено ${recipesUpdated}, `
    + `переиспользовано ${RECIPES.length - recipesCreated - recipesUpdated}`
    + ` (на ${mealCount} блюд макета — 7 уникальных имён, два блюда повторяются)`);

  if (mismatched.length) {
    console.log('\nвнимание: имя есть, но единица не как в макете — подмену не делаем:');
    table(['продукт', 'макет', 'каталог'], mismatched);
  }
  console.log('\nдальше: node scripts/fixture-from-mock.mjs && node scripts/parity/full-diff.mjs --screen m-trip-menu');
}

main().catch((e) => {
  console.error('демо-каталог не создан:', e.message);
  process.exit(2);
});
