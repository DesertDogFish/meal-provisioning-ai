import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openStore } from './index.mjs';

/** Temp project store per test: no test touches the owner's .dsh data. */
async function withStore(run) {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-notifications-'));
  const store = openStore({ root: dir });
  try {
    await run(store);
  } finally {
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
}

test('create и list: новые первыми, payload объектом, cardId сохраняется', async () => {
  await withStore(async (store) => {
    store.notifications.create({
      id: 'n1', kind: 'ci_red', cardId: 'k1', payload: { text: 'CI красный', sha: 'abc' }, createdAt: '2026-01-01T00:00:00.000Z',
    });
    store.notifications.create({ id: 'n2', kind: 'card_done', payload: { text: 'готово' }, createdAt: '2026-01-02T00:00:00.000Z' });

    const all = store.notifications.list();
    assert.deepEqual(all.map((item) => item.id), ['n2', 'n1']);
    assert.deepEqual(all[1], {
      id: 'n1',
      kind: 'ci_red',
      cardId: 'k1',
      payload: { text: 'CI красный', sha: 'abc' },
      createdAt: '2026-01-01T00:00:00.000Z',
      ackedAt: null,
      ackedBy: null,
    });
    assert.equal(store.notifications.unackedCount(), 2);
  });
});

test('ack идемпотентен: помечает один раз, повтор не меняет ackedAt/ackedBy и счётчик', async () => {
  await withStore(async (store) => {
    store.notifications.create({ id: 'n1', kind: 'ci_red' });
    store.notifications.create({ id: 'n2', kind: 'spawn_idle' });
    assert.equal(store.notifications.unackedCount(), 2);

    const first = store.notifications.ack('n1', 'user', '2026-01-01T10:00:00.000Z');
    assert.equal(first.ackedAt, '2026-01-01T10:00:00.000Z');
    assert.equal(first.ackedBy, 'user');
    assert.equal(store.notifications.unackedCount(), 1);

    const second = store.notifications.ack('n1', 'lead', '2026-01-01T11:00:00.000Z');
    assert.equal(second.ackedAt, '2026-01-01T10:00:00.000Z');
    assert.equal(second.ackedBy, 'user');
    assert.equal(store.notifications.unackedCount(), 1);

    assert.deepEqual(store.notifications.list({ unackedOnly: true }).map((item) => item.id), ['n2']);
    assert.deepEqual(store.notifications.list().map((item) => item.id).sort(), ['n1', 'n2']);
  });
});

test('ack неизвестного id: null, а не исключение', async () => {
  await withStore(async (store) => {
    assert.equal(store.notifications.ack('нет-такого'), null);
  });
});

test('валидация входа: пустые id/kind, payload не объект, unackedOnly не boolean', async () => {
  await withStore(async (store) => {
    assert.throws(() => store.notifications.create({ id: '', kind: 'x' }), /notifications\.id/);
    assert.throws(() => store.notifications.create({ kind: '' }), /notifications\.kind/);
    assert.throws(() => store.notifications.create({ kind: 'x', payload: 'строка' }), /payload/);
    assert.throws(() => store.notifications.create({ kind: 'x', cardId: '' }), /cardId/);
    assert.throws(() => store.notifications.ack(''), /ack\.id/);
    assert.throws(() => store.notifications.list({ unackedOnly: 'да' }), /unackedOnly/);
    assert.equal(store.notifications.unackedCount(), 0);
  });
});

test('данные переживают переоткрытие store', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-notifications-'));
  try {
    const first = openStore({ root: dir });
    first.notifications.create({ id: 'n1', kind: 'ci_red', payload: { text: 'x' } });
    first.notifications.ack('n1', 'lead', '2026-01-01T00:00:00.000Z');
    first.close();

    const second = openStore({ root: dir });
    try {
      const [row] = second.notifications.list();
      assert.equal(row.id, 'n1');
      assert.equal(row.ackedBy, 'lead');
      assert.equal(second.notifications.unackedCount(), 0);
    } finally {
      second.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
