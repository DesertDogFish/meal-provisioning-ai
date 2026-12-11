import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/meals', () => ({
  createMealsBatch: vi.fn(),
  createMeal: vi.fn(),
}));

vi.mock('../../offline/tripLocalActions', () => ({
  createLocalMeal: vi.fn(),
  isNetworkError: (err: unknown) => {
    const e = err as { status?: number } | null;
    return e == null || e.status == null;
  },
}));

import { createMealsBatch } from '../../api/meals';
import { createLocalMeal } from '../../offline/tripLocalActions';

import { batchIdempotencyKey, MEALS_BATCH_LIMIT, sendRecipesToMeal } from './sendRecipesToMeal';

const batch = createMealsBatch as unknown as ReturnType<typeof vi.fn>;
const local = createLocalMeal as unknown as ReturnType<typeof vi.fn>;

const TARGET = { tripId: 't37', dayId: 'd112', mealType: 'LUNCH' as const };
const DISHES = [{ id: 'r1' }, { id: 'r2' }];

/**
 * k1691 (срез 4, шаг 8; ADR 19): отправка — онлайн одним :batch с одним
 * Idempotency-Key, офлайн — createLocalMeal на каждое блюдо.
 */
describe('sendRecipesToMeal: онлайн', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('один POST :batch на пачку и один Idempotency-Key', async () => {
    batch.mockResolvedValue([{ id: 'm1', recipeId: 'r1' }, { id: 'm2', recipeId: 'r2' }]);
    const res = await sendRecipesToMeal(DISHES, TARGET);

    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch).toHaveBeenCalledWith('t37', 'd112', { mealType: 'LUNCH', recipeIds: ['r1', 'r2'] }, expect.any(String));
    expect(res).toEqual({
      mode: 'online',
      sent: 2,
      meals: [{ id: 'm1', recipeId: 'r1' }, { id: 'm2', recipeId: 'r2' }],
    });
    expect(local).not.toHaveBeenCalled();
  });

  it('ключ стабилен для той же пачки и различается для другого состава/дня', () => {
    const key = batchIdempotencyKey(TARGET, ['r1', 'r2']);
    expect(batchIdempotencyKey({ ...TARGET }, ['r1', 'r2'])).toBe(key);
    expect(batchIdempotencyKey(TARGET, ['r2', 'r1'])).not.toBe(key);
    expect(batchIdempotencyKey({ ...TARGET, dayId: 'd113' }, ['r1', 'r2'])).not.toBe(key);
    expect(key).toMatch(/^rm-batch-[0-9a-f]{8}$/);
  });

  it('ошибка сервера не превращается в офлайн-запись', async () => {
    batch.mockRejectedValue({ status: 400, detail: 'Дубль в пачке' });
    await expect(sendRecipesToMeal(DISHES, TARGET)).rejects.toBeTruthy();
    expect(local).not.toHaveBeenCalled();
  });

  it('пустой выбор не отправляется', async () => {
    await expect(sendRecipesToMeal([], TARGET)).rejects.toThrow(/Нечего отправлять/);
    expect(batch).not.toHaveBeenCalled();
  });

  it('лимит пачки совпадает с бэкендом (20)', () => {
    expect(MEALS_BATCH_LIMIT).toBe(20);
  });
});

describe('sendRecipesToMeal: офлайн', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('сетевой сбой → createLocalMeal на КАЖДЫЙ рецепт, без нового типа очереди', async () => {
    batch.mockRejectedValue(new TypeError('Failed to fetch'));
    local.mockImplementation(async ({ recipe }: { recipe: { id: string } }) => ({
      id: `local-meal-${recipe.id}`, recipeId: recipe.id, mealType: 'LUNCH',
    }));

    const res = await sendRecipesToMeal(DISHES, TARGET);

    expect(local).toHaveBeenCalledTimes(2);
    expect(local.mock.calls.map((c) => c[0].recipe.id)).toEqual(['r1', 'r2']);
    expect(local.mock.calls[0][0]).toMatchObject({ tripId: 't37', dayId: 'd112', mealType: 'LUNCH' });
    expect(res.mode).toBe('offline');
    expect(res.sent).toBe(2);
    expect(res.meals.map((m) => m.recipeId)).toEqual(['r1', 'r2']);
  });
});
