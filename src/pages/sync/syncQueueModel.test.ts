import { describe, expect, it } from 'vitest';

import type { SyncJournalRow, SyncQueueItem } from '../../db/schema';

import {
  buildHero, buildQueueGroups, errorTextOf, isAuthItem, isStuckItem, journalEntryOf,
  queueTime, toQueueRow, type HeroInput,
} from './syncQueueModel';

/** Одна и та же минута для очереди, журнала и hero: 10.12.2026 11:40. */
const T0 = new Date(2026, 11, 10, 11, 40).getTime();

const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_UNPROCESSABLE = 422;
const HTTP_SERVER_ERROR = 500;

const queueItem = (over: Partial<SyncQueueItem> = {}): SyncQueueItem => ({
  id: 'q1',
  entityType: 'product',
  entityId: 'p1',
  action: 'update',
  payload: {},
  timestamp: T0 * 1000,
  retries: 0,
  deviceId: 'test-device',
  updatedAt: T0,
  ...over,
});

const journalRow = (over: Partial<SyncJournalRow> = {}): SyncJournalRow => ({
  id: 'j1',
  at: T0,
  entityType: 'product',
  entityId: 'p1',
  outcome: 'sent',
  ...over,
});

const heroBase: HeroInput = {
  online: true,
  syncing: false,
  stuck: 0,
  pending: 0,
  auth: 0,
  lastRunAt: null,
  runDone: 0,
  runTotal: 0,
};

const hero = (over: Partial<HeroInput> = {}) => buildHero({ ...heroBase, ...over });

describe('syncQueueModel · время и строки очереди', () => {
  it('queueTime: timestamp в микросекундах → HH:MM', () => {
    expect(queueTime(T0 * 1000)).toBe('11:40');
  });

  it('строка: имя из payload, время, поход и действия', () => {
    const row = toQueueRow(queueItem({
      entityType: 'composition',
      entityId: 't1/m1',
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

  it('product без tripId → нет действия trip и нет tripId', () => {
    const row = toQueueRow(queueItem({ entityType: 'product', entityId: 'zz-review-product-nolink' }));
    expect(row.tripId).toBeUndefined();
    expect(row.actions).toEqual([]);
  });

  it('recipe без tripId → нет действия trip', () => {
    const row = toQueueRow(queueItem({ entityType: 'recipe', entityId: 'zz-review-recipe-nolink' }));
    expect(row.tripId).toBeUndefined();
    expect(row.actions).toEqual([]);
  });

  it('product с реальным payload.tripId → действие trip ведёт в этот поход', () => {
    const row = toQueueRow(queueItem({ payload: { tripId: 't7' } }));
    expect(row.tripId).toBe('t7');
    expect(row.actions).toEqual(['trip']);
  });

  it('trip-scoped типы: trip/shopping/checklist → свой id, meal без вложенного id → нет', () => {
    expect(toQueueRow(queueItem({ entityType: 'trip', entityId: 't9' })).tripId).toBe('t9');
    expect(toQueueRow(queueItem({ entityType: 'shopping', entityId: 't9' })).tripId).toBe('t9');
    expect(toQueueRow(queueItem({ entityType: 'checklist', entityId: 't9' })).tripId).toBe('t9');
    expect(toQueueRow(queueItem({ entityType: 'meal', entityId: 'm1' })).tripId).toBeUndefined();
  });

  it('manual create (entityId = tripId) → ссылка на поход', () => {
    expect(toQueueRow(queueItem({ entityType: 'manual', entityId: 't5', action: 'create' })).tripId).toBe('t5');
  });

  it('amountOverride/priceOverride → поход из первой части entityId', () => {
    expect(toQueueRow(queueItem({ entityType: 'amountOverride', entityId: 't5/640' })).tripId).toBe('t5');
    expect(toQueueRow(queueItem({ entityType: 'priceOverride', entityId: 't5/641' })).tripId).toBe('t5');
  });

  it('checksGrand → entityId и есть поход', () => {
    expect(toQueueRow(queueItem({ entityType: 'checksGrand', entityId: 't5' })).tripId).toBe('t5');
  });
});

describe('syncQueueModel · застряло и auth', () => {
  it.each([HTTP_BAD_REQUEST, HTTP_FORBIDDEN, HTTP_UNPROCESSABLE])(
    'HTTP %i в карантине → застряло',
    (status) => {
      expect(isStuckItem(queueItem({ lastHttpStatus: status }))).toBe(true);
    },
  );

  it('stuckAt → застряло, даже без HTTP-статуса', () => {
    expect(isStuckItem(queueItem({ stuckAt: T0 }))).toBe(true);
  });

  it('обычный ретрай (lastError + retries, 5xx) НЕ застряло', () => {
    expect(isStuckItem(queueItem({
      lastError: 'sync: HTTP 500',
      lastHttpStatus: HTTP_SERVER_ERROR,
      retries: 2,
    }))).toBe(false);
  });

  it('needsAuth → auth-строка (ждёт вход), а не stuck-карантин', () => {
    const item = queueItem({ needsAuth: true });
    expect(isAuthItem(item)).toBe(true);
    expect(isStuckItem(item)).toBe(false);
    expect(toQueueRow(item).kind).toBe('stuck');
  });

  it('группирует: карантин и auth в «Не отправлено», обычный ретрай остаётся pending', () => {
    const groups = buildQueueGroups([
      queueItem({ id: 'ok' }),
      queueItem({ id: 'quarantine', stuckAt: T0 }),
      queueItem({ id: 'auth', needsAuth: true }),
      queueItem({ id: 'retry', lastError: 'sync: HTTP 500', retries: 2 }),
    ]);
    expect(groups.stuck.map((r) => r.id)).toEqual(['quarantine', 'auth']);
    expect(groups.pending.map((r) => r.id)).toEqual(['ok', 'retry']);
  });

  it('текущая строка: живая, без действий и без правого времени', () => {
    const row = toQueueRow(queueItem({ id: 'current', payload: { tripId: 't1' } }), 'current');
    expect(row.current).toBe(true);
    expect(row.right).toBe('');
    expect(row.actions).toEqual([]);
  });

  it('текущее состояние не влияет на остальные строки', () => {
    const groups = buildQueueGroups([
      queueItem({ id: 'current' }),
      queueItem({ id: 'next' }),
    ], 'current');
    expect(groups.pending[0].current).toBe(true);
    expect(groups.pending[1].current).toBe(false);
  });
});

describe('syncQueueModel · причина ошибки', () => {
  it.each([
    [HTTP_FORBIDDEN, '403'],
    [HTTP_UNPROCESSABLE, '422'],
    [HTTP_BAD_REQUEST, '400'],
  ])('HTTP %i → человеческая причина со статусом', (status, expected) => {
    const text = errorTextOf(queueItem({ lastHttpStatus: status, lastError: `sync: HTTP ${status}` })) ?? '';
    expect(text).toContain(expected);
    expect(text).not.toContain('sync:');
  });

  it('auth без статуса → «ждёт входа», а не сырой lastError', () => {
    const text = errorTextOf(queueItem({ needsAuth: true, lastError: 'sync: HTTP 401' })) ?? '';
    expect(text).toMatch(/вход/i);
    expect(text).not.toContain('sync:');
  });

  it('неизвестная ошибка без статуса → нейтральный текст, без lastError', () => {
    const text = errorTextOf(queueItem({ lastError: 'boom: internal stack' })) ?? '';
    expect(text).not.toContain('boom');
    expect(text.length).toBeGreaterThan(0);
  });

  it('чистая строка → причины нет', () => {
    expect(errorTextOf(queueItem())).toBeUndefined();
  });
});

describe('syncQueueModel · журнал', () => {
  it('мапит реальную запись журнала: исход, время, подпись и detail', () => {
    const entry = journalEntryOf(journalRow({
      id: 'j42',
      at: T0,
      entityType: 'meal',
      entityId: 't1/m1',
      outcome: 'merged',
      detail: 'слито: моё — 2, с сервера — 1',
    }));
    expect(entry).toMatchObject({
      id: 'j42',
      time: '11:40',
      out: 'merged',
      detail: 'слито: моё — 2, с сервера — 1',
    });
    expect(entry.text).not.toContain('t1');
    expect(entry.text).not.toContain('m1');
  });

  it('неизвестный entityType не печатает технический id', () => {
    const entry = journalEntryOf(journalRow({ entityType: 'zz-unknown', entityId: 'secret-42' }));
    expect(entry.text).not.toContain('secret-42');
    expect(entry.text.length).toBeGreaterThan(0);
  });
});

describe('syncQueueModel · hero', () => {
  it('приоритет: offline → syncing → auth → застряло → ждут → пусто', () => {
    expect(hero({ online: false, syncing: true, auth: 1, stuck: 1, pending: 2 }).state).toBe('offline');
    expect(hero({ syncing: true, auth: 1, stuck: 1, pending: 2 }).state).toBe('syncing');
    expect(hero({ auth: 1, stuck: 1, pending: 2 }).state).toBe('auth');
    expect(hero({ stuck: 1, pending: 2 }).state).toBe('default');
    expect(hero({ stuck: 1, pending: 0 }).state).toBe('stuck');
    expect(hero({ pending: 3 }).state).toBe('pendingOnly');
    expect(hero().state).toBe('empty');
  });

  it('default: «Не всё отправлено», счётчик двумя частями', () => {
    expect(hero({ stuck: 1, pending: 2 })).toMatchObject({
      state: 'default',
      tone: 'danger',
      title: 'Не всё отправлено',
      action: { kind: 'primary', label: 'Синхронизировать', act: 'sync' },
      count: { stuck: '1 не отправлено', pending: '2 ждут' },
    });
  });

  it('stuck без pending: «Нужно решение»', () => {
    expect(hero({ stuck: 1 })).toMatchObject({
      state: 'stuck',
      title: 'Нужно решение',
      count: { stuck: '1 не отправлено' },
    });
  });

  it('auth: «Нужно войти» и ссылка на вход', () => {
    expect(hero({ auth: 1, pending: 2 })).toMatchObject({
      state: 'auth',
      tone: 'warn',
      title: 'Нужно войти',
      action: { kind: 'link', label: 'Войти', to: '/login' },
    });
  });

  it('syncing: прогресс прогона вместо «осталось»', () => {
    expect(hero({ syncing: true, pending: 3, runDone: 2, runTotal: 5 })).toMatchObject({
      state: 'syncing',
      sub: 'Отправлено 2 из 5.',
    });
  });

  it('offline: без кнопки, с hint', () => {
    const model = hero({ online: false, pending: 2 });
    expect(model.action).toBeUndefined();
    expect(model.hint).toBe('Сеть появится — отправим сами');
  });

  it('empty: время последней отправки, если известно', () => {
    expect(hero({ lastRunAt: T0 }).sub).toBe('Последняя отправка — 11:40.');
  });
});
