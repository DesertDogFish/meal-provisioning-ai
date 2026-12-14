import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * k2932: бегунок сегментированной навигации (этапы похода, подменю «Итога»).
 *
 * Заливка активного пункта рисуется отдельным слоем `span.seg-thumb` и едет за
 * кнопкой (transform/width), вместо мгновенного переключения фона. Класс
 * `is-live` только включает видимость бегунка; сам переход живёт в CSS.
 *
 * Первая установка (и появление скрытого контейнера) ставится без анимации,
 * иначе при открытии экрана бегунок «приезжает» из нуля. Для этого не нужен
 * requestAnimationFrame: на скрытой вкладке он не срабатывает и бегунок остался
 * бы невидимым.
 *
 * @param navRef контейнер навигации (в нём должен быть `span.seg-thumb`)
 * @param activeKey ключ активного пункта: меняется — пересчитываем позицию
 */
export function useSegThumb(navRef: RefObject<HTMLElement | null>, activeKey: string): void {
  // какой бегунок уже получил геометрию: его следующий пересчёт анимируется,
  // а первый (или после скрытого контейнера) ставится мгновенно.
  const placedRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const thumb = nav.querySelector<HTMLElement>('.seg-thumb');
    if (!thumb) return;

    const place = (instant: boolean): void => {
      // Скрытый контейнер (этап/вкладка не показан) не имеет геометрии:
      // ничего не пишем, позицию поставит ResizeObserver, когда он появится.
      if (nav.offsetWidth === 0) return;
      const active = nav.querySelector<HTMLElement>('button[aria-selected="true"]');
      if (!active) return;
      const wrapped = Array.from(nav.querySelectorAll<HTMLElement>('button'))
        .some((b) => b.offsetTop !== active.offsetTop);
      nav.classList.toggle('is-wrapped', wrapped);
      if (wrapped) {
        nav.classList.remove('is-live');
        return;
      }
      if (instant) thumb.style.transition = 'none';
      thumb.style.width = `${active.offsetWidth}px`;
      thumb.style.transform = `translateX(${active.offsetLeft}px)`;
      if (instant) {
        // Принудительный reflow: размеры применяются до включения перехода.
        void thumb.offsetWidth;
        thumb.style.transition = '';
        nav.classList.add('is-live');
      }
      placedRef.current = thumb;
    };

    place(placedRef.current !== thumb);

    const onResize = (): void => place(false);
    window.addEventListener('resize', onResize);
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(onResize);
      observer.observe(nav);
    }
    return () => {
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
    };
  }, [navRef, activeKey]);
}
