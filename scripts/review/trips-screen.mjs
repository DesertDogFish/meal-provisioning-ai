/**
 * Проба ревью: экран «Походы» (`scripts/review/`).
 *
 * Что проверяет (только чтение, данные не мутируются):
 *   1. экран открылся: шапка «Походы», карточек походов ≥ 1;
 *   2. карточка: название, «чел», этап/прогресс (или «меню не собрано»);
 *   3. фильтр-табы Все/Активные/Готовые/Прошлые: «Готовые» оставляет только готовые,
 *      «Все» возвращает исходное число;
 *   4. поиск по названию фильтрует карточки, очистка возвращает все;
 *   5. пусто: API списка отвечает [], кэш списка очищен → «Походов нет» + «Создать поход»;
 *   6. ошибка: API списка заблокирован → «Не удалось загрузить данные» + рабочая «Повторить»;
 *   7. офлайн: баннер «Нет связи…», карточки на месте; после возврата сети баннера нет.
 *
 * Параметры:
 *   --width 390|1440   ширина окна (по умолчанию 390)
 *   --mode real|mock   режим (по умолчанию real)
 *
 * Пример: node scripts/review/trips-screen.mjs
 * Exit: 0 — все пункты PASS, 1 — были FAIL.
 */
import { check, closeApp, finish, openApp, parseProbeArgs } from './lib/harness.mjs';
import { countOf, gotoPath, norm, retryError, snapStates, textOf, withOffline } from './lib/screen-probe.mjs';

const USAGE = `проба «Походы»

  node scripts/review/trips-screen.mjs [--width 390|1440] [--mode real|mock]

  --width   390 (по умолчанию) или 1440
  --mode    real (по умолчанию) или mock
`;
const opts = parseProbeArgs({ usage: USAGE, defaultMode: 'real' });
const CARD = '[data-testid^="trip-card-"]';
const SEARCH = 'input[aria-label="Найти поход"]';
const LIST_API = /\/api\/v1\/trips(\?.*)?$/;

async function cardCount(page) { return countOf(page, CARD); }
async function waitCards(page, timeout = 20000) {
  return page.waitForSelector(CARD, { timeout }).then(() => true).catch(() => false);
}

async function main() {
  const app = await openApp(opts);
  try {
    const { page, mode, width } = app;
    console.log(`проба trips-screen: ${mode} · ${width}px`);
    const opened = await gotoPath(page, '/trips', '[data-testid="m-trips-head"]');
    check('«Походы» открылись', opened && (await textOf(page, '[data-testid="m-trips-head"] h1')).includes('Походы'),
      await textOf(page, '[data-testid="m-trips-head"] h1'));
    const total = await cardCount(page);
    check('карточки походов есть', total >= 1, `карточек: ${total}`);
    const firstCard = norm(await page.locator(CARD).first().textContent().catch(() => ''));
    check('карточка: название, люди и прогресс', firstCard.length > 10 && firstCard.includes('чел')
      && /Этап|меню не собрано/.test(firstCard), `«${firstCard.slice(0, 120)}»`);

    // фильтр-табы
    const tabs = page.locator('.seg[role="tablist"] [role="tab"]');
    check('фильтр: четыре таба', (await tabs.count()) === 4, `табов: ${await tabs.count()}`);
    await page.getByRole('tab', { name: 'Готовые', exact: true }).click().catch(() => {});
    await page.waitForTimeout(500);
    const readyCards = await cardCount(page);
    const readyTexts = await page.$$eval(CARD, (els) => els.map((e) => String(e.textContent || '').replace(/\s+/g, ' ').trim()));
    check('«Готовые» оставляет только готовые', readyCards <= total && readyTexts.every((t) => t.includes('Готов к походу')),
      `готовых: ${readyCards} из ${total}`);
    await page.getByRole('tab', { name: 'Все', exact: true }).click().catch(() => {});
    await page.waitForTimeout(400);
    check('«Все» возвращает все карточки', (await cardCount(page)) === total, `карточек: ${await cardCount(page)}`);

    // поиск
    const title = norm(await page.locator(CARD + ' .card-title').first().textContent().catch(() => ''));
    const needle = title.slice(0, Math.min(8, title.length));
    await page.fill(SEARCH, needle);
    await page.waitForTimeout(500);
    const found = await page.$$eval(CARD, (els) => els.map((e) => String(e.textContent || '').toLowerCase()));
    check('поиск фильтрует карточки по названию', found.length >= 1 && found.every((t) => t.includes(needle.toLowerCase())),
      `«${needle}»: ${found.length} из ${total}`);
    await page.fill(SEARCH, '');
    await page.waitForTimeout(400);
    check('очистка поиска вернула карточки', (await cardCount(page)) === total, `карточек: ${await cardCount(page)}`);

    // пусто: API отвечает [], кэш списка очищен
    await page.route(LIST_API, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    await page.evaluate(() => localStorage.removeItem('trips-cache-v1'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    const emptyVisible = await page.waitForSelector('[data-testid="trips-empty"]', { timeout: 20000 }).then(() => true).catch(() => false);
    const emptyText = await textOf(page, '[data-testid="trips-empty"]');
    check('пусто: «Походов нет» и действие «Создать поход»', emptyVisible && emptyText.includes('Походов нет') && emptyText.includes('Создать поход'),
      `«${emptyText}»`);
    await page.unroute(LIST_API);
    await page.reload({ waitUntil: 'domcontentloaded' });
    check('после снятия пустого ответа карточки вернулись', await waitCards(page), `карточек: ${await cardCount(page)}`);

    // ошибка: кэш очищен, API заблокирован
    await page.evaluate(() => localStorage.removeItem('trips-cache-v1'));
    await page.route(LIST_API, (route) => route.abort());
    await page.reload({ waitUntil: 'domcontentloaded' });
    const err = await page.waitForSelector('[data-testid="screen-error"]', { timeout: 20000 }).then(() => true).catch(() => false);
    const errText = await textOf(page, '[data-testid="screen-error"]');
    check('ошибка: текст и кнопка «Повторить»', err && errText.includes('Не удалось загрузить данные'),
      `«${errText}»`);
    await page.unroute(LIST_API);
    const retried = await retryError(page);
    check('«Повторить» возвращает список', retried && await waitCards(page), `карточек: ${await cardCount(page)}`);

    // офлайн-баннер
    const beforeOffline = await cardCount(page);
    const offline = await withOffline(page, async () => snapStates(page));
    check('офлайн: баннер «нет связи» виден', offline.offline && offline.offlineText.includes('Нет связи'),
      offline.offlineText || 'баннера нет');
    check('офлайн: карточки на месте', (await cardCount(page)) === beforeOffline,
      `карточек: ${await cardCount(page)}`);
    const online = await snapStates(page);
    check('после возврата сети баннер исчез', !online.offline, online.offline ? 'баннер остался' : '');
  } finally {
    await closeApp(app);
  }
}

try {
  await main();
} catch (e) {
  check('проба выполнилась', false, e?.message || String(e));
}
process.exit(finish());
