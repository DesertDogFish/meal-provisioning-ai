/**
 * k1687 (R8): предпросмотр итогов рецепта - вынесено из RecipeEditorModal.tsx.
 */

export interface PreviewTotalsDeps {
  rows: Array<{ ingredientId?: string | number | null; amount: string | number }>;
  baseServings: string;
  productById: Map<string, { unit: string; pieceWeightG?: number | null; kcalPer100g?: number | null }>;
  parseAmount: (raw: string) => number | null;
}

export function previewTotals({ rows, baseServings, productById, parseAmount }: PreviewTotalsDeps) {
  const servings = Number(baseServings.replace(',', '.')) || 1;
  let grams = 0;
  let kcal = 0;
  for (const row of rows) {
    if (!row.ingredientId) continue;
    const p = productById.get(String(row.ingredientId));
    const amount = parseAmount(String(row.amount));
    if (!p || amount == null) continue;
    const g = p.unit === 'PCS' || p.unit === 'PACK'
      ? amount * (p.pieceWeightG ?? 0)
      : amount * 1000;
    grams += g;
    kcal += (p.kcalPer100g ?? 0) * (g / 100);
  }
  return { kcalPerServing: Math.round(kcal / servings), gramsPerServing: Math.round(grams / servings) };
}
