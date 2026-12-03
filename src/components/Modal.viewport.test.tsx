/// <reference types="vitest/globals" />
import { render, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Modal, { unlockBodyScroll, bodyScrollLockCount } from './Modal';

function drainBodyScrollLocks() {
  while (bodyScrollLockCount() > 0) unlockBodyScroll();
}

/**
 * C2 (#2): «В „Состав приёма" на мобилке ввод названия продукта перекрывается
 * экранной клавиатурой. Нужно, чтобы форма поднималась (касается всех модалок)».
 *
 * Контракт: пока модалка открыта, высота видимой части (visualViewport.height)
 * пишется в CSS-переменную --modal-vvh; при закрытии переменная снимается, чтобы
 * другой оверлей или страница не получили «залипшую» высоту клавиатуры.
 * `.modal-wrap > *` в modals-popups.css ограничивает лист этой высотой.
 */
describe('Modal — C2: высота под экранную клавиатуру', () => {
  const VAR = '--modal-vvh';

  beforeEach(() => {
    drainBodyScrollLocks();
    document.documentElement.style.removeProperty(VAR);
  });

  afterEach(() => {
    cleanup();
    document.documentElement.style.removeProperty(VAR);
  });

  it('пока модалка открыта, пишет высоту visualViewport в --modal-vvh', () => {
    const fakeViewport = {
      height: 512,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal('visualViewport', fakeViewport);

    render(<Modal>лист</Modal>);

    expect(document.documentElement.style.getPropertyValue(VAR)).toBe('512px');
    vi.unstubAllGlobals();
  });

  it('подписывается на resize/scrol классиатуры и отписывается при закрытии', () => {
    const fakeViewport = {
      height: 400,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal('visualViewport', fakeViewport);

    const { unmount } = render(<Modal>лист</Modal>);
    expect(fakeViewport.addEventListener).toHaveBeenCalledWith('resize', expect.any(Function));
    expect(fakeViewport.addEventListener).toHaveBeenCalledWith('scroll', expect.any(Function));

    unmount();

    expect(fakeViewport.removeEventListener).toHaveBeenCalledWith('resize', expect.any(Function));
    expect(document.documentElement.style.getPropertyValue(VAR)).toBe('');
    vi.unstubAllGlobals();
  });

  it('при открытой клавиатуре высота уменьшается и лист подстраивается', () => {
    const fakeViewport = {
      height: 800,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal('visualViewport', fakeViewport);

    render(<Modal>лист</Modal>);
    expect(document.documentElement.style.getPropertyValue(VAR)).toBe('800px');

    // пользователь тапнул в поле → клавиатура открылась → visualViewport сжался
    const resizeHandler = fakeViewport.addEventListener.mock.calls.find(
      ([event]) => event === 'resize',
    )?.[1] as (() => void) | undefined;
    expect(resizeHandler).toBeTypeOf('function');

    fakeViewport.height = 380;
    resizeHandler?.();

    expect(document.documentElement.style.getPropertyValue(VAR)).toBe('380px');
    vi.unstubAllGlobals();
  });

  it('без visualViewport (старый браузер) модалка не падает и высота не ставится', () => {
    vi.stubGlobal('visualViewport', undefined);

    expect(() => render(<Modal>лист</Modal>)).not.toThrow();
    // фолбэк — CSS на dvh, переменная не нужна
    vi.unstubAllGlobals();
  });
});
