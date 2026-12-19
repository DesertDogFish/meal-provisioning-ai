// k5935: проба реальной доступности модели минимальным запросом.
//
// Единственное доказательство возврата в строй - реальный минимальный запрос LLM:
// крошечный max_tokens, пустой/минимальный контекст, без системного промпта харнесса,
// без инструментов и без sessionId. Бесплатный список моделей (listModels) квоту не
// доказывает и пробой не считается.
import {
  AUTO_PROBE_INTERVAL_MS, availabilityForModel, recordProbeFailure,
  recordProviderSuccess, routeOf, splitModelRoute, textOfError,
} from '../process/model-availability.mjs';

/** Крошечный потолок ответа пробы. */
export const PROBE_MAX_TOKENS = 8;
/** Минимальный пользовательский ввод пробы. */
export const PROBE_PROMPT = 'ping';
/** Таймаут одной пробы (мс). */
export const PROBE_TIMEOUT_MS = 20_000;

/**
 * Адаптер пробы поверх сервиса DSH ctx.llm: один stream-запрос без контекста
 * харнесса и инструментов. Возвращает {ok:true} или {ok:false, error}.
 * @param {() => object|undefined|object} resolveLlm сервис llm или функция его возврата.
 */
export function createLlmModelProbe(resolveLlm, { maxTokens = PROBE_MAX_TOKENS, timeoutMs = PROBE_TIMEOUT_MS } = {}) {
  return async function probeWithLlm(route, options = {}) {
    const llm = typeof resolveLlm === 'function' ? resolveLlm() : resolveLlm;
    if (!llm || typeof llm.stream !== 'function') {
      const error = new Error('сервис llm недоступен: проба реальным запросом невозможна');
      error.code = 'NO_LLM';
      return { ok: false, error };
    }
    const { provider, model } = splitModelRoute(route);
    const limitMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : timeoutMs;
    const controller = new AbortController();
    const parentSignal = options.signal ?? null;
    let timedOut = false;
    const onParentAbort = () => controller.abort(parentSignal?.reason);
    if (parentSignal) {
      if (parentSignal.aborted) controller.abort(parentSignal.reason);
      else parentSignal.addEventListener?.('abort', onParentAbort, { once: true });
    }
    const timer = setTimeout(() => {
      timedOut = true;
      const error = new Error('проба не ответила за ' + limitMs + ' мс');
      error.code = 'PROBE_TIMEOUT';
      controller.abort(error);
    }, limitMs);
    timer.unref?.();
    try {
      let finish = null;
      const request = {
        provider,
        model,
        messages: [{ role: 'user', content: [{ type: 'text', text: PROBE_PROMPT }] }],
        maxTokens: Number(options.maxTokens) > 0 ? Number(options.maxTokens) : maxTokens,
        temperature: 0,
        signal: controller.signal,
      };
      for await (const chunk of llm.stream(request)) {
        if (chunk?.type === 'finish') {
          finish = chunk.reason ?? null;
          break;
        }
      }
      if (!finish) {
        const error = new Error('поток пробы завершился без finish');
        error.code = 'NO_FINISH';
        return { ok: false, error };
      }
      if (finish.kind === 'error' || finish.kind === 'aborted') {
        const failure = finish.failure ?? {};
        const error = new Error(failure.message ?? 'ошибка провайдера на пробе');
        error.code = failure.code ?? (timedOut ? 'PROBE_TIMEOUT' : 'PROBE_FAILED');
        if (failure.status !== undefined) error.status = failure.status;
        if (failure.providerRetryAfterMs !== undefined) error.providerRetryAfterMs = failure.providerRetryAfterMs;
        return { ok: false, error };
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, error };
    } finally {
      clearTimeout(timer);
      if (parentSignal) parentSignal.removeEventListener?.('abort', onParentAbort);
    }
  };
}

function nowMsOf(now) {
  const ms = (now instanceof Date ? now : new Date(now)).getTime();
  if (!Number.isFinite(ms)) throw new TypeError('availability-probe.now: дата не разобрана');
  return ms;
}

/**
 * Одна проба модели: реальный минимальный запрос -> успех снимает недоступность и
 * сбрасывает лестницу, неудача пишет last_probe/историю и окно (из ответа или лестницу).
 * Ручная проба всегда принудительная (force реализации нет в фоновом расписании).
 */
export async function probeModel({
  store, model, probe, now = new Date(), trigger = 'manual', evidence = {},
  timeoutMs = PROBE_TIMEOUT_MS, signal = null,
} = {}) {
  if (typeof probe !== 'function') throw new TypeError('probeModel.probe: функция реального минимального запроса обязательна');
  const route = splitModelRoute(model);
  const routeText = routeOf(route.provider, route.model);
  const atMs = nowMsOf(now);
  const atIso = new Date(atMs).toISOString();
  const repo = store?.modelAvailability;
  if (repo && typeof repo.markProbing === 'function') {
    try { repo.markProbing({ provider: route.provider, model: route.model, now: atIso }); } catch { /* состояние не должно мешать пробе */ }
  }
  const started = Date.now();
  let outcome;
  try {
    outcome = await probe(routeText, { maxTokens: PROBE_MAX_TOKENS, timeoutMs, trigger, ...(signal ? { signal } : {}) });
  } catch (error) {
    outcome = { ok: false, error };
  }
  if (outcome === true) outcome = { ok: true };
  if (!outcome || typeof outcome !== 'object') {
    outcome = { ok: false, error: new Error('проба вернула неожиданный результат') };
  }
  const durationMs = Math.max(0, Date.now() - started);
  const baseEvidence = { ...evidence, trigger, durationMs };
  if (outcome.ok === true) {
    const succeeded = recordProviderSuccess({
      store, model: routeText, now: new Date(atMs), source: 'probe', evidence: baseEvidence, probe: true,
    });
    return {
      model: routeText,
      ok: true,
      durationMs,
      cleared: succeeded.cleared ?? [],
      availability: availabilityForModel({ store, model: routeText, now: new Date(atMs) }),
    };
  }
  const error = outcome.error instanceof Error
    ? outcome.error
    : Object.assign(new Error(textOfError(outcome.error) || String(outcome.error ?? 'проба не удалась')), outcome.error && typeof outcome.error === 'object' ? outcome.error : {});
  let recorded;
  try {
    recorded = recordProbeFailure({ store, model: routeText, error, now: new Date(atMs), evidence: baseEvidence });
  } catch (recordError) {
    recorded = { recorded: false, error: String(recordError?.message ?? recordError) };
  }
  return {
    model: routeText,
    ok: false,
    durationMs,
    error: String(error.message ?? error),
    errorCode: error.code ?? null,
    recorded,
    availability: availabilityForModel({ store, model: routeText, now: new Date(atMs) }),
  };
}

const routeOfEntry = (entry) => (typeof entry === 'string' ? entry : entry?.model);

/** Первая модель пула подходящего провайдера (для пробы provider-wide строки). */
function representativeModel(models, provider) {
  for (const entry of models ?? []) {
    const route = routeOfEntry(entry);
    if (typeof route !== 'string' || !route.includes('/')) continue;
    if (route.split('/')[0] === provider) return route;
  }
  return null;
}

/**
 * Кому пора фоновая проба: строки state != ok, у которых с прошлой пробы прошёл
 * адаптивный интервал по окну (короткие окна чаще, длинные реже). Без спама:
 * сразу после пробы следующий тик целью не будет.
 */
export function dueProbeTargets({
  store, now = new Date(), models = [], intervals = AUTO_PROBE_INTERVAL_MS,
} = {}) {
  const repo = store?.modelAvailability;
  if (!repo || typeof repo.list !== 'function') return [];
  const nowMs = nowMsOf(now);
  const intervalOf = (kind) => {
    const raw = Number(intervals?.[kind] ?? intervals?.custom);
    return Number.isFinite(raw) && raw > 0 ? raw : AUTO_PROBE_INTERVAL_MS.custom;
  };
  const targets = [];
  const seen = new Set();
  for (const row of repo.list({ now: new Date(nowMs) })) {
    if (row.state === 'ok') continue;
    let routeText;
    if (row.model !== null) routeText = routeOf(row.provider, row.model);
    else {
      routeText = representativeModel(models, row.provider);
      if (!routeText) continue;
    }
    if (seen.has(routeText)) continue;
    const intervalMs = intervalOf(row.windowKind);
    const lastMs = row.lastProbeAt ? Date.parse(row.lastProbeAt) : NaN;
    if (Number.isFinite(lastMs) && nowMs - lastMs < intervalMs) continue;
    seen.add(routeText);
    const parsed = splitModelRoute(routeText);
    targets.push({
      model: routeText,
      provider: parsed.provider,
      modelId: parsed.model,
      scope: row.model === null ? 'provider' : 'model',
      windowKind: row.windowKind ?? null,
      until: row.until ?? null,
      reason: row.reason ?? '',
      lastProbeAt: row.lastProbeAt ?? null,
      intervalMs,
    });
  }
  return targets;
}

/**
 * Фоновый проход проб (из тика): подчищает историю старше 60 дней и пробует
 * только просроченные цели. Ошибка одной пробы не останавливает остальные.
 */
export async function runAvailabilityProbes({
  store, probe, now = new Date(), models = [], intervals = AUTO_PROBE_INTERVAL_MS, signal = null,
} = {}) {
  if (typeof probe !== 'function') return { probed: [], pruned: 0, targets: [] };
  const repo = store?.modelAvailability;
  if (!repo || typeof repo.list !== 'function') return { probed: [], pruned: 0, targets: [] };
  let pruned = 0;
  try {
    if (typeof repo.prune === 'function') pruned = repo.prune({ now, days: 60 });
  } catch { /* очистка истории не должна ронять пробы */ }
  const targets = dueProbeTargets({ store, now, models, intervals });
  const probed = [];
  for (const target of targets) {
    try {
      probed.push(await probeModel({
        store, model: target.model, probe, now, trigger: 'auto',
        evidence: { scope: target.scope, windowKind: target.windowKind }, signal,
      }));
    } catch (error) {
      probed.push({ model: target.model, ok: false, error: String(error?.message ?? error), target });
    }
  }
  return { probed, pruned, targets };
}
