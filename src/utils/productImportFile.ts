/**
 * k1828: файл импорта товаров — CSV или XLSX.
 *
 * XLSX разбирается в браузере и переводится в CSV: серверный контракт
 * (`CsvParser` + маркер версии `#template-version:N` в первой ячейке) остаётся
 * единственным, бэкенд не знает про формат Excel.
 *
 * Библиотеки: read-excel-file (MIT), write-excel-file (MIT) — решение владельца
 * 12.12.2026; размер в бандле замерен в задаче tasks/catalog-import-xlsx-dnd.md.
 *
 * k1671: обе библиотеки грузятся ЛЕНИВО (dynamic import): они нужны только в момент
 * реального XLSX-действия админа, а не при открытии «Интеграций». Замер до/после
 * (gzip чанка IntegrationsPage) — в tasks/frontend-perf-remainder.md.
 */

/** Что принимает input и drop-зона. .xls не принимаем: read-excel-file читает только .xlsx. */
export const IMPORT_ACCEPT = '.csv,.xlsx';

export type ImportFileKind = 'csv' | 'xlsx';

/** Формат по расширению; null — не наш файл. */
export function importFileKind(name: string): ImportFileKind | null {
  const n = name.toLowerCase();
  if (n.endsWith('.csv')) return 'csv';
  if (n.endsWith('.xlsx')) return 'xlsx';
  return null;
}

/**
 * Ячейка → текст. Даты Excel приходят объектом Date: ISO-дата, а не `String(date)`
 * («Wed Dec 12 …»), иначе в CSV уедет неразбираемая цена/дата.
 */
function cellText(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return String(cell);
}

/** Одна ячейка CSV ';': кавычки, если внутри разделитель, кавычка или перевод строки. */
function csvCell(text: string): string {
  return /[;"\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

/** 2D-массив листа → CSV с ';' (тот же контракт, что у шаблона и CsvParser бэкенда). */
export function rowsToCsv(rows: unknown[][]): string {
  return rows.map((row) => row.map((cell) => csvCell(cellText(cell))).join(';')).join('\r\n') + '\r\n';
}

/** Обратный разбор CSV ';' (шаблон с бэкенда) — для генерации XLSX-шаблона. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ';') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/**
 * Файл импорта → CSV-файл для бэкенда.
 * CSV уходит как есть; XLSX читается (первый лист) и переводится в CSV.
 */
export async function toImportCsv(file: File): Promise<File> {
  if (importFileKind(file.name) === 'csv') return file;
  const { readSheet } = await import('read-excel-file/browser');
  const rows = (await readSheet(file)) as unknown[][];
  const csv = rowsToCsv(rows);
  return new File([csv], file.name.replace(/\.xlsx$/i, '.csv'), { type: 'text/csv' });
}

/**
 * XLSX-шаблон из CSV-шаблона бэкенда: колонки, примеры и маркер версии не дублируются
 * во фронте, а берутся из единственного источника правды.
 */
export async function downloadTemplateXlsx(csvText: string, fileName: string): Promise<void> {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const rows = parseCsv(csvText).map((row) => row.map((value) => ({ value, type: String })));
  await writeExcelFile(rows).toFile(fileName);
}
