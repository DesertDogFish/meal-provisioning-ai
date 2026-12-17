// k4875: серверный realtime-канал store - курсор since, дедуп по id, добор после
// разрыва, кольцевой буфер медленных подписчиков, фильтры kinds/cardId, отписка, withChannel.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createChannel, eventsAfter, withChannel } from './realtime.mjs';
import { openStore } from './store/index.mjs';

/** Событие журнала в том виде, в каком его отдаёт store.events. */
const ev = (id, extra = {}) => ({
  id, ts: '2026-01-01T00:00:00.000Z', kind: 'stage', cardId: 'k1', payload: null, ...extra,
});

/** Store только с журналом: list как в events.mjs - ts DESC, id DESC, until включительный. */
const journalStore = (events) => ({
  events: {
    list({ until, limit = 100 } = {}) {
      return events
        .filter((event) => until === undefined || event.ts <= until)
        .slice()
        .sort((a, b) => (a.ts === b.ts ? b.id - a.id : b.ts.localeCompare(a.ts)))
        .slice(0, limit);
    },
  },
});

describe('eventsAfter: добор из журнала по курсору id', () => {
  it('страницами от новых к старым отдаёт все события с id > since по возрастанию', () => {
    const events = Array.from({ length: 450 }, (_, i) => ev(i + 1, {
      ts: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
    }));
    const got = eventsAfter(journalStore(events), 100);
    expect(got).toHaveLength(350);
    expect(got[0].id).toBe(101);
    expect(got[349].id).toBe(450);
  });

  it('курсор в середине страницы: отдаёт только то, что старше него', () => {
    const events = Array.from({ length: 250 }, (_, i) => ev(i + 1, {
      ts: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
    }));
    expect(eventsAfter(journalStore(events), 240).map((event) => event.id))
      .toEqual([241, 242, 243, 244, 245, 246, 247, 248, 249, 250]);
  });

  it('пустой журнал - пустой добор', () => {
    expect(eventsAfter(journalStore([]), 0)).toEqual([]);
  });

  it('один ts на страницу и больше: не зависает, отдаёт ровно страницу', () => {
    const events = Array.from({ length: 250 }, (_, i) => ev(i + 1));
    const got = eventsAfter(journalStore(events), 0);
    // Граница по ts не двигается - дальше не продвинуться; отдано то, что видно.
    expect(got).toHaveLength(200);
    expect(got[0].id).toBe(51);
    expect(got[199].id).toBe(250);
  });
});

describe('createChannel: подписка и публикация', () => {
  let dir;
  let store;
  let channel;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'realtime-'));
    store = openStore({ file: path.join(dir, 'orchestrator.db') });
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
    for (const id of ['k1', 'k2']) store.cards.create({ id, columnId: 'todo', title: id });
    channel = createChannel({ store });
  });

  afterEach(() => {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const append = (kind = 'stage', cardId = 'k1') => store.events.append({ kind, cardId, actor: 'agent' });

  it('подписка с since добирает пропущенные события по порядку id', () => {
    const events = [append(), append(), append(), append(), append()];
    const got = [];
    channel.subscribe({ since: events[1].id }, (event) => got.push(event.id));
    expect(got).toEqual([events[2].id, events[3].id, events[4].id]);
  });

  it('since: null - без добора, только live', () => {
    append();
    const got = [];
    channel.subscribe({ since: null }, (event) => got.push(event.id));
    expect(got).toEqual([]);
    const live = append();
    channel.publish(live);
    expect(got).toEqual([live.id]);
  });

  it('дедуп по id: повторная публикация не доставляется дважды', () => {
    const events = [append(), append(), append(), append()];
    const got = [];
    channel.subscribe({ since: events[1].id }, (event) => got.push(event.id));
    channel.publish(events[3]);
    channel.publish(events[0]);
    const live = append();
    channel.publish(live);
    expect(got).toEqual([events[2].id, events[3].id, live.id]);
  });

  it('фильтры kinds и cardId работают и в доборе, и в live', () => {
    append('started', 'k1');
    append('done', 'k1');
    append('started', 'k2');
    const got = [];
    channel.subscribe({ since: 0, kinds: ['started'], cardId: 'k1' }, (event) => got.push(event.kind + ':' + event.cardId));
    expect(got).toEqual(['started:k1']);
    channel.publish(append('started', 'k2'));
    channel.publish(append('done', 'k1'));
    channel.publish(append('started', 'k1'));
    expect(got).toEqual(['started:k1', 'started:k1']);
  });

  it('пустой массив kinds не пропускает ничего', () => {
    const got = [];
    channel.subscribe({ since: 0, kinds: [] }, (event) => got.push(event.id));
    append();
    expect(got).toEqual([]);
  });

  it('отписка прекращает доставку и повторный вызов безопасен', () => {
    const got = [];
    const off = channel.subscribe({ since: null }, (event) => got.push(event.id));
    const first = append();
    channel.publish(first);
    off();
    off();
    channel.publish(append());
    expect(got).toEqual([first.id]);
  });

  it('ошибка подписчика не мешает остальным, onError её получает', () => {
    const got = [];
    const errors = [];
    channel.subscribe({ since: null }, () => { throw new Error('boom'); });
    channel.subscribe({ since: null }, (event) => got.push(event.id));
    channel.subscribe({ since: null, onError: (error) => errors.push(error.message) }, () => { throw new Error('bad'); });
    channel.publish(ev(1));
    expect(got).toEqual([1]);
    expect(errors).toEqual(['bad']);
  });

  it('медленный подписчик не блокирует быстрого и получает последние N', async () => {
    const slow = [];
    const fast = [];
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const ring = createChannel({ store, bufferSize: 3 });
    ring.subscribe({ since: null }, (event) => { slow.push(event.id); return gate; });
    ring.subscribe({ since: null }, (event) => { fast.push(event.id); });
    for (let id = 1; id <= 6; id += 1) ring.publish(ev(id));
    expect(fast).toEqual([1, 2, 3, 4, 5, 6]);
    expect(slow).toEqual([1]);
    release();
    await gate;
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Первое уже было в работе; из очереди 2..6 кольцо оставило последние три.
    expect(slow).toEqual([1, 4, 5, 6]);
  });

  it('publish валидирует событие', () => {
    expect(() => channel.publish(null)).toThrow(/событие - объект/);
    expect(() => channel.publish({ kind: 'stage' })).toThrow(/id события/);
    expect(() => channel.publish({ id: 1, kind: ' ' })).toThrow(/kind/);
  });

  it('subscribe и bufferSize валидируют аргументы', () => {
    expect(() => channel.subscribe({ since: null })).toThrow(/onEvent/);
    expect(() => channel.subscribe({ since: -1 }, () => {})).toThrow(/since/);
    expect(() => channel.subscribe({ kinds: 'stage' }, () => {})).toThrow(/kinds/);
    expect(() => channel.subscribe({ cardId: 5 }, () => {})).toThrow(/cardId/);
    expect(() => channel.subscribe({ onError: 5 }, () => {})).toThrow(/onError/);
    expect(() => createChannel({ store, bufferSize: 0 })).toThrow(/bufferSize/);
    expect(() => createChannel({})).toThrow(/store/);
  });
});

describe('withChannel: мутации store публикуют события', () => {
  let dir;
  let store;
  let channel;
  let wrapped;
  let got;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'with-channel-'));
    store = openStore({ file: path.join(dir, 'orchestrator.db') });
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'k1' });
    channel = createChannel({ store });
    wrapped = withChannel(store, channel);
    got = [];
    channel.subscribe({ since: null }, (event) => got.push(event));
  });

  afterEach(() => {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('append через обёртку публикуется, мимо обёртки - нет', () => {
    const viaWrapper = wrapped.events.append({ kind: 'started', cardId: 'k1', actor: 'agent' });
    expect(got.map((event) => event.id)).toEqual([viaWrapper.id]);
    store.events.append({ kind: 'done', cardId: 'k1', actor: 'agent' });
    expect(got).toHaveLength(1);
  });

  it('columnMove публикует оба события пары', () => {
    const written = wrapped.events.columnMove({
      cardId: 'k1', from: 'todo', to: 'in_progress', reason: 'старт', actor: 'agent',
    });
    expect(got.map((event) => event.kind)).toEqual(['column_leave', 'column_enter']);
    expect(got.map((event) => event.id)).toEqual(written.map((event) => event.id));
  });

  it('в транзакции публикация ждёт коммита', () => {
    wrapped.transaction(() => {
      wrapped.events.append({ kind: 'started', cardId: 'k1', actor: 'agent' });
      expect(got).toEqual([]);
    });
    expect(got.map((event) => event.kind)).toEqual(['started']);
  });

  it('откат транзакции не публикует ничего', () => {
    expect(() => wrapped.transaction(() => {
      wrapped.events.append({ kind: 'started', cardId: 'k1', actor: 'agent' });
      throw new Error('rollback');
    })).toThrow('rollback');
    expect(got).toEqual([]);
    expect(store.events.list({ kind: 'started' })).toEqual([]);
  });

  it('вложенная транзакция публикует только после внешней', () => {
    wrapped.transaction(() => {
      wrapped.transaction(() => {
        wrapped.events.append({ kind: 'started', cardId: 'k1', actor: 'agent' });
      });
      expect(got).toEqual([]);
    });
    expect(got).toHaveLength(1);
  });

  it('контракты репозиториев не меняются', () => {
    expect(wrapped.file).toBe(store.file);
    expect(wrapped.cards).toBe(store.cards);
    expect(wrapped.events.get).toBe(store.events.get);
    const event = wrapped.events.append({ kind: 'stage', cardId: 'k1', actor: 'agent', payload: { n: 1 } });
    expect(event).toMatchObject({ kind: 'stage', cardId: 'k1', actor: 'agent', payload: { n: 1 } });
    expect(store.events.get(event.id)).toEqual(event);
  });

  it('валидирует вход', () => {
    expect(() => withChannel(null, channel)).toThrow(/store/);
    expect(() => withChannel(store, {})).toThrow(/channel/);
  });
});
