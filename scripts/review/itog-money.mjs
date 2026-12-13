/**
 * Проба ревью: инвариант денег на экране «Итог» (этап ⑤) на ВРЕМЕННОМ походе
 * (`scripts/review/`).
 *
 * Что проверяет (мобильная ветка, настоящий ввод чека):
 *   1. после отметки всей закупки и ввода ОДНОГО чека 350 ₽ сводка «Итога»:
 *      подпись «Закупка (факт)», сумма = введённому чеку (не плановая оценка),
 *      без «≈», «На человека» = round(350 / число людей), «Куплено позиций» N из N,
 *      «Без цены» = N-1, открыт таб summary;
 *   2. таб «Закупка»: N строк, цена ровно у одной и это 350 ₽, остальные «куплено»;
 *   3. таб «Кто сколько»: «С каждого» = round(350 / людей);
 *   4. сняли чек → «Закупка (примерно)» с «≈», строки «Без цены» нет, таб summary.
 *
 * Поход создаётся и удаляется самой пробой (имя `AGENT TEST review …`), полигон 37
 * и походы владельца не задействованы.
 *
 * Параметры:
 *   --width 390        ширина окна (проба проверяет мобильный экран, ≤ 767)
 *   --mode real        только real: временный поход создаётся через API бэкенда
 *   --help             короткая памятка
 *
 * Пример: node scripts/review/itog-money.mjs
 * Exit: 0 — все пункты PASS, 1 — были FAIL, 2 — неверные аргументы.
 */
import {
  check, closeApp, finish, openApp, parseProbeArgs, waitForBought,
} from './lib/harness.mjs';
import {
  CHECKS, ITOG, SHOP, addMeal, api, createTempTrip, deleteTempTrip, markAllBought, openStage, snapChecks, snapItog,
} from './lib/temp-trip.mjs';

const USAGE = `проба «деньги на Итоге» на временном походе

  node scripts/review/itog-money.mjs [--width 390]

  --width  390 (по умолчанию), мобильный экран: проба проверяет мобильные селекторы
  --mode   real (по умолчанию и единственный): временный поход создаётся через API
`;
const opts = parseProbeArgs({ usage: USAGE, defaultMode: 'real' });
if (opts.mode !== 'real') {
  console.error('проба создаёт временный поход через API бэкенда — работает только в real (--mode real)');
  process.exit(2);
}
if (opts.width > 767) {
  console.error('проба проверяет мобильный экран «Итог» (m-trip-itog) — нужна ширина ≤ 767, например --width 390');
  process.exit(2);
}

const nf = (s) => Number(String(s).replace(/[^\d,]/g, '').replace(',', '.'));
const kvMap = (snap) => Object.fromEntries((snap?.kv ?? []).map((r) => [r.label, r.value]));
const kvEntry = (snap, re) => (snap?.kv ?? []).find((r) => re.test(r.label)) ?? null;

async function main() {
  const app = await openApp(opts);
  let tripId = null;
  try {
    const { page } = app;
    console.log(`проба itog-money: ${opts.mode} · ${opts.width}px · временный поход`);

    const created = await createTempTrip(page, 'itog-money');
    check('временный поход создан', [200, 201].includes(created.status) && !!created.id,
      `POST /trips → ${created.status}, id=${created.id}`);
    if (!created.id) return;
    tripId = created.id;

    const meal = await addMeal(page, tripId, { prefer: 4, max: 8 });
    check('блюдо добавлено во временный поход', [200, 201].includes(meal.mealStatus),
      `${meal.recipeName}: ${meal.ingredients} ингр., POST meals → ${meal.mealStatus}`);
    if (![200, 201].includes(meal.mealStatus)) return;

    // Подготовка: вся закупка отмечена, один чек 350 ₽.
    await openStage(page, tripId, 'store', SHOP);
    const shopRows = await page.$$eval(`${SHOP} .row-item`, (els) => els.length);
    await markAllBought(page);
    const allBought = await waitForBought(page, tripId, 'real', shopRows);
    check('магазин: вся закупка отмечена', allBought, `${shopRows} позиций`);

    await openStage(page, tripId, 'checks', CHECKS);
    const checks0 = await snapChecks(page);
    const N = checks0.count;
    check(`«Чеки» собрались: ${N} позиций`, N > 0, `rows=${N}`);
    const target = checks0.rows[0];
    const input = page.locator(`${CHECKS} .inp.money[data-money="${target.id}"]`);
    await input.fill('350');
    await input.press('Enter');
    await page.waitForTimeout(1800);
    const checks1 = await snapChecks(page);
    check('чек 350 ₽ введён: итог «Чеков» = 350 ₽',
      nf(checks1.total) === 350, checks1.total);

    // 1. Итог: сводка.
    await openStage(page, tripId, 'ready', ITOG);
    const itog1 = await snapItog(page);
    const kv1 = kvMap(itog1);
    const buy1 = kvEntry(itog1, /^Закупка/);
    check('итог: подпись «Закупка (факт)»', buy1?.label === 'Закупка (факт)', buy1?.label);
    check('итог: закупка = 350 ₽ (введённый чек, не план)', nf(buy1?.value) === 350, buy1?.value);
    check('итог: «Закупка» без «≈»', !/≈/.test(buy1?.value ?? ''), buy1?.value);
    check('итог: «Закупка (факт)» = итог «Чеков»', nf(buy1?.value) === nf(checks1.total),
      `${buy1?.value} vs ${checks1.total}`);
    check('итог: «На человека» = round(350 / 2) = 175 ₽', nf(kv1['На человека']) === 175, kv1['На человека']);
    check('итог: «Куплено позиций» = N из N', kv1['Куплено позиций'] === `${N} из ${N}`, kv1['Куплено позиций']);
    check('итог: «Без цены» = N-1', kv1['Без цены'] === String(N - 1), kv1['Без цены']);
    check('итог: открыт таб summary', itog1?.tab === 'summary', itog1?.tab);

    // 2. Таб «Закупка».
    await page.click(`${ITOG} #rtabs [data-r2="shop"]`);
    await page.waitForTimeout(500);
    const shopTab = await snapItog(page);
    check(`закупка: ${N} строк`, shopTab?.rows.length === N, shopTab?.rows.length);
    // k1665: «цена» строки - только фактическая (без «≈»); оценка у купленных - отдельное состояние.
    const priced = (shopTab?.rows ?? []).filter((t) => /₽/.test(t) && !/≈/.test(t));
    check('закупка: цена ровно у одной строки', priced.length === 1, priced.join(' | '));
    check('закупка: цена строки = 350 ₽', priced.length === 1 && /350\s*₽/.test(priced[0]), priced[0]);
    check('закупка: остальные строки «куплено»',
      (shopTab?.rows ?? []).filter((t) => /куплено/.test(t) && !/не куплено/.test(t)).length === N - 1,
      (shopTab?.rows ?? []).filter((t) => /куплено/.test(t)).join(' | '));

    // 3. Таб «Кто сколько».
    await page.click(`${ITOG} #rtabs [data-r2="shares"]`);
    await page.waitForTimeout(500);
    const shares = await snapItog(page);
    const sharesKv = kvMap(shares);
    check('кто сколько: «С каждого» = 175 ₽', nf(sharesKv['С каждого']) === 175, sharesKv['С каждого']);

    // 4. Снять чек → снова примерная оценка.
    const del = await api(page, 'DELETE', `/api/v1/trips/${tripId}/price-overrides/${target.id}`);
    check('API: DELETE чека → 204', del.status === 204, del.status);
    await page.evaluate((id) => {
      try { localStorage.removeItem('trip-actual-prices-' + id); } catch { /* ignore */ }
    }, tripId);
    await openStage(page, tripId, 'ready', ITOG);
    const itog2 = await snapItog(page);
    const buy2 = kvEntry(itog2, /^Закупка/);
    check('нет чеков: подпись «Закупка (примерно)»', buy2?.label === 'Закупка (примерно)', buy2?.label);
    check('нет чеков: сумма с «≈»', /^≈/.test(buy2?.value ?? ''), buy2?.value);
    check('нет чеков: строки «Без цены» нет', kvEntry(itog2, /^Без цены$/) === null, JSON.stringify(kvMap(itog2)));
    check('нет чеков: таб снова summary', itog2?.tab === 'summary', itog2?.tab);
  } finally {
    if (tripId) {
      const cleanup = await deleteTempTrip(app.page, tripId).catch((e) => ({ del: 0, gone: 0, error: String(e) }));
      check('временный поход удалён (GET → 404)',
        [200, 204].includes(cleanup.del) && cleanup.gone === 404,
        `DELETE → ${cleanup.del}, GET → ${cleanup.gone}`);
    }
    await closeApp(app);
  }
}

try {
  await main();
} catch (e) {
  check('проба выполнилась', false, e?.message || String(e));
}
process.exit(finish());
