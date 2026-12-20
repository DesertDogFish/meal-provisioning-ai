// k5172: общий обход ссылок на сущности - все формы ключей, мусор в JSON, пустой объект.
import { describe, expect, it } from 'vitest';

import { ENTITY_ID_SOURCES, cardRefs, entityRefs, eventRefs, resultRefs } from '../../../dsh-orchestrator/lib/store/refs.mjs';

describe('refs: пустой и не-объектный JSON', () => {
  it('пустой объект - пустые списки', () => {
    expect(resultRefs({})).toEqual({ events: [], cards: [], entities: [] });
    expect(eventRefs('{}')).toEqual([]);
    expect(cardRefs('{}')).toEqual([]);
    expect(entityRefs('{}')).toEqual([]);
  });

  it('null, скаляр и массив без ключей-ссылок ничего не дают', () => {
    for (const value of [null, undefined, 5, true, [], [1, 'a']]) {
      expect(resultRefs(value)).toEqual({ events: [], cards: [], entities: [] });
    }
    for (const json of ['null', '5', '"text"', '[1,"a"]']) {
      expect(resultRefs(json)).toEqual({ events: [], cards: [], entities: [] });
    }
  });
});

describe('refs: все формы ключей событий', () => {
  it('eventId, eventIds, event_id, event_ids, event{id}, events[]', () => {
    const result = {
      eventId: 5,
      eventIds: [6, { id: 7 }],
      event_id: 8,
      event_ids: [9],
      event: { id: 10 },
      events: [{ id: 11 }, 12],
    };
    expect(eventRefs(result)).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('регистр ключа не важен, вложенность и массивы обходятся', () => {
    const result = { payload: [{ EVENTID: 1 }, { nested: { Event_Ids: [2, { id: 3 }] } }] };
    expect(eventRefs(result)).toEqual([1, 2, 3]);
  });

  it('не-ссылки игнорируются: 0, отрицательное, дробное, строка, null, {id} без целого', () => {
    const result = { eventId: 0, eventIds: [-1, 1.5, '5', null, true, { id: 0 }, { id: 'x' }, {}] };
    expect(eventRefs(result)).toEqual([]);
  });

  it('повтор id даёт одну ссылку, порядок - первого вхождения', () => {
    expect(eventRefs({ eventIds: [2, 1], eventId: 2, events: [{ id: 1 }] })).toEqual([2, 1]);
  });
});

describe('refs: все формы ключей карточек и сущностей', () => {
  it('cardId, cardIds, card_id, card_ids - скаляр, массив и {id}', () => {
    const result = { cardId: 'k1', cardIds: ['k2', { id: 'k3' }], card_id: 'k4', card_ids: ['k5'], nested: { cardId: 'k6' } };
    expect(cardRefs(result)).toEqual(['k1', 'k2', 'k3', 'k4', 'k5', 'k6']);
  });

  it('entityId, entityIds, entity_id, entity_ids - скаляр, массив и {id}', () => {
    const result = { entityId: 'e1', entityIds: ['e2', { id: 'e3' }], entity_id: 'e4', entity_ids: ['e5'] };
    expect(entityRefs(result)).toEqual(['e1', 'e2', 'e3', 'e4', 'e5']);
  });

  it('пустая строка и мусор в значениях игнорируются', () => {
    expect(cardRefs({ cardIds: ['', '  ', null, true, {}, [], { id: null }] })).toEqual([]);
    expect(entityRefs({ entityIds: [[], '', '  ', { id: '' }] })).toEqual([]);
  });

  it('значение id не приводится: число остаётся числом (поведение receipt-audit)', () => {
    expect(cardRefs({ cardId: 42 })).toEqual([42]);
    expect(entityRefs({ entityIds: [7] })).toEqual([7]);
  });

  it('виды ссылок не смешиваются', () => {
    expect(resultRefs({ eventId: 1, cardId: 'k1', entityIds: ['e1'] }))
      .toEqual({ events: [1], cards: ['k1'], entities: ['e1'] });
  });
});

describe('refs: мусор в JSON', () => {
  it('некорректный JSON - SyntaxError (решение за вызывающим)', () => {
    expect(() => eventRefs('{oops')).toThrow(SyntaxError);
    expect(() => resultRefs('not json')).toThrow(SyntaxError);
  });

  it('готовый объект принимается наравне со строкой', () => {
    expect(eventRefs({ eventId: 1 })).toEqual([1]);
    expect(eventRefs('{"eventId":1}')).toEqual([1]);
  });
});

describe('refs: ENTITY_ID_SOURCES', () => {
  it('заморожен, у каждой записи table/column, таблицы не повторяются', () => {
    expect(Object.isFrozen(ENTITY_ID_SOURCES)).toBe(true);
    const tables = ENTITY_ID_SOURCES.map((item) => item.table);
    expect(new Set(tables).size).toBe(tables.length);
    for (const item of ENTITY_ID_SOURCES) {
      expect(item.table).toBeTruthy();
      expect(item.column).toBeTruthy();
    }
  });
});
