/**
 * k4732: выбор GitProvider по release.gitProvider: auto|github|manual (§12.5, O.6, Q18).
 * auto - github при наличии токена (секрет git.token), иначе manual: дефолт владельца.
 * Явный github без токена не подменяется молча - провайдер честно деградирует в unknown.
 */
import { createGithubProvider, githubToken } from './github.mjs';
import { createManualProvider } from './manual.mjs';
import { ProviderError } from './provider.mjs';

export const GIT_PROVIDER_SETTING = 'release.gitProvider';
export const GIT_PROVIDER_MODES = Object.freeze(['auto', 'github', 'manual']);

/** Значение настройки как enum; мусор в БД - понятная ошибка, а не тихий manual. */
export function gitProviderMode(settings) {
  const raw = settings?.get?.(GIT_PROVIDER_SETTING, 'auto') ?? 'auto';
  const mode = String(raw).trim().toLowerCase();
  if (!GIT_PROVIDER_MODES.includes(mode)) {
    throw new ProviderError('CONFIG', 'release.gitProvider: ожидается auto|github|manual, получено «' + raw + '»');
  }
  return mode;
}

/** Фактический провайдер: auto разворачивается в github (есть токен) или manual. */
export function resolveGitProvider(settings) {
  const mode = gitProviderMode(settings);
  if (mode !== 'auto') return mode;
  return githubToken(settings) ? 'github' : 'manual';
}

/**
 * Собрать провайдер. repo (owner/name) нужен github-режиму для CI ветки и createPr;
 * fetchImpl/sleep/now - точки подмены в тестах; ciTimeoutMin переопределяет настройку.
 */
export function createGitProvider(options = {}) {
  const { settings, repo = '', fetchImpl, timeoutMs, sleep, now, ciTimeoutMin } = options;
  if (!settings || typeof settings.get !== 'function') {
    throw new TypeError('createGitProvider.settings: нужен доступ к настройкам (get)');
  }
  const mode = resolveGitProvider(settings);
  if (mode === 'github') return createGithubProvider({ settings, repo, fetchImpl, timeoutMs });
  const timeoutMin = ciTimeoutMin ?? settings.get('release.ciTimeoutMin', 10);
  return createManualProvider({ timeoutMin, sleep, now });
}
