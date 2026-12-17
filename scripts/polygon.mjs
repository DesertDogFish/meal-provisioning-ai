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
 *   node scripts/polygon.mjs --mock          # проверить инвариант без стенда (эталонная фикстура)
 *
 * Когда стенд не отвечает, скрипт печатает причину «стенд не поднят» и код 2 с командой
 * подъёма, а не стектрейс fetch. --mock (или POLYGON_MODE=mock) в сеть не ходит;
 * --reset в mock-режиме запрещён: сброс меняет данные только через API.
 *
 * Аккаунт и поход — из tasks/agent-test-trip.md (по умолчанию 37, review@provision.app).
 * Походы владельца скрипт не трогает: id жёстко задан, чужие id не принимаются.
 */

import { ETALON_SNAPSHOT, invariantDiff, polygonTripId, standDownMessage } from './polygon-invariant.mjs';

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
const MOCK = args.includes('--mock') || process.env.POLYGON_MODE === 'mock';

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
      if (r.ok || r.status === 404) removed.push(String(meal.id));
      else failed.push({ id: String(meal.id), day: String(day.id), status: r.status });
    }
  }
  return { removed: removed.length, failed };
}

/** Проверка инварианта без сети: эталонная фикстура; --reset запрещён - он меняет данные через API. */
function mockCheck() {
  if (RESET) {
    console.error('--reset в mock-режиме не работает: сброс меняет данные через API. Убери --mock и подними стенд: node scripts/backend.mjs up');
    process.exit(2);
  }
  const deviations = invariantDiff(ETALON_SNAPSHOT);
  const ok = deviations.length === 0;
  if (JSON_OUT) {
    console.log(JSON.stringify({ mode: 'mock', trip: TRIP, deviations, etalonOk: ok }, null, 2));
  } else {
    console.log(`полигон ${TRIP}: mock-режим (без сети) · расхождений ${deviations.length}`);
    console.log(ok ? 'эталон: ДА' : 'эталон: НЕТ (' + deviations.length + '):\n  - ' + deviations.join('\n  - '));
  }
  if (!ok) process.exitCode = 1;
}

async function main() {
  if (MOCK) return mockCheck();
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
    for (const o of overrides) {
      await fetch(`${API}/trips/${TRIP}/price-overrides/${o.ingredientId}`, { method: 'DELETE', headers: H });
    }
    const g = await fetch(`${API}/trips/${TRIP}/checks-grand`, { method: 'DELETE', headers: H });
    state.checksGrandClear = g.status;
    const b = await fetch(`${API}/trips/${TRIP}/checklist-bought`, {
      method: 'PUT',
      headers: H,
      body: JSON.stringify({ items: [] }),
    });
    state.boughtClear = b.status;
    const manualList = Array.isArray(manualItems) ? manualItems : [];
    for (const item of manualList) {
      await fetch(`${API}/trips/${TRIP}/manual-items/${item.id}`, { method: 'DELETE', headers: H });
    }
    state.manualItemsClear = manualList.length;
    const e = await fetch(`${API}/trips/${TRIP}/shopping-exclusions`, {
      method: 'PUT',
      headers: H,
      body: JSON.stringify({ ingredientIds: [] }),
    });
    state.exclusionsClear = e.status;
    state.mealsClear = await resetMeals(H);
  }

  const overrides2 = await (await fetch(`${API}/trips/${TRIP}/price-overrides`, { headers: H })).json();
  const bought2 = await (await fetch(`${API}/trips/${TRIP}/checklist-bought`, { headers: H })).json();
  const exclusions2 = await (await fetch(`${API}/trips/${TRIP}/shopping-exclusions`, { headers: H })).json();
  const trip2 = (await (await fetch(`${API}/trips`, { headers: H })).json()).find((x) => String(x.id) === TRIP);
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
  console.error(standDownMessage(API, e) || 'полигон недоступен: ' + e.message);
  process.exit(2);
});
