import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import { pushOverlay, popOverlay, isTopOverlay, type OverlayEntry } from '../utils/overlayStack';
import { trapTab } from '../utils/focusTrap';

/**
 * FIX (модалки «уезжают вниз»): раньше .modal-overlay рендерился внутри
 * <main className="... overflow-auto"> в Layout. У элемента с overflow:auto
 * создаётся собственный scroll-контейнер, и position:fixed внутри него
 * позиционируется не по окну браузера, а по этому контейнеру. На длинных
 * страницах (каталог блюд, продукты) контейнер растягивается на всю высоту
 * контента, и центрированная модалка оказывалась посередине прокрутки —
 * визуально «внизу». Решение: портал в document.body + overflow-y:auto на
 * оверлее, чтобы высокая модалка скроллилась сама, а не уезжала за экран.
 */

/**
 * Fix-7 (п.1): пока открыта модалка, фон НЕ скроллится. Счётчик — на случай
 * вложенных оверлеев (ConfirmDialog поверх модалки состава): body разблокируется,
 * только когда закроется последний. paddingRight компенсирует исчезнувший
 * скроллбар, чтобы контент не «прыгал» вбок.
 */
let lockCount = 0;
let prevOverflow = '';
let prevPaddingRight = '';

export function lockBodyScroll(): void {
  if (lockCount === 0) {
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    prevOverflow = document.body.style.overflow;
    prevPaddingRight = document.body.style.paddingRight;
    document.body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) document.body.style.paddingRight = `${scrollbarWidth}px`;
  }
  lockCount += 1;
}

export function unlockBodyScroll(): void {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) {
    document.body.style.overflow = prevOverflow;
    document.body.style.paddingRight = prevPaddingRight;
  }
}

/** Количество активных блокировок — для тестов. */
export function bodyScrollLockCount(): number {
  return lockCount;
}

/**
 * C2 (#2): «В „Состав приёма" на мобилке ввод названия продукта перекрывается
 * экранной клавиатурой. Нужно, чтобы форма поднималась (касается всех модалок)».
 *
 * CSS-единица `dvh` в mobile WebView не учитывает открытую экранную клавиатуру
 * (она не меняет layout-вьюпорт, только visualViewport). Поэтому при фокусе
 * поля внутри модалки высота листа оставалась «на весь экран», а его низ уходил
 * под клавиатуру. Здесь пишем реальную высоту видимой части в CSS-переменную
 * `--modal-vvh`, которую использует `.modal-wrap` resp. `.modal-sheet`.
 *
 * Реализация через `visualViewport.height` + `resize`/`scroll`: поддержано в
 * Chrome/WebView и iOS Safari 13+; если API нет — переменная не ставится и
 * поведение остаётся прежним (dvh).
 */
const MODAL_VVH_VAR = '--modal-vvh';
let vvhListeners = 0;

function syncModalViewportHeight(): void {
  const vv = window.visualViewport;
  // height в CSS-пикселях видимой части; округляем, чтобы не дёргать layout зря.
  const h = vv ? Math.round(vv.height) : window.innerHeight;
  if (h > 0) document.documentElement.style.setProperty(MODAL_VVH_VAR, `${h}px`);
}

function connectModalViewportHeight(): void {
  vvhListeners += 1;
  if (vvhListeners > 1) return;
  syncModalViewportHeight();
  window.visualViewport?.addEventListener('resize', syncModalViewportHeight);
  window.visualViewport?.addEventListener('scroll', syncModalViewportHeight);
  window.addEventListener('orientationchange', syncModalViewportHeight);
}

function disconnectModalViewportHeight(): void {
  vvhListeners = Math.max(0, vvhListeners - 1);
  if (vvhListeners > 0) return;
  window.visualViewport?.removeEventListener('resize', syncModalViewportHeight);
  window.visualViewport?.removeEventListener('scroll', syncModalViewportHeight);
  window.removeEventListener('orientationchange', syncModalViewportHeight);
  document.documentElement.style.removeProperty(MODAL_VVH_VAR);
}

export default function Modal({
  children,
  onClose,
}: {
  children: React.ReactNode;
  /** Вызывается при клике по затемнённому фону и по Escape. */
  onClose?: () => void;
}) {
  /** Обёртка .modal-wrap — корень фокус-ловушки и держатель max-height/overflow. */
  const wrapRef = useRef<HTMLDivElement>(null);
  // UX-осмотр 31.10 (п.14): Esc закрывает только ВЕРХНИЙ оверлей — стек общий
  // с <BottomSheet> (utils/overlayStack). Без него одно нажатие закрывало всю
  // стопку: ConfirmDialog поверх модалки состава обнулял и несохранённый состав.
  useEffect(() => {
    const entry: OverlayEntry = pushOverlay();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !isTopOverlay(entry)) return;
      onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      popOverlay(entry);
    };
  }, [onClose]);

  // KB-29 + п.14: фокус заходит в лист и возвращается на триггер.
  // restoreTo фиксируем в ref при первом рендере (до autoFocus внутри модалки),
  // иначе cleanup может вернуть фокус не туда, если activeElement уже изменился.
  const restoreToRef = useRef<HTMLElement | null>(null);
  const restoreCapturedRef = useRef(false);
  if (!restoreCapturedRef.current) {
    restoreToRef.current = document.activeElement as HTMLElement | null;
    restoreCapturedRef.current = true;
  }
  useEffect(() => {
    const sheet = wrapRef.current?.firstElementChild as HTMLElement | null;
    const active = document.activeElement;
    if (sheet && !(active && active !== document.body && sheet.contains(active))) {
      if (!sheet.hasAttribute('tabindex')) sheet.setAttribute('tabindex', '-1');
      sheet.focus({ preventScroll: true });
    }
    return () => {
      const restoreTo = restoreToRef.current;
      if (restoreTo && restoreTo.isConnected) {
        restoreTo.focus({ preventScroll: true });
      }
    };
  }, []);

  // Fix-7 (п.1): блокировка скролла фона на всё время жизни оверлея
  useEffect(() => {
    lockBodyScroll();
    return unlockBodyScroll;
  }, []);

  // C2 (#2): держим --modal-vvh в актуальном состоянии, пока открыта модалка
  useEffect(() => {
    connectModalViewportHeight();
    return disconnectModalViewportHeight;
  }, []);

  return createPortal(
    <div
      className="modal-overlay overlay"
      data-testid="modal-overlay"
      onClick={onClose}
      onKeyDown={(e) => trapTab(e, wrapRef.current)}
    >
      {/* Клик по самой карточке не должен закрывать окно (прежнее поведение).
          Подзадача 4 (plans/done/2026-10-29-ui-nowrap-and-mobile.md): обёртка
          .modal-wrap держит ограничение высоты по dvh — лист модалки
          скроллится ВНУТРИ и целиком влезает в экран телефона, а оверлей
          больше не скроллится (overflow-y:auto убран: он и был причиной
          «модалка не по центру, а где-то сбоку/снизу»). */}
      <div ref={wrapRef} className="modal-wrap" onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>,
    document.body,
  );
}
