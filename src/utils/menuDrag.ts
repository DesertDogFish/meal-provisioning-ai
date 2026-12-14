/**
 * k2938: чистые перестановки для перетаскивания в меню похода.
 *
 * Компоненты не двигают данные сами: они вычисляют цель броска
 * (день + строка, перед которой вставить) и отдают её наверх.
 * Здесь — только арифметика перестановки, без DOM и React:
 * её и проверяют юнит-тесты (приёмка задачи, п.7).
 */

/** День со списком однотипных строк (блюда или продукты). */
export interface DragDay<T> {
  id: string;
  items: T[];
}

/** Куда встанет строка: день и строка, перед которой её вставить (null = в конец). */
export interface DropTarget {
  dayId: string;
  beforeId: string | null;
}

/**
 * Переставить элемент между днями или внутри дня.
 *
 * Возвращает новые дни (исходные не мутируются) или null, если бросок
 * ничего не меняет: та же позиция — перед собой или сразу после себя.
 * Пустой день — валидная цель: beforeId = null вставит элемент первым.
 */
export function moveBetweenDays<T extends { id: string }>(
  days: DragDay<T>[],
  itemId: string,
  target: DropTarget,
): DragDay<T>[] | null {
  let fromDay = -1;
  let fromIdx = -1;
  for (let d = 0; d < days.length && fromDay < 0; d++) {
    const i = days[d].items.findIndex((it) => it.id === itemId);
    if (i >= 0) {
      fromDay = d;
      fromIdx = i;
    }
  }
  const toDay = days.findIndex((d) => d.id === target.dayId);
  if (fromDay < 0 || toDay < 0) return null;

  const targetItems = days[toDay].items;
  let insertIdx = target.beforeId == null
    ? targetItems.length
    : targetItems.findIndex((it) => it.id === target.beforeId);
  if (insertIdx < 0) insertIdx = targetItems.length;

  if (toDay === fromDay && (insertIdx === fromIdx || insertIdx === fromIdx + 1)) return null;

  const next = days.map((d) => ({ ...d, items: [...d.items] }));
  const [moved] = next[fromDay].items.splice(fromIdx, 1);
  if (toDay === fromDay && insertIdx > fromIdx) insertIdx--;
  next[toDay].items.splice(Math.max(0, Math.min(insertIdx, next[toDay].items.length)), 0, moved);
  return next;
}

/** Ручная позиция закупки: день строкой или null («на весь поход»). */
export interface ManualLike {
  id: string;
  dayId: string | null;
}

/**
 * Переставить ручную позицию между днями (порядок внутри дня — по месту броска).
 *
 * Позиции «на весь поход» (dayId = null) в перетаскивании не участвуют:
 * их можно только вытащить в конкретный день, обратно нельзя.
 */
export function moveManualItem<T extends ManualLike>(
  items: T[],
  itemId: string,
  target: DropTarget,
): T[] | null {
  const fromIdx = items.findIndex((i) => i.id === itemId);
  if (fromIdx < 0) return null;
  const item = items[fromIdx];
  if (item.dayId == null) return null;
  if (target.beforeId === itemId) return null;

  const rest = items.filter((_, i) => i !== fromIdx);
  let at: number;
  if (target.beforeId != null) {
    const j = rest.findIndex((i) => i.id === target.beforeId);
    at = j < 0 ? rest.length : j;
  } else {
    let last = -1;
    rest.forEach((i, idx) => { if (i.dayId === target.dayId) last = idx; });
    at = last < 0 ? rest.length : last + 1;
  }
  if (item.dayId === target.dayId && at === fromIdx) return null;

  const next = [...rest];
  next.splice(at, 0, { ...item, dayId: target.dayId });
  return next;
}
