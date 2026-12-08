/// <reference types="vitest/globals" />
/**
 * Задача recipe-instructions-ui (tasks/recipe-instructions-ui.md), подзадача 8.
 *
 * Экран «Готовим» (`/recipes/:id/cook`): крупный текст, автонумерация строк,
 * Wake Lock с graceful-фолбэком.
 *
 * Плюс чистая логика разбора текста на шаги (splitSteps/alreadyNumbered) —
 * именно она решает, будет ли «1. 1. Промыть» вместо «1. Промыть».
 */
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import RecipeCookPage, { splitSteps, alreadyNumbered } from './RecipeCookPage';

const getRecipe = vi.fn();

vi.mock('../api/client', () => ({
  getRecipe: (...a: unknown[]) => getRecipe(...a),
}));

vi.mock('../components/ToastProvider', () => {
  // ВАЖНО: showError должен быть СТАБИЛЬНОЙ ссылкой. Если возвращать новый
  // объект на каждый вызов useToast(), эффект загрузки рецепта (у него
  // showError в зависимостях) перезапускается бесконечно, и экран навсегда
  // остаётся на PageLoader — это и было причиной падения тестов.
  const stableShowError = () => {};
  const stableShowSuccess = () => {};
  return {
    useToast: () => ({ showError: stableShowError, showSuccess: stableShowSuccess }),
  };
});

const MULTILINE = 'Промыть крупу\nЗалить водой\nВарить 20 минут';

function renderCook(path = '/recipes/r1/cook') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/recipes/:id/cook" element={<RecipeCookPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('splitSteps / alreadyNumbered — разбор текста на шаги', () => {
  it('делит по строкам и выкидывает пустые', () => {
    expect(splitSteps('а\n\nб\n   \nв')).toEqual(['а', 'б', 'в']);
  });

  it('узнаёт уже пронумерованные строки', () => {
    expect(alreadyNumbered('1. Промыть')).toBe(true);
    expect(alreadyNumbered('2) Залить')).toBe(true);
    expect(alreadyNumbered('- Подать')).toBe(true);
    expect(alreadyNumbered('Промыть')).toBe(false);
  });
});

describe('RecipeCookPage — экран «Готовим»', () => {
  beforeEach(() => {
    getRecipe.mockReset();
  });

  afterEach(() => cleanup());

  it('маршрут /recipes/rec1/cook открывает блюдо по реальному mock-id', async () => {
    getRecipe.mockResolvedValue({
      id: 'rec1', name: 'Гречка с тушёнкой', mealType: 'LUNCH', baseServings: 4,
      ingredients: [], instructions: MULTILINE,
    });
    renderCook('/recipes/rec1/cook');

    await waitFor(() => expect(screen.getByTestId('cook-title').textContent).toBe('Гречка с тушёнкой'));
    expect(getRecipe).toHaveBeenCalledWith('rec1');
    expect(screen.getByTestId('cook-page')).toBeTruthy();
    expect(screen.getAllByTestId('cook-step-text')).toHaveLength(3);
  });

  it('нумерует строки 1, 2, 3 автоматически', async () => {
    getRecipe.mockResolvedValue({
      id: 'r1', name: 'Гречка', mealType: 'LUNCH', baseServings: 2,
      ingredients: [], instructions: MULTILINE,
    });
    renderCook();

    await waitFor(() => expect(screen.getByTestId('cook-title').textContent).toBe('Гречка'));
    const nums = screen.getAllByTestId('cook-step-num').map(e => e.textContent);
    const texts = screen.getAllByTestId('cook-step-text').map(e => e.textContent);
    expect(nums).toEqual(['1', '2', '3']);
    expect(texts).toEqual(['Промыть крупу', 'Залить водой', 'Варить 20 минут']);
  });

  it('не дублирует нумерацию, если автор уже пронумеровал', async () => {
    getRecipe.mockResolvedValue({
      id: 'r1', name: 'Гречка', mealType: 'LUNCH', baseServings: 2,
      ingredients: [], instructions: '1. Промыть\n2. Залить',
    });
    renderCook();

    await waitFor(() => expect(screen.getByTestId('cook-title')).toBeTruthy());
    // счётчиков нет — номера уже в тексте
    expect(screen.queryAllByTestId('cook-step-num')).toHaveLength(0);
    expect(screen.getAllByTestId('cook-step-text').map(e => e.textContent))
      .toEqual(['1. Промыть', '2. Залить']);
  });

  it('без текста — честная заглушка', async () => {
    getRecipe.mockResolvedValue({
      id: 'r1', name: 'Гречка', mealType: 'LUNCH', baseServings: 2,
      ingredients: [], instructions: null,
    });
    renderCook();

    await waitFor(() => expect(screen.getByTestId('cook-no-instructions')).toBeTruthy());
    expect(screen.queryByTestId('cook-steps')).toBeNull();
  });

  it('показывает описание и время готовки', async () => {
    getRecipe.mockResolvedValue({
      id: 'r1', name: 'Гречка', mealType: 'LUNCH', baseServings: 2, cookMinutes: 25,
      description: 'Быстрый ужин', ingredients: [], instructions: MULTILINE,
    });
    renderCook();

    await waitFor(() => expect(screen.getByTestId('cook-description').textContent).toBe('Быстрый ужин'));
    expect(screen.getByTestId('cook-page').textContent).toContain('25 мин');
  });

  it('управляет крупностью шрифта', async () => {
    getRecipe.mockResolvedValue({
      id: 'r1', name: 'Гречка', mealType: 'LUNCH', baseServings: 2,
      ingredients: [], instructions: MULTILINE,
    });
    renderCook();
    await waitFor(() => expect(screen.getByTestId('cook-font-scale')).toBeTruthy());
    expect(screen.getByTestId('cook-font-scale').textContent).toBe('100%');
    fireEvent.click(screen.getByLabelText('Крупнее шрифт'));
    expect(screen.getByTestId('cook-font-scale').textContent).toBe('115%');
    fireEvent.click(screen.getByLabelText('Мельче шрифт'));
    expect(screen.getByTestId('cook-font-scale').textContent).toBe('100%');
  });

  it('масштабирует состав под выбранное число порций', async () => {
    getRecipe.mockResolvedValue({
      id: 'r1', name: 'Гречка', mealType: 'LUNCH', baseServings: 2,
      ingredients: [{ ingredientId: 'p1', amount: 0.2, ingredient: { name: 'Гречка', unit: 'KG' } }],
      instructions: MULTILINE,
    });
    renderCook();
    await waitFor(() => expect(screen.getByTestId('cook-servings').textContent).toBe('2'));
    expect(screen.getByTestId('cook-ingredients').textContent).toContain('0.2');

    fireEvent.click(screen.getByLabelText('Больше порций'));
    expect(screen.getByTestId('cook-servings').textContent).toBe('3');
    // 0.2 кг на 2 порции → 0.3 кг на 3
    expect(screen.getByTestId('cook-ingredients').textContent).toContain('0.3');
  });

  it('не ломается, когда Wake Lock недоступен (iOS Safari, старые WebView)', async () => {
    getRecipe.mockResolvedValue({
      id: 'r1', name: 'Гречка', mealType: 'LUNCH', baseServings: 2,
      ingredients: [], instructions: MULTILINE,
    });
    // happy-dom: navigator.wakeLock отсутствует по умолчанию
    renderCook();

    await waitFor(() => expect(screen.getByTestId('cook-title')).toBeTruthy());
    expect(screen.queryByTestId('cook-wakelock-on')).toBeNull();
    // главное: экран отрисован, а не упал
    expect(screen.getByTestId('cook-steps')).toBeTruthy();
  });

  it('показывает, что экран не погаснет, если Wake Lock взят', async () => {
    const release = vi.fn(async () => {});
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: vi.fn(async () => ({ release, addEventListener: vi.fn() })) },
    });
    getRecipe.mockResolvedValue({
      id: 'r1', name: 'Гречка', mealType: 'LUNCH', baseServings: 2,
      ingredients: [], instructions: MULTILINE,
    });
    renderCook();

    await waitFor(() => expect(screen.getByTestId('cook-wakelock-on')).toBeTruthy());
    cleanup();
    // блокировка отпускается при уходе с экрана
    await waitFor(() => expect(release).toHaveBeenCalled());
    delete (navigator as unknown as { wakeLock?: unknown }).wakeLock;
  });
});
