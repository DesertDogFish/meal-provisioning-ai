import { describe, it, expect } from 'vitest';

import { manualForDay, manualForTrip } from '../utils/manualItems';

import { normalizeManualItem } from './tripManualItems';

/**
 * C4 (#7): «Продукты к дню: после добавления продукта его сразу не видно в модале,
 * видно только после переоткрытия».
 *
 * Корень: бэкенд `ManualItemResponse` держит `Long id/tripId/dayId`, то есть
 * отдаёт ЧИСЛА, а мок — строки. Фронтовый TripManualItem объявляет dayId: string,
 * фильтры сравнивают String(i.dayId ?? '') === String(dayId) — казалось бы, спасает,
 * но `manualForTrip` проверяет `i.dayId == null || i.dayId === ''`, и числовой
 * dayId (например 3) там не отсекается только потому, что сравнивается с '',
 * а вот день-поиск работал непредсказуемо при несовпадении представлений.
 * Главное: тип обещал string, приходило number — TypeScript этого не видел.
 *
 * Контракт нормализации: числа → строки, null/undefined/'' → null.
 */
describe('normalizeManualItem (C4)', () => {
  it('числовые id бэкенда превращаются в строки', () => {
    const item = normalizeManualItem({
      id: 12, tripId: 3, dayId: 7, ingredientId: 40,
      ingredientName: 'Соль', unit: 'KG', amount: 1.5,
    });

    expect(item.id).toBe('12');
    expect(item.tripId).toBe('3');
    expect(item.dayId).toBe('7');
    expect(item.ingredientId).toBe('40');
    expect(item.amount).toBe(1.5);
  });

  it('dayId = null (позиция на поход) остаётся null', () => {
    expect(normalizeManualItem({ id: 1, tripId: 1, dayId: null, ingredientId: 1, amount: 1 }).dayId).toBeNull();
  });

  it('dayId = "" и отсутствие поля → null', () => {
    expect(normalizeManualItem({ dayId: '' }).dayId).toBeNull();
    expect(normalizeManualItem({}).dayId).toBeNull();
  });

  it('позиция дня с числовым dayId находится фильтром дня (корень C4)', () => {
    const items = [
      normalizeManualItem({ id: 1, tripId: 1, dayId: 7, ingredientId: 40, ingredientName: 'Соль', amount: 1 }),
      normalizeManualItem({ id: 2, tripId: 1, dayId: null, ingredientId: 41, ingredientName: 'Антисептик', amount: 1 }),
    ];

    expect(manualForDay(items, '7').map(i => i.id)).toEqual(['1']);
    expect(manualForTrip(items).map(i => i.id)).toEqual(['2']);
  });

  it('мок (строки) и бэкенд (числа) дают одинаковый результат нормализации', () => {
    const fromMock = normalizeManualItem({ id: '1', tripId: '2', dayId: '3', ingredientId: '4', amount: 2 });
    const fromBackend = normalizeManualItem({ id: 1, tripId: 2, dayId: 3, ingredientId: 4, amount: 2 });

    expect(fromMock).toEqual(fromBackend);
  });

  it('unit по умолчанию не ломается при отсутствии', () => {
    expect(normalizeManualItem({ id: 1 }).unit).toBe('PCS');
  });
});
