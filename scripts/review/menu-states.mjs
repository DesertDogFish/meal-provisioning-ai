/**
 * Проба ревью: ① Меню (`scripts/review/`).
 *
 * Что проверяет:
 *   1. пустой день на новом походе: блок дня есть, «Блюд нет — добавьте первое», строк 0;
 *   2. состав дня на походе с данными: строки блюд, счётчик дня совпадает со строками,
 *      у строки есть тип приёма и название;
 *   3. состав блюда открывается кликом по строке (модалка «Состав блюда» со строками
 *      ингредиентов) и закрывается;
 *   4. офлайн: баннер «Нет связи…» виден, меню продолжает показывать блюда; после возврата
 *      сети баннера нет;
 *   5. ошибка: API похода заблокирован → «Не удалось загрузить данные» и рабочая
 *      «Повторить»; после разблокировки повтор открывает меню.
 *
 * Походы не мутируются: пустой/ошибочный день — на ВРЕМЕННЫХ походах (удаляются в finally),
 * состав и офлайн — на полигоне 37 только чтением. Блюдо в временный поход НЕ добавляется:
 * удаление похода с добавленным блюдом падает 409 DATA_CONFLICT (trip-снапшоты ингредиентов
 * держит recipe_ingredients), это баг бэкенда, а не повод оставить мусорный поход.
 *
 * Параметры:
 *   --width 390|1440   ширина окна (по умолчанию 390)
 *   --mode real        режим (по умолчанию real: нужен API для временного похода)
 *
 * Пример: node scripts/review/menu-states.mjs
 * Exit: 0 — все пункты PASS, 1 — были FAIL.
 */
import {
  check, closeApp, finish, guardTrip, openApp, parseProbeArgs, polygonReminder,
} from './lib/harness.mjs';
import {
  createTempTrip, deleteTempTrip, openStage,
} from './lib/temp-trip.mjs';
import {
  blockApi, countOf, gotoPath, isVisible, retryError, snapStates, textOf, unblockApi, withOffline,
} from './lib/screen-probe.mjs';

const USAGE = `проба ① «Меню»

  node scripts/review/menu-states.mjs [--width 390|1440] [--mode real]

  --width   390 (по умолчанию) или 1440
  --mode    real (по умолчанию; временный поход создаётся через API)
`;
const opts = parseProbeArgs({ usage: USAGE, defaultMode: 'real' });
const MENU = '[data-testid="m-trip-menu"]';
const DAY = '[data-testid^="m-day-"]';
const MEAL = '[data-testid="m-meal-row"]';

async function main() {
  const app = await openApp(opts);
  const tempTrips = [];
  try {
    const { page, mode, width } = app;
    console.log(`проба menu-states: ${mode} · ${width}px`);

    // 1) пустой день на временном походе (без блюда: такой поход удаляется)
    const empty = await createTempTrip(page, 'menu-states-empty');
    check('временный поход создан', [200, 201].includes(empty.status) && !!empty.id,
      `POST /trips → ${empty.status}, id=${empty.id}`);
    if (!empty.id) return;
    tempTrips.push(empty.id);
    await guardTrip(page, String(empty.id), mode);
    const opened = await gotoPath(page, `/trips/${empty.id}?stage=menu`, MENU);
    check('экран ① «Меню» открылся', opened, opened ? '' : 'нет [data-testid=m-trip-menu]');
    if (!opened) return;
    check('день похода есть в меню', (await countOf(page, DAY)) === 1, `дней: ${await countOf(page, DAY)}`);
    check('пустой день говорит, что делать', (await textOf(page, '.day-empty')).includes('Блюд нет'),
      await textOf(page, '.day-empty'));
    check('в пустом дне нет строк блюд', (await countOf(page, MEAL)) === 0, `строк: ${await countOf(page, MEAL)}`);

    // 2) состав дня на полигоне (только чтение)
    const trip = String(opts.trip);
    await guardTrip(page, trip, mode);
    await openStage(page, trip, 'menu', MENU);
    const rows = await countOf(page, MEAL);
    const dayCounts = await page.$$eval('.day-label-cnt', (els) => els.map((e) => parseInt(String(e.textContent || '0'), 10) || 0)).catch(() => []);
    const sumDays = dayCounts.reduce((a, b) => a + b, 0);
    check('состав дня: строки блюд и сумма счётчиков дней совпадают', rows > 0 && sumDays === rows,
      `строк: ${rows}, по дням: [${dayCounts.join(', ')}]`);
    const mealText = rows ? await textOf(page, MEAL) : '';
    check('строка блюда: тип приёма и название', /Завтрак|Обед|Ужин|Перекус/.test(mealText) && mealText.length > 6,
      `«${mealText}»`);

    // 3) состав блюда (модалка) — ждём строки, а не только заголовок
    if (rows) {
      await page.locator(MEAL).first().click();
      const dialog = '[role="dialog"][aria-label="Состав блюда"]';
      const dialogOpen = await page.waitForSelector(dialog, { timeout: 15000 }).then(() => true).catch(() => false);
      const compRows = await page.waitForSelector('.meal-comp-modal .comp-row', { timeout: 15000 }).then(() => true).catch(() => false);
      const compCount = await countOf(page, '.meal-comp-modal .comp-row');
      check('состав блюда открылся и в нём есть ингредиенты', dialogOpen && compRows && compCount > 0,
        `диалог: ${dialogOpen}, строк состава: ${compCount}`);
      if (dialogOpen) {
        await page.getByRole('button', { name: 'Закрыть' }).first().click().catch(() => {});
        await page.waitForTimeout(500);
        check('состав блюда закрылся', !(await isVisible(page, dialog)), '');
      }
    }

    // 4) офлайн-баннер над работающим экраном (полигон, без мутаций)
    const offline = await withOffline(page, async () => snapStates(page, MENU));
    check('офлайн: баннер «нет связи» виден', offline.offline && offline.offlineText.includes('Нет связи'),
      offline.offlineText || 'баннера нет');
    check('офлайн: меню продолжает показывать блюда', (await countOf(page, MEAL)) === rows,
      `строк: ${await countOf(page, MEAL)}, было ${rows}`);
    const online = await snapStates(page, MENU);
    check('после возврата сети баннер исчез', !online.offline, online.offline ? 'баннер остался' : '');

    // 5) ошибка загрузки и рабочая «Повторить» на ВТОРОМ походе (кэша ещё нет)
    const second = await createTempTrip(page, 'menu-states-error');
    check('второй временный поход создан', [200, 201].includes(second.status) && !!second.id,
      `POST /trips → ${second.status}, id=${second.id}`);
    if (!second.id) return;
    tempTrips.push(second.id);
    const pattern = `**/api/v1/trips/${second.id}**`;
    await blockApi(page, pattern);
    await gotoPath(page, `/trips/${second.id}?stage=menu`, null);
    const errText = await textOf(page, 'p[style*="fire"]');
    check('ошибка загрузки: текст и кнопка «Повторить»', errText.includes('Не удалось загрузить данные')
      && (await isVisible(page, '[data-testid="trip-error-retry"]')), `«${errText}»`);
    await unblockApi(page, pattern);
    const retried = await retryError(page, '[data-testid="trip-error-retry"]');
    const recovered = await page.waitForSelector(MENU, { timeout: 20000 }).then(() => true).catch(() => false);
    check('«Повторить» после разблокировки открывает меню', retried && recovered,
      `нажата: ${retried}, меню: ${recovered}`);
  } finally {
    for (const id of tempTrips) {
      const gone = await deleteTempTrip(app.page, id).catch(() => null);
      check(`временный поход ${id} удалён`, gone?.gone === 404,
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
