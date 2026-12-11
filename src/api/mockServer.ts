/**
 * CR-5: Mock-сервер для прототипа — фасад.
 * Эмулирует API бэкенда с in-memory базой данных.
 * Подзадача 25 аудита: обработчики ресурсов вынесены в модули mock* —
 * здесь остались роутер `handleRequest` и тонкие обёртки, сохраняющие
 * публичную поверхность объекта (тесты и ApiClient вызывают те же методы).
 */

import type { Ingredient, IngredientPrice, ProductCategory, Recipe } from '../types';

import { normalizeEmisCodeImpl, tryEmisRoutes } from './mockEmis';
import { recipeCategoriesSnapshot } from './mockRecipeRoutes';
import { tryMediaRoutes } from './mockMedia'; // k1693: байты картинки блюда (ADR 17)
import { handleIntegrationsImpl, trySyncRoutes } from './mockSync';
import { tryStagingRoutes } from './mockStaging';
import { tryCatalogRoutes } from './mockCatalogSync'; // offline-first-mobile: паритет /catalog/*
import { latestPerIngredientImpl, snapProductForTripImpl, snapRecipeForTripImpl } from './mockSnapshot';
import { tryPriceRoutes } from './mockPrices';
import { tryResolutionRoutes } from './mockResolution';
import { applyCompositionPutImpl, buildCompositionResponseImpl, handleMealCompositionImpl } from './mockComposition';
import type { CompositionDay, CompositionMeal, CompositionRecipe, CompositionResponse, CompositionTrip } from './mockComposition';
import { currentPriceOfImpl, handleCategoriesImpl, handleProductsImpl, handleRecipesImpl, recipeToResponseImpl } from './mockCatalog';
import type { CatalogRequestData, CatalogRouteResult } from './mockCatalog';
import { handleTripsImpl } from './mockTrips';
import { handleAuthImpl } from './mockAuth';
import { handleUserProfile } from './mockUserProfile';
import { handleProductImport } from './mockProductImport';
import { handleRecipeDraftImport } from './mockRecipeImport';
// k1645: персистентность mock-состояния (IndexedDB). Импорт статический, но сам
// модуль живёт в mock-чанке: прод-сборка без VITE_ENABLE_MOCK его не тянет.
import { flushMockPersist, scheduleMockPersist } from './mockPersistence';

/** Метод меняет состояние? GET (и HEAD) — нет: ленивые снепшоты детерминированы. */
const isMutatingMethod = (method: string): boolean => {
  const m = String(method).toUpperCase();
  return m !== 'GET' && m !== 'HEAD';
};

/** «Момент старта приложения» mock-сессии — паритет с MetaController.startedAt. */
const MOCK_STARTED_AT = new Date().toISOString();

export const mockServer = {
  /**
   * Нормализация кода привязки к ЕМИСС (паритет с ProductService.normalizeEmisCode):
   * пусто → null (отвязать), неизвестный код → 400 VALIDATION_ERROR.
   */
  normalizeEmisCode(raw: unknown): string | null {
    return normalizeEmisCodeImpl(raw);
  },
  /**
   * Действующая цена продукта в форме ProductResponse.currentPrice.
   * Источник — ROSSTAT у привязанных к ЕМИСС (цену применила синхронизация),
   * MANUAL у остальных (цену ведёт человек).
   */
  currentPriceOf(p: Ingredient): { value: number; currency: string; effectiveFrom: string; source: string } | undefined {
    return currentPriceOfImpl(p);
  },
  /**
   * `T` объявляет ожидание ВЫЗЫВАЮЩЕГО (клиент парсит ответ как JSON своей DTO),
   * mock его не проверяет — ответ зависит от маршрута (см. `mock*Impl`).
   *
   * k1645: единственная точка, через которую клиент трогает мок, поэтому именно
   * здесь любая НЕ-GET мутация планирует сохранение в IndexedDB (`mockPersistence`).
   * Так персист не расползается по 20 модулям маршрутов: новый роут получает
   * сохранение бесплатно. GET не сохраняем — он ничего не меняет (ленивые снепшоты
   * каталога восстанавливаются детерминированно).
   *
   * k1646: сам `handleRequest` лишь ПЛАНИРУЕТ запись (синхронный контракт нужен
   * тестам и паритетным пробам); приложение ходит через `handleRequestAsync`,
   * который дожидается записи.
   */
  handleRequest<T>(method: string, path: string, body?: unknown): T {
    try {
      return this.routeRequest<T>(method, path, body);
    } finally {
      if (isMutatingMethod(method)) scheduleMockPersist();
    }
  },
  /**
   * k1646: мутирующий mock-запрос, который ЖДЁТ записи в IndexedDB.
   *
   * Мок — база Android-приложения: WebView могут убить свайпом из списка задач, и
   * `pagehide`-флаш не срабатывает. Поэтому «ответ пришёл» обязан означать «правка
   * уже в документе». Синхронный `handleRequest` остаётся для тестов/читающих путей;
   * `ApiClient` в mock-ветке ходит только сюда. Коалесирование не страдает:
   * `flushMockPersist` ждёт тот же цепочно-коалесцированный `writing`.
   */
  async handleRequestAsync<T>(method: string, path: string, body?: unknown): Promise<T> {
    try {
      return this.handleRequest<T>(method, path, body);
    } finally {
      if (isMutatingMethod(method)) await flushMockPersist();
    }
  },
  /** Маршрутизация мока (без персиста — см. `handleRequest`). */
  routeRequest<T>(method: string, path: string, body?: unknown): T {
    // Отрезаем query string для матчинга маршрута
    const pathWithoutQuery = path.split('?')[0];
    
    // Маршрутизация
    if (pathWithoutQuery === '/admin/recipes/import') {
      return handleRecipeDraftImport(method, pathWithoutQuery, body) as T;
    }
    if (pathWithoutQuery === '/admin/products/import-template' || pathWithoutQuery === '/admin/products/import') {
      return handleProductImport(method, pathWithoutQuery, body) as T;
    }
    if (pathWithoutQuery.startsWith('/users/me')) {
      return handleUserProfile(method, pathWithoutQuery, body) as T;
    }
    if (pathWithoutQuery.startsWith('/auth/')) {
      return this.handleAuth(method, path, body) as T;
    }
    if (pathWithoutQuery.startsWith('/product-categories')) {
      return this.handleCategories(method, path) as T;
    }
    // CONTRACT-P1 (PLAN.md Backlog п.1): алиас /admin/ingredients ≡ /admin/products
    // (реальные потребители BindingWizard/SubstitutionModal ходят на ingredients)
    if (
      pathWithoutQuery.startsWith('/admin/products') ||
      pathWithoutQuery.startsWith('/admin/ingredients')
    ) {
      return this.handleProducts(method, path, body) as T;
    }
    // CONTRACT-P1: синхронизация интеграций (SYNC_ALREADY_RUNNING)
    if (pathWithoutQuery.startsWith('/integrations/')) {
      return this.handleIntegrations(method, pathWithoutQuery) as T;
    }
    // Подзадача 25: синк-роуты (журнал, upload, sync/prices, connect/disconnect)
    // вынесены в mockSync.trySyncRoutes; каталог ЕМИСС — в mockEmis.tryEmisRoutes.
    // Ветки не пересекаются по путям, поэтому порядок групп не важен.
    const syncRoute = trySyncRoutes<T>(method, pathWithoutQuery, path, body);
    if (syncRoute.hit) return syncRoute.result;
    const emisRoute = tryEmisRoutes<T>(method, pathWithoutQuery, path);
    if (emisRoute.hit) return emisRoute.result;
    // cleanup-п.2: /admin/staging — «Импорт каталога» переехал из /admin в «Интеграции»
    const stagingRoute = tryStagingRoutes<T>(method, pathWithoutQuery, path, body);
    if (stagingRoute.hit) return stagingRoute.result;

    // offline-first-mobile (п.2/п.5): контракт каталога для первичной загрузки.
    // Без него syncCatalog() получал 404 и офлайн-кэш был вечно пуст.
    const catalogRoute = tryCatalogRoutes<T>(method, pathWithoutQuery);
    if (catalogRoute.hit) return catalogRoute.result as T;

    // recipe-ingredient-resolution (п.8): экран «Разобрать» — паритет с бэкендом
    const resolutionRoute = tryResolutionRoutes(method, pathWithoutQuery, body, path);
    if (resolutionRoute.hit) return resolutionRoute.result as T;

    // k1693 (ADR 17): GET /media/{id} — байты картинки блюда, как MediaController.
    const mediaRoute = tryMediaRoutes<T>(method, pathWithoutQuery);
    if (mediaRoute.hit) return mediaRoute.result;

    // CONTRACT-P1: CRUD рецептов админа живёт в handleRecipes (POST/PUT/DELETE /admin/recipes)
    if (pathWithoutQuery.startsWith('/admin/recipes')) {
      return this.handleRecipes(method, pathWithoutQuery, body) as T;
    }
    // k837: справочник категорий блюд (паритет GET /recipe-categories).
    // k1691: imageUrl/dishCount считаются на каждый запрос из актуальных рецептов мока —
    // как на бэкенде (один GROUP BY), а не из застывшего снимка модуля.
    if (pathWithoutQuery === '/recipe-categories' && method === 'GET') {
      return recipeCategoriesSnapshot() as T;
    }
    if (pathWithoutQuery.startsWith('/recipes')) {
      return this.handleRecipes(method, path, body) as T;
    }
    // Подзадача 25: ценовые ветки вынесены в mockPrices.tryPriceRoutes.
    const priceRoute = tryPriceRoutes<T>(mockServer, method, pathWithoutQuery, body);
    if (priceRoute.hit) return priceRoute.result;

    if (pathWithoutQuery.startsWith('/trips')) {
      return this.handleTrips(method, path, body) as T;
    }
    if (pathWithoutQuery === '/meta') {
      // Мок-паритет /meta (подзадача 10 аудита 02.11.2026, BL-65): форма как у
      // MetaController — {version, build, db, application}, все строки.
      // version: 'mock' — единый источник правды о версии один (backend/pom.xml
      // → app.version), дублировать номер в моке значит дрейфовать (было '1.0.0'
      // при 1.0.1 в pom). build — СТАТИЧНЫЙ момент старта mock-сессии: бэкенд
      // отдаёт фиксированный startedAt, а не now() на каждый запрос.
      return { version: 'mock', build: MOCK_STARTED_AT, db: 'mock', application: 'provision' } as T;
    }

    throw { status: 404, message: 'Not found', detail: `Route ${path} not implemented in mock` };
  },
  // Категории
  handleCategories(method: string, _path: string): ProductCategory[] {
    return handleCategoriesImpl(method, _path);
  },
  // CONTRACT-P1 (PLAN.md Backlog п.1): синхронизация интеграций — SYNC_ALREADY_RUNNING
  handleIntegrations(method: string, pathWithoutQuery: string): unknown {
    return handleIntegrationsImpl(method, pathWithoutQuery);
  },
  // Продукты (алиас routes: /admin/products ≡ /admin/ingredients — CONTRACT-P1).
  // Тип выхода проверяется во `handleProductsImpl` (CatalogRouteResult); фасад
  // сужает его до этого контракта — ответов, не описанных в нём, роутер не отдаёт.
  handleProducts(method: string, path: string, body?: CatalogRequestData): CatalogRouteResult {
    return handleProductsImpl(mockServer, method, path, body);
  },
  // Рецепты
  handleRecipes(method: string, path: string, body?: CatalogRequestData): CatalogRouteResult {
    return handleRecipesImpl(mockServer, method, path, body);
  },
  /** Приводит рецепт из in-memory хранилища к форме ответа GET /recipes. */
  recipeToResponse(r: Recipe): ReturnType<typeof recipeToResponseImpl> {
    return recipeToResponseImpl(r);
  },
  // Походы
  // V20 (mock-паритет): copy-on-write снепшоты каталога для похода.
  // Идентификаторы копий детерминированные: `${origId}::t${tripId}` — findOrCreate идемпотентен.
  latestPerIngredient(rows: IngredientPrice[]): IngredientPrice[] {
    return latestPerIngredientImpl(rows);
  },
  snapProductForTrip(tripId: string, p: Ingredient): Ingredient {
    return snapProductForTripImpl(tripId, p);
  },
  snapRecipeForTrip(tripId: string, r: Recipe): Recipe {
    return snapRecipeForTripImpl(mockServer, tripId, r);
  },
  /**
   * FORM-meal-composition-spec §4.2/§4.4: GET/PUT /trips/:t/meals/:m/composition.
   * In-memory правки (substitutions-хранилище) трактуются ровно как на бэкенде
   * (MealCompositionService): SCALE = from===to, EXTRA = added (абсолют на приём,
   * хранится per-serving), EXCLUDE = removed/to=null, SUBST = from→to × ratio.
   */
  handleMealComposition(method: string, tripId: string, mealId: string, body?: unknown): CompositionResponse {
    return handleMealCompositionImpl(mockServer, method, tripId, mealId, body);
  },
  /** Атомарный диф-коммит желаемого состояния (паритет с MealCompositionService.putComposition). */
  applyCompositionPut(tripId: string, day: CompositionDay | null, meal: CompositionMeal, recipe: CompositionRecipe, body?: unknown): void {
    return applyCompositionPutImpl(tripId, day, meal, recipe, body);
  },
  /** Сборка ответа composition — тот же порядок, что §3 и buildResponse на Java. */
  buildCompositionResponse(trip: CompositionTrip, day: CompositionDay | null, meal: CompositionMeal, recipe: CompositionRecipe): CompositionResponse {
    return buildCompositionResponseImpl(trip, day, meal, recipe);
  },
  handleTrips(method: string, path: string, body?: unknown): unknown {
    return handleTripsImpl(mockServer, method, path, body);
  },
  // Авторизация
  handleAuth(method: string, path: string, body?: unknown): unknown {
    return handleAuthImpl(method, path, body);
  },
};
