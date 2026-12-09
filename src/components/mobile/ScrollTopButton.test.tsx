/**
 * Критичный тест фичи: мобильная кнопка «наверх» появляется только после
 * 420px, у неё точная разметка макета, кликт вызывает smooth-скролл наверх.
 */
/// <reference types="vitest/globals" />
import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import ScrollTopButton from './ScrollTopButton';

const setScrollY = (y: number) => {
  Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: y });
};

afterEach(() => {
  vi.restoreAllMocks();
  setScrollY(0);
});

describe('ScrollTopButton — кнопка «наверх» мобильного похода', () => {
  it('скрыта вверху страницы и несёт aria-label и иконку из макета', () => {
    setScrollY(0);
    render(<ScrollTopButton />);
    const btn = screen.getByTestId('scroll-top-btn');
    expect(btn.tagName).toBe('BUTTON');
    expect(btn.className).toContain('scroll-top-btn');
    expect(btn.className).not.toContain('is-on');
    expect(btn.getAttribute('aria-label')).toBe('Вернуться наверх страницы');
    const svg = btn.querySelector('svg');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg?.getAttribute('width')).toBe('18');
    expect(svg?.getAttribute('height')).toBe('18');
    expect(btn.querySelector('path')?.getAttribute('d')).toBe('M12 19V5M5 12l7-7 7 7');
  });

  it('показывается после 420px и снова скрывается при прокрутке наверх', () => {
    setScrollY(0);
    render(<ScrollTopButton />);
    const btn = screen.getByTestId('scroll-top-btn');
    setScrollY(420);
    fireEvent.scroll(window);
    expect(btn.className).not.toContain('is-on');
    setScrollY(421);
    fireEvent.scroll(window);
    expect(btn.className).toContain('is-on');
    setScrollY(100);
    fireEvent.scroll(window);
    expect(btn.className).not.toContain('is-on');
  });

  it('кликт прокручивает страницу наверх плавно', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    setScrollY(900);
    render(<ScrollTopButton />);
    const btn = screen.getByTestId('scroll-top-btn');
    expect(btn.className).toContain('is-on');
    fireEvent.click(btn);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });
});
