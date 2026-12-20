/**
 * k4928: token-авторизация data-интерфейса плагина (§6.8).
 *
 * Контракт (РЕШЕНО, ответ 6/4): данные наружу отдаются только по HTTP/MCP-интерфейсу,
 * и каждый его запрос проходит проверку. Заголовок - X-Orchestrator-Token; loopback
 * (127.0.0.1, ::1) по умолчанию разрешён без токена, при bind не-loopback или
 * включённом access.dataAuth=true токен обязателен. Хранится ТОЛЬКО sha256-хэш в
 * settings (access.tokenHash): сам токен показывается владельцу один раз и не
 * восстанавливается - потеря означает перевыпуск в UI «Доступ».
 *
 *   const auth = createDataAuth({ store });
 *   const token = auth.ensureToken();   // один раз: показать владельцу
 *   const route = auth.wrapRoute(handler); // data-роут: handler без допуска не зовётся
 *
 * Локальные инструменты (tools/*.mjs) обёрткой НЕ проходят: их вызывает доверенный
 * контекст DSH-сессии, а не сетевой запрос.
 */
import crypto from 'node:crypto';

import {
  DATA_TOKEN_HEADER, authorizeDataRequest, dataAuthFromSettings, hashDataToken,
} from './store/settings.mjs';

export { DATA_TOKEN_HEADER };

/** 32 байта случайности - длина токена (§6.8). */
export const DATA_TOKEN_BYTES = 32;
/** Свитч «доступ к данным»: при true токен нужен даже с loopback. */
export const DATA_AUTH_SETTING = 'access.dataAuth';
/** В settings лежит только хэш токена, сам токен - никогда. */
export const TOKEN_HASH_SETTING = 'access.tokenHash';
/** Код отказа data-интерфейса (§6.8). */
export const UNAUTHORIZED_STATUS = 401;

/** Store с настройками: без него не прочитать ни свитч, ни хэш. */
const requireSettings = (store) => {
  if (!store || !store.settings
    || typeof store.settings.get !== 'function' || typeof store.settings.set !== 'function') {
    throw new TypeError('auth: нужен store с settings.get/set');
  }
  return store;
};

/** Чтение+запись хэша одной транзакцией, если store её даёт (P18: без гонки двух вызовов). */
const inTransaction = (store, fn) => (typeof store.transaction === 'function' ? store.transaction(fn) : fn());

/** Новый токен data-интерфейса: 32 случайных байта base64url. */
export function generateDataToken() {
  return crypto.randomBytes(DATA_TOKEN_BYTES).toString('base64url');
}

/**
 * Значение заголовка X-Orchestrator-Token из запроса: Node-объект заголовков
 * (значение может быть массивом), Headers fetch/MCP (get) или обычный объект -
 * имя заголовка сравнивается без учёта регистра. Нет заголовка - пустая строка.
 */
export function tokenFromHeaders(headers = {}) {
  if (!headers || typeof headers !== 'object') return '';
  const headerName = DATA_TOKEN_HEADER.toLowerCase();
  for (const [name, value] of Object.entries(headers)) {
    if (name.toLowerCase() !== headerName) continue;
    const first = Array.isArray(value) ? value[0] : value;
    return typeof first === 'string' ? first.trim() : '';
  }
  if (typeof headers.get === 'function') {
    const value = headers.get(DATA_TOKEN_HEADER);
    return typeof value === 'string' ? value.trim() : '';
  }
  return '';
}

/**
 * Гарантирует токен data-интерфейса: если access.tokenHash не задан - генерирует,
 * сохраняет sha256-хэш и возвращает токен ОДИН раз (показать владельцу в UI).
 * Если хэш уже есть - null: восстановить токен нельзя, только перевыпустить.
 */
export function ensureToken(store) {
  requireSettings(store);
  return inTransaction(store, () => {
    if (store.settings.get(TOKEN_HASH_SETTING, '')) return null;
    const token = generateDataToken();
    store.settings.set(TOKEN_HASH_SETTING, hashDataToken(token));
    return token;
  });
}

/**
 * Перевыпуск из UI «Доступ» (кнопка рядом с полем): старый токен перестаёт работать,
 * новый возвращается один раз и хранится только хэшем.
 */
export function reissueToken(store) {
  requireSettings(store);
  return inTransaction(store, () => {
    const token = generateDataToken();
    store.settings.set(TOKEN_HASH_SETTING, hashDataToken(token));
    return token;
  });
}

/** Для UI: задан ли токен. Сам токен и хэш наружу не отдаются (§O.6). */
export function tokenStatus(store) {
  requireSettings(store);
  return { set: Boolean(store.settings.get(TOKEN_HASH_SETTING, '')) };
}

/**
 * Решение по запросу к data-интерфейсу: { ok, reason }.
 * Loopback без токена разрешён, пока access.dataAuth выключен; не-loopback адрес
 * (или включённый свитч) требует верный заголовок - сравнение sha256 постоянного
 * времени (см. authorizeDataRequest). Отказ - ok:false с причиной для 401.
 */
export function checkRequest({ headers = {}, remoteAddress = '', store } = {}) {
  requireSettings(store);
  const verdict = authorizeDataRequest({
    ...dataAuthFromSettings(store.settings),
    remoteAddress,
    token: tokenFromHeaders(headers),
  });
  return { ok: verdict.allowed, reason: verdict.reason };
}

/**
 * Обёртка data-роута (HTTP/MCP-абстракция): сначала checkRequest, обработчик
 * вызывается только при допуске. Отказ - { ok:false, status:401, error }:
 * HTTP отдаёт его как 401, MCP - как ошибку вызова.
 */
export function wrapDataRoute(handler, { store } = {}) {
  if (typeof handler !== 'function') throw new TypeError('wrapDataRoute.handler: функция обязательна');
  requireSettings(store);
  return (request = {}) => {
    const verdict = checkRequest({ headers: request.headers, remoteAddress: request.remoteAddress, store });
    if (!verdict.ok) return { ok: false, status: UNAUTHORIZED_STATUS, error: verdict.reason };
    return handler(request);
  };
}

/** Набор авторизации data-интерфейса над одним store: токен, статус, проверка и обёртка роутов. */
export function createDataAuth({ store } = {}) {
  requireSettings(store);
  return Object.freeze({
    ensureToken: () => ensureToken(store),
    reissueToken: () => reissueToken(store),
    tokenStatus: () => tokenStatus(store),
    checkRequest: (request = {}) => checkRequest({ ...request, store }),
    wrapRoute: (handler) => wrapDataRoute(handler, { store }),
  });
}
