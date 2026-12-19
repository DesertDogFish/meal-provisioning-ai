// k4875: серверный realtime-канал store - курсор since, дедуп по id, добор после
// разрыва, кольцевой буфер медленных подписчиков, фильтры kinds/cardId, отписка, withChannel.
// k4907: добор идёт одним запросом по курсору afterId, страницы по ts не нужны.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { createChannel, eventsAfter, withChannel } from './realtime.mjs';
import { openStore } from './store/index.mjs';

/** Событие журнала в том виде, в каком его отдаёт store.events. */
const ev = (id, extra = {}) => ({
  id, ts: '2026-01-01T00:00:00.000Z', kind: 'stage', cardId: 'k1', payload: null, ...extra,
});

/**
 * Store только с журналом: list как в events.mjs - afterId: id ASC (без limit по
 * умолчанию), иначе ts DESC, id DESC; until включительный.
 */
const journalStore = (events, calls = []) => ({
  events: {
    list({ afterId, until, limit } = {}) {
      calls.push({ afterId, until, limit });
      const rows = events
        .filter((event) => afterId === undefined || event.id > afterId)
        .filter((event) => until === undefined || event.ts <= until);
      if (afterId === undefined) {
        return rows
          .slice()
          .sort((a, b) => (a.ts === b.ts ? b.id - a.id : b.ts.localeCompare(a.ts)))
          .slice(0, limit ?? 100);
      }
      return rows.slice().sort((a, b) => a.id - b.id).slice(0, limit ?? rows.length);
    },
  },
});

describe('eventsAfter: добор из журнала по курсору id', () => {
  const events = Array.from({ length: 450 }, (_, i) => ev(i + 1, {
    ts: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
  }));

  it('продолжает с места: только id > since, по возрастанию id', () => {
    const got = eventsAfter(journalStore(events), 100).map((event) => event.id);
    assert.deepEqual(got, Array.from({ length: 350 }, (_, i) => i + 101));
  });

  it('не дублирует: событие курсора и более старые не отдаются повторно', () => {
    const got = eventsAfter(journalStore(events), 240).map((event) => event.id);
    assert.deepEqual(got, Array.from({ length: 210 }, (_, i) => i + 241));
    assert.equal(new Set(got).size, got.length);
  });

  it('пусто после последнего события и на пустом журнале', () => {
    assert.deepEqual(eventsAfter(journalStore(events), 450), []);
    assert.deepEqual(eventsAfter(journalStore([]), 0), []);
  });

  it('добор - один запрос, без страниц по ts', () => {
    const calls = [];
    eventsAfter(journalStore(events, calls), 0);
    assert.equal(calls.length, 1);
    assert.partialDeepStrictEqual(calls[0], { afterId: 0, until: undefined });
  });

  it('limit - необязательная граница одной страницы', () => {
    assert.deepEqual(eventsAfter(journalStore(events), 0, { limit: 3 }).map((event) => event.id), [1, 2, 3]);
  });

  it('валидирует курсор и limit', () => {
    assert.throws(() => eventsAfter(journalStore(events), -1), /since/);
    assert.throws(() => eventsAfter(journalStore(events), 1.5), /since/);
    assert.throws(() => eventsAfter(journalStore(events), 0, { limit: 0 }), /limit/);
  });
});

describe('store.events.list: курсор afterId', () => {
  let dir;
  let store;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'events-after-'));
    store = openStore({ file: path.join(dir, 'orchestrator.db') });
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
    for (const id of ['k1', 'k2']) store.cards.create({ id, columnId: 'todo', title: id });
  });

  afterEach(() => {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('WHERE id > afterId ORDER BY id ASC вместе с until, limit и фильтрами', () => {
    const first = store.events.append({ kind: 'started', cardId: 'k1', ts: '2026-01-02T00:00:00.000Z' });
    const second = store.events.append({ kind: 'done', cardId: 'k2', ts: '2026-01-01T00:00:00.000Z' });
    const third = store.events.append({ kind: 'started', cardId: 'k2', ts: '2026-01-03T00:00:00.000Z' });

    // порядок по id, а не по ts: second записан позже first, хотя его ts старше
    assert.deepEqual(store.events.list({ afterId: first.id }).map((event) => event.id), [second.id, third.id]);
    assert.deepEqual(store.events.list({ afterId: first.id, limit: 1 }).map((event) => event.id), [second.id]);
    assert.deepEqual(store.events.list({ afterId: first.id, until: '2026-01-02T00:00:00.000Z' }).map((event) => event.id), [second.id]);
    assert.deepEqual(store.events.list({ afterId: first.id, kind: 'started' }).map((event) => event.id), [third.id]);
    assert.deepEqual(store.events.list({ afterId: first.id, cardId: 'k2' }).map((event) => event.id), [second.id, third.id]);
    assert.deepEqual(store.events.list({ afterId: third.id }), []);
  });

  it('без limit курсор отдаёт весь остаток журнала, а не страницу по умолчанию', () => {
    for (let i = 0; i < 120; i += 1) store.events.append({ kind: 'stage' });
    assert.equal(store.events.list({ afterId: 0 }).length, 120);
    assert.equal(store.events.list().length, 100);
  });

  it('afterId - целый id >= 0', () => {
    assert.throws(() => store.events.list({ afterId: -1 }), /afterId/);
    assert.throws(() => store.events.list({ afterId: 1.5 }), /afterId/);
    assert.throws(() => store.events.list({ afterId: null }), /afterId/);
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
    assert.deepEqual(got, [events[2].id, events[3].id, events[4].id]);
  });

  it('since: null - без добора, только live', () => {
    append();
    const got = [];
    channel.subscribe({ since: null }, (event) => got.push(event.id));
    assert.deepEqual(got, []);
    const live = append();
    channel.publish(live);
    assert.deepEqual(got, [live.id]);
  });

  it('дедуп по id: повторная публикация не доставляется дважды', () => {
    const events = [append(), append(), append(), append()];
    const got = [];
    channel.subscribe({ since: events[1].id }, (event) => got.push(event.id));
    channel.publish(events[3]);
    channel.publish(events[0]);
    const live = append();
    channel.publish(live);
    assert.deepEqual(got, [events[2].id, events[3].id, live.id]);
  });

  it('фильтры kinds и cardId работают и в доборе, и в live', () => {
    append('started', 'k1');
    append('done', 'k1');
    append('started', 'k2');
    const got = [];
    channel.subscribe({ since: 0, kinds: ['started'], cardId: 'k1' }, (event) => got.push(event.kind + ':' + event.cardId));
    assert.deepEqual(got, ['started:k1']);
    channel.publish(append('started', 'k2'));
    channel.publish(append('done', 'k1'));
    channel.publish(append('started', 'k1'));
    assert.deepEqual(got, ['started:k1', 'started:k1']);
  });

  it('фильтры сужают добор после курсора, а не только live', () => {
    const first = append('started', 'k1');
    append('done', 'k1');
    append('started', 'k2');
    const last = append('started', 'k1');
    const got = [];
    channel.subscribe({ since: first.id, kinds: ['started'], cardId: 'k1' }, (event) => got.push(event.id));
    assert.deepEqual(got, [last.id]);
  });

  it('пустой массив kinds не пропускает ничего', () => {
    const got = [];
    channel.subscribe({ since: 0, kinds: [] }, (event) => got.push(event.id));
    append();
    assert.deepEqual(got, []);
  });

  it('отписка прекращает доставку и повторный вызов безопасен', () => {
    const got = [];
    const off = channel.subscribe({ since: null }, (event) => got.push(event.id));
    const first = append();
    channel.publish(first);
    off();
    off();
    channel.publish(append());
    assert.deepEqual(got, [first.id]);
  });

  it('ошибка подписчика не мешает остальным, onError её получает', () => {
    const got = [];
    const errors = [];
    channel.subscribe({ since: null }, () => { throw new Error('boom'); });
    channel.subscribe({ since: null }, (event) => got.push(event.id));
    channel.subscribe({ since: null, onError: (error) => errors.push(error.message) }, () => { throw new Error('bad'); });
    channel.publish(ev(1));
    assert.deepEqual(got, [1]);
    assert.deepEqual(errors, ['bad']);
  });

  it('async-бросок в onEvent: остальные живы, onError получает причину', async () => {
    const got = [];
    const errors = [];
    channel.subscribe({ since: null, onError: (error) => errors.push(error.message) }, async () => { throw new Error('async boom'); });
    channel.subscribe({ since: null }, (event) => got.push(event.id));
    channel.publish(ev(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(got, [1]);
    assert.deepEqual(errors, ['async boom']);
  });

  it('бросок в onError не останавливает доставку остальным', () => {
    const got = [];
    channel.subscribe({ since: null, onError: () => { throw new Error('onError boom'); } }, () => { throw new Error('bad'); });
    channel.subscribe({ since: null }, (event) => got.push(event.id));
    assert.doesNotThrow(() => channel.publish(ev(1)));
    assert.deepEqual(got, [1]);
  });

  it('since больше максимума id: добора нет, live идёт от курсора', () => {
    const got = [];
    channel.subscribe({ since: 999 }, (event) => got.push(event.id));
    assert.deepEqual(got, []);
    channel.publish(ev(5));
    assert.deepEqual(got, []);
    channel.publish(ev(1000));
    assert.deepEqual(got, [1000]);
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
    assert.deepEqual(fast, [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(slow, [1]);
    release();
    await gate;
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Первое уже было в работе; из очереди 2..6 кольцо оставило последние три.
    assert.deepEqual(slow, [1, 4, 5, 6]);
  });

  it('publish валидирует событие', () => {
    assert.throws(() => channel.publish(null), /событие - объект/);
    assert.throws(() => channel.publish({ kind: 'stage' }), /id события/);
    assert.throws(() => channel.publish({ id: 1, kind: ' ' }), /kind/);
  });

  it('subscribe и bufferSize валидируют аргументы', () => {
    assert.throws(() => channel.subscribe({ since: null }), /onEvent/);
    assert.throws(() => channel.subscribe({ since: -1 }, () => {}), /since/);
    assert.throws(() => channel.subscribe({ kinds: 'stage' }, () => {}), /kinds/);
    assert.throws(() => channel.subscribe({ cardId: 5 }, () => {}), /cardId/);
    assert.throws(() => channel.subscribe({ onError: 5 }, () => {}), /onError/);
    assert.throws(() => createChannel({ store, bufferSize: 0 }), /bufferSize/);
    assert.throws(() => createChannel({}), /store/);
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
    assert.deepEqual(got.map((event) => event.id), [viaWrapper.id]);
    store.events.append({ kind: 'done', cardId: 'k1', actor: 'agent' });
    assert.equal(got.length, 1);
  });

  it('columnMove публикует оба события пары', () => {
    const written = wrapped.events.columnMove({
      cardId: 'k1', from: 'todo', to: 'in_progress', reason: 'старт', actor: 'agent',
    });
    assert.deepEqual(got.map((event) => event.kind), ['column_leave', 'column_enter']);
    assert.deepEqual(got.map((event) => event.id), written.map((event) => event.id));
  });

  it('в транзакции публикация ждёт коммита', () => {
    wrapped.transaction(() => {
      wrapped.events.append({ kind: 'started', cardId: 'k1', actor: 'agent' });
      assert.deepEqual(got, []);
    });
    assert.deepEqual(got.map((event) => event.kind), ['started']);
  });

  it('откат транзакции не публикует ничего', () => {
    assert.throws(() => wrapped.transaction(() => {
      wrapped.events.append({ kind: 'started', cardId: 'k1', actor: 'agent' });
      throw new Error('rollback');
    }), /rollback/);
    assert.deepEqual(got, []);
    assert.deepEqual(store.events.list({ kind: 'started' }), []);
  });

  it('вложенная транзакция публикует только после внешней', () => {
    wrapped.transaction(() => {
      wrapped.transaction(() => {
        wrapped.events.append({ kind: 'started', cardId: 'k1', actor: 'agent' });
      });
      assert.deepEqual(got, []);
    });
    assert.equal(got.length, 1);
  });

  it('контракты репозиториев не меняются', () => {
    assert.equal(wrapped.file, store.file);
    assert.equal(wrapped.cards, store.cards);
    assert.equal(wrapped.events.get, store.events.get);
    const event = wrapped.events.append({ kind: 'stage', cardId: 'k1', actor: 'agent', payload: { n: 1 } });
    assert.partialDeepStrictEqual(event, { kind: 'stage', cardId: 'k1', actor: 'agent', payload: { n: 1 } });
    assert.deepEqual(store.events.get(event.id), event);
  });

  it('валидирует вход', () => {
    assert.throws(() => withChannel(null, channel), /store/);
    assert.throws(() => withChannel(store, {}), /channel/);
  });
});
