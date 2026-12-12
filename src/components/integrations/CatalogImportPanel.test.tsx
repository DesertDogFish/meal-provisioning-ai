/// <reference types="vitest/globals" />
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const getBlobMock = vi.fn();
const postFileMock = vi.fn();
const showError = vi.fn();
const showSuccess = vi.fn();
const showInfo = vi.fn();
const toImportCsvMock = vi.fn();
const downloadTemplateXlsxMock = vi.fn();

vi.mock('../ToastProvider', () => ({
  useToast: () => ({ showError, showSuccess, showInfo }),
}));

vi.mock('../../api/client', () => ({
  api: {
    getBlob: (...args: unknown[]) => getBlobMock(...args),
    postFile: (...args: unknown[]) => postFileMock(...args),
  },
}));

// Реальный разбор XLSX проверяется в productImportFile.test.ts; здесь — только связка UI.
vi.mock('../../utils/productImportFile', () => ({
  IMPORT_ACCEPT: '.csv,.xlsx',
  importFileKind: (name: string) => {
    const n = name.toLowerCase();
    if (n.endsWith('.csv')) return 'csv';
    if (n.endsWith('.xlsx')) return 'xlsx';
    return null;
  },
  toImportCsv: (...args: unknown[]) => toImportCsvMock(...args),
  downloadTemplateXlsx: (...args: unknown[]) => downloadTemplateXlsxMock(...args),
}));

import { ProductImportSection } from './CatalogImportPanel';

const report = { totalRows: 1, created: 1, updated: 0, skipped: 0, errors: [], warnings: [] };
const makeFile = (name = 'products.csv', text = 'name;unit\nA;кг\n') => new File([text], name);
const zone = () => screen.getByTestId('product-import-section');

const drop = (file: File) => {
  fireEvent.dragOver(zone(), { dataTransfer: { files: [file], types: ['Files'] } });
  fireEvent.drop(zone(), { dataTransfer: { files: [file] } });
};

beforeEach(() => {
  vi.clearAllMocks();
  toImportCsvMock.mockImplementation(async (f: File) => f);
  postFileMock.mockResolvedValue(report);
  getBlobMock.mockResolvedValue(new Blob(['\uFEFF#template-version:1;name;unit\r\n']));
});

describe('k1828: импорт товаров файлом — drag&drop и XLSX', () => {
  it('dragOver подсвечивает зону, dragLeave откатывает', () => {
    render(<ProductImportSection />);
    expect(zone().getAttribute('data-dragover')).toBe('false');
    fireEvent.dragOver(zone(), { dataTransfer: { files: [], types: ['Files'] } });
    expect(zone().getAttribute('data-dragover')).toBe('true');
    fireEvent.dragLeave(zone());
    expect(zone().getAttribute('data-dragover')).toBe('false');
  });

  it('drop CSV выбирает файл, импорт отправляет его и рисует отчёт', async () => {
    render(<ProductImportSection />);
    drop(makeFile());
    expect(zone().getAttribute('data-dragover')).toBe('false');
    expect(screen.getByText(/products\.csv/)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('product-import-run'));
    await waitFor(() => expect(postFileMock).toHaveBeenCalledTimes(1));
    expect(postFileMock).toHaveBeenCalledWith('/admin/products/import', expect.any(File));
    expect(await screen.findByTestId('product-import-report')).toBeInTheDocument();
    expect(showSuccess).toHaveBeenCalled();
  });

  it('drop XLSX: файл конвертируется в CSV перед отправкой', async () => {
    const csv = makeFile('products.csv');
    toImportCsvMock.mockResolvedValue(csv);
    render(<ProductImportSection />);
    drop(makeFile('products.xlsx'));

    fireEvent.click(screen.getByTestId('product-import-run'));
    await waitFor(() => expect(toImportCsvMock).toHaveBeenCalledTimes(1));
    expect(toImportCsvMock.mock.calls[0][0].name).toBe('products.xlsx');
    await waitFor(() => expect(postFileMock).toHaveBeenCalledWith('/admin/products/import', csv));
  });

  it('drop .txt: ошибка формата до отправки', async () => {
    render(<ProductImportSection />);
    drop(makeFile('notes.txt'));
    expect(screen.getByTestId('product-import-status').textContent).toContain('Нужен файл CSV или XLSX');

    fireEvent.click(screen.getByTestId('product-import-run'));
    await Promise.resolve();
    expect(postFileMock).not.toHaveBeenCalled();
  });

  it('ошибка разбора XLSX: понятный статус, импорт не отправляется', async () => {
    toImportCsvMock.mockRejectedValue(new Error('bad zip'));
    render(<ProductImportSection />);
    drop(makeFile('broken.xlsx'));

    fireEvent.click(screen.getByTestId('product-import-run'));
    await waitFor(() => expect(showError).toHaveBeenCalledWith('Не удалось прочитать файл — нужен CSV или XLSX из шаблона'));
    expect(postFileMock).not.toHaveBeenCalled();
  });

  it('скачать шаблон XLSX: CSV с бэкенда переводится в XLSX', async () => {
    render(<ProductImportSection />);
    fireEvent.click(screen.getByTestId('product-import-template-xlsx'));

    await waitFor(() => expect(downloadTemplateXlsxMock).toHaveBeenCalledTimes(1));
    expect(getBlobMock).toHaveBeenCalledWith('/admin/products/import-template');
    expect(downloadTemplateXlsxMock).toHaveBeenCalledWith(expect.stringContaining('#template-version:1'), 'products-import-template.xlsx');
  });

  it('ошибка сервера: статус с detail, файл остаётся для повтора', async () => {
    postFileMock.mockRejectedValueOnce({ detail: 'Сервер упал' });
    render(<ProductImportSection />);
    drop(makeFile());
    fireEvent.click(screen.getByTestId('product-import-run'));

    await waitFor(() => expect(showError).toHaveBeenCalledWith('Сервер упал'));
    expect(screen.getByTestId('product-import-status').textContent).toContain('Сервер упал');
    expect(screen.getByText(/products\.csv/)).toBeInTheDocument();
  });
});
