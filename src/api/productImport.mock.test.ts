/// <reference types="vitest/globals" />
import { describe, it, expect } from 'vitest';

import { mockServer } from './mockServer';

describe('k708 — mock импорта товаров', () => {
  it('шаблон: BOM + шапка name;category;unit;price;pieceWeightG;emis_code', () => {
    const csv = mockServer.handleRequest<string>('GET', '/admin/products/import-template');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.split('\r\n')[0]).toContain('name;category;unit;price;pieceWeightG;emis_code');
  });

  it('импорт: update по имени и ошибки строк в отчёте', () => {
    const text = 'name;unit\nКрупа гречневая;кг\nНовый продукт;кг\nПлохой;тонна\n';
    const report = mockServer.handleRequest<{ created: number; updated: number; errors: Array<{ row: number; field: string }> }>(
      'POST', '/admin/products/import', { __file: { name: 'p.csv', size: text.length, text } },
    );
    expect(report.updated).toBe(1);
    expect(report.created).toBe(1);
    expect(report.errors).toEqual([{ row: 4, field: 'unit', message: 'неизвестная единица «тонна»' }]);
  });
});
