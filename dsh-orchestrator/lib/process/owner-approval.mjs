/**
 * k4537: единый владелец разрешения владельца (owner approval).
 *
 * Источники по приоритету:
 *   1. --owner-ok "<цитата>" (передаётся вызывающим как cliQuote);
 *   2. запись по карточке в tmp/owner-approvals.json;
 *   3. глобальная настройка store → ownerApprovals.
 *
 * Срок жизни действует, только если он задан (maxAgeHours в записи или в настройке):
 * старые записи без срока ведут себя как раньше. Без цитаты, с чужой/пустой карточкой
 * или с истёкшим сроком разрешения нет.
 *
 * k4599: `ownerApprovals.enabled === false` - мастер-выключатель: обходы не работают
 * вовсе, ни --owner-ok, ни tmp-записи (глобальная настройка гасит все источники).
 */
import fs from 'node:fs';

import { loadProcessConfig } from '../session-settings.mjs';

export const OWNER_APPROVALS_FILE = 'tmp/owner-approvals.json';
export const OWNER_APPROVALS_SOURCE = 'store → ownerApprovals';

/** Причина отказа, когда обходы выключены настройкой (k4599). */
export const OWNER_APPROVALS_DISABLED = 'обходы выключены настройкой ownerApprovals';

/**
 * Мастер-выключатель обходов (k4599): enabled === false гасит ВСЕ источники.
 * Отсутствие настройки или enabled:true - прежнее поведение.
 */
export function ownerApprovalsDisabled(config) {
  const c = config?.ownerApprovals;
  return Boolean(c && typeof c === 'object' && c.enabled === false);
}

/** Часы срока: только положительное число; мусор/0/пусто → null (= срок не задан). */
export function positiveHours(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Нормализация любой из форм файла: [ … ] | { approvals: [ … ] } | { card, at, quote }.
 * Записи без карточки или цитаты отбрасываются: разрешение без цитаты не разрешение.
 */
export function parseOwnerApprovals(raw) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.approvals) ? raw.approvals : raw?.card ? [raw] : [];
  return list
    .filter((r) => r && typeof r === 'object' && typeof r.card === 'string' && r.card.trim() && typeof r.quote === 'string' && r.quote.trim())
    .map((r) => ({
      card: r.card.trim(),
      at: typeof r.at === 'string' ? r.at : null,
      quote: r.quote.trim(),
      maxAgeHours: positiveHours(r.maxAgeHours),
    }));
}

/** Записи из файла (по умолчанию tmp/owner-approvals.json); нет файла/битый JSON → []. */
export function readOwnerApprovals(file = OWNER_APPROVALS_FILE) {
  try {
    return parseOwnerApprovals(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return [];
  }
}

/** Глобальное разрешение из process-config: включено и есть цитата, иначе null. */
export function ownerApprovalFromConfig(config) {
  const c = config?.ownerApprovals;
  if (!c || typeof c !== 'object' || c.enabled !== true) return null;
  const quote = typeof c.quote === 'string' ? c.quote.trim() : '';
  if (!quote) return null;
  return {
    card: null,
    at: typeof c.since === 'string' ? c.since : null,
    quote,
    maxAgeHours: positiveHours(c.maxAgeHours),
    by: typeof c.by === 'string' ? c.by : 'owner',
  };
}

/** Когда запись протухнет; null — срок не задан (или даты нет, но срок и не задан). */
export function expiresAtOf(rec) {
  const hours = positiveHours(rec?.maxAgeHours);
  const at = Date.parse(rec?.at);
  return hours && Number.isFinite(at) ? new Date(at + hours * 3600e3) : null;
}

/** Протухла ли запись. Срок не задан → никогда (legacy-записи не ломаем). */
export function isExpired(rec, now = new Date()) {
  const hours = positiveHours(rec?.maxAgeHours);
  if (!hours) return false;
  const at = Date.parse(rec?.at);
  if (!Number.isFinite(at)) return true; // срок задан, а даты нет - свежесть не доказать
  return at + hours * 3600e3 <= now.getTime();
}

/**
 * Одно разрешение владельца или null.
 * @param {object} opts
 * @param {string} opts.card        карточка; пустая → разрешения нет (настройка её не заменяет)
 * @param {string} [opts.file]      путь к tmp-файлу записей
 * @param {Array}  [opts.approvals] уже прочитанные записи (для тестов/повторного чтения)
 * @param {Date}   [opts.now]
 * @param {string} [opts.cliQuote]  цитата из --owner-ok (высший приоритет)
 * @param {object} [opts.config]    настройки процесса (по умолчанию из store)
 * @param {boolean}[opts.allowGlobal] учитывать глобальную настройку (по умолчанию да)
 * @returns {{ok: true, quote: string, source: string, expiresAt: Date|null}|{ok: false, reason: string}|null}
 *   null - разрешения нет; {ok:false, reason} - обходы выключены мастер-выключателем.
 */
export function findOwnerApproval({
  card = '',
  file = OWNER_APPROVALS_FILE,
  approvals,
  now = new Date(),
  cliQuote = '',
  config,
  allowGlobal = true,
} = {}) {
  const cfg = config ?? loadProcessConfig();
  // k4599: выключатель проверяется ДО источников - при enabled:false не действуют
  // ни --owner-ok, ни tmp-запись, ни глобальная цитата.
  if (ownerApprovalsDisabled(cfg)) return { ok: false, reason: OWNER_APPROVALS_DISABLED };

  const nowDate = now instanceof Date ? now : new Date(now);
  const quote = String(cliQuote || '').trim();
  if (quote) return { ok: true, quote, source: '--owner-ok', expiresAt: null };

  const cardId = String(card || '').trim();
  if (!cardId) return null;

  const list = Array.isArray(approvals) ? approvals : readOwnerApprovals(file);
  const mine = list
    .filter((r) => r.card === cardId)
    .sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))
    .find((r) => !isExpired(r, nowDate));
  if (mine) return { ok: true, quote: mine.quote, source: file, expiresAt: expiresAtOf(mine) };

  if (!allowGlobal) return null;
  const global = ownerApprovalFromConfig(cfg);
  if (global && !isExpired(global, nowDate)) {
    return { ok: true, quote: global.quote, source: OWNER_APPROVALS_SOURCE, expiresAt: expiresAtOf(global) };
  }
  return null;
}

/** Человеческая строка для подсказок: цитата, источник и сколько жить. */
export function describeOwnerApproval(res) {
  if (!res) return 'разрешения владельца нет';
  if (res.ok === false) return res.reason;
  const until = res.expiresAt ? `действует до ${res.expiresAt.toISOString()}` : 'срок не задан';
  const by = typeof res.by === 'string' && res.by.trim() ? '; разрешил: ' + res.by.trim() : '';
  return `${res.quote} (источник: ${res.source}${by}; ${until})`;
}
