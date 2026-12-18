// k4757: сервис интеграции среза (§13.5) - мерж ветки кодера в sourceBranch.
//
// Логика портирована из проектного scripts/integrate.mjs, но ядро не зависит от проекта:
// ожидаемые файлы, категория карточки и статус CI приходят аргументами. Каждая попытка
// пишет integrate_attempt, исход - integrate_ok или integrate_refusal с причиной из
// enum dirty|files|ci|conflict (O.2). Конфликт отдаётся последнему работавшему с кодом.
import { execFileSync } from 'node:child_process';

import { attributionContext } from '../experiments/effective-settings.mjs';

/** Причины отказа интеграции: enum O.2. */
export const INTEGRATE_REFUSAL_REASONS = Object.freeze(['dirty', 'files', 'ci', 'conflict']);

const toDate = (now) => (now instanceof Date ? now : new Date(now));
const iso = (now) => toDate(now).toISOString();

/** git в каталоге: stdout строкой; ошибка - исключение с кодом и stderr. */
function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/** git без исключения: проверки отказа не должны падать стеком. */
function tryGit(cwd, args) {
  try {
    return { ok: true, out: git(cwd, args), err: '' };
  } catch (error) {
    return { ok: false, out: String(error?.stdout ?? '').trim(), err: String(error?.stderr ?? error?.message ?? '').trim() };
  }
}

/**
 * Простой glob для списка файлов карточки: * в пределах сегмента, ** - любая глубина.
 * Шаблон без * сравнивается как путь или префикс каталога (запись с завершающим слэшем).
 */
export function matchesExpected(file, patterns = []) {
  const target = String(file).replace(/\\/g, '/');
  return patterns.some((pattern) => {
    const raw = String(pattern).replace(/\\/g, '/');
    if (!raw.includes('*')) return target === raw || (raw.endsWith('/') && target.startsWith(raw)) || target.startsWith(raw + '/');
    let source = '';
    for (let i = 0; i < raw.length; i += 1) {
      const char = raw[i];
      if (char === '*') {
        if (raw[i + 1] === '*') {
          source += '.*';
          i += 1;
          if (raw[i + 1] === '/') i += 1;
        } else source += '[^/]*';
      } else source += char.replace(/[.+?^$()|[\]\\]/g, '\\$&');
    }
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- source собран из glob с посимвольным экранированием: метасимволы regex становятся литералами, из входа только * -> [^/]* или .*; шаблон - список файлов карточки, не ввод пользователя
    return new RegExp('^' + source + '$').test(target);
  });
}

/** Событие интеграции в журнал: один вид записи на все исходы, атрибуция A/B общая. */
function writeEvent(store, { kind, cardId, payload, at, attribution }) {
  return store.events.append({ kind, ts: iso(at), cardId, ...attribution, payload });
}

/** Отказ: событие integrate_refusal с причиной enum и возврат решения вызывающему. */
function refuse(store, { cardId, reason, detail, extra = {}, at, attribution }) {
  if (!INTEGRATE_REFUSAL_REASONS.includes(reason)) {
    throw new TypeError('integrate_refusal.reason: неизвестная причина «' + reason + '»');
  }
  writeEvent(store, { kind: 'integrate_refusal', cardId, payload: { reason, detail, ...extra }, at, attribution });
  return { ok: false, refusal: { reason, detail, ...extra } };
}

/**
 * Последний работавший с кодом карточки: текущий агент, затем замер, затем событие,
 * затем автор последнего коммита ветки. По нему отдаётся конфликт [РЕШЕНО, ответ 14/5].
 */
export function lastWorker({ store, cardId, branch, repo }) {
  const card = store?.cards?.get(cardId);
  if (card?.currentAgent) return card.currentAgent;
  const measurement = store?.measurements?.list({ cardId, limit: 1 })[0];
  if (measurement?.agent) return measurement.agent;
  const event = store?.events?.list({ cardId, limit: 50 }).find((item) => item.agent);
  if (event?.agent) return event.agent;
  return tryGit(repo, ['log', '-1', '--format=%an', branch]).out || null;
}

/** Самое раннее событие интеграции карточки: от него считается время до успеха. */
function firstIntegrateTs(store, cardId) {
  const stamps = store.events
    .list({ cardId, limit: 1000 })
    .filter((event) => String(event.kind).startsWith('integrate_'))
    .map((event) => Date.parse(event.ts))
    .filter(Number.isFinite);
  return stamps.length ? Math.min(...stamps) : null;
}

/** Проверка ветки и каталога: мержим только в sourceBranch, чужую ветку не трогаем. */
function preflight({ repo, branch, sourceBranch }) {
  const branchHead = tryGit(repo, ['rev-parse', '--verify', branch]);
  if (!branchHead.ok) throw new Error('integrateSlice: ветка ' + branch + ' не найдена в ' + repo);
  const current = tryGit(repo, ['symbolic-ref', '--short', 'HEAD']).out;
  if (current !== sourceBranch) {
    throw new Error('integrateSlice: текущая ветка «' + current + '», мерж только в sourceBranch «' + sourceBranch + '»');
  }
  return branchHead.out;
}

/** Граница списка файлов: diff source...branch против «файлы:» карточки (preCheck - авто-дополнение). */
function filesCheck({ store, cardId, repo, branch, sourceBranch, expectedFiles, preCheck, at, attribution }) {
  const changed = tryGit(repo, ['diff', '--name-only', sourceBranch + '...' + branch]).out
    .split(/\r?\n/).filter(Boolean).map((file) => file.replace(/\\/g, '/'));
  const unexpected = changed.filter((file) => !matchesExpected(file, expectedFiles));
  if (!unexpected.length) return { changed };
  if (!preCheck) return { refusal: refuse(store, { cardId, reason: 'files', detail: 'вне списка карточки: ' + unexpected.join(', '), at, attribution }) };
  // preCheck (рычаг §15 №7): список дополняется фактическим диффом, отказ - только в ручном режиме.
  writeEvent(store, {
    kind: 'integrate_files_augmented',
    cardId,
    payload: { files: unexpected, source: 'git diff ' + sourceBranch + '...' + branch },
    at,
    attribution,
  });
  return { changed };
}

/** Граница CI: свежий красный статус блокирует мерж, кроме карточки починки CI (ci-red). */
function ciCheck(ciStatus, { ciRedCard, sourceBranch }) {
  if (!ciStatus || !ciStatus.red || ciRedCard) return null;
  const failed = Array.isArray(ciStatus.failedJobs) ? ciStatus.failedJobs.join(', ') : '';
  return 'красный CI по ветке ' + (ciStatus.branch ?? sourceBranch) + (failed ? ': ' + failed : '');
}

/** Мерж среза: конфликт откатывается (дерево остаётся чистым) и отдаётся последнему работавшему. */
function mergeBranch({ store, cardId, repo, branch, mergeMessage }) {
  const headBefore = tryGit(repo, ['rev-parse', 'HEAD']).out;
  const merge = tryGit(repo, ['merge', '--no-ff', '-m', mergeMessage, branch]);
  if (merge.ok) return { commitRef: tryGit(repo, ['rev-parse', 'HEAD']).out || headBefore };
  const conflicted = tryGit(repo, ['diff', '--name-only', '--diff-filter=U']).out.split(/\r?\n/).filter(Boolean);
  tryGit(repo, ['merge', '--abort']);
  const assignee = lastWorker({ store, cardId, branch, repo });
  const detail = (conflicted.length ? 'конфликт в: ' + conflicted.join(', ') : 'мерж не прошёл: ' + merge.err)
    + (assignee ? '; последний работал: ' + assignee : '');
  return { conflict: { detail, assignee } };
}

/** Вход сервиса: без хранилища, карточки, ветки и каталога интегрировать нечего. */
function requireOptions({ store, cardId, branch, repo }) {
  if (!store) throw new TypeError('integrateSlice.store: хранилище обязательно');
  if (typeof cardId !== 'string' || !cardId.trim()) throw new TypeError('integrateSlice.cardId: непустая строка обязательна');
  if (typeof branch !== 'string' || !branch.trim()) throw new TypeError('integrateSlice.branch: непустая строка обязательна');
  if (typeof repo !== 'string' || !repo.trim()) throw new TypeError('integrateSlice.repo: путь git-каталога обязателен');
}

/**
 * Интегрировать срез кодера в sourceBranch.
 *
 * Проверки по порядку: дерево чистое (dirty) -> список файлов по git diff (files) ->
 * свежий красный CI (ci) -> мерж без конфликта (conflict). Повторный мерж уже
 * слитой ветки - успех (git отвечает "Already up to date").
 *
 * @param {{store: object, cardId: string, branch: string, repo: string,
 *   sourceBranch?: string, expectedFiles?: string[], preCheck?: boolean,
 *   ciStatus?: object|null, ciRedCard?: boolean, now?: Date|string, mergeMessage?: string}} options
 * @returns {{ok: true, branch: string, sourceBranch: string, commitRef: string, durationSec: number}
 *   | {ok: false, refusal: {reason: string, detail: string, assignee?: string}}}
 */
export function integrateSlice(options = {}) {
  const {
    store, cardId, branch, repo, sourceBranch = 'dev', expectedFiles = [],
    preCheck = true, ciStatus = null, ciRedCard = false, now = new Date(), mergeMessage = null, settings = null,
  } = options;
  requireOptions({ store, cardId, branch, repo });
  const at = toDate(now);
  // Атрибуция A/B одна на вызов: все события интеграции - про эту карточку (§15.5).
  const attribution = attributionContext(settings ?? store.settings, {
    experiments: store.settings?.experiments?.list?.() ?? [],
    cardId,
  });

  const branchHead = preflight({ repo, branch, sourceBranch });
  const startedAt = firstIntegrateTs(store, cardId);
  writeEvent(store, { kind: 'integrate_attempt', cardId, payload: { branch, commitRef: branchHead }, at, attribution });

  const dirty = tryGit(repo, ['status', '--porcelain=v1']).out;
  if (dirty) {
    // Строки дерева - как их печатал CLI: заголовок и список отдельными строками.
    return refuse(store, { cardId, reason: 'dirty', detail: 'грязное дерево:\n' + dirty.split(/\r?\n/).filter(Boolean).join('\n'), at, attribution });
  }

  const files = filesCheck({ store, cardId, repo, branch, sourceBranch, expectedFiles, preCheck, at, attribution });
  if (files.refusal) return files.refusal;
  const ciDetail = ciCheck(ciStatus, { ciRedCard, sourceBranch });
  if (ciDetail) return refuse(store, { cardId, reason: 'ci', detail: ciDetail, at, attribution });

  const merged = mergeBranch({ store, cardId, repo, branch, mergeMessage: mergeMessage ?? 'chore(' + cardId + '): merge ' + branch });
  if (merged.conflict) {
    return refuse(store, {
      cardId, reason: 'conflict', detail: merged.conflict.detail,
      extra: merged.conflict.assignee ? { assignee: merged.conflict.assignee } : {}, at, attribution,
    });
  }

  const durationSec = startedAt === null ? 0 : Math.max(0, Math.round((at.getTime() - startedAt) / 1000));
  writeEvent(store, {
    kind: 'integrate_ok',
    cardId,
    payload: { branch, commitRef: merged.commitRef, sourceBranch, durationSec, files: files.changed.length },
    at,
    attribution,
  });
  return { ok: true, branch, sourceBranch, commitRef: merged.commitRef, durationSec };
}
