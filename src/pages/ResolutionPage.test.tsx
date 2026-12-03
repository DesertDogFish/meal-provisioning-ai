/// <reference types="vitest/globals" />
/**
 * Задача recipe-ingredient-resolution, подзадача 5.
 *
 * Приёмка: 4 действия карточки; после «применить» строка уходит из списка,
 * а в рецептах появляется продукт. Плюс метрика «решено N из M» — понятная
 * цель для владельца.
 */
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const getResolutionReport = vi.fn();
const runResolution = vi.fn();
const applyResolution = vi.fn();
const apiGet = vi.fn();

// ВАЖНО: showError/showSuccess должны быть СТАБИЛЬНЫМИ ссылками — иначе effect
// загрузки перезапускается бесконечно (этот баг уже ловился в RecipeCookPage).
vi.mock('../components/ToastProvider', () => {
  const noop = () => {};
  return { useToast: () => ({ showError: noop, showSuccess: noop }) };
});

vi.mock('../api/resolution', () => ({
  getResolutionReport: (...a: unknown[]) => getResolutionReport(...a),
  runResolution: (...a: unknown[]) => runResolution(...a),
  applyResolution: (...a: unknown[]) => applyResolution(...a),
}));

vi.mock('../api/client', () => ({
  api: { get: (...a: unknown[]) => apiGet(...a) },
}));

import ResolutionPage from './ResolutionPage';

const item = (over: Record<string, unknown> = {}) => ({
  nameNorm: 'молоко',
  displayName: 'Молоко',
  occurrences: [{ recipeId: 'r1', recipeName: 'Каша', raw: 'Молоко', amount: 0.2 }],
  usageCount: 1,
  status: 'UNRESOLVED',
  suggestedIngredientId: null,
  suggestedIngredientName: null,
  suggestedUnit: null,
  suggestedAmount: null,
  confidence: 0,
  vagueness: 'NONE',
  ...over,
});

function report(items: unknown[]) {
  const resolved = items.filter((i) => (i as { status: string }).status === 'RESOLVED').length;
  return {
    summary: {
      total: items.length,
      resolved,
      suggested: 0,
      unresolved: items.length - resolved,
      percentResolved: Math.round((resolved * 100) / Math.max(1, items.length)),
    },
    items,
  };
}

const PRODUCTS = { content: [{ id: 'p1', name: 'Молоко', unit: 'L' }] };

beforeEach(() => {
  getResolutionReport.mockReset();
  runResolution.mockReset();
  applyResolution.mockReset();
  apiGet.mockReset();
  apiGet.mockResolvedValue(PRODUCTS);
});

afterEach(() => cleanup());

describe('ResolutionPage — экран «Разобрать»', () => {
  it('показывает метрику «решено N из M»', async () => {
    getResolutionReport.mockResolvedValue(report([
      item({ nameNorm: 'молоко', status: 'RESOLVED', suggestedIngredientName: 'Молоко' }),
      item({ nameNorm: 'трюфель', displayName: 'Трюфель' }),
      item({ nameNorm: 'соль', displayName: 'Соль' }),
    ]));
    render(<ResolutionPage />);

    await waitFor(() => expect(screen.getByTestId('resolution-percent')).toBeTruthy());
    expect(screen.getByTestId('resolution-percent').textContent).toBe('33%');
    expect(screen.getByTestId('resolution-summary').textContent).toContain('1 из 3');
  });

  it('по умолчанию показывает только требующие решения', async () => {
    getResolutionReport.mockResolvedValue(report([
      item({ nameNorm: 'молоко', status: 'RESOLVED', suggestedIngredientName: 'Молоко' }),
      item({ nameNorm: 'трюфель', displayName: 'Трюфель' }),
    ]));
    render(<ResolutionPage />);

    await waitFor(() => expect(screen.getByTestId('resolution-list')).toBeTruthy());
    expect(screen.getByTestId('resolution-card-трюфель')).toBeTruthy();
    expect(screen.queryByTestId('resolution-card-молоко')).toBeNull();
  });

  it('кнопка «Все» показывает и сопоставленные', async () => {
    getResolutionReport.mockResolvedValue(report([
      item({ nameNorm: 'молоко', status: 'RESOLVED', suggestedIngredientName: 'Молоко' }),
      item({ nameNorm: 'трюфель', displayName: 'Трюфель' }),
    ]));
    render(<ResolutionPage />);
    await waitFor(() => expect(screen.getByTestId('resolution-filter-all')).toBeTruthy());
    fireEvent.click(screen.getByTestId('resolution-filter-all'));

    expect(screen.getByTestId('resolution-card-молоко')).toBeTruthy();
    expect(screen.getByTestId('resolution-card-трюфель')).toBeTruthy();
  });

  it('показывает количество рецептов у названия (группировка)', async () => {
    getResolutionReport.mockResolvedValue(report([
      item({
        nameNorm: 'молоко',
        usageCount: 3,
        occurrences: [
          { recipeId: 'r1', recipeName: 'Каша', raw: 'Молоко', amount: 0.2 },
          { recipeId: 'r2', recipeName: 'Суп', raw: 'Молоко', amount: 0.5 },
          { recipeId: 'r3', recipeName: 'Омлет', raw: 'Молоко', amount: 0.1 },
        ],
      }),
    ]));
    render(<ResolutionPage />);

    await waitFor(() => expect(screen.getByTestId('resolution-usage')).toBeTruthy());
    expect(screen.getByTestId('resolution-usage').textContent).toContain('3 рецепта');
  });

  it('действие «выбрать продукт»: поиск и применение, карточка уходит', async () => {
    let current = report([item({ nameNorm: 'молоко' })]);
    getResolutionReport.mockImplementation(async () => current);
    applyResolution.mockImplementation(async () => {
      // после применения отчёт уже без этой строки — как на бэкенде
      current = report([item({ nameNorm: 'молоко', status: 'RESOLVED', suggestedIngredientName: 'Молоко' })]);
    });

    render(<ResolutionPage />);
    await waitFor(() => expect(screen.getByTestId('resolution-pick')).toBeTruthy());

    fireEvent.click(screen.getByTestId('resolution-pick'));
    const search = screen.getByTestId('resolution-search');
    fireEvent.change(search, { target: { value: 'мол' } });
    fireEvent.click(screen.getByTestId('resolution-option-p1'));

    await waitFor(() => expect(applyResolution).toHaveBeenCalledWith('Молоко', 'молоко', 'p1'));
    // строка ушла из «требуют решения»
    await waitFor(() => expect(screen.queryByTestId('resolution-card-молоко')).toBeNull());
  });

  it('действие «по вкусу» убирает карточку из рабочего списка', async () => {
    getResolutionReport.mockResolvedValue(report([
      item({ nameNorm: 'соль', displayName: 'Соль' }),
      item({ nameNorm: 'трюфель', displayName: 'Трюфель' }),
    ]));
    render(<ResolutionPage />);
    await waitFor(() => expect(screen.getByTestId('resolution-card-соль')).toBeTruthy());

    const card = screen.getByTestId('resolution-card-соль');
    fireEvent.click(card.querySelector('[data-testid="resolution-ignore"]')!);

    await waitFor(() => expect(screen.queryByTestId('resolution-card-соль')).toBeNull());
    expect(screen.getByTestId('resolution-card-трюфель')).toBeTruthy();
  });

  it('действие «отложить» оставляет карточку', async () => {
    getResolutionReport.mockResolvedValue(report([item({ nameNorm: 'трюфель', displayName: 'Трюфель' })]));
    render(<ResolutionPage />);
    await waitFor(() => expect(screen.getByTestId('resolution-card-трюфель')).toBeTruthy());

    fireEvent.click(screen.getByTestId('resolution-skip'));
    expect(screen.getByTestId('resolution-card-трюфель')).toBeTruthy();
  });

  it('пустой список — честное «всё разобрано»', async () => {
    getResolutionReport.mockResolvedValue(report([]));
    render(<ResolutionPage />);
    await waitFor(() => expect(screen.getByTestId('resolution-empty')).toBeTruthy());
  });

  it('«Разобрать заново» перезапускает прогон', async () => {
    getResolutionReport.mockResolvedValue(report([item({ nameNorm: 'молоко' })]));
    runResolution.mockResolvedValue(report([item({ nameNorm: 'молоко' })]));
    render(<ResolutionPage />);
    await waitFor(() => expect(screen.getByTestId('resolution-run')).toBeTruthy());

    fireEvent.click(screen.getByTestId('resolution-run'));
    await waitFor(() => expect(runResolution).toHaveBeenCalledWith(true));
  });
});
