/**
 * Проба ревью: экран «Блюда» (`scripts/review/`).
 *
 * Что проверяет (только чтение):
 *   1. экран категорий открылся: шапка «Блюда», плитки категорий с числами блюд;
 *   2. переход в категорию: сетка блюд и карточки;
 *   3. поиск фильтрует блюда, очистка возвращает исходное число;
 *   4. пустой поиск: текст честно говорит про запрос (не «ещё нет блюд»), есть
 *      действие «Сбросить поиск», и оно возвращает блюда категории (k2536);
 *   5. офлайн: баннер «Нет связи…», сетка продолжает показывать блюда; после возврата сети баннера нет;
 *   6. переключатель вида на корне «Блюд»: рейка → раскладка рейки, список → страница списка,
 *      плитки → экран категорий.
 *
 * Ветка сетевой ошибки пробой не проверяется: при ошибке API экран живёт на локальном
 * каталоге IndexedDB (k314), поэтому «красное» состояние нужно провоцировать очисткой
 * кэша каталога - это отдельный срез, здесь не делал.
 *
 * Параметры:
 *   --width 390|1440   ширина окна (по умолчанию 390)
 *   --mode real|mock   режим (по умолчанию real)
 *
 * Пример: node scripts/review/recipes-screen.mjs
 * Exit: 0 — все пункты PASS, 1 — были FAIL.
 */
import { check, closeApp, finish, openApp, parseProbeArgs } from './lib/harness.mjs';
import { countOf, gotoPath, snapStates, textOf, withOffline } from './lib/screen-probe.mjs';

const USAGE = `проба «Блюда»

  node scripts/review/recipes-screen.mjs [--width 390|1440] [--mode real|mock]

  --width   390 (по умолчанию) или 1440
  --mode    real (по умолчанию) или mock
`;
const opts = parseProbeArgs({ usage: USAGE, defaultMode: 'real' });
const DISH = '[data-testid^="dish-card-"]:not([data-testid*=art]):not([data-testid*=name]):not([data-testid*=select])';
const SEARCH = '[data-testid="dish-search"]';
const CATEGORY_URL = '/recipes?category=sandwiches';

async function openCategory(page) {
  return gotoPath(page, CATEGORY_URL, '[data-testid="dish-grid"]');
}

async function main() {
  const app = await openApp(opts);
  try {
    const { page, mode, width } = app;
    console.log(`проба recipes-screen: ${mode} · ${width}px`);
    // 1) экран категорий
    const opened = await gotoPath(page, '/recipes', '[data-testid="recipe-categories"]');
    check('«Блюда» открылись: шапка и категории', opened
      && (await textOf(page, '[data-testid="recipes-page-head"]')).includes('Блюда'),
      await textOf(page, '[data-testid="recipes-page-head"]'));
    const cats = await page.$$eval('[data-testid^="recipe-category-"]', (els) => els
      .filter((e) => !e.getAttribute('data-testid').includes('count'))
      .map((e) => String(e.textContent || '').replace(/\s+/g, ' ').trim()));
    check('категории: плитки с числами блюд', cats.length >= 2 && cats.some((c) => /\d+\s+блюд/.test(c)),
      `категорий: ${cats.length}, первая: «${cats[0] || ''}»`);

    // 2) категория → сетка блюд
    await openCategory(page);
    const total = await countOf(page, DISH);
    check('категория открылась: сетка и карточки блюд', total > 0, `карточек: ${total}`);

    // 3) поиск
    const firstName = await textOf(page, '[data-testid^="dish-card-name-"]');
    const needle = firstName.slice(0, 5);
    await page.fill(SEARCH, needle);
    await page.waitForTimeout(600);
    const found = await page.$$eval(DISH, (els) => els.map((e) => String(e.textContent || '').toLowerCase()));
    check('поиск фильтрует блюда', found.length >= 1 && found.length <= total
      && found.every((t) => t.includes(needle.toLowerCase())),
      `«${needle}»: ${found.length} из ${total}`);
    await page.fill(SEARCH, '');
    await page.waitForTimeout(500);
    check('очистка поиска вернула все блюда', (await countOf(page, DISH)) === total,
      `карточек: ${await countOf(page, DISH)}`);

    // 4) пустой поиск
    await page.fill(SEARCH, 'zzzz-нет-такого-блюда');
    await page.waitForTimeout(700);
    const emptyVisible = await page.waitForSelector('[data-testid="dish-grid-empty"]', { timeout: 10000 }).then(() => true).catch(() => false);
    const emptyText = await textOf(page, '[data-testid="dish-grid-empty"]');
    const emptyActions = await countOf(page, '[data-testid="dish-grid-empty"] button');
    const emptyResets = await countOf(page, '[data-testid="dish-grid-empty-reset"]');
    check('пустой поиск: пустое состояние показано', emptyVisible && emptyText.length > 0, `«${emptyText}»`);
    // k2536: поиск без совпадений не выдаёт себя за пустую категорию и даёт действие.
    check('пустой поиск: текст про запрос, а не «ещё нет блюд»',
      /ничего не найдено по запросу/i.test(emptyText) && !/ещё нет блюд/i.test(emptyText),
      `«${emptyText}»`);
    check('пустой поиск: есть кнопка «Сбросить поиск»', emptyResets === 1,
      `кнопок сброса: ${emptyResets}, действий всего: ${emptyActions}`);
    if (emptyResets === 1) {
      await page.locator('[data-testid="dish-grid-empty-reset"]').click();
      await page.waitForTimeout(600);
      check('сброс поиска вернул блюда категории', (await countOf(page, DISH)) === total,
        `карточек: ${await countOf(page, DISH)} из ${total}`);
    } else {
      await page.fill(SEARCH, '');
      await page.waitForTimeout(500);
    }

    // 5) офлайн
    const before = await countOf(page, DISH);
    const offline = await withOffline(page, async () => snapStates(page));
    check('офлайн: баннер «нет связи» виден', offline.offline && offline.offlineText.includes('Нет связи'),
      offline.offlineText || 'баннера нет');
    check('офлайн: блюда на месте', (await countOf(page, DISH)) === before, `карточек: ${await countOf(page, DISH)}`);
    const online = await snapStates(page);
    check('после возврата сети баннер исчез', !online.offline, online.offline ? 'баннер остался' : '');

    // 6) переключатель вида на корне (из категории он уводит на общий вид)
    await gotoPath(page, '/recipes', '[data-testid="recipe-categories"]');
    await page.locator('[data-testid="market-view-rail"]').click().catch(() => {});
    await page.waitForTimeout(800);
    check('вид «рейка» переключил раскладку',
      (await page.waitForSelector('[data-testid="market-rail-layout"]', { timeout: 10000 }).then(() => true).catch(() => false)), '');
    await gotoPath(page, '/recipes', '[data-testid="recipe-categories"]');
    await page.locator('[data-testid="market-view-list"]').click().catch(() => {});
    await page.waitForTimeout(800);
    check('вид «список» переключил раскладку', (await countOf(page, '.rm-page--list')) > 0, '');
    await gotoPath(page, '/recipes', '[data-testid="recipe-categories"]');
    await page.locator('[data-testid="market-view-tiles"]').click().catch(() => {});
    await page.waitForTimeout(800);
    check('вид «плитки» вернул экран категорий', (await countOf(page, '[data-testid="recipe-categories"]')) > 0, '');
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
