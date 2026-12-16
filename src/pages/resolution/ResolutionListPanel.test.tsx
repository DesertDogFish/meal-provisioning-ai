/// <reference types="vitest/globals" />
/**
 * k2457: «Разбор» как пачка блюд.
 *
 * Держим решение владельца, которое не видит гейт паритета: карточка — блюдо,
 * внутри продукты; у строки ОДНА главная кнопка, остальное в меню; «по вкусу»
 * показывается как 0 и не выключает строку из работы.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ResolutionItem } from '../../types/resolution';

import ResolutionListPanel, { type ResolutionListActions } from './ResolutionListPanel';

const base: ResolutionItem = {
  nameNorm: 'крупа гречневая',
  displayName: 'Крупа гречневая',
  variants: ['Крупа гречневая'],
  occurrences: [{ recipeId: 'r1', recipeName: 'Каша гречневая', raw: 'Крупа гречневая', amount: 150, unit: 'г' }],
  usageCount: 2,
  status: 'SUGGESTED',
  suggestedIngredientId: null,
  suggestedIngredientName: null,
  suggestedUnit: null,
  suggestedAmount: null,
  confidence: 0.8,
  vagueness: 'NONE',
  similar: [{ id: 'p1', name: 'Пшено', unit: 'KG', confidence: 0.8, grams: null, isNew: false }],
};

const actions = (over: Partial<ResolutionListActions> = {}): ResolutionListActions => ({
  onPick: vi.fn(),
  onCreate: vi.fn(),
  onConfirm: vi.fn(),
  onReject: vi.fn(),
  onUndoReject: vi.fn(),
  onToggleDefer: vi.fn(),
  isDeferred: () => false,
  onOpenLink: vi.fn(),
  ...over,
});

afterEach(cleanup);

describe('k2457: пачка блюд', () => {
  it('группирует продукты по блюду-источнику', () => {
    const sup: ResolutionItem = {
      ...base,
      nameNorm: 'соль',
      displayName: 'Соль',
      occurrences: [{ recipeId: 'r2', recipeName: 'Суп', raw: 'Соль', amount: 5, unit: 'г' }],
    };
    render(<ResolutionListPanel items={[base, sup]} {...actions()} />);
    expect(screen.getByTestId('resolution-dish-r1')).toBeTruthy();
    expect(screen.getByTestId('resolution-dish-r2')).toBeTruthy();
    expect(screen.getByText('Каша гречневая')).toBeTruthy();
    expect(screen.getByText('Суп')).toBeTruthy();
    expect(screen.getByText('150 г')).toBeTruthy();
  });

  it('одно название из двух блюд показывается один раз с пометкой «в 2 блюдах»', () => {
    const shared: ResolutionItem = {
      ...base,
      occurrences: [
        { recipeId: 'r1', recipeName: 'Каша гречневая', raw: 'Крупа гречневая', amount: 150, unit: 'г' },
        { recipeId: 'r2', recipeName: 'Суп', raw: 'Крупа гречневая', amount: 30, unit: 'г' },
      ],
    };
    render(<ResolutionListPanel items={[shared]} {...actions()} />);
    expect(screen.getByTestId('resolution-dish-r1')).toBeTruthy();
    expect(screen.queryByTestId('resolution-dish-r2')).toBeNull();
    expect(screen.getByText('150 г · 30 г · в 2 блюдах: «Суп»')).toBeTruthy();
  });

  it('у строки одна главная кнопка, второстепенные действия в меню', () => {
    const onOpenLink = vi.fn();
    render(<ResolutionListPanel items={[base]} {...actions({ onOpenLink })} />);
    expect(screen.getByTestId('resolution-primary-крупа гречневая')).toBeTruthy();
    expect(screen.queryByText('Создать продукт')).toBeNull();
    fireEvent.click(screen.getByTestId('resolution-menu-крупа гречневая'));
    expect(screen.getByText('Создать продукт')).toBeTruthy();
    expect(screen.getByText('Отложить')).toBeTruthy();
    expect(screen.getByText('Связать с «Пшено»')).toBeTruthy();
  });

  it('главная «Связать» открывает поиск продукта', () => {
    const onOpenLink = vi.fn();
    render(<ResolutionListPanel items={[base]} {...actions({ onOpenLink })} />);
    fireEvent.click(screen.getByTestId('resolution-primary-крупа гречневая'));
    expect(onOpenLink).toHaveBeenCalledWith(expect.objectContaining({ nameNorm: 'крупа гречневая' }));
  });

  it('k2484: «по вкусу» — количество 0, строка остаётся рабочей (не отдельное состояние)', () => {
    const zero: ResolutionItem = {
      ...base,
      occurrences: [{ recipeId: 'r1', recipeName: 'Каша гречневая', raw: 'Приправа по вкусу', amount: 0, unit: null }],
    };
    render(<ResolutionListPanel items={[zero]} {...actions()} />);
    expect(screen.getByText('0')).toBeTruthy();
    expect(screen.getByTestId('resolution-primary-крупа гречневая')).toBeTruthy();
  });

  it('AUTO_LINKED: главная кнопка «Подтвердить» зовёт onConfirm', () => {
    const onConfirm = vi.fn();
    const auto: ResolutionItem = {
      ...base,
      status: 'AUTO_LINKED',
      suggestedIngredientId: 'p1',
      suggestedIngredientName: 'Гречка',
      confidence: 0.97,
    };
    render(<ResolutionListPanel items={[auto]} {...actions({ onConfirm })} />);
    fireEvent.click(screen.getByTestId('resolution-primary-крупа гречневая'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('режим done: .res-when рисуется только у строки с decidedAt', () => {
    const withTime: ResolutionItem = {
      ...base,
      status: 'RESOLVED',
      suggestedIngredientName: 'Гречка',
      decidedAt: '2026-12-16T09:02:00',
    };
    const withoutTime: ResolutionItem = {
      ...base,
      nameNorm: 'соль',
      displayName: 'Соль',
      status: 'RESOLVED',
      decidedAt: null,
    };
    render(<ResolutionListPanel items={[withTime, withoutTime]} mode="done" {...actions()} />);
    const when = document.querySelectorAll('.res-when');
    expect(when).toHaveLength(1);
    expect(when[0].textContent).toMatch(/09:02$/);
  });

  it('режим done: итог строкой и «Вернуть» у отклонённого, меню нет', () => {
    const rejected: ResolutionItem = { ...base, status: 'REJECTED' };
    render(<ResolutionListPanel items={[rejected]} mode="done" {...actions()} />);
    expect(screen.getByText('отклонено')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Вернуть' })).toBeTruthy();
    expect(screen.queryByTestId('resolution-menu-крупа гречневая')).toBeNull();
  });
});
