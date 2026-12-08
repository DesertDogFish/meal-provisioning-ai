import 'fake-indexeddb/auto';
/**
 * Задача offline-write-durability (подзадачи 2 и 4): что считается успехом,
 * что делать с 401/403/404, и что значит «пустая очередь» при недоступной сети.
 *
 * Требования контракта:
 *  - успех = ТОЛЬКО 2xx. Раньше api-клиент мог резолвиться на что угодно, и
 *    элемент вылетал из очереди, даже если сервер его не принял;
 *  - 401/403 — элемент НЕ теряется, помечается lastError и ждёт входа/прав;
 *    после повторного входа он уходит;
 *  - 404 — политика «снять с учёта» для delete и «не поддерживается» для
 *    остальных: элемент уходит из очереди с явной причиной, а не ретраится вечно
 *    (это и был «вечный retry», из-за которого очередь забивалась мусором);
 *  - 5xx/сеть — элемент остаётся, последняя ошибка в lastError;
 *  - нет сети + пустая очередь → skipped, статус НЕ «успешно» (Task 4, аналог k272).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const net = vi.hoisted(() => ({ online: true }));

vi.mock('./NetworkMonitor', () => ({
  networkMonitor: { isOnline: () => net.online, subscribe: () => () => {} },
}));

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
}));

import { db } from '../db/indexedDb';
import { api } from '../api/client';

import { SyncManager, type SyncRunResult } from './SyncManager';
import { syncQueue } from './SyncQueue';

/** Ошибка в том виде, в каком её бросает api-клиент (ProblemDetail). */
function httpError(status: number, detail = 'error') {
  return Object.assign(new Error(detail), { status, detail });
}

const BODY = { name: 'Гречка', unit: 'KG' };

async function enqueueProduct(id = '42') {
  await syncQueue.enqueue({ entityType: 'product', entityId: id, action: 'update', payload: BODY });
}

describe('SyncManager — статусы ответа и «пустая очередь ≠ всё синхронизировано»', () => {
  let manager: SyncManager;

  beforeEach(async () => {
    await db.syncQueue.clear();
    vi.clearAllMocks();
    net.online = true;
    vi.mocked(api.post).mockResolvedValue({} as never);
    vi.mocked(api.put).mockResolvedValue({} as never);
    vi.mocked(api.del).mockResolvedValue({} as never);
    manager = new SyncManager();
  });

  describe('успех — только 2xx', () => {
    it('2xx с пустым телом (204 No Content) — успех, элемент уходит из очереди', async () => {
      vi.mocked(api.put).mockResolvedValue(null as never); // 204 приходит как null
      await enqueueProduct();
      const result = await manager.forceSync();
      expect(result).toMatchObject({ sent: 1, failed: 0, skipped: false });
      expect(await syncQueue.getAll()).toHaveLength(0);
    });

    it('5xx — элемент остаётся в очереди с lastError, успехом не считается', async () => {
      vi.mocked(api.put).mockRejectedValue(httpError(500, 'boom'));
      await enqueueProduct();
      const result = await manager.forceSync();
      expect(result).toMatchObject({ sent: 0, failed: 1 });
      const left = await syncQueue.getAll();
      expect(left).toHaveLength(1);
      expect(left[0].lastError).toContain('500');
    });

    it('сетевое исключение без статуса — элемент остаётся и повторяется', async () => {
      vi.mocked(api.put).mockRejectedValue(new Error('Failed to fetch'));
      await enqueueProduct();
      const result = await manager.forceSync();
      expect(result.sent).toBe(0);
      expect(await syncQueue.getAll()).toHaveLength(1);
    });
  });

  describe('401/403 — не теряем, помечаем, повторяем после входа', () => {
    it.each([401, 403])('%i: элемент не теряется, помечается lastError с кодом', async (status) => {
      vi.mocked(api.put).mockRejectedValue(httpError(status, 'denied'));
      await enqueueProduct();
      const result = await manager.forceSync();
      expect(result.sent).toBe(0);
      const left = await syncQueue.getAll();
      expect(left).toHaveLength(1);
      expect(left[0].lastError).toContain(String(status));
      // помечен явно — локальный путь восстановления виден из UI
      expect(left[0].needsAuth).toBe(true);
    });

    it('после повторного входа помеченный элемент уходит', async () => {
      vi.mocked(api.put).mockRejectedValueOnce(httpError(401, 'expired'));
      await enqueueProduct();
      await manager.forceSync();
      expect((await syncQueue.getAll())[0].needsAuth).toBe(true);

      // «вход состоялся»: сеть в порядке, сервер принимает
      vi.mocked(api.put).mockResolvedValue({} as never);
      const second = await manager.forceSync();
      expect(second.sent).toBe(1);
      expect(await syncQueue.getAll()).toHaveLength(0);
    });

    it('401 на одном элементе не блокирует остальные типы в той же пачке', async () => {
      vi.mocked(api.put).mockImplementation((async (path: string) => {
        if (path === '/admin/ingredients/42') throw httpError(401, 'expired');
        return {};
      }) as never);
      await enqueueProduct('42');
      await syncQueue.enqueue({ entityType: 'recipe', entityId: 'r1', action: 'update', payload: BODY });
      const result = await manager.forceSync();
      expect(result.sent).toBe(1);
      const left = await syncQueue.getAll();
      expect(left).toHaveLength(1);
      expect(left[0].entityType).toBe('product');
    });
  });

  describe('404 — не застреваем навсегда (явная политика «снять с учёта»)', () => {
    it('404 на delete: объект уже удалён на сервере → цель достигнута, элемент снимается', async () => {
      vi.mocked(api.del).mockRejectedValue(httpError(404, 'not found'));
      // product/delete — DELETE /admin/ingredients/42: цель — убрать объект, а его уже нет.
      await syncQueue.enqueue({ entityType: 'product', entityId: '42', action: 'delete', payload: {} });
      const result = await manager.forceSync();
      // Отправкой это не считается (sent=0), но и с «учёта» ничего не снимается:
      // цель достигнута. Главное — элемент НЕ остался в очереди на вечный retry.
      expect(result.sent).toBe(0);
      expect(result.dropped).toBe(0);
      expect(result.failed).toBe(0);
      expect(await syncQueue.getAll()).toHaveLength(0);
    });

    it('404 на update: правка адресована несуществующему объекту → снимается с учётом, не ретраится', async () => {
      vi.mocked(api.put).mockRejectedValue(httpError(404, 'not found'));
      await enqueueProduct();
      const result = await manager.forceSync();
      expect(result.sent).toBe(0);
      expect(result.failed).toBe(0);
      expect(result.dropped).toBe(1);
      expect(await syncQueue.getAll()).toHaveLength(0);
    });

    it('404 на create — это НЕ «объект удалён»: элемент остаётся (адрес/контракт под подозрением)', async () => {
      // Иначе опечатка в адресе (как было с /products/{id}) молча съедала бы правку.
      vi.mocked(api.post).mockRejectedValue(httpError(404, 'no such route'));
      await syncQueue.enqueue({ entityType: 'product', entityId: '42', action: 'create', payload: BODY });
      const result = await manager.forceSync();
      expect(result.dropped).toBe(0);
      const left = await syncQueue.getAll();
      expect(left).toHaveLength(1);
      expect(left[0].lastError).toContain('404');
    });

    it('404 снимает из очереди, но НЕ стирает локальные данные похода', async () => {
      // Снятие с учёта касается только очереди: локальная запись остаётся,
      // иначе офлайн-данные пропали бы из-за чужого удаления.
      vi.mocked(api.put).mockRejectedValue(httpError(404));
      await db.products.put({
        id: '42', name: 'Гречка', unit: 'KG', category: '', createdAt: '', updatedAt: '', syncStatus: 'pending',
      });
      await enqueueProduct('42');
      await manager.forceSync();
      expect(await db.products.get('42')).toBeTruthy();
      await db.products.clear();
    });
  });

  describe('Task 4: пустая очередь ≠ «всё синхронизировано»', () => {
    it('нет сети + пустая очередь → skipped, результат явно «не проверено»', async () => {
      net.online = false;
      const result: SyncRunResult = await manager.forceSync();
      expect(result.skipped).toBe(true);
      expect(result.sent).toBe(0);
      expect(result.total).toBe(0);
      // ключевое: «не проверено» отделено от «успешно»
      expect(result.reason).toBe('offline');
      expect(manager.getState().lastRunAt).toBeNull();
      expect(manager.getState().lastOutcome).toBe('offline');
    });

    it('нет сети с непустой очередью → skipped/offline, очередь не трогается', async () => {
      net.online = false;
      await enqueueProduct();
      const result = await manager.forceSync();
      expect(result.skipped).toBe(true);
      expect(result.failed).toBe(1);
      expect(await syncQueue.getAll()).toHaveLength(1);
    });

    it('сеть есть + пустая очередь → прогон НЕ победный: reason=empty, не succeeded', async () => {
      // «Отправлять нечего» — это не «всё на сервере» (k272 показал, как такое
      // чтение вводит в заблуждение рядом с «Не удалось загрузить рецепты»).
      const result = await manager.forceSync();
      expect(result.skipped).toBe(false);
      expect(result.reason).toBe('empty');
      expect(manager.getState().lastOutcome).toBe('empty');
      expect(result.sent).toBe(0);
    });

    it('сеть есть, очередь разобрана → succeeded (отправка прошла), не путается с empty', async () => {
      await enqueueProduct();
      const result = await manager.forceSync();
      expect(result.reason).toBe('succeeded');
      expect(manager.getState().lastOutcome).toBe('succeeded');
    });

    it('повтор без сети не перетирает прошлый успешный прогон', async () => {
      await enqueueProduct();
      await manager.forceSync();
      expect(manager.getState().lastRunAt).not.toBeNull();
      const ranAt = manager.getState().lastRunAt;
      net.online = false;
      await manager.forceSync();
      // offline-прогон не «завершённый»: время и исход про чтение не меняются
      expect(manager.getState().lastRunAt).toBe(ranAt);
      expect(manager.getState().lastOutcome).toBe('offline');
    });
  });
});
