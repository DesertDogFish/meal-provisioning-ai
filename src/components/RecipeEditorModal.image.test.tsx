/// <reference types="vitest/globals" />
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { api } from '../api/client';

import RecipeEditorModal from './RecipeEditorModal';
import { ToastProvider } from './ToastProvider';

/**
 * k1693 (шаг 7): ссылка на картинку — поле ТОЛЬКО админа (ADR 17).
 * Бэкенд не-админу на imageUrl отвечает 403, поэтому поле не рендерится
 * и не уходит в payload: иначе обычная правка блюда падала бы красным тостом.
 */

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
  getRecipes: vi.fn(),
  humanize: (n: number, u: string) => `${n} ${u}`,
  formatMoney: (v: number) => String(v),
  UNIT_LABELS: { KG: 'кг', L: 'л', PCS: 'шт', PACK: 'уп' },
}));

const products = [{ id: 'p1', name: 'Гречка', unit: 'KG', kcalPer100g: 313, pieceWeightG: null }];

const recipe = {
  id: 'r1',
  name: 'Уха из рыбных консервов',
  mealType: 'LUNCH',
  category: 'Супы',
  cookMinutes: 25,
  baseServings: 1,
  ingredients: [{ ingredientId: 'p1', amount: 0.05, ingredient: { name: 'Гречка', unit: 'KG' } }],
};

const renderEditor = (props: Record<string, unknown> = {}, current: Record<string, unknown> | null = recipe) =>
  render(
    <ToastProvider>
      <RecipeEditorModal
        recipe={current as never}
        categories={[{ id: 1, name: 'Супы' }, { id: 2, name: 'Каши' }]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        {...props}
      />
    </ToastProvider>,
  );

function mediaMatch(matches: boolean) {
  return (query: string) => ({
    matches, media: query, onchange: null,
    addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  }) as unknown as MediaQueryList;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('matchMedia', mediaMatch(false));
  vi.mocked(api.get).mockResolvedValue({ content: products, totalElements: products.length } as never);
  vi.mocked(api.post).mockResolvedValue({ id: 'r99' } as never);
  vi.mocked(api.put).mockResolvedValue({ id: 'r1' } as never);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('RecipeEditorModal — картинка только админу (k1693)', () => {
  it('админ видит поле ссылки и подсказку про формат и лимит', async () => {
    renderEditor({ isAdmin: true });
    await screen.findByDisplayValue('Гречка');
    expect(screen.getByTestId('recipe-image-admin')).toBeTruthy();
    expect(screen.getByLabelText('Ссылка на картинку')).toBeTruthy();
    expect(screen.getByTestId('recipe-image-hint').textContent).toMatch(/5 МБ/);
    expect(screen.getByTestId('recipe-image-hint').textContent).toMatch(/SVG/);
  });

  it('не-админ поля не видит', async () => {
    renderEditor({ isAdmin: false });
    await screen.findByDisplayValue('Гречка');
    expect(screen.queryByTestId('recipe-image-admin')).toBeNull();
    expect(screen.queryByLabelText('Ссылка на картинку')).toBeNull();
  });

  it('не-админ не отправляет imageUrl (undefined = «поле не прислано»)', async () => {
    renderEditor({ isAdmin: false });
    await screen.findByDisplayValue('Гречка');
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }));
    await waitFor(() => expect(api.put).toHaveBeenCalled());
    const body = vi.mocked(api.put).mock.calls[0][1] as Record<string, unknown>;
    expect(body).toHaveProperty('imageUrl');
    expect(body.imageUrl).toBeUndefined();
  });

  it('админ: при сохранении уходит введённая ссылка', async () => {
    renderEditor({ isAdmin: true });
    await screen.findByDisplayValue('Гречка');
    fireEvent.change(screen.getByLabelText('Ссылка на картинку'), { target: { value: 'https://cdn.example.com/a.png' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith(
      '/admin/recipes/r1',
      expect.objectContaining({ imageUrl: 'https://cdn.example.com/a.png' }),
    ));
  });

  it('админ: пустое поле — явный сброс картинки (пустая строка, не null)', async () => {
    renderEditor({ isAdmin: true }, { ...recipe, imageUrl: 'https://cdn.example.com/old.png', imageAssetId: 4 });
    await screen.findByDisplayValue('Гречка');
    fireEvent.change(screen.getByLabelText('Ссылка на картинку'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith(
      '/admin/recipes/r1',
      expect.objectContaining({ imageUrl: '' }),
    ));
  });

  it('битая ссылка — вежливая ошибка в форме, запроса нет', async () => {
    renderEditor({ isAdmin: true });
    await screen.findByDisplayValue('Гречка');
    fireEvent.change(screen.getByLabelText('Ссылка на картинку'), { target: { value: 'ftp://cdn/a.png' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }));
    await screen.findByText(/должна начинаться с http/);
    expect(api.put).not.toHaveBeenCalled();
  });

  it('админ: у блюда с картинкой в БД превью берётся из ассета', async () => {
    renderEditor({ isAdmin: true }, { ...recipe, imageUrl: 'https://cdn.example.com/a.png', imageAssetId: 8 });
    await screen.findByDisplayValue('Гречка');
    expect(screen.getByTestId('recipe-image')).toHaveAttribute('src', '/api/v1/media/8');
  });
});
