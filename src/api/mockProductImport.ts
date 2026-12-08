/* eslint-disable @typescript-eslint/no-explicit-any -- граница mock: тело/ответ как есть */
import type { ProductImportServiceReport } from './mockProductImportTypes';

/** k708: mock-импорт CSV — шапка name;category;unit;price;pieceWeightG;emis_code. */
export function handleProductImport(method: string, path: string, body?: any): any {
  if (path === '/admin/products/import-template' && method === 'GET') {
    return '\uFEFFname;category;unit;price;pieceWeightG;emis_code\r\n'
      + 'Крупа гречневая;Крупы;кг;89,90;;\r\n'
      + 'Молоко;Молочное;л;65;;\r\n'
      + 'Яйцо куриное;Яйца;шт;8;;55\r\n';
  }
  if (path === '/admin/products/import' && method === 'POST') {
    const text = String(body?.__file?.text ?? '');
    const report: ProductImportServiceReport = { totalRows: 0, created: 0, updated: 0, skipped: 0, errors: [], warnings: [] };
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
    if (lines.length === 0) {
      throw { status: 400, title: 'Validation Error', detail: 'VALIDATION_ERROR: файл пуст' };
    }
    const header = lines[0].split(';').map((h) => h.trim().toLowerCase());
    const iName = header.indexOf('name');
    const iUnit = header.indexOf('unit');
    if (iName < 0 || iUnit < 0) {
      throw { status: 400, title: 'Validation Error', detail: 'VALIDATION_ERROR: в шапке нет обязательных колонок name и unit' };
    }
    for (let i = 1; i < lines.length; i++) {
      report.totalRows++;
      const cells = lines[i].split(';');
      const name = (cells[iName] ?? '').trim();
      const unit = (cells[iUnit] ?? '').trim().toLowerCase();
      if (!name) {
        report.errors.push({ row: i + 1, field: 'name', message: 'нет названия' });
        continue;
      }
      if (!['кг', 'л', 'шт', 'уп', 'kg', 'l', 'pcs', 'pack'].includes(unit)) {
        report.errors.push({ row: i + 1, field: 'unit', message: `неизвестная единица «${unit}»` });
        continue;
      }
      // Идемпотентность мока: имя уже есть в каталоге → updated.
      const known = ['крупа гречневая', 'молоко', 'яйцо куриное'];
      if (known.includes(name.toLowerCase())) report.updated++; else report.created++;
    }
    return report;
  }
  throw { status: 404, message: 'Not found', detail: `Import route ${path} not implemented` };
}
