import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  EMPTY_SELECTION_HINT, pruneSelection, selectedDishes, selectionLabel, toggleSelection,
} from '../../utils/recipesMarketplace';

/**
 * k1691 (срез 4, шаг 6): выбор блюд витрины.
 *
 * Состояние живёт в компоненте страницы, а не в URL: переход «категория →
 * категория» (и «‹ Все категории») не должен терять корзину, а ссылка с
 * двадцатью id в адресной строке — мусор. URL по-прежнему владеет экраном
 * (?category/?q/?sort), выбор — отдельный слой поверх него.
 *
 * Правила:
 *  - хранится список id в ПОРЯДКЕ отметки — он же порядок засылки;
 *  - блюдо, пропавшее из каталога, выпадает из выбора (prune);
 *  - сброс — один вызов clear() (кнопка «Сбросить» и успешная отправка).
 */
export interface RecipeSelection {
  /** id выбранных блюд в порядке отметки. */
  ids: string[];
  count: number;
  isSelected: (id: string) => boolean;
  toggle: (id: string) => void;
  clear: () => void;
  /** Подпись панели: «Выбрано 2 блюда». */
  label: string;
  /** Текст для aria-live: при пустом выборе — подсказка, иначе подпись. */
  liveText: string;
}

export function useRecipeSelection(
  /** Каталог витрины: по нему вычищаются исчезнувшие блюда. */
  dishes: Array<{ id: string }>,
): RecipeSelection {
  const [ids, setIds] = useState<string[]>([]);

  // Каталог перезагрузился — оставляем в корзине только живые блюда.
  // Функция возвращает тот же массив, если ничего не изменилось, поэтому
  // лишнего рендера не будет.
  useEffect(() => {
    setIds((prev) => pruneSelection(prev, dishes));
  }, [dishes]);

  const toggle = useCallback((id: string) => {
    setIds((prev) => toggleSelection(prev, id));
  }, []);

  const clear = useCallback(() => setIds([]), []);

  const set = useMemo(() => new Set(ids), [ids]);
  const isSelected = useCallback((id: string) => set.has(String(id)), [set]);

  return useMemo(() => {
    const count = ids.length;
    const label = selectionLabel(count);
    return {
      ids,
      count,
      isSelected,
      toggle,
      clear,
      label,
      liveText: count === 0 ? EMPTY_SELECTION_HINT : label,
    };
  }, [ids, isSelected, toggle, clear]);
}

/** Выбранные блюда в порядке отметки — обёртка над чистой функцией (для листа и отправки). */
export function selectedForSend<T extends { id: string }>(dishes: T[], selection: string[]): T[] {
  return selectedDishes(dishes, selection);
}
