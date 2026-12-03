import { describe, it, expect } from 'vitest';

import { detectDelimiter, parseCsv } from './csv';
import { validateImport } from './productImport';

/**
 * Задача product-nomenclature, подзадача 9.
 *
 * Главное здесь — капканы реальных файлов: запятые внутри названий, кавычки,
 * Excel-разделитель «;», BOM, CRLF. Наивный split(',') ломается на каждом из них.
 */
describe('parseCsv — разбор файла номенклатуры', () => {
  it('простой файл с запятой', () => {
    const r = parseCsv('name,unit,kcal\nМорковь,KG,35\nЯйцо,PCS,155');
    expect(r.header).toEqual(['name', 'unit', 'kcal']);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toEqual(['Морковь', 'KG', '35']);
  });

  it('кавычки защищают запятую внутри названия', () => {
    const r = parseCsv('name,unit\n"Масло сливочное, 82,5%",KG');
    // наивный split(',') сделал бы 3 колонки и потерял название
    expect(r.rows[0][0]).toBe('Масло сливочное, 82,5%');
    expect(r.rows[0][1]).toBe('KG');
  });

  it('экранированные кавычки внутри значения', () => {
    const r = parseCsv('name,unit\n"Сыр ""Российский""",KG');
    expect(r.rows[0][0]).toBe('Сыр "Российский"');
  });

  it('точка с запятой как разделитель (Excel по-русски)', () => {
    const r = parseCsv('name;unit;kcal\nКартофель;KG;77');
    expect(r.header).toEqual(['name', 'unit', 'kcal']);
    expect(r.rows[0]).toEqual(['Картофель', 'KG', '77']);
  });

  it('BOM в начале файла не попадает в заголовок', () => {
    const r = parseCsv('\uFEFFname,unit\nСоль,KG');
    expect(r.header[0]).toBe('name');
  });

  it('CRLF не оставляет \\r в значениях', () => {
    const r = parseCsv('name,unit\r\nСоль,KG\r\n');
    expect(r.rows[0]).toEqual(['Соль', 'KG']);
  });

  it('перевод строки внутри кавычек — одна ячейка', () => {
    const r = parseCsv('name,note\n"Соль\nЭкстра",x');
    expect(r.rows[0][0]).toBe('Соль\nЭкстра');
  });

  it('пустой файл — понятная ошибка', () => {
    expect(() => parseCsv('')).toThrow(/пуст/i);
    expect(() => parseCsv('   \n  ')).toThrow(/пуст/i);
  });

  it('недостающие ячейки выравниваются по заголовку', () => {
    const r = parseCsv('name,unit,kcal\nСоль,KG');
    expect(r.rows[0]).toEqual(['Соль', 'KG', '']);
  });
});

describe('detectDelimiter', () => {
  it('выбирает по частоте', () => {
    expect(detectDelimiter('a;b;c')).toBe(';');
    expect(detectDelimiter('a,b,c')).toBe(',');
    expect(detectDelimiter('a,b;c;d')).toBe(';');
  });
});

describe('validateImport — проверка строк до отправки', () => {
  const run = (csv: string) => validateImport(parseCsv(csv));

  it('валидные строки проходят', () => {
    // Для PCS обязателен вес штуки — это правило задачи, поэтому он в фикстуре.
    const r = run('name,unit,kcal,piece_weight_g\nМорковь,KG,35,\nЯйцо,PCS,155,55');
    expect(r.valid).toHaveLength(2);
    expect(r.errors).toHaveLength(0);
  });

  it('PCS без веса штуки — ошибка с номером строки', () => {
    const r = run('name,unit,piece_weight_g\nЯйцо,PCS,');
    expect(r.valid).toHaveLength(0);
    expect(r.errors[0].field).toBe('piece_weight_g');
    expect(r.errors[0].lineNumber).toBe(2); // строка 1 — заголовок
    expect(r.errors[0].message).toContain('вес штуки');
  });

  it('KG без веса штуки — допустимо', () => {
    const r = run('name,unit,piece_weight_g\nМука,KG,');
    expect(r.valid).toHaveLength(1);
    expect(r.errors).toHaveLength(0);
  });

  it('неизвестная единица отклоняется', () => {
    const r = run('name,unit\nСоль,ТОННА');
    expect(r.errors[0].field).toBe('unit');
  });

  it('калорийность вне диапазона отклоняется', () => {
    const r = run('name,unit,kcal\nНечто,KG,5000');
    expect(r.errors[0].field).toBe('kcal');
  });

  it('нижний регистр единицы принимается', () => {
    const r = run('name,unit\nМука,kg');
    expect(r.valid[0].unit).toBe('KG');
  });

  it('десятичная запятая в Excel-стиле: 2,5 — это 2.5', () => {
    const r = run('name,unit;pack_size\nМасло;KG;2,5'.replace(',', ';'));
    expect(r.errors).toHaveLength(0);
    expect(r.valid[0].packSize).toBe(2.5);
  });

  it('нет обязательной колонки — одна понятная ошибка вместо мусора', () => {
    const r = run('название,единица\nСоль,KG');
    expect(r.valid).toHaveLength(0);
    expect(r.errors[0].lineNumber).toBe(1);
    expect(r.errors[0].message).toContain('name');
  });

  it('частичный файл: валидные проходят, битые попадают в отчёт', () => {
    const r = run('name,unit,piece_weight_g\nМука,KG,\nЯйцо,PCS,\nСахар,KG,');
    expect(r.valid.map((v) => v.name)).toEqual(['Мука', 'Сахар']);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].lineNumber).toBe(3);
  });
});
