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

const API = process.env.POLYGON_API || 'http://localhost:8080/api/v1';
const EMAIL = process.env.POLYGON_EMAIL || 'review@provision.app';
const PASSWORD = process.env.POLYGON_PASSWORD || 'review12345';
const TRIP = process.env.POLYGON_TRIP || '37';

const ETALON = { stage: 'shopping', meals: 1, checklistTotal: 4, facts: 0, totalCost: 266.12 };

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
  }

  const overrides2 = await (await fetch(`${API}/trips/${TRIP}/price-overrides`, { headers: H })).json();
  const bought2 = await (await fetch(`${API}/trips/${TRIP}/checklist-bought`, { headers: H })).json();
  const exclusions2 = await (await fetch(`${API}/trips/${TRIP}/shopping-exclusions`, { headers: H })).json();
  const trip2 = (await (await fetch(`${API}/trips`, { headers: H })).json()).find((x) => String(x.id) === TRIP);

  state.after = {
    overrides: overrides2.length,
    bought: bought2.length,
    exclusions: exclusions2.length,
    manualItems: (await (await fetch(`${API}/trips/${TRIP}/manual-items`, { headers: H })).json()).length,
    checksGrandTotal: trip2?.checksGrandTotal ?? null,
    progress: trip2?.progress,
  };
  state.etalonOk = Boolean(
    trip2?.progress &&
      trip2.progress.stage === ETALON.stage &&
      trip2.progress.meals === ETALON.meals &&
      trip2.progress.checklistTotal === ETALON.checklistTotal &&
      trip2.progress.facts === ETALON.facts,
  );

  if (JSON_OUT) {
    console.log(JSON.stringify(state, null, 2));
  } else {
    const p = state.after.progress || {};
    console.log(`полигон ${TRIP}: чеки ${state.after.overrides} · куплено ${state.after.bought} · исключено ${state.after.exclusions} · общая сумма ${state.after.checksGrandTotal ?? '—'}`);
    console.log(`прогресс: stage=${p.stage} meals=${p.meals} checklist=${p.checklistTotal} facts=${p.facts} cost=${p.totalCost}`);
    console.log(state.etalonOk ? 'эталон: ДА' : `эталон: НЕТ (ожидалось ${JSON.stringify(ETALON)})`);
  }
  if (!state.etalonOk) process.exitCode = 1;
}

main().catch((e) => {
  console.error('полигон недоступен:', e.message);
  process.exit(2);
});
