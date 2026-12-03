/**
 * Задача product-nomenclature (tasks/product-nomenclature.md), подзадача 9.
 *
 * Разбор CSV для массового заведения продуктов. Зачем свой парсер, а не split(','):
 * названия продуктов в реальности содержат запятые и кавычки («Масло сливочное,
 * 82,5%», «Сыр "Российский"»), и наивный split превратит одну позицию в три.
 *
 * Поддержано:
 * - кавычки с экранированием `""` внутри;
 * - переводы строк ВНУТРИ кавычек (одна ячейка на несколько строк);
 * - разделитель `,` или `;` (Excel по-русски сохраняет точку с запятой);
 * - BOM в начале файла (Excel добавляет его молча);
 * - CRLF и LF.
 */

export interface ParsedCsv {
  /** Заголовок как есть (с обрезанными пробелами). */
  header: string[];
  /** Строки данных; длина может быть меньше заголовка — это норма. */
  rows: string[][];
}

const BOM = '\uFEFF';

/** Определить разделитель по первой строке: побеждает тот, что встречается чаще. */
export function detectDelimiter(firstLine: string): ',' | ';' {
  const commas = (firstLine.match(/,/g) ?? []).length;
  const semicolons = (firstLine.match(/;/g) ?? []).length;
  return semicolons > commas ? ';' : ',';
}

/**
 * Разобрать CSV целиком.
 *
 * @throws Error если файл пуст
 */
export function parseCsv(text: string): ParsedCsv {
  let src = text;
  if (src.charCodeAt(0) === BOM.charCodeAt(0)) src = src.slice(1);
  if (!src.trim()) throw new Error('Файл пуст');

  // Разделитель определяем по первой НЕпустой строке
  const firstLine = src.split(/\r?\n/).find((l) => l.trim()) ?? '';
  const delim = detectDelimiter(firstLine);

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];

    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          // экранированная кавычка внутри значения
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\r') {
      // CRLF: \n обработается следующим символом
    } else {
      cell += ch;
    }
  }

  // последняя ячейка/строка без завершающего перевода строки
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (nonEmpty.length === 0) throw new Error('Файл пуст');

  const header = nonEmpty[0].map((h) => h.trim());
  const data = nonEmpty.slice(1).map((r) => {
    // выравниваем длину по заголовку, чтобы индексирование не падало
    const out = r.slice(0, header.length).map((c) => c.trim());
    while (out.length < header.length) out.push('');
    return out;
  });

  return { header, rows: data };
}
