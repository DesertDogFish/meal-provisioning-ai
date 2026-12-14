import { useCallback, useEffect, useRef } from 'react';

import { armClickSuppression, consumeClickSuppression } from '../utils/clickSuppression';
import type { DropTarget } from '../utils/menuDrag';

/**
 * k2938: pointer-перетаскивание строк меню (мышь и палец одним кодом).
 *
 * Разметка даёт контракт атрибутами:
 *   [data-drop-day="<dayId>"]        — контейнер дня, цель броска;
 *   [data-drag-row]                 — строка, которую можно тащить (и на которую можно бросить);
 *   [data-drag-kind="meal|manual"]   — вид строки (блюдо или продукт из блока «Добавлено к дню»);
 *   [data-drag-id="<id>"]            — id строки для вычисления места вставки.
 *
 * Геометрия вставки: середина строки делит её на «выше» (вставить перед) и «ниже»
 * (вставить перед следующей строкой того же вида) — линия совпадает с местом броска,
 * а рисуется псевдоэлементом: DOM не меняется и строки не «расползаются».
 */
export interface MenuDragPayload {
  kind: 'meal' | 'manual';
  id: string;
  /** Верх плашки: тип приёма или количество продукта. */
  meta: string;
  /** Название блюда/продукта. */
  label: string;
}

export type MenuDropHandler = (payload: MenuDragPayload, target: DropTarget) => void;

const ROW_SELECTOR = '[data-drag-row]';
const DAY_SELECTOR = '[data-drop-day]';
const MARK_CLASSES = ['drop-before', 'drop-after'];

function clearMarks(): void {
  document.querySelectorAll('.drop-before, .drop-after').forEach((el) => el.classList.remove(...MARK_CLASSES));
  document.querySelectorAll(DAY_SELECTOR + '.is-over').forEach((el) => el.classList.remove('is-over'));
}

export function useMenuDrag(onDrop: MenuDropHandler) {
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;

  // Ложный click после pointerup гасится в фазе захвата (см. clickSuppression).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!consumeClickSuppression()) return;
      e.stopPropagation();
      e.preventDefault();
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  const start = useCallback((e: React.PointerEvent<HTMLElement>, payload: MenuDragPayload) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const row = e.currentTarget.closest<HTMLElement>(ROW_SELECTOR);

    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    const meta = document.createElement('span');
    meta.className = 'drag-ghost-type';
    meta.textContent = payload.meta;
    const label = document.createElement('span');
    label.textContent = payload.label;
    ghost.append(meta, label);
    document.body.appendChild(ghost);
    document.body.classList.add('is-dragging');
    row?.classList.add('is-dragging');

    let target: DropTarget | null = null;

    const place = (x: number, y: number) => {
      ghost.style.left = x + 'px';
      ghost.style.top = y + 'px';
    };

    const resolve = (x: number, y: number): DropTarget | null => {
      const under = document.elementFromPoint(x, y);
      const day = under?.closest?.(DAY_SELECTOR) as HTMLElement | null;
      if (!day || !under) return null;
      const dayId = day.getAttribute('data-drop-day');
      if (!dayId) return null;

      const rows = Array.from(day.querySelectorAll<HTMLElement>(ROW_SELECTOR + '[data-drag-kind="' + payload.kind + '"]'));
      const rowEl = under.closest?.(ROW_SELECTOR) as HTMLElement | null;
      const hit = rowEl && rowEl.getAttribute('data-drag-kind') === payload.kind ? rowEl : null;
      if (hit) {
        const r = hit.getBoundingClientRect();
        const id = hit.getAttribute('data-drag-id');
        if (y < r.top + r.height / 2) {
          hit.classList.add('drop-before');
          return { dayId, beforeId: id };
        }
        hit.classList.add('drop-after');
        const idx = rows.indexOf(hit);
        return { dayId, beforeId: rows[idx + 1]?.getAttribute('data-drag-id') ?? null };
      }

      // Указатель в дне, но не на строке своего вида: вставка в конец списка вида.
      if (rows.length === 0) {
        day.classList.add('is-over');
        return { dayId, beforeId: null };
      }
      rows[rows.length - 1].classList.add('drop-after');
      return { dayId, beforeId: null };
    };

    const onMove = (ev: PointerEvent) => {
      place(ev.clientX, ev.clientY);
      clearMarks();
      target = resolve(ev.clientX, ev.clientY);
    };

    const finish = (dropped: boolean) => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onCancel);
      document.removeEventListener('keydown', onKey);
      ghost.remove();
      document.body.classList.remove('is-dragging');
      row?.classList.remove('is-dragging');
      clearMarks();
      // Жест был (даже отменённый) — следующий click от браузера не должен открывать блюдо.
      armClickSuppression();
      const t = target;
      target = null;
      if (dropped && t) onDropRef.current(payload, t);
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') finish(false); };

    place(e.clientX, e.clientY);
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
    document.addEventListener('keydown', onKey);
  }, []);

  return { start };
}
