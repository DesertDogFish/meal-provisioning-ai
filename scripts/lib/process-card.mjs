/**
 * process-14.12 (P1-3): один критерий «карточка чинит процессный контур».
 * Используют spawn-guard (обход блокировки долгом итераций) и дашборд
 * (метрика process/product) — чтобы правило не расползлось по двум копиям.
 */
export const CARD_CATEGORIES = ['ci-red', 'process', 'product'];

/**
 * k3964: явная категория карточки - поле category или строка «Категория: <...>» в note.
 * null - разметки нет, решает legacy-эвристика по тексту.
 */
export function explicitCategory(card) {
  const direct = String(card?.category ?? '').trim().toLowerCase();
  if (CARD_CATEGORIES.includes(direct)) return direct;
  const m = String(card?.note ?? '').match(/^\s*Категория:\s*(ci-red|process|product)\s*$/mi);
  return m ? m[1].toLowerCase() : null;
}

/** Источник категории для вывода: явная разметка или legacy-эвристика. */
export function categorySource(card) {
  return explicitCategory(card) ? 'явная категория' : 'legacy-эвристика по тексту';
}

export function isProcessCard(card) {
  const explicit = explicitCategory(card);
  if (explicit) return explicit !== 'product';
  const text = [card?.title, card?.note, card?.label].join(' ');
  return /process[- ]?guard|процесс|гипотез|журнал|guard|\bci\b|борд|доск/i.test(text)
    || /tasks\/(process|guard|hypothesis|ci|board|improve)/i.test(String(card?.note || ''));
}

/**
 * Категория карточки для приоритета слота: ci-red > product > process.
 * ci-red — карточка чинит красный CI/гейты (по заголовку/note/файлу задачи);
 * сюда же починка бюджетных гейтов (dep/lint/dup/coverage-бюджеты — это шаги CI):
 * без этого spawn-guard блокировал саму карточку починки dep-бюджета как «продукт»
 * (кейс k3172 components→api, 14.12.2026).
 * process — починка контура; остальное — продукт.
 */
export function cardCategory(card) {
  const explicit = explicitCategory(card);
  if (explicit) return explicit;
  const text = [card?.title, card?.note, card?.label].join(' ');
  if (/(?:^|\s)ci[: ]|ci[- ]?red|красн.*\bci\b|\bci\b.*красн|workflows\/ci|security scans|semgrep|lint[- ]?budget|dep[- ]?budget|dup[- ]?budget|components[- ]?(?:not[- ]to[- ]api|→\s*api)|границы слоёв|coverage.*красн|красн.*coverage|tasks\/(?:dep|lint|dup|ci)-/i.test(text)) return 'ci-red';
  if (isProcessCard(card)) return 'process';
  return 'product';
}

export const CATEGORY_RANK = { 'ci-red': 0, product: 1, process: 2 };

/** Соотношение процессных и продуктовых карточек в снимке доски. */
export function processProductSplit(cards) {
  const list = Array.isArray(cards) ? cards : [];
  const process = list.filter(isProcessCard).length;
  return { process, product: list.length - process, total: list.length };
}

/**
 * P1-3: WIP-лимит на процессный долг. По умолчанию 1 — контур не должен
 * съедать оба слота кодеров; поднимается осознанно в scripts/process-config.json → workers.
 */
/** Дефолт processWipLimit, когда scripts/process-config.json → workers его не задаёт. */
export const DEFAULT_PROCESS_WIP_LIMIT = 1;

export function processWipIssue(cards, settings = {}, { exceptId = null, columnId = 'c2' } = {}) {
  const limit = Math.max(1, Number(settings?.processWipLimit) || DEFAULT_PROCESS_WIP_LIMIT);
  const active = (Array.isArray(cards) ? cards : [])
    .filter((c) => c.columnId === columnId && c.id !== exceptId && isProcessCard(c));
  return active.length >= limit ? { count: active.length, limit, ids: active.map((c) => c.id) } : null;
}

/**
 * k3576 (владелец, 15.12.2026): «разрешается одновременный спавн карточек в кодеров и
 * ревьюеров, если они все направлены на починку CI или гейтов процессов».
 * Карточка починки CI/гейтов — всё, что не продукт (ci-red или процессный контур).
 */
export function isCiGateRepairCard(card) {
  return cardCategory(card) !== 'product';
}

/**
 * Контекст «в работе только починка CI/гейтов»: в колонке работ нет ни одной продуктовой
 * карточки. Пока он true, флейк-гейт и WIP-лимиты к стартам починки не применяются — иначе
 * guard требует старт ci-red карточки, а spawn-guard его запрещает (самоблокировка k3576).
 * Появилась продуктовая карточка в работе — repairOnly=false, прежние лимиты возвращаются.
 */
export function ciRepairContext(cards, { columnId = 'c2', exceptId = null } = {}) {
  const working = (Array.isArray(cards) ? cards : []).filter((c) => c.columnId === columnId && c.id !== exceptId);
  const productIds = working.filter((c) => cardCategory(c) === 'product').map((c) => c.id);
  return { ids: working.map((c) => c.id), productIds, repairOnly: productIds.length === 0 };
}

/**
 * UI/вёрстка-карточка: по ней включаются ограничение «только модели с картинками»
 * и обязательное ревью (reviewRequiredForUi).
 */
export function isUiCard(card) {
  const text = [card?.title, card?.note, card?.label].join(' ');
  return /\bui\b|вёрстк|верстк|экран|скрин|css|tailwind|jsx|tsx|layout|адаптив|responsive|дизайн|макет|фронт|frontend/i.test(text)
    || /(?:^|[\\/])src[\\/](?:components|pages|styles)/i.test(String(card?.note || ''));
}

/** Критичность карточки: чем выше, тем обязательнее независимое ревью. */
export const PRIORITY_RANK = { low: 0, medium: 1, high: 2, critical: 3 };

/** Числовой ранг критичности; неизвестная - -1 (не выше порога). */
export function priorityRank(priority) {
  return PRIORITY_RANK[String(priority ?? '').toLowerCase()] ?? -1;
}
