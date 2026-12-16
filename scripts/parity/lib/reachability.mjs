/**
 * Проверка достижимости целевого экрана приложения (k4008):
 * перед сбором метрик/скринов приложение должно реально дойти до экрана,
 * а не показать /login, лоадер или редирект.
 */

/** Путь ожидаемого маршрута без query/hash. */
export function expectedPath(route) {
  return String(route || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
}

/** Это страница входа? */
export function isLoginUrl(url) {
  try {
    const pathname = new URL(String(url)).pathname;
    return pathname === '/login' || pathname.startsWith('/login/');
  } catch {
    const raw = String(url || '');
    return /(^|\/)login(\/|$|\?|#)/.test(raw);
  }
}

/**
 * Чистая оценка готовности экрана.
 * @param {{url?: string, route?: string, markerFound?: boolean, loginForm?: boolean, loaderVisible?: boolean}} s
 * @returns {{ok: boolean, reason: string}}
 */
export function assessScreenReady(s = {}) {
  const url = String(s.url || '');
  const want = s.route ? expectedPath(s.route) : '';
  const loginExpected = want === '/login';
  if (!loginExpected && isLoginUrl(url)) return { ok: false, reason: 'открыт /login — сессия истекла или вход не выполнен' };
  if (!loginExpected && s.loginForm) return { ok: false, reason: 'на странице форма входа (не целевой экран)' };
  if (want) {
    let actual;
    try { actual = new URL(url).pathname.replace(/\/+$/, '') || '/'; } catch { actual = ''; }
    if (actual && actual !== want) {
      return { ok: false, reason: 'URL ' + actual + ' не совпадает с маршрутом ' + want };
    }
  }
  if (s.loaderVisible) return { ok: false, reason: 'виден .page-loader — экран не догрузился' };
  if (s.markerFound === false) return { ok: false, reason: 'нет маркера целевого экрана' };
  return { ok: true, reason: '' };
}

/**
 * Ожидание готовности целевого экрана в реальном браузере.
 * Не бросает исключение: возвращает ok=false с причиной, чтобы гейт упал с явным сообщением.
 */
export async function waitForScreenReady(page, { route, waitApp, timeout = 20000 } = {}) {
  if (waitApp) {
    await page.waitForSelector(waitApp, { timeout }).catch(() => {});
  }
  const state = await page.evaluate(() => {
    const visible = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
    };
    const loader = document.querySelector('.page-loader');
    let loaderVisible = false;
    if (loader) {
      const cs = getComputedStyle(loader);
      loaderVisible = cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
    }
    const loginForm = Boolean(document.querySelector('#login-email, #login-password, .auth-submit') && document.querySelector('.auth-submit') && visible(document.querySelector('.auth-submit')));
    const marker = false;
    return { loaderVisible, loginForm, marker, url: location.href };
  }).catch(() => ({ loaderVisible: false, loginForm: false, marker: false, url: page.url() }));
  let markerFound;
  if (waitApp) {
    markerFound = await page.evaluate((sel) => Boolean(document.querySelector(sel)), waitApp).catch(() => false);
  }
  const res = assessScreenReady({
    url: state.url || page.url(),
    route,
    markerFound: waitApp ? markerFound : true,
    loginForm: state.loginForm,
    loaderVisible: state.loaderVisible,
  });
  if (!res.ok && waitApp && !isLoginUrl(state.url || page.url())) {
    // маркер мог появиться после догрузки: одна повторная проверка без перезагрузки
    const again = await page.waitForSelector(waitApp, { timeout: 5000 }).then(() => true).catch(() => false);
    if (again) return { ok: true, reason: '', url: page.url() };
  }
  return { ...res, url: state.url || page.url() };
}
