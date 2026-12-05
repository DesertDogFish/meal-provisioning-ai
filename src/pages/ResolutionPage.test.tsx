/// <reference types="vitest/globals" />
/**
 * Экран «Разобрать» (/resolution).
 *
 * Приёмка (решения оркестратора от 05.12.2026):
 *  1. точное совпадение применяется АВТОМАТИЧЕСКИ — без нажатия «связать»;
 *  2. похожее связывается ТОЛЬКО кнопкой «Связать с …»;
 *  3. «Отложить» убирает карточку из активного списка и возвращает её
 *     из вкладки «Отложенные»;
 *  4. пустое состояние рендерится осмысленным экраном, а не белой страницей;
 *  5. «по вкусу» — отдельный статус и отдельная вкладка.
 */
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const getResolutionReport = vi.fn();
const runResolution = vi.fn();
const applyResolution = vi.fn();
const apiGet = vi.fn();

// ВАЖНО: showError/showSuccess/showInfo должны быть СТАБИЛЬНЫМИ ссылками — иначе
// effect загрузки перезапускается бесконечно (этот баг уже ловился в RecipeCookPage).
vi.mock('../components/ToastProvider', () => {
  const noop = () => {};
  return { useToast: () => ({ showError: noop, showSuccess: noop, showInfo: noop }) };
});

vi.mock('../api/resolution', () => ({
  getResolutionReport: (...a: unknown[]) => getResolutionReport(...a),
  runResolution: (...a: unknown[]) => runResolution(...a),
  applyResolution: (...a: unknown[]) => applyResolution(...a),
  readDeferred: () => {
    try {
      const raw = localStorage.getItem('provision.resolution.deferred');
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed as string[] : []);
    } catch {
      return new Set<string>();
    }
  },
  writeDeferred: (keys: Set<string>) => {
    if (keys.size === 0) localStorage.removeItem('provision.resolution.deferred');
    else localStorage.setItem('provision.resolution.deferred', JSON.stringify([...keys]));
  },
}));

vi.mock('../api/client', () => ({
  api: { get: (...a: unknown[]) => apiGet(...a) },
}));

import ResolutionPage from './ResolutionPage';

const item = (over: Record<string, unknown> = {}) => ({
  nameNorm: 'молоко',
  displayName: 'Молоко',
  variants: ['Молоко'],
  occurrences: [{ recipeId: 'r1', recipeName: 'Каша', raw: 'Молоко', amount: 200, unit: 'г', mealCount: 1 }],
  usageCount: 1,
  status: 'UNRESOLVED',
  suggestedIngredientId: null,
  suggestedIngredientName: null,
  suggestedUnit: null,
  suggestedAmount: null,
  confidence: 0,
  vagueness: 'NONE',
  similar: [],
  ...over,
});

function report(items: unknown[]) {
  const resolved = items.filter((i) => (i as { status: string }).status === 'RESOLVED').length;
  const suggested = items.filter((i) => (i as { status: string }).status === 'SUGGESTED').length;
  const unresolved = items.length - resolved - suggested;
  return {
    summary: {
      total: items.length,
      resolved,
      suggested,
      unresolved,
      percentResolved: Math.round((resolved * 100) / Math.max(1, items.length)),
    },
    items,
  };
}

const PRODUCTS = {
  content: [
    { id: 'p1', name: 'Молоко', unit: 'L' },
    { id: 'p2', name: 'Молоко 3,2%', unit: 'L' },
  ],
};

beforeEach(() => {
  localStorage.clear();
  getResolutionReport.mockReset();
  runResolution.mockReset();
  applyResolution.mockReset();
  apiGet.mockReset();
  apiGet.mockResolvedValue(PRODUCTS);
});

afterEach(() => cleanup());

describe('ResolutionPage — разбор названий', () => {
  it('точное совпадение связано автоматически и не висит задачей', async () => {
    // Сервер сам применил точное совпадение (RESOLVED) — на экране её в
    // «Требуют решения» нет, и НИКАКОГО applyResolution не вызывалось.
    getResolutionReport.mockResolvedValue(report([
      item({ nameNorm: 'молоко', displayName: 'Молоко', status: 'RESOLVED', suggestedIngredientId: 'p1', suggestedIngredientName: 'Молоко', confidence: 1 }),
      item({ nameNorm: 'трюфель', displayName: 'Трюфель' }),
    ]));
    render(<ResolutionPage />);

    await waitFor(() => expect(screen.getByTestId('resolution-list')).toBeTruthy());
    // задача — только незнакомое название
    expect(screen.queryByTestId('resolution-card-молоко')).toBeNull();
    expect(screen.getByTestId('resolution-card-трюфель')).toBeTruthy();
    // и ничего не применили «за человека»
    expect(applyResolution).not.toHaveBeenCalled();
    // счётчик «Связано» видит автопривязку
    expect(screen.getByTestId('resolution-count-linked').textContent).toBe('1');
  });

  it('похожее НЕ связывается само, а только по кнопке «Связать с …»', async () => {
    let current = report([
      item({
        nameNorm: 'молоко',
        displayName: 'Молоко',
        status: 'SUGGESTED',
        confidence: 0.86,
        similar: [
          { id: 'p2', name: 'Молоко 3,2%', unit: 'L', confidence: 0.86, grams: null },
          { id: null, name: 'Молоко', unit: null, confidence: 0, grams: null, isNew: true },
        ],
      }),
    ]);
    getResolutionReport.mockImplementation(async () => current);
    applyResolution.mockImplementation(async () => {
      current = report([
        item({ nameNorm: 'молоко', displayName: 'Молоко', status: 'RESOLVED', suggestedIngredientId: 'p2', suggestedIngredientName: 'Молоко 3,2%', confidence: 1 }),
      ]);
    });

    render(<ResolutionPage />);
    await waitFor(() => expect(screen.getByTestId('resolution-card-молоко')).toBeTruthy());

    // блок похожих есть, но до клика ничего не применилось
    const similar = screen.getByTestId('resolution-similar');
    expect(within(similar).getByText('Молоко 3,2%')).toBeTruthy();
    expect(applyResolution).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('resolution-link-p2'));

    await waitFor(() =>
      expect(applyResolution).toHaveBeenCalledWith('Молоко', 'молоко', 'p2'),
    );
    expect(applyResolution).toHaveBeenCalledTimes(1);
  });

  it('«Отложить» убирает карточку из активных и возвращает её из «Отложенных»', async () => {
    getResolutionReport.mockResolvedValue(report([
      item({ nameNorm: 'соль', displayName: 'Соль' }),
      item({ nameNorm: 'трюфель', displayName: 'Трюфель' }),
    ]));
    render(<ResolutionPage />);
    await waitFor(() => expect(screen.getByTestId('resolution-card-соль')).toBeTruthy());

    fireEvent.click(within(screen.getByTestId('resolution-card-соль')).getByTestId('resolution-skip'));

    // из активного списка ушла
    await waitFor(() => expect(screen.queryByTestId('resolution-card-соль')).toBeNull());
    expect(screen.getByTestId('resolution-card-трюфель')).toBeTruthy();
    // и попала в счётчик отложенных
    expect(screen.getByTestId('resolution-count-deferred').textContent).toBe('1');

    // вкладка «Отложенные» — там она есть, кнопка «Вернуть»
    fireEvent.click(screen.getByTestId('resolution-filter-deferred'));
    await waitFor(() => expect(screen.getByTestId('resolution-card-соль')).toBeTruthy());
    const card = screen.getByTestId('resolution-card-соль');
    expect(within(card).getByTestId('resolution-deferred-badge')).toBeTruthy();

    fireEvent.click(within(card).getByTestId('resolution-skip'));

    // вернулось в активные
    fireEvent.click(screen.getByTestId('resolution-filter-active'));
    await waitFor(() => expect(screen.getByTestId('resolution-card-соль')).toBeTruthy());
    expect(screen.queryByTestId('resolution-deferred-badge')).toBeNull();
  });

  it('«по вкусу» — отдельный статус и отдельная вкладка', async () => {
    getResolutionReport.mockResolvedValue(report([
      item({ nameNorm: 'соль', displayName: 'Соль' }),
      item({ nameNorm: 'трюфель', displayName: 'Трюфель' }),
    ]));
    render(<ResolutionPage />);
    await waitFor(() => expect(screen.getByTestId('resolution-card-соль')).toBeTruthy());

    fireEvent.click(within(screen.getByTestId('resolution-card-соль')).getByTestId('resolution-ignore'));

    // ушла из активных, попала в «По вкусу»
    await waitFor(() => expect(screen.queryByTestId('resolution-card-соль')).toBeNull());
    expect(screen.getByTestId('resolution-count-taste').textContent).toBe('1');

    fireEvent.click(screen.getByTestId('resolution-filter-taste'));
    await waitFor(() => expect(screen.getByTestId('resolution-card-соль')).toBeTruthy());
    expect(within(screen.getByTestId('resolution-card-соль')).getByTestId('resolution-taste-badge')).toBeTruthy();

    // вернуть в работу
    fireEvent.click(within(screen.getByTestId('resolution-card-соль')).getByTestId('resolution-ignore'));
    fireEvent.click(screen.getByTestId('resolution-filter-active'));
    await waitFor(() => expect(screen.getByTestId('resolution-card-соль')).toBeTruthy());
  });

  it('пустое состояние — осмысленный экран с «Проверить снова»', async () => {
    getResolutionReport.mockResolvedValue(report([]));
    runResolution.mockResolvedValue(report([]));
    render(<ResolutionPage />);

    await waitFor(() => expect(screen.getByTestId('resolution-empty')).toBeTruthy());
    const empty = screen.getByTestId('resolution-empty');
    // объясняет, что это за место
    expect(empty.textContent).toContain('Разбирать нечего');
    expect(empty.textContent).toContain('сведены к продуктам');
    // и что делать дальше
    const rerun = screen.getByTestId('resolution-empty-rerun');
    fireEvent.click(rerun);
    await waitFor(() => expect(runResolution).toHaveBeenCalledWith(true));
  });

  it('карточка показывает число блюд, примеры написаний и граммы', async () => {
    getResolutionReport.mockResolvedValue(report([
      item({
        nameNorm: 'крупа гречневая',
        displayName: 'Крупа гречневая',
        usageCount: 3,
        variants: ['Крупа гречневая', 'гречка ядрица', 'крупа гречн.'],
        occurrences: [
          { recipeId: 'r1', recipeName: 'Каша', raw: 'Крупа гречневая', amount: 150, unit: 'г', mealCount: 2 },
          { recipeId: 'r2', recipeName: 'Гречка', raw: 'гречка ядрица', amount: 150, unit: 'г', mealCount: 1 },
          { recipeId: 'r3', recipeName: 'Суп', raw: 'крупа гречн.', amount: 100, unit: 'г', mealCount: 1 },
        ],
      }),
    ]));
    render(<ResolutionPage />);

    await waitFor(() => expect(screen.getByTestId('resolution-card-крупа гречневая')).toBeTruthy());
    const card = screen.getByTestId('resolution-card-крупа гречневая');
    expect(within(card).getByTestId('resolution-usage-count').textContent).toBe('в 3 блюдах');
    // 3 примера исходных написаний
    expect(within(card).getAllByRole('listitem').filter((li) => li.className === 'resolution-chip')).toHaveLength(3);
    // (150 × 2) + 150 + 100 = 550 г
    expect(within(card).getByTestId('resolution-usage-grams').textContent).toContain('550');
    // подсказка о судьбе данных
    expect(within(card).getByTestId('resolution-hint').textContent).toContain('граммы');
  });

  it('«Проверить снова» перезапускает прогон', async () => {
    getResolutionReport.mockResolvedValue(report([item({ nameNorm: 'молоко' })]));
    runResolution.mockResolvedValue(report([item({ nameNorm: 'молоко' })]));
    render(<ResolutionPage />);
    await waitFor(() => expect(screen.getByTestId('resolution-run')).toBeTruthy());

    fireEvent.click(screen.getByTestId('resolution-run'));
    await waitFor(() => expect(runResolution).toHaveBeenCalledWith(true));
  });
});
