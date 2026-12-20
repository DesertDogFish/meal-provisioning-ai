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
import {
  productMigrationPath, productMoneyPaths, productRulePaths,
} from '../../runtime-paths.mjs';

/** Сколько строк среза (добавленные+удалённые) ещё считается мелкой правкой; дефолт - lib/config. */
export { DEFAULT_REVIEW_MIN_LINES };

/** Экранирование префикса/пути для RegExp: настройка - текст, а не регулярка. */
const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Регулярка миграций из настроенного префикса; null - миграции не выделяются. */
function migrationRegExp(prefix) {
  const clean = String(prefix ?? '').replace(/\\/g, '/').replace(/^\/+/, '');
  return clean ? new RegExp('^' + escapeRegExp(clean.replace(/\/?$/, '/'))) : null;
}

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
    // k5980: продуктовые точки правды - из настроек, а не из кода бандла.
    moneyPaths: productMoneyPaths(),
    rulePaths: productRulePaths(),
    migrationPath: productMigrationPath(),
  };
}

/**
 * Рискованные пути среза: правила/гейты, деньги, миграции.
 * Списки - из настроек проекта (product.*), явные аргументы важнее store для тестов.
 */
export function riskyPaths(files = [], {
  moneyPaths = productMoneyPaths(),
  rulePaths = productRulePaths(),
  migrationPath = productMigrationPath(),
} = {}) {
  const money = new Set(moneyPaths ?? []);
  const rules = new Set(rulePaths ?? []);
  const migration = migrationRegExp(migrationPath);
  const hits = [];
  for (const raw of files ?? []) {
    const p = String(raw).replace(/\\/g, '/').replace(/^\.\//, '');
    if (rules.has(p) || money.has(p) || migration?.test(p)) hits.push(p);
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
  // settings от reviewSettings несёт product.*; частичный объект теста не ходит в store.
  const risky = riskyPaths(files, {
    moneyPaths: settings.moneyPaths ?? [],
    rulePaths: settings.rulePaths ?? [],
    migrationPath: settings.migrationPath ?? '',
  });
  if (risky.length) reasons.push('гейты/деньги/миграции: ' + risky.join(', '));
  const minRank = priorityRank(settings.reviewMinPriority || 'high');
  if (card && minRank >= 0 && priorityRank(card.priority) >= minRank) reasons.push('критичность ' + (card.priority ?? '?'));
  const small = lines != null && lines < minLines;
  if (!small && lines != null && !reasons.length) reasons.push(`объём ${lines} ≥ ${minLines} строк`);
  const exempt = !reasons.length && (small || lines == null);
  return { required: !exempt, reasons: exempt ? [] : reasons, lines, minLines };
}
