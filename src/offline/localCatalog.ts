import { db } from '../db/indexedDb';
import type { LocalProduct, LocalRecipe } from '../db/schema';
import type { Ingredient, MealType, Recipe, RecipeIngredient, RecipeSource, UnitOfMeasure } from '../types';

import { readFavoriteIds } from './recipeFavorites';

/**
 * Задача k314 (общий предок k307 «офлайн на всех экранах»): чтение каталога
 * блюд из IndexedDB для экранов, которые без сети показывали ошибку.
 *
 * Формат хранения — `LocalRecipe` из `db/schema` (наполняет `catalogSync`),
 * а экрану нужен серверный `Recipe` из `types`. Здесь и только здесь этот
 * перевод: держать его в странице значит размножить правила (имя продукта из
 * справочника, единица по умолчанию, защита от битой записи) по экранам.
 *
 * Совместимость с `normalizeRecipe` в `api/client`: локальный рецепт хранит
 * только пару ingredientId+amount, поэтому подставляем имя из `db.products`
 * («Неизвестный», если продукта нет) и единицу 'PCS' — ровно значения по
 * умолчанию, с которыми нормализуется ответ сервера.
 *
 * Контракт: **никогда не бросает**. Ошибка Dexie (закрытая база, повреждённые
 * данные, приватный режим) — это «кэша нет», экран покажет своё прежнее
 * сообщение об ошибке, а не белую страницу.
 */

const MEAL_TYPES: readonly MealType[] = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'];
const UNIT_VALUES: readonly UnitOfMeasure[] = ['KG', 'L', 'PCS', 'PACK'];
const SOURCES: readonly RecipeSource[] = ['MANUAL', 'ROSSTAT', 'API', 'AI'];

/** Привести значение из локальной записи к MealType (мусор → 'DINNER', как "по умолчанию ужин"). */
function toMealType(value: string | undefined): MealType {
  return MEAL_TYPES.includes(value as MealType) ? (value as MealType) : 'DINNER';
}

/** Привести единицу продукта к UnitOfMeasure; неизвестная — 'PCS' (совместимо с normalizeRecipe). */
function toUnit(value: string | undefined): UnitOfMeasure {
  return UNIT_VALUES.includes(value as UnitOfMeasure) ? (value as UnitOfMeasure) : 'PCS';
}

/** Привести источник рецепта к RecipeSource; неизвестный — 'MANUAL'. */
function toSource(value: string | undefined): RecipeSource {
  return SOURCES.includes(value as RecipeSource) ? (value as RecipeSource) : 'MANUAL';
}

/**
 * Локальная запись продукта → `Ingredient` рецепта.
 * Поля фасовки переносим, если они есть: без них чеклист и чек в офлайне
 * не знают packSize/roundToPacks (та же причина, что Fix-2 п.3/4 в normalizeRecipe).
 */
function toIngredient(product: LocalProduct, id: string): Ingredient {
  return {
    id,
    name: product.name,
    unit: toUnit(product.unit),
    category: product.category ?? '',
    categoryId: product.categoryId,
    packSize: product.packSize,
    roundToPacks: product.roundToPacks,
    pieceWeightG: product.pieceWeightG,
    kcalPer100g: product.kcalPer100g,
    enabled: product.enabled,
    emisCode: product.emisCode ?? null,
    createdAt: product.createdAt ?? '',
  };
}

/**
 * Локальная запись блюда → `Recipe` экрана.
 *
 * k2926: `favorite` живёт не в LocalRecipe (каталог общий и перезаписывается дельтой),
 * а в отдельной таблице отметок; здесь она подмешивается, чтобы офлайн-фильтр
 * «только любимые» работал тем же полем, что и онлайн.
 */
function toRecipe(
  local: LocalRecipe,
  products: Map<string, LocalProduct>,
  favorites: Set<string>,
): Recipe {
  const ingredients: RecipeIngredient[] = (local.ingredients ?? []).map((ri) => {
    const ingredientId = String(ri.ingredientId);
    const product = products.get(ingredientId);
    return {
      ingredientId,
      amount: ri.amount,
      ingredient: product
        ? toIngredient(product, ingredientId)
        : {
            id: ingredientId,
            name: 'Неизвестный',
            unit: 'PCS',
            category: '',
            createdAt: '',
          },
    };
  });
  const recipe: Recipe = {
    id: String(local.id),
    // tripId/snapshotOf: trip-scoped копии в локальном каталоге не живут,
    // но поле есть в LocalRecipe — переносим как есть (undefined = справочник).
    tripId: local.tripId ?? undefined,
    name: local.name,
    mealType: toMealType(local.mealType),
    category: local.category,
    baseServings: local.baseServings ?? 2,
    caloriesPerServing: local.caloriesPerServing,
    // V41: инструкции/описание/время готовки переносим из локальной записи
    // (их пишет catalogSync). undefined = записи старого кэша без полей —
    // оставляем undefined, чтобы UI показал «рецепт не заполнен», а не нули.
    instructions: local.instructions ?? undefined,
    description: local.description ?? undefined,
    cookMinutes: local.cookMinutes ?? undefined,
    source: toSource(local.source),
    ingredients,
    favorite: favorites.has(String(local.id)),
    createdAt: local.createdAt ?? '',
  };
  return recipe;
}

/**
 * Прочитать локальный каталог блюд. Пустой массив — кэша нет или он недоступен.
 * Никогда не бросает.
 */
export async function readLocalRecipes(): Promise<Recipe[]> {
  try {
    const [recipes, products, favorites] = await Promise.all([
      db.recipes.toArray(),
      db.products.toArray(),
      readFavoriteIds(),
    ]);
    if (recipes.length === 0) return [];
    const byId = new Map(products.map((p) => [String(p.id), p]));
    return recipes.map((r) => toRecipe(r, byId, favorites));
  } catch (err) {
    console.warn('Не удалось прочитать локальный каталог блюд:', err);
    return [];
  }
}
