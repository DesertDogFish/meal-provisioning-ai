/// <reference types="vitest/globals" />
/**
 * Задача recipe-instructions-ui (tasks/recipe-instructions-ui.md), подзадача 6.
 *
 * Редактор блюда: описание и текст рецепта ОДНИМ блоком (не таблица шагов —
 * решение владельца 03.12.2026). Проверяем то, что реально ломается:
 * многострочный текст переживает сохранение, а пустое поле уходит как null
 * (иначе UI покажет пустой блок вместо заглушки «Рецепт не заполнен»).
 */
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const createRecipe = vi.fn();
const updateRecipe = vi.fn();

vi.mock('../api/client', () => ({
  createRecipe: (...a: unknown[]) => createRecipe(...a),
  updateRecipe: (...a: unknown[]) => updateRecipe(...a),
  // Редактор грузит продукты через `api.get('/admin/products')` — отдаём
  // постраничную форму, как реальный бэкенд ({content,...}).
  api: {
    get: vi.fn(async () => ({
      content: [{ id: 'p1', name: 'Гречка', unit: 'KG', unitLabel: 'кг', category: 'Зерновые' }],
      totalElements: 1,
    })),
    post: (...a: unknown[]) => createRecipe(...a),
    put: (...a: unknown[]) => updateRecipe(...a),
    del: vi.fn(),
    onSessionLost: vi.fn(() => () => {}),
  },
  humanize: (n: number, u: string) => `${n} ${u}`,
  formatMoney: (v: number) => String(v),
  UNIT_LABELS: { KG: 'кг', L: 'л', PCS: 'шт', PACK: 'уп' },
}));

vi.mock('../components/ToastProvider', () => ({
  useToast: () => ({ showError: vi.fn(), showSuccess: vi.fn() }),
}));

vi.mock('../hooks/useProductCategories', () => ({
  useProductCategories: () => [],
}));

import RecipeEditorModal from './RecipeEditorModal';

const MULTILINE = '1. Промыть крупу.\n2. Залить водой.\n3. Варить 20 минут.';

function renderNew() {
  return render(
    <RecipeEditorModal
      recipe={null}
      categories={[]}
      onClose={() => {}}
      onSaved={() => {}}
    />,
  );
}

function fillRequired() {
  fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Гречка' } });
}

/**
 * Добавляет строку состава с реальным продуктом. Без этого `handleSave`
 * упирается в валидацию «в блюде должен быть хотя бы один продукт» и
 * до сохранения не доходит.
 *
 * Паттерн повторяет рабочий тест RecipeEditorModal.test.tsx: подсказка
 * выбирается по `mouseDown` (у кнопки нет onClick — только onMouseDown),
 * а фокус ставится явно, иначе список не открывается.
 */
async function addIngredientRow() {
  // ждём, пока каталог продуктов доедет (useEffect + api.get)
  await waitFor(() => expect(screen.queryByText(/Загрузка продуктов/)).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: /ингредиент/ }));
  const productInput = screen.getByLabelText('Продукт');
  fireEvent.focus(productInput);
  fireEvent.change(productInput, { target: { value: 'греч' } });
  fireEvent.mouseDown(screen.getByRole('button', { name: /Гречка/ }));
  fireEvent.change(screen.getByLabelText('Количество'), { target: { value: '100' } });
}

describe('RecipeEditorModal — текст рецепта (V41)', () => {
  beforeEach(() => {
    createRecipe.mockReset();
    updateRecipe.mockReset();
    createRecipe.mockResolvedValue({ id: 'r1' });
    updateRecipe.mockResolvedValue({ id: 'r1' });
  });

  afterEach(() => {
    cleanup();
  });

  it('есть поля описания и текста рецепта', () => {
    renderNew();
    expect(screen.getByTestId('recipe-description-input')).toBeTruthy();
    expect(screen.getByTestId('recipe-instructions-input')).toBeTruthy();
  });

  /**
   * k328 (05.12.2026): поле рецепта на 8 строк раздувало форму так, что
   * «Отмена/Создать блюдо» уходили за экран телефона. Держим фиксированные
   * 5 строк и растяжение только вниз (resize: vertical).
   */
  it('k328: поле рецепта — 5 строк и растяжение только по вертикали', () => {
    renderNew();
    const ta = screen.getByTestId('recipe-instructions-input') as HTMLTextAreaElement;
    // jsdom держит rows атрибутом — читаем строкой и нормализуем
    expect(Number(ta.getAttribute('rows'))).toBe(5);
    expect(ta.style.resize).toBe('vertical');
    // модалка — лист .modal-sheet (иначе клавиатура закрывает низ листа)
    expect(ta.closest('.modal-sheet')).toBeTruthy();
    expect(ta.closest('.modal-foot')).toBeNull();
  });

  it('многострочный текст сохраняется с переводами строк', async () => {
    renderNew();
    await waitFor(() => expect(screen.queryByText(/Загрузка продуктов/)).toBeNull());
    fillRequired();
    await addIngredientRow();
    fireEvent.change(screen.getByTestId('recipe-instructions-input'), { target: { value: MULTILINE } });
    fireEvent.change(screen.getByTestId('recipe-description-input'), { target: { value: 'Простое блюдо' } });

    fireEvent.click(screen.getByRole('button', { name: /Создать блюдо/i }));

    await waitFor(() => expect(createRecipe).toHaveBeenCalled());
    const payload = createRecipe.mock.calls[0][1] as {
      instructions?: string | null;
      description?: string | null;
    };
    expect(payload.instructions).toBe(MULTILINE);
    expect(payload.instructions?.split('\n', -1).length).toBeGreaterThan(1);
    expect(payload.description).toBe('Простое блюдо');
  });

  it('пустые поля уходят как null — «не заполнено», а не пустая строка', async () => {
    renderNew();
    await waitFor(() => expect(screen.queryByText(/Загрузка продуктов/)).toBeNull());
    fillRequired();
    await addIngredientRow();
    fireEvent.click(screen.getByRole('button', { name: /Создать блюдо/i }));

    await waitFor(() => expect(createRecipe).toHaveBeenCalled());
    const payload = createRecipe.mock.calls[0][1] as {
      instructions?: string | null;
      description?: string | null;
    };
    expect(payload.instructions).toBeNull();
    expect(payload.description).toBeNull();
  });

  it('существующий текст показывается в полях при открытии на правку', () => {
    render(
      <RecipeEditorModal
        recipe={{
          id: 'r1',
          name: 'Гречка',
          mealType: 'LUNCH',
          baseServings: 2,
          instructions: MULTILINE,
          description: 'Уже сохранено',
          ingredients: [{ ingredientId: 'p1', amount: 0.2, ingredient: { name: 'Гречка' } }],
        }}
        categories={[]}
        onClose={() => {}}
        onSaved={() => {}}
      />,
    );
    expect((screen.getByTestId('recipe-instructions-input') as HTMLTextAreaElement).value).toBe(MULTILINE);
    expect((screen.getByTestId('recipe-description-input') as HTMLInputElement).value).toBe('Уже сохранено');
  });
});
