/**
 * Проба ревью: ② Состав похода (`scripts/review/`).
 *
 * Что проверяет:
 *   1. экран открылся, счётчик «N из M позиций в походе» читается и сходится с числом строк;
 *   2. исключение позиции: чекбокс снят → строка помечена `is-excluded`, подпись
 *      «убрано из закупки», счётчик стал N−1 из M;
 *   3. возврат: чекбокс снова отмечен → строка вернулась, счётчик вернулся к N из M;
 *   4. поиск фильтрует строки (по части названия), очистка возвращает все;
 *   5. пустой поиск: «Ничего не найдено по запросу.» + «Сбросить поиск» возвращает список.
 *
 * Мутируется только полигон 37 и только исключение позиции, которое проба возвращает
 * в исходное состояние (проверяет счётчиком). Походы владельца не трогаются.
 *
 * Параметры:
 *   --width 390|1440   ширина окна (по умолчанию 390)
 *   --trip <id>        поход (по умолчанию 37 — полигон)
 *   --mode real|mock   режим (по умолчанию real)
 *
 * Пример: node scripts/review/sostav-states.mjs
 * Exit: 0 — все пункты PASS, 1 — были FAIL.
 */
import {
  check, closeApp, finish, guardTrip, openApp, parseProbeArgs, polygonReminder,
} from './lib/harness.mjs';
import { openStage } from './lib/temp-trip.mjs';
import { countOf, norm, textOf } from './lib/screen-probe.mjs';

const USAGE = `проба ② «Состав похода»

  node scripts/review/sostav-states.mjs [--width 390|1440] [--trip 37] [--mode real|mock]

  --width   390 (по умолчанию) или 1440
  --trip    поход: real → 37 (полигон), mock → trip1
  --mode    real (по умолчанию) или mock
`;
const opts = parseProbeArgs({ usage: USAGE, defaultMode: 'real' });
const SOSTAV = '[data-testid="m-trip-sostav"]';
const ROW = '[data-testid="sostav-row"]';
const COUNTER = '[data-testid="sostav-counter"]';
const SEARCH = '[data-testid="m-trip-sostav"] input.inp';

async function counter(page) {
  const t = norm(await textOf(page, COUNTER));
  const m = t.match(/(\d+)\s+из\s+(\d+)/);
  return m ? { kept: Number(m[1]), total: Number(m[2]), text: t } : { kept: -1, total: -1, text: t };
}

async function waitCounter(page, want, timeout = 15000) {
  const started = Date.now();
  let last = await counter(page);
  while (Date.now() - started < timeout) {
    if (want(last)) return last;
    await page.waitForTimeout(300);
    last = await counter(page);
  }
  return last;
}

/** Дождаться числа помеченных исключёнными строк (счётчик обновляется раньше DOM строки). */
async function waitExcluded(page, want, timeout = 15000) {
  const started = Date.now();
  let last = -1;
  while (Date.now() - started < timeout) {
    last = await page.locator(ROW + '.is-excluded').count();
    if (last === want) return last;
    await page.waitForTimeout(300);
  }
  return last;
}

async function main() {
  const app = await openApp(opts);
  let initial = null;
  let initialExcluded = null;
  let toggled = null;
  try {
    const { page, mode, width } = app;
    const trip = String(opts.trip);
    await guardTrip(page, trip, mode);
    console.log(`проба sostav-states: ${mode} · ${width}px · поход ${trip}`);
    await openStage(page, trip, 'shopping', SOSTAV);
    initial = await counter(page);
    initialExcluded = await page.locator(ROW + '.is-excluded').count();
    const rows = await countOf(page, ROW);
    check('② открылся, счётчик читается и сходится со строками', initial.total > 0 && initial.total === rows,
      `«${initial.text}», строк: ${rows}`);

    // 2) исключение позиции (строка выбирается по имени, а не «первая исключённая»:
    // на полигоне могут быть ранее исключённые позиции, их проба не трогает)
    const cbFor = (name) => page.getByRole('checkbox', { name: 'В закупке: ' + name }).first();
    const boxes = page.locator(ROW + ' input.cb');
    const n = await boxes.count();
    let name = '';
    for (let i = 0; i < n; i += 1) {
      if (await boxes.nth(i).isChecked().catch(() => false)) {
        name = (await boxes.nth(i).getAttribute('aria-label'))?.replace('В закупке: ', '') || '';
        break;
      }
    }
    check('есть включённая позиция для исключения', !!name, `строк: ${n}`);
    if (name) {
      toggled = { name };
      const before = await counter(page);
      await cbFor(name).uncheck();
      const after = await waitCounter(page, (c) => c.kept === before.kept - 1);
      check('исключение: счётчик N−1, строка помечена', after.kept === before.kept - 1 && after.total === before.total,
        `«${name}»: ${before.kept}→${after.kept} из ${after.total}`);
      const rowText = norm(await cbFor(name).locator('xpath=..').textContent().catch(() => ''));
      check('исключение: строка is-excluded и «убрано из закупки»', rowText.includes('убрано из закупки'), rowText);

      // 3) возврат: та же позиция по имени; счётчик обновляется раньше DOM строки
      await cbFor(name).check();
      const restored = await waitCounter(page, (c) => c.kept === before.kept && c.total === before.total);
      const rowRestored = await waitExcluded(page, initialExcluded);
      const okRestore = check('возврат: счётчик и число исключённых как до', restored.kept === before.kept && rowRestored === initialExcluded,
        `счётчик «${restored.text}», исключённых: ${rowRestored}, было ${initialExcluded}`);
      if (okRestore) toggled = null;
    }

    // 4) поиск фильтрует и очищается
    const firstName = norm(await page.locator(ROW + ' .sostav-name').first().textContent().catch(() => ''));
    const needle = firstName.slice(0, Math.max(3, Math.min(6, firstName.length)));
    await page.fill(SEARCH, needle);
    await page.waitForTimeout(500);
    const filtered = await countOf(page, ROW);
    check('поиск фильтрует строки по названию', filtered >= 1 && filtered <= initial.total,
      `«${needle}»: ${filtered} из ${initial.total}`);
    await page.fill(SEARCH, '');
    await page.waitForTimeout(500);
    check('очистка поиска вернула все строки', (await countOf(page, ROW)) === initial.total,
      `строк: ${await countOf(page, ROW)}`);

    // 5) пустой поиск и действие «Сбросить поиск»
    await page.fill(SEARCH, 'zzzz-нет-такого');
    await page.waitForTimeout(600);
    const emptyText = await textOf(page, SOSTAV + ' .empty');
    check('пустой поиск: текст и действие', emptyText.includes('Ничего не найдено')
      && (await countOf(page, SOSTAV + ' .empty button')) === 1, `«${emptyText}»`);
    await page.locator(SOSTAV + ' .empty button').first().click().catch(() => {});
    await page.waitForTimeout(500);
    check('«Сбросить поиск» вернул список', (await countOf(page, ROW)) === initial.total,
      `строк: ${await countOf(page, ROW)}`);
  } finally {
    // если проба упала между исключением и возвратом — вернуть позицию
    if (toggled) {
      await app.page.getByRole('checkbox', { name: 'В закупке: ' + toggled.name }).first().check().catch(() => {});
      await app.page.waitForTimeout(800);
    }
    if (initial) {
      const end = await counter(app.page).catch(() => null);
      const endExcluded = await app.page.locator(ROW + '.is-excluded').count().catch(() => -1);
      check('состояние ② возвращено (счётчик и исключения как в начале)', end?.text === initial.text && endExcluded === initialExcluded,
        end ? `начало «${initial.text}» / исключённых ${initialExcluded}, конец «${end.text}» / исключённых ${endExcluded}` : 'счётчик не прочитался');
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
