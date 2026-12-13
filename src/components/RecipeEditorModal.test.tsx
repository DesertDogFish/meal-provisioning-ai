/// <reference types="vitest/globals" />
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { api } from '../api/client';

import RecipeEditorModal from './RecipeEditorModal';
import { ToastProvider } from './ToastProvider';

/**
 * k2479: редактор блюда после переноса макета.
 *
 * Форма теперь одна на две ветки: веб (модалка 1040, две колонки) и
 * мобильный (полноэкранный вид). Ветку выбирает matchMedia, поэтому тест
 * всегда объявляет её явно: happy-dom по умолчанию отдаёт matches=true.
 */

const products = [
  { id: 'p1', name: 'Гречка', unit: 'KG', kcalPer100g: 313, pieceWeightG: null },
  { id: 'p2', name: 'Тушенка говяжья 325 г', unit: 'PCS', kcalPer100g: 215, pieceWeightG: 325 },
];

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
  getRecipes: vi.fn(),
  humanize: (n: number, u: string) => `${n} ${u}`,
  formatMoney: (v: number) => String(v),
  UNIT_LABELS: { KG: 'кг', L: 'л', PCS: 'шт', PACK: 'уп' },
}));

/** matchMedia-заглушка: ветка редактора зависит от ширины. */
function mediaMatch(matches: boolean) {
  return (query: string) => ({
    matches,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }) as unknown as MediaQueryList;
}

const renderEditor = (recipe: any = null, props: Record<string, unknown> = {}) =>
  render(
    <ToastProvider>
      <RecipeEditorModal
        recipe={recipe}
        categories={[{ id: 1, name: 'Супы' }, { id: 2, name: 'Каши' }]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        {...props}
      />
    </ToastProvider>,
  );

/** Добавляет строку состава через постоянное поле поиска (как в макете). */
async function addIngredient(query = 'греч', productName = /Гречка/, amount = '100') {
  await waitFor(() => expect(screen.queryByText(/Загрузка продуктов/)).toBeNull());
  const input = screen.getByLabelText('Найти и добавить продукт');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: query } });
  fireEvent.mouseDown(screen.getByRole('option', { name: productName }));
  fireEvent.change(screen.getByLabelText('Количество'), { target: { value: amount } });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('matchMedia', mediaMatch(false)); // по умолчанию веб-ветка
  (api.get as any).mockResolvedValue({ content: products, totalElements: products.length });
  (api.post as any).mockResolvedValue({ id: 'r99' });
  (api.put as any).mockResolvedValue({ id: 'r1' });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('RecipeEditorModal — создание (веб)', () => {
  it('рендерит форму в двух колонках и превью ккал после выбора продукта', async () => {
    renderEditor();
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/admin/products', { params: { size: '1000' } }));
    expect(screen.getByLabelText('Название')).toBeTruthy();
    expect(screen.getByText('Состав')).toBeTruthy();
    expect(screen.getByText('на 1 порцию')).toBeTruthy();
    expect(document.querySelector('#recipe-editor .re-col--info')).toBeTruthy();
    expect(document.querySelector('#recipe-editor .re-col--content')).toBeTruthy();

    await addIngredient();
    // 100 г гречки при 313 ккал/100 г = 313 ккал на 1 порцию
    expect(screen.getByText(/313 ккал\/порция/)).toBeTruthy();
  });

  it('сохраняет payload контракта RecipeRequest', async () => {
    renderEditor();
    await waitFor(() => expect(api.get).toHaveBeenCalled());

    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Тестовое блюдо' } });
    fireEvent.click(screen.getByRole('button', { name: 'Обед' }));
    await addIngredient();

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить блюдо' }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/admin/recipes',
        expect.objectContaining({
          name: 'Тестовое блюдо',
          mealType: 'LUNCH',
          cookMinutes: 0,
          baseServings: 1,
          ingredients: [{ ingredientId: 'p1', amount: 0.1 }],
        }),
      ),
    );
  });

  it('валидация: пустое имя и пустой состав блокируют сохранение', async () => {
    renderEditor();
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить блюдо' }));
    expect(await screen.findByText(/Укажите название блюда/)).toBeTruthy();
    expect(screen.getByText(/Добавьте хотя бы один ингредиент/)).toBeTruthy();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('поиск фильтрует продукты без учёта регистра', async () => {
    renderEditor();
    await waitFor(() => expect(screen.queryByText(/Загрузка продуктов/)).toBeNull());
    const input = screen.getByLabelText('Найти и добавить продукт');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'ГРЕЧ' } });
    expect(screen.getByRole('option', { name: /Гречка/ })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /Тушенка/ })).toBeNull();
  });

  it('строку состава можно удалить', async () => {
    renderEditor();
    await addIngredient();
    expect(screen.getAllByLabelText('Удалить строку').length).toBe(1);
    fireEvent.click(screen.getAllByLabelText('Удалить строку')[0]);
    expect(screen.queryAllByLabelText('Удалить строку').length).toBe(0);
  });

  it('счётчики состава, шагов и сводка пересчитываются', async () => {
    renderEditor();
    await addIngredient();
    fireEvent.change(screen.getByTestId('recipe-instructions-input'), {
      target: { value: 'Промыть крупу.\n\nВарить 20 минут.\n' },
    });
    // в сводке подвала: 1 позиция, 0 мин, 1 порция (число и слово в разных узлах)
    const sum = document.querySelector('.re-sum') as HTMLElement;
    expect(sum.textContent).toContain('1 позиция');
    expect(sum.textContent).toContain('0 мин');
    expect(sum.textContent).toContain('1 порция');
    // счётчик шагов считает только непустые строки
    expect(screen.getByText('2 шага')).toBeTruthy();
  });
});

describe('RecipeEditorModal — редактирование', () => {
  const recipe = {
    id: 'r1',
    name: 'Уха из рыбных консервов',
    mealType: 'LUNCH',
    category: 'Супы',
    cookMinutes: 25,
    baseServings: 1,
    ingredients: [{ ingredientId: 'p1', amount: 0.05, ingredient: { name: 'Гречка', unit: 'KG' } }],
  };

  it('предзаполняет форму и состав из рецепта', async () => {
    renderEditor(recipe);
    await screen.findByDisplayValue('Гречка');
    expect((screen.getByLabelText('Название') as HTMLInputElement).value).toBe('Уха из рыбных консервов');
    await waitFor(() =>
      expect((screen.getByLabelText('Количество') as HTMLInputElement).value).toBe('50'),
    );
    expect((screen.getByLabelText('Продукт') as HTMLInputElement).value).toBe('Гречка');
  });

  it('сохраняет через PUT /admin/recipes/{id}', async () => {
    renderEditor(recipe);
    await screen.findByDisplayValue('Гречка');
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Уха по-новому' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }));
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        '/admin/recipes/r1',
        expect.objectContaining({ name: 'Уха по-новому', ingredients: [{ ingredientId: 'p1', amount: 0.05 }] }),
      ),
    );
  });
});

describe('RecipeEditorModal — категория (k837: справочник + categoryId)', () => {
  it('категория выбирается из дропдауна и уходит как categoryId', async () => {
    renderEditor({ id: 'r1', name: 'Плов', mealType: 'LUNCH', baseServings: 1, ingredients: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Категория' }));
    fireEvent.click(screen.getByRole('option', { name: 'Каши' }));
    expect(screen.getByRole('button', { name: 'Категория' }).textContent).toContain('Каши');
    await addIngredient();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith(
      '/admin/recipes/r1',
      expect.objectContaining({ categoryId: 2, category: 'Каши' }),
    ));
  });

  it('legacy-рецепт без id предвыбирает категорию по имени', async () => {
    renderEditor({ id: 'r1', name: 'Уха', mealType: 'LUNCH', category: 'Супы', baseServings: 1, ingredients: [] });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Категория' }).textContent).toContain('Супы'),
    );
  });

  it('Esc закрывает дропдаун категории', async () => {
    renderEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Категория' }));
    expect(screen.getByRole('listbox', { name: 'Категории блюда' })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Категория' }), { key: 'Escape' });
    expect(screen.queryByRole('listbox', { name: 'Категории блюда' })).toBeNull();
  });
});

describe('RecipeEditorModal — создание продукта из формы', () => {
  it('админ: неизвестный продукт создаётся (check-name → POST) и выбирается в строке', async () => {
    (api.get as any).mockImplementation((url: string) => {
      if (String(url).startsWith('/product-categories')) return Promise.resolve([{ id: '7', name: 'Разное' }]);
      if (String(url).startsWith('/admin/products/check-name')) return Promise.resolve({ duplicate: false });
      if (String(url).startsWith('/admin/products')) return Promise.resolve({ content: products, totalElements: products.length });
      return Promise.resolve(null);
    });
    (api.post as any).mockResolvedValue({ id: 'p77' });
    renderEditor(null, { isAdmin: true });
    await waitFor(() => expect(api.get).toHaveBeenCalled());

    const input = screen.getByLabelText('Найти и добавить продукт');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Кускус волшебный' } });

    fireEvent.click(await screen.findByTestId('recipe-create-product'));
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/admin/products', {
      name: 'Кускус волшебный', unit: 'PCS', categoryId: 7,
    }));
    await waitFor(() => expect((screen.getByLabelText('Продукт') as HTMLInputElement).value).toBe('Кускус волшебный'));
    expect(screen.queryByTestId('recipe-create-product')).toBeNull();

    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Кускус-тест' } });
    fireEvent.change(screen.getByLabelText('Количество'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить блюдо' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/admin/recipes', expect.objectContaining({
      ingredients: [expect.objectContaining({ ingredientId: 'p77' })],
    })));
  });

  it('не-админ: подсказка «продукты добавляет админ» вместо кнопки создания', async () => {
    renderEditor();
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    const input = screen.getByLabelText('Найти и добавить продукт');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Кускус волшебный' } });
    expect(await screen.findByText(/Новые продукты добавляет администратор/)).toBeTruthy();
    expect(screen.queryByTestId('recipe-create-product')).toBeNull();
  });
});

describe('RecipeEditorModal — степперы и мобильная ветка', () => {
  it('степперы: ±1, минимумы 0 минут и 1 порция', async () => {
    renderEditor();
    const minutes = screen.getByLabelText('Готовка, мин') as HTMLInputElement;
    const servings = screen.getByLabelText('Порций') as HTMLInputElement;
    fireEvent.click(screen.getByRole('button', { name: 'Больше минут' }));
    expect(minutes.value).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Меньше минут' }));
    fireEvent.click(screen.getByRole('button', { name: 'Меньше минут' }));
    expect(minutes.value).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: 'Меньше порций' }));
    expect(servings.value).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Больше порций' }));
    expect(servings.value).toBe('2');
  });

  it('мобильная ветка: полноэкранный вид с «‹» и одной кнопкой сохранения', async () => {
    vi.stubGlobal('matchMedia', mediaMatch(true));
    renderEditor();
    expect(document.querySelector('[data-recipe-editor]')).toBeTruthy();
    expect(document.querySelector('#recipe-editor')).toBeNull();
    expect(screen.getByLabelText('Назад')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Отмена' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Сохранить блюдо' })).toBeTruthy();
    expect(screen.getByLabelText('Название')).toBeTruthy();
  });
});

describe('RecipeEditorModal — успех и ошибка сохранения', () => {
  it('успех: форма закрывается и просит обновить список', async () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    renderEditor(null, { onClose, onSaved });
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Новое блюдо' } });
    await addIngredient();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить блюдо' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('ошибка: деталь от сервера показана, форма не закрывается', async () => {
    const onClose = vi.fn();
    vi.mocked(api.post).mockRejectedValue({ error: { detail: 'Блюдо с таким названием уже есть' } });
    renderEditor(null, { onClose });
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Дубль' } });
    await addIngredient();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить блюдо' }));
    expect(await screen.findByText('Блюдо с таким названием уже есть')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.querySelector('#recipe-editor')).toBeTruthy();
  });
});
