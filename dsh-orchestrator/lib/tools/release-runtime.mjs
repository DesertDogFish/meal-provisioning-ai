/**
 * Сборка релизного сервиса инструментов из store.releases.
 *
 * Релизный репозиторий - фасад store (lib/store/releases.mjs): runtime только читает его
 * методы и передаёт в createReleaseTools. Неполный фасад store здесь не переписывается:
 * отказ перечисляет недостающие методы, а решение - за openStore (lib/store/index.mjs).
 */
import { RELEASE_REPOSITORY_METHODS, createReleaseTools } from './releases.mjs';

export { RELEASE_REPOSITORY_METHODS };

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
 * Собрать инструменты релиза над store.releases и GitProvider.
 *
 * @param {object} params
 *   store - открытый store (settings.get, events.append, releases); actor - user|lead|agent;
 *   rulesVersion - версия правил для событий; provider - GitProvider (§12.5);
 *   pushBranch/runChecks/now - адаптеры createReleaseTools (в тестах подменяются).
 * @returns {object} инструменты createReleaseTools (create/scope/show/checks/push/block/unblock/cancel).
 */
export function createReleaseRuntime({
  store, actor = 'lead', rulesVersion = '1', provider, pushBranch, runChecks, now,
} = {}) {
  const releases = requireReleases(store);
  return createReleaseTools({
    store, releases, provider, actor, rulesVersion, pushBranch, runChecks, now,
  });
}
