/**
 * k4657: сбои провайдера - классификация, политика повторов и события журнала.
 *
 * Почему отдельный модуль: правило «повтори 3 раза с backoff 10/30/60, модель не подменяй
 * без failoverModels» нужно и таймеру (запись события), и спавну (пересоздание жизни),
 * и отчёту (метрика). Копия правила в трёх местах разъезжается; здесь - чистые функции,
 * их проверяет provider-errors.test.mjs.
 *
 * События пишутся в tasks/metrics-raw.jsonl - журнал замеров и событий процесса.
 * guard читает только start/finish/stage/heartbeat (scripts/rules/timer-journal.mjs),
 * поэтому provider_error в журнале НЕ красит guard. Замер при сбое не закрывается:
 * finish не пишется, агента лишь «подпинывают» продолжить с места.
 */

/** Типы сбоя. Порядок - от самого частого к неизвестному. */
export const PROVIDER_ERROR_TYPES = ['rate_limit', 'auth', 'server', 'unknown'];

/** Задержки перед повторами в секундах: 3 повтора - 10, 30, 60 (владелец 17.12). */
export const RETRY_DELAYS_SEC = Object.freeze([10, 30, 60]);

/** Сколько раз повторяем: столько же, сколько задержек. */
export const MAX_RETRIES = RETRY_DELAYS_SEC.length;

/** Что тип значит для человека: одна подпись на все сообщения и отчёты. */
export const PROVIDER_ERROR_LABELS = Object.freeze({
  rate_limit: 'лимит запросов (429)',
  auth: 'авторизация (401/403)',
  server: 'сбой сервера (5xx/timeout)',
  unknown: 'неизвестный сбой',
});

/** HTTP-статус из ошибки провайдера: поле, вложенный response или cause. */
function statusOf(err) {
  if (!err || typeof err !== 'object') return null;
  const raw = err.status ?? err.statusCode ?? err.httpStatus ?? err.response?.status ?? err.cause?.status;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 100 && n <= 599 ? n : null;
}

/** Текст ошибки без секретов: только поля, которые провайдер и так показал. */
function textOf(err) {
  if (typeof err === 'string') return err;
  if (!err || typeof err !== 'object') return '';
  return [
    err.message,
    err.code,
    err.name,
    err.error?.message,
    err.response?.data?.error?.message,
    err.response?.data?.message,
    typeof err.body === 'string' ? err.body : '',
  ].filter((x) => typeof x === 'string' && x.trim()).join(' ');
}

const RATE_LIMIT_RE = /rate.?limit|too many requests|\b429\b|quota (?:exceeded|for)|requests? per (?:min|second)|tokens? per (?:min|second)/i;
const AUTH_RE = /invalid\s+(?:api\s*[-_]?\s*)?(?:key|token)|incorrect\s+api\s*[-_]?\s*key|unauthori[sz]ed|forbidden|authentication|api\s*[-_]?\s*key|expired\s+(?:api\s*[-_]?\s*)?(?:key|token)|\b401\b|\b403\b/i;
const SERVER_RE = /timeout|timed out|etimedout|econnreset|econnrefused|econnaborted|connection (?:reset|refused|aborted|closed)|socket hang up|overloaded|internal server|bad gateway|service unavailable|gateway timeout|\b(?:500|502|503|504|529)\b/i;

/**
 * Тип сбоя по ответу провайдера: rate_limit (429), auth (401/403), server (5xx/timeout),
 * unknown. Статус - самый сильный факт и проверяется первым; текст - только если статуса
 * нет или он ничего не говорит (400 с «invalid api key» - это auth).
 */
export function classifyProviderError(err) {
  const status = statusOf(err);
  if (status === 429) return 'rate_limit';
  if (status === 401 || status === 403) return 'auth';
  if (status === 408 || (status !== null && status >= 500)) return 'server';
  const text = textOf(err);
  if (RATE_LIMIT_RE.test(text)) return 'rate_limit';
  if (AUTH_RE.test(text)) return 'auth';
  if (SERVER_RE.test(text)) return 'server';
  return 'unknown';
}

/** Типы, которые повторяем: временные сбои провайдера. unknown - не повторяем. */
const RETRYABLE = new Set(['rate_limit', 'auth', 'server']);

/**
 * Политика повтора: что делать после неудачной попытки.
 *   retry    - подождать delaySec и повторить;
 *   failover - повторы кончились, failoverModels=true (только тогда меняем модель);
 *   stop     - повторы кончились (или сбой непонятный), модель НЕ подменяем.
 * attempt - номер уже упавшей попытки (1 - первая).
 */
export function retryPlan({ err = null, type = null, attempt = 1, failoverModels = false } = {}) {
  const kind = PROVIDER_ERROR_TYPES.includes(type) ? type : classifyProviderError(err);
  const n = Math.max(1, Math.floor(Number(attempt) || 1));
  const label = PROVIDER_ERROR_LABELS[kind];
  const base = { type: kind, attempt: n, maxAttempts: MAX_RETRIES };
  if (!RETRYABLE.has(kind)) {
    return {
      ...base,
      action: 'stop',
      delaySec: null,
      message: `Провайдер: ${label} - классификатор не понял ошибку: повторов нет, модель не подменяю. Покажи ошибку владельцу; карточка не теряется, продолжи с места - состояние на диске.`,
    };
  }
  if (n <= MAX_RETRIES) {
    const delaySec = RETRY_DELAYS_SEC[n - 1];
    return { ...base, action: 'retry', delaySec, message: `Провайдер: ${label} - повтор ${n}/${MAX_RETRIES} через ${delaySec} с.` };
  }
  if (failoverModels) {
    return {
      ...base,
      action: 'failover',
      delaySec: null,
      message: `Провайдер: ${label} - ${MAX_RETRIES} повтора 10/30/60 с исчерпаны. failoverModels=true: подменяю модель.`,
    };
  }
  return {
    ...base,
    action: 'stop',
    delaySec: null,
    message: `Провайдер: ${label} - ${MAX_RETRIES} повтора 10/30/60 с исчерпаны. Останавливаюсь: модель не подменяю (failoverModels=false). Карточка не теряется; продолжи с места - состояние на диске.`,
  };
}

/** Настройка подмены модели: строго true из process-config.json → providers.failoverModels; по умолчанию false. */
export function failoverModelsEnabled(config = {}) {
  return config?.providers?.failoverModels === true;
}

/** Следующая модель для подмены: первая из пула, отличная от текущей; null - подменять не на что. */
export function pickFailoverModel(current = '', models = []) {
  const names = (models ?? []).map((m) => (typeof m === 'string' ? m : m?.model)).filter(Boolean);
  return names.find((m) => m !== current) ?? null;
}

/** Пинок агенту: продолжить с места, а не начинать заново; worktree и коммиты не трогаются. */
export function kickMessage({ card = '', worktree = '', errorType = 'unknown' } = {}) {
  const label = PROVIDER_ERROR_LABELS[errorType] ?? PROVIDER_ERROR_LABELS.unknown;
  const where = worktree ? ` (worktree ${worktree})` : '';
  return `Продолжи с места, не начинай заново: состояние на диске${where} сохранено, коммиты и правки не тронуты. Сбой провайдера: ${label} - если он секундный, просто повтори последний шаг${card ? ` по ${card}` : ''}.`;
}

/** Минуты между двумя метками; null, если метки нет или время идёт назад. */
export function minutesBetween(from, to) {
  const s = Date.parse(from ?? '');
  const e = Date.parse(to ?? '');
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return null;
  return Math.round(((e - s) / 60000) * 10) / 10;
}

/** Запись события provider_error: решение политики фиксируется в журнале, а не в голове. */
export function providerErrorRecord({ agent = '', card = '', model = '', err = null, type = null, attempt = 1, failoverModels = false, ts = new Date().toISOString() } = {}) {
  const plan = retryPlan({ err, type, attempt, failoverModels });
  return {
    kind: 'provider-error',
    event: 'provider_error',
    ts,
    agent,
    card,
    model,
    error_type: plan.type,
    attempt: plan.attempt,
    max_attempts: plan.maxAttempts,
    action: plan.action,
    delay_sec: plan.delaySec,
    message: plan.message,
  };
}

/** Запись восстановления: закрывает всплеск сбоя и даёт время восстановления для метрики. */
export function providerRecoveredRecord({ errorRecord = {}, ts = new Date().toISOString() } = {}) {
  return {
    kind: 'provider-recovered',
    event: 'provider_recovered',
    ts,
    agent: errorRecord.agent || '',
    card: errorRecord.card || '',
    model: errorRecord.model || '',
    error_type: errorRecord.error_type || 'unknown',
    from_ts: errorRecord.ts || '',
    recovery_min: minutesBetween(errorRecord.ts, ts),
  };
}

/** Движение агента после сбоя: этап, heartbeat, новый старт или финиш. */
const RECOVERY_KINDS = new Set(['stage', 'heartbeat', 'start', 'finish']);

/** Последний незакрытый сбой агента: следующая запись о движении или provider-recovered его закрывает. */
export function openProviderError(records = [], agent = '') {
  let pending = null;
  for (const r of records ?? []) {
    if (!r || typeof r !== 'object' || r.agent !== agent) continue;
    if (r.kind === 'provider-error') pending = r;
    else if (r.kind === 'provider-recovered' || RECOVERY_KINDS.has(r.kind)) pending = null;
  }
  return pending;
}

/**
 * Сводка по журналу: число сбоев по типам/моделям, сколько всплесков восстановилось
 * и среднее время восстановления. Всплеск - серия сбоев агента до первого движения
 * после неё: три попытки одного сбоя не считаются тремя восстановлениями.
 */
export function summarizeProviderEvents(records = []) {
  const list = (records ?? []).filter((r) => r && typeof r === 'object');
  const errors = list.filter((r) => r.kind === 'provider-error');
  const byType = {};
  const byModel = {};
  const byAction = {};
  for (const r of errors) {
    byType[r.error_type || 'unknown'] = (byType[r.error_type || 'unknown'] || 0) + 1;
    byModel[r.model || 'не указана'] = (byModel[r.model || 'не указана'] || 0) + 1;
    byAction[r.action || 'retry'] = (byAction[r.action || 'retry'] || 0) + 1;
  }
  const pending = new Map();
  const recoveries = [];
  const close = (agent, ts) => {
    const from = pending.get(agent);
    if (!from) return;
    const min = minutesBetween(from.ts, ts);
    if (min !== null) recoveries.push(min);
    pending.delete(agent);
  };
  for (const r of list) {
    if (!r.agent) continue;
    if (r.kind === 'provider-error') pending.set(r.agent, r);
    else if (r.kind === 'provider-recovered') close(r.agent, r.ts);
    else if (RECOVERY_KINDS.has(r.kind)) close(r.agent, r.ts);
  }
  const avg = recoveries.length
    ? Math.round((recoveries.reduce((a, b) => a + b, 0) / recoveries.length) * 10) / 10
    : null;
  return { total: errors.length, byType, byModel, byAction, recovered: recoveries.length, avgRecoveryMin: avg, unrecovered: pending.size };
}
