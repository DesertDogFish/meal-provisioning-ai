/// <reference types="vitest/globals" />
/**
 * k1681 (mock-паритет): изменение состава/меню/закупки снимает
 * `shoppingApproved` (как backend снимает `shopping_approved_at`).
 *
 * Проверяем точки, доступные моку: правка дня, исключение, правка количества;
 * идемпотентный повтор того же набора/числа утверждение не снимает.
 */
import { describe, it, expect, beforeEach } from 'vitest';

import { mockServer } from './mockServer';

function req<T>(method: string, path: string, body?: unknown): T {
  return mockServer.handleRequest<T>(method, path, body);
}

const OWNER_TOKEN = 'mock-access-token-2';
const TRIP = 'trip1';

interface MockMeal { id: string; mealType?: string; peopleOverride?: number }
interface MockDay { id: string; peopleOverride?: number; meals?: MockMeal[] }
interface MockTripFlags { menuApproved?: boolean; shoppingApproved?: boolean; days?: MockDay[] }
interface MockCompositionItem {
  ingredientId: string | number;
  state: string;
  ratio?: number | null;
  effectiveAmount?: number | null;
}
interface MockCompositionSub { fromIngredientId: string | number; toIngredientId: string | number; ratio?: number }
interface MockComposition { recipeId: string; items: MockCompositionItem[]; substitutions: MockCompositionSub[] }

const tripOf = () => req<MockTripFlags>('GET', `/trips/${TRIP}`);
const firstDay = (): MockDay => {
  const day = tripOf().days?.[0];
  if (!day) throw new Error('в моке нет дня похода');
  return day;
};
const firstMeal = (day: MockDay): MockMeal => {
  const meal = day.meals?.[0];
  if (!meal) throw new Error('в моке нет приёма пищи');
  return meal;
};
/** Наблюдаемое утверждение читаем из похода, а не из внутренних полей мока. */
const expectFlags = (expected: boolean, point: string) => {
  const trip = tripOf();
  expect({ menu: trip.menuApproved ?? false, shopping: trip.shoppingApproved ?? false }, point)
    .toEqual({ menu: expected, shopping: expected });
};
const compositionOf = (mealId: string) =>
  req<MockComposition>('GET', `/trips/${TRIP}/meals/${mealId}/composition`);
/** Полное тело PUT composition из текущего ответа GET (то же состояние = повтор). */
const compositionBody = (c: MockComposition) => ({
  items: c.items.map((it) => {
    if (it.state === 'SCALED') {
      return it.ratio != null
        ? { ingredientId: it.ingredientId, state: 'SCALED', ratio: it.ratio }
        : { ingredientId: it.ingredientId, state: 'SCALED', amount: it.effectiveAmount };
    }
    if (it.state === 'EXTRA') return { ingredientId: it.ingredientId, state: 'EXTRA', amount: it.effectiveAmount };
    return { ingredientId: it.ingredientId, state: it.state };
  }),
  substitutions: c.substitutions.map((s) => ({
    fromIngredientId: s.fromIngredientId,
    toIngredientId: s.toIngredientId,
    ratio: s.ratio,
  })),
});

/** Утверждения: ставим только выключенные (POST — toggle). */
function ensureApproved() {
  let trip = req<any>('GET', `/trips/${TRIP}`);
  if (!trip.menuApproved) trip = req('POST', `/trips/${TRIP}/menu-approval`, {});
  if (!trip.shoppingApproved) req('POST', `/trips/${TRIP}/shopping-approval`, {});
}

describe('mock: сброс утверждения закупки (k1681)', () => {
  beforeEach(() => {
    localStorage.setItem('accessToken', OWNER_TOKEN);
    // приводим поход в чистое состояние: без исключений/правок количества
    req('PUT', `/trips/${TRIP}/shopping-exclusions`, { items: [] });
    for (const row of req<Array<{ ingredientId: string }>>('GET', `/trips/${TRIP}/amount-overrides`) ?? []) {
      req('DELETE', `/trips/${TRIP}/amount-overrides/${row.ingredientId}`);
    }
    ensureApproved();
  });

  it('правка числа людей по дню снимает утверждение закупки', () => {
    const trip = req<any>('GET', `/trips/${TRIP}`);
    const dayId = trip.days[0].id;
    expect(req<any>('GET', `/trips/${TRIP}`).shoppingApproved).toBe(true);

    req('PUT', `/trips/${TRIP}/days/${dayId}`, { peopleOverride: 3 });
    expect(req<any>('GET', `/trips/${TRIP}`).shoppingApproved).toBe(false);
  });

  it('исключение позиции снимает утверждение; PUT того же набора — нет', () => {
    const shopping = req<any>('GET', `/trips/${TRIP}/summary/shopping`);
    const ingredientId = shopping.items[0].ingredientId;
    const body = { items: [{ ingredientId, dayDate: null }] };

    req('PUT', `/trips/${TRIP}/shopping-exclusions`, body);
    expect(req<any>('GET', `/trips/${TRIP}`).shoppingApproved).toBe(false);

    ensureApproved();
    expect(req<any>('GET', `/trips/${TRIP}`).shoppingApproved).toBe(true);
    req('PUT', `/trips/${TRIP}/shopping-exclusions`, body);
    expect(req<any>('GET', `/trips/${TRIP}`).shoppingApproved).toBe(true);
  });

  it('правка количества снимает утверждение; повтор того же числа — нет', () => {
    const shopping = req<any>('GET', `/trips/${TRIP}/summary/shopping`);
    const ingredientId = shopping.items[0].ingredientId;

    req('PUT', `/trips/${TRIP}/amount-overrides/${ingredientId}`, { amount: 0.5 });
    expect(req<any>('GET', `/trips/${TRIP}`).shoppingApproved).toBe(false);

    ensureApproved();
    req('PUT', `/trips/${TRIP}/amount-overrides/${ingredientId}`, { amount: 0.5 });
    expect(req<any>('GET', `/trips/${TRIP}`).shoppingApproved).toBe(true);
  });

  it('composition PUT тем же телом не снимает; реальная правка снимает', () => {
    const meal = firstMeal(firstDay());
    const before = compositionOf(meal.id);
    expectFlags(true, 'до правки');

    req('PUT', `/trips/${TRIP}/meals/${meal.id}/composition`, compositionBody(before));
    expectFlags(true, 'повтор PUT composition');

    const changed = compositionBody(before);
    changed.items[0] = { ingredientId: before.items[0].ingredientId, state: 'EXCLUDED' };
    req('PUT', `/trips/${TRIP}/meals/${meal.id}/composition`, changed);
    expectFlags(false, 'PUT composition с изменением');

    // вернуть состав, чтобы не влиять на следующие тесты
    req('PUT', `/trips/${TRIP}/meals/${meal.id}/composition`, compositionBody(before));
  });

  it('PATCH приёма теми же значениями не снимает; другая правка снимает', () => {
    const meal = firstMeal(firstDay());
    req('PATCH', `/trips/${TRIP}/meals/${meal.id}`, { mealType: meal.mealType });
    expectFlags(true, 'повтор PATCH приёма');

    const otherType = meal.mealType === 'LUNCH' ? 'DINNER' : 'LUNCH';
    req('PATCH', `/trips/${TRIP}/meals/${meal.id}`, { mealType: otherType });
    expectFlags(false, 'PATCH приёма с изменением');

    req('PATCH', `/trips/${TRIP}/meals/${meal.id}`, { mealType: meal.mealType }); // вернуть
  });

  it('день PUT с тем же peopleOverride не снимает; другое число снимает', () => {
    const day = firstDay();
    req('PUT', `/trips/${TRIP}/days/${day.id}`, { peopleOverride: day.peopleOverride ?? null });
    expectFlags(true, 'повтор PUT дня');

    req('PUT', `/trips/${TRIP}/days/${day.id}`, { peopleOverride: (day.peopleOverride ?? 1) + 1 });
    expectFlags(false, 'PUT дня с изменением');

    req('PUT', `/trips/${TRIP}/days/${day.id}`, { peopleOverride: day.peopleOverride ?? null }); // вернуть
  });

  it('POST/DELETE /substitutions снимают оба утверждения', () => {
    const meal = firstMeal(firstDay());
    const composition = compositionOf(meal.id);
    const [from, to] = composition.items;
    const created = req<{ id: string }>('POST', `/trips/${TRIP}/substitutions`, {
      recipeId: composition.recipeId,
      fromIngredientId: from.ingredientId,
      toIngredientId: to.ingredientId,
      ratio: 2,
    });
    expectFlags(false, 'POST /substitutions');

    ensureApproved();
    req('DELETE', `/trips/${TRIP}/substitutions/${created.id}`);
    expectFlags(false, 'DELETE /substitutions');
  });

  it('чек, «куплено» и тот же набор исключений утверждения не снимают', () => {
    req('PUT', `/trips/${TRIP}/checks-grand`, { amount: 1000 });
    expectFlags(true, 'checks-grand');

    const shopping = req<{ items: Array<{ ingredientId: string; totalAmount: number }> }>(
      'GET', `/trips/${TRIP}/summary/shopping`);
    const item = shopping.items[0];
    req('PUT', `/trips/${TRIP}/checklist-bought`, {
      items: [{ ingredientId: item.ingredientId, neededStamp: Math.round(item.totalAmount * 1000) }],
    });
    expectFlags(true, 'checklist-bought');

    // beforeEach выставил пустой набор исключений: повтор пустого набора — не изменение
    req('PUT', `/trips/${TRIP}/shopping-exclusions`, { items: [] });
    expectFlags(true, 'повтор набора исключений');

    req('PUT', `/trips/${TRIP}/checklist-bought`, { items: [] }); // уборка
    req('DELETE', `/trips/${TRIP}/checks-grand`);
  });
});
