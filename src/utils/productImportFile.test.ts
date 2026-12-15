/// <reference types="vitest/globals" />
import { describe, it, expect } from 'vitest';
import writeExcelFile from 'write-excel-file/browser';

import { importFileKind, parseCsv, rowsToCsv, toImportCsv } from './productImportFile';

describe('k1828: productImportFile', () => {
  it('importFileKind: csv/xlsx по расширению, .xls и прочее не принимаются', () => {
    expect(importFileKind('a.CSV')).toBe('csv');
    expect(importFileKind('a.xlsx')).toBe('xlsx');
    expect(importFileKind('a.xls')).toBeNull();
    expect(importFileKind('a.txt')).toBeNull();
  });

  it('parseCsv: BOM, ";", кавычки и перевод строки внутри ячейки', () => {
    const text =
      '\uFEFF#template-version:1;name;note\r\n' +
      '#template-version:1;"Крупа; гречневая";"две""кавычки"\r\n' +
      '#template-version:1;Молоко;"две\nстроки"\r\n';
    expect(parseCsv(text)).toEqual([
      ['#template-version:1', 'name', 'note'],
      ['#template-version:1', 'Крупа; гречневая', 'две"кавычки'],
      ['#template-version:1', 'Молоко', 'две\nстроки'],
    ]);
  });

  it('rowsToCsv экранирует ;, кавычки и переводы строк, Date → ISO-дата', () => {
    const csv = rowsToCsv([['a;b', 'c"d', 'e\nf', new Date('2026-12-12T00:00:00Z'), 42, null]]);
    expect(csv).toBe('"a;b";"c""d";"e\nf";2026-12-12;42;\r\n');
    expect(parseCsv(csv)).toEqual([['a;b', 'c"d', 'e\nf', '2026-12-12', '42', '']]);
  });

  it('toImportCsv: CSV уходит как есть (серверный парсер не дублируем)', async () => {
    const f = new File(['name;unit\n'], 'p.csv', { type: 'text/csv' });
    expect(await toImportCsv(f)).toBe(f);
  });

  it('toImportCsv: XLSX читается первым листом и переводится в CSV с маркером', async () => {
    const cell = (value: string) => ({ value, type: String });
    const sheet = [
      [cell('#template-version:1'), cell('name'), cell('unit')],
      [cell('#template-version:1'), cell('Крупа гречневая'), cell('кг')],
    ];
    const buffer = await writeExcelFile(sheet).toArrayBuffer();
    // Uint8Array, а не ArrayBuffer: под pool vmThreads File не принимает ArrayBuffer из чужого realm
    const csv = await toImportCsv(new File([new Uint8Array(buffer)], 'products.xlsx'));
    expect(csv.name).toBe('products.csv');
    expect(csv.type).toBe('text/csv');
    const text = await csv.text();
    expect(text).toContain('#template-version:1;name;unit');
    expect(text).toContain('#template-version:1;Крупа гречневая;кг');
  });
});
