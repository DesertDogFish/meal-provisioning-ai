/**
 * Сборка ответа composition — тот же порядок, что §3 и buildResponse на Java.
 * Вынесено из `mockComposition.ts` (k757).
 */
import type { Ingredient } from '../types';

import { products, priceOf, r3, r2 } from './mockState';
import type { CompositionDay, CompositionItemDto, CompositionItemState, CompositionMeal, CompositionRecipe, CompositionResponse, CompositionSubstitutionDto, CompositionTrip } from './mockCompositionTypes';
import { classifyMealEdits, mockKcalOf, mockWeightGrams, normQty } from './mockCompositionEdits';

  /** Сборка ответа composition — тот же порядок, что §3 и buildResponse на Java. */

export function buildCompositionResponseImpl(trip: CompositionTrip, day: CompositionDay | null, meal: CompositionMeal, recipe: CompositionRecipe): CompositionResponse {
  const people = meal.peopleOverride ?? day?.peopleOverride ?? trip.defaultPeople ?? 1;
  const baseServings = recipe.baseServings && recipe.baseServings > 0 ? recipe.baseServings : 1;
  const { scaleRatios, extraAmounts, extraAbsolutes, excluded, replacements } = classifyMealEdits(trip.id, recipe.id);

  const itemsById = new Map<string, CompositionItemDto>();
  const effective = new Map<string, number>();

  const mkItem = (p: Ingredient, base: number | null, derived: number | null, eff: number,
                  state: CompositionItemState, ratio: number | null, substitutedFrom: string | null): CompositionItemDto => ({
    ingredientId: p.id, name: p.name, unit: p.unit, packSize: p.packSize ?? null,
    pieceWeightG: p.pieceWeightG ?? null, kcalPer100g: p.kcalPer100g ?? null,
    baseAmountPerServing: base, derivedAmount: derived, effectiveAmount: eff,
    state, ratio, substitutedFrom, kcalTotal: 0,
  });

  // Продукт позиции: composition всегда отдаёт КАТАЛОЖНЫЕ id ('ingN'), даже если
  // расчёт идёт по trip-scoped копии рецепта/продуктов ('ingN::ttripX').
  const compProduct = (id: string | null | undefined): Ingredient | null => {
    if (id == null) return null;
    const direct = products.find(x => x.id === String(id));
    if (!direct) return null;
    return direct.snapshotOf != null ? products.find(x => x.id === direct.snapshotOf) ?? direct : direct;
  };

  for (const ri of recipe.ingredients || []) {
    const p = compProduct(ri.ingredientId);
    if (!p) continue;
    if (excluded.has(String(ri.ingredientId))) {
      itemsById.set(p.id, mkItem(p, ri.amount, null, 0, 'EXCLUDED', null, null));
      effective.set(p.id, 0);
      continue;
    }
    const ratio = scaleRatios[String(ri.ingredientId)];
    // §3: SCALE поверх рецептурного количества — без двойного r3 (дрейф 0,25→0,252):
    // чистый пересчёт base/baseServings×people×ratio, нормализация к эталону r3.
    let derived = normQty(r3((ri.amount / baseServings) * people), (ri.amount / baseServings) * people);
    if (ratio != null) {
      derived = normQty(r3(derived * ratio), (ri.amount / baseServings) * people * ratio);
    }
    itemsById.set(p.id, mkItem(p, ri.amount, derived, derived, ratio != null ? 'SCALED' : 'RECIPE', ratio ?? null, null));
    effective.set(p.id, derived);
  }
  for (const [id, aps] of Object.entries(extraAmounts)) {
    const p = compProduct(id);
    if (!p) continue;
    const abs = r3(aps * people); // пер-serving обратно в абсолют на приём (legacy-фолбэк)
    itemsById.set(p.id, mkItem(p, null, null, abs, 'EXTRA', null, null));
    effective.set(p.id, abs);
  }
  for (const [id, abs] of Object.entries(extraAbsolutes)) {
    // §3: EXTRA — абсолют на приём хранится напрямую, НЕ масштабируется при смене людей
    const p = compProduct(id);
    if (!p) continue;
    itemsById.set(p.id, mkItem(p, null, null, abs, 'EXTRA', null, null));
    effective.set(p.id, abs);
  }

  // substitutions: qty[to] += qty[from]×ratio; qty[from]:=0; state наследуется (§3)
  const subDtos: CompositionSubstitutionDto[] = [];
  for (const s of replacements) {
    const fromItem = itemsById.get(s.fromIngredientId);
    const toItem = itemsById.get(s.toIngredientId);
    const qtyFrom = effective.get(s.fromIngredientId) ?? 0;
    const moved = r3(qtyFrom * s.ratio);
    const baseTo = toItem ? toItem.effectiveAmount ?? 0 : 0;
    let newState: CompositionItemState = toItem ? toItem.state : 'RECIPE';
    let newRatio = toItem ? toItem.ratio : null;
    if (!toItem || newState === 'RECIPE') {
      if (fromItem?.state === 'SCALED') { newState = 'SCALED'; newRatio = scaleRatios[s.fromIngredientId] ?? null; }
      else if (fromItem?.state === 'EXTRA') newState = 'EXTRA';
    }
    const toP = compProduct(s.toIngredientId);
    const fromP = compProduct(s.fromIngredientId);
    // §3: источник обнуляем ДО начисления на to — иначе при to===from в одном
    // PUT замена и SCALE одной позиции взаимно затеняют друг друга.
    if (fromItem) {
      itemsById.set(fromItem.ingredientId, { ...fromItem, effectiveAmount: 0 });
      effective.set(s.fromIngredientId, 0);
    }
    if (toP) {
      const newEff = normQty(r3(baseTo + moved), baseTo + moved);
      itemsById.set(toP.id, toItem
        ? { ...toItem, effectiveAmount: newEff, state: newState, ratio: newRatio, substitutedFrom: fromP?.name ?? null }
        : mkItem(toP, null, null, newEff, newState, newRatio, fromP?.name ?? null));
      effective.set(toP.id, newEff);
    }
    subDtos.push({
      id: s.id, fromIngredientId: s.fromIngredientId, fromName: fromP?.name ?? '',
      toIngredientId: s.toIngredientId, toName: toP?.name ?? '', ratio: s.ratio,
    });
  }

  // totals: ккал, вес (г), план-стоимость (₽ scale 2)
  let kcal = 0, weightGrams = 0, plannedCost = 0;
  const items = [...itemsById.values()].map(i => {
    const qty = i.effectiveAmount ?? 0;
    const kcalTotal = qty > 0 ? r3(mockKcalOf(qty, i.unit, i.kcalPer100g, i.pieceWeightG)) : 0;
    if (qty > 0) {
      kcal += mockKcalOf(qty, i.unit, i.kcalPer100g, i.pieceWeightG);
      weightGrams += mockWeightGrams(qty, i.unit, i.pieceWeightG);
      const price = priceOf(i.ingredientId);
      if (price != null) plannedCost += qty * price;
    }
    return { ...i, kcalTotal };
  });

  return {
    mealId: meal.id, dayDate: day?.dayDate ?? '', mealType: meal.mealType, people,
    // recipe в mock уже резолвится к базовому каталожному блюду; catalogRecipeId —
    // паритет с backend CompositionResponse (id ГЛОБАЛЬНОГО рецепта для «Изменить
    // блюдо в справочнике» — meal.recipeId может быть trip-scoped снепшотом).
    baseServings, recipeId: recipe.id, catalogRecipeId: recipe.id, recipeName: recipe.name,
    items, substitutions: subDtos,
    totals: { kcal: r3(kcal), weightGrams: r3(weightGrams), plannedCost: r2(plannedCost) },
  };
}
