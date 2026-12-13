/**
 * k2457: группировка «пачкой блюд» - вынесено из resolutionView.ts (R8: файл был 452 строки).
 * Чистые функции над контрактом ResolutionItem, без DOM и сети.
 */
import type { ResolutionItem } from '../types/resolution';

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
