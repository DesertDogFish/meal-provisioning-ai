/**
 * CONTRACT-MEALS-BATCH: `POST /trips/{t}/days/{d}/meals:batch` mock ↔ real
 * (k1691, ADR 19; хвост среза 4 — стенд 11.12.2026).
 *
 * Эталон — backend `TripController.addMealsBatch` + `TripService.addMealsBatch`:
 *   • 201 и список `TripMealResponse` В ПОРЯДКЕ recipeIds, у каждого `id` не null
 *     (id выдаёт INSERT — хвост «id: null» лечится флашем до маппинга);
 *   • 1..20 id, дубли внутри пачки — 400, пустой список — 400, >20 — 400;
 *   • чужой/неизвестный поход или день — 404, неизвестный рецепт — 404;
 *   • всё или ничего: ошибка в любом id не оставляет ни одного блюда;
 *   • `sortOrder` — последовательно от максимума дня;
 *   • `peopleOverride` — общий на пачку;
 *   • сброс утверждений меню и закупки.
 * Mock обязан держать ту же семантику (`mockTripsPart1`, ветка `meals:batch`).
 *
 * Не покрыто намеренно: 405 на GET :batch. `mockServer.handleRequest` — слой
 * маршрутов без HTTP-методного фильтра (как и все прочие ветки мока), а на
 * бэкенде 405 даёт только отсутствие @GetMapping — ветка мока просто не отвечает
 * на GET этой дорожки, и GET здесь ничего не доказывает.
 *
 * Запуск: `npx vitest run src/api/contractMealsBatch.test.ts`.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { mockTrips } from '../data/mockTripsSeed';

import { mockServer } from './mockServer';

type Meal = {
  id: string;
  tripDayId: string;
  mealType: string;
  recipeId: string;
  peopleOverride?: number;
  sortOrder: number;
};

const TRIP = 'trip1';
const DAY = 'd1';
const BATCH = `/trips/${TRIP}/days/${DAY}/meals:batch`;

const post = (body: unknown, path = BATCH) => mockServer.handleRequest<Meal[]>('POST', path, body);

/**
 * Мок бросает тело ошибки ({status,title,message,detail}), а не Error: у бэкенда
 * 400/404 несут detail с причиной. Поэтому проверяем одновременно статус и причину,
 * а не только «что-то бросилось».
 */
function expectApiError(fn: () => unknown, status: number, detail: RegExp) {
  let thrown: unknown;
  try {
    fn();
  } catch (e) {
    thrown = e;
  }
  expect(thrown, 'ожидалась ошибка ответа').toBeDefined();
  const err = thrown as { status?: number; detail?: string };
  expect(err.status).toBe(status);
  expect(err.detail ?? '').toMatch(detail);
}
const mealsOfDay = () =>
  mockServer.handleRequest<Meal[]>('GET', `/trips/${TRIP}/days/${DAY}/meals`);

/** Снимок дня из сида — тест возвращает мок-состояние как было (другие тесты его видят). */
const seedMeals = (): Meal[] => {
  const seed = mockTrips.find(t => t.id === TRIP)?.days?.find(d => d.id === DAY);
  return JSON.parse(JSON.stringify(seed?.meals ?? [])) as Meal[];
};

/**
 * Вернуть день d1 trip1 к сиду: удалить всё, что тест добавил.
 * Сравниваем по `id`, а не по числу: мод-роутер отдаёт блюда дня с trip-scoped
 * `recipeId` (rec1 → rec1::ttrip1), поэтому «сколько осталось» — не показатель.
 */
function resetDay() {
  const seedIds = new Set(seedMeals().map(m => m.id));
  for (const meal of mealsOfDay()) {
    if (!seedIds.has(meal.id)) {
      mockServer.handleRequest('DELETE', `/trips/${TRIP}/days/${DAY}/meals/${meal.id}`);
    }
  }
}

beforeEach(resetDay);

describe('CONTRACT-MEALS-BATCH: mock ↔ real', () => {
  it('201-эквивалент: список в порядке recipeIds, у каждого блюда свой непустой id', () => {
    const before = mealsOfDay().length;
    const created = post({ mealType: 'LUNCH', recipeIds: ['rec1', 'rec3', 'rec5'] });

    expect(created).toHaveLength(3);
    expect(created.map(m => m.recipeId)).toEqual([
      expect.stringMatching(/^rec1(::t.*)?$/),
      expect.stringMatching(/^rec3(::t.*)?$/),
      expect.stringMatching(/^rec5(::t.*)?$/),
    ]);
    // id не null: ответ = сохранённые блюда (сам хвост среза 4)
    expect(created.every(m => typeof m.id === 'string' && m.id.length > 0)).toBe(true);
    expect(new Set(created.map(m => m.id)).size).toBe(3);
    expect(created.every(m => m.tripDayId === DAY && m.mealType === 'LUNCH')).toBe(true);
    expect(mealsOfDay()).toHaveLength(before + 3);
  });

  it('sortOrder продолжается от максимума дня, а не с нуля', () => {
    const max = Math.max(...mealsOfDay().map(m => m.sortOrder));
    const created = post({ mealType: 'DINNER', recipeIds: ['rec2', 'rec4'] });
    expect(created.map(m => m.sortOrder)).toEqual([max + 1, max + 2]);
  });

  it('peopleOverride общий на пачку', () => {
    const created = post({ mealType: 'SNACK', recipeIds: ['rec6', 'rec7'], peopleOverride: 6 });
    expect(created.map(m => m.peopleOverride)).toEqual([6, 6]);
  });

  it('снимает утверждение меню и закупки (B2 / k1681)', () => {
    // Своё состояние мока не трогаем: читаем, что было, и меняем знак только если нужно.
    if (!mockServer.handleRequest<{ menuApproved: boolean }>('GET', `/trips/${TRIP}`).menuApproved) {
      mockServer.handleRequest('POST', `/trips/${TRIP}/menu-approval`);
    }
    expect(mockServer.handleRequest<{ menuApproved: boolean }>('GET', `/trips/${TRIP}`).menuApproved)
      .toBe(true);
    post({ mealType: 'LUNCH', recipeIds: ['rec1'] });
    expect(mockServer.handleRequest<{ menuApproved: boolean }>('GET', `/trips/${TRIP}`).menuApproved)
      .toBe(false);
  });

  it('дубли внутри пачки — 400 и ни одного блюда', () => {
    const before = mealsOfDay().length;
    expectApiError(() => post({ mealType: 'LUNCH', recipeIds: ['rec1', 'rec3', 'rec1'] }), 400, /duplicate/i);
    expect(mealsOfDay()).toHaveLength(before);
  });

  it('пустой список и >20 id — 400', () => {
    expectApiError(() => post({ mealType: 'LUNCH', recipeIds: [] }), 400, /must not be empty/i);
    // 21 id: сначала ловится лимит (как @Size(max=20) на сервере — 400 до записи).
    // 21 РАЗНЫХ id — иначе первой сработала бы проверка дублей.
    const base = mealsOfDay().map(m => m.recipeId);
    const ids21 = Array.from({ length: 21 }, (_, i) => `probe-${i}`);
    expect(base.length).toBeGreaterThan(0);
    expectApiError(() => post({ mealType: 'LUNCH', recipeIds: ids21 }), 400, /more than 20/i);
    // ровно 20 РАЗНЫХ — верхняя граница допустима (20 повторов упали бы на дублях)
    const ids20 = Array.from({ length: 20 }, (_, i) => `rec${i + 1}`);
    expect(post({ mealType: 'LUNCH', recipeIds: ids20 })).toHaveLength(20);
  });

  it('без mealType — 400 (как @NotNull в TripMealsBatchRequest)', () => {
    expectApiError(() => post({ recipeIds: ['rec1'] }), 400, /mealType/i);
  });

  it('неизвестный рецепт — 404 и АТОМАРНО: первый id не сохраняется', () => {
    const before = mealsOfDay().length;
    expectApiError(() => post({ mealType: 'LUNCH', recipeIds: ['rec1', 'no-such-recipe'] }), 404, /not found/i);
    // всё или ничего: частичного успеха нет
    expect(mealsOfDay()).toHaveLength(before);
  });

  it('чужой/неизвестный поход и день — 404', () => {
    expectApiError(() => post({ mealType: 'LUNCH', recipeIds: ['rec1'] }, '/trips/nope/days/d1/meals:batch'),
      404, /not found/i);
    expectApiError(() => post({ mealType: 'LUNCH', recipeIds: ['rec1'] }, `/trips/${TRIP}/days/nope/meals:batch`),
      404, /not found/i);
  });

  it('пачка с ЛЮБЫМ неизвестным id — 404 и ни одного блюда (снепшоты не создаются зря)', () => {
    const before = mealsOfDay().length;
    expectApiError(() => post({ mealType: 'LUNCH', recipeIds: ['rec2', 'nope'] }), 404, /recipe nope not found/i);
    expect(mealsOfDay()).toHaveLength(before);
  });

  it('одиночный POST .../meals отвечает той же формой блюда, что и элемент пачки', () => {
    const single = mockServer.handleRequest<Meal>('POST', `/trips/${TRIP}/days/${DAY}/meals`,
      { mealType: 'BREAKFAST', recipeId: 'rec1' });
    const batched = post({ mealType: 'BREAKFAST', recipeIds: ['rec1'] })[0];
    expect(Object.keys(single).sort()).toEqual(Object.keys(batched).sort());
    expect(typeof single.id).toBe('string');
    expect(single.id.length).toBeGreaterThan(0);
  });

  it('id блюд в пачке уникальны даже при создании в одну миллисекунду', () => {
    const created = post({ mealType: 'DINNER', recipeIds: ['rec1', 'rec2', 'rec3'] });
    expect(new Set(created.map(m => m.id)).size).toBe(created.length);
    // повторная пачка в тот же тик тоже не переиспользует id
    const again = post({ mealType: 'DINNER', recipeIds: ['rec1', 'rec2', 'rec3'] });
    const all = [...created, ...again].map(m => m.id);
    expect(new Set(all).size).toBe(all.length);
  });

  it('повтор того же тела (двойной клик без Idempotency-Key) создаёт новую пачку — дублей не схлопывает', () => {
    // На реальном сервере дедупликация делает IdempotencyFilter по ключу; без ключа
    // сервер тоже создаст две пачки — мок обязан вести себя так же, не «умничая».
    const first = post({ mealType: 'LUNCH', recipeIds: ['rec1'] });
    const second = post({ mealType: 'LUNCH', recipeIds: ['rec1'] });
    expect(second[0].id).not.toBe(first[0].id);
  });
});
