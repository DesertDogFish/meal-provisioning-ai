/**
 * Проба ревью: «мутация → reload → на месте» (`scripts/review/`).
 *
 * Что проверяет:
 *   1. открывает `/trips/<id>?stage=checks` и запоминает «Итого по чекам»;
 *   2. ставит отметку «куплено» на первой неотмеченной позиции (на этапе ④ «Чеки»
 *      переключателя нет — он на ③ «Магазин»; проба сообщает это и отмечает там);
 *   3. ждёт сохранения; кнопку «Сохранить» нажимает, только если она реально есть;
 *   4. `page.reload()` → отметка на месте, сумма в «Чеках» не изменилась;
 *   5. снимает отметку и возвращает состояние.
 *
 * Параметры:
 *   --width 390|1440   ширина окна (по умолчанию 390; мобильная ветка ≤ 767)
 *   --trip <id>        поход (real: 37 — полигон; mock: trip1)
 *   --mode mock|real   mock — apiMode=mock в браузере (по умолчанию), real — бэкенд :8080
 *
 * Пример: node scripts/review/reload-persist.mjs --width 390 --mode real --trip 37
 * Exit: 0 — все пункты PASS, 1 — были FAIL.
 */
import {
  boughtCount, check, clickSaveIfPresent, closeApp, finish, gotoStage, guardTrip,
  openApp, parseProbeArgs, polygonReminder, waitForBought,
} from './lib/harness.mjs';
import { addMeal, createTempTrip, deleteTempTrip, markAllBought, openStage } from './lib/temp-trip.mjs';

const USAGE = `проба «мутация → reload → на месте»

  node scripts/review/reload-persist.mjs [--width 390|1440] [--trip <id>] [--mode mock|real]

  --width   390 (по умолчанию) или 1440
  --trip    поход: real → 37 (полигон), mock → trip1
  --mode    mock (по умолчанию) или real
`;
const opts = parseProbeArgs({ usage: USAGE });

const CHECKS = '[data-testid="trip-checks"], [data-testid="m-trip-checks"]';
const SHOP = '[data-testid="trip-shop"], [data-testid="m-trip-shop"]';
const BOUGHT = /^Куплено: /;

/** Дождаться контейнера экрана (данные приходят после монтирования). */
async function waitScreen(page, selector) {
  await page.waitForSelector(selector, { timeout: 20000 }).catch(() => {});
}

/** «Итого по чекам»: веб `.checks-sum`, мобильный `[data-testid=checks-total]`. */
async function checksSum(page) {
  const el = page.locator('[data-testid="checks-total"], .checks-sum').first();
  await el.waitFor({ timeout: 15000 }).catch(() => {});
  const text = await el.textContent().catch(() => null);
  return text == null ? null : text.trim();
}

async function main() {
  const app = await openApp(opts);
  let tempTripId = null;
  try {
    const { page, mode, width } = app;
    // k1665: проба сама готовит данные - временный поход с чеком и неотмеченной позицией.
    const created = await createTempTrip(page, 'reload-persist');
    check('временный поход создан', [200, 201].includes(created.status) && !!created.id,
      `POST /trips → ${created.status}, id=${created.id}`);
    if (!created.id) return;
    tempTripId = created.id;
    const trip = String(tempTripId);
    console.log(`проба reload-persist: ${mode} · ${width}px · временный поход ${trip}`);
    await guardTrip(page, trip, mode);
    const meal = await addMeal(page, tempTripId);
    check('блюдо добавлено во временный поход', [200, 201].includes(meal.mealStatus),
      `${meal.recipeName}: ${meal.ingredients} ингр., POST meals → ${meal.mealStatus}`);
    // k1665: дамп момента, если ③ не открылся.
    const netErrs = [];
    const onFail = (r) => netErrs.push(r.url().replace(/^http:\/\/localhost:5174/, '') + ' ' + (r.failure()?.errorText ?? ''));
    page.on('requestfailed', onFail);
    try {
      await openStage(page, tempTripId, 'store', SHOP);
    } catch (e) {
      const dump = await page.evaluate((s) => ({
        url: location.href,
        hasRoot: !!document.querySelector(s),
        text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 420),
        html: (document.querySelector(s)?.outerHTML ?? document.body.innerHTML).slice(0, 420),
      }), SHOP).catch((err) => ({ err: String(err) }));
      console.log('DUMP ' + JSON.stringify({ ...dump, netErrs: netErrs.slice(0, 8) }));
      throw e;
    } finally {
      page.off('requestfailed', onFail);
    }
    const shopRows = await page.$$eval(`${SHOP} .row-item`, (els) => els.length);
    await markAllBought(page);
    check('закупка отмечена', await waitForBought(page, trip, mode, shopRows), `${shopRows} позиций`);
    await openStage(page, tempTripId, 'checks', CHECKS);
    const firstMoney = page.locator(`${CHECKS} .inp.money`).first();
    await firstMoney.fill('100');
    await firstMoney.press('Enter');
    await page.waitForTimeout(1200);
    // одна позиция снова не отмечена - её и проверит мутация ниже.
    await openStage(page, tempTripId, 'store', SHOP);
    await page.locator(`${SHOP} .row-item .cb`).first().click();
    await page.waitForTimeout(800);

    // 1) точка отсчёта в «Чеках»
    await gotoStage(page, trip, 'checks');
    await waitScreen(page, CHECKS);
    const sumBefore = await checksSum(page);
    check('этап ④ «Чеки» открылся и итог читается', sumBefore != null,
      sumBefore == null ? 'не нашли итог по чекам' : `итог: ${sumBefore}`);

    // 2) первая неотмеченная позиция «куплено»
    let box = page.getByRole('checkbox', { name: BOUGHT, checked: false }).first();
    if ((await box.count()) === 0) {
      console.log('[INFO] на этапе ④ «Чеки» переключателя «куплено» нет (он на ③ «Магазин») — отмечаю в «Магазине».');
      await gotoStage(page, trip, 'store');
      await waitScreen(page, SHOP);
      box = page.getByRole('checkbox', { name: BOUGHT, checked: false }).first();
    }
    const hasBox = (await box.count()) > 0;
    check('есть неотмеченная позиция для «куплено»', hasBox,
      hasBox ? '' : 'список пуст или все позиции уже отмечены');
    if (!hasBox) return;

    const name = (await box.getAttribute('aria-label')) || '';
    // мок-документ может ещё не быть записан → null считаем нулём отметок
    const before = (await boughtCount(page, trip, mode)) ?? 0;
    await box.check();
    const savedByClick = await clickSaveIfPresent(page);
    console.log(savedByClick
      ? '[INFO] нажал «Сохранить».'
      : '[INFO] кнопки «Сохранить» нет — сохранение автоматическое (отметка уходит в API/мок-базу).');
    const persisted = await waitForBought(page, trip, mode, before + 1);
    check('отметка сохранилась до reload', persisted, `${name}; было ${before}, ждали ${before + 1}`);

    // 3) сумма после отметки и после reload
    await gotoStage(page, trip, 'checks');
    await waitScreen(page, CHECKS);
    const sumMarked = await checksSum(page);
    check('сумма не изменилась от отметки', sumMarked === sumBefore,
      `до: ${sumBefore} · после отметки: ${sumMarked}`);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitScreen(page, CHECKS);
    const sumAfter = await checksSum(page);
    check('сумма пережила reload', sumAfter === sumBefore,
      `до: ${sumBefore} · после reload: ${sumAfter}`);
    const afterReload = await boughtCount(page, trip, mode);
    check('отметка пережила reload (API/мок-база)', afterReload === before + 1,
      `отметок: ${afterReload}, ждали ${before + 1}`);

    // 4) та же отметка в UI «Магазина»
    await gotoStage(page, trip, 'store');
    await waitScreen(page, SHOP);
    const uiChecked = await page.getByRole('checkbox', { name }).first().isChecked().catch(() => false);
    check('отметка пережила reload (чекбокс в UI)', uiChecked, name);

    // 5) вернуть состояние
    await page.getByRole('checkbox', { name }).first().uncheck().catch(() => {});
    const restored = await waitForBought(page, trip, mode, before);
    check('состояние возвращено (отметка снята)', restored,
      `отметок: ${await boughtCount(page, trip, mode).catch(() => '?')}, было ${before}`);
  } finally {
    if (tempTripId) {
      const gone = await deleteTempTrip(app.page, tempTripId).catch(() => null);
      check('временный поход удалён', gone?.gone === 404,
        gone ? `DELETE → ${gone.del}, GET → ${gone.gone}` : 'удаление не подтвердилось');
    }
    await closeApp(app);
  }
}

try {
  await main();
} catch (e) {
  check('проба выполнилась', false, e?.message || String(e));
}
polygonReminder(opts.mode);
process.exit(finish());
