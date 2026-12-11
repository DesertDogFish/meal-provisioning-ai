import { describe, expect, it } from 'vitest';

import type { SyncQueueItem } from '../../db/schema';
import type { SyncRunResult } from '../../sync/SyncManager';

import {
  buildHero, buildQueueGroups, journalForRun, nowTime, queueTime, toQueueRow,
} from './syncQueueModel';

const base = (over: Partial<SyncQueueItem>): SyncQueueItem => ({
  id: 'q1',
  entityType: 'product',
  entityId: 'p1',
  action: 'update',
  payload: {},
  timestamp: new Date(2026, 11, 10, 11, 40).getTime() * 1000,
  retries: 0,
  deviceId: 'test-device',
  updatedAt: new Date(2026, 11, 10, 11, 40).getTime(),
  ...over,
});

describe('syncQueueModel', () => {
  it('queueTime: timestamp в микросекундах → HH:MM', () => {
    expect(queueTime(new Date(2026, 11, 10, 11, 40).getTime() * 1000)).toBe('11:40');
  });

  it('группирует на stuck/pending по lastError/retries/needsAuth', () => {
    const groups = buildQueueGroups([
      base({ id: 'ok', lastError: undefined }),
      base({ id: 'err', lastError: 'sync: HTTP 422' }),
      base({ id: 'retry', retries: 2 }),
      base({ id: 'auth', needsAuth: true }),
    ]);
    expect(groups.pending.map((r) => r.id)).toEqual(['ok']);
    expect(groups.stuck.map((r) => r.id)).toEqual(['err', 'retry', 'auth']);
    expect(groups.stuck[0].actions).toContain('retry');
    expect(groups.stuck[0].actions).toContain('remove');
  });

  it('строка: имя из payload, время, поход и действия', () => {
    const row = toQueueRow(base({
      entityType: 'composition',
      entityId: 't1/m1',
      action: 'update',
      payload: { name: 'Обед · 12 дек' },
    }));
    expect(row).toMatchObject({
      kind: 'pending',
      title: 'Обед · 12 дек',
      right: '11:40',
      tripId: 't1',
    });
    expect(row.details).toEqual([
      { n: 'Действие', v: 'изменение' },
      { n: 'Тип', v: 'Состав приёма' },
    ]);
    expect(row.actions).toEqual(['trip']);
  });

  // Регресс ревью /sync: product без payload.tripId давал ссылку
  // «Открыть поход» → /trips/{productId} (entityId продукта принимался за поход).
  it('product без tripId → нет действия trip и нет tripId', () => {
    const row = toQueueRow(base({
      entityType: 'product',
      entityId: 'zz-review-product-nolink',
      action: 'update',
      payload: { name: 'Гречка' },
    }));
    expect(row.tripId).toBeUndefined();
    expect(row.actions).not.toContain('trip');
    expect(row.actions).toEqual([]);
  });

  it('recipe без tripId → нет действия trip', () => {
    const row = toQueueRow(base({
      entityType: 'recipe',
      entityId: 'zz-review-recipe-nolink',
      action: 'create',
      payload: {},
    }));
    expect(row.tripId).toBeUndefined();
    expect(row.actions).toEqual([]);
  });

  it('product с реальным payload.tripId → действие trip ведёт в этот поход', () => {
    const row = toQueueRow(base({
      entityType: 'product',
      entityId: 'p1',
      action: 'update',
      payload: { tripId: 't7' },
    }));
    expect(row.tripId).toBe('t7');
    expect(row.actions).toEqual(['trip']);
  });

  it('trip → ссылка на сам поход; shopping/checklist → на свой tripId', () => {
    expect(toQueueRow(base({ entityType: 'trip', entityId: 't9', payload: {} })).tripId).toBe('t9');
    expect(toQueueRow(base({ entityType: 'shopping', entityId: 't9', payload: {} })).tripId).toBe('t9');
    expect(toQueueRow(base({ entityType: 'checklist', entityId: 't9', payload: {} })).tripId).toBe('t9');
    // meal без вложенного id (нет «/») — поход не выводится.
    expect(toQueueRow(base({ entityType: 'meal', entityId: 'm1', payload: {} })).tripId).toBeUndefined();
  });

  // Правки экранов похода: entityId у них trip-scoped, хотя payload.tripId не пишется
  // (tripEditsOffline, tripLocalActions). Ссылка «Открыть поход» для них живая.
  it('manual create (entityId = tripId, без «/») → ссылка на поход', () => {
    const row = toQueueRow(base({ entityType: 'manual', entityId: 't5', action: 'create', payload: {} }));
    expect(row.tripId).toBe('t5');
    expect(row.actions).toEqual(['trip']);
  });

  it('amountOverride/priceOverride → поход из первой части entityId', () => {
    expect(toQueueRow(base({ entityType: 'amountOverride', entityId: 't5/640', payload: {} })).tripId).toBe('t5');
    expect(toQueueRow(base({ entityType: 'priceOverride', entityId: 't5/641', payload: {} })).tripId).toBe('t5');
  });

  it('checksGrand → entityId и есть поход', () => {
    const row = toQueueRow(base({ entityType: 'checksGrand', entityId: 't5', action: 'update', payload: {} }));
    expect(row.tripId).toBe('t5');
    expect(row.actions).toEqual(['trip']);
  });

  it('hero: приоритет offline → syncing → stuck → pending → empty', () => {
    expect(buildHero({ online: false, syncing: true, stuck: 1, pending: 2, lastRunAt: null }).state).toBe('offline');
    expect(buildHero({ online: true, syncing: true, stuck: 1, pending: 2, lastRunAt: null }).state).toBe('syncing');
    expect(buildHero({ online: true, syncing: false, stuck: 1, pending: 2, lastRunAt: null })).toMatchObject({
      state: 'stuck', tone: 'danger', title: 'Не всё отправлено', count: '1 не отправлено · 2 ждут',
    });
    expect(buildHero({ online: true, syncing: false, stuck: 0, pending: 3, lastRunAt: null })).toMatchObject({
      state: 'pending', count: '3 ждут отправки',
    });
    expect(buildHero({ online: true, syncing: false, stuck: 0, pending: 0, lastRunAt: null })).toMatchObject({
      state: 'empty', title: 'Всё отправлено',
    });
  });

  it('hero empty: время последней отправки, если известно', () => {
    const ts = new Date(2026, 11, 10, 12, 40).getTime();
    const hero = buildHero({ online: true, syncing: false, stuck: 0, pending: 0, lastRunAt: ts });
    expect(hero.sub).toBe('Последняя отправка — 12:40.');
  });

  it('journalForRun: только реальные итоги прогона', () => {
    const result: SyncRunResult = {
      sent: 2, failed: 1, total: 3, skipped: false, dropped: 1, reason: 'remaining',
    };
    const entries = journalForRun(result, '13:05');
    expect(entries.map((e) => [e.out, e.detail])).toEqual([
      ['sent', 'Отправлено: 2'],
      ['dropped', 'Сервер не нашёл объект: 1'],
      ['stuck', 'Не отправлено: 1'],
    ]);
    expect(journalForRun({ ...result, sent: 0, failed: 0, dropped: 0 })).toEqual([]);
  });

  it('nowTime: формат HH:MM', () => {
    expect(nowTime(new Date(2026, 0, 1, 9, 5))).toBe('09:05');
  });
});
