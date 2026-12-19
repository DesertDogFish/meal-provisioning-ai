// epic_reorder: переупорядочивание детей эпика - полная перестановка, уникальный orderNo,
// событие O.2 order_changed с actor/rulesVersion, права владельца и оркестратора.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { CardToolError, ERROR_CODES, createCardTools } from './cards.mjs';
import { openStore } from '../store/index.mjs';

const EPIC = 'k7000';
const CHILDREN = ['k7001', 'k7002', 'k7003'];
const COLUMNS = ['todo', 'in_progress', 'review', 'testing', 'pre_release', 'done']
  .map((id, position) => ({ id, title: id, position }));

let dir;
let store;
let tools;

const isCode = (code) => (error) => error instanceof CardToolError && error.code === code;
const orderOf = (id) => store.cards.get(id).orderNo;
const orders = () => CHILDREN.map(orderOf);
const reorderEvents = () => store.events.list({ cardId: EPIC, kind: 'order_changed' });

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-epic-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  for (const column of COLUMNS) store.columns.save(column);
  store.cards.create({ id: EPIC, columnId: 'todo', title: 'Эпик', type: 'feat' });
  CHILDREN.forEach((id, index) => store.cards.create({
    id, columnId: 'todo', title: 'Ребёнок ' + id, type: 'feat', parentId: EPIC, orderNo: index + 1,
  }));
  tools = createCardTools({ store, actor: 'lead', rulesVersion: '7' });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

describe('epic_reorder: порядок детей', () => {
  it('переставляет детей: orderNo = позиция в ids', () => {
    const stack = tools.epicReorder({ parent: EPIC, ids: [CHILDREN[2], CHILDREN[0], CHILDREN[1]] });

    assert.deepEqual(stack.map((card) => card.id), [CHILDREN[2], CHILDREN[0], CHILDREN[1]]);
    assert.deepEqual(stack.map((card) => card.orderNo), [1, 2, 3]);
    assert.deepEqual(orders(), [2, 3, 1]);
  });

  it('перестановка соседей 1<->2 не падает на уникальном индексе', () => {
    tools.epicReorder({ parent: EPIC, ids: [CHILDREN[1], CHILDREN[0], CHILDREN[2]] });

    assert.deepEqual(orders(), [2, 1, 3]);
  });

  it('пишет одно событие order_changed с actor/rulesVersion и порядком', () => {
    tools.epicReorder({ parent: EPIC, ids: [CHILDREN[1], CHILDREN[2], CHILDREN[0]] });

    const events = reorderEvents();
    assert.equal(events.length, 1);
    const [event] = events;
    assert.equal(event.cardId, EPIC);
    assert.equal(event.actor, 'lead');
    assert.equal(event.agent, null);
    assert.equal(event.rulesVersion, '7');
    assert.deepEqual(event.payload, {
      parentId: EPIC,
      order: [
        { id: CHILDREN[1], orderNo: 1 },
        { id: CHILDREN[2], orderNo: 2 },
        { id: CHILDREN[0], orderNo: 3 },
      ],
    });
  });
});

describe('epic_reorder: отказы', () => {
  it('чужой ребёнок - EPIC_MISMATCH, ордера и журнал не меняются', () => {
    store.cards.create({ id: 'k8000', columnId: 'todo', title: 'Другой эпик', type: 'feat' });
    store.cards.create({ id: 'k8001', columnId: 'todo', title: 'Чужой ребёнок', type: 'feat', parentId: 'k8000', orderNo: 1 });

    assert.throws(
      () => tools.epicReorder({ parent: EPIC, ids: [CHILDREN[0], 'k8001', CHILDREN[1]] }),
      isCode(ERROR_CODES.EPIC_MISMATCH),
    );
    assert.deepEqual(orders(), [1, 2, 3]);
    assert.equal(reorderEvents().length, 0);
  });

  it('неизвестная карточка или эпик - CARD_NOT_FOUND', () => {
    assert.throws(
      () => tools.epicReorder({ parent: EPIC, ids: [CHILDREN[0], 'k404', CHILDREN[1]] }),
      isCode(ERROR_CODES.CARD_NOT_FOUND),
    );
    assert.throws(
      () => tools.epicReorder({ parent: 'k404', ids: [CHILDREN[0]] }),
      isCode(ERROR_CODES.CARD_NOT_FOUND),
    );
    assert.deepEqual(orders(), [1, 2, 3]);
    assert.equal(reorderEvents().length, 0);
  });

  it('пустой или неполный ids - INVALID_ARGUMENT', () => {
    const bad = [
      undefined,
      {},
      { parent: EPIC, ids: [] },
      { parent: EPIC, ids: 'k7001' },
      { parent: EPIC, ids: [CHILDREN[0], CHILDREN[0]] },
      { parent: EPIC, ids: [CHILDREN[0], CHILDREN[1]] },
      { ids: [CHILDREN[0], CHILDREN[1], CHILDREN[2]] },
    ];
    for (const args of bad) {
      assert.throws(() => tools.epicReorder(args), isCode(ERROR_CODES.INVALID_ARGUMENT), JSON.stringify(args));
    }
    assert.deepEqual(orders(), [1, 2, 3]);
    assert.equal(reorderEvents().length, 0);
  });
});

describe('epic_reorder: права', () => {
  it('агент не может, владелец и оркестратор могут', () => {
    const agentTools = createCardTools({ store, actor: 'agent', agent: 'coder-1' });

    assert.throws(
      () => agentTools.epicReorder({ parent: EPIC, ids: [...CHILDREN] }),
      isCode(ERROR_CODES.INVALID_ARGUMENT),
    );
    assert.deepEqual(orders(), [1, 2, 3]);
    assert.equal(reorderEvents().length, 0);

    const userTools = createCardTools({ store, actor: 'user' });
    const stack = userTools.epicReorder({ parent: EPIC, ids: [...CHILDREN].reverse() });

    assert.deepEqual(stack.map((card) => card.id), [...CHILDREN].reverse());
    assert.deepEqual(orders(), [3, 2, 1]);
    assert.equal(reorderEvents()[0].actor, 'user');
  });
});

describe('epic_children: оценка детей - в полях карточки', () => {
  it('complexity и estimateMinutes пишутся в поля ребёнка', () => {
    const created = tools.epicChildren(EPIC, [{ title: 'С оценкой', complexity: 3, estimateMinutes: 45 }]);

    assert.equal(created.length, 1);
    assert.equal(created[0].complexity, 3);
    assert.equal(created[0].estimateMinutes, 45);
    assert.equal(store.cards.get(created[0].id).estimateMin, 45);
    assert.equal(created[0].parent, EPIC);
  });

  it('половина оценки отклоняется, ребёнок не создан', () => {
    const before = store.cards.listChildren(EPIC).length;

    assert.throws(() => tools.epicChildren(EPIC, [{ title: 'Половина', complexity: 2 }]), /парой/);
    assert.equal(store.cards.listChildren(EPIC).length, before);
  });
});
