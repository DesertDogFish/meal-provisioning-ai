import { db } from '../db/indexedDb';
import type { SyncQueueItem } from '../db/schema';

/**
 * Очередь синхронизации.
 *
 * Задача offline-storage-unify (подзадача 5): добавлен **строгий порядок на поход**.
 * Это не формальность — гонку «быстрые правки подряд уходят не в том порядке»
 * уже чинили в `tripStaging.ts` (там для этого цепочка промисов + номер
 * последовательности), и она возвращалась. При переносе на общую очередь
 * старое решение нельзя просто выбросить.
 *
 * Почему `timestamp` перестал быть `Date.now()`: две правки могут попасть в
 * одну миллисекунду, и сортировка по времени склеит их в произвольном порядке.
 * Поэтому номер выдаётся синхронно в момент постановки в очередь (монотонный
 * счётчик), а сортировка идёт по нему.
 *
 * Задача offline-write-durability (подзадача 2): это ЕДИНСТВЕННЫЙ канал записи
 * офлайн-правок на сервер. Пометки «ждёт входа» (`needsAuth`) и «снято с учёта»
 * (`dropped`) живут здесь же, чтобы UI показывал причину, а не «вечную загрузку».
 */
export class SyncQueue {
  /** Счётчик для порядка ВНУТРИ одной миллисекунды. */
  private seqCounter = 0;
  /** Последняя выданная метка — метки строго растут. */
  private lastStamp = 0;

  /**
   * k388: метка = время постановки (при наличии часов) + счётчик.
   *
   * Почему не голый `Date.now()`: две правки в одну миллисекунду получили бы
   * одинаковую метку, и порядок «правка → пометка похода» стал бы произвольным
   * (на этом стоит досылка состава приёма: пометка похода снимается последней).
   * Почему не голый счётчик: после перезагрузки страницы счётчик начинается с
   * нуля, и новая запись встала бы ПЕРЕД старыми — это и ломалось в тестах.
   * Квантиль столь мелкая (1000 за мс), что ограничение не мешает: строго
   * возрастающие значения ≥ реальных миллисекунд.
   */
  private stamp(): number {
    const now = Date.now() * 1000;
    const next = Math.max(this.lastStamp + 1, now, (++this.seqCounter) + this.lastStamp);
    this.lastStamp = next;
    return next;
  }

  async enqueue(item: Omit<SyncQueueItem, 'id' | 'timestamp' | 'retries'>): Promise<void> {
    const queueItem: SyncQueueItem = {
      ...item,
      id: crypto.randomUUID(),
      timestamp: this.stamp(),
      retries: 0,
      // k704: ключ живёт вместе с элементом — повторная отправка не создаёт дубль.
      idempotencyKey: crypto.randomUUID(),
    };
    await db.syncQueue.add(queueItem);
  }

  async getAll(): Promise<SyncQueueItem[]> {
    return db.syncQueue.orderBy('timestamp').toArray();
  }

  /**
   * Ожидающие операции конкретной сущности в порядке постановки.
   * Нужно для проверки порядка (тесты) и для UI «что не дослано».
   */
  async pendingFor(entityType: string, entityId: string): Promise<SyncQueueItem[]> {
    const all = await this.getAll();
    return all.filter((i) => i.entityType === entityType && i.entityId === entityId);
  }

  async remove(id: string): Promise<void> {
    await db.syncQueue.delete(id);
  }

  /** k941: заменить payload после перепривязки временного id к серверному. */
  async updatePayload(id: string, payload: Record<string, unknown>): Promise<void> {
    await db.syncQueue.update(id, { payload });
  }

  /**
   * k1651 (шаг 7): адрес элемента после перепривязки временного id к серверному.
   * Без этого `update` уходил на `local-meal-…` → 404 → silent drop.
   */
  async updateEntityId(id: string, entityId: string): Promise<void> {
    await db.syncQueue.update(id, { entityId });
  }

  /**
   * Отметить неудачу: счётчик попыток, текст причины, статус ответа и (для
   * 401/403) признак «ждёт входа». Элемент ПРИ ЭТОМ НЕ УДАЛЯЕТСЯ и не запирается
   * (карантин — отдельный метод): офлайн-правка не теряется.
   */
  async incrementRetry(
    id: string,
    error: string,
    options: { needsAuth?: boolean; status?: number | null } = {},
  ): Promise<void> {
    const item = await db.syncQueue.get(id);
    if (!item) return;
    await db.syncQueue.update(id, {
      retries: item.retries + 1,
      lastError: error,
      lastAttemptAt: Date.now(),
      lastHttpStatus: options.status ?? undefined,
      // снимаем пометку, когда ошибка перестала быть про вход
      needsAuth: options.needsAuth ? true : item.needsAuth,
    });
  }

  /**
   * Карантин (`offline-replay-impl`, шаг 9): постоянная ошибка, повтор сам по
   * себе не поможет (400/403/422, исчерпанный конфликт версии). Элемент
   * остаётся в очереди, но `runSync` его больше не отправляет — только кнопка
   * «Повторить» (`clearQuarantine`).
   */
  async quarantine(id: string, error: string, status: number | null = null): Promise<void> {
    const item = await db.syncQueue.get(id);
    if (!item) return;
    const now = Date.now();
    await db.syncQueue.update(id, {
      retries: item.retries + 1,
      lastError: error,
      lastAttemptAt: now,
      stuckAt: now,
      lastHttpStatus: status ?? undefined,
    });
  }

  /**
   * «Повторить» — единственный выход из карантина: элемент снова свежий.
   * Счётчик попыток обнуляется, потому что это осознанная новая попытка
   * человека, а не продолжение автоматических.
   */
  async clearQuarantine(id: string): Promise<void> {
    await db.syncQueue.update(id, {
      stuckAt: undefined,
      lastHttpStatus: undefined,
      lastError: undefined,
      lastAttemptAt: undefined,
      needsAuth: false,
      retries: 0,
    });
  }

  /**
   * Вход состоялся: снимаем пометку «ждёт входа» со всех элементов.
   * Вызывается после логина, чтобы UI не держал устаревшую причину.
   * Элементы остаются в очереди — их отправит ближайший прогон синка.
   */
  async clearAuthWait(): Promise<number> {
    const waiting = (await this.getAll()).filter((i) => i.needsAuth);
    await Promise.all(waiting.map((i) => db.syncQueue.update(i.id, { needsAuth: false })));
    return waiting.length;
  }

  /** Сколько элементов ждут входа/прав (для статуса «требуется вход»). */
  async countAuthWaiting(): Promise<number> {
    return (await this.getAll()).filter((i) => i.needsAuth).length;
  }
}

export const syncQueue = new SyncQueue();
