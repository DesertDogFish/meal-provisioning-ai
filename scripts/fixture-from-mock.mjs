/**
 * k1688: фикстура «как в макете».
 *
 * Создаёт поход, данные которого повторяют демо-данные `provisions/design-lab/trip2.html`
 * (дни и люди, блюда, количества закупки, отметки «куплено», ручные позиции), и прибивает
 * его id в `scripts/parity/selector-map.json` (`fixtureTrip`) — экраны гейта с `:id`
 * (`m-trip-menu`, `m-trip-sostav`) после этого по умолчанию идут по фикстуре.
 *
 *   node scripts/fixture-from-mock.mjs            # пересоздать фикстуру и прибить id
 *   node scripts/fixture-from-mock.mjs --print    # только показать, что распознано из макета
 *   node scripts/fixture-from-mock.mjs --no-pin   # не трогать selector-map.json
 *
 * Идемпотентность: перед созданием удаляются ВСЕ прошлые походы `MOCK PARITY …`
 * (иначе 40/41 из старых прогонов ломали гейт «первым походом списка»).
 * Походы владельца (1, 2) и полигон 37 не трогаются: имя фикстуры — единственный критерий.
 *
 * Расхождения с макетом печатаются таблицей, а не «молча ок»: строки макета, которых нет
 * в закупке, несовпавшие количества и лишние строки приложения. Ничего не подменяем:
 * рецепт/продукт ищется ТОЛЬКО по точному имени (нормализация: регистр, ё/е, пробелы,
 * кавычки); не найдено — пишем в список не найденных.
 */

import fs from 'node:fs';
import path from 'node:path';

const API = process.env.PARITY_API || 'http://localhost:8080/api/v1';
const EMAIL = process.env.PARITY_EMAIL || 'review@provision.app';
const PASSWORD = process.env.PARITY_PASSWORD || 'review12345';
/**
 * Источник данных — `trip-web.html` (веб-версия «Похода»): в нём есть DAYS, SHOP и MANUAL.
 * `trip2.html` (мобильный экран, его и меряет гейт) содержит те же дни/продукты, но без
 * MANUAL и без отметок «куплено», — данные берём из одного файла, а не смешиваем.
 */
const MOCK = path.join(process.cwd(), 'provisions/design-lab/trip-web.html');
const MAP_FILE = path.join(process.cwd(), 'scripts/parity/selector-map.json');
/** Префикс имени фикстуры: по нему же чистятся прошлые прогоны. */
const PREFIX = 'MOCK PARITY';
const NAME = `${PREFIX} — Ладога 2026`;

const PRINT_ONLY = process.argv.includes('--print');
const NO_PIN = process.argv.includes('--no-pin');

const UNIT_LABEL = { KG: 'кг', L: 'л', PCS: 'шт', PACK: 'уп' };
const MEAL_TYPE = { Завтрак: 'BREAKFAST', Обед: 'LUNCH', Ужин: 'DINNER', Перекус: 'SNACK' };

/* --------------------------------------------------------------- макет */

/** Достаёт `var X=[...];` из мока и вычисляет как данные. */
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

/**
 * Ключ сравнения имён: регистр, ё→е, типографские кавычки/тире, лишние пробелы.
 * Это нормализация записи, а не «похожесть»: сравнение остаётся строгим на равенство.
 */
function norm(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[«»„“”"']/g, '')
    .replace(/[‐‑‒–—―]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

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

  /**
   * Список из эндпоинта, который может быть массивом ( `/recipes`, `/trips` ) или
   * постраничным объектом (`/admin/products` → `{content, totalPages, …}`).
   * Раньше `/products` брали как массив, и ручные позиции падали на `.map` объекта.
   */
  const getAll = async (url) => {
    const first = await call('GET', url);
    if (Array.isArray(first.json)) return first.json;
    const page = first.json;
    if (!page || !Array.isArray(page.content)) return [];
    const out = [...page.content];
    const sep = url.includes('?') ? '&' : '?';
    const totalPages = Number(page.totalPages ?? 1);
    for (let p = 1; p < totalPages; p += 1) {
      const next = await call('GET', `${url}${sep}page=${p}`);
      if (!Array.isArray(next.json?.content) || !next.json.content.length) break;
      out.push(...next.json.content);
    }
    return out;
  };

  return { call, getAll };
}

/* ---------------------------------------------------------------- вывод */

/** Таблица с выравниванием по ширине колонок (учёт многобайтовых символов). */
function table(head, rows) {
  const width = (s) => [...String(s)].length;
  const cols = head.length;
  const widths = Array.from({ length: cols }, (_, i) => Math.max(
    width(head[i]),
    ...rows.map((r) => width(r[i] ?? '')),
  ));
  const line = (cells) => cells
    .map((c, i) => String(c ?? '').padEnd(widths[i] + (i < cols - 1 ? 0 : 0)))
    .join('  ')
    .replace(/\s+$/, '');
  console.log(line(head));
  console.log(widths.map((w) => '─'.repeat(w)).join('  '));
  for (const r of rows) console.log(line(r));
}

const pad = (s, w) => String(s).padEnd(w);

/* ------------------------------------------------------------- этапы */

/** 1) уборка прошлых фикстур: иначе гейт «первым походом» берёт старый поход. */
async function removePrevious(api) {
  const trips = await api.getAll('/trips');
  const old = trips.filter((t) => String(t.name || '').startsWith(PREFIX));
  for (const t of old) {
    const r = await api.call('DELETE', `/trips/${t.id}`);
    if (r.status >= 300) console.warn(`  не удалён прошлый поход ${t.id} («${t.name}»): ${r.status}`);
  }
  return old.map((t) => `${t.id} «${t.name}»`);
}

async function createTrip(api) {
  const created = await api.call('POST', '/trips', {
    name: NAME,
    startDate: '2026-05-01',
    endDate: '2026-05-04',
    defaultPeople: 4,
    notes: 'k1688: фикстура паритета — данные повторяют provisions/design-lab/trip2.html',
  });
  if (created.status >= 300) throw new Error(`POST /trips: ${created.status} ${created.text}`);
  return created.json.id;
}

/** 3) блюда: рецепт ищется ТОЛЬКО по точному имени во всём каталоге. */
async function createMeals(api, tripId, dayIds, days) {
  const catalog = await api.getAll('/recipes');
  const byName = new Map(catalog.map((r) => [norm(r.name), r]));
  let created = 0;
  const missing = new Set();
  for (let i = 0; i < Math.min(dayIds.length, days.length); i += 1) {
    const meals = days[i].meals || [];
    for (let k = 0; k < meals.length; k += 1) {
      const m = meals[k];
      const recipe = byName.get(norm(m.recipe));
      if (!recipe) { missing.add(m.recipe); continue; }
      const r = await api.call('POST', `/trips/${tripId}/days/${dayIds[i]}/meals`, {
        recipeId: Number(recipe.id),
        mealType: MEAL_TYPE[m.type] || 'BREAKFAST',
        peopleOverride: null,
        sortOrder: k,
      });
      if (r.status < 300) created += 1;
      else console.warn(`  блюдо не создано: «${m.recipe}» → ${r.status} ${r.text.slice(0, 120)}`);
    }
  }
  return { created, missing: [...missing], catalogSize: catalog.length };
}

/** Строки закупки по нормализованному имени продукта. */
function shoppingByName(summary) {
  const items = Array.isArray(summary?.items) ? summary.items : [];
  return new Map(items.map((it) => [norm(it.ingredientName), it]));
}

/**
 * Фактическое количество строки с учётом правок `amount-overrides`.
 * Важно: `GET /trips/{id}/summary/shopping` оверрайды НЕ применяет (backend их
 * хранит, но в расчёт закупки не подмешивает) — их накладывает фронт из
 * `GET /trips/{id}/amount-overrides` (`utils/tripDerived.ts`). Поэтому фикстура
 * для сравнения и для штампов «куплено» накладывает их сама, иначе таблица
 * расхождений врала бы на всех строках.
 */
async function effectiveAmounts(api, tripId) {
  const list = (await api.call('GET', `/trips/${tripId}/amount-overrides`)).json;
  return new Map((Array.isArray(list) ? list : []).map((o) => [String(o.ingredientId), Number(o.amount)]));
}

const amountOf = (item, overrides) => (
  overrides.has(String(item.ingredientId)) ? overrides.get(String(item.ingredientId)) : Number(item.totalAmount)
);

/** 5) количества и отметки «куплено» — по названиям продуктов из макета. */
async function applyShopping(api, tripId, shop) {
  let summary = (await api.call('GET', `/trips/${tripId}/summary/shopping`)).json;
  const baseOverrides = await effectiveAmounts(api, tripId);
  let overrides = 0;
  const missing = new Set();
  for (const s of shop) {
    const item = shoppingByName(summary).get(norm(s.n));
    if (!item) { missing.add(s.n); continue; }
    if (typeof s.a !== 'number') continue;
    if (Math.abs(amountOf(item, baseOverrides) - s.a) > 0.001) {
      const r = await api.call('PUT', `/trips/${tripId}/amount-overrides/${item.ingredientId}`, { amount: s.a });
      if (r.status < 300) overrides += 1;
      else console.warn(`  количество не переопределено: «${s.n}» → ${r.status}`);
    }
  }
  // «куплено» ключуется парой {ingredientId, neededStamp}, stamp = потребность × 1000;
  // потребность — уже с оверрайдом (как её видит UI), поэтому читаем оверрайды заново.
  const effective = await effectiveAmounts(api, tripId);
  const byName = shoppingByName(summary);
  const items = [];
  for (const s of shop) {
    if (!s.bought) continue;
    const item = byName.get(norm(s.n));
    if (!item) continue;
    items.push({ ingredientId: Number(item.ingredientId), neededStamp: Math.round(amountOf(item, effective) * 1000) });
  }
  let bought = 0;
  if (items.length) {
    const r = await api.call('PUT', `/trips/${tripId}/checklist-bought`, { items });
    bought = r.status < 300 ? items.length : 0;
    if (r.status >= 300) console.warn(`  отметки «куплено» не сохранены: ${r.status} ${r.text.slice(0, 120)}`);
  }
  return { overrides, bought, missing: [...missing] };
}

/** 6) ручные позиции: продукт тоже только по точному имени. */
async function createManual(api, tripId, dayIds, manual) {
  const products = await api.getAll('/admin/products?size=200');
  const byName = new Map(products.map((p) => [norm(p.name), p]));
  let created = 0;
  const missing = new Set();
  for (const m of manual) {
    const p = byName.get(norm(m.n));
    if (!p) { missing.add(m.n); continue; }
    const dayMatch = String(m.place || '').match(/День (\d+)/);
    const body = {
      dayId: dayMatch ? dayIds[Number(dayMatch[1]) - 1] ?? null : null,
      ingredientId: Number(p.id),
      amount: m.amt,
      note: m.u ? `ед. ${m.u}` : null,
    };
    const r = await api.call('POST', `/trips/${tripId}/manual-items`, body);
    if (r.status < 300) created += 1;
    else console.warn(`  ручная позиция не создана: «${m.n}» → ${r.status} ${r.text.slice(0, 120)}`);
  }
  return { created, missing: [...missing], products: products.length };
}

/** 6) таблица расхождений «макет SHOP → закупка приложения (имя + количество)». */
async function diffTable(api, tripId, shop) {
  const summary = (await api.call('GET', `/trips/${tripId}/summary/shopping`)).json;
  const items = Array.isArray(summary?.items) ? summary.items : [];
  const overrides = await effectiveAmounts(api, tripId);
  const byName = shoppingByName(summary);
  const rows = [];
  let ok = 0;
  let mismatch = 0;
  let absent = 0;
  for (const s of shop) {
    const item = byName.get(norm(s.n));
    if (!item) {
      absent += 1;
      rows.push([s.n, `${s.a} ${s.u}`, '—', 'НЕТ В ЗАКУПКЕ']);
      continue;
    }
    const appUnit = UNIT_LABEL[item.unit] || String(item.unit || '');
    const appAmount = amountOf(item, overrides);
    const same = Math.abs(appAmount - Number(s.a)) <= 0.001;
    if (same) ok += 1; else mismatch += 1;
    rows.push([
      s.n,
      `${s.a} ${s.u}`,
      `${appAmount} ${appUnit}`,
      same ? 'OK' : 'КОЛИЧЕСТВО',
    ]);
  }
  const mockNames = new Set(shop.map((s) => norm(s.n)));
  const extra = items.filter((it) => !mockNames.has(norm(it.ingredientName)));
  table(['продукт (макет)', 'макет', 'приложение', 'статус'], rows);
  if (extra.length) {
    console.log(`\nлишние строки в закупке, которых нет в макете (${extra.length}):`);
    for (const it of extra) {
      console.log(`  + «${it.ingredientName}» — ${amountOf(it, overrides)} ${UNIT_LABEL[it.unit] || it.unit}`);
    }
  }
  return { ok, mismatch, absent, extra: extra.length, rows: rows.length };
}

/** 7) прибить фикстуру в карте гейта: экраны с `:id` по умолчанию идут по ней. */
function pinFixture(tripId) {
  const map = JSON.parse(fs.readFileSync(MAP_FILE, 'utf8'));
  map.fixtureTrip = {
    name: NAME,
    id: String(tripId),
    mock: 'trip2.html',
    updated: new Date().toISOString().slice(0, 10),
  };
  fs.writeFileSync(MAP_FILE, `${JSON.stringify(map, null, 2)}\n`, 'utf8');
}

/* -------------------------------------------------------------- прогон */

async function main() {
  const html = fs.readFileSync(MOCK, 'utf8');
  const DAYS = extractArray(html, 'DAYS') || [];
  const SHOP = extractArray(html, 'SHOP') || [];
  const MANUAL = extractArray(html, 'MANUAL') || [];
  const mealCount = DAYS.reduce((n, d) => n + (d.meals?.length || 0), 0);
  console.log(`макет ${path.basename(MOCK)}: дней ${DAYS.length}, блюд ${mealCount}, продуктов ${SHOP.length}, ручных ${MANUAL.length}`);
  if (!DAYS.length) throw new Error('в макете не найдены DAYS');
  if (PRINT_ONLY) {
    console.log(JSON.stringify({ DAYS, SHOP, MANUAL }, null, 2).slice(0, 2000));
    return;
  }

  const token = await login();
  const api = client(token);

  const removed = await removePrevious(api);
  console.log(`\n1) прошлые фикстуры: ${removed.length ? `удалено ${removed.length} — ${removed.join(', ')}` : 'нет'}`);

  const tripId = await createTrip(api);
  const trip = (await api.call('GET', `/trips/${tripId}`)).json;
  const dayIds = (trip.days || []).map((d) => Number(d.id));
  console.log(`2) поход создан: id ${tripId}, дней ${dayIds.length} (${trip.startDate} … ${trip.endDate})`);
  if (dayIds.length < DAYS.length) console.warn(`   в походе дней ${dayIds.length}, в макете ${DAYS.length}`);

  for (let i = 0; i < Math.min(dayIds.length, DAYS.length); i += 1) {
    await api.call('PUT', `/trips/${tripId}/days/${dayIds[i]}`, { peopleOverride: DAYS[i].people ?? null });
  }
  console.log(`3) люди по дням: ${DAYS.slice(0, dayIds.length).map((d) => d.people).join(' / ')}`);

  const meals = await createMeals(api, tripId, dayIds, DAYS);
  console.log(`4) блюда: создано ${meals.created} из ${mealCount} (каталог рецептов: ${meals.catalogSize})`);
  if (meals.missing.length) {
    console.log(`   рецептов нет в каталоге — ${meals.missing.length}; подмену не делаем:`);
    for (const n of meals.missing) console.log(`   ✘ «${n}»`);
  }

  // ручные позиции — до количеств: их строки тоже должны быть в закупке, когда
  // считаем оверрайды и печатаем «нет в закупке» (иначе Газ/Салфетки выглядят пропажей).
  const manual = await createManual(api, tripId, dayIds, MANUAL);
  console.log(`5) ручные позиции: ${manual.created} из ${MANUAL.length} (продуктов в каталоге: ${manual.products})`);
  if (manual.missing.length) {
    console.log(`   продуктов нет в каталоге — ${manual.missing.length}; подмену не делаем:`);
    for (const n of manual.missing) console.log(`   ✘ «${n}»`);
  }

  const shop = await applyShopping(api, tripId, SHOP);
  console.log(`6) закупка: правок количества ${shop.overrides}, отметок «куплено» ${shop.bought}`);
  if (shop.missing.length) {
    console.log(`   строк макета нет в закупке (нужны блюда/продукты) — ${shop.missing.length}: ${shop.missing.join(', ')}`);
  }

  console.log('\n7) расхождения с макетом (макет SHOP → GET /trips/:id/summary/shopping):');
  const diff = await diffTable(api, tripId, SHOP);

  if (!NO_PIN) {
    pinFixture(tripId);
    console.log(`\nфикстура прибита: scripts/parity/selector-map.json → fixtureTrip = { id: ${tripId}, name: «${NAME}» }`);
  }

  console.log(`\nитог: поход ${tripId}; блюд ${meals.created}/${mealCount}, правок ${shop.overrides}, `
    + `отметок ${shop.bought}, ручных ${manual.created}/${MANUAL.length}; `
    + `закупка: совпало ${diff.ok}, количество ${diff.mismatch}, нет в закупке ${diff.absent}, лишних ${diff.extra}`);
  console.log(`гейт по фикстуре по умолчанию: node scripts/parity/full-diff.mjs --screen m-trip-menu`);
  console.log(`гейт по конкретному id:         node scripts/parity/full-diff.mjs --screen m-trip-menu --trip ${tripId}`);
  if (diff.absent || diff.mismatch || meals.missing.length || manual.missing.length) {
    console.log('\nвнимание: данные макета воспроизведены не полностью (см. списки выше) — '
      + 'это расхождение каталога, а не скрипта: подмену первым попавшимся рецептом/продуктом не делаем.');
  }
}

main().catch((e) => {
  console.error('фикстура не создана:', e.message);
  process.exit(2);
});
