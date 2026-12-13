/**
 * k1687 (R8): чистая модель сохранения состава - вынесено из useMealCompositionModal.tsx.
 *
 * Собирает тело PUT и базовый ответ для локального применения - без React-состояния.
 */
import type { CompositionPutRequest, CompositionResponse } from '../api/client';
import type { CompositionItem } from '../api/client';
import type { UnitOfMeasure } from '../types';
import type { Price } from '../types/tripDetail';
import { compositionTotals, effectiveAmountOf, ratioFromAmount, type DraftRow, type RowDraft } from './compositionRowModel';
import { planCostOf } from './mealCompositionOffline';
import { loadActualPrices, loadActualQty, loadBought } from '../utils/tripStaging';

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

/** Строки состава для рендера: серверные позиции + черновики + лишние, без заменённых исходных. */
export interface RowsDeps {
  server: CompositionResponse | null;
  drafts: Record<string, RowDraft>;
  extraRows: Array<{ ingredientId: string; name: string; unit: UnitOfMeasure; amount: number }>;
  substitutes: Array<{ fromIngredientId: string; toIngredientId: string; ratio?: number }>;
  removedSubs: string[];
}

export function deriveRows({ server, drafts, extraRows, substitutes, removedSubs }: RowsDeps): Array<CompositionItem & { draft?: RowDraft }> {
    // Заменённую исходную позицию не рисуем отдельной строкой: в макете замена
    // живёт одной строкой (имя меняется), а не двумя с двумя «Отменить замену».
    const replacedSources = new Set<string>([
      ...(server?.substitutions ?? [])
        .filter((s) => !removedSubs.includes(String(s.fromIngredientId)))
        .map((s) => String(s.fromIngredientId)),
      ...substitutes.map((s) => String(s.fromIngredientId)),
    ]);
    const base: Array<CompositionItem & { draft?: RowDraft }> = (server?.items ?? [])
      .filter((it) => drafts[String(it.ingredientId)]?.state !== 'REMOVED')
      .filter((it) => !replacedSources.has(String(it.ingredientId)))
      .map((it) => ({
        ...it,
        draft: drafts[String(it.ingredientId)],
      }));
    const known = new Set(base.map((b) => String(b.ingredientId)));
    for (const e of extraRows) {
      if (known.has(e.ingredientId)) continue;
      base.push({
        ingredientId: e.ingredientId, name: e.name, unit: e.unit,
        packSize: null, pieceWeightG: null, kcalPer100g: null,
        baseAmountPerServing: null, derivedAmount: null,
        effectiveAmount: e.amount, state: 'EXTRA', ratio: null, substitutedFrom: null,
        kcalTotal: 0,
        draft: { state: 'EXTRA', extraAmount: e.amount, unit: e.unit },
      });
    }
    return base;
}

/** Имена позиций, чьи отметки/цены сбросятся при сохранении состава (только затронутые). */
export interface AffectedResetDeps {
  drafts: Record<string, RowDraft>;
  substitutes: Array<{ fromIngredientId: string }>;
  tripId: string;
  server: CompositionResponse | null;
  extraRows: Array<{ ingredientId: string; name: string }>;
}

export function affectedResetNamesFor({ drafts, substitutes, tripId, server, extraRows }: AffectedResetDeps): string[] {
  const ids = new Set<string>();
  for (const [id, d] of Object.entries(drafts)) {
    if (d.state === 'EXCLUDED' || d.state === 'REMOVED' || d.state === 'SCALED' || d.state === 'EXTRA') {
      ids.add(String(id));
    }
  }
  for (const s of substitutes) ids.add(String(s.fromIngredientId));
  if (ids.size === 0) return [];
  const prices = loadActualPrices(tripId);
  const bought = loadBought(tripId);
  const qty = loadActualQty(tripId);
  const touched = (id: string) =>
    prices[id]?.price != null ||
    [...bought].some(k => k === id || k.startsWith(id + '@')) ||
    qty[id] != null;
  const nameOf = (id: string) =>
    (server?.items ?? []).find(it => String(it.ingredientId) === id)?.name
    ?? extraRows.find(e => e.ingredientId === id)?.name
    ?? '#' + id;
  return [...ids].filter(touched).map(nameOf);
}

/** Живые итоги состава: ккал/вес по черновику и план по ценам похода (или серверный). */
export function liveTotalsOf({ server, rows, prices }: { server: CompositionResponse | null; rows: DraftRow[]; prices: Price[] }) {
  if (!server) return null;
  const { kcal, weightGrams } = compositionTotals(rows);
  // k581: план пересчитан по прайсам похода - тогда число живое; иначе серверное с пометкой.
  const plan = planCostOf(
    rows.map((r) => ({ ...r, effectiveAmount: effectiveAmountOf(r) })),
    prices,
    server.dayDate,
  );
  const planLive = prices.length > 0 && plan.covered;
  const plannedCost = planLive ? plan.plannedCost : server.totals.plannedCost;
  return { kcal, weightGrams, planUnknown: !planLive, plannedCost };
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
