/**
 * k581 (05.12.2026): пометка у плана офлайн-снимка — «план с сервера, может
 * быть устаревшим». Проверка на уровне DOM (вью), а не только хука: пометка
 * должна стоять рядом с числом плана в строке итогов.
 */
import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
  getMealComposition: vi.fn(),
  putMealComposition: vi.fn(),
  humanize: (n: number, u: string) => `${n} ${u}`,
  packHint: () => null,
  humanizeWeight: (g: number) => `${g} г`,
}));

import { api, getMealComposition } from '../api/client';
import type { CompositionResponse } from '../api/client';

import { rememberComposition } from './mealCompositionOffline';
import MealCompositionModal from './MealCompositionModal';
import { ToastProvider } from './ToastProvider';

const COMPOSITION: CompositionResponse = {
  mealId: 'm1', dayDate: '2026-12-05', mealType: 'LUNCH', people: 4, baseServings: 2,
  recipeId: 'rec1', recipeName: 'Каша гречневая',
  items: [{
    ingredientId: '1', name: 'Гречка', unit: 'KG', packSize: null, pieceWeightG: null,
    kcalPer100g: 350, baseAmountPerServing: 0.2, derivedAmount: 0.4,
    effectiveAmount: 0.4, state: 'RECIPE', ratio: null, substitutedFrom: null, kcalTotal: 1400,
  }],
  substitutions: [],
  totals: { kcal: 1400, weightGrams: 400, plannedCost: 100 },
};

const renderModal = () => render(
  <ToastProvider>
    <MealCompositionModal tripId="t581" mealId="m1" isAdmin onClose={() => {}} />
  </ToastProvider>,
);

describe('k581 — пометка «план с сервера» у офлайн-снимка', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.removeItem('trip-detail-cache-v1:t581');
    vi.mocked(api.get).mockImplementation((async () => []) as never);
  });

  it('сервер не ответил → у «план» стоит пометка «может быть устаревшим»', async () => {
    // состав открывался раньше при связи — в памяти есть снимок
    await rememberComposition('t581', 'm1', COMPOSITION);
    vi.mocked(getMealComposition).mockRejectedValue(new TypeError('Failed to fetch'));
    renderModal();

    const stale = await screen.findByTestId('composition-plan-stale');
    expect(stale.textContent).toContain('может быть устаревшим');
    const totals = screen.getByTestId('composition-totals');
    expect(totals.textContent).toContain('план');
    expect(totals.contains(stale)).toBe(true);
  });

  it('ответ сервера → пометки нет (план серверный и свежий)', async () => {
    vi.mocked(getMealComposition).mockResolvedValue(JSON.parse(JSON.stringify(COMPOSITION)) as never);
    renderModal();

    await screen.findByText('Гречка');
    await waitFor(() => expect(screen.queryByTestId('composition-plan-stale')).toBeNull());
    expect(screen.getByTestId('composition-totals')!.textContent).not.toContain('устаревшим');
  });
});
