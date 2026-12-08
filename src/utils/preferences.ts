import type { UnitOfMeasure } from '../types';

/**
 * k864: локальные настройки пользователя («Настройки»).
 * Хранятся на устройстве: серверных эндпоинтов профиля/единиц пока нет.
 */
const KEYS = {
  name: 'pv-settings-name',
  unit: 'pv-settings-unit',
  cookFont: 'pv-settings-cook-font',
  prices: 'pv-settings-prices',
} as const;

export type CookFont = 's' | 'm' | 'l';
export type PricesMode = 'auto' | 'none';

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function write(key: string, value: string | null): void {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* localStorage может быть недоступен */ }
}

export function getStoredName(): string | null {
  const v = read(KEYS.name);
  return v && v.trim() ? v : null;
}

export function setStoredName(name: string): void {
  write(KEYS.name, name.trim());
}

export function getDefaultUnit(): UnitOfMeasure {
  const v = read(KEYS.unit);
  return v === 'L' || v === 'PCS' || v === 'PACK' || v === 'KG' ? v : 'KG';
}

export function setDefaultUnit(unit: UnitOfMeasure): void {
  write(KEYS.unit, unit);
}

export function getCookFont(): CookFont {
  const v = read(KEYS.cookFont);
  return v === 's' || v === 'l' ? v : 'm';
}

export function setCookFont(font: CookFont): void {
  write(KEYS.cookFont, font);
}

export function getPricesMode(): PricesMode {
  return read(KEYS.prices) === 'none' ? 'none' : 'auto';
}

export function setPricesMode(mode: PricesMode): void {
  write(KEYS.prices, mode);
}
