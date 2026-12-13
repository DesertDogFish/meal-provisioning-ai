/// <reference types="vitest/globals" />
/**
 * k2447 BUG-1/BUG-2: подтверждение авто-предложения на экране «Разбор».
 *
 * Живой баг: «Подтвердить» на AUTO_LINKED ничего не делает. Причина в клиенте:
 * после apply экран просто перечитывает отчёт, а сервер ручную связь в отчёт
 * ещё не подмешал (MANUAL-маппинг не читается прогоном) — карточка возвращается
 * в том же статусе AUTO_LINKED. Поэтому здесь отчёт после подтверждения
 * НАМЕРЕННО старый: экран обязан показать решение сразу, из ответа apply.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ResolutionItem, ResolutionReport } from '../../types/resolution';

const { apply, getReport, toast } = vi.hoisted(() => ({
  apply: vi.fn(),
  getReport: vi.fn(),
  toast: { showError: vi.fn(), showSuccess: vi.fn(), showInfo: vi.fn() },
}));

vi.mock('../../api/resolution', () => ({
  applyResolution: (...args: unknown[]) => apply(...args),
  deleteResolutionDecision: vi.fn(async () => {}),
  getAllProducts: vi.fn(async () => [
    { id: 44, name: 'Тушенка говяжья 325 г', unit: 'PCS' },
  ]),
  getProductCategories: vi.fn(async () => []),
  getResolutionDecisions: vi.fn(async () => []),
  getResolutionReport: (...args: unknown[]) => getReport(...args),
  putResolutionDecision: vi.fn(async () => {}),
  runResolution: vi.fn(),
}));

vi.mock('../../db/resolutionDecisions', () => ({
  dropDecisionRow: vi.fn(async () => {}),
  markDecisionSynced: vi.fn(async () => {}),
  mergeServerDecisions: vi.fn(async () => {}),
  migrateLegacyDecisionKeys: vi.fn(async () => {}),
  pendingDecisions: vi.fn(async () => []),
  purgeLegacyTasteDecisions: vi.fn(async () => 0),
  readLocalDecisions: vi.fn(async () => ({
    REJECTED: new Set<string>(), DEFERRED: new Set<string>(),
  })),
  saveLocalDecision: vi.fn(async () => {}),
  tombstoneLocalDecision: vi.fn(async () => {}),
}));

vi.mock('../../components/ToastProvider', () => ({ useToast: () => toast }));

import { useResolutionPage } from './useResolutionPage';

const autoItem: ResolutionItem = {
  nameNorm: 'тушенка говяжья',
  displayName: 'Тушенка говяжья 325 г',
  variants: ['Тушенка говяжья 325 г'],
  occurrences: [{
    recipeId: 'r1', recipeName: 'Азу по-походному', raw: 'Тушенка говяжья 325 г',
    amount: 0.5, unit: 'кг', mealCount: 1,
  }],
  usageCount: 3,
  status: 'AUTO_LINKED',
  suggestedIngredientId: '44',
  suggestedIngredientName: 'Тушенка говяжья 325 г',
  suggestedUnit: 'PCS',
  suggestedAmount: 0.5,
  confidence: 0.98,
  vagueness: 'NONE',
  similar: [],
};

const linkedItem: ResolutionItem = {
  ...autoItem,
  nameNorm: 'соль',
  displayName: 'Соль',
  status: 'RESOLVED',
  suggestedIngredientId: '7',
  suggestedIngredientName: 'Соль',
  suggestedUnit: 'KG',
  confidence: 1,
};

const reportOf = (items: ResolutionItem[]): ResolutionReport => ({
  summary: { total: items.length, resolved: 0, suggested: 1, unresolved: 0, percentResolved: 0 },
  items,
});

beforeEach(() => {
  apply.mockResolvedValue(undefined);
  getReport.mockResolvedValue(reportOf([autoItem]));
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('k2447 BUG-1: «Подтвердить» на авто-предложении', () => {
  it('переводит AUTO_LINKED в RESOLVED, даже когда сервер отдаёт ещё старый отчёт', async () => {
    const { result } = renderHook(() => useResolutionPage());
    await waitFor(() => expect(result.current.allItems).toHaveLength(1));
    expect(result.current.allItems[0].status).toBe('AUTO_LINKED');

    await act(async () => {
      result.current.handleConfirm(result.current.allItems[0]);
    });

    // apply вызван с продуктом предложения
    expect(apply).toHaveBeenCalledWith('Тушенка говяжья 325 г', 'тушенка говяжья', '44');
    // а карточка уже связана, хотя getReport вернул тот же AUTO_LINKED
    await waitFor(() => expect(result.current.allItems[0].status).toBe('RESOLVED'));
    expect(result.current.allItems[0].suggestedIngredientName).toBe('Тушенка говяжья 325 г');
    expect(toast.showSuccess).toHaveBeenCalled();
  });

  it('без продукта в предложении подтверждение не зовёт apply и честно говорит почему', async () => {
    getReport.mockResolvedValue(reportOf([{
      ...autoItem, suggestedIngredientId: null, suggestedIngredientName: null,
    }]));
    const { result } = renderHook(() => useResolutionPage());
    await waitFor(() => expect(result.current.allItems).toHaveLength(1));

    await act(async () => {
      result.current.handleConfirm(result.current.allItems[0]);
    });

    expect(apply).not.toHaveBeenCalled();
    expect(toast.showError).toHaveBeenCalledWith('У предложения нет продукта для связи');
  });
});

describe('k2447 BUG-2: подтверждённое видно в «Связано»', () => {
  it('после confirm запись появляется во вкладке «Связано» и стоит первой (новое сверху)', async () => {
    getReport.mockResolvedValue(reportOf([linkedItem, autoItem]));
    const { result } = renderHook(() => useResolutionPage());
    await waitFor(() => expect(result.current.allItems).toHaveLength(2));

    act(() => result.current.setTab('linked'));
    expect(result.current.items.map((i) => i.nameNorm)).toEqual(['соль']);

    await act(async () => {
      result.current.handleConfirm(result.current.allItems.find((i) => i.nameNorm === 'тушенка говяжья')!);
    });

    await waitFor(() =>
      expect(result.current.items.map((i) => i.nameNorm)).toEqual(['тушенка говяжья', 'соль']),
    );
  });

  it('после confirm запись уходит из «Предложено автоматически» и появляется в «Связано»', async () => {
    const { result } = renderHook(() => useResolutionPage());
    await waitFor(() => expect(result.current.allItems).toHaveLength(1));
    act(() => result.current.setTab('auto'));
    expect(result.current.items.map((i) => i.nameNorm)).toEqual(['тушенка говяжья']);

    await act(async () => {
      result.current.handleConfirm(result.current.allItems[0]);
    });

    await waitFor(() => expect(result.current.items).toEqual([]));
    act(() => result.current.setTab('linked'));
    await waitFor(() => expect(result.current.items.map((i) => i.nameNorm)).toEqual(['тушенка говяжья']));
  });
});
