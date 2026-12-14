/**
 * k1672 (домашний режим): меню на неделю как чистая функция.
 *
 * Домашняя неделя - те же дни и приёмы, что в походе (решение владельца 03.12.2026:
 * MealType не расширяем), поэтому здесь нет второй модели: только раскладка блюд по
 * слотам «дата × приём». Сначала берём блюдо своего приёма, остальные - как fallback;
 * одно блюдо не повторяется, пока не кончится пул (решение «повторяющиеся блюда: нет,
 * просто добавить дважды» - это про ручное меню, генератор же не дублирует без нужды).
 */
import type { MealType } from '../types';

/** Приёмы домашней недели: как в походе - завтрак/обед/ужин/перекус. */
export const HOME_MEAL_TYPES: MealType[] = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'];

export interface WeeklyMenuRecipe {
  id: string;
  name?: string;
  mealType?: MealType | null;
}

export interface WeeklyMenuSlot {
  /** ISO-дата YYYY-MM-DD. */
  date: string;
  mealType: MealType;
  /** null - каталог пуст, слот честно остаётся пустым. */
  recipeId: string | null;
}

export interface WeeklyMenuOptions {
  /** Первый день, ISO YYYY-MM-DD. */
  start: string;
  /** Сколько дней, по умолчанию 7. */
  days?: number;
  mealTypes?: MealType[];
  recipes: WeeklyMenuRecipe[];
  /** false - брать пул по кругу, не стараясь избегать повторов. */
  avoidRepeats?: boolean;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Сдвиг ISO-даты на n дней (UTC: без DST и часовых поясов). */
export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Очередь блюд на приём: сначала блюда своего приёма, остальные - fallback. */
function buildQueues(mealTypes: MealType[], recipes: WeeklyMenuRecipe[]): Map<MealType, string[]> {
  const queues = new Map<MealType, string[]>();
  for (const mt of mealTypes) {
    const matching = recipes.filter((r) => r.mealType === mt).map((r) => r.id);
    const rest = recipes.filter((r) => r.mealType !== mt).map((r) => r.id);
    queues.set(mt, [...matching, ...rest]);
  }
  return queues;
}

/** Следующее блюдо из пула с обходом недавно использованных; курсор - после взятого. */
function takeRecipe(
  pool: string[],
  seen: Set<string>,
  start: number,
  avoidRepeats: boolean,
): { id: string; next: number } {
  let i = start;
  let id = pool[i % pool.length];
  if (avoidRepeats) {
    let tries = 0;
    while (seen.has(id) && tries < pool.length) {
      i += 1;
      id = pool[i % pool.length];
      tries += 1;
    }
    if (seen.has(id)) { seen.clear(); } // пул кончился - начинаем новый круг
  }
  return { id, next: i + 1 };
}

export function planWeeklyMenu({
  start,
  days = 7,
  mealTypes = HOME_MEAL_TYPES,
  recipes,
  avoidRepeats = true,
}: WeeklyMenuOptions): WeeklyMenuSlot[] {
  if (!ISO_DATE.test(start) || !Number.isInteger(days) || days < 1) return [];
  const slots: WeeklyMenuSlot[] = [];
  const queues = buildQueues(mealTypes, recipes);
  const used = new Map<MealType, Set<string>>();
  const cursor = new Map<MealType, number>();
  for (let day = 0; day < days; day++) {
    const date = addDays(start, day);
    for (const mt of mealTypes) {
      const pool = queues.get(mt) ?? [];
      if (!pool.length) {
        slots.push({ date, mealType: mt, recipeId: null });
        continue;
      }
      const seen = used.get(mt) ?? new Set<string>();
      const { id, next } = takeRecipe(pool, seen, cursor.get(mt) ?? 0, avoidRepeats);
      seen.add(id);
      used.set(mt, seen);
      cursor.set(mt, next);
      slots.push({ date, mealType: mt, recipeId: id });
    }
  }
  return slots;
}
