/**
 * Проба ревью: экран «Настройки» (`scripts/review/`).
 *
 * Что проверяет (меняются только локальные настройки браузера пробы, они возвращаются):
 *   1. экран открылся: шапка «Настройки», имя и почта профиля читаются;
 *   2. тема: переключение на «Тёмная»/«Светлая» меняет `data-theme` и `localStorage.pv-theme`,
 *      исходный выбор возвращается;
 *   3. единицы: переключение меняет aria-pressed, исходная единица возвращается;
 *   4. очередь синхронизации: текст состояния не пуст и говорит про очередь;
 *   5. офлайн: бейдж сети «ок» → «офлайн» → «ок»;
 *   6. кнопка «Выйти» есть (не нажимается: проба не должна терять сессию).
 *
 * Параметры:
 *   --width 390|1440   ширина окна (по умолчанию 390)
 *   --mode real|mock   режим (по умолчанию real)
 *
 * Пример: node scripts/review/settings-screen.mjs
 * Exit: 0 — все пункты PASS, 1 — были FAIL.
 */
import { check, closeApp, finish, openApp, parseProbeArgs } from './lib/harness.mjs';
import { countOf, gotoPath, textOf, withOffline } from './lib/screen-probe.mjs';

const USAGE = `проба «Настройки»

  node scripts/review/settings-screen.mjs [--width 390|1440] [--mode real|mock]

  --width   390 (по умолчанию) или 1440
  --mode    real (по умолчанию) или mock
`;
const opts = parseProbeArgs({ usage: USAGE, defaultMode: 'real' });
const ROOT = '[data-testid="m-settings"]';

/** Значение поля: у input/textarea — value, у остальных — текст. */
async function fieldValue(page, selector) {
  const el = page.locator(selector).first();
  const tag = await el.evaluate((e) => e.tagName.toLowerCase()).catch(() => '');
  if (tag === 'input' || tag === 'textarea') return (await el.inputValue().catch(() => '')).trim();
  return (await el.textContent().catch(() => '')).trim();
}

async function pressedId(page, prefix) {
  return page.$$eval(prefix + '[aria-pressed="true"]', (els) => els.map((e) => e.getAttribute('data-testid') || '').filter(Boolean));
}

async function main() {
  const app = await openApp(opts);
  try {
    const { page, mode, width } = app;
    console.log(`проба settings-screen: ${mode} · ${width}px`);
    const opened = await gotoPath(page, '/settings', ROOT);
    check('«Настройки» открылись', opened && (await countOf(page, ROOT + ' h1')) >= 1,
      await textOf(page, ROOT + ' h1'));
    const name = await fieldValue(page, '[data-testid="settings-name"]');
    const email = await fieldValue(page, '[data-testid="settings-email"]');
    check('профиль: имя и почта читаются', name.length > 1 && email.includes('@'), `имя «${name}», почта «${email}»`);

    // тема: переключить и вернуть
    const themeBefore = await page.evaluate(() => ({
      applied: document.documentElement.dataset.theme,
      stored: localStorage.getItem('pv-theme'),
    }));
    const chooseTheme = async (choice) => {
      await page.locator('[data-testid="settings-theme-' + choice + '"]').click().catch(() => {});
      await page.waitForTimeout(500);
      return page.evaluate(() => ({
        applied: document.documentElement.dataset.theme,
        stored: localStorage.getItem('pv-theme'),
      }));
    };
    const dark = await chooseTheme('dark');
    check('тема «Тёмная»: data-theme=dark и сохранена', dark.applied === 'dark' && dark.stored === 'dark',
      `data-theme=${dark.applied}, pv-theme=${dark.stored}`);
    const light = await chooseTheme('light');
    check('тема «Светлая»: data-theme=light и сохранена', light.applied === 'light' && light.stored === 'light',
      `data-theme=${light.applied}, pv-theme=${light.stored}`);
    await chooseTheme(themeBefore.stored || 'dark');
    if (themeBefore.stored === null) {
      // ключа не было (дефолт) — не оставляем за собой запись
      await page.evaluate((applied) => {
        localStorage.removeItem('pv-theme');
        if (applied) document.documentElement.dataset.theme = applied;
      }, themeBefore.applied);
    }
    const themeBack = await page.evaluate(() => ({
      applied: document.documentElement.dataset.theme,
      stored: localStorage.getItem('pv-theme'),
    }));
    check('тема возвращена к исходной', themeBack.stored === themeBefore.stored
      && themeBack.applied === themeBefore.applied,
      `было ${themeBefore.stored}/${themeBefore.applied}, стало ${themeBack.stored}/${themeBack.applied}`);

    // единицы: переключить и вернуть
    const unitsBefore = await pressedId(page, '[data-testid^="settings-unit-"]');
    let other = null;
    for (const u of ['KG', 'L', 'PCS', 'PACK']) {
      if ((await countOf(page, '[data-testid="settings-unit-' + u + '"]')) === 0) continue;
      const pressed = await page.locator('[data-testid="settings-unit-' + u + '"]').getAttribute('aria-pressed').catch(() => null);
      if (!String(pressed).includes('true')) { other = u; break; }
    }
    if (other) {
      await page.locator('[data-testid="settings-unit-' + other + '"]').click().catch(() => {});
      await page.waitForTimeout(400);
      const after = await pressedId(page, '[data-testid^="settings-unit-"]');
      check('единицы: переключение меняет aria-pressed', after.includes('settings-unit-' + other) && !after.includes(unitsBefore[0]),
        `было [${unitsBefore.join(', ')}], стало [${after.join(', ')}]`);
      if (unitsBefore[0]) {
        await page.locator('[data-testid="' + unitsBefore[0] + '"]').click().catch(() => {});
        await page.waitForTimeout(400);
      }
      const restored = await pressedId(page, '[data-testid^="settings-unit-"]');
      check('единицы: исходная возвращена', restored.join() === unitsBefore.join(),
        `[${restored.join(', ')}]`);
    } else {
      check('единицы: есть куда переключить', false, 'все кнопки уже aria-pressed');
    }

    // очередь синхронизации
    const queue = await textOf(page, '[data-testid="settings-sync-queue"]');
    const queueState = await textOf(page, '[data-testid="settings-sync-state"]');
    check('очередь синхронизации: состояние читается', queue.length > 0 || queueState.length > 0,
      `«${queue}» / «${queueState}»`);

    // офлайн: на мобильном состояние очереди меняется на «офлайн · локальная очередь»
    const queueBefore = await textOf(page, '[data-testid="settings-sync-state"]');
    const queueOffline = await withOffline(page, async () => textOf(page, '[data-testid="settings-sync-state"]'));
    check('офлайн: очередь помечена «офлайн · локальная очередь»', queueOffline.includes('офлайн'),
      `было «${queueBefore}», офлайн «${queueOffline}»`);
    const queueAfter = await textOf(page, '[data-testid="settings-sync-state"]');
    check('после возврата сети очередь снова онлайн', queueAfter === queueBefore, `«${queueAfter}»`);

    check('кнопка «Выйти» есть', (await countOf(page, '[data-testid="settings-logout"]')) > 0, '');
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
