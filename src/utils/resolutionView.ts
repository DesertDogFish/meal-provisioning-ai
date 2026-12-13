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

/**
 * Вкладка экрана.
 *
 * k1697: рабочие вкладки веба — `auto` (предложено автоматически), `waiting`
 * (ждут решения), `rejected` (отклонено), `linked` (связано). Старые
 * `active`/`taste`/`deferred`/`all` остаются: на них опираются мобильный экран
 * и отчёт, а `all` нужен тестам и пустому состоянию.
 */
export type ResolutionTab =
  | 'auto' | 'waiting' | 'rejected' | 'linked'
  | 'active' | 'taste' | 'deferred' | 'all';

/** Сколько разных написаний показывать в карточке (по решению: 3–5). */
export const MAX_VARIANTS = 5;

/** Подпись статуса для бейджа карточки. */
export const STATUS_LABEL: Record<ResolutionStatus, string> = {
  RESOLVED: 'связано автоматически',
  AUTO_LINKED: 'предложено автоматически',
  SUGGESTED: 'есть похожие',
  UNRESOLVED: 'нет в справочнике',
  REJECTED: 'отклонено',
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

/**
 * Нужна ли ручная работа по названию.
 *
 * k2457: «по вкусу» больше не отдельное состояние (решение владельца): в рецепте
 * было «по вкусу» — значит количество 0, а продукт ПРИСУТСТВУЕТ и его всё равно
 * надо связать со справочником. Поэтому isToTaste не исключает строку из работы.
 */
export function isActionable(item: ResolutionItem): boolean {
  return item.status !== 'RESOLVED' && item.status !== 'DEFERRED' && item.status !== 'REJECTED';
}

/** Счётчики вкладок: одна и та же разметка для бейджей и для фильтрации. */
export function countResolution(report: ResolutionReport | null): ResolutionCounts {
  const items = report?.items ?? [];
  let active = 0;
  let taste = 0;
  let deferred = 0;
  let resolved = 0;
  let auto = 0;
  let rejected = 0;
  for (const item of items) {
    if (item.status === 'DEFERRED') deferred += 1;
    else if (item.status === 'RESOLVED') resolved += 1;
    else if (item.status === 'AUTO_LINKED') auto += 1;
    else if (item.status === 'REJECTED') rejected += 1;
    else if (isToTaste(item)) taste += 1;
    else active += 1;
  }
  // «Ждут решения»: всё, что не связано, не предложено автоматом и не отклонено
  // (отложенные и «по вкусу» тоже ждут человека, поэтому входят сюда).
  const waiting = items.length - resolved - auto - rejected;
  return {
    active,
    toTaste: taste,
    deferred,
    resolved,
    // как на бэкенде: autoLinked = именно AUTO_LINKED, а не все решённые
    autoLinked: auto,
    auto,
    waiting,
    rejected,
    linked: resolved,
  };
}

/**
 * Число для вкладки: одна карта для бейджа и фильтра, чтобы «вкладка говорит 3,
 * список показывает 2» не разъезжалось.
 */
export function countForTab(counts: ResolutionCounts, tab: ResolutionTab): number {
  switch (tab) {
    case 'auto': return counts.auto;
    case 'waiting': return counts.waiting;
    case 'rejected': return counts.rejected;
    case 'linked': return counts.linked;
    case 'active': return counts.active;
    case 'taste': return counts.toTaste;
    case 'deferred': return counts.deferred;
    case 'all':
    default: return counts.auto + counts.waiting + counts.rejected + counts.linked;
  }
}

/** Строки вкладки. */
export function itemsForTab(report: ResolutionReport | null, tab: ResolutionTab): ResolutionItem[] {
  const items = report?.items ?? [];
  switch (tab) {
    case 'auto':
      return items.filter((i) => i.status === 'AUTO_LINKED');
    case 'waiting':
      return items.filter(
        (i) => i.status !== 'RESOLVED' && i.status !== 'AUTO_LINKED' && i.status !== 'REJECTED',
      );
    case 'rejected':
      return items.filter((i) => i.status === 'REJECTED');
    case 'linked':
      return items.filter((i) => i.status === 'RESOLVED');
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

/**
 * k2447: ключ сравнения названий для подписи пары.
 *
 * Та же нормализация, что у справочника (регистр, ё→е, пунктуация), поэтому
 * «Тушенка говяжья 325 г» и «тушенка говяжья 325 г» считаются одним именем.
 */
const nameKey = (value: string | null | undefined): string =>
  (value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{Nd}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Единицы в подписи пары: те же короткие обозначения, что в остальном интерфейсе. */
const UNIT_LABEL: Record<string, string> = { PCS: 'шт.', KG: 'кг', L: 'л', PACK: 'уп.' };

/** Подпись единицы продукта (PCS → «шт.»); неизвестную показываем как есть. */
export function unitLabel(unit: string | null | undefined): string {
  if (!unit) return '';
  return UNIT_LABEL[unit.toUpperCase()] ?? unit.toLowerCase();
}

const unitKey = (unit: string | null | undefined): string => (unit ?? '').trim().toLowerCase();

/**
 * Единица, в которой записана строка рецепта (из упоминания), или null.
 *
 * Единицу лучшего кандидата сюда не подставляем: сравнивать продукт сам с собой
 * бессмысленно, а «единицы не знаем» — это честное «не знаем», а не «совпало».
 */
function rowUnit(item: ResolutionItem): string | null {
  const unit = item.occurrences.find((o) => o.unit)?.unit;
  return unit ? unitKey(unit) : null;
}

/**
 * k2447: подпись кандидата в паре.
 *
 * Если имя кандидата совпадает с названием строки, повторять имя бессмысленно —
 * человек видит «похоже на само себя». Тогда показываем отличие: единицу
 * продукта (шт./кг/л/уп.). Для разных имён подпись остаётся прежней.
 */
export function candidateLabel(item: ResolutionItem, candidate: ResolutionCandidate): string {
  const name = `«${candidate.name}»`;
  if (nameKey(candidate.name) !== nameKey(item.displayName)) return name;
  const unit = unitLabel(candidate.unit);
  return unit ? `${name} · ${unit}` : name;
}

/**
 * Кандидаты «Похожие продукты»: только реальные продукты, по убыванию сходства.
 *
 * k2447: пара «одинаковое имя + одинаковая единица» — это один и тот же продукт
 * (уникальность справочника — name_norm+unit), решать по ней нечего, поэтому не
 * показываем. Если имя совпадает, а единица другая — это разные продукты, пара
 * остаётся, а подпись покажет единицу (см. {@link candidateLabel}).
 */
export function similarCandidates(item: ResolutionItem): ResolutionCandidate[] {
  // Отклонённое название не предлагаем снова, пока его не вернули в работу.
  if (item.status === 'REJECTED') return [];
  const rowUnitKey = rowUnit(item);
  const rowNameKey = nameKey(item.displayName);
  return (item.similar ?? [])
    .filter((c) => !c.isNew)
    // Единицу строки не знаем (бэкенд не отдаёт её в упоминании) - не прячем пару:
    // показать отличие единицей честнее, чем молча решить, что продукт тот же.
    .filter((c) => rowUnitKey == null
      || !(nameKey(c.name) === rowNameKey && unitKey(c.unit) === rowUnitKey))
    .sort((a, b) => b.confidence - a.confidence);
}

/** Предложения завести новый продукт («Создать «Трюфель»»). */
export function createCandidates(item: ResolutionItem): ResolutionCandidate[] {
  if (item.status === 'REJECTED') return [];
  return (item.similar ?? []).filter((c) => c.isNew);
}

/** «в N блюдах» — по решению владельца считаем рецепты, а не строки состава. */
export function dishesLabel(count: number): string {
  const n = Math.abs(Math.round(count));
  // «в 1 блюде / в 2 блюдах / в 5 блюдах» — предложный падеж
  const word = n % 10 === 1 && n % 100 !== 11 ? 'блюде' : 'блюдах';
  return `в ${n} ${word}`;
}

// ---------- k2457: «пачка блюд» ----------

/**
 * Блюдо (рецепт) и продукты, которые в нём нужно разобрать.
 *
 * k2457: решение владельца — «Разбор» это пачка блюд, а не безымянные карточки
 * названий. Блюдо — заголовок, внутри строки продуктов.
 */
export interface ResolutionDishGroup {
  /** id блюда-источника; null — у названия нет упоминаний в рецептах */
  recipeId: string | number | null;
  /** показанное имя блюда; null для группы «без блюда» */
  recipeName: string | null;
  items: ResolutionItem[];
}

/**
 * Ключ блюда для группировки.
 *
 * Имя рецепта важнее id: человек видит блюдо по названию, и демо/мок-данные
 * дают одному блюду разные id строк состава. Два разных рецепта с одинаковым
 * именем сольются в одну карточку — для разбора это безвредно (продукты те же),
 * а вот разорванное на три карточки одно блюдо выглядит как ошибка.
 */
const dishKey = (o: ResolutionItem['occurrences'][number]): string => {
  const name = (o.recipeName ?? '').trim().toLowerCase();
  if (name) return `name:${name}`;
  return o.recipeId != null ? `id:${o.recipeId}` : 'none';
};

/** Сколько РАЗНЫХ блюд используют название (одно блюдо с двумя строками — одно). */
export function dishCount(item: ResolutionItem): number {
  const keys = new Set((item.occurrences ?? []).map(dishKey));
  return keys.size;
}

/**
 * Названия блюд, кроме первого (основного).
 *
 * Строка живёт в карточке СВОЕГО первого блюда, остальные показываются подписью
 * «ещё в N блюдах»: дублировать одну задачу по всем рецептам — шум, а решается
 * название один раз на весь справочник.
 */
export function otherDishNames(item: ResolutionItem): string[] {
  const occ = item.occurrences ?? [];
  if (occ.length <= 1) return [];
  const seen = new Set<string>([dishKey(occ[0])]);
  const names: string[] = [];
  for (const o of occ.slice(1)) {
    const key = dishKey(o);
    if (seen.has(key)) continue;
    seen.add(key);
    const name = (o.recipeName ?? '').trim();
    if (name) names.push(name);
  }
  return names;
}

/** Порядок строк: от чего зависит больше блюд, то выше (поле контракта usageCount). */
const byImpact = (a: ResolutionItem, b: ResolutionItem): number =>
  b.usageCount - a.usageCount || a.displayName.localeCompare(b.displayName, 'ru');

/**
 * Собрать «пачку блюд»: каждый продукт попадает в карточку своего первого блюда.
 *
 * Порядок блюд: сначала те, где больше продуктов (там больше работы), затем по
 * имени; группа без блюда — последняя. Внутри блюда строки по убыванию влияния.
 */
export function groupByDish(items: ResolutionItem[]): ResolutionDishGroup[] {
  const groups = new Map<string, ResolutionDishGroup>();
  for (const item of items) {
    const occ = item.occurrences?.[0];
    const key = occ ? dishKey(occ) : 'none';
    let group = groups.get(key);
    if (!group) {
      group = {
        recipeId: occ?.recipeId ?? null,
        recipeName: (occ?.recipeName ?? '').trim() || null,
        items: [],
      };
      groups.set(key, group);
    }
    group.items.push(item);
  }
  const list = [...groups.values()];
  for (const group of list) group.items.sort(byImpact);
  return list.sort((a, b) =>
    b.items.length - a.items.length
    || (a.recipeId == null ? 1 : 0) - (b.recipeId == null ? 1 : 0)
    || (a.recipeName ?? '').localeCompare(b.recipeName ?? '', 'ru'));
}

/** Число без хвоста: 150 → «150», 0.5 → «0,5» (русская запятая). */
const amountNumber = (n: number): string => String(Math.round(n * 1000) / 1000).replace('.', ',');

/**
 * Количество строкой для одного упоминания.
 *
 * k2457: «по вкусу» показывается как 0 — продукт есть, граммов нет. Это не
 * «нет продукта» и не отдельная вкладка: строка остаётся рабочей.
 */
export function amountLabel(occurrence: ResolutionItem['occurrences'][number], item: ResolutionItem): string {
  const amount = Number(occurrence.amount);
  if (Number.isFinite(amount) && amount > 0) {
    const unit = (occurrence.unit ?? '').trim();
    return unit ? `${amountNumber(amount)} ${unit}` : amountNumber(amount);
  }
  if (isToTaste(item)) return '0 · по вкусу';
  return '0';
}

/** Количество по всем упоминаниям (до двух разных, остальные числом). */
export function amountSummary(item: ResolutionItem): string {
  const labels = [...new Set((item.occurrences ?? []).map((o) => amountLabel(o, item)))];
  const head = labels.slice(0, 2).join(' · ');
  const rest = labels.length > 2 ? ` · +${labels.length - 2}` : '';
  return head + rest;
}

/**
 * «в N блюдах: «Суп», «Плов»» — где ещё встречается название.
 *
 * Основное блюдо уже заголовок карточки, поэтому здесь только остальные: так
 * видно, почему продукт лежит именно под этим блюдом, и не теряется остальное.
 */
export function dishSourcesLabel(item: ResolutionItem): string {
  const count = dishCount(item);
  if (count <= 1) return '';
  const others = otherDishNames(item);
  const shown = others.slice(0, 2).map((name) => `«${name}»`).join(', ');
  const rest = others.length > 2 ? ` +${others.length - 2}` : '';
  return `${dishesLabel(count)}${shown ? `: ${shown}${rest}` : ''}`;
}
