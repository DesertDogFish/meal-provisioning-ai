/**
 * k761: единый источник профиля CSP connect-src.
 *
 * CSP задаётся в нескольких таргетах: nginx.conf (3 блока-шаблона), meta в
 * index.html (Vite-трансформ) и vercel.json (явный Render/Vercel-профиль).
 * Здесь — дефолт и чтение переменной окружения; согласованность проверяет
 * `npm run check:csp`.
 */

/** Плейсхолдер в index.html, который заменяет Vite-плагин при сборке/dev. */
export const CSP_CONNECT_SRC_PLACEHOLDER = '__CSP_CONNECT_SRC__';

/**
 * Прод-дефолт (Render/Vercel/APK web-профиль). Не менять молча: мобильный
 * `pull-web.ps1` дописывает свой origin поверх этого значения.
 */
export const DEFAULT_CSP_CONNECT_SRC =
  "'self' https://meal-provisioning-ai.onrender.com";

/** Нормализация пробелов: CSP-строки сравниваются как один ряд токенов. */
export const normalizeCsp = (value) => value.replace(/\s+/g, ' ').trim();

/**
 * `connect-src` из окружения: `CSP_CONNECT_SRC` (например, `'self'` для
 * self-hosted/docker). Пустое значение → прод-дефолт, чтобы прод не изменился.
 */
export function cspConnectSrcFromEnv(env = process.env) {
  const raw = env.CSP_CONNECT_SRC;
  return raw && raw.trim() ? normalizeCsp(raw) : DEFAULT_CSP_CONNECT_SRC;
}

