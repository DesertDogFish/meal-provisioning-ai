import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import {
  getStoredName,
  setStoredName,
  getDefaultUnit,
  setDefaultUnit,
  getCookFont,
  setCookFont,
  getPricesMode,
  setPricesMode,
} from './preferences';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('preferences — локальные настройки (k864)', () => {
  it('имя: пусто → null, сохранённое → с обрезкой пробелов', () => {
    expect(getStoredName()).toBeNull();
    setStoredName('  Пётр  ');
    expect(localStorage.getItem('pv-settings-name')).toBe('Пётр');
    expect(getStoredName()).toBe('Пётр');
  });

  it('имя из одних пробелов считается пустым', () => {
    localStorage.setItem('pv-settings-name', '   ');
    expect(getStoredName()).toBeNull();
  });

  it('единица по умолчанию: KG, валидные значения читаются, мусор → KG', () => {
    expect(getDefaultUnit()).toBe('KG');
    for (const unit of ['L', 'PCS', 'PACK', 'KG'] as const) {
      setDefaultUnit(unit);
      expect(getDefaultUnit()).toBe(unit);
    }
    localStorage.setItem('pv-settings-unit', 'TONNA');
    expect(getDefaultUnit()).toBe('KG');
  });

  it('шрифт готовки: m по умолчанию, s/l читаются, мусор → m', () => {
    expect(getCookFont()).toBe('m');
    setCookFont('s');
    expect(getCookFont()).toBe('s');
    setCookFont('l');
    expect(getCookFont()).toBe('l');
    localStorage.setItem('pv-settings-cook-font', 'xl');
    expect(getCookFont()).toBe('m');
  });

  it('режим цен: auto по умолчанию, none читается, мусор → auto', () => {
    expect(getPricesMode()).toBe('auto');
    setPricesMode('none');
    expect(getPricesMode()).toBe('none');
    localStorage.setItem('pv-settings-prices', 'sometimes');
    expect(getPricesMode()).toBe('auto');
    setPricesMode('auto');
    expect(getPricesMode()).toBe('auto');
  });

  it('недоступный localStorage не роняет чтение и запись', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    expect(getStoredName()).toBeNull();
    expect(getDefaultUnit()).toBe('KG');
    expect(getCookFont()).toBe('m');
    expect(getPricesMode()).toBe('auto');
    vi.restoreAllMocks();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    expect(() => setStoredName('Пётр')).not.toThrow();
    expect(() => setDefaultUnit('L')).not.toThrow();
    expect(() => setCookFont('l')).not.toThrow();
    expect(() => setPricesMode('none')).not.toThrow();
  });
});
