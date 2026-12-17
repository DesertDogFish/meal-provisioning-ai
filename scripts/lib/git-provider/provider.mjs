/**
 * k4732: контракт GitProvider (§12.5) и общие правила CI, не зависящие от источника.
 *
 * Провайдер - объект с четырьмя методами:
 *   getBranchCi(branch) -> {status, sha, jobs[], runUrl}
 *   getPrCi(prUrl)      -> {status, sha, jobs[], runUrl}
 *   createPr({from, to, title, body}) -> {url}
 *   mergePr(prUrl)      -> {merged}
 *
 * status: green|red|pending|unknown. unknown - не «зелёный по умолчанию» (грабля P-3):
 * ciEventFor для него не даёт события, а панель показывает честное «CI не проверен».
 * Красный = хоть один job не success (failure/cancelled/timed_out/...), правило владельца.
 */

export const CI_STATUS = Object.freeze({
  GREEN: 'green',
  RED: 'red',
  PENDING: 'pending',
  UNKNOWN: 'unknown',
});

export const CI_STATUSES = Object.freeze(Object.values(CI_STATUS));

/** Заключения job, которые делают CI красным (уточнение владельца: хоть один job не success). */
export const RED_CONCLUSIONS = Object.freeze(['failure', 'cancelled', 'timed_out', 'action_required', 'startup_failure']);

/** Коды ошибок провайдера: одинаковые для github и manual. */
export const PROVIDER_ERROR_CODES = Object.freeze([
  'AUTH', 'FORBIDDEN', 'RATE_LIMIT', 'NOT_FOUND', 'VALIDATION', 'HTTP',
  'SERVER', 'NETWORK', 'TIMEOUT', 'CONFIG', 'NOT_SUPPORTED',
]);

/** Ошибка провайдера с машинным кодом: читатели деградируют в unknown, мутации бросают. */
export class ProviderError extends Error {
  constructor(code, message, { status = null, cause } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.status = status;
    if (cause !== undefined) this.cause = cause;
  }
}

function normalizeJob(job = {}) {
  return {
    name: typeof job.name === 'string' ? job.name : '',
    status: job.status ?? null,
    conclusion: job.conclusion ?? null,
    url: job.url ?? null,
  };
}

/**
 * Статус по списку job: red > pending > green; пустой список - unknown.
 * Идущий job держит pending, но уже упавший важнее (не даём «идёт» перекрыть красный).
 */
export function classifyJobs(jobs = []) {
  const list = (jobs ?? []).map(normalizeJob);
  if (!list.length) return { status: CI_STATUS.UNKNOWN, jobs: [], reason: 'нет ни одного job - CI не проверен' };
  if (list.some((job) => RED_CONCLUSIONS.includes(job.conclusion))) {
    return { status: CI_STATUS.RED, jobs: list, reason: null };
  }
  if (list.some((job) => job.conclusion === null || (job.status && job.status !== 'completed'))) {
    return { status: CI_STATUS.PENDING, jobs: list, reason: null };
  }
  return { status: CI_STATUS.GREEN, jobs: list, reason: null };
}

/** Нормализованный результат CI: контрактные поля всегда есть, reason - строка для панели. */
export function ciResult({ status, sha = null, jobs = [], runUrl = null, reason = null } = {}) {
  if (!CI_STATUSES.includes(status)) throw new TypeError('ci.status: одно из ' + CI_STATUSES.join('|'));
  return {
    status,
    sha: sha ? String(sha) : null,
    jobs: (jobs ?? []).map(normalizeJob),
    runUrl: runUrl ? String(runUrl) : null,
    reason: reason ?? null,
  };
}

/** Честное «не знаю»: без токена, сети, job-ов. Никогда не зелёный. */
export function unknownCi(reason = 'CI не проверен') {
  return ciResult({ status: CI_STATUS.UNKNOWN, reason });
}

/**
 * Какое событие писать по результату (реестр O.2): ci_green только для зелёного,
 * ci_red для красного, pending/unknown - null. Так P-3 («не писать зелёным») выражен кодом.
 */
export function ciEventFor(result) {
  if (result?.status === CI_STATUS.GREEN) return 'ci_green';
  if (result?.status === CI_STATUS.RED) return 'ci_red';
  return null;
}

/** Строка в панель: unknown - ровно «CI не проверен». */
export function ciPanelLine(result) {
  switch (result?.status) {
    case CI_STATUS.GREEN: return 'CI зелёный';
    case CI_STATUS.RED: return 'CI красный';
    case CI_STATUS.PENDING: return 'CI идёт проверка';
    default: return 'CI не проверен';
  }
}

export const PROVIDER_METHODS = Object.freeze(['getBranchCi', 'getPrCi', 'createPr', 'mergePr']);

/** Проверка формы провайдера: все четыре метода обязательны. */
export function assertProvider(provider, name = 'GitProvider') {
  if (!provider || typeof provider !== 'object') throw new TypeError(name + ': объект обязателен');
  const missing = PROVIDER_METHODS.filter((method) => typeof provider[method] !== 'function');
  if (missing.length) throw new TypeError(name + ': нет методов ' + missing.join(', '));
  return provider;
}

const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Ожидание CI с таймаутом (release.ciTimeoutMin на этап): опрашивает check, пока статус
 * pending/unknown, и возвращает последний результат. Таймаут не делает статус зелёным:
 * возвращается unknown с timedOut=true и reason - сервис пишет pr_ci_timeout.
 * sleep и now инжектируются в тестах (быстрый прогон без реальных минут).
 */
export async function waitForCi(check, { timeoutMs = 10 * 60_000, intervalMs = 5000, sleep = realSleep, now = Date.now } = {}) {
  if (typeof check !== 'function') throw new TypeError('waitForCi.check: функция обязательна');
  const limit = Math.max(0, Number(timeoutMs) || 0);
  const step = Math.max(1, Number(intervalMs) || 1);
  const deadline = now() + limit;
  let last = unknownCi('CI не проверен');
  for (;;) {
    try {
      last = await check();
    } catch (error) {
      const message = error instanceof ProviderError ? error.message : 'ошибка проверки CI: ' + (error?.message ?? error);
      return unknownCi(message);
    }
    if (last?.status === CI_STATUS.GREEN || last?.status === CI_STATUS.RED) return last;
    const left = deadline - now();
    if (left <= 0) {
      return {
        ...unknownCi(last?.reason ?? 'таймаут ожидания CI'),
        sha: last?.sha ?? null,
        jobs: last?.jobs ?? [],
        runUrl: last?.runUrl ?? null,
        timedOut: true,
      };
    }
    await sleep(Math.min(step, left));
  }
}
