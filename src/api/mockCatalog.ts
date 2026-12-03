/**
 * Подзадача 25 аудита (2026-10-29): модуль выделен из `mockServer.ts` —
 * каталог: категории, продукты (admin/products|ingredients), рецепты (admin/recipes|recipes).
 * Код маршрутов сохранён дословно; общее состояние — в `mockState.ts`.
 */

import type { Ingredient, Recipe, IngredientPrice, ProductCategory, StagingStatus, UnitOfMeasure } from '../types';
import { calculateRecipeKcal } from '../utils/calc';

import { products, categories, recipes, trips, prices, normalize, UNIT_LABELS } from './mockState';
import { emisByCode, priceSyncStatusOf } from './mockEmis';
import type { ApiError } from './problemDetailParser';

/**
 * Форма отказов mock-сервера. Это не `ApiClientError`: mock бросает «сырой»
 * объект ProblemDetail (`{status, message|title, detail, ...}`), который
 * `client.ts` отдаёт вызывающему коду как есть — тесты проверяют именно
 * `err.status`. Поле `message` — диалект мока (у бэкенда — `title`).
 */
export type MockError = ApiError & { message?: string };

/** Отказ mock-сервера в исходной форме (было `throw {...} as any`). */
export function mockError(body: MockError): MockError {
  return body;
}

/**
 * Тело запроса каталога. Mock-роуты принимают его НА ГРАНИЦЕ, поэтому поля
 * здесь — `Partial`: ветка роутера читает только свои поля, а пустое тело
 * прежде просто давало `undefined`-поля (поведение сохранено).
 */
export interface CatalogRequestBody extends Partial<Omit<Recipe, 'ingredients'>> {
  unit?: UnitOfMeasure;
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
  | CatalogProductResponse
  | CheckNameResponse
  | IngredientPrice
  | Ingredient
  | RecipeResponse
  | Recipe[]
  | null;

/** Продукт глазами каталога: trip-scoped копия (V20) видна по `tripId`. */
type CatalogProduct = Ingredient & { tripId?: string | null };

const isGlobalProduct = (p: Ingredient): boolean => !((p as CatalogProduct).tripId);

/** Рецепт глазами каталога: trip-scoped копия (V20) видна по `tripId`. */
const isGlobalRecipe = (r: Recipe): boolean => !((r as Recipe & { tripId?: string | null }).tripId);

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
  currentPrice: ReturnType<typeof currentPriceOfImpl>;
  emisCode: string | null;
  emisName: string | null;
  priceSyncStatus: string;
  emisSharedCount: number;
  bindingStatus: 'BOUND' | 'UNBOUND';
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
  currentPriceOf(p: Ingredient): ReturnType<typeof currentPriceOfImpl>;
  normalizeEmisCode(raw: unknown): string | null;
  recipeToResponse(r: Recipe): RecipeResponse;
  snapRecipeForTrip(tripId: string, r: Recipe): Recipe;
}

// CONTRACT-P1 (PLAN.md Backlog п.1): где продукт занят — для PRODUCT_IN_USE.usedIn.
// resourceId — id сущности мока: в сиде строковый ('rec1'/'trip1'), поэтому не сужаем
// до числового ApiError['usedIn'] (комментарий в problemDetailParser.ts:99 про Long).
export type UsedInResource = { resourceType: string; resourceId: string; resourceName: string };

export function findUsedIn(productId: string): UsedInResource[] {
  const usedIn: { resourceType: string; resourceId: string; resourceName: string }[] = [];
  for (const r of recipes) {
    if (r.ingredients.some(i => i.ingredientId === productId)) {
      usedIn.push({ resourceType: 'RECIPE', resourceId: r.id, resourceName: r.name });
    }
  }
  for (const t of trips) {
    const inTrip = (t.days || []).some(d =>
      (d.meals || []).some(m => {
        const rec = recipes.find(rr => rr.id === m.recipeId);
        return rec?.ingredients.some(i => i.ingredientId === productId);
      })
    );
    if (inTrip) usedIn.push({ resourceType: 'TRIP', resourceId: t.id, resourceName: t.name });
  }
  return usedIn;
}

  /**
   * Действующая цена продукта в форме ProductResponse.currentPrice.
   * Источник — ROSSTAT у привязанных к ЕМИСС (цену применила синхронизация),
   * MANUAL у остальных (цену ведёт человек).
   */

export function currentPriceOfImpl(p: Ingredient): { value: number; currency: string; effectiveFrom: string; source: string } | undefined {
  const own = prices
    .filter(pr => pr.ingredientId === p.id)
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))[0];
  if (!own) return undefined;
  return {
    value: own.pricePerUnit,
    currency: own.currency,
    effectiveFrom: own.effectiveFrom,
    source: p.emisCode ? 'ROSSTAT' : 'MANUAL',
  };
}

  // Категории

export function handleCategoriesImpl(method: string, _path: string): ProductCategory[] {
  if (method === 'GET') {
    return categories.sort((a, b) => a.sortOrder - b.sortOrder);
  }
  throw { status: 405, message: 'Method not allowed' };
}

  // Продукты (алиас routes: /admin/products ≡ /admin/ingredients — CONTRACT-P1)

export function handleProductsImpl(
  srv: CatalogServer,
  method: string,
  path: string,
  rawBody?: CatalogRequestData,
): CatalogRouteResult {
  const body = rawBody as CatalogRequestBody | undefined;
  // Проверяем fail из query string
  const url = new URL(`http://localhost${path}`);
  const failMode = url.searchParams.get('fail');
  if (failMode === 'products') {
    throw mockError({ status: 500, title: 'Mock server error', message: 'Mock server error' });
  }

  const parts = path.split('?')[0].split('/').filter(Boolean);
  const collectionIdx = parts[0] === 'admin' ? 1 : 0;
  const isCollection = parts[collectionIdx] === 'products' || parts[collectionIdx] === 'ingredients';
  const idSegment = isCollection ? parts[collectionIdx + 1] : parts[collectionIdx];
  const subResource = isCollection ? parts[collectionIdx + 2] : parts[collectionIdx + 1];

  // GET .../check-name
  if (idSegment === 'check-name') {
    const name = url.searchParams.get('name') || '';
    const unit = url.searchParams.get('unit') || '';

    const normalizedName = normalize(name);
    const existing = products.find(p =>
      isGlobalProduct(p) && normalize(p.name) === normalizedName && p.unit === unit
    );

    if (existing) {
      return { duplicate: true, existingId: existing.id, existingName: existing.name, sameUnit: true };
    }

    const softDuplicate = products.find(p => isGlobalProduct(p) && normalize(p.name) === normalizedName && p.unit !== unit);
    if (softDuplicate) {
      return { duplicate: true, existingId: softDuplicate.id, existingName: softDuplicate.name, sameUnit: false };
    }

    return { duplicate: false };
  }

  // POST .../:id/prices — CONTRACT-P1: DUPLICATE_PRICE_DATE
  if (method === 'POST' && subResource === 'prices' && idSegment) {
    const ingredient = products.find(p => p.id === idSegment);
    if (!ingredient) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Product ${idSegment} not found` });
    }
    // CONTRACT-P1: в теле IngredientPriceRequest pricePerUnit и effectiveFrom обязательны
    const { pricePerUnit, effectiveFrom } = body as Pick<CatalogRequestBody, 'pricePerUnit' | 'effectiveFrom'>;
    if (pricePerUnit == null || !effectiveFrom) {
      throw mockError({ status: 400, title: 'VALIDATION_ERROR', message: 'VALIDATION_ERROR', detail: 'pricePerUnit and effectiveFrom are required' });
    }
    const dup = prices.find(
      pr => pr.ingredientId === idSegment && pr.effectiveFrom === effectiveFrom
    );
    if (dup) {
      throw mockError({
        status: 409, title: 'DUPLICATE_PRICE_DATE', message: 'DUPLICATE_PRICE_DATE',
        detail: `Price for ${effectiveFrom} already exists`,
      });
    }
    const entry: IngredientPrice = {
      id: `p_${Date.now()}`,
      ingredientId: idSegment,
      pricePerUnit,
      currency: body?.currency || 'RUB',
      effectiveFrom,
    };
    prices.push(entry);
    return entry;
  }

  // GET коллекции — CONTRACT-P1: единая форма PageResponse (как backend PageResponse.of)
  if (method === 'GET' && isCollection && !idSegment) {
    const page = Number(url.searchParams.get('page') ?? 0);
    const size = Number(url.searchParams.get('size') ?? 100);
    const content = products.filter(isGlobalProduct).map(p => ({
      ...p,
      unitLabel: UNIT_LABELS[p.unit] || p.unit,
      categoryName: p.category,
      usageRecipes: recipes.filter(r => r.ingredients.some(i => i.ingredientId === p.id)).length,
      currentPrice: srv.currentPriceOf(p),
      emisCode: p.emisCode ?? null,
      emisName: emisByCode(p.emisCode)?.name ?? null,
      priceSyncStatus: priceSyncStatusOf(p.emisCode),
      // KB-8 (паритет с ProductService.emisSharedWithOthers): сколько ЕЩЁ глобальных
      // продуктов привязано к той же позиции ЕМИСС — значок «привязка уже используется».
      emisSharedCount: p.emisCode
        ? products.filter(o => isGlobalProduct(o) && o.id !== p.id && o.emisCode === p.emisCode).length
        : 0,
      // Привязка к ЕМИСС — «софт»: BOUND означает «источник цены выбран».
      bindingStatus: (p.emisCode ? 'BOUND' : 'UNBOUND') as CatalogProductResponse['bindingStatus']
    }));
    const totalElements = content.length;
    const totalPages = size > 0 ? Math.ceil(totalElements / size) : 0;
    const safePage = Math.max(0, Math.min(page, Math.max(totalPages - 1, 0)));
    const slice = size > 0 ? content.slice(safePage * size, safePage * size + size) : [];
    return {
      content: slice,
      page: safePage,
      size,
      totalElements,
      totalPages,
      first: safePage === 0,
      last: totalPages === 0 || safePage === totalPages - 1,
    };
  }

  // POST коллекции — создание продукта (name/unit обязательны в теле ProductRequest)
  if (method === 'POST' && isCollection && !idSegment) {
    const { name, unit } = body as Pick<CatalogRequestBody, 'name' | 'unit'>;
    if (!name || !unit) {
      throw mockError({ status: 400, title: 'VALIDATION_ERROR', message: 'VALIDATION_ERROR', detail: 'name and unit are required' });
    }
    const nameNorm = normalize(name);
    const duplicate = products.find(p => isGlobalProduct(p) && normalize(p.name) === nameNorm && p.unit === unit);

    if (duplicate) {
      throw mockError({ status: 409, title: 'DUPLICATE_PRODUCT', message: 'DUPLICATE_PRODUCT', detail: 'Product with this name and unit already exists' });
    }

    // CR-1: валидация piece_weight_g для PCS/PACK
    if ((unit === 'PCS' || unit === 'PACK') && body?.kcalPer100g && !body.pieceWeightG) {
      throw mockError({ status: 400, title: 'VALIDATION_ERROR', message: 'VALIDATION_ERROR', detail: 'pieceWeightG is required for PCS/PACK when kcalPer100g is set' });
    }

    // Паритет с ProductService.normalizeEmisCode: код обязан быть в локальном
    // справочнике, иначе продукт выглядел бы привязанным, а синк не находил бы цен.
    const emisCode = srv.normalizeEmisCode(body?.emisCode);

    const newProduct: Ingredient = {
      id: `ing_${Date.now()}`,
      name,
      unit,
      unitLabel: UNIT_LABELS[unit],
      category: categories.find(c => c.id === body?.categoryId)?.name || 'Прочее',
      categoryId: body?.categoryId,
      packSize: body?.packSize,
      roundToPacks: body?.roundToPacks,
      kcalPer100g: body?.kcalPer100g,
      pieceWeightG: body?.pieceWeightG,
      emisCode,
      createdAt: new Date().toISOString()
    };

    products.push(newProduct);
    return newProduct;
  }

  // PUT /:id
  if (method === 'PUT' && idSegment) {
    const index = products.findIndex(p => p.id === idSegment);

    if (index === -1) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found' });
    }

    const current = products[index];
    // CONTRACT-P1: переименование/смена unit занятого продукта -> PRODUCT_IN_USE
    const renaming =
      (body?.name !== undefined && normalize(body.name) !== normalize(current.name)) ||
      (body?.unit !== undefined && body.unit !== current.unit);
    if (renaming) {
      const usedIn = findUsedIn(idSegment);
      if (usedIn.length > 0) {
        throw mockError({
          status: 409, title: 'PRODUCT_IN_USE', message: 'PRODUCT_IN_USE',
          detail: 'Product is referenced by recipes/trips',
          usedIn: usedIn as unknown as ApiError['usedIn'],
        });
      }
    }

    products[index] = {
      ...current,
      name: body?.name ?? current.name,
      unit: body?.unit ?? current.unit,
      unitLabel: UNIT_LABELS[body?.unit ?? current.unit],
      category: categories.find(c => c.id === body?.categoryId)?.name || current.category,
      packSize: body?.packSize,
      roundToPacks: body?.roundToPacks,
      kcalPer100g: body?.kcalPer100g,
      pieceWeightG: body?.pieceWeightG,
      // Пустая строка/null = отвязать (цену снова ведёт человек)
      emisCode: body?.emisCode === undefined ? current.emisCode : srv.normalizeEmisCode(body.emisCode)
    };

    return products[index];
  }

  // DELETE /:id — CONTRACT-P1: PRODUCT_IN_USE (+usedIn)
  if (method === 'DELETE' && idSegment) {
    const index = products.findIndex(p => p.id === idSegment);

    if (index === -1) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found' });
    }

    const usedIn = findUsedIn(idSegment);
    if (usedIn.length > 0) {
      throw mockError({
        status: 409, title: 'PRODUCT_IN_USE', message: 'PRODUCT_IN_USE',
        detail: 'Product is referenced by recipes/trips',
        usedIn: usedIn as unknown as ApiError['usedIn'],
      });
    }

    products.splice(index, 1);
    return null;
  }

  throw mockError({ status: 404, title: 'Not found', message: 'Not found' });
}

  // Рецепты

export function handleRecipesImpl(
  srv: CatalogServer,
  method: string,
  path: string,
  rawBody?: CatalogRequestData,
): CatalogRouteResult {
  const body = rawBody as CatalogRequestBody | undefined;
  const url = new URL(`http://localhost${path}`);
  // GET /recipes?search=... — серверный поиск по названию блюда и продуктам
  // (используется поиском блюд в модалке «Добавить приём пищи»).
  const search = url.searchParams.get('search');
  if (method === 'GET' && search) {
    const q = normalize(search);
    // V20: каталог — только глобальные рецепты
    const hit = (r: Recipe) =>
      normalize(r.name).includes(q) ||
      r.ingredients.some(ri => {
        const ing = products.find(p => p.id === ri.ingredientId) ?? ri.ingredient;
        return ing ? normalize(ing.name).includes(q) : false;
      });
    return recipes.filter(r => isGlobalRecipe(r)).filter(hit).map(r => srv.recipeToResponse(r));
  }

  // GET /recipes/:id — одно блюдо (V41, экран «Готовим» /recipes/:id/cook).
  // Ищем и среди снепшотов похода: экран может открываться и для копии (id вида
  // `rec1::trip1`), поэтому фильтр isGlobalRecipe здесь НЕ применяем.
  if (method === 'GET' && /^\/recipes\/[^/]+$/.test(url.pathname)) {
    const id = decodeURIComponent(url.pathname.split('/')[2]);
    const rec = recipes.find(r => String(r.id) === id);
    if (!rec) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Recipe ${id} not found` });
    }
    return srv.recipeToResponse(rec);
  }

  // PUT /admin/recipes/:id — правка состава блюда прямо из окна добавления
  // приёма пищи (замена/добавление продукта). В mock роль не проверяем.
  if (method === 'PUT' && url.pathname.startsWith('/admin/recipes/')) {
    const id = url.pathname.split('/')[3];
    const idx = recipes.findIndex(r => r.id === id);
    if (idx === -1) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Recipe ${id} not found` });
    }
    const items = Array.isArray(body?.ingredients) ? body.ingredients : null;
    if (!items || items.length === 0) {
      throw mockError({ status: 400, title: 'Bad request', message: 'Bad request', detail: 'ingredients is required' });
    }
    for (const it of items) {
      if (!products.some(p => p.id === String(it.ingredientId))) {
        throw mockError({ status: 400, title: 'VALIDATION_ERROR', message: 'VALIDATION_ERROR', detail: `Ingredient ${it.ingredientId} not found` });
      }
    }
    recipes[idx] = {
      ...recipes[idx],
      name: body?.name ?? recipes[idx].name,
      mealType: body?.mealType ?? recipes[idx].mealType,
      baseServings: body?.baseServings ?? recipes[idx].baseServings,
      // V41 (recipe-instructions-ui): текст рецепта и описание — паритет с бэкендом.
      // `?? undefined` не годится: null — валидное значение «стереть текст», поэтому
      // отличаем «поле не передали» (undefined) от «передали null».
      ...(body?.description !== undefined ? { description: body.description } : {}),
      ...(body?.instructions !== undefined ? { instructions: body.instructions } : {}),
      ingredients: items.map(it => ({
        ingredientId: String(it.ingredientId),
        amount: Number(it.amount),
      })),
    };
    return srv.recipeToResponse(recipes[idx]);
  }

  // CONTRACT-P1: POST /admin/recipes — создание блюда (паритет валидации с бэкендом:
  // 400 c errors[] по полям RecipeRequest)
  if (method === 'POST' && url.pathname === '/admin/recipes') {
    const errs: Array<{ field: string; message: string }> = [];
    if (!body || typeof body.name !== 'string' || !body.name.trim()) {
      errs.push({ field: 'name', message: 'must not be blank' });
    }
    if (!['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'].includes(String(body?.mealType))) {
      errs.push({ field: 'mealType', message: 'must be one of BREAKFAST, LUNCH, DINNER, SNACK' });
    }
    if (!body?.baseServings || body.baseServings < 1) {
      errs.push({ field: 'baseServings', message: 'must be >= 1' });
    }
    const items = Array.isArray(body?.ingredients) ? body.ingredients : [];
    if (items.length === 0) {
      errs.push({ field: 'ingredients', message: 'must contain at least one ingredient' });
    }
    for (const it of items) {
      if (!products.some(p => p.id === String(it?.ingredientId))) {
        errs.push({ field: 'ingredients', message: `ingredient ${it?.ingredientId} not found` });
      }
      if (!(Number(it?.amount) > 0)) {
        errs.push({ field: 'ingredients', message: 'amount must be > 0' });
      }
    }
    if (errs.length > 0) {
      throw mockError({ status: 400, title: 'Validation Failed', message: 'Validation Failed', detail: 'Recipe payload is invalid', errors: errs });
    }
    const { name, mealType = 'LUNCH', baseServings = 1 } = body as Pick<CatalogRequestBody, 'name' | 'mealType' | 'baseServings'>;
    const rec: Recipe = {
      id: `rec_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: String(name).trim(),
      mealType,
      category: body?.category ?? undefined,
      cookMinutes: body?.cookMinutes ?? 0,
      baseServings,
      caloriesPerServing: body?.caloriesPerServing ?? undefined,
      // V41: текст рецепта одним блоком (переводы строк значимы) + описание
      description: body?.description ?? null,
      instructions: body?.instructions ?? null,
      source: 'MANUAL',
      ingredients: items.map(it => ({
        ingredientId: String(it.ingredientId),
        amount: Number(it.amount),
      })),
      createdAt: new Date().toISOString(),
    };
    recipes.push(rec);
    return srv.recipeToResponse(rec);
  }

  // U16 (список багов 25.10) + паритет V20: блюдо — сущность верхнего уровня.
  // Семантика бэкенда (ConflictIntegrationTest «409 RECIPE_IN_USE ушёл в историю»):
  // приём пищи держит trip-scoped копию, удаление глобального блюда всегда 204,
  // поход продолжает считаться из копии. В mock-сиде походы ссылаются на глобальные
  // id напрямую (legacy) — при удалении переводим такие ссылки на снепшот-копии
  // (snapRecipeForTrip идемпотентен), вместо 409.
  if (method === 'DELETE' && url.pathname.startsWith('/admin/recipes/')) {
    const id = url.pathname.split('/')[3];
    const idx = recipes.findIndex(r => r.id === id);
    if (idx === -1) throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Recipe ${id} not found` });
    const target = recipes[idx];
    for (const t of trips) {
      for (const d of t.days || []) {
        for (const m of d.meals || []) {
          if (String(m.recipeId) === String(id)) {
            m.recipeId = srv.snapRecipeForTrip(t.id, target).id;
          }
        }
      }
    }
    recipes.splice(idx, 1);
    return null;
  }

  if (method === 'GET') {
    return recipes.filter(r => isGlobalRecipe(r)).map(r => srv.recipeToResponse(r));
  }

  throw { status: 405, message: 'Method not allowed' };
}

  /** Приводит рецепт из in-memory хранилища к форме ответа GET /recipes. */

export function recipeToResponseImpl(r: Recipe): RecipeResponse {
      const ingredients = r.ingredients.map(ri => {
        const ing = products.find(p => p.id === ri.ingredientId);
        return {
          ...ri,
          ingredient: ing,
          unitLabel: ing ? UNIT_LABELS[ing.unit] : ri.ingredient?.unit
        };
      });

      // CR-1: расчёт калорийности из продуктов
      const kcalResult = calculateRecipeKcal(
        ingredients.map(i => ({
          amount: i.amount,
          unit: i.ingredient?.unit || 'KG',
          kcalPer100g: i.ingredient?.kcalPer100g,
          pieceWeightG: i.ingredient?.pieceWeightG,
          name: i.ingredient?.name || ''
        })),
        r.baseServings
      );

      return {
        ...r,
        ingredients,
        calculatedCaloriesPerServing: kcalResult.caloriesPerServing,
        missingKcalIngredients: kcalResult.missingKcalIngredients
      };
}
