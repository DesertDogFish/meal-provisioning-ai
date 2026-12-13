/**
 * k1687 (R8): общие фикстуры тестов catalogSync - вынесено из catalogSync.test.ts.
 *
 * Мок '../api/client' объявляется в самом тесте (vi.mock), здесь - только данные
 * и настройка ответов на уже замоканный api.
 */
import { vi } from 'vitest';

import { api } from '../api/client';
import { db } from '../db/indexedDb';

export const V1 = '2026-12-04T01:00:00.000000';
export const V2 = '2026-12-04T02:00:00.000000';

export const recipe = (id: number, name = `Блюдо ${id}`, deletedAt: string | null = null) => ({
  id,
  name,
  mealType: 'DINNER',
  category: 'Гарниры',
  baseServings: 2,
  cookMinutes: 20,
  instructions: '1. Готовить.',
  source: 'MANUAL',
  updatedAt: V1,
  deletedAt,
  ingredients: [{ ingredientId: 1, amount: 0.2 }],
});

export const product = (id: number, name = `Продукт ${id}`, deletedAt: string | null = null) => ({
  id,
  name,
  unit: 'KG',
  category: 'Крупы',
  kcalPer100g: 300,
  updatedAt: V1,
  deletedAt,
});

/**
 * Ответ-ошибка сети для mockApi: промис создаётся ЛЕНИВО, в момент запроса.
 *
 * `Promise.reject(...)` прямо в объекте handlers создаёт уже отвергнутый промис
 * в момент вызова mockApi — за несколько микротасков до того, как syncCatalog
 * вообще дойдёт до этой ветки. Node успевает пометить такой промис как
 * необработанный (unhandledRejection) и выкатывает предупреждение уже
 * асинхронно, поэтому vitest валил прогон сообщением «Unhandled Rejection»,
 * хотя тест зелёный. Discriminated-объект откладывает создание промиса до
 * фактического запроса — там его сразу обрабатывает syncCatalog.
 */
export const rejected = (message: string) => ({ __rejected: message } as const);

/** Настроить ответы api.get по пути. */
export function mockApi(handlers: Record<string, unknown>) {
  (api.get as unknown as ReturnType<typeof vi.fn>).mockImplementation((path: string) => {
    if (!(path in handlers)) return Promise.reject(new Error('unexpected path ' + path));
    const value = handlers[path];
    // Отказ создаётся здесь, синхронно, но промис возвращается вызывающему —
    // обработчик прикрепляется в том же тике (await в syncCatalog).
    if (value && typeof value === 'object' && '__rejected' in (value as object)) {
      return Promise.reject(new Error((value as { __rejected: string }).__rejected));
    }
    return Promise.resolve(value);
  });
}

/**
 * 401 так, как его приносит интерсептор.
 *
 * Класс берётся из НАСТОЯЩЕГО модуля: у `api` здесь фэйк, а `vi.mock` подменяет
 * и классы из того же модуля — стаб-ошибка была бы не Error вовсе.
 * `/api/client` в тесте мокается как `{ api }`, поэтому у стака нет `error`, а
 * `error.status` пишется здесь явно: именно так читает его `isUnauthorized`.
 */
export const unauthorized = async () => {
  const { ApiClientError } = await vi.importActual<typeof import('../api/problemDetailParser')>(
    '../api/problemDetailParser',
  );
  const err = new ApiClientError({ status: 401, title: 'Unauthorized', detail: 'Требуется вход' });
  (err as unknown as { status: number }).status = 401;
  return err;
};

export async function resetCatalogSyncEnv() {
  vi.clearAllMocks();
  await db.recipes.clear();
  await db.products.clear();
  await db.meta.clear();
  // k316: «вход состоялся» по умолчанию — без токена синк в сеть не ходит
  // (ветка «нет входа» проверяется отдельным describe ниже).
  localStorage.setItem('accessToken', 'test-token');
}
