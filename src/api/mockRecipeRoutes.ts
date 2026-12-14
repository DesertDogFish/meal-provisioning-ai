/**
 * Роуты каталога: рецепты (admin/recipes, recipes) и форма ответа рецепта.
 * Вынесено из `mockCatalog.ts` (k757) без изменения поведения.
 */
import type { Recipe, RecipeCategory } from '../types';
import { calculateRecipeKcal } from '../utils/calc';
import { mockRecipeCategories } from '../data/mockRecipeCategories';

import { products, recipes, trips, normalize, UNIT_LABELS } from './mockState';
import type {
  CatalogRequestData,
  CatalogRequestBody,
  CatalogRouteResult,
  CatalogServer,
  RecipeResponse,
  RecipesPageResponse,
} from './mockCatalogTypes';
import { isGlobalRecipe, mockError } from './mockCatalogHelpers';
import { MOCK_MEDIA_ASSET } from './mockMedia';
import { recipeCategoryKey } from '../utils/recipeCategoryKey';

// Рецепты

/**
 * k1691: GET /recipe-categories в моке — та же форма, что на бэкенде: {@code dishCount}
 * считается из актуальных глобальных рецептов мока (добавили блюдо — счётчик вырос,
 * как GROUP BY на сервере), а не из снимка модуля. {@code imageUrl} остаётся null.
 */
export function recipeCategoriesSnapshot(): RecipeCategory[] {
  const globalRecipes = recipes.filter(r => isGlobalRecipe(r));
  return mockRecipeCategories.map(category => {
    const key = recipeCategoryKey(category.name);
    return {
      ...category,
      imageUrl: category.imageUrl ?? null,
      dishCount: globalRecipes.filter(
        r => recipeCategoryKey(String(r.category ?? '')) === key,
      ).length,
    };
  });
}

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
  // k2926: «только любимые» — тот же параметр, что у бэкенда (GET /recipes?favorite=true).
  const favoriteOnly = url.searchParams.get('favorite') === 'true';
  // k2926: личная отметка блюда: PUT ставит, DELETE снимает (идемпотентно, 204).
  // В моке пользователь один, поэтому отметка живёт прямо на рецепте.
  const favoriteMatch = /^\/recipes\/([^/]+)\/favorite$/.exec(url.pathname);
  if (favoriteMatch && (method === 'PUT' || method === 'DELETE')) {
    const id = decodeURIComponent(favoriteMatch[1]);
    const recipe = recipes.find(r => String(r.id) === id);
    if (!recipe) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Recipe ${id} not found` });
    }
    recipe.favorite = method === 'PUT';
    return null;
  }
  // k784: с параметром page отвечает пагинированная ветка (она сама применяет search),
  // поэтому legacy-поиск работает только без page — как два маппинга на backend.
  if (method === 'GET' && search && url.searchParams.get('page') === null) {
    const q = normalize(search);
    // V20: каталог — только глобальные рецепты
    const hit = (r: Recipe) =>
      normalize(r.name).includes(q) ||
      r.ingredients.some(ri => {
        const ing = products.find(p => p.id === ri.ingredientId) ?? ri.ingredient;
        return ing ? normalize(ing.name).includes(q) : false;
      });
    return recipes.filter(r => isGlobalRecipe(r)).filter(hit)
      .filter(r => !favoriteOnly || r.favorite === true)
      .map(r => srv.recipeToResponse(r));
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
      ...(body?.category !== undefined || body?.categoryId !== undefined ? {
        category: body?.category
          ?? mockRecipeCategories.find(c => String(c.id) === String(body?.categoryId))?.name
          ?? undefined,
      } : {}),
      ...(body?.categoryId !== undefined ? {
        categoryId: Number.isFinite(Number(body.categoryId)) ? Number(body.categoryId) : undefined,
        categoryName: mockRecipeCategories.find(c => String(c.id) === String(body.categoryId))?.name
          ?? body?.category ?? null,
      } : {}),
      // V41 (recipe-instructions-ui): текст рецепта и описание — паритет с бэкендом.
      // `?? undefined` не годится: null — валидное значение «стереть текст», поэтому
      // отличаем «поле не передали» (undefined) от «передали null».
      ...(body?.description !== undefined ? { description: body.description } : {}),
      ...(body?.instructions !== undefined ? { instructions: body.instructions } : {}),
      // k1693: контракт один на фронт/бэкенд/мок: нет поля (undefined/null) =
      // картинку не трогаем; пустая строка = админ снял картинку; строка = новая
      // ссылка. Как applyImageUrl на бэкенде (там null тоже «не прислано»).
      ...(typeof body?.imageUrl === 'string'
        ? { imageUrl: body.imageUrl.trim() ? body.imageUrl.trim() : null }
        : {}),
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
      category: body?.category
        ?? mockRecipeCategories.find(c => String(c.id) === String(body?.categoryId))?.name
        ?? undefined,
      categoryId: body?.categoryId != null && Number.isFinite(Number(body.categoryId)) ? Number(body.categoryId) : undefined,
      categoryName: body?.categoryId != null
        ? (mockRecipeCategories.find(c => String(c.id) === String(body.categoryId))?.name ?? body?.category ?? null)
        : (body?.category ?? null),
      cookMinutes: body?.cookMinutes ?? 0,
      baseServings,
      caloriesPerServing: body?.caloriesPerServing ?? undefined,
      // V41: текст рецепта одним блоком (переводы строк значимы) + описание
      description: body?.description ?? null,
      instructions: body?.instructions ?? null,
      // k1693: новая ссылка → у блюда появляется картинка (общий mock-ассет, как дедуп по sha256).
      imageUrl: typeof body?.imageUrl === 'string' && body.imageUrl.trim() ? body.imageUrl.trim() : null,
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

  // GET /recipes?page=&size= — k784: пагинация каталога той же формой PageResponse, что и
  // backend (RecipeController.getRecipesPage → PageResponse.of): size по умолчанию 50, cap 100,
  // page<0 → 0, порядок name, id. Без параметра page — прежний массив (легаси-контракт фронта).
  const pageParam = url.searchParams.get('page');
  if (method === 'GET' && pageParam !== null) {
    return recipePage(srv, url.searchParams.get('search'), pageParam, url.searchParams.get('size'), favoriteOnly);
  }

  if (method === 'GET') {
    return recipes.filter(r => isGlobalRecipe(r))
      .filter(r => !favoriteOnly || r.favorite === true)
      .map(r => srv.recipeToResponse(r));
  }

  throw { status: 405, message: 'Method not allowed' };
}

/** Сравнение для порядка «name, id» (тот же компаратор использует контракт-тест). */
export function compareRecipesByNameThenId(a: RecipeResponse, b: RecipeResponse): number {
  const byName = a.name.localeCompare(b.name);
  if (byName !== 0) return byName;
  return String(a.id).localeCompare(String(b.id));
}

/**
 * Страница каталога рецептов (k784). Фильтры: только `search` — как в mock-каталоге
 * (mealType/category/cookMinutes mock не поддерживает и в легаси-ветке).
 */
function recipePage(
  srv: CatalogServer,
  search: string | null,
  pageRaw: string,
  sizeRaw: string | null,
  favoriteOnly = false,
): RecipesPageResponse {
  const q = search ? normalize(search) : null;
  const hit = (r: Recipe) =>
    q !== null &&
    (normalize(r.name).includes(q) ||
      r.ingredients.some(ri => {
        const ing = products.find(p => p.id === ri.ingredientId) ?? ri.ingredient;
        return ing ? normalize(ing.name).includes(q) : false;
      }));

  const all = recipes
    .filter(r => isGlobalRecipe(r))
    .filter(r => !favoriteOnly || r.favorite === true)
    .filter(r => (q === null ? true : hit(r)))
    .map(r => srv.recipeToResponse(r))
    .sort(compareRecipesByNameThenId);

  const page = Math.max(0, Math.floor(Number(pageRaw) || 0));
  const parsedSize = Number(sizeRaw ?? 50);
  const safeSize = Number.isFinite(parsedSize) && parsedSize > 0 ? Math.floor(parsedSize) : 50;
  const size = Math.min(Math.max(1, safeSize), 100);
  const totalElements = all.length;
  const totalPages = Math.ceil(totalElements / size);
  const content = all.slice(page * size, page * size + size);
  return {
    content,
    page,
    size,
    totalElements,
    totalPages,
    first: page === 0,
    last: page >= totalPages - 1,
  };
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

      const categoryName = r.categoryName ?? r.category ?? null;
      const categoryId = r.categoryId
        ?? mockRecipeCategories.find(c => c.name.toLowerCase() === String(categoryName ?? '').toLowerCase())?.id
        ?? null;
      // k1693 (ADR 17) + k1735: контракт ровно как у бэкенда — `imageAssetId` и
      // `imageReady` получает ЛЮБОЙ пользователь (байты публичны по /media/{id},
      // по ним карточка рисует картинку), а `imageUrl` — только ужесточённая для
      // админа ссылка-источник; mock отдаёт её лишь когда она непустая, чтобы форма
      // не подставляла пустую строку.
      const imageAssetId = String(r.imageUrl ?? '').trim() ? MOCK_MEDIA_ASSET.id : null;
      return {
        ...r,
        imageUrl: r.imageUrl?.trim() ? r.imageUrl.trim() : null,
        imageAssetId,
        imageReady: imageAssetId !== null,
        categoryId,
        categoryName,
        ingredients,
        calculatedCaloriesPerServing: kcalResult.caloriesPerServing,
        missingKcalIngredients: kcalResult.missingKcalIngredients
      };
}
