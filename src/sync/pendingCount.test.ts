/**
 * k1718: правило счёта «сколько изменений ждёт отправки» — отдельно от
 * SyncManager, потому что это ядро (владелец числа один, см. pendingCount.ts).
 *
 * Проверяем поведение на логических единицах: «взято»/факт живут своим каналом
 * (dirty-флаги), их копия в очереди описывает ту же правку и не должна давать
 * вторую единицу.
 */
import { describe, expect, it } from 'vitest';

import type { SyncQueueItem } from '../db/schema';

import { countPendingEdits, type PendingChecklistScope } from './pendingCount';

const TRIP_A = 'trip-a';
const TRIP_B = 'trip-b';
const PRODUCT_ID = 'product-1';

/** Фабрика элемента очереди: в тесте важны только поля, участвующие в счёте. */
function queueItem(overrides: Partial<SyncQueueItem> = {}): SyncQueueItem {
  return {
    id: 'queue-item',
    entityType: 'product',
    entityId: PRODUCT_ID,
    action: 'update',
    payload: {},
    timestamp: 1,
    retries: 0,
    deviceId: 'device-1',
    updatedAt: 1,
    ...overrides,
  };
}

/** Копия-страховка набора «взято» одного похода (её кладёт tripStaging). */
function checklistCopy(tripId: string): SyncQueueItem {
  return queueItem({ entityType: 'checklist', entityId: tripId, payload: { items: [] } });
}

/** Служебная пометка «состав похода офлайн» — состояние, а не запрос. */
function compositionMark(tripId: string): SyncQueueItem {
  return queueItem({ entityType: 'composition', entityId: `${tripId}/*`, payload: { offline: true } });
}

function dirty(tripId: string, scope: PendingChecklistScope['scope']): PendingChecklistScope {
  return { tripId, scope };
}

describe('countPendingEdits', () => {
  it('копия «взято» в очереди и dirty-флаг одного похода = 1, не 2', () => {
    expect(countPendingEdits([checklistCopy(TRIP_A)], [dirty(TRIP_A, 'bought')])).toBe(1);
  });

  it('три отметки одного набора свёрнуты в 1 (одна отправка набора)', () => {
    const threeMarks = [checklistCopy(TRIP_A), checklistCopy(TRIP_A), checklistCopy(TRIP_A)];
    expect(countPendingEdits(threeMarks, [dirty(TRIP_A, 'bought')])).toBe(1);
  });

  it('отметка и факт одного похода = 2 (разные единицы)', () => {
    expect(countPendingEdits(
      [checklistCopy(TRIP_A)],
      [dirty(TRIP_A, 'bought'), dirty(TRIP_A, 'actualQty')],
    )).toBe(2);
  });

  it('после снятия dirty-флага и очереди правка не считается', () => {
    expect(countPendingEdits([], [])).toBe(0);
  });

  it('служебная пометка состава не считается, тело правки — считается', () => {
    expect(countPendingEdits([compositionMark(TRIP_A)], [])).toBe(0);
    expect(countPendingEdits([compositionMark(TRIP_A), queueItem({ entityType: 'composition', entityId: `${TRIP_A}/meal-1` })], [])).toBe(1);
  });

  it('разные походы не схлопываются', () => {
    expect(countPendingEdits([], [dirty(TRIP_A, 'bought'), dirty(TRIP_B, 'bought')])).toBe(2);
  });
});
