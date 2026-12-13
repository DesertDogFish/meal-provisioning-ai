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

/** matchMedia-заглушка: редактор выбирает ветку (веб/мобильный) по ширине. */
function mediaMatch(matches: boolean) {
  return (query: string) => ({
    matches, media: query, onchange: null,
    addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  }) as unknown as MediaQueryList;
}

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
  const search = screen.getByLabelText('Найти и добавить продукт');
  fireEvent.focus(search);
  fireEvent.change(search, { target: { value: 'греч' } });
  fireEvent.mouseDown(screen.getByRole('option', { name: /Гречка/ }));
  fireEvent.change(screen.getByLabelText('Количество'), { target: { value: '100' } });
}

describe('RecipeEditorModal — текст рецепта (V41)', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', mediaMatch(false));
    createRecipe.mockReset();
    updateRecipe.mockReset();
    createRecipe.mockResolvedValue({ id: 'r1' });
    updateRecipe.mockResolvedValue({ id: 'r1' });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('есть поля описания и текста рецепта', () => {
    renderNew();
    expect(screen.getByTestId('recipe-description-input')).toBeTruthy();
    expect(screen.getByTestId('recipe-instructions-input')).toBeTruthy();
  });

  /**
   * k2479: прежняя заплатка k328 (textarea на 5 строк, чтобы подвал не уезжал
   * за экран) больше не нужна — макет решает это структурно: две колонки со
   * своим скроллом и несжимаемая шапка/подвал. Проверяем именно структуру.
   */
  it('k2479: поле рецепта живёт в скроллящейся колонке, а подвал не сжимается', () => {
    renderNew();
    const ta = screen.getByTestId('recipe-instructions-input') as HTMLTextAreaElement;
    expect(ta.className).toContain('re-steps-input');
    expect(ta.closest('.re-col--content')).toBeTruthy();
    expect(ta.closest('.re-foot')).toBeNull();
    expect(document.querySelector('#recipe-editor .re-foot')).toBeTruthy();
  });

  it('многострочный текст сохраняется с переводами строк', async () => {
    renderNew();
    await waitFor(() => expect(screen.queryByText(/Загрузка продуктов/)).toBeNull());
    fillRequired();
    await addIngredientRow();
    fireEvent.change(screen.getByTestId('recipe-instructions-input'), { target: { value: MULTILINE } });
    fireEvent.change(screen.getByTestId('recipe-description-input'), { target: { value: 'Простое блюдо' } });

    fireEvent.click(screen.getByRole('button', { name: /Сохранить блюдо/i }));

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
    fireEvent.click(screen.getByRole('button', { name: /Сохранить блюдо/i }));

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
