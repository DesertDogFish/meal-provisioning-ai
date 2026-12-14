/* eslint-disable @typescript-eslint/no-explicit-any -- граница mock: тело/ответ как есть */
import type { ProductImportServiceReport } from './mockProductImportTypes';

/**
 * k708 / k1657: mock-импорт CSV — паритет с `ProductImportService` (бэкенд), а не вольная копия.
 * Контракт: первая ячейка каждой строки — маркер `#template-version:N` (единственный
 * источник истины — `TEMPLATE_VERSION` бэкенда). Без маркера или с чужой версией файл
 * отвергается целиком (400) до построчной валидации, как и на сервере.
 */
const TEMPLATE_VERSION = '1';
const VERSION_MARKER = `#template-version:${TEMPLATE_VERSION}`;
const TEMPLATE_HEADER = ['name', 'category', 'unit', 'price', 'pieceWeightG', 'emis_code'];
const TEMPLATE_EXAMPLES = [
  ['Крупа гречневая', 'Крупы', 'кг', '92', '', ''],
  ['Молоко 3,2%', 'Молочное', 'л', '89,90', '', ''],
  ['Батон нарезной', 'Хлеб', 'шт', '35', '400', ''],
];
const VALID_UNITS = ['кг', 'л', 'шт', 'уп', 'kg', 'l', 'pcs', 'pack'];
const HINT = 'Скачайте актуальный шаблон через GET /admin/products/import-template';

const validationError = (detail: string) => ({ status: 400, title: 'Validation Error', detail });

/** Шаблон для скачивания: BOM + шапка + примеры; маркер первой ячейкой каждой строки — как на бэкенде. */
export function templateCsv(): string {
  const rows = [TEMPLATE_HEADER, ...TEMPLATE_EXAMPLES];
  return '\uFEFF' + rows.map((r) => [VERSION_MARKER, ...r].join(';')).join('\r\n') + '\r\n';
}

/**
 * Версия шаблона: маркер первой ячейки шапки. Сообщения совпадают с бэкендом дословно —
 * пользователь должен видеть один и тот же текст в моке и в прод-режиме.
 */
function validateTemplateVersion(firstCell: string): void {
  const expected = VERSION_MARKER;
  const first = firstCell.trim();
  if (!first) {
    throw validationError(`VALIDATION_ERROR: в файле не указана версия шаблона — ожидалась первая ячейка шапки «${expected}». ${HINT}`);
  }
  if (!first.startsWith('#template-version:')) {
    throw validationError(`VALIDATION_ERROR: в файле не указана версия шаблона — ожидалась первая ячейка шапки «${expected}», найдено «${first}». ${HINT}`);
  }
  const actual = first.substring('#template-version:'.length).trim();
  if (actual !== TEMPLATE_VERSION) {
    throw validationError(`VALIDATION_ERROR: версия шаблона не подходит — ожидалась «${expected}» (версия ${TEMPLATE_VERSION}), в файле «${first}» (версия ${actual}). ${HINT}`);
  }
}

/** Убрать ведущую ячейку-маркер, если она есть (как withoutVersionMarker бэкенда). */
function withoutVersionMarker(cells: string[]): string[] {
  return cells.length > 0 && (cells[0] ?? '').trim().startsWith('#template-version:')
    ? cells.slice(1)
    : cells;
}

export function handleProductImport(method: string, path: string, body?: unknown): unknown {
  const payload = body as { __file?: { text?: string } } | undefined;
  if (path === '/admin/products/import-template' && method === 'GET') {
    return templateCsv();
  }
  if (path === '/admin/products/import' && method === 'POST') {
    const text = String(payload?.__file?.text ?? '');
    const report: ProductImportServiceReport = { totalRows: 0, created: 0, updated: 0, skipped: 0, errors: [], warnings: [] };
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
    if (lines.length === 0) {
      throw validationError('VALIDATION_ERROR: файл пуст');
    }
    // Маркер снимается с шапки и со строк, где он есть (как withoutVersionMarker бэкенда):
    // иначе у строк без маркера сдвинутся индексы колонок.
    const rows = lines.map((l) => l.split(';'));
    validateTemplateVersion(rows[0][0] ?? '');
    const header = withoutVersionMarker(rows[0]).map((h) => h.trim().toLowerCase());
    const iName = header.indexOf('name');
    const iUnit = header.indexOf('unit');
    if (iName < 0 || iUnit < 0) {
      throw validationError('VALIDATION_ERROR: в шапке нет обязательных колонок name и unit');
    }
    for (let i = 1; i < rows.length; i++) {
      report.totalRows++;
      const cells = withoutVersionMarker(rows[i]);
      const name = (cells[iName] ?? '').trim();
      const unit = (cells[iUnit] ?? '').trim().toLowerCase();
      if (!name) {
        report.errors.push({ row: i + 1, field: 'name', message: 'нет названия' });
        continue;
      }
      if (!VALID_UNITS.includes(unit)) {
        report.errors.push({ row: i + 1, field: 'unit', message: `неизвестная единица «${unit}»` });
        continue;
      }
      // Идемпотентность мока: имя уже есть в каталоге → updated.
      // Совпадает с примерами шаблона: скачанный шаблон без правок идёт как «обновление»,
      // как и на бэкенде (downloadedTemplateImportsCleanly). Батон — новый.
      const known = ['крупа гречневая', 'молоко 3,2%', 'яйцо куриное'];
      if (known.includes(name.toLowerCase())) report.updated++; else report.created++;
    }
    return report;
  }
  throw { status: 404, message: 'Not found', detail: `Import route ${path} not implemented` };
}
