/**
 * k1687 (R8): чистая модель сохранения состава - вынесено из useMealCompositionModal.tsx.
 *
 * Собирает тело PUT и базовый ответ для локального применения - без React-состояния.
 */
import type { Dispatch, SetStateAction } from 'react';

import { api, type CompositionPutRequest, type CompositionResponse } from '../api/client';
import type { CreatedProduct, ProductNameCheck } from '../api/productTypes';
import type { ProblemDetail } from '../types/errors';
import { errorDetail, toApiError } from '../utils/apiError';
import type { CompositionItem } from '../api/client';
import type { UnitOfMeasure } from '../types';
import type { Price } from '../types/tripDetail';
import { loadActualPrices, loadActualQty, loadBought } from '../utils/tripStaging';

import { compositionTotals, effectiveAmountOf, ratioFromAmount, type DraftRow, type RowDraft } from './compositionRowModel';
import { planCostOf } from './mealCompositionOffline';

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


/** Строка «лишнего» продукта в составе. */
export interface ExtraRow {
  ingredientId: string;
  name: string;
  unit: UnitOfMeasure;
  amount: number;
  categoryId?: string;
}

/** Действия над строками состава: количество, исключение, сброс, удаление лишнего. */
export interface RowActionsDeps {
  drafts: Record<string, RowDraft>;
  extraRows: ExtraRow[];
  setDrafts: Dispatch<SetStateAction<Record<string, RowDraft>>>;
  setExtraRows: Dispatch<SetStateAction<ExtraRow[]>>;
  parseAmount: (raw: string) => number | null;
}

export function createRowActions({ drafts, extraRows, setDrafts, setExtraRows, parseAmount }: RowActionsDeps) {
  const setDraft = (ingId: string, patch: Partial<RowDraft> | null) => {
    setDrafts((prev) => {
      const next = { ...prev };
      if (patch === null) { delete next[ingId]; return next; }
      const existing = next[ingId] ?? {};
      next[ingId] = { ...existing, ...patch, state: patch.state ?? existing.state ?? 'SCALED' } as RowDraft;
      return next;
    });
  };
  const onQuantityChange = (row: CompositionItem, raw: string) => {
    const ingId = String(row.ingredientId);
    const n = parseAmount(raw);
    if (n == null || n < 0) return;
    if (row.state === 'EXTRA') {
      const serverExtra = extraRows.find((e) => e.ingredientId === ingId);
      if (serverExtra) setExtraRows((prev) => prev.map((e) => (e.ingredientId === ingId ? { ...e, amount: n } : e)));
      else setDraft(ingId, { state: 'EXTRA', extraAmount: n, unit: row.unit });
      return;
    }
    if (n === 0) { setDraft(ingId, { state: 'EXCLUDED' }); return; }
    setDraft(ingId, { state: 'SCALED', amount: n, unit: row.unit });
  };
  const toggleExclude = (row: CompositionItem) => {
    const ingId = String(row.ingredientId);
    const cur = drafts[ingId]?.state ?? row.state;
    // Возврат в рецепт — ЯВНЫЙ state RECIPE: просто удалить черновик нельзя,
    // у сохранённой строки row.state остаётся EXCLUDED, и в PUT снова уезжает
    // исключение (после сохранения «Вернуть» ничего не менял).
    if (cur === 'EXCLUDED') setDraft(ingId, { state: 'RECIPE' });
    else setDraft(ingId, { state: 'EXCLUDED' });
  };
  const resetRow = (row: CompositionItem) =>
    setDraft(String(row.ingredientId), row.state === 'RECIPE' ? null : { state: 'RECIPE' });
  const removeExtra = (row: CompositionItem) => {
    const ingId = String(row.ingredientId);
    const isDraftRow = extraRows.some((e) => e.ingredientId === ingId);
    setExtraRows((prev) => prev.filter((e) => e.ingredientId !== ingId));
    if (isDraftRow) {
      setDraft(ingId, null);
    } else {
      setDraft(ingId, { state: 'REMOVED' });
    }
  };

  return { onQuantityChange, toggleExclude, resetRow, removeExtra, setDraft };
}
/** Завести отсутствующие в справочнике продукты (admin) и вернуть карту id-замен. */
export interface FreeRowsDeps {
  extraRows: Array<{ ingredientId: string; name: string; unit: UnitOfMeasure; categoryId?: string }>;
  isAdmin: boolean;
  categories: Array<{ id: string; name: string }>;
  setSaveProblem: (p: ProblemDetail | null) => void;
}

export async function resolveFreeRowsFor({ extraRows, isAdmin, categories, setSaveProblem }: FreeRowsDeps): Promise<Map<string, string> | null> {
  const idMap = new Map<string, string>();
  const freeRows = extraRows.filter((e) => !/^\d+$/.test(String(e.ingredientId)));
  if (!freeRows.length) return idMap;
  if (!isAdmin) {
    setSaveProblem({
      status: 400, title: 'Новый продукт не сохранён', type: 'about:blank',
      detail: `«${freeRows.map((r) => r.name).join('», «')}» нет в справочнике. Добавлять новые продукты может только администратор — уберите позицию или попросите админа завести продукт.`,
    });
    return null;
  }
  for (const row of freeRows) {
    try {
      const chk = await api.get<ProductNameCheck>(
        `/admin/products/check-name?name=${encodeURIComponent(row.name)}&unit=${encodeURIComponent(row.unit)}`
      );
      if (chk?.duplicate && chk?.existingId != null) {
        if (chk.sameUnit === false) {
          setSaveProblem({
            status: 409, title: 'Новый продукт не сохранён', type: 'about:blank',
            detail: `Продукт «${row.name}» уже есть в справочнике с другой единицей измерения — выберите существующий продукт из списка.`,
          });
          return null;
        }
        idMap.set(row.ingredientId, String(chk.existingId));
        continue;
      }
      const categoryId = row.categoryId || categories[0]?.id;
      if (!categoryId) {
        setSaveProblem({
          status: 400, title: 'Новый продукт не сохранён', type: 'about:blank',
          detail: `Для продукта «${row.name}» не выбрана категория и справочник категорий пуст.`,
        });
        return null;
      }
      const created = await api.post<CreatedProduct>('/admin/products', {
        name: row.name, unit: row.unit, categoryId: Number(categoryId),
      });
      if (created?.id == null) throw { status: 500, detail: 'Сервер не вернул id созданного продукта' };
      idMap.set(row.ingredientId, String(created.id));
    } catch (err) {
      const e = toApiError(err);
      setSaveProblem({
        status: e.status ?? 500,
        title: e.title ?? `Не удалось завести продукт «${row.name}» в справочнике`,
        detail: errorDetail(err) ?? String(err),
        type: e?.type ?? 'about:blank',
      });
      return null;
    }
  }
  return idMap;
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
