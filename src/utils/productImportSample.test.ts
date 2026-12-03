import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, it, expect } from 'vitest';

import { parseCsv } from './csv';
import { validateImport } from './productImport';

/**
 * Задача product-nomenclature, подзадача 9.
 *
 * Образец файла — не декорация: если он сам не проходит проверку, пользователь
 * получит ошибку на первом же опыте и не поверит импорту. Поэтому файл из
 * `docs/examples/` проверяется тестом, а не «на глаз».
 */
describe('docs/examples/products-import-sample.csv', () => {
  const path = resolve(__dirname, '../../docs/examples/products-import-sample.csv');

  it('образец проходит собственную валидацию без единой ошибки', () => {
    const text = readFileSync(path, 'utf-8');
    const r = validateImport(parseCsv(text));

    expect(r.errors).toEqual([]);
    expect(r.valid.length).toBeGreaterThanOrEqual(25);
    expect(r.rejected).toBe(0);
  });

  it('в образце есть PCS с весом штуки (правило не нарушено)', () => {
    const text = readFileSync(path, 'utf-8');
    const r = validateImport(parseCsv(text));
    const pcs = r.valid.filter((x) => x.unit === 'PCS');
    expect(pcs.length).toBeGreaterThan(0);
    for (const p of pcs) {
      expect(p.pieceWeightG).toBeGreaterThan(0);
    }
  });

  it('названия с запятой в кавычках разобраны как одно название', () => {
    const text = readFileSync(path, 'utf-8');
    const r = validateImport(parseCsv(text));
    const withComma = r.valid.find((x) => x.name.includes('Перец болгарский'));
    expect(withComma).toBeDefined();
    expect(withComma!.name).toBe('Перец болгарский, красный');
  });
});
