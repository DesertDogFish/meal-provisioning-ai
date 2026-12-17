// k4687: flow-runner - событие двигает карточку через движок флоу и store.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { FLOW_EVENT, applyEvent, flowForCard } from './flow-runner.mjs';
import { openStore } from './store/index.mjs';

const CARD = 'k4687';
const COLUMNS = [
  { id: 'c1', title: 'Todo', position: 1 },
  { id: 'c2', title: 'In Progress', position: 2 },
  { id: 'c3', title: 'Review', position: 3 },
  { id: 'c4', title: 'Done', position: 4 },
];

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-runner-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  for (const column of COLUMNS) store.columns.save(column);
  store.cards.create({ id: CARD, columnId: 'c1', title: 'Событие двигает карточку', type: 'standard' });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

const apply = (params) => applyEvent({ store, cardId: CARD, actor: 'lead', ...params });
const flowEvents = () => store.events.list({ cardId: CARD, kind: FLOW_EVENT }).reverse();
const columnEnters = () => store.events.list({ cardId: CARD, kind: 'column_enter' }).reverse();
const card = () => store.cards.get(CARD);

describe('flowForCard: пресет по типу карточки', () => {
  it('тип - имя пресета', () => {
    expect(flowForCard({ type: 'lite' }).id).toBe('lite');
    expect(flowForCard({ type: 'full' }).id).toBe('full');
  });

  it('неизвестный тип и отсутствие карточки - standard', () => {
    expect(flowForCard({ type: 'bug' }).id).toBe('standard');
    expect(flowForCard({ type: null }).id).toBe('standard');
    expect(flowForCard(null).id).toBe('standard');
  });
});

describe('applyEvent: auto-этап', () => {
  it('двигается без decision и пишет columnMove и flow_transition', () => {
    const result = apply({ event: 'start' });

    expect(result).toMatchObject({ ok: true, moved: true, from: 'todo', to: 'coding', column: { from: 'c1', to: 'c2' } });
    expect(card().columnId).toBe('c2');
    const [enter] = columnEnters();
    expect(enter.payload).toEqual({ from: 'c1', to: 'c2', reason: expect.stringMatching(/флоу: todo → coding/) });
    const [transition] = flowEvents();
    expect(transition.payload).toEqual({
      from: 'todo', to: 'coding', event: 'start', decision: null, actor: 'lead',
    });
  });

  it('без события идёт по переходу по умолчанию', () => {
    expect(apply({})).toMatchObject({ ok: true, moved: true, to: 'coding' });
  });

  it('неизвестное событие не двигает карточку и ничего не пишет', () => {
    apply({ event: 'start' });
    const before = flowEvents().length;

    const result = apply({ event: 'nonsense', decision: 'accept' });

    expect(result).toMatchObject({ ok: false, reason: expect.stringMatching(/неизвестное событие «nonsense»/) });
    expect(card().columnId).toBe('c2');
    expect(flowEvents()).toHaveLength(before);
  });

  it('неизвестная карточка - отказ без записи', () => {
    expect(applyEvent({ store, cardId: 'k404', event: 'start' }))
      .toEqual({ ok: false, reason: 'карточка «k404» не найдена', state: null });
  });
});

describe('applyEvent: owner-этап', () => {
  beforeEach(() => apply({ event: 'start' })); // coding, owner

  it('без decision не двигается и НИЧЕГО не меняет', () => {
    const before = flowEvents().length;

    expect(apply({ event: 'submit' })).toEqual({
      ok: false,
      reason: 'нужно решение оркестратора',
      state: { stage: 'coding', history: ['todo'], blocked: false },
    });
    expect(card().columnId).toBe('c2');
    expect(flowEvents()).toHaveLength(before);
    expect(columnEnters()).toHaveLength(1);
  });

  it('accept двигает вперёд', () => {
    expect(apply({ event: 'submit', decision: 'accept' }))
      .toMatchObject({ ok: true, moved: true, from: 'coding', to: 'review', column: { from: 'c2', to: 'c3' } });
    expect(card().columnId).toBe('c3');
  });

  it('return возвращает на предыдущий этап по onFail=back', () => {
    apply({ event: 'submit', decision: 'accept' }); // review

    expect(apply({ event: 'reject', decision: 'return' }))
      .toMatchObject({ ok: true, moved: true, from: 'review', to: 'coding', column: { from: 'c3', to: 'c2' } });
    expect(card().columnId).toBe('c2');
    expect(flowEvents().at(-1).payload).toMatchObject({ from: 'review', to: 'coding', decision: 'return' });
  });

  it('block оставляет на этапе, помечает blocked и не двигает колонку', () => {
    const enters = columnEnters().length;

    const result = apply({ event: 'submit', decision: 'block' });

    expect(result).toMatchObject({ ok: true, moved: true, state: { stage: 'coding', blocked: true } });
    expect(card().columnId).toBe('c2');
    expect(columnEnters()).toHaveLength(enters);
    expect(flowEvents().at(-1).payload).toMatchObject({ from: 'coding', to: 'coding', event: 'submit', decision: 'block' });
  });

  it('accept после block снимает пометку и двигает', () => {
    apply({ event: 'submit', decision: 'block' });

    expect(apply({ event: 'submit', decision: 'accept' }))
      .toMatchObject({ ok: true, moved: true, to: 'review', state: { blocked: false } });
  });

  it('неизвестное решение - TypeError', () => {
    expect(() => apply({ event: 'submit', decision: 'maybe' })).toThrow(/неизвестное решение «maybe»/);
  });
});

describe('applyEvent: идемпотентность', () => {
  it('повтор того же события с тем же решением не двигает второй раз', () => {
    apply({ event: 'start' });
    apply({ event: 'submit', decision: 'accept' });
    const before = flowEvents().length;

    const again = apply({ event: 'submit', decision: 'accept' });

    expect(again).toMatchObject({ ok: true, moved: false, reason: 'событие уже применено', state: { stage: 'review' } });
    expect(card().columnId).toBe('c3');
    expect(flowEvents()).toHaveLength(before);
  });

  it('то же событие с другим решением - новое действие', () => {
    apply({ event: 'start' });
    apply({ event: 'submit', decision: 'accept' }); // review

    expect(apply({ event: 'submit', decision: 'return' }))
      .toMatchObject({ ok: true, moved: true, to: 'coding' });
  });
});

describe('applyEvent: колонки и переходы', () => {
  it('переход между этапами одной колонки не пишет columnMove, но пишет flow_transition', () => {
    apply({ event: 'start' });
    apply({ event: 'submit', decision: 'accept' }); // review, c3
    const enters = columnEnters().length;

    apply({ event: 'approve', decision: 'accept' }); // release, тоже c3

    expect(card().columnId).toBe('c3');
    expect(columnEnters()).toHaveLength(enters);
    expect(flowEvents().at(-1).payload).toMatchObject({ from: 'review', to: 'release', event: 'approve' });
  });

  it('финальный этап: переход в c4 и больше некуда', () => {
    apply({ event: 'start' });
    apply({ event: 'submit', decision: 'accept' });
    apply({ event: 'approve', decision: 'accept' });

    expect(apply({ event: 'done', decision: 'accept' }))
      .toMatchObject({ ok: true, moved: true, to: 'done', column: { from: 'c3', to: 'c4' } });
    expect(card().columnId).toBe('c4');
    expect(apply({ event: 'done', decision: 'accept' })).toMatchObject({ ok: true, moved: false });
  });

  it('сбой записи flow_transition откатывает и карточку, и колонки', () => {
    const failing = {
      ...store,
      events: {
        ...store.events,
        append: (args) => {
          if (args.kind === FLOW_EVENT) throw new Error('сбой журнала');
          return store.events.append(args);
        },
      },
    };

    expect(() => applyEvent({ store: failing, cardId: CARD, event: 'start' })).toThrow(/сбой журнала/);
    expect(card().columnId).toBe('c1');
    expect(store.events.list({ cardId: CARD })).toHaveLength(0);
  });
});
