/**
 * Подзадача 26 аудита (2026-10-29): типы страницы похода, вынесенные из
 * `TripDetailPage.tsx` (R8/R9) — их используют страница, хук `useTripDetail`
 * и компоненты `TripActions`/`TripDaysList`/`TripMealCard`/
 * `TripShoppingTab`/`TripDayShoppingTab`.
 *
 * Формы сущностей — СТРУКТУРНЫЕ (страница исторически читает их через
 * `api.get<Trip>` и передаёт в калькуляторы через `as any`): глобальные
 * `types/index.ts` строже (createdAt и т.п.), поэтому здесь сохранён прежний
 * локальный контракт страницы без изменений.
 */
import type { MealType, TripKind } from './index';

export interface Trip {
  id: string;
  userId: string;
  /** k1672: тип события из TripResponse; отсутствует = HIKE (старые ответы). */
  kind?: TripKind;
  name: string;
  startDate: string;
  endDate: string;
  defaultPeople: number;
  notes?: string;
  /** trip-workflow-redesign п.2: меню этапа ① утверждено владельцем
   * (контракт backend TripResponse.menuApproved, mock-паритет п.3). */
  menuApproved?: boolean;
  /**
   * B3 (#9): закупка этапа ③ подтверждена отдельно от меню
   * (контракт backend TripResponse.shoppingApproved, хранение trips.shopping_approved_at).
   */
  shoppingApproved?: boolean;
  /**
   * k1679: «общая сумма чека» (₽) — сохранённый факт похода (backend
   * TripResponse.checksGrandTotal, trips.checks_grand_total). Если задана —
   * главнее построчных price-overrides, они остаются детализацией.
   */
  checksGrandTotal?: number | null;
  days?: TripDay[];
  /** cleanup-п.8 (вариант A): прогресс карточки — только в ответе списка
   * GET /trips (backend TripProgressService / mock mockTripProgress);
   * в одиночном GET /trips/{id} — null/отсутствует. */
  progress?: TripProgressDto | null;
}

/**
 * Серверный прогресс карточки похода (контракт backend `TripProgressResponse`,
 * cleanup-п.8). Отметки «взято» — локальный стейдж клиента, серверный stage
 * поэтому ∈ {menu, shopping, checks}, а клиент уточняет shopping → store.
 */
export interface TripProgressDto {
  stage: 'menu' | 'shopping' | 'checks';
  meals: number;
  checklistTotal: number;
  facts: number;
  factsTotal: number;
  totalCost: number;
  costPerPerson: number;
}

export interface TripDay {
  id: string;
  tripId: string;
  dayDate: string;
  peopleOverride?: number;
  meals?: TripMeal[];
}

export interface TripMeal {
  id: string;
  tripDayId: string;
  mealType: MealType;
  recipeId: string;
  /** Задача «убрать any»: тип рецепта уже определён ниже в этом же файле. */
  recipe?: Pick<Recipe, 'id' | 'name' | 'mealType' | 'instructions' | 'description'>;
  peopleOverride?: number;
  sortOrder: number;
  /** k3059 (§7а): явный порядок перетаскивания в дне; null/undefined = не переставляли. */
  position?: number | null;
}

/**
 * k599: продукт внутри строки состава рецепта. Страница похода читает здесь не
 * только id/name/unit: tripDerived подставляет из него фасовку и категорию в
 * чеклист (packSize/roundToPacks/pieceWeightG/categoryName) и отдаёт эти же поля
 * опциям ручных позиций — раньше тип их не описывал, и чтение шло через каст в
 * Record<string, unknown>. Поля необязательные: плоский DTO бэкенда присылает
 * их не всегда (фолбэк — справочник products: Ingredient[]).
 * category — объединение, потому что бэкенд присылает и объект ProductCategoryDto,
 * и строку (см. categoryName в utils/format.ts).
 */
export interface RecipeIngredientProduct {
  id?: string | number;
  name?: string;
  unit?: string;
  /** ProductCategoryDto с бэкенда или строка (mock/legacy); приводится через categoryName. */
  category?: string | { name?: string } | null;
  categoryName?: string | null;
  packSize?: number | null;
  roundToPacks?: boolean | null;
  pieceWeightG?: number | null;
  kcalPer100g?: number | null;
  /** FIX: отключённый продукт (enabled=false) — источник опций ручных позиций. */
  enabled?: boolean;
}

export interface Recipe {
  id: string;
  name: string;
  mealType: MealType;
  baseServings: number;
  caloriesPerServing?: number;
  /**
   * V41 (recipe-instructions-ui): текст рецепта одним блоком (переводы строк
   * значимы) и короткое описание. null/undefined = «не заполнено».
   * У снепшота похода текст редактируем — осознанное отступление от V20.
   */
  instructions?: string | null;
  description?: string | null;
  /** Состав: имена/количества из API рецепта (V41) */
  ingredients: Array<{ingredientId?: string | number; ingredient?: RecipeIngredientProduct | null; ingredientName?: string; amount?: number; unit?: string}>;
}

export interface Price {
  id: string;
  ingredientId: string;
  pricePerUnit: number;
  currency: string;
  effectiveFrom: string;
}

/** Вкладки страницы похода. */
/**
 * Plan plans/2026-10-30-mobile-workflow-ux.md (подзадача 2): 6 равноправных
 * вкладок заменены 4 этапами воркфлоу «Меню → Проверка → Магазин → Чеки и итог» (redesign п.1).
 * Прежние «Закупка по дням» и «На человека» — виды списка внутри этапа
 * ② (`ShoppingView`), «Чеклист» стал этапом «Магазин» (store),
 * этапом ④ «Чеки и итог» (checks). Старые значения в URL
 * (?stage=dayShopping и т.п.) разбирает `parseStage` в StageTabBar.
 */
export type TabType = 'menu' | 'shopping' | 'store' | 'checks' | 'ready'; // ready — redesign п.5

/** Виды списка закупки внутри этапа ② (подзадача 3): состояние локальное. */
// bugs-trip-shopping-stage п.5: вид «На человека» ('person') удалён;
// старые URL ?stage=person маппит parseStage (StageTabBar) в этап ②.
export type ShoppingView = 'total' | 'days';

/** U26: поле сортировки таблицы «Закупка на поход». */
export type ShoppingSortField = 'ingredientName' | 'totalAmount' | 'effectiveCost';
