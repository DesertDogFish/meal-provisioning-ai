/**
 * k4156: одна точка правила «нужно ли независимое ревью для среза».
 *
 * Правило (поправка владельца 16.12): ревью обязательно для UI/вёрстки, для правок
 * гейтов/денег/миграций и для крупного среза; мелкий не-UI фикс ревью не требует.
 * guard и spawn-guard читают эту же функцию - правило не разъезжается по копиям.
 */
import { isUiCard, priorityRank } from './process-card.mjs';
import { loadProcessConfig } from './session-settings.mjs';

/** Сколько строк среза (добавленные+удалённые) ещё считается мелкой правкой. */
export const DEFAULT_REVIEW_MIN_LINES = 10;

/** Скрипты-гейты: их правят только через ревью - они судят остальных. */
export const GATE_FILES = ['guard.mjs', 'spawn-guard.mjs', 'iteration-close.mjs', 'flow.mjs', 'mode-guard.mjs', 'integrate.mjs', 'slice.mjs', 'card.mjs'];

/** Настройки политики из scripts/process-config.json → pool (дефолты - если ключа нет). */
export function reviewSettings() {
  const pool = loadProcessConfig()?.pool ?? {};
  const n = Number(pool.reviewMinLines);
  return {
    reviewRequiredForUi: pool.reviewRequiredForUi !== false,
    reviewMinPriority: pool.reviewMinPriority || 'high',
    reviewMinLines: Number.isFinite(n) && n >= 0 ? n : DEFAULT_REVIEW_MIN_LINES,
  };
}

/** Рискованные пути среза: гейты, деньги, миграции. Возвращает совпавшие пути. */
export function riskyPaths(files = []) {
  const hits = [];
  for (const raw of files ?? []) {
    const p = String(raw).replace(/\\/g, '/');
    const base = p.split('/').pop();
    if (p.startsWith('scripts/') && GATE_FILES.includes(base)) hits.push(p);
    else if (/migration|flyway/i.test(p)) hits.push(p);
    else if (/(^|\/)(money|price|pricing|payment|totals?)(\/|\.|-)/i.test(p)) hits.push(p);
  }
  return hits;
}

/**
 * Нужно ли ревью. card - карточка доски, changedLines - добавленные+удалённые строки
 * среза (null - неизвестно), files - изменённые пути, settings - reviewSettings().
 * Возвращает { required, reasons, lines, minLines }.
 */
export function reviewPolicy({ card = null, changedLines = null, files = [], settings = {} } = {}) {
  const n = Number(settings.reviewMinLines);
  const minLines = Number.isFinite(n) && n >= 0 ? n : DEFAULT_REVIEW_MIN_LINES;
  const raw = changedLines == null || changedLines === '' ? null : Number(changedLines);
  const lines = Number.isFinite(raw) ? raw : null;
  const reasons = [];
  if (card && settings.reviewRequiredForUi !== false && isUiCard(card)) reasons.push('UI/вёрстка');
  const risky = riskyPaths(files);
  if (risky.length) reasons.push('гейты/деньги/миграции: ' + risky.join(', '));
  const minRank = priorityRank(settings.reviewMinPriority || 'high');
  if (card && minRank >= 0 && priorityRank(card.priority) >= minRank) reasons.push('критичность ' + (card.priority ?? '?'));
  const small = lines != null && lines < minLines;
  if (!small && lines != null && !reasons.length) reasons.push(`объём ${lines} ≥ ${minLines} строк`);
  const exempt = !reasons.length && (small || lines == null);
  return { required: !exempt, reasons: exempt ? [] : reasons, lines, minLines };
}
