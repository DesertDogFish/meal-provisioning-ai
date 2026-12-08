/// <reference types="vitest/globals" />
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const getBlob = vi.fn();
const postFile = vi.fn();
vi.mock('../api/client', () => ({
  api: {
    getBlob: (...a: unknown[]) => getBlob(...a),
    postFile: (...a: unknown[]) => postFile(...a),
  },
}));

import { ProductImportTab } from './ProductImportTab';

const report = {
  totalRows: 3, created: 1, updated: 1, skipped: 1,
  errors: [{ row: 3, field: 'unit', message: 'неизвестная единица «тонна»' }],
  warnings: [{ row: 2, field: 'category', message: 'неизвестная категория → Прочее' }],
};

const csvFile = () => new File(['name;unit\nГречка;кг\n'], 'products.csv', { type: 'text/csv' });

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:template'), configurable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('ProductImportTab (k708)', () => {
  it('скачивает шаблон через авторизованный getBlob', async () => {
    getBlob.mockResolvedValueOnce(new Blob(['name;unit'], { type: 'text/csv' }));
    render(<ProductImportTab />);
    fireEvent.click(screen.getByTestId('import-template-download'));
    await waitFor(() => expect(getBlob).toHaveBeenCalledWith('/admin/products/import-template'));
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
  });

  it('успешный импорт: сводка, ошибки строк и предупреждения', async () => {
    postFile.mockResolvedValueOnce(report);
    render(<ProductImportTab />);
    fireEvent.change(screen.getByTestId('import-file-input'), { target: { files: [csvFile()] } });
    fireEvent.click(screen.getByTestId('import-submit'));
    await waitFor(() => expect(postFile).toHaveBeenCalledWith('/admin/products/import', expect.any(File)));
    expect(await screen.findByTestId('import-summary')).toHaveTextContent('создано 1 · обновлено 1 · пропущено 1');
    expect(screen.getByTestId('import-errors')).toHaveTextContent('3');
    expect(screen.getByTestId('import-errors')).toHaveTextContent('неизвестная единица');
    expect(screen.getByTestId('import-warnings')).toHaveTextContent('неизвестная категория');
  });

  it('файл больше 5 МБ отклоняется без отправки', () => {
    render(<ProductImportTab />);
    const big = csvFile();
    Object.defineProperty(big, 'size', { value: 6 * 1024 * 1024 });
    fireEvent.change(screen.getByTestId('import-file-input'), { target: { files: [big] } });
    expect(screen.getByTestId('import-error')).toHaveTextContent('больше 5 МБ');
    expect(screen.queryByTestId('import-submit')).toBeNull();
    expect(postFile).not.toHaveBeenCalled();
  });

  it('не-CSV отклоняется', () => {
    render(<ProductImportTab />);
    fireEvent.change(screen.getByTestId('import-file-input'), {
      target: { files: [new File(['x'], 'products.xlsx')] },
    });
    expect(screen.getByTestId('import-error')).toHaveTextContent('только CSV');
  });

  it('loading: во время отправки кнопка занята и показывает статус', async () => {
    let resolve: (v: unknown) => void = () => {};
    postFile.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    render(<ProductImportTab />);
    fireEvent.change(screen.getByTestId('import-file-input'), { target: { files: [csvFile()] } });
    fireEvent.click(screen.getByTestId('import-submit'));
    expect(screen.getByTestId('import-submit')).toHaveTextContent('Импортируем…');
    expect(screen.getByTestId('import-submit')).toBeDisabled();
    resolve(report);
    await waitFor(() => expect(screen.getByTestId('import-summary')).toBeInTheDocument());
  });

  it('ошибка сервера показывается и файл можно отправить повторно', async () => {
    postFile.mockRejectedValueOnce(Object.assign(new Error('bad'), { status: 413, detail: 'Файл больше 5 МБ' }));
    render(<ProductImportTab />);
    fireEvent.change(screen.getByTestId('import-file-input'), { target: { files: [csvFile()] } });
    fireEvent.click(screen.getByTestId('import-submit'));
    expect(await screen.findByTestId('import-error')).toHaveTextContent('больше 5 МБ');
    expect(screen.getByTestId('import-submit')).toBeEnabled();
  });
});
