/// <reference types="vitest/globals" />
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const post = vi.fn();
vi.mock('../api/client', () => ({ api: { post: (...a: unknown[]) => post(...a) } }));

import RecipeUrlImportModal from './RecipeUrlImportModal';

const success = {
  status: 'queued', stagingId: 1, name: 'Плов', imageUrl: 'https://x/i.jpg', sourceUrl: 'https://x/r',
  matched: [{ line: 'Рис 500 г', ingredientName: 'Рис', unit: 'кг', amount: 0.5 }],
  unresolved: [{ line: 'Зира', reason: 'не найден' }],
  warnings: ['Дубль объединён'],
};

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

describe('RecipeUrlImportModal (k694)', () => {
  it('успешный импорт: matched, unresolved, warnings и источник', async () => {
    post.mockResolvedValueOnce(success);
    render(<RecipeUrlImportModal onClose={() => {}} />);
    fireEvent.change(screen.getByTestId('recipe-import-url'), { target: { value: 'https://x/r' } });
    fireEvent.click(screen.getByTestId('recipe-import-submit'));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/admin/recipes/import', { url: 'https://x/r' }));
    expect(await screen.findByTestId('recipe-import-matched')).toHaveTextContent('Рис');
    expect(screen.getByTestId('recipe-import-unresolved')).toHaveTextContent('Зира');
    expect(screen.getByTestId('recipe-import-warnings')).toHaveTextContent('Дубль объединён');
    expect(screen.getByTestId('recipe-import-source')).toHaveAttribute('href', 'https://x/r');
    expect(screen.getByTestId('recipe-import-image')).toBeInTheDocument();
    expect(screen.getByTestId('recipe-image')).toHaveAttribute('src', 'https://x/i.jpg');
  });

  it('без картинки источника блок не рисуется', async () => {
    post.mockResolvedValueOnce({ ...success, imageUrl: null });
    render(<RecipeUrlImportModal onClose={() => {}} />);
    fireEvent.change(screen.getByTestId('recipe-import-url'), { target: { value: 'https://x/r' } });
    fireEvent.click(screen.getByTestId('recipe-import-submit'));
    await screen.findByTestId('recipe-import-report');
    expect(screen.queryByTestId('recipe-import-image')).toBeNull();
  });

  it('дубликат: «уже импортирован», без второго скачивания', async () => {
    post.mockResolvedValueOnce({ ...success, status: 'duplicate', warnings: ['уже импортирован'] });
    render(<RecipeUrlImportModal onClose={() => {}} />);
    fireEvent.change(screen.getByTestId('recipe-import-url'), { target: { value: 'https://x/r' } });
    fireEvent.click(screen.getByTestId('recipe-import-submit'));
    expect(await screen.findByText('Этот URL уже импортирован')).toBeInTheDocument();
  });

  it('failed: показывает причину из warnings', async () => {
    post.mockResolvedValueOnce({ ...success, status: 'failed', warnings: ['Страница не скачалась'] });
    render(<RecipeUrlImportModal onClose={() => {}} />);
    fireEvent.change(screen.getByTestId('recipe-import-url'), { target: { value: 'https://x/r' } });
    fireEvent.click(screen.getByTestId('recipe-import-submit'));
    expect(await screen.findByTestId('recipe-import-warnings')).toHaveTextContent('Страница не скачалась');
  });

  it('пустой/невалидный URL не отправляется', () => {
    render(<RecipeUrlImportModal onClose={() => {}} />);
    fireEvent.change(screen.getByTestId('recipe-import-url'), { target: { value: 'ftp://x' } });
    fireEvent.click(screen.getByTestId('recipe-import-submit'));
    expect(screen.getByTestId('recipe-import-error')).toHaveTextContent('http(s)');
    expect(post).not.toHaveBeenCalled();
  });
});
