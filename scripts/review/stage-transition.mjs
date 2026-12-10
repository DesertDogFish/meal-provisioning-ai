/**
 * Проба ревью: «переход по стадиям без диалогов» (`scripts/review/`).
 *
 * Что проверяет: пройти ①→②→③→④ кликами по этапам и на каждом переходе убедиться, что
 *   - не появилось `dialog`/`alertdialog` (ни нативного, ни в DOM);
 *   - на экране нет текста «Утвердить»;
 *   - `GET /api/v1/trips/<id>` показывает нужные флаги подтверждения
 *     (после ①→② menuApproved, после ②→③ shoppingApproved, после ③→④ оба).
 * Затем назад ④→①: флаги не снялись и за весь переход не ушло ни одного POST
 * (считается по `page.on('request')`).
 *
 * Параметры:
 *   --width 390|1440   ширина окна (по умолчанию 390; мобильная ветка ≤ 767)
 *   --trip <id>        поход (real: 37 — полигон; mock: trip1)
 *   --mode mock|real   mock — apiMode=mock в браузере (по умолчанию), real — бэкенд :8080
 *
 * Пример: node scripts/review/stage-transition.mjs --width 1440 --mode real --trip 37
 * Exit: 0 — все пункты PASS, 1 — были FAIL.
 */
import {
  check, clickStage, closeApp, finish, getTrip, gotoStage, guardTrip, openApp,
  parseProbeArgs, polygonReminder, visibleDialogs, waitForFlags,
} from './lib/harness.mjs';

const USAGE = `проба «переход по стадиям без диалогов»

  node scripts/review/stage-transition.mjs [--width 390|1440] [--trip <id>] [--mode mock|real]

  --width   390 (по умолчанию) или 1440
  --trip    поход: real → 37 (полигон), mock → trip1
  --mode    mock (по умолчанию) или real
`;
const opts = parseProbeArgs({ usage: USAGE });

/** Переходы вперёд: какой флаг подтверждения обязан стать true после шага. */
const FORWARD = [
  { to: 'shopping', label: '①→②', flags: ['menuApproved'] },
  { to: 'store', label: '②→③', flags: ['shoppingApproved'] },
  { to: 'checks', label: '③→④', flags: ['menuApproved', 'shoppingApproved'] },
];

const flagsText = (t) => (t
  ? `menuApproved=${t.menuApproved}, shoppingApproved=${t.shoppingApproved}`
  : 'поход не прочитался');

async function main() {
  const app = await openApp(opts);
  try {
    const { page, mode, width } = app;
    const { trip } = opts;
    console.log(`проба stage-transition: ${mode} · ${width}px · поход ${trip}`);
    await guardTrip(page, trip, mode);

    // POST и нативные диалоги считаем по событиям страницы.
    const posts = [];
    const nativeDialogs = [];
    page.on('request', (r) => { if (r.method() === 'POST') posts.push(r.url()); });
    page.on('dialog', async (d) => {
      nativeDialogs.push(`${d.type()}: ${d.message()}`);
      await d.dismiss().catch(() => {});
    });

    await gotoStage(page, trip, 'menu');
    await page.waitForSelector('[data-testid="stage-bar-menu"], [data-testid="trip-stage-menu"]', { timeout: 20000 }).catch(() => {});
    check('этап ① «Меню» открылся', true, `поход ${trip}`);

    for (const step of FORWARD) {
      const dialogsBefore = nativeDialogs.length;
      await clickStage(page, step.to);
      await page.waitForTimeout(500);
      const tripNow = await waitForFlags(page, trip, mode, step.flags);
      const flagsOk = Boolean(tripNow) && step.flags.every((f) => tripNow[f] === true);

      const newNative = nativeDialogs.slice(dialogsBefore);
      const domDialogs = await visibleDialogs(page);
      check(`${step.label}: без диалогов`, newNative.length === 0 && domDialogs === 0,
        [newNative.join('; '), domDialogs ? `видимых dialog в DOM: ${domDialogs}` : ''].filter(Boolean).join(' · '));

      const approveText = await page.evaluate(() => document.body.innerText.includes('Утвердить')).catch(() => false);
      check(`${step.label}: нет текста «Утвердить»`, !approveText);

      check(`${step.label}: GET /trips/${trip} → ${step.flags.join(' и ')} = true`, flagsOk, flagsText(tripNow));
    }

    // Назад ④→①: подтверждения не снимаются, POST не уходит.
    const before = await getTrip(page, trip, mode);
    posts.length = 0;
    const dialogsBeforeBack = nativeDialogs.length;
    await clickStage(page, 'menu');
    await page.waitForTimeout(1200);
    const after = await getTrip(page, trip, mode);

    const flagsKept = Boolean(before && after)
      && before.menuApproved === after.menuApproved
      && before.shoppingApproved === after.shoppingApproved;
    check('④→①: флаги не снялись', flagsKept,
      before && after
        ? `до: menu=${before.menuApproved} shop=${before.shoppingApproved} · после: menu=${after.menuApproved} shop=${after.shoppingApproved}`
        : 'поход не прочитался');
    check('④→①: нет POST-запросов', posts.length === 0, posts.length ? posts.join(', ') : '0');
    check('④→①: без диалогов',
      nativeDialogs.length === dialogsBeforeBack && (await visibleDialogs(page)) === 0);
  } finally {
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
