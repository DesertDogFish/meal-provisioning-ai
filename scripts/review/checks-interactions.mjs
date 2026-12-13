/**
 * Проба ревью: интерактив экрана «Чеки» на ВРЕМЕННОМ походе (`scripts/review/`).
 *
 * Что проверяет (мобильная ветка, настоящие клики/ввод/blur/reload):
 *   1. вёрстка: зазор шапка→поиск 12 px, поиск sticky на 81 px и не перекрыт шапкой;
 *   2. «К магазину» из замка ведёт на этап «Магазин»;
 *   3. цена по позиции: живой итог, Enter → PUT, после reload значение на месте и есть
 *      на сервере;
 *   4. общая сумма: диалог «Заменить построчные цены общей суммой?» с текстом макета,
 *      после подтверждения итог = 5 000 ₽, подсказка и поля readOnly + opacity .55;
 *   5. клик в поле при общей сумме → диалог «Вернуться к ценам по позициям?» → возврат;
 *   6. крестик сворачивает блок общей суммы, reload возвращает;
 *   7. пустой поиск: «Нет позиций для чека» и подсказка «Осталось ввести: 0 из 0».
 *
 * Поход создаётся и удаляется самой пробой (имя `AGENT TEST review …`), полигон 37
 * и походы владельца не задействованы.
 *
 * Параметры:
 *   --width 390        ширина окна (проба проверяет мобильный экран, ≤ 767)
 *   --mode real        только real: временный поход создаётся через API бэкенда
 *   --help             короткая памятка
 *
 * Пример: node scripts/review/checks-interactions.mjs
 * Exit: 0 — все пункты PASS, 1 — были FAIL, 2 — неверные аргументы.
 */
import {
  check, closeApp, finish, openApp, parseProbeArgs, waitForBought,
} from './lib/harness.mjs';
import {
  CHECKS, SHOP, addMeal, api, createTempTrip, deleteTempTrip, markAllBought, openStage, snapChecks,
} from './lib/temp-trip.mjs';

const USAGE = `проба «интерактив экрана Чеки» на временном походе

  node scripts/review/checks-interactions.mjs [--width 390]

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
    // Телефонная высота: длинный список чеков должен реально прокручиваться для sticky.
    await page.setViewportSize({ width: opts.width, height: 667 });
    console.log(`проба checks-interactions: ${opts.mode} · ${opts.width}×667 · временный поход`);

    const created = await createTempTrip(page, 'checks-interactions');
    check('временный поход создан', [200, 201].includes(created.status) && !!created.id,
      `POST /trips → ${created.status}, id=${created.id}`);
    if (!created.id) return;
    tripId = created.id;

    const meal = await addMeal(page, tripId, { prefer: 8, max: 12 });
    check('блюдо добавлено во временный поход', [200, 201].includes(meal.mealStatus),
      `${meal.recipeName}: ${meal.ingredients} ингр., POST meals → ${meal.mealStatus}`);
    if (![200, 201].includes(meal.mealStatus)) return;

    // 1. Замок + вёрстка (зазор и sticky).
    await openStage(page, tripId, 'checks', CHECKS);
    const locked = await snapChecks(page);
    const N = locked.count;
    check(`«Чеки» собрались: ${N} позиций и замок`, N > 0 && locked.lockVisible, `rows=${N}, lock=${locked.lockVisible}`);

    const gap = await page.evaluate(() => {
      const head = document.querySelector('.trip-header-glass')?.getBoundingClientRect();
      const bar = document.querySelector('[data-testid="m-trip-checks"] .searchbar')?.getBoundingClientRect();
      return head && bar
        ? { gap: +(bar.top - head.bottom).toFixed(1), headBottom: +head.bottom.toFixed(1), barTop: +bar.top.toFixed(1) }
        : null;
    });
    check('зазор шапка→поиск = 12 px', gap && Math.abs(gap.gap - 12) <= 0.6, JSON.stringify(gap));

    const canScroll = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight > 300);
    if (canScroll) {
      await page.evaluate(() => window.scrollTo(0, 700));
      await page.waitForTimeout(400);
      const sticky = await page.evaluate(() => {
        const bar = document.querySelector('[data-testid="m-trip-checks"] .searchbar');
        const inp = bar?.querySelector('.inp');
        const head = document.querySelector('.trip-header-glass');
        if (!bar || !inp || !head) return null;
        const b = bar.getBoundingClientRect();
        const h = head.getBoundingClientRect();
        const i = inp.getBoundingClientRect();
        const at = document.elementFromPoint(i.x + i.width / 2, i.y + i.height / 2);
        return {
          barTop: +b.top.toFixed(1), headBottom: +h.bottom.toFixed(1),
          scrollY: Math.round(window.scrollY),
          hit: at ? `${at.tagName}.${String(at.className)}` : null,
          hitIsInput: !!at && (at === inp || inp.contains(at)),
        };
      });
      check('sticky: страница проскроллена, поиск на 81 px под шапкой',
        sticky && sticky.scrollY > 300 && sticky.barTop === 81 && sticky.headBottom === 81, JSON.stringify(sticky));
      check('sticky: поиск не перекрыт шапкой (elementFromPoint = сам input)',
        sticky?.hitIsInput === true, sticky?.hit);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(250);
    } else {
      console.log('[INFO] страница короче экрана — sticky-проверка пропущена (нужен длинный список чеков)');
    }

    // 2. «К магазину» из замка.
    await page.click(`${CHECKS} .note-box .btn`);
    await page.waitForSelector(`${SHOP} .row-item`, { timeout: 20000 });
    check('«К магазину» ведёт на этап «Магазин»',
      new URL(page.url()).searchParams.get('stage') === 'store', page.url());
    await markAllBought(page);
    // k1665: отметки уходят на сервер асинхронно - ④ читает серверное состояние, поэтому ждём его.
    const shopRows = await page.$$eval(`${SHOP} .row-item`, (els) => els.length);
    await waitForBought(page, tripId, 'real', shopRows);
    await openStage(page, tripId, 'checks', CHECKS);
    const unlocked = await snapChecks(page);
    check('закупка закрыта: замка нет, поля активны', !unlocked.lockVisible && unlocked.rows.every((r) => !r.disabled),
      `lock=${unlocked.lockVisible}`);

    // 3. Цена по позиции → Enter → reload.
    const target = unlocked.rows[0];
    const input = page.locator(`${CHECKS} .inp.money[data-money="${target.id}"]`);
    await input.fill('350');
    await page.waitForTimeout(300);
    const live = await snapChecks(page);
    check('живой пересчёт на вводе: итог = 350 ₽ без «≈»',
      nf(live.total) === 350 && !/^≈/.test(live.total), live.total);
    const putWait = page.waitForResponse(
      (r) => r.url().includes('/price-overrides/') && r.request().method() === 'PUT',
      { timeout: 10000 },
    ).catch(() => null);
    await input.press('Enter');
    const put = await putWait;
    check('Enter → PUT price-overrides (2xx)',
      !!put && put.status() >= 200 && put.status() < 300, put ? `HTTP ${put.status()}` : 'нет ответа PUT');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector(CHECKS + ' .row-item', { timeout: 20000 });
    await page.waitForTimeout(1200);
    const afterReload = await snapChecks(page);
    check('после reload: 350 сохранилось в поле',
      afterReload.rows.find((r) => r.id === target.id)?.value === '350',
      afterReload.rows.find((r) => r.id === target.id)?.value);
    const ov = (await api(page, 'GET', `/api/v1/trips/${tripId}/price-overrides`)).json ?? [];
    check('на сервере есть строка чека тестовой позиции',
      Array.isArray(ov) && ov.some((o) => String(o.ingredientId) === String(target.id) && Number(o.actualPrice) > 0),
      Array.isArray(ov) ? `${ov.length} строк` : String(ov));

    // 4. Общая сумма → диалог → режим grand.
    const grand = page.locator(`${CHECKS} .total-entry .inp`);
    await grand.fill('5000');
    await grand.blur();
    await page.waitForSelector('[role="alertdialog"]', { timeout: 5000 });
    const d1 = await readDialog(page);
    check('диалог «Заменить построчные цены общей суммой?» показан',
      d1?.title === 'Заменить построчные цены общей суммой?', d1?.title);
    check('диалог: текст макета дословно',
      d1?.text === 'Уже введено цен по позициям: 1. Общая сумма станет главной, а построчные цены учитываться не будут — сами значения не стираются, их можно вернуть.',
      d1?.text);
    check('диалог: кнопки «Использовать общую сумму» / «Оставить по позициям»',
      d1?.yes === 'Использовать общую сумму' && d1?.no === 'Оставить по позициям', `${d1?.yes} / ${d1?.no}`);
    await page.click('[data-testid="confirm-yes"]');
    await page.waitForTimeout(900);
    const inGrand = await snapChecks(page);
    check('общая сумма: итог = 5 000 ₽', nf(inGrand.total) === 5000, inGrand.total);
    check('общая сумма: подсказка «Введена общая сумма чека»',
      inGrand.hint === 'Введена общая сумма чека', inGrand.hint);
    check('общая сумма: поля readOnly и opacity .55',
      inGrand.rows.every((r) => r.readOnly === true && r.opacity === '0.55'),
      inGrand.rows.map((r) => `${r.readOnly}/${r.opacity}`).join(' '));

    // 5. Клик в поле → диалог возврата → возврат к позициям.
    await page.locator(`${CHECKS} .inp.money`).first().click({ force: true });
    await page.waitForSelector('[role="alertdialog"]', { timeout: 5000 });
    const d2 = await readDialog(page);
    check('диалог «Вернуться к ценам по позициям?» показан',
      d2?.title === 'Вернуться к ценам по позициям?', d2?.title);
    check('диалог возврата: в тексте сумма 5 000 ₽',
      (d2?.text ?? '').includes('5 000 ₽'), d2?.text);
    check('диалог возврата: кнопки «Вернуться к позициям» / «Оставить общую сумму»',
      d2?.yes === 'Вернуться к позициям' && d2?.no === 'Оставить общую сумму', `${d2?.yes} / ${d2?.no}`);
    await page.click('[data-testid="confirm-yes"]');
    await page.waitForTimeout(900);
    const back = await snapChecks(page);
    check('возврат к позициям: итог снова 350 ₽', nf(back.total) === 350, back.total);
    check('возврат к позициям: поля снова редактируемые',
      back.rows.every((r) => r.readOnly === false), back.rows.map((r) => r.readOnly).join(' '));
    check('возврат к позициям: поле общей суммы очищено', back.grand === '', back.grand);

    // 6. Крестик сворачивает блок, reload возвращает.
    await page.locator(`${CHECKS} .icon-mini`).click();
    await page.waitForTimeout(400);
    check('крестик: блок общей суммы скрыт', (await snapChecks(page)).totalEntry === false);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector(CHECKS + ' .row-item', { timeout: 20000 });
    await page.waitForTimeout(1000);
    check('крестик: после reload блок снова виден', (await snapChecks(page)).totalEntry === true);

    // 7. Пустой поиск.
    await page.fill(`${CHECKS} .search-wrap .inp`, 'zzz');
    await page.waitForTimeout(400);
    const empty = await snapChecks(page);
    // k1665: в пустом блоке теперь ещё и CTA «К магазину» - проверяем начало текста.
    check('пустой поиск: «Нет позиций для чека»', (empty.empty ?? '').startsWith('Нет позиций для чека'), empty.empty);
    check('пустой поиск: строк 0', empty.count === 0, empty.count);
    check('пустой поиск: подсказка «Осталось ввести: 0 из 0»',
      empty.hint === 'Осталось ввести: 0 из 0', empty.hint);
    await page.fill(`${CHECKS} .search-wrap .inp`, '');
    await page.waitForTimeout(300);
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
