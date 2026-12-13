/**
 * k1687 (R8): чистая модель сохранения состава - вынесено из useMealCompositionModal.tsx.
 *
 * Собирает тело PUT и базовый ответ для локального применения - без React-состояния.
 */
import type { CompositionPutRequest, CompositionResponse } from '../api/client';
import { ratioFromAmount, type DraftRow } from './compositionRowModel';

export interface PutBodyDeps {
  rows: DraftRow[];
  server: { substitutions?: Array<{ fromIngredientId: number | string; toIngredientId: number | string; ratio?: number }> } | null;
  removedSubs: string[];
  substitutes: Array<{ fromIngredientId: string; toIngredientId: string; ratio?: number }>;
  idMap: Map<string, string>;
}

export function buildPutBody({ rows, server, removedSubs, substitutes, idMap }: PutBodyDeps): CompositionPutRequest {
    const items: CompositionPutRequest['items'] = [];
    for (const row of rows) {
      const ingId = idMap.get(String(row.ingredientId)) ?? String(row.ingredientId);
      const d = row.draft;
      if (d?.state === 'REMOVED') continue;
      if (d?.state === 'EXCLUDED') { items.push({ ingredientId: ingId, state: 'EXCLUDED' }); continue; }
      if (d?.state === 'SCALED') {
        const eff = d.amount ?? row.effectiveAmount;
        const derivedBase = row.state === 'SCALED' ? (row.derivedAmount ?? eff) : (row.derivedAmount ?? eff);
        items.push({ ingredientId: ingId, state: 'SCALED', ratio: ratioFromAmount(derivedBase, eff) });
        continue;
      }
      if (d?.state === 'EXTRA') { items.push({ ingredientId: ingId, state: 'EXTRA', amount: d.extraAmount ?? row.effectiveAmount }); continue; }
      if (d?.state === 'RECIPE') { items.push({ ingredientId: ingId, state: 'RECIPE' }); continue; }
      if (row.state === 'SCALED') items.push({ ingredientId: ingId, state: 'SCALED', ratio: row.ratio ?? 1 });
      else if (row.state === 'EXTRA') items.push({ ingredientId: ingId, state: 'EXTRA', amount: row.effectiveAmount });
      else if (row.state === 'EXCLUDED') items.push({ ingredientId: ingId, state: 'EXCLUDED' });
      else items.push({ ingredientId: ingId, state: 'RECIPE' });
    }
    const subs = [...(server?.substitutions ?? [])
      .filter((s) => !removedSubs.includes(String(s.fromIngredientId)))
      .filter((s) => !substitutes.some((d) => d.fromIngredientId === String(s.fromIngredientId)))
      .map((s) => ({ fromIngredientId: String(s.fromIngredientId), toIngredientId: String(s.toIngredientId), ratio: s.ratio })),
      ...substitutes];
    return { items, substitutions: subs };
}

export function buildBaseFromRows(mealId: string, rows: DraftRow[]): CompositionResponse {
  return {
    mealId,
    dayDate: '',
    mealType: 'LUNCH',
    people: 1,
    baseServings: 1,
    recipeId: '',
    recipeName: '',
    items: rows.filter((r) => r.draft?.state !== 'REMOVED'),
    substitutions: [],
    totals: { kcal: 0, weightGrams: 0, plannedCost: 0 },
  };
}
