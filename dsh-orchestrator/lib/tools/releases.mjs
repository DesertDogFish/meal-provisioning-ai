/**
 * k4798: инструменты релиза (§12, канон имён - Приложение K: release_create, release_scope,
 * release_checks, release_push, release_block, release_show).
 *
 * Слой тонкий: здесь шаги релиза и права акторов, данные - в store (releases.mjs),
 * git-действия - во внешнем адаптере (pushBranch), прогон проверок - в runChecks.
 * Прямого git и child_process в инструменте нет: адаптеры подменяются в тестах.
 */
import { CI_STATUS, assertProvider } from '../git-provider/provider.mjs';
import { RELEASE_TERMINAL_STATUSES, ReleaseStoreError } from '../store/releases.mjs';

export const RULES_VERSION = '1';
/** Акторы инструментов (§16.1): агент потока получает отказ, оркестратор и владелец - по правилам. */
export const ACTORS = Object.freeze(['user', 'lead', 'agent']);
export const PUSH_BY_SETTING = 'release.pushBy';
export const DEFAULT_BRANCH_PATTERN = 'release-{date}';

export const ERROR_CODES = Object.freeze({
  RELEASE_NOT_FOUND: 'RELEASE_NOT_FOUND',
  RELEASE_FORBIDDEN: 'RELEASE_FORBIDDEN',
  CONFIRM_REQUIRED: 'CONFIRM_REQUIRED',
  RELEASE_BLOCKED: 'RELEASE_BLOCKED',
  RELEASE_ACTIVE_CONFLICT: 'RELEASE_ACTIVE_CONFLICT',
  RELEASE_SCOPE_NOT_LOCKED: 'RELEASE_SCOPE_NOT_LOCKED',
  RELEASE_CHECKS_FAILED: 'RELEASE_CHECKS_FAILED',
  INVALID_STATE: 'INVALID_STATE',
  CI_RED: 'CI_RED',
  CI_NOT_GREEN: 'CI_NOT_GREEN',
  PR_CI_RED: 'PR_CI_RED',
  PR_CI_NOT_GREEN: 'PR_CI_NOT_GREEN',
  PUSH_FAILED: 'PUSH_FAILED',
  PR_FAILED: 'PR_FAILED',
  MERGE_FAILED: 'MERGE_FAILED',
  CONFIG: 'CONFIG',
});

export class ReleaseToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ReleaseToolError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new ReleaseToolError(code, message);
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value.trim();
};

const optionalText = (value, name) => {
  if (value === null || value === undefined) return null;
  return requireText(value, name);
};

/** Краткая карточка для ответов релиза: полный вид не нужен, id/место/статус - да. */
const briefCard = (card) => ({ id: card.id, title: card.title, columnId: card.columnId, status: card.status });

/** Методы релизного фасада store, без которых инструменты не собираются (контракт openStore). */
export const RELEASE_REPOSITORY_METHODS = Object.freeze([
  'create', 'get', 'list', 'addCards', 'block', 'unblock', 'cancel', 'setStatus', 'checks',
  'addCheckRun', 'scopeLocked', 'active', 'cards', 'update', 'lockScope',
]);

/**
 * Инструменты релиза над store и адаптерами.
 *
 * @param {object} params
 *   store - открытый store; releases - репозиторий releases.mjs; provider - GitProvider (§12.5);
 *   pushBranch - асинхронный адаптер пуша ({release, branch, remote}) -> {pushed, sha?, message?};
 *   runChecks - асинхронный исполнитель проверок ({release, checks}) -> [{name, ok, numbers?, durationSec?}];
 *   actor - user|lead|agent; rulesVersion - версия набора правил для событий; now - часы (тест).
 */
export function createReleaseTools({
  store, releases, provider, pushBranch, runChecks, actor = 'lead', rulesVersion = RULES_VERSION,
  now = () => new Date(),
} = {}) {
  if (!store || typeof store.settings?.get !== 'function' || typeof store.events?.append !== 'function') {
    throw new TypeError('createReleaseTools.store: нужен открытый store (settings.get, events.append)');
  }
  const missing = RELEASE_REPOSITORY_METHODS.filter((method) => typeof releases?.[method] !== 'function');
  if (missing.length) throw new TypeError('createReleaseTools.releases: нет методов ' + missing.join(', '));
  assertProvider(provider, 'createReleaseTools.provider');
  if (!ACTORS.includes(actor)) throw new TypeError('createReleaseTools.actor: один из ' + ACTORS.join(', '));
  requireText(rulesVersion, 'createReleaseTools.rulesVersion');
  if (pushBranch !== undefined && typeof pushBranch !== 'function') throw new TypeError('createReleaseTools.pushBranch: функция или undefined');
  if (runChecks !== undefined && typeof runChecks !== 'function') throw new TypeError('createReleaseTools.runChecks: функция или undefined');
  if (typeof now !== 'function') throw new TypeError('createReleaseTools.now: функция часов обязательна');

  const currentDate = () => {
    const value = now();
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) throw new TypeError('createReleaseTools.now: невалидная дата');
    return date;
  };
  const stamp = () => currentDate().toISOString().slice(0, 10);

  /** Права акторов (§12.6, §16.1): агент не управляет релизами; пуш оркестратора - по release.pushBy. */
  const assertAllowed = (action, { push = false } = {}) => {
    if (actor === 'agent') {
      fail(ERROR_CODES.RELEASE_FORBIDDEN, 'release_' + action + ': агент потока не управляет релизами - это оркестратор или владелец');
    }
    // O.6: release.pushBy = owner|orchestrator|auto. Владелец пушит всегда; оркестратор - когда
    // настройка ему это разрешает; owner - только владелец. Прежнее значение 'agent' не принимается.
    if (!push || actor === 'user') return;
    const pushBy = store.settings.get(PUSH_BY_SETTING, 'owner');
    const orchestratorAllowed = pushBy === 'orchestrator' || pushBy === 'auto';
    if (!orchestratorAllowed) {
      fail(ERROR_CODES.RELEASE_FORBIDDEN, 'release_push: ' + PUSH_BY_SETTING + '=' + pushBy + ' - пуш и мерж делает владелец');
    }
  };

  const append = (kind, payload) => store.events.append({ kind, agent: actor, actor, rulesVersion, payload });

  const fromStore = (fn) => {
    try {
      return fn();
    } catch (error) {
      if (error instanceof ReleaseStoreError) throw new ReleaseToolError(error.code, error.message);
      throw error;
    }
  };

  const requireRelease = (id) => {
    const release = releases.get(requireText(id, 'release'));
    if (!release) fail(ERROR_CODES.RELEASE_NOT_FOUND, 'релиз «' + id + '» не найден');
    return release;
  };

  const branchSetting = (key, fallback) => {
    const value = store.settings.get(key, fallback);
    return typeof value === 'string' && value.trim() ? value.trim() : fallback;
  };

  const nextReleaseId = () => {
    const base = 'rel-' + stamp();
    for (let n = 1; n <= 1000; n += 1) {
      const id = n === 1 ? base : base + '-' + n;
      if (!releases.get(id)) return id;
    }
    fail(ERROR_CODES.INVALID_STATE, 'не удалось подобрать id релиза на ' + base);
  };

  const checkDefs = () => {
    const value = store.settings.get('release.checks', []);
    return Array.isArray(value) ? value : [];
  };

  /** Последний прогон каждой обязательной проверки должен быть зелёным (§12.4). */
  const failedRequiredChecks = (releaseId) => {
    const required = new Set(checkDefs().filter((check) => check?.required).map((check) => check.name));
    if (!required.size) return [];
    const latest = new Map();
    for (const run of releases.checks(releaseId)) latest.set(run.name, run);
    return [...required].filter((name) => latest.get(name)?.ok !== true);
  };

  const mergeAllowed = () => store.settings.get('release.autoMergePr', false) === true;

  /** Шаг пуша и CI ветки: часть push, отдельная функция для читаемого размера. */
  const pushBranchStep = async (current) => {
    if (typeof pushBranch !== 'function') fail(ERROR_CODES.CONFIG, 'release_push: git-адаптер пуша не подключён (pushBranch)');
    const pushed = await pushBranch({ release: current, branch: current.releaseBranch, remote: 'origin' });
    if (!pushed || pushed.pushed !== true) {
      fail(ERROR_CODES.PUSH_FAILED, 'release_push: ветка ' + current.releaseBranch + ' не отправлена' + (pushed?.message ? ': ' + pushed.message : ''));
    }
    releases.setStatus(current.id, 'pushing');
    releases.update(current.id, { pushedAt: currentDate().toISOString() });
    append('push', { branch: current.releaseBranch, sha: pushed.sha ?? null });
    const ci = await provider.getBranchCi(current.releaseBranch);
    if (ci.status === CI_STATUS.RED) {
      append('ci_red', {
        branch: current.releaseBranch, sha: ci.sha ?? null, runUrl: ci.runUrl ?? null, releaseId: current.id,
        failedJobs: (ci.jobs ?? []).filter((job) => job.conclusion && job.conclusion !== 'success').map((job) => job.name),
      });
      return { ok: false, code: ERROR_CODES.CI_RED, ci, release: releases.get(current.id), message: 'CI релизной ветки красный - ПР не создаётся' };
    }
    if (ci.status !== CI_STATUS.GREEN) {
      return { ok: false, code: ERROR_CODES.CI_NOT_GREEN, ci, release: releases.get(current.id), message: 'CI релизной ветки не зелёный (' + ci.status + ') - ПР не создаётся' };
    }
    // k5911: зелёный CI ветки - событие ci_green (только при известном sha, иначе не сертифицируем).
    const branchSha = ci.sha ?? pushed.sha ?? null;
    if (typeof branchSha === 'string' && branchSha) {
      append('ci_green', { branch: current.releaseBranch, sha: branchSha });
    }
    const pr = await provider.createPr({
      from: current.releaseBranch,
      to: current.targetBranch,
      title: 'Release ' + current.name,
      body: 'Релиз ' + current.id + ': ' + current.releaseBranch + ' -> ' + current.targetBranch,
    });
    if (!pr?.url) fail(ERROR_CODES.PR_FAILED, 'release_push: провайдер не вернул адрес ПР');
    releases.update(current.id, { prUrl: pr.url });
    append('pr_created', { prUrl: pr.url, fromBranch: current.releaseBranch, toBranch: current.targetBranch });
    return null;
  };

  /** Шаг ПР: CI ПР зелёный, при autoMergePr - мерж; иначе честная остановка на ПР. */
  const prAndMergeStep = async (current) => {
    const prCi = await provider.getPrCi(current.prUrl);
    if (prCi.status === CI_STATUS.RED) {
      append('pr_ci_red', { prUrl: current.prUrl, sha: prCi.sha ?? null, runUrl: prCi.runUrl ?? null });
      append('ci_red', {
        branch: current.releaseBranch, sha: prCi.sha ?? null, prUrl: current.prUrl,
        runUrl: prCi.runUrl ?? null, releaseId: current.id,
        failedJobs: (prCi.jobs ?? []).filter((job) => job.conclusion && job.conclusion !== 'success').map((job) => job.name),
      });
      return { ok: false, code: ERROR_CODES.PR_CI_RED, ci: prCi, release: releases.get(current.id), message: 'CI ПР красный - мержа нет' };
    }
    if (prCi.status !== CI_STATUS.GREEN) {
      return { ok: false, code: ERROR_CODES.PR_CI_NOT_GREEN, ci: prCi, release: releases.get(current.id), message: 'CI ПР не зелёный (' + prCi.status + ') - мержа нет' };
    }
    // k5911: зелёный CI ПР - ci_green с prUrl (flow-runner ci-green-pr/pr-merged).
    if (typeof prCi.sha === 'string' && prCi.sha) {
      append('ci_green', { branch: current.releaseBranch, sha: prCi.sha, prUrl: current.prUrl });
    }
    if (!mergeAllowed()) {
      return { ok: true, pushed: true, prUrl: current.prUrl, merged: false, release: releases.get(current.id), message: 'ПР создан и зелёный: мерж - владелец или release.autoMergePr' };
    }
    const result = await provider.mergePr(current.prUrl);
    if (!result?.merged) fail(ERROR_CODES.MERGE_FAILED, 'release_push: провайдер не подтвердил мерж ПР ' + current.prUrl);
    releases.setStatus(current.id, 'done');
    append('pr_merged', { prUrl: current.prUrl, mergedBy: actor });
    return { ok: true, pushed: true, prUrl: current.prUrl, merged: true, release: releases.get(current.id) };
  };

  return {
    /** release_create: id/ветки по умолчанию - из настроек release.* (§12.2). */
    create({ name, id, sourceBranch, releaseBranch, targetBranch } = {}) {
      assertAllowed('create');
      const source = sourceBranch === undefined ? branchSetting('release.sourceBranch', 'dev') : requireText(sourceBranch, 'release_create.sourceBranch');
      const target = targetBranch === undefined ? branchSetting('release.targetBranch', 'main') : requireText(targetBranch, 'release_create.targetBranch');
      const pattern = branchSetting('release.branchPattern', DEFAULT_BRANCH_PATTERN);
      const branch = releaseBranch === undefined
        ? pattern.split('{date}').join(stamp())
        : requireText(releaseBranch, 'release_create.releaseBranch');
      const releaseId = id === undefined ? nextReleaseId() : requireText(id, 'release_create.id');
      const release = fromStore(() => releases.create({
        id: releaseId,
        name: name === undefined ? branch : requireText(name, 'release_create.name'),
        sourceBranch: source,
        releaseBranch: branch,
        targetBranch: target,
      }));
      append('release_created', { releaseId: release.id });
      return release;
    },

    /** release_scope: набрать карточки; занятая другим релизом карточка - отказ всего набора. */
    scope({ release, cards } = {}) {
      assertAllowed('scope');
      const id = requireText(release, 'release_scope.release');
      if (!Array.isArray(cards) || !cards.length) throw new TypeError('release_scope.cards: непустой массив id карточек обязателен');
      const result = fromStore(() => releases.addCards(id, cards));
      if (result.added.length) append('release_add', { releaseId: id, cards: result.added.map((card) => card.id) });
      return { release: result.release, added: result.added.map(briefCard), skipped: result.skipped.map((card) => card.id) };
    },

    /**
     * release_checks: прогон проверок релиза хостом. Скоуп обязан быть закреплён (§12.3);
     * каждый результат пишется в release_check_runs и событием gate_run/gate_failed.
     */
    async checks({ release } = {}) {
      assertAllowed('checks');
      const id = requireText(release, 'release_checks.release');
      const current = requireRelease(id);
      const scope = releases.scopeLocked(id);
      if (!scope.locked) fail(ERROR_CODES.RELEASE_SCOPE_NOT_LOCKED, 'release_checks: скоуп не закреплён - ' + scope.reason);
      if (typeof runChecks !== 'function') fail(ERROR_CODES.CONFIG, 'release_checks: исполнитель проверок не подключён (runChecks)');
      const defs = checkDefs();
      const results = await runChecks({ release: current, checks: defs.map((def) => ({ ...def })) });
      if (!Array.isArray(results)) throw new TypeError('runChecks: массив результатов проверок обязателен');
      const runs = defs.map((def) => {
        const found = results.find((item) => item?.name === def.name);
        const ok = found?.ok === true;
        const numbers = isPlainObject(found?.numbers) ? found.numbers : {};
        const durationSec = Number.isInteger(found?.durationSec) ? found.durationSec : null;
        const run = fromStore(() => releases.addCheckRun({ releaseId: id, name: def.name, ok, numbers, durationSec }));
        append(ok ? 'gate_run' : 'gate_failed', { releaseId: id, name: def.name, ok, numbers, durationSec });
        return run;
      });
      releases.lockScope(id);
      if (releases.get(id).status === 'preparing') releases.setStatus(id, 'running');
      const required = new Set(defs.filter((check) => check?.required).map((check) => check.name));
      const failedRequired = runs.filter((run) => required.has(run.name) && !run.ok).map((run) => run.name);
      return {
        ok: failedRequired.length === 0,
        release: releases.get(id),
        checks: runs,
        passed: runs.filter((run) => run.ok).length,
        failed: runs.filter((run) => !run.ok).length,
        failedRequired,
      };
    },

    /**
     * release_push: пуш релизной ветки -> CI ветки -> ПР -> CI ПР -> мерж (§12.6).
     * confirm обязателен; второй активный релиз блокирует этот (release-block).
     * Мерж делается только при release.autoMergePr: иначе инструмент останавливается на ПР.
     */
    async push({ release, confirm } = {}) {
      assertAllowed('push', { push: true });
      if (confirm !== true) {
        fail(ERROR_CODES.CONFIRM_REQUIRED, 'release_push: confirm:true обязателен - пуш и ПР меняют внешнее состояние');
      }
      const id = requireText(release, 'release_push.release');
      const current = requireRelease(id);
      if (['done', 'cancelled'].includes(current.status)) {
        fail(ERROR_CODES.INVALID_STATE, 'release_push: релиз уже ' + current.status);
      }
      if (current.blocked) fail(ERROR_CODES.RELEASE_BLOCKED, 'release_push: релиз заблокирован - ' + (current.blockReason ?? 'причина не указана'));
      const scope = releases.scopeLocked(id);
      if (!scope.locked) fail(ERROR_CODES.RELEASE_SCOPE_NOT_LOCKED, 'release_push: скоуп не закреплён - ' + scope.reason);
      const failedRequired = failedRequiredChecks(id);
      if (failedRequired.length) {
        fail(ERROR_CODES.RELEASE_CHECKS_FAILED, 'release_push: не пройдены обязательные проверки: ' + failedRequired.join(', ') + ' - запусти release_checks');
      }
      const other = releases.active(id);
      if (other) {
        const blocked = releases.block(id, 'другой активный релиз: ' + other.id);
        append('release_block', { releaseId: id, reason: blocked.blockReason });
        return {
          ok: false,
          code: ERROR_CODES.RELEASE_ACTIVE_CONFLICT,
          blockedBy: other.id,
          release: blocked,
          message: 'Релиз ' + id + ' заблокирован: активен ' + other.id + ' (один релиз на пуш/ПР)',
        };
      }
      const branchStep = current.prUrl ? null : await pushBranchStep(current);
      if (branchStep) return branchStep;
      return prAndMergeStep(releases.get(id));
    },

    /** release_block: запрет новых мержей в релиз (§12.3), обратимый через release_unblock. */
    block({ release, reason } = {}) {
      assertAllowed('block');
      const id = requireText(release, 'release_block.release');
      requireRelease(id);
      const updated = releases.block(id, optionalText(reason, 'release_block.reason'));
      append('release_block', { releaseId: id, reason: updated.blockReason });
      return updated;
    },

    /** release_unblock: снять запрет мержей; событие хранит причину, которая была снята (может быть null). */
    unblock({ release } = {}) {
      assertAllowed('unblock');
      const id = requireText(release, 'release_unblock.release');
      const current = requireRelease(id);
      const updated = fromStore(() => releases.unblock(id));
      append('release_unblock', { releaseId: id, reason: current.blockReason ?? null });
      return updated;
    },

    /**
     * release_cancel: отмена релиза с confirm. Отмена терминальна и снимает блокировку:
     * статус cancelled, blocked:false, blockReason:null; снятая причина уходит в release_cancelled.reason.
     */
    cancel({ release, confirm } = {}) {
      assertAllowed('cancel');
      if (confirm !== true) {
        fail(ERROR_CODES.CONFIRM_REQUIRED, 'release_cancel: confirm:true обязателен - отмена меняет состояние релиза');
      }
      const id = requireText(release, 'release_cancel.release');
      const current = requireRelease(id);
      if (RELEASE_TERMINAL_STATUSES.includes(current.status)) {
        fail(ERROR_CODES.INVALID_STATE, 'release_cancel: релиз уже ' + current.status);
      }
      const cancelled = fromStore(() => releases.cancel(id));
      append('release_cancelled', {
        releaseId: id,
        ...(current.blockReason === null ? {} : { reason: current.blockReason }),
      });
      return cancelled;
    },

    /** release_show: релиз, его карточки, проверки и текущее состояние скоупа. */
    show({ release } = {}) {
      assertAllowed('show');
      const id = requireText(release, 'release_show.release');
      const current = requireRelease(id);
      const scope = releases.scopeLocked(id);
      const active = releases.active();
      return {
        ...current,
        cards: releases.cards(id).map(briefCard),
        checks: releases.checks(id),
        scopeLocked: scope.locked,
        scopeReason: scope.reason,
        active: active?.id === id,
      };
    },
  };
}
