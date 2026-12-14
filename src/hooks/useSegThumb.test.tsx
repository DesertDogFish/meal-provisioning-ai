/**
 * k2932: бегунок навигации похода (этапы и подменю «Итога»).
 *
 * happy-dom не считает геометрию (offsetWidth = 0), поэтому размеры подменяются
 * на data-атрибуты: тест проверяет логику хука (бегунок отрендерен и скрыт от
 * скринридера, is-live после монтирования, is-wrapped снимает is-live), а не
 * реальную раскладку. Визуальная часть — скриншоты/паритет.
 */
import { useRef } from 'react';
import { act, render } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { useSegThumb } from './useSegThumb';

const proto = HTMLElement.prototype;
const saved = {
  offsetWidth: Object.getOwnPropertyDescriptor(proto, 'offsetWidth'),
  offsetLeft: Object.getOwnPropertyDescriptor(proto, 'offsetLeft'),
  offsetTop: Object.getOwnPropertyDescriptor(proto, 'offsetTop'),
};

function mockMetric(name: 'offsetWidth' | 'offsetLeft' | 'offsetTop', attr: string): void {
  Object.defineProperty(proto, name, {
    configurable: true,
    get(this: HTMLElement) { return Number(this.getAttribute(attr) ?? 0); },
  });
}

beforeAll(() => {
  mockMetric('offsetWidth', 'data-mock-width');
  mockMetric('offsetLeft', 'data-mock-left');
  mockMetric('offsetTop', 'data-mock-top');
});

afterAll(() => {
  for (const [name, descriptor] of Object.entries(saved)) {
    if (descriptor) Object.defineProperty(proto, name, descriptor);
    else delete (proto as unknown as Record<string, unknown>)[name];
  }
});

function StagesNav({ active }: { active: string }) {
  const ref = useRef<HTMLElement>(null);
  useSegThumb(ref, active);
  return (
    <nav className="stages" ref={ref} data-mock-width="300">
      <span className="seg-thumb" aria-hidden="true" />
      <button type="button" role="tab" aria-selected={active === 'menu'} data-mock-width="60" data-mock-left="4">Меню</button>
      <button type="button" role="tab" aria-selected={active === 'shop'} data-mock-width="70" data-mock-left="68">Магазин</button>
    </nav>
  );
}

describe('useSegThumb', () => {
  it('ставит бегунок под активный пункт и прячет при переносе строк', () => {
    const { container, rerender } = render(<StagesNav active="menu" />);
    const nav = container.querySelector('nav') as HTMLElement;
    const thumb = nav.querySelector('.seg-thumb') as HTMLElement;

    expect(thumb.getAttribute('aria-hidden')).toBe('true');
    expect(nav.classList.contains('is-live')).toBe(true);
    expect(thumb.style.width).toBe('60px');
    expect(thumb.style.transform).toBe('translateX(4px)');
    // первая установка возвращает переход обратно (не остаётся 'none')
    expect(thumb.style.transition).toBe('');

    rerender(<StagesNav active="shop" />);
    expect(nav.classList.contains('is-live')).toBe(true);
    expect(thumb.style.width).toBe('70px');
    expect(thumb.style.transform).toBe('translateX(68px)');

    // перенос строк: вторая кнопка уехала на другую строку → обычная заливка
    nav.querySelectorAll('button')[1].setAttribute('data-mock-top', '52');
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(nav.classList.contains('is-wrapped')).toBe(true);
    expect(nav.classList.contains('is-live')).toBe(false);
  });
});
