/**
 * Типы части 2 роутера походов (`mockTripsPart2.ts`): закупка/сводка, правки
 * состава, исключения, отметки «взято», фактические количества и замены.
 *
 * Вынесены в отдельный модуль, чтобы `mockTripsPart2.ts` не импортировал типы
 * из самого себя (`import type … from './mockTripsPart2'` — цикл модулей).
 */
import type { TripIngredientEdit } from './tripEdits';
import type { MockChecklistActualQtyItem, MockChecklistBoughtItem, MockSubstitution } from './mockState';

/** Строка ответа GET /trips/:id/summary/shopping (паритет ShoppingItemResponse). */
export interface ShoppingRowResponse {
  ingredientId: string;
  catalogId: string;
  ingredientName: string;
  unit: string;
  totalAmount: number;
  plannedUnitPrice: number | null;
  actualUnitPrice: number | null;
  plannedCost: number | null;
  actualCost: number | null;
  overridden: boolean;
  hasPlannedPrice: boolean;
  unitLabel: string;
  packSize: number | null;
  roundToPacks: boolean;
  packsToBuy: number | null;
  buyAmount: number;
  leftoverAmount: number;
  substitutedFrom: string | null;
  /** k862: средняя по 3 последним ценам (только для оценённых позиций). */
  avgUnitPrice: number | null;
  /** k862: позиция оценена по средней, точной цены нет. */
  estimated: boolean;
}

/** Ответ GET /trips/:id/summary/shopping целиком. */
export interface ShoppingSummaryResponse {
  items: ShoppingRowResponse[];
  totalPlannedCost: number;
  totalActualCost: number;
  deltaPercent: number | null;
  overriddenCount: number;
  hasMissingPrices: boolean;
  missingIngredients: string[];
  excludedIngredientIds: string[];
  /** k862: в итоге есть оценка (≈) — часть цен не введена. */
  estimated: boolean;
  /** План + оценки по средней, целые рубли. */
  estimatedTotal: number;
}

/** Пара исключения закупки (GET/PUT вызовы читают эту форму). */
export interface ShoppingExclusionRow {
  ingredientId: string;
  dayDate: string | null;
}

/** Тело запросов части 2: мок читает только свои поля. */
export interface TripsPart2Body {
  recipeId?: string;
  fromIngredientId?: string | null;
  toIngredientId?: string | null;
  ratio?: number | null;
  amountPerServing?: number;
  comment?: string;
  items?: Array<{ ingredientId?: string | number; neededStamp?: number; amount?: number; unit?: string }>;
}

/** Ответ части 2: маршрут не мой → `undefined`. */
export type TripsPart2Result =
  | ShoppingSummaryResponse
  | TripIngredientEdit[]
  | ShoppingExclusionRow[]
  | MockChecklistBoughtItem[]
  | MockChecklistActualQtyItem[]
  | MockSubstitution
  | MockSubstitution[]
  | { status: 'deleted' }
  | null
  | undefined;
