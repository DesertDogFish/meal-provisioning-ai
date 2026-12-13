/**
 * k1687 (R8): отметки «взято» и факт количества - вынесено из useTripDetail.tsx.
 *
 * Ключ отметки - ingredientId@штамп, поэтому при смене «нужно» отметка переносится
 * по ingredientId (k1681). Снятие отметки снимает и цену чека.
 */
import type { Dispatch, SetStateAction } from 'react';

import type { ActualAmount } from '../../utils/checkUnits';
import { ingredientKeyOf } from '../../utils/checklist';
import { loadActualQty, setActualQty, setBought as persistBought, type ChecklistActual } from '../../utils/tripStaging';

export interface ChecklistMarksDeps {
  tripKey: string;
  view: { checklistRowIds: string[] } | null;
  checklistBought: Set<string>;
  setChecklistBought: Dispatch<SetStateAction<Set<string>>>;
  setActualQtyState: Dispatch<SetStateAction<Record<string, ChecklistActual>>>;
  clearCheckPrice: (ingredientId: string) => void;
}

export function useChecklistMarks({
  tripKey, view, checklistBought, setChecklistBought, setActualQtyState, clearCheckPrice,
}: ChecklistMarksDeps) {
  const toggleBought = (key: string) => {
    const next = new Set(checklistBought);
    const wasBought = next.has(key);
    if (wasBought) next.delete(key); else next.add(key);
    persistBought(tripKey, next);
    setChecklistBought(next);
    // отметку сняли -> цена в «Чеках» слетает (ключ = ingredientId@нужно)
    if (wasBought) clearCheckPrice(ingredientKeyOf(key));
  };

  // Fix-8 (п.6): факт «Взяли» НЕ штампуется потребностью — изменение числа
  // людей/состава не стирает введённые значения закупки (цена за единицу и
  // фактическое количество продолжают действовать для нового «нужно»).
  const commitActualQty = (ingredientId: string, value: ActualAmount | null, _needed?: number) => {
    setActualQty(tripKey, ingredientId, value);
    setActualQtyState(loadActualQty(tripKey));
  };

  const setAllBought = (on: boolean, allKeys: string[]) => {
    // k201: «взять всё» — КУПЛЕНО только то, что есть в этом походе. Раньше набор
    // собирался из всех переданных ключей, включая устаревшие (позиция со старым
    // «нужно»): на сервер уезжали отметки по неактуальным количествам.
    const all = new Set(view?.checklistRowIds ?? []);
    const next = on ? new Set(allKeys.filter((k) => all.has(k))) : new Set<string>();
    persistBought(tripKey, next);
    setChecklistBought(next);
    // «Снять всё» — снимаем и цены чеков затронутых позиций
    if (!on) allKeys.forEach((k) => clearCheckPrice(ingredientKeyOf(k)));
  };

  return { toggleBought, commitActualQty, setAllBought };
}
