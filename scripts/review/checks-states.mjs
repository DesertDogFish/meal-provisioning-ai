/**
 * Проба ревью: состояния экрана «Чеки» на ВРЕМЕННОМ походе (`scripts/review/`).
 *
 * Что проверяет (мобильная ветка, настоящие клики и ввод):
 *   1. 0 отметок «куплено» → замок закупки с текстом макета, цены примерные,
 *      блок общей суммы скрыт, поля disabled + opacity .5;
 *   2. отметили всё в «Магазине» → замка нет, поля активны, блок общей суммы виден;
 *   3. ввели цену по позиции → подсказка «Осталось ввести: N-1 из N», итог точный,
 *      чек появился на сервере и пережил reload;
 *   4. сняли отметку другой позиции → снова замок и подсказка «Чеки закрыты до конца закупки»;
 *   5. ввели все стоимости → «Все стоимости введены», блок общей суммы автоскрыт,
 *      итог = N × 100 ₽, после reload то же;
 *   6. сняли цены → снова «цены примерные»; ввели общую сумму 777 ₽ → подсказка
 *      «Введена общая сумма чека», поля readOnly + opacity .55, возврат к позициям
 *      через диалог.
 *
 * Поход создаётся и удаляется самой пробой (имя `AGENT TEST review …`), полигон 37
 * и походы владельца не задействованы.
 *
 * Параметры:
 *   --width 390        ширина окна (проба проверяет мобильный экран, ≤ 767)
 *   --mode real        только real: временный поход создаётся через API бэкенда
 *   --help             короткая памятка
 *
 * Пример: node scripts/review/checks-states.mjs
 * Exit: 0 — все пункты PASS, 1 — были FAIL, 2 — неверные аргументы.
 */
import {
  boughtCount, check, closeApp, finish, openApp, parseProbeArgs, waitForBought,
} from './lib/harness.mjs';
import {
  CHECKS, SHOP, addMeal, api, createTempTrip, deleteTempTrip, markAllBought, openStage, snapChecks,
} from './lib/temp-trip.mjs';

const USAGE = `проба «состояния экрана Чеки» на временном походе

  node scripts/review/checks-states.mjs [--width 390]

  --width  390 (по умолчанию), мобильный экран: проба проверяет мобильные селекторы
  --mode   real (по умолчанию и единственный): временный поход создаётся через API
`;
const opts = parseProbeArgs({ usage: USAGE, defaultMode: 'real' });
if (opts.mode !== 'real') {
  console.error('проба создаёт временный поход через API бэкенда — работает только в real (--mode real)');
  process.exit(2);
}
if (opts.width > 767) {
  console.error('проба проверяет мобильный экран «Чеки» (m-trip-checks) — нужна ширина ≤ 767, например --width 390');
  process.exit(2);
}

const nf = (s) => Number(String(s).replace(/[^\d,]/g, '').replace(',', '.'));
const APPROX = 'Цены пока примерные — введите суммы чеков';

/** Диалог подтверждения (ConfirmDialog): заголовок, текст, кнопки. */
async function readDialog(page) {
  return page.evaluate(() => {
    const d = document.querySelector('[role="alertdialog"]');
    if (!d) return null;
    const sp = (v) => String(v ?? '').replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
    return {
      title: sp(d.querySelector('h2')?.textContent),
      text: sp(d.querySelector('.text-sm')?.textContent),
      yes: sp(d.querySelector('[data-testid="confirm-yes"]')?.textContent),
      no: sp(d.querySelector('[data-testid="confirm-cancel"]')?.textContent),
    };
  });
}

async function main() {
  const app = await openApp(opts);
  let tripId = null;
  try {
    const { page } = app;
    console.log(`проба checks-states: ${opts.mode} · ${opts.width}px · временный поход`);

    const created = await createTempTrip(page, 'checks-states');
    check('временный поход создан', [200, 201].includes(created.status) && !!created.id,
      `POST /trips → ${created.status}, id=${created.id}`);
    if (!created.id) return;
    tripId = created.id;

    const meal = await addMeal(page, tripId);
    check('блюдо добавлено во временный поход', [200, 201].includes(meal.mealStatus),
      `${meal.recipeName}: ${meal.ingredients} ингр., POST meals → ${meal.mealStatus}`);
    if (![200, 201].includes(meal.mealStatus)) return;

    // 1. Исходно: 0 отметок → замок закупки.
    await openStage(page, tripId, 'checks', CHECKS);
    const s0 = await snapChecks(page);
    const N = s0.count;
    check(`«Чеки» собрались: ${N} позиций`, N > 0, `rows=${N}`);
    check('замок «Чеки пока закрыты» показан',
      s0.lockVisible && s0.lockBold === 'Чеки пока закрыты', `${s0.lockBold} / ${s0.lockText}`);
    check('замок: текст «в магазине ещё ничего не отмечено…»',
      s0.lockText === '— в магазине ещё ничего не отмечено. Отметьте покупки, и сюда можно будет вписать суммы.',
      s0.lockText);
    check('подсказка: цены примерные', s0.hint === APPROX, s0.hint);
    check('итог «≈ … ₽» пока цены примерные', /^≈ .+ ₽$/.test(s0.total), s0.total);
    check('блок общей суммы скрыт при замке', s0.totalEntry === false);
    check('поиск с макетным placeholder «Найти позицию чека…»',
      s0.searchPlaceholder === 'Найти позицию чека…', s0.searchPlaceholder);
    check('поля disabled и opacity 0.5 при замке',
      s0.rows.length > 0 && s0.rows.every((r) => r.disabled === true && r.opacity === '0.5'),
      s0.rows.map((r) => `${r.disabled}/${r.opacity}`).join(' '));

    // 2. «К магазину» → отметить всё → замок снят.
    await page.click(`${CHECKS} .note-box .btn`);
    await page.waitForSelector(`${SHOP} .row-item`, { timeout: 20000 });
    check('«К магазину» ведёт на этап «Магазин»',
      new URL(page.url()).searchParams.get('stage') === 'store', page.url());
    await markAllBought(page);
    const allBought = await waitForBought(page, tripId, 'real', N);
    check('магазин: все позиции отмечены купленными', allBought,
      `${await boughtCount(page, tripId, 'real')} из ${N}`);

    await openStage(page, tripId, 'checks', CHECKS);
    const s1 = await snapChecks(page);
    check('после отметки: замка нет', s1.lockVisible === false);
    check('после отметки: поля активны и opacity 1',
      s1.rows.every((r) => r.disabled === false && r.opacity === '1'),
      s1.rows.map((r) => `${r.disabled}/${r.opacity}`).join(' '));
    check('после отметки: блок общей суммы виден', s1.totalEntry === true);
    check('после отметки: подсказка всё ещё «цены примерные»', s1.hint === APPROX, s1.hint);

    // 3. Ввод цены по первой позиции → точный итог и сохранение.
    const first = s1.rows[0];
    const firstInput = page.locator(`${CHECKS} .inp.money[data-money="${first.id}"]`);
    await firstInput.fill('100');
    await firstInput.press('Enter');
    await page.waitForTimeout(1500);
    const s2 = await snapChecks(page);
    check(`подсказка «Осталось ввести: ${N - 1} из ${N}»`,
      s2.hint === `Осталось ввести: ${N - 1} из ${N}`, s2.hint);
    check('итог = 100 ₽ без «≈»', nf(s2.total) === 100 && !/^≈/.test(s2.total), s2.total);
    const ov = (await api(page, 'GET', `/api/v1/trips/${tripId}/price-overrides`)).json ?? [];
    check('на сервере появился чек у первой позиции',
      Array.isArray(ov) && ov.some((o) => String(o.ingredientId) === String(first.id) && Number(o.actualPrice) > 0),
      Array.isArray(ov) ? `${ov.length} строк` : String(ov));

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector(CHECKS + ' .row-item', { timeout: 20000 });
    await page.waitForTimeout(1200);
    const s3 = await snapChecks(page);
    check('после reload: 100 сохранилось в поле',
      s3.rows.find((r) => r.id === first.id)?.value === '100',
      s3.rows.find((r) => r.id === first.id)?.value);
    check('после reload: подсказка та же', s3.hint === s2.hint, s3.hint);

    // 4. Снять отметку другой позиции → замок при введённой цене.
    if (N > 1) {
      await openStage(page, tripId, 'store', SHOP);
      const shopRows = await page.$$eval(`${SHOP} .row-item`, (els) => els.map((e, i) => ({
        i,
        name: e.querySelector('.row-name')?.textContent?.trim() ?? '',
        bought: e.classList.contains('bought'),
      })));
      const other = shopRows.find((r) => r.bought && r.name !== first.name);
      if (other) {
        await page.locator(`${SHOP} .row-item`).nth(other.i).locator('.cb').click();
        const oneLess = await waitForBought(page, tripId, 'real', N - 1);
        check('магазин: снята отметка у второй позиции', oneLess,
          `${other.name}; ${await boughtCount(page, tripId, 'real')} из ${N}`);
        await openStage(page, tripId, 'checks', CHECKS);
        const s4 = await snapChecks(page);
        check('при введённой цене и незакрытой закупке подсказка «Чеки закрыты до конца закупки»',
          s4.hint === 'Чеки закрыты до конца закупки', s4.hint);
        check('при введённой цене и замке поля снова disabled',
          s4.rows.every((r) => r.disabled === true), s4.rows.map((r) => r.disabled).join(' '));
        await openStage(page, tripId, 'store', SHOP);
        await markAllBought(page);
        await waitForBought(page, tripId, 'real', N);
        await openStage(page, tripId, 'checks', CHECKS);
      } else {
        console.log('[INFO] не нашёл вторую отмеченную позицию — шаг «замок при введённой цене» пропущен');
      }
    } else {
      console.log('[INFO] в походе одна позиция — шаг «замок при введённой цене» пропущен');
    }

    // 5. Ввести все стоимости → «Все стоимости введены» + автоскрытие блока.
    const inputs = page.locator(`${CHECKS} .inp.money`);
    for (let i = 0; i < N; i += 1) {
      const inp = inputs.nth(i);
      if (await inp.inputValue()) continue;
      await inp.fill('100');
      await inp.press('Enter');
      await page.waitForTimeout(900);
    }
    const s5 = await snapChecks(page);
    check('подсказка «Все стоимости введены»', s5.hint === 'Все стоимости введены', s5.hint);
    check('блок общей суммы автоскрыт, когда все стоимости введены', s5.totalEntry === false);
    check(`итог = ${N} × 100 ₽`, nf(s5.total) === N * 100, `${s5.total} (ждали ${N * 100})`);
    check('все поля содержат 100', s5.rows.every((r) => r.value === '100'),
      s5.rows.map((r) => r.value).join(', '));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector(CHECKS + ' .row-item', { timeout: 20000 });
    await page.waitForTimeout(1200);
    const s6 = await snapChecks(page);
    check('после reload: «Все стоимости введены» сохранилось', s6.hint === 'Все стоимости введены', s6.hint);
    check('после reload: блок общей суммы всё ещё скрыт', s6.totalEntry === false);

    // 6. Снять цены → снова примерные; ввести общую сумму 777 ₽.
    for (const r of s6.rows) await api(page, 'DELETE', `/api/v1/trips/${tripId}/price-overrides/${r.id}`);
    await page.evaluate((id) => {
      try {
        localStorage.removeItem('trip-actual-prices-' + id);
        localStorage.removeItem('trip-checks-grand-' + id);
      } catch { /* ignore */ }
    }, tripId);
    await openStage(page, tripId, 'checks', CHECKS);
    const s7 = await snapChecks(page);
    check('цены сняты → подсказка снова «цены примерные»', s7.hint === APPROX, s7.hint);
    check('цены сняты → блок общей суммы снова виден', s7.totalEntry === true);

    const grand = page.locator(`${CHECKS} .total-entry .inp`);
    await grand.fill('777');
    await grand.blur();
    await page.waitForTimeout(1200);
    const s8 = await snapChecks(page);
    check('общая сумма: подсказка «Введена общая сумма чека»',
      s8.hint === 'Введена общая сумма чека', s8.hint);
    check('общая сумма: итог = 777 ₽', nf(s8.total) === 777, s8.total);
    check('общая сумма: поля readOnly и opacity .55',
      s8.rows.every((r) => r.readOnly === true && r.opacity === '0.55'),
      s8.rows.map((r) => `${r.readOnly}/${r.opacity}`).join(' '));

    await page.locator(`${CHECKS} .inp.money`).first().click({ force: true });
    await page.waitForTimeout(600);
    const dlg = await readDialog(page);
    check('клик в поле при общей сумме → диалог «Вернуться к ценам по позициям?»',
      dlg?.title === 'Вернуться к ценам по позициям?', JSON.stringify(dlg));
    check('диалог возврата: кнопки макета',
      dlg?.yes === 'Вернуться к позициям' && dlg?.no === 'Оставить общую сумму',
      `${dlg?.yes} / ${dlg?.no}`);
    if (dlg) {
      await page.click('[data-testid="confirm-yes"]');
      await page.waitForTimeout(900);
      const s9 = await snapChecks(page);
      check('возврат к позициям: поле общей суммы очищено', s9.grand === '', s9.grand);
      check('возврат к позициям: поля снова редактируемые',
        s9.rows.every((r) => r.readOnly === false), s9.rows.map((r) => r.readOnly).join(' '));
    }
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
