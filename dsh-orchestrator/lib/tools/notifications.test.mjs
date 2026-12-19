import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openStore } from '../store/index.mjs';
import { NotificationToolError, createNotificationTools } from './notifications.mjs';

/** Temp project store with two unread notifications: n2 is newer than n1. */
async function withTools(run, { actor = 'user' } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-notification-tools-'));
  const store = openStore({ root: dir });
  store.notifications.create({ id: 'n1', kind: 'ci_red', payload: { text: 'CI красный' }, createdAt: '2026-01-01T00:00:00.000Z' });
  store.notifications.create({ id: 'n2', kind: 'card_done', payload: { text: 'готово' }, createdAt: '2026-01-02T00:00:00.000Z' });
  try {
    await run(createNotificationTools({ store, actor }), store);
  } finally {
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
}

test('notification_list: новые первыми, счётчик непрочитанных, unackedOnly фильтрует', async () => {
  await withTools(async (tools, store) => {
    const all = tools.notificationList();
    assert.deepEqual(all.notifications.map((item) => item.id), ['n2', 'n1']);
    assert.equal(all.unackedCount, 2);

    store.notifications.ack('n1');
    assert.deepEqual(tools.notificationList({ unackedOnly: true }).notifications.map((item) => item.id), ['n2']);
    assert.equal(tools.notificationList({ unackedOnly: false }).notifications.length, 2);
  });
});

test('notification_ack: помечает, уменьшает счётчик 2 -> 1, повтор идемпотентен (1, ackedAt тот же)', async () => {
  await withTools(async (tools) => {
    const first = tools.notificationAck({ id: 'n1' });
    assert.equal(first.id, 'n1');
    assert.equal(first.ackedBy, 'user');
    assert.equal(first.unackedCount, 1);

    const second = tools.notificationAck({ id: 'n1' });
    assert.equal(second.ackedAt, first.ackedAt);
    assert.equal(second.ackedBy, first.ackedBy);
    assert.equal(second.unackedCount, 1);
  });
});

test('notification_ack: неизвестный id - NOTIFICATION_NOT_FOUND', async () => {
  await withTools(async (tools) => {
    assert.throws(() => tools.notificationAck({ id: 'нет-такого' }), (error) => {
      assert.ok(error instanceof NotificationToolError);
      assert.equal(error.code, 'NOTIFICATION_NOT_FOUND');
      return true;
    });
  });
});

test('notification_ack: агенту нельзя (K: владелец/оркестратор), строка не меняется', async () => {
  await withTools(async (tools, store) => {
    assert.throws(() => tools.notificationAck({ id: 'n1' }), (error) => {
      assert.ok(error instanceof NotificationToolError);
      assert.equal(error.code, 'FORBIDDEN');
      return true;
    });
    assert.equal(store.notifications.unackedCount(), 2);
  }, { actor: 'agent' });
});

test('notification_ack_all: отмечает все 2 -> 0, повтор идемпотентен (пустой acked, 0)', async () => {
  await withTools(async (tools) => {
    const first = tools.notificationAckAll({});
    assert.deepEqual(first.acked.sort(), ['n1', 'n2']);
    assert.equal(first.unackedCount, 0);

    const second = tools.notificationAckAll({});
    assert.deepEqual(second.acked, []);
    assert.equal(second.unackedCount, 0);
  });
});

test('notification_ack_all: агенту нельзя (K: владелец/оркестратор), строки не меняются', async () => {
  await withTools(async (tools, store) => {
    assert.throws(() => tools.notificationAckAll({}), (error) => {
      assert.ok(error instanceof NotificationToolError);
      assert.equal(error.code, 'FORBIDDEN');
      return true;
    });
    assert.equal(store.notifications.unackedCount(), 2);
  }, { actor: 'agent' });
});

test('валидация: id обязателен, unackedOnly - boolean, аргументы - объект', async () => {
  await withTools(async (tools) => {
    assert.throws(() => tools.notificationAck({}), /notification_ack\.id/);
    assert.throws(() => tools.notificationAck({ id: '' }), /notification_ack\.id/);
    assert.throws(() => tools.notificationList({ unackedOnly: 'да' }), /unackedOnly/);
    assert.throws(() => tools.notificationList(null), /аргументы/);
  });
});

test('фабрика без store с notifications - TypeError', () => {
  assert.throws(() => createNotificationTools({ store: {} }), /нужен открытый store/);
});
