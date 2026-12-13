/**
 * Проба ревью: экран «Синхронизация» (`scripts/review/`).
 *
 * Что проверяет (свежий контекст: очередь пуста, ничего не мутируется):
 *   1. экран открылся: шапка «Синхронизация», герой и его заголовок;
 *   2. пустая очередь: герой «Всё отправлено» + маркер `sync-empty`;
 *   3. журнал: счётчик 0, скрыт; «Показать» открывает и показывает пустой текст,
 *      «Скрыть» закрывает;
 *   4. «Проверить снова» на пустой очереди не даёт ошибки и не меняет герой;
 *   5. офлайн: герой «Нет связи» и «Правки сохранены…»; после возврата сети снова
 *      «Всё отправлено»;
 *   6. ссылка на настройки синхронизации есть.
 *
 * Параметры:
 *   --width 390|1440   ширина окна (по умолчанию 390)
 *   --mode real|mock   режим (по умолчанию real)
 *
 * Пример: node scripts/review/sync-screen.mjs
 * Exit: 0 — все пункты PASS, 1 — были FAIL.
 */
import { check, closeApp, finish, openApp, parseProbeArgs } from './lib/harness.mjs';
import { countOf, gotoPath, textOf, withOffline } from './lib/screen-probe.mjs';

const USAGE = `проба «Синхронизация»

  node scripts/review/sync-screen.mjs [--width 390|1440] [--mode real|mock]

  --width   390 (по умолчанию) или 1440
  --mode    real (по умолчанию) или mock
`;
const opts = parseProbeArgs({ usage: USAGE, defaultMode: 'real' });
const HERO = '[data-testid="sync-hero-title"]';

async function main() {
  const app = await openApp(opts);
  try {
    const { page, mode, width } = app;
    console.log(`проба sync-screen: ${mode} · ${width}px`);
    const opened = await gotoPath(page, '/sync', '[data-testid="m-sync"]');
    check('«Синхронизация» открылась', opened
      && (await textOf(page, '[data-testid="m-sync"] h1')).includes('Синхронизация'),
      await textOf(page, '[data-testid="m-sync"] h1'));

    const hero = await textOf(page, HERO);
    check('пустая очередь: герой «Всё отправлено»', hero.includes('Всё отправлено'),
      `«${hero}»`);
    check('пустая очередь: маркер sync-empty', (await countOf(page, '[data-testid="sync-empty"]')) > 0, '');

    // журнал
    const journalCount = await textOf(page, '[data-testid="sync-journal-count"]');
    const hiddenBefore = await page.locator('[data-testid="sync-journal"]').isHidden().catch(() => false);
    await page.locator('[data-testid="sync-journal-toggle"]').click();
    await page.waitForTimeout(400);
    const journalText = await textOf(page, '[data-testid="sync-journal"]');
    const openAfter = await page.locator('[data-testid="sync-journal"]').isVisible().catch(() => false);
    check('журнал: счётчик 0 и пустой текст по «Показать»', journalCount === '0' && hiddenBefore && openAfter
      && journalText.includes('Пока пусто'), `счётчик ${journalCount}, текст «${journalText.slice(0, 60)}»`);
    await page.locator('[data-testid="sync-journal-toggle"]').click();
    await page.waitForTimeout(300);
    check('журнал: «Скрыть» закрывает', await page.locator('[data-testid="sync-journal"]').isHidden().catch(() => false), '');

    // «Проверить снова» на пустой очереди
    const runExists = (await countOf(page, '[data-testid="sync-run"]')) > 0;
    if (runExists) await page.locator('[data-testid="sync-run"]').first().click().catch(() => {});
    await page.waitForTimeout(1500);
    const heroAfterRun = await textOf(page, HERO);
    check('«Проверить снова»: без ошибки, герой на месте', runExists
      && (await countOf(page, '[data-testid="sync-error"]')) === 0
      && heroAfterRun.includes('Всё отправлено'), `«${heroAfterRun}»`);

    // офлайн
    const offline = await withOffline(page, async () => ({
      hero: await textOf(page, HERO),
      sub: await textOf(page, '.sync-hero-sub'),
    }));
    check('офлайн: герой «Нет связи» и правки сохранены', offline.hero.includes('Нет связи')
      && offline.sub.includes('Правки сохранены'), `«${offline.hero}» / «${offline.sub}»`);
    const onlineHero = await textOf(page, HERO);
    check('после возврата сети герой снова «Всё отправлено»', onlineHero.includes('Всё отправлено'),
      `«${onlineHero}»`);

    check('ссылка на настройки синхронизации есть', (await countOf(page, '[data-testid="sync-settings-link"]')) > 0, '');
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
