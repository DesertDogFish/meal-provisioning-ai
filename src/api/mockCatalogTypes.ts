/**
 * Типы каталога mock-сервера: тело запроса, формы ответов и поверхность сервера.
 * Вынесено из `mockCatalog.ts` (k757); публичный API модуля сохранён реэкспортом.
 */
import type { Ingredient, IngredientPrice, Recipe, UnitOfMeasure } from '../types';

import type { ApiError } from './problemDetailParser';

/** Действующая цена продукта (ProductResponse.currentPrice). */
export interface CurrentPrice { value: number; currency: string; effectiveFrom: string; source: string }

export type MockError = ApiError & { message?: string };

/**
 * Тело запроса каталога. Mock-роуты принимают его НА ГРАНИЦЕ, поэтому поля
 * здесь — `Partial`: ветка роутера читает только свои поля, а пустое тело
 * прежде просто давало `undefined`-поля (поведение сохранено).
 */
export interface CatalogRequestBody extends Partial<Omit<Recipe, 'ingredients' | 'categoryId'>> {
  unit?: UnitOfMeasure;
  /**
   * id категории ПРОДУКТА в мок-справочнике ('cat8'). Исключён из наследования
   * `Recipe`, где k698 добавил числовой `categoryId` категории блюда: mock
   * рецептов числовой id пока не принимает (паритет — отдельной задачей).
   */
  categoryId?: string;
  packSize?: number;
  roundToPacks?: boolean;
  kcalPer100g?: number;
  pieceWeightG?: number;
  emisCode?: string | null;
  pricePerUnit?: number;
  currency?: string;
  effectiveFrom?: string;
  ingredients?: Array<{ ingredientId: string; amount: number }>;
}

/**
 * Что обработчик получает как `body`: фасад `mockServer.ts` прокидывает тело
 * как есть (клиентский `handleRequest<T>` объявляет его `unknown`), а форму
 * проверяет каждая ветка сама — она читает только свои поля и отвечает
 * 400/409 в прежней форме. Поэтому `CatalogRequestBody | unknown` = `unknown`.
 */
export type CatalogRequestData = CatalogRequestBody | unknown;

/**
 * Ответ роутера каталога. Каждая ветка возвращает только свои поля
 * (страница / продукт / check-name / цена / рецепт), поэтому объединение —
 * точная картина ответа без `any` на границе.
 */
export type CatalogRouteResult =
  | CatalogPageResponse
  | RecipesPageResponse
  | CatalogProductResponse
  | CheckNameResponse
  | IngredientPrice
  | Ingredient
  | RecipeResponse
  | Recipe[]
  | null;

/**
 * Продукт в форме ответа GET /admin/products (ProductResponse + обогащение мока).
 * Не `extends Ingredient`: `emisCode` у ответа всегда нормализован в `string | null`,
 * а `priceSyncStatus` приходит из `priceSyncStatusOf` (его сигнатура — `string`,
 * ужесточение до `PriceSyncStatus` потребовало бы правки mockEmis.ts).
 * `ingredientId`-поля совпадают с `Ingredient` по имени и типу.
 */
export interface CatalogProductResponse extends Omit<Ingredient, 'emisCode' | 'priceSyncStatus'> {
  unitLabel: string;
  categoryName: string;
  usageRecipes: number;
  currentPrice: CurrentPrice | undefined;
  emisCode: string | null;
  emisName: string | null;
  priceSyncStatus: string;
  emisSharedCount: number;
  bindingStatus: 'BOUND' | 'UNBOUND';
}

/**
 * Страница каталога рецептов — k784: та же FORM spring `PageResponse`
 * (`RecipeController.getRecipesPage` → `PageResponse.of`), но content — рецепты.
 */
export interface RecipesPageResponse {
  content: RecipeResponse[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

/** Страница каталога — FORM spring PageResponse (`PageResponse.of` на бэкенде). */
export interface CatalogPageResponse {
  content: CatalogProductResponse[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

/** Ответ GET .../check-name (PRODUCT_DUPLICATE диалог). */
export interface CheckNameResponse {
  duplicate: boolean;
  existingId?: string;
  existingName?: string;
  sameUnit?: boolean;
}

/** Рецепт в форме ответа GET /recipes (каталог + рассчитанная калорийность). */
export interface RecipeResponse extends Recipe {
  ingredients: Array<Recipe['ingredients'][number] & { ingredient?: Ingredient; unitLabel?: string }>;
  calculatedCaloriesPerServing: number | null;
  missingKcalIngredients: string[];
}

/**
 * Часть поверхности mock-сервера (`mockServer`), которая нужна каталогу.
 * Методы, отдающие данные, типизированы; роутеры — `handleRequest`-подобно,
 * потому что их ответ зависит от маршрута.
 */
export interface CatalogServer {
  currentPriceOf(p: Ingredient): CurrentPrice | undefined;
  normalizeEmisCode(raw: unknown): string | null;
  recipeToResponse(r: Recipe): RecipeResponse;
  snapRecipeForTrip(tripId: string, r: Recipe): Recipe;
}

// CONTRACT-P1 (PLAN.md Backlog п.1): где продукт занят — для PRODUCT_IN_USE.usedIn.
// resourceId — id сущности мока: в сиде строковый ('rec1'/'trip1'), поэтому не сужаем
// до числового ApiError['usedIn'] (комментарий в problemDetailParser.ts:99 про Long).
export type UsedInResource = { resourceType: string; resourceId: string; resourceName: string };
