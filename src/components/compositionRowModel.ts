/**
 * Модель строки состава приёма пищи (k1687, R8).
 *
 * Вынесено из `useMealCompositionModal.tsx`: хук разросся до 732 строк, а здесь — чистый
 * слой, который ничего не знает о состоянии React, сети и эффектах. Каждая функция
 * получает одну строку состава и возвращает то, что нужно показать.
 *
 * Почему слой отдельный, а не «ещё один хелпер в компоненте»: `effOf` и `badgeOf` —
 * правила отображения черновика (что считать количеством, какой бейдж показать).
 * Их легко проверить без рендера, и ими пользуются и список, и итоги.
 */
import { formatQty } from '../utils/format';
import type { CompositionItem } from '../api/client';
import type { MealType, UnitOfMeasure } from '../types';

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  BREAKFAST: 'Завтрак', LUNCH: 'Обед', DINNER: 'Ужин', SNACK: 'Перекус',
};

export type DraftState = 'RECIPE' | 'SCALED' | 'EXTRA' | 'EXCLUDED' | 'REMOVED';

export interface RowDraft {
  state: DraftState;
  amount?: number;
  extraAmount?: number;
  unit?: UnitOfMeasure;
}

/** Строка состава вместе с ещё не сохранённым черновиком. */
export type DraftRow = CompositionItem & { draft?: RowDraft };

export function fmtQty(n: number | null | undefined, unit?: UnitOfMeasure | null): string {
  if (n == null || isNaN(n)) return '—';
  return unit ? formatQty(n, unit) : n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
}

export function ratioFromAmount(derived: number | null | undefined, newAmount: number): number {
  const d = Number(derived ?? 0);
  if (!(d > 0)) return 1;
  return Math.round((newAmount / d) * 10000) / 10000;
}

/**
 * Количество, которое реально уйдёт в сохранение с учётом черновика.
 *
 * «Сбросить» возвращает RECIPE: показываем исходное количество из рецепта, иначе в поле
 * остаётся серверное (изменённое) значение, хотя сохранится уже правильное.
 */
export function effectiveAmountOf(row: DraftRow): number {
  const d = row.draft;
  if (!d) return row.effectiveAmount;
  if (d.state === 'EXCLUDED' || d.state === 'REMOVED') return 0;
  if (d.state === 'RECIPE') return row.derivedAmount ?? row.effectiveAmount;
  if (d.state === 'SCALED') return d.amount ?? row.effectiveAmount;
  if (d.state === 'EXTRA') return d.extraAmount ?? row.effectiveAmount;
  return row.effectiveAmount;
}

/**
 * Итоги состава по строкам с черновиками (k1676, подзадача 6): ккал и вес.
 * Исключённые/удалённые строки дают effectiveAmountOf = 0 и в итог не идут,
 * поэтому «Исключить» и «Заменить» пересчитывают итог до сохранения.
 */
export function compositionTotals(rows: DraftRow[]): { kcal: number; weightGrams: number } {
  let kcal = 0;
  let weightGrams = 0;
  for (const row of rows) {
    const qty = effectiveAmountOf(row);
    if (qty <= 0) continue;
    if (row.kcalPer100g != null) {
      const grams = row.unit === 'KG' ? qty * 1000
        : row.unit === 'PCS' || row.unit === 'PACK' ? qty * Number(row.pieceWeightG ?? 0)
        : qty * 1000; // L ≈ вода
      kcal += (grams / 100) * Number(row.kcalPer100g);
    }
    if (row.unit === 'KG') weightGrams += qty * 1000;
    else if (row.unit === 'PCS' || row.unit === 'PACK') weightGrams += qty * Number(row.pieceWeightG ?? 0);
  }
  return { kcal: Math.round(kcal), weightGrams };
}

/** Бейдж состояния строки: текст и цвет токена (hex в разметку не попадает). */
export function badgeOf(row: DraftRow): { text: string; tone: string } {
  const d = row.draft;
  const state: DraftState = d?.state ?? row.state;
  if (state === 'EXCLUDED') return { text: 'исключено', tone: 'var(--danger)' };
  if (state === 'EXTRA') return { text: 'добавлено · фикс. кол-во', tone: 'var(--w1, var(--wave-300))' };
  if (state === 'SCALED') {
    // В макете у изменённой строки один бейдж — «изменено», без множителя.
    return { text: 'изменено', tone: 'var(--fire, #d97706)' };
  }
  // Как в макете: у строки-замены один бейдж «замена» (направление в макете
  // не печатается, а «заменён → X» читалось наоборот).
  if (row.substitutedFrom) return { text: 'замена', tone: 'var(--w1, var(--wave-300))' };
  return { text: 'из рецепта', tone: 'var(--text-3)' };
}