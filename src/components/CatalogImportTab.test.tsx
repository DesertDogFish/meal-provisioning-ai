/**
 * k786: у CatalogImportTab не было компонентных тестов (вкладка «Импорт каталога»
 * покрывалась 73.33% строк). Проверяем обе формы suggestedIngredients (контракт
 * backend Map и legacy-массив), загрузку/ошибку/повтор, одобрение и отклонение
 * (свой диалог и window.prompt), тосты об ошибках.
 */
/// <reference types="vitest/globals" />
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const getMock = vi.fn();
const postMock = vi.fn();
const showError = vi.fn();
const showSuccess = vi.fn();

vi.mock('./ToastProvider', () => ({
  useToast: () => ({ showError, showSuccess }),
}));

vi.mock('../api/client', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    post: (...args: unknown[]) => postMock(...args),
  },
}));

import { CatalogImportTab, suggestedPairs, type StagingRecipe } from './CatalogImportTab';

const pending: StagingRecipe = {
  id: 1,
  suggestedName: 'Плов',
  source: 'SITE',
  status: 'PENDING',
  suggestedMealType: 'DINNER',
  suggestedIngredients: { ing1: 2, ing2: '3' },
};
const approved: StagingRecipe = {
  id: 2, suggestedName: 'Суп', source: 'CSV', status: 'APPROVED', suggestedIngredients: [],
};
const rejected: StagingRecipe = {
  id: 3, suggestedName: null, source: 'CSV', status: 'REJECTED',
  rejectionReason: 'дубль', suggestedIngredients: null,
};

let consoleError: ReturnType<typeof vi.spyOn>;
/** happy-dom не реализует window.prompt — подставляем управляемый мок на весь файл. */
const promptMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(window, 'prompt', {
    value: promptMock, writable: true, configurable: true,
  });
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  getMock.mockResolvedValue([]);
  postMock.mockResolvedValue({});
});

afterEach(() => {
  consoleError.mockRestore();
  vi.restoreAllMocks();
});

describe('suggestedPairs — обе формы контракта (k786)', () => {
  it('массив возвращается как есть', () => {
    const arr = [{ mappedIngredientId: 'ing1', amount: 1.5 }];
    expect(suggestedPairs(arr)).toBe(arr);
  });

  it('Map-форма разворачивается в пары, нечисло становится 0', () => {
    expect(suggestedPairs({ ing1: 2, ing2: 'abc' })).toEqual([
      { mappedIngredientId: 'ing1', amount: 2 },
      { mappedIngredientId: 'ing2', amount: 0 },
    ]);
  });

  it('null/undefined — пустой список', () => {
    expect(suggestedPairs(null)).toEqual([]);
    expect(suggestedPairs(undefined)).toEqual([]);
  });
});

describe('CatalogImportTab — загрузка и состояния (k786)', () => {
  it('первая загрузка показывает PageLoader с подписью', () => {
    getMock.mockReturnValue(new Promise(() => {}));
    render(<CatalogImportTab />);
    expect(screen.getByTestId('page-loader')).toBeInTheDocument();
    expect(screen.getByText('Загружаем черновики…')).toBeInTheDocument();
  });

  it('пустой список — пустое состояние', async () => {
    render(<CatalogImportTab />);
    expect(await screen.findByText('Нет черновиков для модерации')).toBeInTheDocument();
    expect(screen.getByTestId('catalog-import-tab')).toBeInTheDocument();
  });

  it('не-массив в ответе не роняет вкладку (защита Array.isArray)', async () => {
    getMock.mockResolvedValue({ content: [] });
    render(<CatalogImportTab />);
    expect(await screen.findByText('Нет черновиков для модерации')).toBeInTheDocument();
  });

  it('карточки: статусы, источник, тип блюда и причина отклонения', async () => {
    getMock.mockResolvedValue([pending, approved, rejected]);
    render(<CatalogImportTab />);

    expect(await screen.findByTestId('staging-card-1')).toBeInTheDocument();
    expect(screen.getByText('Плов')).toBeInTheDocument();
    expect(screen.getByText('Ожидает')).toBeInTheDocument();
    expect(screen.getByText('Источник: SITE')).toBeInTheDocument();
    expect(screen.getByText('Тип: Ужин')).toBeInTheDocument();

    expect(screen.getByText('Одобрен')).toBeInTheDocument();
    expect(screen.getByTestId('staging-card-2')).toBeInTheDocument();
    // у не-PENDING карточек нет кнопок модерации
    expect(screen.queryByTestId('staging-approve-2')).not.toBeInTheDocument();

    expect(screen.getByText('Без названия')).toBeInTheDocument();
    expect(screen.getByText('Отклонён')).toBeInTheDocument();
    expect(screen.getByText('Причина: дубль')).toBeInTheDocument();
  });

  it('сбой загрузки: сообщение + «Повторить» перезагружает данные', async () => {
    getMock.mockRejectedValueOnce(new Error('500'));
    render(<CatalogImportTab />);
    expect(await screen.findByText('Не удалось загрузить черновики импорта')).toBeInTheDocument();

    getMock.mockResolvedValue([pending]);
    fireEvent.click(screen.getByTestId('import-retry'));
    expect(await screen.findByTestId('staging-card-1')).toBeInTheDocument();
    expect(getMock).toHaveBeenCalledTimes(2);
  });
});

describe('CatalogImportTab — одобрение (k786)', () => {
  it('POST approve с составом из Map-формы, тост и перезагрузка списка', async () => {
    getMock.mockResolvedValue([pending]);
    render(<CatalogImportTab />);
    fireEvent.click(await screen.findByTestId('staging-approve-1'));

    await waitFor(() => expect(postMock).toHaveBeenCalledTimes(1));
    expect(postMock).toHaveBeenCalledWith('/admin/staging/1/approve', {
      name: 'Плов',
      mealType: 'DINNER',
      baseServings: 4,
      ingredients: [
        { ingredientId: 'ing1', amount: 2 },
        { ingredientId: 'ing2', amount: 3 },
      ],
    });
    expect(showSuccess).toHaveBeenCalledWith('Блюдо одобрено и добавлено в каталог');
    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(2));
  });

  it('пустые имя/тип заменяются значениями по умолчанию, пары без mappedIngredientId отбрасываются', async () => {
    getMock.mockResolvedValue([{
      id: 5, suggestedName: null, source: 'CSV', status: 'PENDING',
      suggestedIngredients: [{ amount: 1 }, { mappedIngredientId: 'ing9', amount: 2 }],
    }]);
    render(<CatalogImportTab />);
    fireEvent.click(await screen.findByTestId('staging-approve-5'));

    await waitFor(() => expect(postMock).toHaveBeenCalledTimes(1));
    expect(postMock).toHaveBeenCalledWith('/admin/staging/5/approve', {
      name: 'Imported recipe',
      mealType: 'DINNER',
      baseServings: 4,
      ingredients: [{ ingredientId: 'ing9', amount: 2 }],
    });
  });

  it('ошибка approve: detail в тосте, список не перезагружается', async () => {
    getMock.mockResolvedValue([pending]);
    postMock.mockRejectedValue({ detail: 'Сервер упал' });
    render(<CatalogImportTab />);
    fireEvent.click(await screen.findByTestId('staging-approve-1'));

    await waitFor(() => expect(showError).toHaveBeenCalledWith('Сервер упал'));
    expect(showSuccess).not.toHaveBeenCalled();
    expect(getMock).toHaveBeenCalledTimes(1);
  });
});

describe('CatalogImportTab — отклонение (k786)', () => {
  it('свой диалог вернул null — POST не отправляется', async () => {
    getMock.mockResolvedValue([pending]);
    const ask = vi.fn().mockResolvedValue(null);
    render(<CatalogImportTab askRejectReason={ask} />);
    fireEvent.click(await screen.findByTestId('staging-reject-1'));

    await waitFor(() => expect(ask).toHaveBeenCalledWith('Плов'));
    expect(postMock).not.toHaveBeenCalled();
  });

  it('свой диалог вернул причину — POST reject с reason, тост и перезагрузка', async () => {
    getMock.mockResolvedValue([pending]);
    const ask = vi.fn().mockReturnValue('нет состава');
    render(<CatalogImportTab askRejectReason={ask} />);
    fireEvent.click(await screen.findByTestId('staging-reject-1'));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith(
      '/admin/staging/1/reject', { reason: 'нет состава' }));
    expect(showSuccess).toHaveBeenCalledWith('Черновик отклонён');
    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(2));
  });

  it('без своего диалога используется window.prompt: null — отмена, текст — POST', async () => {
    getMock.mockResolvedValue([pending]);
    promptMock.mockReturnValue(null);
    render(<CatalogImportTab />);
    fireEvent.click(await screen.findByTestId('staging-reject-1'));
    await waitFor(() => expect(promptMock).toHaveBeenCalledWith('Причина отклонения:'));
    expect(postMock).not.toHaveBeenCalled();

    promptMock.mockReturnValue('дубль');
    fireEvent.click(screen.getByTestId('staging-reject-1'));
    await waitFor(() => expect(postMock).toHaveBeenCalledWith(
      '/admin/staging/1/reject', { reason: 'дубль' }));
  });

  it('ошибка reject без detail — фолбэк-текст', async () => {
    getMock.mockResolvedValue([pending]);
    postMock.mockRejectedValue({});
    render(<CatalogImportTab />);
    fireEvent.click(await screen.findByTestId('staging-reject-1'));

    await waitFor(() => expect(showError)
      .toHaveBeenCalledWith('Не удалось отклонить черновик'));
  });
});
