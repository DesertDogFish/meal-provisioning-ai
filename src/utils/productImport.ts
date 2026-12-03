import type { ParsedCsv } from './csv';

/**
 * Задача product-nomenclature, подзадача 9 (продолжение).
 *
 * Превращение разобранного CSV в список продуктов для импорта с ПОЛНОЙ
 * проверкой до отправки на сервер. Предпросмотр обязан показывать, что именно
 * будет создано и что не пройдёт — иначе массовый импорт превращается в лотерею.
 *
 * Проверки повторяют серверные (чтобы не слать заведомо битые строки):
 * - обязательны name и unit;
 * - unit ∈ KG | L | PCS | PACK;
 * - PCS/PACK требуют piece_weight_g > 0 (то же правило, что в контракте V43-задачи);
 * - числовые поля — не отрицательные.
 */

export type ImportUnit = 'KG' | 'L' | 'PCS' | 'PACK';

export const IMPORT_COLUMNS = [
  'name',
  'unit',
  'category',
  'kcal',
  'piece_weight_g',
  'pack_size',
] as const;

export interface ImportRow {
  lineNumber: number;
  name: string;
  unit: ImportUnit;
  category: string;
  kcalPer100g: number | null;
  pieceWeightG: number | null;
  packSize: number | null;
}

export interface ImportRowError {
  lineNumber: number;
  field: string;
  message: string;
  value: string;
}

export interface ValidationResult {
  valid: ImportRow[];
  errors: ImportRowError[];
  /** Сколько строк отклонено целиком (из-за ошибок). */
  rejected: number;
}

const UNITS: readonly ImportUnit[] = ['KG', 'L', 'PCS', 'PACK'];

/** Номер строки в файле: +2 (заголовок и нумерация с 1). */
const fileLine = (index: number) => index + 2;

const num = (raw: string): number | null => {
  if (raw == null || raw.trim() === '') return null;
  // Excel по-русски пишет десятичную запятую — «2,5» это 2.5, а не 25.
  const v = Number(raw.trim().replace(',', '.'));
  return Number.isFinite(v) ? v : null;
};

/**
 * Проверить разобранный CSV.
 *
 * @param csv результат {@link parseCsv}
 */
export function validateImport(csv: ParsedCsv): ValidationResult {
  const errors: ImportRowError[] = [];
  const valid: ImportRow[] = [];

  // Обязательные колонки: без них файл бессмысленно проверять построчно.
  const idx = (col: string) => csv.header.indexOf(col);
  for (const required of ['name', 'unit']) {
    if (idx(required) === -1) {
      errors.push({
        lineNumber: 1,
        field: required,
        message: `В заголовке нет колонки «${required}»`,
        value: csv.header.join(', '),
      });
    }
  }
  if (errors.length > 0) {
    return { valid, errors, rejected: csv.rows.length };
  }

  csv.rows.forEach((row, i) => {
    const line = fileLine(i);
    const before = errors.length;

    const name = (row[idx('name')] ?? '').trim();
    const unitRaw = (row[idx('unit')] ?? '').trim().toUpperCase();
    const category = idx('category') >= 0 ? (row[idx('category')] ?? '').trim() : '';
    const kcalRaw = idx('kcal') >= 0 ? (row[idx('kcal')] ?? '') : '';
    const pwRaw = idx('piece_weight_g') >= 0 ? (row[idx('piece_weight_g')] ?? '') : '';
    const psRaw = idx('pack_size') >= 0 ? (row[idx('pack_size')] ?? '') : '';

    if (!name) {
      errors.push({ lineNumber: line, field: 'name', message: 'Название пустое', value: name });
    } else if (name.length > 255) {
      errors.push({ lineNumber: line, field: 'name', message: 'Название длиннее 255', value: name });
    }

    const unit = UNITS.find((u) => u === unitRaw);
    if (!unit) {
      errors.push({
        lineNumber: line,
        field: 'unit',
        message: `Единица должна быть одна из ${UNITS.join(', ')}`,
        value: unitRaw,
      });
    }

    const pieceWeightG = num(pwRaw);
    if (pwRaw.trim() !== '' && pieceWeightG === null) {
      errors.push({
        lineNumber: line, field: 'piece_weight_g', message: 'Не число', value: pwRaw,
      });
    }
    // Правило задания: PCS/PACK без веса штуки ломают конвертацию в граммы молча.
    if (unit && (unit === 'PCS' || unit === 'PACK')) {
      if (pieceWeightG === null) {
        errors.push({
          lineNumber: line, field: 'piece_weight_g',
          message: `Для ${unit} нужен вес штуки (piece_weight_g > 0)`, value: pwRaw,
        });
      } else if (pieceWeightG <= 0) {
        errors.push({
          lineNumber: line, field: 'piece_weight_g',
          message: 'Вес штуки должен быть больше нуля', value: pwRaw,
        });
      }
    }

    const kcalPer100g = num(kcalRaw);
    if (kcalRaw.trim() !== '' && kcalPer100g === null) {
      errors.push({ lineNumber: line, field: 'kcal', message: 'Не число', value: kcalRaw });
    } else if (kcalPer100g !== null && (kcalPer100g < 0 || kcalPer100g > 900)) {
      // 900 ккал/100 г — предел для любого пищевого продукта (чистый жир ~900).
      errors.push({
        lineNumber: line, field: 'kcal',
        message: 'Калорийность вне разумного диапазона 0–900',
        value: kcalRaw,
      });
    }

    const packSize = num(psRaw);
    if (psRaw.trim() !== '' && (packSize === null || packSize <= 0)) {
      errors.push({
        lineNumber: line, field: 'pack_size',
        message: 'Фасовка должна быть положительным числом', value: psRaw,
      });
    }

    // Строка добавляется только целиком валидной — частично верных импортов не делаем.
    if (errors.length === before && unit) {
      valid.push({
        lineNumber: line,
        name,
        unit,
        category: category || 'Прочее',
        kcalPer100g,
        pieceWeightG,
        packSize,
      });
    }
  });

  return { valid, errors, rejected: csv.rows.length - valid.length };
}
