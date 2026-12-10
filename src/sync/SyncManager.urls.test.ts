import 'fake-indexeddb/auto';
/**
 * Задача offline-write-durability (подзадача 2): адрес и метод запроса на КАЖДЫЙ
 * entityType очереди синка.
 *
 * Сверка — по исходникам бэкенда (backend/src/main/java/com/provision/controller):
 *   IngredientController      @RequestMapping("/api/v1/admin/ingredients")
 *                             @PostMapping, @PutMapping("/{id}"), @DeleteMapping("/{id}")
 *   RecipeController          @RequestMapping("/api/v1")
 *                             @PostMapping("/admin/recipes"), @PutMapping("/admin/recipes/{id}"),
 *                             @DeleteMapping("/admin/recipes/{id}")   (на /recipes/{id} — только GET)
 *   TripController            @RequestMapping("/api/v1/trips")
 *                             @PostMapping, @PutMapping("/{id}"), @DeleteMapping("/{id}")
 *   ChecklistBoughtController @RequestMapping("/api/v1/trips/{tripId}/checklist-bought")
 *                             @PutMapping (полная замена набора)
 *   ShoppingExclusionController и TripPriceOverrideController — только trip-scoped, их
 *                             здесь нет, потому что очередь туда писать не должна (см. Task 3).
 *
 * Префикс /api/v1 добавляет api-клиент (baseUrl), в очередь идёт путь БЕЗ него.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const net = vi.hoisted(() => ({ online: true }));

vi.mock('./NetworkMonitor', () => ({
  networkMonitor: { isOnline: () => net.online, subscribe: () => () => {} },
}));

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    del: vi.fn(),
  },
}));

import { db } from '../db/indexedDb';
import { api } from '../api/client';

import { SyncManager } from './SyncManager';
import { syncQueue } from './SyncQueue';

/** Тела запросов, которые ждёт бэкенд (@Valid PartnerRequest/IngredientRequest...). */
const BODY = { name: 'Гречка', unit: 'KG', baseServings: 2, mealType: 'BREAKFAST' };

/**
 * Id позиции закупки для `shopping/delete`: это данные payload (адресуется
 * конкретный ингредиент), а не сегмент entityId, поэтому у него своё имя.
 */
const SHOPPING_INGREDIENT_ID = '42';

function ok() {
  vi.mocked(api.post).mockResolvedValue({} as never);
  vi.mocked(api.put).mockResolvedValue({} as never);
  vi.mocked(api.del).mockResolvedValue({} as never);
  vi.mocked(api.get).mockResolvedValue([] as never);
}

describe('SyncManager — URL и метод на каждый entityType (сверка с backend/controller)', () => {
  let manager: SyncManager;

  beforeEach(async () => {
    await db.syncQueue.clear();
    vi.clearAllMocks();
    ok();
    net.online = true;
    manager = new SyncManager();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  /**
   * Таблица «тип × действие → метод + путь». Путь собран из @RequestMapping +
   * @*Mapping контроллера, склеенных так, как это делает Spring.
   */
  const CASES: Array<{
    entityType: 'product' | 'recipe' | 'trip' | 'meal' | 'shopping' | 'checklist';
    action: 'create' | 'update' | 'delete';
    method: 'post' | 'put' | 'del';
    path: string;
    controller: string;
  }> = [
    // --- product → IngredientController (/admin/ingredients) ---
    // POST /api/v1/admin/products физически тоже существует (ProductController),
    // но SyncQueue.entityType 'product' — это каталог ингредиентов/номенклатуры,
    // который читается из /admin/ingredients и раньше слался на /products/{id} → 404.
    { entityType: 'product', action: 'create', method: 'post', path: '/admin/ingredients', controller: 'IngredientController @PostMapping' },
    { entityType: 'product', action: 'update', method: 'put', path: `/admin/ingredients/${SHOPPING_INGREDIENT_ID}`, controller: 'IngredientController @PutMapping("/{id}")' },
    { entityType: 'product', action: 'delete', method: 'del', path: `/admin/ingredients/${SHOPPING_INGREDIENT_ID}`, controller: 'IngredientController @DeleteMapping("/{id}")' },

    // --- recipe → RecipeController (/admin/recipes, а НЕ /recipes) ---
    { entityType: 'recipe', action: 'create', method: 'post', path: '/admin/recipes', controller: 'RecipeController @PostMapping("/admin/recipes")' },
    { entityType: 'recipe', action: 'update', method: 'put', path: '/admin/recipes/r1', controller: 'RecipeController @PutMapping("/admin/recipes/{id}")' },
    { entityType: 'recipe', action: 'delete', method: 'del', path: '/admin/recipes/r1', controller: 'RecipeController @DeleteMapping("/admin/recipes/{id}")' },

    // --- trip → TripController ---
    { entityType: 'trip', action: 'create', method: 'post', path: '/trips', controller: 'TripController @PostMapping' },
    { entityType: 'trip', action: 'update', method: 'put', path: '/trips/7', controller: 'TripController @PutMapping("/{id}")' },
    { entityType: 'trip', action: 'delete', method: 'del', path: '/trips/7', controller: 'TripController @DeleteMapping("/{id}")' },

    // --- meal → вложен в поход ---
    { entityType: 'meal', action: 'create', method: 'post', path: '/trips/7/recipes', controller: 'TripController @PostMapping (строка меню через копию блюда)' },
    // k1651 (шаг 7): правка приёма адресуется строкой меню и уходит полным
    // TripMealRequest, собранным из серверных полей + патча (реплей).
    { entityType: 'meal', action: 'update', method: 'put', path: '/trips/7/days/d1/meals/m1', controller: 'TripController @PutMapping("/{tripId}/days/{dayId}/meals/{mealId}")' },
    { entityType: 'meal', action: 'delete', method: 'del', path: '/trips/7', controller: 'TripController @DeleteMapping("/{id}")' },

    // --- shopping → вложен в поход (ShoppingExclusionController) ---
    { entityType: 'shopping', action: 'create', method: 'put', path: '/trips/7/shopping-exclusions', controller: 'ShoppingExclusionController @PutMapping' },
    { entityType: 'shopping', action: 'update', method: 'put', path: '/trips/7/shopping-exclusions', controller: 'ShoppingExclusionController @PutMapping' },
    { entityType: 'shopping', action: 'delete', method: 'del', path: '/trips/7/shopping-exclusions/42', controller: 'ShoppingExclusionController @DeleteMapping("/{ingredientId}")' },

    // --- checklist → ChecklistBoughtController (только PUT полного набора) ---
    { entityType: 'checklist', action: 'create', method: 'put', path: '/trips/7/checklist-bought', controller: 'ChecklistBoughtController @PutMapping' },
    { entityType: 'checklist', action: 'update', method: 'put', path: '/trips/7/checklist-bought', controller: 'ChecklistBoughtController @PutMapping' },
    { entityType: 'checklist', action: 'delete', method: 'put', path: '/trips/7/checklist-bought', controller: 'ChecklistBoughtController @PutMapping' },
  ];

  it.each(CASES)('$entityType/$action → $method $path ($controller)', async ({ entityType, action, method, path }) => {
    const isMealUpdate = entityType === 'meal' && action === 'update';
    const entityId = isMealUpdate ? '7/d1/m1' : entityType === 'product' ? '42' : entityType === 'recipe' ? 'r1' : '7';
    // shopping/delete адресует конкретную позицию — её id в payload
    const payload = entityType === 'shopping' && action === 'delete' ? { ingredientId: SHOPPING_INGREDIENT_ID } : BODY;
    await syncQueue.enqueue({ entityType, entityId, action, payload });
    if (isMealUpdate) {
      // Реплей правки приёма сначала читает поход: тело PUT собирается из
      // серверных полей (тип, блюдо, люди, порядок) + патча.
      vi.mocked(api.get).mockResolvedValue({
        id: '7',
        days: [{ id: 'd1', meals: [{ id: 'm1', mealType: 'LUNCH', recipeId: 'r1', sortOrder: 0 }] }],
      } as never);
    }
    const result = await manager.forceSync();

    const call = (api[method] as unknown as { mock: { calls: unknown[][] } }).mock.calls;
    expect(call).toHaveLength(1);
    expect(call[0][0]).toBe(path);
    expect(result.sent).toBe(1);
    expect(result.failed).toBe(0);
    // прочие методы не дёргались (никаких «на всякий случай» запросов наугад)
    for (const other of ['post', 'put', 'del'] as const) {
      if (other !== method) expect((api[other] as unknown as { mock: { calls: unknown[][] } }).mock.calls).toHaveLength(0);
    }
  });

  it('shopping/delete адресует конкретную позицию: DELETE /trips/{id}/shopping-exclusions/{entityId}', async () => {
    await syncQueue.enqueue({ entityType: 'shopping', entityId: '7', action: 'delete', payload: { ingredientId: 'ing42' } });
    await manager.forceSync();
    expect(api.del).toHaveBeenCalledWith(
      '/trips/7/shopping-exclusions/ing42',
      { headers: { 'Idempotency-Key': expect.any(String) } },
    );
  });

  it('НИ ОДИН тип очереди не ходит на /products/{id} (тот самый 404, закрытый в k272)', async () => {
    // Регресс-страховка: /products/{id} на бэкенде не существует (ProductController
    // объявляет /admin/products/{id}); именно этот адрес и давал вечный retry.
    for (const c of CASES) {
      expect(c.path).not.toMatch(/^\/products\//);
    }
  });

  it('каталог продуктов не правится без trip-контекста: ни одного запроса на /admin/products', async () => {
    // Закупка (взято/факт/цена) — это НЕ справочник. Ни один путь очереди синка
    // не должен вести в админский CRUD продуктов.
    for (const c of CASES) {
      expect(c.path).not.toContain('/admin/products');
    }
  });
});
