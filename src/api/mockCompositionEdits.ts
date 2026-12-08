/**
 * Правки состава приёма: классификация правок похода и расчёты количества/ккал/веса.
 * Вынесено из `mockComposition.ts` (k757) без изменения поведения.
 */
import { allTripEdits, editRecipeKey } from './mockState';

/**
 * FORM-meal-composition-spec §4.4 (mock-паритет): разложение правок похода для
 * рецепта на категории — те же правила, что в MealCompositionService.buildResponse:
 * added/from=null → EXTRA; removed/to=null → EXCLUDE; from===to → SCALE; else → SUBST.
 */
export function classifyMealEdits(tripId: string, recipeId: string) {
  const scaleRatios: Record<string, number> = {};
  const extraAmounts: Record<string, number> = {}; // legacy: per-serving → абсолют = aps × people
  const extraAbsolutes: Record<string, number> = {}; // §3: абсолют на приём (хранится напрямую)
  const excluded = new Set<string>();
  const replacements: { id: string; fromIngredientId: string; toIngredientId: string; ratio: number }[] = [];
  const seenFrom = new Set<string>(); // одна замена на from-ингредиент (первая выигрывает)
  for (const s of allTripEdits(tripId)) {
    if (editRecipeKey(s.recipeId) !== editRecipeKey(recipeId)) continue;
    const from = s.fromIngredientId == null ? null : String(s.fromIngredientId);
    const to = s.toIngredientId == null ? null : String(s.toIngredientId);
    if (s.added || from == null) {
      // EXTRA: абсолют на приём храним напрямую (§3); amountPerServing — фолбэк для legacy-правок
      if (to != null && s.absoluteAmount != null) {
        extraAbsolutes[to] = s.absoluteAmount;
      } else if (to != null && s.amountPerServing != null) {
        extraAmounts[to] = s.amountPerServing;
      }
    } else if (s.removed || to == null) {
      excluded.add(from);
    } else if (from === to) {
      scaleRatios[from] = s.ratio ?? 1;
    } else {
      const rk = `${editRecipeKey(s.recipeId)}|${from}`; // дедуп по (рецепт+from): правки других рецептов не затеняют
      if (!seenFrom.has(rk)) {
        seenFrom.add(rk);
        replacements.push({ id: s.id, fromIngredientId: from, toIngredientId: to, ratio: s.ratio ?? 1 });
      }
    }
  }
  return { scaleRatios, extraAmounts, extraAbsolutes, excluded, replacements };
}

/** FORM-meal-composition-spec §3 (mock-паритет): нормализация количества позиции.
 * Двойное r3 при SCALE даёт дрейф округления (0,4/4×4=0,4 → ×1,5 → r3 → 0,25/6×6=0,252
 * вместо 0,25). Если значение с точностью до 1e-9 совпадает с «чистым» пересчётом без
 * промежуточного округления — возвращаем чистое. Все корректные результаты уже проходят
 * это условие (разница ≤1e-9), поэтому поведение для них не меняется. */
export const normQty = (rounded: number, clean: number) =>
  Math.abs(rounded - clean) <= 1e-9 ? clean : rounded;

/** Граммы позиции: KG/L → ×1000; PCS/PACK → qty × pieceWeightG (эталон Java weightOfGrams). */
export function mockWeightGrams(qty: number, unit?: string, pieceWeightG?: number | null): number {
  if (unit === 'KG' || unit === 'L') return qty * 1000;
  if (pieceWeightG != null && pieceWeightG > 0) return qty * pieceWeightG;
  return 0;
}

/** Ккал позиции: kcalPer100g × граммы / 100 (эталон Java kcalOf). */
export function mockKcalOf(qty: number, unit?: string, kcalPer100g?: number | null, pieceWeightG?: number | null): number {
  if (kcalPer100g == null) return 0;
  return (mockWeightGrams(qty, unit, pieceWeightG) * kcalPer100g) / 100;
}
