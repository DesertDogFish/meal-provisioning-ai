/**
 * ci_status / check_run: статус CI и сохранённые результаты проверок (App K, §12.4, §12.5).
 *
 * ci_status - только чтение через GitProvider: ветка или ПР, ответ нормализуется
 * provider.mjs (status, sha, jobs, runUrl), строка панели - ciPanelLine. Нет провайдера -
 * CONFIG, ошибка провайдера - PROVIDER_ERROR с исходным кодом.
 * check_run - данные из store: прогоны release_check_runs, события gate_run/gate_failed
 * релиза и события stage карточки (фильтр stage). Нет данных - отказ с кодом, а не
 * пустой «успех».
 */
import { CI_STATUS, ProviderError, ciEventFor, ciPanelLine, ciResult } from '../git-provider/provider.mjs';
import { EVENT_ACTORS } from '../store/events.mjs';

export const ERROR_CODES = Object.freeze({
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  CONFIG: 'CONFIG',
  PROVIDER_ERROR: 'PROVIDER_ERROR',
});

/** Виды событий, которые хранят результаты проверок релиза. */
export const GATE_EVENT_KINDS = Object.freeze(['gate_run', 'gate_failed']);

export class CiToolError extends Error {
  constructor(code, message, { cause, providerCode } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'CiToolError';
    this.code = code;
    if (providerCode !== undefined) this.providerCode = providerCode;
  }
}

const fail = (code, message, options) => {
  throw new CiToolError(code, message, options);
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Необязательная непустая строка: null/undefined - «не задано». */
const optionalText = (value, name) => {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || !value.trim()) {
    fail(ERROR_CODES.INVALID_ARGUMENT, name + ': непустая строка обязательна');
  }
  return value.trim();
};

/**
 * Инструменты CI и проверок над одним хранилищем и GitProvider.
 *
 * @param {object} params
 *   store - открытый store (cards, cards.releases, events); actor - user|lead|agent|system
 *   (проверяется, хотя инструменты read-only); provider - GitProvider (§12.5), нужен
 *   только ci_status.
 */
export function createCiTools({ store, actor = 'lead', provider, rulesVersion = '1' } = {}) {
  if (!store || typeof store.cards?.get !== 'function'
    || typeof store.cards?.releases?.get !== 'function'
    || typeof store.cards?.releases?.listCheckRuns !== 'function'
    || typeof store.events?.list !== 'function') {
    fail(ERROR_CODES.CONFIG, 'createCiTools.store: нужен открытый store (cards, releases, events)');
  }
  if (!EVENT_ACTORS.includes(actor)) {
    fail(ERROR_CODES.INVALID_ARGUMENT, 'createCiTools.actor: один из ' + EVENT_ACTORS.join(', '));
  }

  /** Провайдер с нужным методом чтения: отсутствие - CONFIG, а не пустой статус. */
  const providerFor = (method) => {
    if (!provider || typeof provider[method] !== 'function') {
      fail(ERROR_CODES.CONFIG, 'ci_status: GitProvider не подключён (' + method + ') - статус CI недоступен');
    }
    return provider;
  };

  /** Вызов провайдера: его ошибка становится PROVIDER_ERROR с исходным кодом. */
  const readProvider = async (method, target) => {
    try {
      return await providerFor(method)[method](target);
    } catch (error) {
      if (error instanceof ProviderError) {
        fail(ERROR_CODES.PROVIDER_ERROR, 'ci_status: ' + error.message, { cause: error, providerCode: error.code });
      }
      throw error;
    }
  };

  /** Неуспешные job'ы прогона: по ним видно, что именно упало (§14.1). */
  const failedJobsOf = (result) => (result.jobs ?? [])
    .filter((job) => job.conclusion && job.conclusion !== 'success')
    .map((job) => String(job.name ?? ''));

  /**
   * k5911: адаптер CI - производитель событий ci_red/ci_green и снимка ci_status.
   * pending/unknown событий не дают (P-3: не зелёный); красный ПР несёт prUrl,
   * чтобы flow-runner видел его тем же видом ci_red.
   */
  const recordCiObservation = (target, result) => {
    if (target.branch !== undefined && typeof store.ciStatus?.save === 'function') {
      try {
        store.ciStatus.save({
          branch: target.branch,
          sha: result.sha ?? '',
          red: result.status === CI_STATUS.RED,
          conclusion: result.status,
          jobs: failedJobsOf(result),
          runUrl: result.runUrl ?? '',
        });
      } catch { /* снимок статуса - не причина ронять чтение CI */ }
    }
    const kind = ciEventFor(result);
    if (!kind) return;
    const failedJobs = failedJobsOf(result);
    if (target.branch !== undefined) {
      if (kind === 'ci_green') {
        if (typeof result.sha !== 'string' || !result.sha) return;
        store.events.append({
          kind, actor, agent: null, rulesVersion,
          payload: { branch: target.branch, sha: result.sha },
        });
        return;
      }
      store.events.append({
        kind, actor, agent: null, rulesVersion,
        payload: {
          branch: target.branch, sha: result.sha ?? null,
          ...(failedJobs.length ? { failedJobs } : {}),
          runUrl: result.runUrl ?? null,
        },
      });
      return;
    }
    const pr = target.pr;
    if (kind === 'ci_green' && (typeof result.sha !== 'string' || !result.sha)) return;
    store.events.append({
      kind, actor, agent: null, rulesVersion,
      payload: {
        branch: 'pr:' + pr, prUrl: pr, sha: result.sha ?? null,
        ...(kind === 'ci_red' && failedJobs.length ? { failedJobs } : {}),
        ...(kind === 'ci_red' && result.runUrl ? { runUrl: result.runUrl } : {}),
      },
    });
  };

  /**
   * ci_status: статус CI ветки или ПР (ровно один аргумент). unknown - честное
   * «CI не проверен», зелёным не считается (§12.5, P-3).
   */
  const ciStatus = async (args = {}) => {
    if (!isPlainObject(args)) fail(ERROR_CODES.INVALID_ARGUMENT, 'ci_status: аргументы - объект');
    const branch = optionalText(args.branch, 'ci_status.branch');
    const pr = optionalText(args.pr, 'ci_status.pr');
    if ((branch === null) === (pr === null)) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'ci_status: нужен ровно один из branch или pr');
    }
    const raw = await readProvider(pr === null ? 'getBranchCi' : 'getPrCi', pr ?? branch);
    let result;
    try {
      result = ciResult(raw);
    } catch (error) {
      fail(ERROR_CODES.PROVIDER_ERROR, 'ci_status: провайдер вернул неверный статус: ' + error.message, { cause: error });
    }
    const target = pr === null ? { branch } : { pr };
    recordCiObservation(target, result);
    return {
      ok: true,
      ...result,
      panel: ciPanelLine(result),
      target,
    };
  };

  const gateEvents = (releaseId) => GATE_EVENT_KINDS
    .flatMap((kind) => store.events.list({ kind, afterId: 0 }))
    .filter((event) => event.payload?.releaseId === releaseId);

  /** События этапов: по карточке (если задана) и/или по имени этапа. */
  const stageEvents = (cardId, stage) => {
    if (cardId === null && stage === null) return [];
    return store.events.list({ kind: 'stage', ...(cardId === null ? {} : { cardId }), afterId: 0 })
      .filter((event) => stage === null || event.payload?.stage === stage)
      .map((event) => ({
        source: 'event',
        kind: event.kind,
        cardId: event.cardId,
        stage: event.payload?.stage ?? null,
        sec: event.payload?.sec ?? null,
        ok: null,
        ts: event.ts,
      }));
  };

  /** Прогоны проверок релиза из release_check_runs и журнала gate_run/gate_failed. */
  const releaseResults = (releaseId) => {
    if (!store.cards.releases.get(releaseId)) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'check_run: релиз «' + releaseId + '» не найден');
    }
    const runs = store.cards.releases.listCheckRuns(releaseId).map((run) => ({
      source: 'release_check_runs',
      releaseId,
      name: run.name,
      ok: run.ok,
      numbers: run.numbers,
      durationSec: run.durationSec,
      ts: run.ts,
    }));
    const gates = gateEvents(releaseId).map((event) => ({
      source: 'event',
      kind: event.kind,
      releaseId,
      name: event.payload?.name ?? null,
      ok: event.payload?.ok === true,
      numbers: event.payload?.numbers ?? {},
      durationSec: event.payload?.durationSec ?? null,
      ts: event.ts,
    }));
    return [...runs, ...gates];
  };

  /**
   * check_run: сохранённые результаты проверок по карточке, релизу или этапу.
   * card даёт свой релиз и события этапов карточки, release - прогоны релиза,
   * stage - имя этапа в событиях stage. Хотя бы один фильтр обязателен; пустой
   * набор - отказ INVALID_ARGUMENT: «нечего показать» не выдаётся за успех.
   */
  const checkRun = (args = {}) => {
    if (!isPlainObject(args)) fail(ERROR_CODES.INVALID_ARGUMENT, 'check_run: аргументы - объект');
    const cardId = optionalText(args.card, 'check_run.card');
    const releaseArg = optionalText(args.release, 'check_run.release');
    const stage = optionalText(args.stage, 'check_run.stage');
    if (cardId === null && releaseArg === null && stage === null) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'check_run: нужен хотя бы один фильтр - card, release или stage');
    }
    const card = cardId === null ? null : store.cards.get(cardId);
    if (cardId !== null && !card) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'check_run: карточка «' + cardId + '» не найдена');
    }
    const releaseId = releaseArg ?? card?.releaseId ?? null;
    const results = [
      ...(releaseId === null ? [] : releaseResults(releaseId)),
      ...stageEvents(cardId, stage),
    ].sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
    if (!results.length) {
      const scope = [
        cardId === null ? null : 'card ' + cardId,
        releaseId === null ? null : 'release ' + releaseId,
        stage === null ? null : 'stage ' + stage,
      ].filter(Boolean).join(', ');
      fail(ERROR_CODES.INVALID_ARGUMENT, 'check_run: по ' + scope + ' нет сохранённых проверок');
    }
    const counted = results.filter((item) => typeof item.ok === 'boolean');
    return {
      ok: true,
      scope: { card: cardId, release: releaseId, stage },
      results,
      passed: counted.filter((item) => item.ok).length,
      failed: counted.filter((item) => !item.ok).length,
    };
  };

  return Object.freeze({ ciStatus, checkRun });
}
