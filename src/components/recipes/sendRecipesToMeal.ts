import type { BatchMealResponse } from '../../api/meals';
import { createMealsBatchInTrip } from '../../hooks/useMealsApi';
import { createLocalMeal, isNetworkError } from '../../offline/tripLocalActions';
import type { MealType, Recipe, TripMeal } from '../../types';

/** Лимит пачки на бэкенде (ADR 19, TripService.MAX_BATCH): больше — 400. */
export const MEALS_BATCH_LIMIT = 20;

/** Что кладём: поход → день → приём из листа «Куда положить». */
export interface SendTarget {
  tripId: string;
  dayId: string;
  mealType: MealType;
}

/**
 * Результат отправки. `online` — ушли одним POST :batch; `offline` — нет сети,
 * каждое блюдо легло локально в очередь (createLocalMeal) и уйдёт штатным реплеем.
 */
export interface SendResult {
  mode: 'online' | 'offline';
  sent: number;
  meals: Array<{ id: string; recipeId: string }>;
}

/**
 * Стабильный ключ идемпотентности пачки: «адрес + состав в порядке выбора».
 * Новая попытка с тем же составом — тот же ключ (идемпотентно); другой состав
 * или другой день — другой ключ.
 */
export function batchIdempotencyKey(target: SendTarget, recipeIds: string[]): string {
  const raw = `meals-batch|${target.tripId}|${target.dayId}|${target.mealType}|${recipeIds.join(',')}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `rm-batch-${hash.toString(16).padStart(8, '0')}`;
}

/**
 * k1691 (срез 4, шаг 8; ADR 19): отправка выбранных блюд в приём.
 *
 * Онлайн — ОДИН запрос `meals:batch` с одним стабильным Idempotency-Key:
 * ключ строится из адреса и состава пачки, поэтому повтор «того же самого»
 * (двойной клик по «Добавить», повторная попытка после обрыва) не создаёт
 * дублей, а новая пачка с другим составом получает свой ключ.
 *
 * Офлайн (сетевой сбой) — новый тип очереди не заводим: на каждый рецепт
 * вызываем существующий createLocalMeal(); обычный реплей дошлёт их
 * одиночными POST (offline-sync-autosolve.md).
 *
 * Ошибки сервера (400/403/404/409) не глушим: пачка атомарна, частичного
 * успеха нет, и лист должен показать причину, а не притвориться, что вышло.
 */
export async function sendRecipesToMeal(
  recipes: Array<Pick<Recipe, 'id'> & Record<string, unknown>>,
  target: SendTarget,
  options: { idempotencyKey?: string } = {},
): Promise<SendResult> {
  if (recipes.length === 0) {
    throw new Error('Нечего отправлять: не выбрано ни одного блюда');
  }

  const recipeIds = recipes.map((r) => String(r.id));
  const key = options.idempotencyKey
    ?? batchIdempotencyKey(target, recipeIds);

  try {
    const created: BatchMealResponse[] = await createMealsBatchInTrip(
      target.tripId,
      target.dayId,
      { mealType: target.mealType, recipeIds },
      key,
    );
    return {
      mode: 'online',
      sent: created.length,
      // Рецепт сопоставляем по recipeId из ответа; нет поля — по порядку (бэкенд
      // возвращает список в порядке присланных id, ADR 19).
      // Наблюдение 11.12.2026 (стенд, k1691): живой :batch возвращает id=null —
      // блюда сохраняются без id, id выдаётся позже. Для отправки он не нужен:
      // пустой id остаётся пустым, а не превращается в "null"/undefined-строку.
      meals: created.map((m, i) => ({
        id: m.id == null ? '' : String(m.id),
        recipeId: String(m.recipeId ?? recipeIds[i] ?? ''),
      })),
    };
  } catch (err) {
    if (!isNetworkError(err)) throw err;
    const local: TripMeal[] = [];
    for (const recipe of recipes) {
      local.push(await createLocalMeal({
        tripId: target.tripId,
        dayId: target.dayId,
        mealType: target.mealType,
        recipe: recipe as unknown as Recipe,
      }));
    }
    return {
      mode: 'offline',
      sent: local.length,
      meals: local.map((m) => ({ id: m.id, recipeId: String(m.recipeId) })),
    };
  }
}
