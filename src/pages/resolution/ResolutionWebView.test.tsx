/// <reference types="vitest/globals" />
/**
 * k2457: четыре состояния веб-«Разбора» и состав вкладок.
 *
 * Живой дефект до правки: ошибка загрузки на веб-виде терялась, и экран
 * показывал «Всё разобрано», хотя отчёт не пришёл. Держим это тестом.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ResolutionItem } from '../../types/resolution';

import type { useResolutionPage } from './useResolutionPage';
import ResolutionWebView from './ResolutionWebView';

type Vm = ReturnType<typeof useResolutionPage>;

const item: ResolutionItem = {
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
  similar: [],
};

const vm = (over: Record<string, unknown> = {}): Vm => ({
  loading: false,
  busy: false,
  error: null,
  tab: 'waiting',
  setTab: vi.fn(),
  counts: { active: 1, toTaste: 0, deferred: 0, resolved: 0, autoLinked: 0, auto: 0, waiting: 1, rejected: 0, linked: 0 },
  items: [],
  allItems: [],
  products: [],
  categories: [],
  createFor: null,
  setCreateFor: vi.fn(),
  runAgain: vi.fn(),
  reload: vi.fn(),
  handlePick: vi.fn(),
  handleConfirm: vi.fn(),
  handleReject: vi.fn(),
  handleUndoReject: vi.fn(),
  handleToggleDefer: vi.fn(),
  decisionSets: { REJECTED: new Set(), DEFERRED: new Set(), TASTE: new Set() },
  ...over,
}) as unknown as Vm;

afterEach(cleanup);

describe('k2457: веб-«Разбор»', () => {
  it('ошибка загрузки показывается с повтором, а не «всё разобрано»', () => {
    const reload = vi.fn();
    render(<ResolutionWebView vm={vm({ error: 'Сеть недоступна', items: [], reload })} />);
    expect(screen.getByTestId('screen-error')).toBeTruthy();
    expect(screen.getByText('Сеть недоступна')).toBeTruthy();
    expect(screen.queryByTestId('resolution-empty')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('пустое состояние объясняет, что разбирать нечего', () => {
    render(<ResolutionWebView vm={vm()} />);
    expect(screen.getByTestId('resolution-empty')).toBeTruthy();
    expect(screen.queryByTestId('screen-error')).toBeNull();
  });

  it('успех: список строк сгруппирован по блюду', () => {
    render(<ResolutionWebView vm={vm({ items: [item] })} />);
    expect(screen.getByTestId('resolution-dish-r1')).toBeTruthy();
    expect(screen.getByText('Каша гречневая')).toBeTruthy();
  });

  it('на вебе четыре вкладки, «По вкусу» больше нет', () => {
    render(<ResolutionWebView vm={vm()} />);
    expect(screen.getByTestId('resolution-filter-auto')).toBeTruthy();
    expect(screen.getByTestId('resolution-filter-waiting')).toBeTruthy();
    expect(screen.getByTestId('resolution-filter-rejected')).toBeTruthy();
    expect(screen.getByTestId('resolution-filter-linked')).toBeTruthy();
    expect(screen.queryByTestId('resolution-filter-taste')).toBeNull();
    expect(screen.queryByTestId('resolution-filter-deferred')).toBeNull();
  });
});
