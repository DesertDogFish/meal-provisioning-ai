/**
 * Проба ревью: экран «Продукты» (`scripts/review/`).
 *
 * Что проверяет (только чтение; нужен ADMIN — review@provision.app им является):
 *   1. экран открылся: шапка «Продукты» и строки продуктов;
 *   2. строка продукта: название, категория/единица, подсказка цены или использования;
 *   3. поиск по названию фильтрует строки, очистка возвращает исходное число;
 *   4. пустой поиск: «Ничего не найдено. Измените запрос или категорию.»;
 *   5. офлайн: баннер «Нет связи…», строки на месте; после возврата сети баннера нет.
 *
 * Параметры:
 *   --width 390|1440   ширина окна (по умолчанию 390)
 *   --mode real|mock   режим (по умолчанию real; в mock нужен ADMIN-вход admin@provision.app)
 *
 * Пример: node scripts/review/products-screen.mjs
 * Exit: 0 — все пункты PASS, 1 — были FAIL.
 */
import { check, closeApp, finish, openApp, parseProbeArgs } from './lib/harness.mjs';
import { countOf, gotoPath, snapStates, textOf, withOffline } from './lib/screen-probe.mjs';

const USAGE = `проба «Продукты»

  node scripts/review/products-screen.mjs [--width 390|1440] [--mode real|mock]

  --width   390 (по умолчанию) или 1440
  --mode    real (по умолчанию) или mock (ADMIN: MOCK_EMAIL=admin@provision.app)
`;
const opts = parseProbeArgs({ usage: USAGE, defaultMode: 'real' });
const ROW = '[data-testid="product-row"]';
const SEARCH = 'input[aria-label="Поиск продукта"]';

async function main() {
  const app = await openApp(opts);
  try {
    const { page, mode, width } = app;
    console.log(`проба products-screen: ${mode} · ${width}px`);
    const opened = await gotoPath(page, '/products', '[data-testid="m-products"]');
    check('«Продукты» открылись', opened && (await textOf(page, '[data-testid="m-products"] .topbar h1')).includes('Продукты'),
      await textOf(page, '[data-testid="m-products"] .topbar h1'));
    if (!opened) return;
    const total = await countOf(page, ROW);
    check('строки продуктов есть', total > 0, `строк: ${total}`);
    const firstRow = await textOf(page, ROW);
    check('строка продукта: название, категория и единица', firstRow.length > 3 && /·/.test(firstRow),
      `«${firstRow.slice(0, 120)}»`);

    // поиск
    const firstName = firstRow.split('·')[0].trim();
    const needle = firstName.slice(0, Math.min(6, firstName.length));
    await page.fill(SEARCH, needle);
    await page.waitForTimeout(600);
    const foundTexts = await page.$$eval(ROW, (els) => els.map((e) => String(e.textContent || '').toLowerCase()));
    check('поиск фильтрует продукты', foundTexts.length >= 1 && foundTexts.length <= total
      && foundTexts.every((t) => t.includes(needle.toLowerCase())),
      `«${needle}»: ${foundTexts.length} из ${total}`);
    await page.fill(SEARCH, '');
    await page.waitForTimeout(500);
    check('очистка поиска вернула строки', (await countOf(page, ROW)) === total, `строк: ${await countOf(page, ROW)}`);

    // пустой поиск
    await page.fill(SEARCH, 'zzzz-нет-такого');
    await page.waitForTimeout(600);
    const emptyText = await textOf(page, '[data-testid="m-products"] .empty');
    check('пустой поиск: текст и 0 строк', emptyText.includes('Ничего не найдено') && (await countOf(page, ROW)) === 0,
      `«${emptyText}», строк: ${await countOf(page, ROW)}`);
    await page.fill(SEARCH, '');
    await page.waitForTimeout(500);

    // офлайн
    const before = await countOf(page, ROW);
    const offline = await withOffline(page, async () => snapStates(page));
    check('офлайн: баннер «нет связи» виден', offline.offline && offline.offlineText.includes('Нет связи'),
      offline.offlineText || 'баннера нет');
    check('офлайн: продукты на месте', (await countOf(page, ROW)) === before, `строк: ${await countOf(page, ROW)}`);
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
