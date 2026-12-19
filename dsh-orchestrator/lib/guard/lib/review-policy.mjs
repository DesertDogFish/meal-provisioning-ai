/**
 * k4156: одна точка правила «нужно ли независимое ревью для среза».
 *
 * Правило (поправка владельца 16.12): ревью обязательно для UI/вёрстки, для правок
 * гейтов/денег/миграций и для крупного среза; мелкий не-UI фикс ревью не требует.
 * guard и spawn-guard читают эту же функцию - правило не разъезжается по копиям.
 */
import { DEFAULT_REVIEW_MIN_LINES } from '../../config/defaults.mjs';
import { isUiCard, priorityRank } from './process-card.mjs';
import { loadProcessConfig } from '../../session-settings.mjs';

/** Сколько строк среза (добавленные+удалённые) ещё считается мелкой правкой; дефолт - lib/config. */
export { DEFAULT_REVIEW_MIN_LINES };

/** Скрипты-гейты в корне scripts/: их правят только через ревью - они судят остальных. */
export const GATE_FILES = ['guard.mjs', 'spawn-guard.mjs', 'iteration-close.mjs', 'flow.mjs', 'mode-guard.mjs', 'integrate.mjs', 'slice.mjs', 'card.mjs'];

/** Владельцы правил вне корня scripts/: точные пути, а не каталог целиком (review-32). */
export const RULE_PATHS = ['scripts/lib/cycle-guard.mjs', 'scripts/lib/review-policy.mjs', 'scripts/process-config.json'];

/** Денежные точки правды: явные пути (itogModel - checkMoneyTotals/moneyTotals). */
export const MONEY_PATHS = ['src/utils/itogModel.ts', 'src/utils/tripDerived.ts', 'scripts/review/itog-money.mjs'];

/** Миграции БД. */
export const MIGRATION_PATH = /^backend\/src\/main\/resources\/db\/migration\//;

/** Настройки политики из scripts/process-config.json → pool (дефолты - если ключа нет). */
export function reviewSettings() {
  const pool = loadProcessConfig()?.pool ?? {};
  const n = Number(pool.reviewMinLines);
  return {
    reviewRequiredForUi: pool.reviewRequiredForUi !== false,
    reviewMinPriority: pool.reviewMinPriority || 'high',
    reviewMinLines: Number.isFinite(n) && n >= 0 ? n : DEFAULT_REVIEW_MIN_LINES,
    // cutover политики: карточки, закрытые раньше, не судятся задним числом (review-32).
    since: pool.reviewSince || pool.deliverySince || null,
  };
}

/** Рискованные пути среза: гейты, деньги, миграции. Возвращает совпавшие пути. */
export function riskyPaths(files = []) {
  const hits = [];
  for (const raw of files ?? []) {
    const p = String(raw).replace(/\\/g, '/').replace(/^\.\//, '');
    const base = p.split('/').pop();
    if (p.startsWith('scripts/') && GATE_FILES.includes(base)) hits.push(p);
    else if (RULE_PATHS.includes(p)) hits.push(p);
    else if (MONEY_PATHS.includes(p)) hits.push(p);
    else if (MIGRATION_PATH.test(p)) hits.push(p);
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
  const since = settings.since == null ? '' : String(settings.since).trim();
  if (card && since && card.completedAt && String(card.completedAt) < since) {
    return { required: false, reasons: [], legacy: true, lines, minLines };
  }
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
