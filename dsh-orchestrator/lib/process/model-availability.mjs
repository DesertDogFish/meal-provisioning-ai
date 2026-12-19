// k5935: детектор временной недоступности моделей/провайдеров по лимитам провайдера.
//
// Гибрид (решение владельца 19.12): если провайдер прислал окно/время сброса
// (Retry-After, заголовки, текст quota/limit) - берём его; иначе лестница cooldown
// 1 мин -> 5 мин -> 1 ч -> 5 ч -> 1 день -> 7 дней -> 30 дней с накоплением на
// повторных сбоях. Любой успешный реальный запрос/проба сбрасывает лестницу и
// снимает недоступность. Провайдерский/аккаунтный лимит помечает весь провайдер
// (model = NULL в model_availability).
import {
  AVAILABILITY_WINDOW_KINDS,
} from '../store/model-availability.mjs';

/** Лестница cooldown: ступень -> окно. */
export const COOLDOWN_LADDER = Object.freeze([
  Object.freeze({ windowKind: 'minute', durationMs: 60_000 }),
  Object.freeze({ windowKind: '5min', durationMs: 5 * 60_000 }),
  Object.freeze({ windowKind: 'hour', durationMs: 60 * 60_000 }),
  Object.freeze({ windowKind: '5hour', durationMs: 5 * 60 * 60_000 }),
  Object.freeze({ windowKind: 'day', durationMs: 24 * 60 * 60_000 }),
  Object.freeze({ windowKind: 'week', durationMs: 7 * 24 * 60 * 60_000 }),
  Object.freeze({ windowKind: 'month', durationMs: 30 * 24 * 60 * 60_000 }),
]);

/**
 * Адаптивная частота фоновых проб: короткие окна проверяем чаще, длинные реже.
 * Ключ - windowKind; значение - минимальный интервал между пробами (мс).
 */
export const AUTO_PROBE_INTERVAL_MS = Object.freeze({
  minute: 30_000,
  '5min': 2 * 60_000,
  hour: 10 * 60_000,
  '5hour': 30 * 60_000,
  day: 2 * 60 * 60_000,
  week: 12 * 60 * 60_000,
  month: 24 * 60 * 60_000,
  custom: 15 * 60_000,
});

/** Ошибки конфигурации пробы: не доказывают лимит провайдера и не меняют окно. */
export const PROBE_CONFIG_ERROR_CODES = Object.freeze([
  'NO_LLM', 'NO_ADAPTER', 'MISSING_CREDENTIAL', 'INVALID_CREDENTIAL', 'CONFIG',
]);

const UNIT_MS = Object.freeze({
  ms: 1, millisecond: 1, milliseconds: 1,
  s: 1000, sec: 1000, secs: 1000, second: 1000, seconds: 1000,
  m: 60_000, min: 60_000, mins: 60_000, minute: 60_000, minutes: 60_000,
  h: 3_600_000, hr: 3_600_000, hrs: 3_600_000, hour: 3_600_000, hours: 3_600_000,
  d: 86_400_000, day: 86_400_000, days: 86_400_000,
});

const nowMsOf = (now) => {
  const date = now instanceof Date ? now : new Date(now);
  const ms = date.getTime();
  if (!Number.isFinite(ms)) throw new TypeError('model-availability.now: дата не разобрана');
  return ms;
};

/** Разбор строки-длительности вида "90", "15s", "1m30s", "2h": миллисекунды или null. */
export function parseDurationMs(raw) {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim().toLowerCase();
  if (!text) return null;
  if (/^\d+(?:\.\d+)?$/.test(text)) return Math.round(Number(text) * 1000);
  const re = /(\d+(?:\.\d+)?)\s*(milliseconds?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)/g;
  let total = 0;
  let matched = false;
  for (const match of text.matchAll(re)) {
    const amount = Number(match[1]);
    const unit = UNIT_MS[match[2]];
    if (!Number.isFinite(amount) || !Number.isFinite(unit)) return null;
    total += amount * unit;
    matched = true;
  }
  return matched && total > 0 ? Math.round(total) : null;
}

function headersOf(error) {
  const maps = [
    error?.headers,
    error?.response?.headers,
    error?.cause?.headers,
    error?.failure?.headers,
  ].filter((value) => value && typeof value === 'object');
  const out = {};
  for (const map of maps) {
    for (const [key, value] of Object.entries(map)) {
      if (value === undefined || value === null) continue;
      out[String(key).toLowerCase()] = value;
    }
  }
  return out;
}

function parseHeaderDelayMs(raw, nowMs) {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim().toLowerCase();
  if (!text) return null;
  // epoch-время сброса: секунды (x-ratelimit-reset) или миллисекунды.
  if (/^\d{10,13}$/.test(text)) {
    const n = Number(text);
    const ms = n > 1e12 ? n : n * 1000;
    return Math.max(0, ms - nowMs);
  }
  if (/^\d+(?:\.\d+)?$/.test(text)) return Math.max(0, Math.round(Number(text) * 1000));
  const duration = parseDurationMs(text);
  if (duration !== null) return duration;
  const at = Date.parse(text);
  if (Number.isFinite(at)) return Math.max(0, at - nowMs);
  return null;
}

/** Retry-After/окно сброса из полей ошибки, заголовков и текста; миллисекунды или null. */
export function providerRetryAfterMs(error, nowMs = Date.now()) {
  if (error === null || error === undefined) return null;
  if (typeof error === 'string') return retryAfterFromText(error, nowMs);
  if (typeof error !== 'object') return null;
  const candidates = [
    error.providerRetryAfterMs,
    error.retryAfterMs,
    error.failure?.providerRetryAfterMs,
  ];
  for (const value of candidates) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }
  for (const value of [error.retryAfterSec, error.retryAfter, error.failure?.retryAfterSec]) {
    if (value === null || value === undefined || value === '') continue;
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return Math.round(n * 1000);
    const parsed = parseDurationMs(value) ?? (Number.isFinite(Date.parse(String(value))) ? Date.parse(String(value)) - nowMs : null);
    if (parsed !== null && parsed > 0) return Math.round(parsed);
  }
  const headers = headersOf(error);
  for (const key of ['retry-after', 'retry-after-ms', 'x-ratelimit-reset', 'x-ratelimit-reset-requests', 'x-ratelimit-reset-tokens']) {
    if (headers[key] === undefined) continue;
    let ms;
    if (key === 'retry-after-ms') {
      const n = Number(headers[key]);
      ms = Number.isFinite(n) && n > 0 ? Math.round(n) : null;
    } else {
      ms = parseHeaderDelayMs(headers[key], nowMs);
    }
    if (ms !== null && ms > 0) return ms;
  }
  const fromText = retryAfterFromText(textOfError(error), nowMs);
  return fromText !== null && fromText > 0 ? fromText : null;
}

function retryAfterFromText(text, nowMs) {
  if (!text) return null;
  const raw = String(text);
  const patterns = [
    /retry[-_ ]?after\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(milliseconds?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)\b/i,
    /try again\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)\b/i,
    /(?:reset|resets|window)\s*(?:in|after|:)\s*(\d+(?:\.\d+)?)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)\b/i,
    /(?:quota|limit|rate).{0,40}?(?:reset|retry).{0,20}?(\d+(?:\.\d+)?)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)\b/i,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(raw);
    if (!match) continue;
    const unit = UNIT_MS[match[2].toLowerCase()];
    const amount = Number(match[1]);
    if (Number.isFinite(amount) && Number.isFinite(unit) && amount > 0) return Math.round(amount * unit);
  }
  const resetAt = /resets?\s+at\s+(\d{4}-\d{2}-\d{2}[T ][0-9:.]+(?:Z|[+-]\d{2}:?\d{2})?)/i.exec(raw);
  if (resetAt) {
    const at = Date.parse(resetAt[1].replace(' ', 'T'));
    if (Number.isFinite(at)) return Math.max(0, at - nowMs);
  }
  return null;
}

export function textOfError(error) {
  if (typeof error === 'string') return error;
  if (!error || typeof error !== 'object') return '';
  const parts = [
    error.message,
    error.error?.message,
    error.response?.data?.error?.message,
    error.response?.data?.message,
    typeof error.body === 'string' ? error.body : '',
    error.failure?.message,
  ];
  return parts.filter((part) => typeof part === 'string' && part.trim()).join(' ').slice(0, 1000);
}

export function statusOfError(error) {
  if (!error || typeof error !== 'object') return null;
  for (const raw of [error.status, error.statusCode, error.httpStatus, error.response?.status, error.cause?.status, error.failure?.status]) {
    const n = Number(raw);
    if (Number.isInteger(n) && n >= 100 && n <= 599) return n;
  }
  const match = /\b(429|401|402|403|408|5\d\d)\b/.exec(textOfError(error));
  return match ? Number(match[1]) : null;
}

/** Вид окна по длительности (верхняя граница бакета); сама until остаётся точной. */
export function windowKindForMs(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 60_000) return 'minute';
  if (n <= 5 * 60_000) return '5min';
  if (n <= 60 * 60_000) return 'hour';
  if (n <= 5 * 60 * 60_000) return '5hour';
  if (n <= 24 * 60 * 60_000) return 'day';
  if (n <= 7 * 24 * 60 * 60_000) return 'week';
  if (n <= 30 * 24 * 60 * 60_000) return 'month';
  return 'custom';
}

/** Ступень лестницы по streak (1..7, дальше потолок 30 дней). */
export function ladderStep(streak) {
  const n = Math.max(1, Math.floor(Number(streak) || 1));
  const index = Math.min(n - 1, COOLDOWN_LADDER.length - 1);
  return COOLDOWN_LADDER[index];
}

/**
 * Классификация ошибки для доступности. Возвращает:
 *  cls - quota|rate_limit|upstream|unknown;
 *  reason - код причины в store (quota|429|limit|upstream|error);
 *  providerWide - аккаунтный/провайдерский лимит;
 *  actionable - ошибка означает недоступность (лимит или явное окно);
 *  window - {windowKind, durationMs, until} из ответа провайдера или null;
 *  detail - текст ошибки без секретов для store/истории.
 */
export function classifyAvailabilityError(error, { now = new Date() } = {}) {
  const nowMs = nowMsOf(now);
  const rawStatus = error && typeof error === 'object'
    ? error.status ?? error.statusCode ?? error.httpStatus ?? error.response?.status ?? error.cause?.status ?? error.failure?.status
    : null;
  const status = Number.isFinite(Number(rawStatus)) && Number(rawStatus) >= 100 && Number(rawStatus) <= 599
    ? Number(rawStatus)
    : statusOfError(error);
  const code = String(
    (error && typeof error === 'object' ? (error.code ?? error.failure?.code ?? '') : '') ?? '',
  );
  const text = textOfError(error);
  const quota = /quota|insufficient[_-]?quota|billing|credit|balance|usage limit|plan limit|subscription|spending/i.test(text)
    || /QUOTA|BILLING/i.test(code) || status === 402;
  const rateLimit = status === 429 || /rate.?limit|too many requests|throttl/i.test(text) || /RATE_LIMIT|HTTP_429|\b429\b/.test(code);
  const upstream = (status !== null && status >= 500) || status === 408
    || /timeout|timed out|unavailable|overloaded|bad gateway|socket hang up|connection (?:reset|refused|closed)|econn/i.test(text)
    || /TIMEOUT|UNAVAILABLE|SERVER|PROBE_FAILED|NO_FINISH/i.test(code);
  const providerWide = code.toUpperCase() === 'ACCOUNT_QUOTA' || status === 402
    || /insufficient[_-]?quota|billing|credit balance|credit|balance|account|organization|team quota|subscription|plan limit|spending|monthly limit|daily limit/i.test(text + ' ' + code);
  let cls = 'unknown';
  let reason = 'error';
  if (quota) { cls = 'quota'; reason = 'quota'; }
  else if (rateLimit) { cls = 'rate_limit'; reason = (status === 429 || /\b429\b/.test(text) || /429/.test(code)) ? '429' : 'limit'; }
  else if (upstream) { cls = 'upstream'; reason = 'upstream'; }
  const retryMs = providerRetryAfterMs(error, nowMs);
  const window = retryMs !== null && retryMs > 0
    ? {
      windowKind: windowKindForMs(retryMs),
      durationMs: retryMs,
      until: new Date(nowMs + retryMs).toISOString(),
    }
    : null;
  if (cls === 'unknown' && window) { cls = 'upstream'; reason = 'upstream'; }
  const actionable = cls === 'quota' || cls === 'rate_limit' || (cls === 'upstream' && Boolean(window));
  return {
    cls,
    reason,
    providerWide,
    actionable,
    window,
    retryAfterMs: retryMs,
    status,
    code,
    detail: text.slice(0, 500),
  };
}

/** Разбор маршрута provider/model пула: provider - до первого слэша, model - остаток. */
export function splitModelRoute(route) {
  if (route && typeof route === 'object' && typeof route.provider === 'string') {
    const provider = route.provider.trim();
    const model = String(route.model ?? '').trim();
    if (!provider || !model) throw new TypeError('model-availability.model: нужны provider и model');
    return { provider, model };
  }
  if (typeof route !== 'string') throw new TypeError('model-availability.model: строка provider/id обязательна');
  const text = route.trim();
  const slash = text.indexOf('/');
  if (slash <= 0 || slash === text.length - 1) {
    throw new TypeError('model-availability.model: ожидается provider/id, получено «' + route + '»');
  }
  return { provider: text.slice(0, slash), model: text.slice(slash + 1) };
}

export function routeOf(provider, model) {
  return provider + '/' + model;
}

/** Текущая доступность модели по store; без репозитория - активна. */
export function availabilityForModel({ store, model, now = new Date() } = {}) {
  const repo = store?.modelAvailability;
  if (!repo || typeof repo.effective !== 'function') {
    return { available: true, state: 'active', scope: null, until: null, remainingSec: null, windowKind: null, reason: '', detail: '', source: null, streak: 0, lastProbeAt: null, lastProbeResult: null, lastProbeDetail: null };
  }
  const route = splitModelRoute(model);
  return repo.effective(route.provider, route.model, { now });
}

/** Человекочитаемый хвост cooldown для detail spawn_idle/логов. */
export function cooldownDetail(availability, now = new Date()) {
  if (!availability || availability.available !== false) return null;
  const until = availability.until ? new Date(availability.until).toISOString().slice(11, 16) + ' UTC' : '?';
  const windowKind = availability.windowKind ?? 'custom';
  const reason = availability.reason || 'limit';
  const scope = availability.scope === 'provider' ? 'весь провайдер' : 'модель';
  return 'cooldown до ' + until + ' · ' + windowKind + ' · ' + reason + ' · ' + scope;
}

/**
 * Записать сбой провайдера в store: окно из ответа или лестница, накопление streak
 * на повторных сбоях (пока окно активно - без повторного накручивания лестницы).
 * @returns результат записи или {recorded:false}.
 */
export function recordProviderFailure({
  store, model, error, now = new Date(), source = 'auto', evidence = {},
  probe = false, force = false, providerWide = undefined,
} = {}) {
  const repo = store?.modelAvailability;
  if (!repo || typeof repo.markUnavailable !== 'function') return { recorded: false, reason: 'no-store' };
  const route = splitModelRoute(model);
  const nowMs = nowMsOf(now);
  const classification = classifyAvailabilityError(error, { now: new Date(nowMs) });
  const actionable = classification.actionable || force || probe;
  if (!actionable) return { recorded: false, reason: 'not-availability', classification };
  const cls = actionable && classification.cls === 'unknown' ? 'upstream' : classification.cls;
  const reason = classification.reason === 'error' && actionable ? 'upstream' : classification.reason;
  const wide = typeof providerWide === 'boolean' ? providerWide : classification.providerWide;
  const scopeModel = wide ? null : route.model;
  const existing = repo.get(route.provider, scopeModel);
  const nowIso = new Date(nowMs).toISOString();
  const existingActive = existing && existing.state !== 'ok'
    && (!existing.until || (Number.isFinite(Date.parse(existing.until)) && Date.parse(existing.until) > nowMs));
  let streak;
  if (existingActive) streak = Math.max(1, Number(existing.streak ?? 1));
  else if (existing && existing.state !== 'ok') streak = Math.min(7, Number(existing.streak ?? 0) + 1);
  else streak = 1;
  streak = Math.min(7, Math.max(1, streak));
  const window = classification.window ?? ladderStep(streak);
  const until = classification.window ? classification.window.until : new Date(nowMs + window.durationMs).toISOString();
  const row = repo.markUnavailable({
    provider: route.provider,
    model: scopeModel,
    windowKind: window.windowKind,
    until,
    reason,
    detail: classification.detail,
    source,
    evidence: { ...evidence, cls, providerWide: wide, model: route.model },
    streak,
    now: nowIso,
    probe,
  });
  return {
    recorded: true,
    cls,
    reason,
    providerWide: wide,
    scope: wide ? 'provider' : 'model',
    streak,
    windowKind: window.windowKind,
    durationMs: Date.parse(until) - nowMs,
    until,
    row,
    classification,
  };
}

/** Успешный реальный запрос/проба: снимает недоступность и сбрасывает лестницу. */
export function recordProviderSuccess({
  store, model, now = new Date(), source = 'auto', evidence = {}, probe = false,
} = {}) {
  const repo = store?.modelAvailability;
  if (!repo || typeof repo.markOk !== 'function') return { changed: 0, cleared: [] };
  const route = splitModelRoute(model);
  return repo.markOk({
    provider: route.provider,
    model: route.model,
    now: new Date(nowMsOf(now)).toISOString(),
    source,
    evidence,
    probe,
    clearProviderWide: true,
  });
}

export function isProbeConfigError(error) {
  const code = String(error?.code ?? error?.failure?.code ?? '').toUpperCase();
  return PROBE_CONFIG_ERROR_CODES.includes(code);
}

/**
 * Запись неудачной пробы: ошибка конфигурации не меняет окно (только last_probe/история),
 * остальные ошибки трактуются как недоступность (окно из ответа или лестница).
 */
export function recordProbeFailure({
  store, model, error, now = new Date(), evidence = {},
} = {}) {
  const route = splitModelRoute(model);
  if (isProbeConfigError(error)) {
    return store.modelAvailability.recordProbeError({
      provider: route.provider,
      model: route.model,
      detail: textOfError(error) || String(error?.message ?? 'проба не выполнена'),
      now: new Date(nowMsOf(now)).toISOString(),
      source: 'probe',
      evidence,
    });
  }
  return recordProviderFailure({
    store, model, error, now, source: 'probe', evidence, probe: true, force: true,
  });
}

export { AVAILABILITY_WINDOW_KINDS };
