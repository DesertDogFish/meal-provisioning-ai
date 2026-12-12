/**
 * Полигон агентов: привести тестовый поход к эталону и проверить это числами.
 *
 * Зачем: перед каждой интерактивной проверкой и после неё нужно одинаковое исходное
 * состояние. Ручной сброс (удалить чеки через UI, снять отметки, снять исключения)
 * занимал 5–10 минут и иногда забывался — из-за этого ревьюеры видели «чужие» числа.
 *
 * Использование:
 *   node scripts/polygon.mjs                 # проверить и показать состояние
 *   node scripts/polygon.mjs --reset         # привести к эталону
 *   node scripts/polygon.mjs --reset --json  # то же, но вывод в JSON
 *
 * Аккаунт и поход — из tasks/agent-test-trip.md (по умолчанию 37, review@provision.app).
 * Походы владельца скрипт не трогает: id жёстко задан, чужие id не принимаются.
 */

import { invariantDiff, polygonTripId } from './polygon-invariant.mjs';

const API = process.env.POLYGON_API || 'http://localhost:8080/api/v1';
const EMAIL = process.env.POLYGON_EMAIL || 'review@provision.app';
const PASSWORD = process.env.POLYGON_PASSWORD || 'review12345';
let TRIP;
try {
  TRIP = polygonTripId(process.env.POLYGON_TRIP);
} catch (e) {
  console.error(e.message);
  process.exit(2);
}

const args = process.argv.slice(2);
const RESET = args.includes('--reset');
const JSON_OUT = args.includes('--json');

async function token() {
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!r.ok) throw new Error(`логин не удался: ${r.status} ${await r.text()}`);
  const j = await r.json();
  return j.accessToken || j.token;
}

/** Эталонный набор блюд полигона: день 112 → одно блюдо «Trail mix «Энергия»» (id 97). */
const ETALON_MEALS = new Map([[process.env.POLYGON_DAY || '112', [process.env.POLYGON_MEAL || '97']]]);

/** День с блюдами — из GET /trips/{id}: meals лежат внутри days. */
async function tripDays(H) {
  const trip = await (await fetch(`${API}/trips/${TRIP}`, { headers: H })).json();
  return Array.isArray(trip?.days) ? trip.days : [];
}

/**
 * Удалить все блюда полигона кроме эталонных (по дню).
 *
 * Идемпотентно: DELETE отсутствующего блюда на бэкенде — 404 («Meal not found»),
 * и это считается УСПЕХОМ (как идемпотентное удаление рецепта, ADR 19): цель —
 * «блюда нет», а не «мы его удалили». Прочие ошибки — счётчик failed.
 */
async function resetMeals(H) {
  const removed = [];
  const failed = [];
  for (const day of await tripDays(H)) {
    const keep = new Set(ETALON_MEALS.get(String(day.id)) || []);
    for (const meal of day.meals || []) {
      if (keep.has(String(meal.id))) continue;
      const r = await fetch(`${API}/trips/${TRIP}/days/${day.id}/meals/${meal.id}`, {
        method: 'DELETE',
        headers: H,
      });
      // 200/204 — удалено; 404 — уже нет (повтор идемпотентен); всё прочее — провал.
      if (r.ok || r.status === 404) removed.push(String(meal.id));
      else failed.push({ id: String(meal.id), day: String(day.id), status: r.status });
    }
  }
  return { removed: removed.length, failed };
}

async function main() {
  const t = await token();
  const H = { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' };
  const state = {};

  const overrides = await (await fetch(`${API}/trips/${TRIP}/price-overrides`, { headers: H })).json();
  const bought = await (await fetch(`${API}/trips/${TRIP}/checklist-bought`, { headers: H })).json();
  const exclusions = await (await fetch(`${API}/trips/${TRIP}/shopping-exclusions`, { headers: H })).json();
  const manualItems = await (await fetch(`${API}/trips/${TRIP}/manual-items`, { headers: H })).json();
  const trip = (await (await fetch(`${API}/trips`, { headers: H })).json()).find((x) => String(x.id) === TRIP);

  state.before = {
    overrides: overrides.length,
    bought: bought.length,
    exclusions: exclusions.length,
    checksGrandTotal: trip?.checksGrandTotal ?? null,
    progress: trip?.progress,
  };

  if (RESET) {
    // 1) чеки
    for (const o of overrides) {
      await fetch(`${API}/trips/${TRIP}/price-overrides/${o.ingredientId}`, { method: 'DELETE', headers: H });
    }
    // 2) общая сумма чека (если фича уже есть в билде)
    const g = await fetch(`${API}/trips/${TRIP}/checks-grand`, { method: 'DELETE', headers: H });
    state.checksGrandClear = g.status;
    // 3) отметки «куплено» — полная замена набора
    const b = await fetch(`${API}/trips/${TRIP}/checklist-bought`, {
      method: 'PUT',
      headers: H,
      body: JSON.stringify({ items: [] }),
    });
    state.boughtClear = b.status;
    // 4) ручные позиции (гейт может оставить сид, если прогон упал)
    const manualList = Array.isArray(manualItems) ? manualItems : [];
    for (const item of manualList) {
      await fetch(`${API}/trips/${TRIP}/manual-items/${item.id}`, { method: 'DELETE', headers: H });
    }
    state.manualItemsClear = manualList.length;
    // 5) исключения — полная замена набора
    const e = await fetch(`${API}/trips/${TRIP}/shopping-exclusions`, {
      method: 'PUT',
      headers: H,
      body: JSON.stringify({ ingredientIds: [] }),
    });
    state.exclusionsClear = e.status;
    // 6) блюда: эталон дня 112 — ровно одно (Trail mix, id 97). Живые проверки
    //    (meals:batch и засылки витрины) оставляли за собой пачки блюд, и полигон
    //    уходил в «meals=13». Удаляем всё, что не входит в эталонный набор дня.
    state.mealsClear = await resetMeals(H);
  }

  const overrides2 = await (await fetch(`${API}/trips/${TRIP}/price-overrides`, { headers: H })).json();
  const bought2 = await (await fetch(`${API}/trips/${TRIP}/checklist-bought`, { headers: H })).json();
  const exclusions2 = await (await fetch(`${API}/trips/${TRIP}/shopping-exclusions`, { headers: H })).json();
  const trip2 = (await (await fetch(`${API}/trips`, { headers: H })).json()).find((x) => String(x.id) === TRIP);
  // Эталон блюд: день 112 держит РОВНО свой набор, все остальные дни пусты.
  const daysAfter = await tripDays(H);
  state.mealsEtalon = daysAfter.every((d) => {
    const expected = ETALON_MEALS.get(String(d.id)) || [];
    const actual = (d.meals || []).map((m) => String(m.id));
    return actual.length === expected.length && expected.every((id) => actual.includes(id));
  });

  state.after = {
    overrides: overrides2.length,
    bought: bought2.length,
    exclusions: exclusions2.length,
    manualItems: (await (await fetch(`${API}/trips/${TRIP}/manual-items`, { headers: H })).json()).length,
    checksGrandTotal: trip2?.checksGrandTotal ?? null,
    progress: trip2?.progress,
  };
  // Инвариант - общим кодом с тестами (k2040): не только progress, но и чеки,
  // отметки, исключения, ручные позиции, общая сумма, дни и блюда эталона.
  const deviations = invariantDiff(
    { ...state.after, days: daysAfter },
    { meals: Object.fromEntries(ETALON_MEALS) },
  );
  state.deviations = deviations;
  state.etalonOk = deviations.length === 0;

  if (JSON_OUT) {
    console.log(JSON.stringify(state, null, 2));
  } else {
    const p = state.after.progress || {};
    console.log(`полигон ${TRIP}: чеки ${state.after.overrides} · куплено ${state.after.bought} · исключено ${state.after.exclusions} · общая сумма ${state.after.checksGrandTotal ?? '—'}`);
    console.log(`прогресс: stage=${p.stage} meals=${p.meals} checklist=${p.checklistTotal} facts=${p.facts} cost=${p.totalCost}`);
    if (RESET) {
      const m = state.mealsClear || { removed: 0, failed: [] };
      console.log(`блюда: удалено своих ${m.removed}, провалов ${m.failed.length}${m.failed.length ? ' ' + JSON.stringify(m.failed) : ''} · набор эталона: ${state.mealsEtalon ? 'ДА' : 'НЕТ'}`);
    }
    console.log(state.etalonOk ? 'эталон: ДА' : 'эталон: НЕТ (' + deviations.length + '):\n  - ' + deviations.join('\n  - '));
  }
  if (!state.etalonOk) process.exitCode = 1;
}

main().catch((e) => {
  console.error('полигон недоступен:', e.message);
  process.exit(2);
});
