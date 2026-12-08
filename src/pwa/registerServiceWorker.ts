/**
 * Задача 05.12.2026 «офлайн-перезагрузка любой страницы»: регистрация service worker.
 *
 * Вынесено из `main.tsx` в модуль по двум причинам:
 * - логику ретрая/обновления можно покрыть юнит-тестом (falsy-навигатор в
 *   happy-dom не пускает реальную регистрацию в тестах приложения);
 * - `import.meta.env` в модуле, который импортируют тесты, а не в точке входа.
 *
 * Регистрируем только в прод-сборке: в dev воркер кэшировал бы HMR-модули и
 * «залипал» на старых чанках. Ошибки не ломают приложение — PWA улучшение,
 * а не обязательный слой.
 *
 * Почему `updateViaCache: 'none'` и проверка обновлений после загрузки: скрипт
 * воркера отдаётся с `Cache-Control: no-cache`, но HTTP-кэш браузера всё равно
 * может залипнуть на старом `sw.js` — тогда после деплоя новая оболочка не
 * ставится, а старая не умеет отдавать офлайн страницы (`importScripts`
 * стратегий не найден → воркер падает при активации). Явный update() раз в
 * запуск гарантирует, что следующий заход уже идёт с новой версией.
 */

/** Параметры окружения: `import.meta.env` в vitest/happy-dom подменяется в тесте. */
export interface ServiceWorkerEnv {
  isProd: boolean;
  serviceWorker?: ServiceWorkerContainer | null;
  addEventListener?: (type: 'load', listener: () => void) => void;
}

/**
 * Зарегистрировать `/sw.js`. Возвращает промис регистрации или `null`, если
 * PWA не нужен/недоступен (dev, старый браузер, ошибка регистрации).
 */
/**
 * k1058: в нативной оболочке (Capacitor) service worker не нужен и опасен.
 *
 * Ассеты WebView отдаёт локальный сервер Capacitor, поэтому «офлайн» там и так
 * работает; а SW перехватывал навигацию, его собственный fetch к https://localhost
 * падал, и приложение упиралось в «Приложение ещё не закэшировано» — ровно после
 * обновления APK. Чистим старые регистрации и кэши (самовосстановление после
 * прошлых сборок) и больше не регистрируемся.
 */
export async function isNativeShell(): Promise<boolean> {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  try {
    return !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  } catch {
    return false;
  }
}

async function removeServiceWorkerArtifacts(): Promise<void> {
  try {
    const regs = await navigator.serviceWorker?.getRegistrations?.();
    await Promise.all((regs ?? []).map((r) => r.unregister()));
  } catch { /* нет доступа — не блокируем старт */ }
  try {
    const keys = await caches?.keys?.();
    await Promise.all((keys ?? []).map((k) => caches.delete(k)));
  } catch { /* Cache API может быть недоступен */ }
}

export async function registerServiceWorker(env: ServiceWorkerEnv): Promise<ServiceWorkerRegistration | null> {
  if (!env.isProd) return null;
  if (await isNativeShell()) {
    await removeServiceWorkerArtifacts();
    return null;
  }
  const container = env.serviceWorker;
  if (!container || typeof container.register !== 'function') return null;

  try {
    const registration = await container.register('/sw.js', { updateViaCache: 'none' });
    // Не ошибка, если обновления нет: важно, что воркер актуален к следующему запуску.
    registration.update?.().catch(() => {});
    return registration;
  } catch {
    /* офлайн-режим недоступен — приложение работает как обычный сайт */
    return null;
  }
}

/** Точка входа: в прод-сборке дожидаемся window.load, чтобы не отбирать канал у первой отрисовки. */
export function installServiceWorker(): void {
  const env: ServiceWorkerEnv = {
    isProd: import.meta.env.PROD,
    serviceWorker: typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined,
    addEventListener:
      typeof window !== 'undefined'
        ? (type, listener) => window.addEventListener(type, listener, { once: true })
        : undefined,
  };
  if (!env.isProd) return;
  if (!env.addEventListener) {
    void registerServiceWorker(env);
    return;
  }
  env.addEventListener('load', () => {
    void registerServiceWorker(env);
  });
}
