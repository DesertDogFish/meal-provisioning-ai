/**
 * k1645: снимок mock-состояния и миграция формата документа (без IndexedDB).
 *
 * Проверяем главное, ради чего задача: состояние «как было» после снимка +
 * применения (каталог продуктов/рецептов, походы, отметки, чеки, правки),
 * восстановление счётчиков id и перенос документа v1 (только правки) на v2.
 */

import { describe, it, expect, beforeEach } from 'vitest';

import type { Ingredient, Recipe, Trip } from '../types';

import {
  MOCK_SEED_VERSION,
  MOCK_STATE_SCHEMA_VERSION,
  applyMockStateDocument,
  captureMockState,
  resetMockStateToSeed,
} from './mockStateSnapshot';
import {
  checklistBought,
  manualItems,
  nextSubstitutionSeq,
  priceOverrides,
  products,
  recipes,
  snapshotMockSequences,
  substitutions,
  trips,
} from './mockState';

const byId = (id: string) => {
  const trip = trips.find(t => t.id === id);
  if (!trip) throw new Error(`нет похода ${id}`);
  // checksGrandTotal живёт на походе как доп. поле контракта TripDetail
  return trip as Trip & { checksGrandTotal?: number | null };
};

/** Правка похода без мутации сид-объекта (сид общий с `mockData`, его не портим). */
function patchTrip(id: string, patch: Partial<Trip> & { checksGrandTotal?: number }): void {
  const index = trips.findIndex(t => t.id === id);
  trips[index] = { ...trips[index], ...patch };
}

/** Правка продукта «как пользовательскую» — заменой элемента, не мутацией сида. */
function patchProductName(index: number, name: string): void {
  products[index] = { ...products[index], name, updatedAt: '2026-12-10' } as Ingredient;
}

beforeEach(() => {
  resetMockStateToSeed();
});

describe('SNAP-01: снимок и восстановление всего состояния', () => {
  it('каталог, рецепты, походы, отметки, чеки и правки возвращаются как были', () => {
    const seedProducts = products.length;
    const seedRecipes = recipes.length;

    // пользовательские данные, которые терялись после reload
    products.push({
      id: 'ing-manual-1', name: 'Аптечка', unit: 'PCS', category: 'Прочее',
      createdAt: '2026-12-10', updatedAt: '2026-12-10',
    } as Ingredient);
    recipes.push({
      id: 'rec-manual-1', name: 'Каша походная', mealType: 'BREAKFAST', baseServings: 2,
      source: 'MANUAL', ingredients: [{ ingredientId: 'ing1', amount: 0.5 }],
      createdAt: '2026-12-10', updatedAt: '2026-12-10',
    } as Recipe);
    checklistBought['trip1'] = [{ ingredientId: 'ing1', neededStamp: 1000 }];
    priceOverrides['trip1'] = { ing2: { actualPrice: 199.9, comment: 'акция' } };
    manualItems['trip1'] = [{
      id: 'mi-1', tripId: 'trip1', dayId: null, ingredientId: 'ing1', ingredientName: 'Гречка',
      unit: 'KG', amount: 1, createdAt: '2026-12-10',
    }];
    substitutions['trip1'] = [{
      id: 'sub-4', recipeId: 'rec1', fromIngredientId: 'ing1', toIngredientId: 'ing2',
      amountPerServing: 0.1, ratio: 1, added: false,
    }];
    patchTrip('trip1', { menuApproved: true, checksGrandTotal: 5000 });

    const document = captureMockState();

    // «перезагрузка»: состояние вернулось к демо-сиду
    resetMockStateToSeed();
    expect(products.length).toBe(seedProducts);
    expect(recipes.length).toBe(seedRecipes);
    expect(checklistBought['trip1']).toBeUndefined();
    expect(byId('trip1').checksGrandTotal).toBeUndefined();

    const result = applyMockStateDocument(document);

    expect(result.applied).toBe(true);
    expect(result.sections).toEqual(expect.arrayContaining([
      'products', 'recipes', 'trips', 'checklistBought', 'priceOverrides',
      'substitutions', 'manualItems', 'sequences',
    ]));
    expect(products.some(p => p.id === 'ing-manual-1')).toBe(true);
    expect(recipes.some(r => r.id === 'rec-manual-1')).toBe(true);
    expect(checklistBought['trip1']).toEqual([{ ingredientId: 'ing1', neededStamp: 1000 }]);
    expect(priceOverrides['trip1']).toEqual({ ing2: { actualPrice: 199.9, comment: 'акция' } });
    expect(byId('trip1').checksGrandTotal).toBe(5000);
    expect(manualItems['trip1']?.[0]?.id).toBe('mi-1');
    expect(substitutions['trip1']?.[0]?.id).toBe('sub-4');
  });

  it('применение идёт IN PLACE: живые привязки импортёров не рвутся', () => {
    const productsRef = products;
    const tripsRef = trips;
    patchTrip('trip1', { notes: 'правка пользователя' });
    const document = captureMockState();

    resetMockStateToSeed();
    applyMockStateDocument(document);

    // Тот же объект массива (иначе mockTrips/mockState держали бы старые ссылки)
    expect(products).toBe(productsRef);
    expect(trips).toBe(tripsRef);
    expect(byId('trip1').notes).toBe('правка пользователя');
  });

  it('снимок — глубокая копия: поздние мутации в документ не попадают', () => {
    patchProductName(0, 'Имя до снимка');
    const document = captureMockState();
    patchProductName(0, 'Имя после снимка');

    resetMockStateToSeed();
    applyMockStateDocument(document);

    expect(products[0].name).toBe('Имя до снимка');
  });

  it('счётчики id поднимаются до максимума восстановленных строк', () => {
    const document = captureMockState();
    document.data.substitutions = {
      trip1: [{
        id: 'sub-42', recipeId: 'rec1', fromIngredientId: 'ing1', toIngredientId: 'ing2',
        amountPerServing: 0.1, ratio: 1, added: false,
      }],
    };
    document.data.sequences = { substitution: 1, removed: 1, manual: 1 };

    resetMockStateToSeed();
    applyMockStateDocument(document);

    expect(snapshotMockSequences().substitution).toBeGreaterThanOrEqual(42);
    expect(nextSubstitutionSeq()).toBeGreaterThan(42);
  });
});

describe('SNAP-02: миграция формата документа', () => {
  it('документ v1 (только правки) применяется поверх демо-сида', () => {
    resetMockStateToSeed();
    const seedProducts = products.length;

    const result = applyMockStateDocument({
      schemaVersion: 1,
      data: {
        checklistBought: { trip1: [{ ingredientId: 'ing1', neededStamp: 1000 }] },
        priceOverrides: { trip1: { ing1: { actualPrice: 99 } } },
        substitutions: {
          trip1: [{
            id: 'sub-3', recipeId: 'rec1', fromIngredientId: 'ing1', toIngredientId: 'ing2',
            amountPerServing: 0.1, ratio: 1, added: false,
          }],
        },
      },
    });

    expect(result.applied).toBe(true);
    expect(result.migratedFrom).toBe(1);
    // каталог пришёл из сида (v1 его не хранил) — не пустой и не «схлопнутый»
    expect(products.length).toBe(seedProducts);
    expect(recipes.length).toBeGreaterThan(0);
    expect(trips.map(t => t.id)).toEqual(expect.arrayContaining(['trip1', 'trip2']));
    // пользовательские правки сохранены
    expect(checklistBought['trip1']).toEqual([{ ingredientId: 'ing1', neededStamp: 1000 }]);
    expect(priceOverrides['trip1']?.ing1?.actualPrice).toBe(99);
    expect(substitutions['trip1']?.[0]?.id).toBe('sub-3');
  });

  it('документ текущей версии не помечается миграцией', () => {
    const document = captureMockState();
    const result = applyMockStateDocument(document);

    expect(result.applied).toBe(true);
    expect(result.migratedFrom).toBeUndefined();
    expect(document.schemaVersion).toBe(MOCK_STATE_SCHEMA_VERSION);
  });

  it('документ из будущей версии НЕ применяется — мок остаётся на сиде', () => {
    const before = products.length;
    const result = applyMockStateDocument({
      schemaVersion: MOCK_STATE_SCHEMA_VERSION + 1,
      data: { products: [] },
    });

    expect(result.applied).toBe(false);
    expect(result.reason).toBe('future');
    expect(products.length).toBe(before);
  });

  it('битый документ НЕ применяется и не роняет состояние', () => {
    expect(applyMockStateDocument(null).applied).toBe(false);
    expect(applyMockStateDocument('не документ').applied).toBe(false);
    expect(applyMockStateDocument({ schemaVersion: 2, data: 'строка' }).applied).toBe(false);
    expect(products.length).toBeGreaterThan(0);
  });
});

/**
 * k1646: демо-каталог обновился (новый сид, k1688) — установка с сохранённым
 * документом обязана увидеть его, не потеряв пользовательские данные.
 */
describe('SNAP-03: версия демо-сида в документе (k1646)', () => {
  it('снимок помечен текущей версией сида', () => {
    const document = captureMockState();
    expect(document.seedVersion).toBe(MOCK_SEED_VERSION);
  });

  it('старый seedVersion → каталог из нового сида, правки и ручные позиции целы', () => {
    const seedId = products[0].id;
    const seedName = products[0].name;
    const seedProducts = products.length;

    // пользовательские данные, которые обновление каталога трогать не должно
    products.push({
      id: 'ing-manual-seed-bump', name: 'Аптечка', unit: 'PCS', category: 'Прочее',
      createdAt: '2026-12-10', updatedAt: '2026-12-10',
    } as Ingredient);
    checklistBought['trip1'] = [{ ingredientId: 'ing1', neededStamp: 1000 }];
    patchTrip('trip1', { checksGrandTotal: 4200 });

    const document = captureMockState();
    // «документ из прошлого релиза»: каталог старый (в сиде появились новые позиции,
    // у существующей изменилось имя), seedVersion ещё не было
    document.seedVersion = 0;
    document.data.products = document.data.products.map(p =>
      (p as Ingredient).id === seedId ? { ...(p as Ingredient), name: 'УСТАРЕВШЕЕ ИМЯ' } : p,
    );
    expect(document.data.products.length).toBe(seedProducts + 1);

    resetMockStateToSeed();
    const result = applyMockStateDocument(document);

    expect(result.applied).toBe(true);
    expect(result.refreshedFromSeed).toBe(true);
    expect(result.savedSeedVersion).toBe(0);
    // каталог — из текущего сида: имя вернулось сидовое, faux-правка не сохранилась
    expect(products.find(p => p.id === seedId)?.name).toBe(seedName);
    expect(products.length).toBe(seedProducts + 1);
    // созданная вручную позиция и отметки/чеки пережили обновление каталога
    expect(products.some(p => p.id === 'ing-manual-seed-bump')).toBe(true);
    expect(checklistBought['trip1']).toEqual([{ ingredientId: 'ing1', neededStamp: 1000 }]);
    expect(byId('trip1').checksGrandTotal).toBe(4200);
  });

  it('документ с текущим seedVersion каталог не пересобирает', () => {
    patchProductName(0, 'Имя, которое должно остаться');
    const document = captureMockState();

    resetMockStateToSeed();
    const result = applyMockStateDocument(document);

    expect(result.refreshedFromSeed).toBe(false);
    expect(products[0].name).toBe('Имя, которое должно остаться');
  });
});
