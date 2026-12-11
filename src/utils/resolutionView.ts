import type {
  ResolutionCandidate,
  ResolutionCounts,
  ResolutionItem,
  ResolutionReport,
  ResolutionStatus,
} from '../types/resolution';

/**
 * Экран «Разобрать» (/resolution): чистая логика карточек.
 *
 * Здесь только расчёты, которые легко тестировать без DOM и без сети:
 *  • какие строки уходят в какую вкладку (активные / «по вкусу» / отложенные);
 *  • сколько граммов зависит от названия (границы покупки);
 *  • какие написания показывать как «примеры исходных».
 *
 * Почему правила живут здесь, а не в компоненте: их проверяют и карточка, и
 * вкладки, и пустое состояние — разъехавшиеся копии дали бы «вкладка говорит 3,
 * список показывает 2».
 */

/** Вкладка экрана. `all` — «Все», с авто-связанными строками. */
export type ResolutionTab = 'active' | 'taste' | 'deferred' | 'all';

/** Сколько разных написаний показывать в карточке (по решению: 3–5). */
export const MAX_VARIANTS = 5;

/** Подпись статуса для бейджа карточки. */
export const STATUS_LABEL: Record<ResolutionStatus, string> = {
  RESOLVED: 'связано автоматически',
  AUTO_LINKED: 'предложено автоматически',
  SUGGESTED: 'есть похожие',
  UNRESOLVED: 'нет в справочнике',
  DEFERRED: 'отложено',
};

/** Единицы, которые считаются граммами без пересчёта. */
const MASS_UNITS = new Set(['г', 'гр', 'грамм', 'грамма', 'граммов', 'g']);

/** Единицы объёма — для продуктов «в литрах» тоже годится как вес (1 мл ≈ 1 г). */
const VOLUME_UNITS = new Set(['мл', 'ml', 'миллилитр', 'миллилитра', 'л', 'l', 'литр', 'литра']);

/**
 * Уникальные написания названия, по частоте убыванию.
 *
 * Нормализация для сравнения — та же, что у ключа группировки (регистр, ё→е,
 * лишние пробелы), но показываем ОРИГИНАЛ: человек должен узнать свою строку.
 */
export function variantsOf(item: ResolutionItem, limit = MAX_VARIANTS): string[] {
  const given = item.variants?.filter(Boolean) ?? [];
  const pool = given.length > 0 ? given : item.occurrences.map((o) => o.raw);
  const seen = new Map<string, { raw: string; count: number }>();
  for (const raw of pool) {
    const text = (raw ?? '').trim();
    if (!text) continue;
    const key = text.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
    const prev = seen.get(key);
    if (prev) prev.count += 1;
    else seen.set(key, { raw: text, count: 1 });
  }
  return [...seen.values()]
    .sort((a, b) => b.count - a.count || a.raw.localeCompare(b.raw, 'ru'))
    .slice(0, limit)
    .map((v) => v.raw);
}

/** Сколько граммов зависит от названия за все запланированные приёмы. */
export function totalGrams(item: ResolutionItem): number {
  let sum = 0;
  for (const o of item.occurrences) {
    const amount = Number(o.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const unit = (o.unit ?? '').toLowerCase().trim();
    const meals = Number(o.mealCount ?? 1);
    const times = Number.isFinite(meals) && meals > 0 ? meals : 1;
    let grams: number;
    if (MASS_UNITS.has(unit)) grams = amount;
    else if (VOLUME_UNITS.has(unit)) grams = amount;
    else if (unit === 'кг' || unit === 'kg') grams = amount * 1000;
    else continue; // штуки без веса штуки в граммы не пересчитываются — не врём числом
    sum += grams * times;
  }
  return Math.round(sum);
}

/** Сколько приёмов пищи зависит от названия (с повторами рецептов в походах). */
export function totalMeals(item: ResolutionItem): number {
  let sum = 0;
  for (const o of item.occurrences) {
    const meals = Number(o.mealCount ?? 1);
    sum += Number.isFinite(meals) && meals > 0 ? meals : 1;
  }
  return sum;
}

/** «по вкусу» — пометка стоит на самом названии или на всех строках. */
export function isToTaste(item: ResolutionItem): boolean {
  if (item.toTaste) return true;
  // Строка со vagueness=TO_TASTE считается «по вкусу» сама по себе: граммов нет
  // не потому, что их забыли, а потому что их не бывает.
  return item.vagueness === 'TO_TASTE' && item.status !== 'RESOLVED';
}

/** Нужна ли ручная работа по названию. */
export function isActionable(item: ResolutionItem): boolean {
  if (item.status === 'RESOLVED' || item.status === 'DEFERRED') return false;
  return !isToTaste(item);
}

/** Счётчики вкладок: одна и та же разметка для бейджей и для фильтрации. */
export function countResolution(report: ResolutionReport | null): ResolutionCounts {
  const items = report?.items ?? [];
  let active = 0;
  let taste = 0;
  let deferred = 0;
  let resolved = 0;
  for (const item of items) {
    if (item.status === 'DEFERRED') deferred += 1;
    else if (item.status === 'RESOLVED') resolved += 1;
    else if (isToTaste(item)) taste += 1;
    else active += 1;
  }
  return { active, toTaste: taste, deferred, resolved, autoLinked: resolved };
}

/** Строки вкладки. */
export function itemsForTab(report: ResolutionReport | null, tab: ResolutionTab): ResolutionItem[] {
  const items = report?.items ?? [];
  switch (tab) {
    case 'active':
      return items.filter(isActionable);
    case 'taste':
      return items.filter((i) => i.status !== 'DEFERRED' && isToTaste(i));
    case 'deferred':
      return items.filter((i) => i.status === 'DEFERRED');
    case 'all':
    default:
      return items;
  }
}

/** Строки, которые сервер применил сам (точное совпадение) — для отчёта пустого экрана. */
export function autoLinkedItems(report: ResolutionReport | null): ResolutionItem[] {
  return (report?.items ?? []).filter(
    (i) => i.status === 'RESOLVED' && (i.confidence >= 0.999 || i.suggestedIngredientId != null),
  );
}

/**
 * Что делаем с карточкой — режим аварийного применения.
 *
 * Главное правило экрана: похожее совпадение НЕ применяется без нажатия.
 * Поэтому `VIEW` — единственное, что допустимо при открытии карточки.
 */
export interface ResolutionOutcome {
  action: 'AUTO_EXACT' | 'VIEW';
  /** id продукта, если применяем автоматически */
  ingredientId: string | number | null;
}

export function outcomeForExactMatch(
  item: ResolutionItem,
  exactProductId?: string | number | null,
): ResolutionOutcome {
  // Точное совпадение: продукт с ТЕМ ЖЕ name_norm. Сервер уже применяет такие
  // строки и помечает их RESOLVED — клиент повторно ничего не пишет.
  if (item.status === 'RESOLVED' && (exactProductId ?? item.suggestedIngredientId) != null) {
    return { action: 'AUTO_EXACT', ingredientId: exactProductId ?? item.suggestedIngredientId ?? null };
  }
  return { action: 'VIEW', ingredientId: null };
}

/** Кандидаты «Похожие продукты»: только реальные продукты, по убыванию сходства. */
export function similarCandidates(item: ResolutionItem): ResolutionCandidate[] {
  return (item.similar ?? [])
    .filter((c) => !c.isNew)
    .sort((a, b) => b.confidence - a.confidence);
}

/** Предложения завести новый продукт («Создать «Трюфель»»). */
export function createCandidates(item: ResolutionItem): ResolutionCandidate[] {
  return (item.similar ?? []).filter((c) => c.isNew);
}

/** «в N блюдах» — по решению владельца считаем рецепты, а не строки состава. */
export function dishesLabel(count: number): string {
  const n = Math.abs(Math.round(count));
  // «в 1 блюде / в 2 блюдах / в 5 блюдах» — предложный падеж
  const word = n % 10 === 1 && n % 100 !== 11 ? 'блюде' : 'блюдах';
  return `в ${n} ${word}`;
}
