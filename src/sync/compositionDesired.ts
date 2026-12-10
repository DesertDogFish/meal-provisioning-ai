/**
 * Желаемое состояние состава из тела PUT (`offline-replay-impl`, шаг 4).
 *
 * Тело PUT — полный желаемый набор, но без имён/единиц/ккал. Чтобы слить его с
 * серверным снимком, нужны строки в формате ответа GET — ровно это здесь:
 * `desiredRows` собирает их поверх известных строк, `desiredSubstitutions` —
 * замены. Формулы количества/ккал те же, что у сервера.
 *
 * Вынесено отдельным модулем (а не оставлено в `mealCompositionOffline`), потому
 * что этим пользуются ДВА потребителя: UI-снимок состава и реплей синка. Если
 * реплей импортировал бы UI-модуль — получился бы цикл `SyncManager → replay →
 * mealCompositionOffline → SyncManager`, который запрещён линтером.
 */
import type {
  CompositionItem,
  CompositionPutRequest,
  CompositionSubstitution,
} from '../api/client';

/** Ккал строки при новом количестве: `kcalTotal` линейно зависит от `effectiveAmount`. */
export function scaleKcal(item: CompositionItem, nextAmount: number): number {
  const was = Number(item.effectiveAmount ?? 0);
  if (!(was > 0)) return 0;
  return (Number(item.kcalTotal ?? 0) / was) * nextAmount;
}

/** Вес строки в граммах — по единице измерения. */
export function scaleWeight(item: CompositionItem, nextAmount: number): number {
  if (item.unit === 'KG' || item.unit === 'L') return nextAmount * 1000;
  if (item.unit === 'PCS' || item.unit === 'PACK') return nextAmount * Number(item.pieceWeightG ?? 0);
  return 0;
}

/** Желаемые строки из тела PUT поверх известных строк (desired ≡ ответ сервера). */
export function desiredRows(base: CompositionItem[], body: CompositionPutRequest): CompositionItem[] {
  const rows = new Map(base.map((it) => [String(it.ingredientId), it]));
  const out: CompositionItem[] = [];
  for (const want of body.items) {
    const row = rows.get(String(want.ingredientId));
    if (!row) continue; // появляется в справочнике позже снимка — не выдумываем
    if (want.state === 'EXCLUDED') {
      out.push({ ...row, state: 'EXCLUDED', effectiveAmount: 0, ratio: null, kcalTotal: 0 });
    } else if (want.state === 'EXTRA') {
      const amount = Number(want.amount ?? row.effectiveAmount ?? 0);
      out.push({ ...row, state: 'EXTRA', effectiveAmount: amount, ratio: null, kcalTotal: scaleKcal(row, amount) });
    } else if (want.state === 'SCALED') {
      // Сервер считает ratio от derivedAmount; если его нет — оставляем текущее.
      const derived = Number(row.derivedAmount ?? row.effectiveAmount ?? 0);
      const amount = derived > 0 && want.ratio != null
        ? derived * Number(want.ratio)
        : Number(row.effectiveAmount ?? 0);
      out.push({ ...row, state: 'SCALED', effectiveAmount: amount, ratio: Number(want.ratio ?? row.ratio ?? 1), kcalTotal: scaleKcal(row, amount) });
    } else {
      out.push({ ...row, state: 'RECIPE', ratio: null });
    }
  }
  return out;
}

/** Замены: серверные без «перезаписанных» + желаемые из PUT. */
export function desiredSubstitutions(
  base: CompositionSubstitution[],
  body: CompositionPutRequest,
): CompositionSubstitution[] {
  const fromPut = new Set(body.substitutions.map((s) => String(s.fromIngredientId)));
  const known = new Map(base.map((s) => [String(s.fromIngredientId), s]));
  const nameOf = (id: string) => base.find((s) => String(s.fromIngredientId) === id)?.fromName ?? '';
  return [
    ...base.filter((s) => !fromPut.has(String(s.fromIngredientId))),
    ...body.substitutions.map((s) => known.get(String(s.fromIngredientId)) ?? {
      id: `local-${s.fromIngredientId}`,
      fromIngredientId: String(s.fromIngredientId),
      fromName: nameOf(String(s.fromIngredientId)),
      toIngredientId: String(s.toIngredientId),
      toName: '',
      ratio: Number(s.ratio ?? 1),
    }),
  ];
}
