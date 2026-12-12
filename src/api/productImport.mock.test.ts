/// <reference types="vitest/globals" />
import { describe, it, expect } from 'vitest';

import { mockServer } from './mockServer';
import type { ProductImportServiceReport } from './mockProductImportTypes';

const TEMPLATE_URL = '/admin/products/import-template';
const IMPORT_URL = '/admin/products/import';
/** Маркер версии — первая ячейка каждой строки; единственный источник истины — бэкенд. */
const MARKER = '#template-version:1';

const csvFile = (text: string) => ({ __file: { name: 'products.csv', size: text.length, text } });

const runImport = (text: string) =>
  mockServer.handleRequest<ProductImportServiceReport>('POST', IMPORT_URL, csvFile(text));

/** Маршрут импорта в моке бросает ProblemDetail-совместимый объект (как делает client). */
const importError = (text: string): { status: number; detail: string } => {
  try {
    runImport(text);
  } catch (e) {
    return e as { status: number; detail: string };
  }
  throw new Error('ожидалась ошибка импорта, но мок вернул отчёт');
};

describe('k708/k1657 — mock импорта товаров', () => {
  it('шаблон: BOM, маркер версии первой ячейкой шапки и каждой строки', () => {
    const csv = mockServer.handleRequest<string>('GET', TEMPLATE_URL);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.replace('\uFEFF', '').split('\r\n').filter((l) => l !== '');
    // 1 шапка + 3 примера (как TEMPLATE_EXAMPLES бэкенда).
    expect(lines).toHaveLength(4);
    for (const line of lines) {
      expect(line.split(';')[0]).toBe(MARKER);
    }
    expect(lines[0]).toBe(`${MARKER};name;category;unit;price;pieceWeightG;emis_code`);
  });

  it('скачанный шаблон без правок импортируется (паритет с бэкенд-тестом downloadedTemplateImportsCleanly)', () => {
    const csv = mockServer.handleRequest<string>('GET', TEMPLATE_URL);
    const report = runImport(csv);
    expect(report.totalRows).toBe(3);
    expect(report.errors).toEqual([]);
    // Примеры бэкенда: гречка и молоко — уже в каталоге мока, батон — новый.
    expect(report.updated).toBe(2);
    expect(report.created).toBe(1);
  });

  it('файл без маркера версии отвергается целиком (400), как на бэкенде', () => {
    const err = importError('name;unit\nКрупа гречневая;кг\n');
    expect(err.status).toBe(400);
    expect(err.detail).toContain('не указана версия шаблона');
    expect(err.detail).toContain(MARKER);
  });

  it('ручной CSV без маркера в строках данных читается: маркер снимается только там, где он есть', () => {
    // Паритет с бэкендом (withoutVersionMarker): маркер обязателен в шапке, но в строках данных
    // его может не быть — тогда первая ячейка строки это name, а не сдвиг колонок.
    const report = runImport(`${MARKER};name;unit
Крупа гречневая;кг
`);
    expect(report.totalRows).toBe(1);
    expect(report.updated).toBe(1);
    expect(report.errors).toEqual([]);
  });

  it('чужая версия шаблона отвергается с ожидаемой и фактической версией', () => {
    const err = importError('#template-version:2;name;unit\nКрупа гречневая;кг\n');
    expect(err.status).toBe(400);
    expect(err.detail).toContain('версия шаблона не подходит');
    expect(err.detail).toContain('#template-version:2');
  });

  it('импорт: update по имени и ошибки строк в отчёте', () => {
    const text = `${MARKER};name;unit\n${MARKER};Крупа гречневая;кг\n${MARKER};Новый продукт;кг\n${MARKER};Плохой;тонна\n`;
    const report = runImport(text);
    expect(report.totalRows).toBe(3);
    expect(report.updated).toBe(1);
    expect(report.created).toBe(1);
    expect(report.errors).toEqual([{ row: 4, field: 'unit', message: 'неизвестная единица «тонна»' }]);
  });

  it('ошибки строк не блокируют импорт остальных (валидные применяются)', () => {
    const text = `${MARKER};name;unit\n${MARKER};;кг\n${MARKER};Новый продукт;кг\n`;
    const report = runImport(text);
    expect(report.created).toBe(1);
    expect(report.errors).toEqual([{ row: 2, field: 'name', message: 'нет названия' }]);
  });

  it('пустой файл — 400 «файл пуст»', () => {
    const err = importError('');
    expect(err.status).toBe(400);
    expect(err.detail).toContain('файл пуст');
  });
});
