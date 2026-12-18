/**
 * Сборка релизного сервиса инструментов из store.releases.
 *
 * Релизный репозиторий - фасад store (lib/store/releases.mjs): runtime только читает его
 * методы и передаёт в createReleaseTools. Неполный фасад store здесь не переписывается:
 * отказ перечисляет недостающие методы, а решение - за openStore (lib/store/index.mjs).
 *
 * release_cancel живёт здесь, потому что createReleaseTools его не отдаёт, а существующие
 * файлы lib в этом срезе не меняются. Отмена - тонкая оболочка над тем же репозиторием:
 * права актора и существование релиза проверяет release_show, событие - release_cancelled.
 */
import { ERROR_CODES, ReleaseToolError, createReleaseTools } from './releases.mjs';

/** Методы релизного фасада, без которых createReleaseTools не собирается. */
export const RELEASE_REPOSITORY_METHODS = Object.freeze([
  'create', 'get', 'list', 'addCards', 'block', 'setStatus', 'checks', 'addCheckRun',
  'scopeLocked', 'active', 'cards', 'update', 'lockScope',
]);

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value.trim();
};

/** store.releases или понятный отказ с полным списком недостающих методов. */
function requireReleases(store) {
  if (!store || typeof store !== 'object') {
    throw new TypeError('createReleaseRuntime.store: нужен открытый store (openStore)');
  }
  const releases = store.releases;
  const missing = RELEASE_REPOSITORY_METHODS.filter((method) => typeof releases?.[method] !== 'function');
  if (missing.length) {
    throw new TypeError('createReleaseRuntime.store.releases: нет методов ' + missing.join(', ')
      + ' - store не переписывается; релизный фасад должен отдавать openStore (lib/store/index.mjs)');
  }
  return releases;
}

/**
 * release_cancel: отмена релиза с confirm (O.2: событие release_cancelled).
 * Права и существование релиза - через release_show: одно правило для всех release_*.
 */
function createCancel({ store, releases, tools, actor, rulesVersion }) {
  return function cancel({ release, confirm } = {}) {
    const id = requireText(release, 'release_cancel.release');
    const current = tools.show({ release: id });
    if (confirm !== true) {
      throw new ReleaseToolError(ERROR_CODES.CONFIRM_REQUIRED, 'release_cancel: confirm:true обязателен - отмена меняет состояние релиза');
    }
    if (current.status === 'done' || current.status === 'cancelled') {
      throw new ReleaseToolError(ERROR_CODES.INVALID_STATE, 'release_cancel: релиз уже ' + current.status);
    }
    const cancelled = releases.setStatus(id, 'cancelled');
    store.events.append({ kind: 'release_cancelled', agent: actor, actor, rulesVersion, payload: { releaseId: id } });
    return cancelled;
  };
}

/**
 * Собрать инструменты релиза над store.releases и GitProvider.
 *
 * @param {object} params
 *   store - открытый store (settings.get, events.append, releases); actor - user|lead|agent;
 *   rulesVersion - версия правил для событий; provider - GitProvider (§12.5);
 *   pushBranch/runChecks/now - адаптеры createReleaseTools (в тестах подменяются).
 * @returns {object} инструменты createReleaseTools и cancel.
 */
export function createReleaseRuntime({
  store, actor = 'lead', rulesVersion = '1', provider, pushBranch, runChecks, now,
} = {}) {
  const releases = requireReleases(store);
  const tools = createReleaseTools({
    store, releases, provider, actor, rulesVersion, pushBranch, runChecks, now,
  });
  return { ...tools, cancel: createCancel({ store, releases, tools, actor, rulesVersion }) };
}
