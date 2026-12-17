// k4709: инструменты карточки поверх store - каждый инструмент на временной БД.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openStore } from '../store/index.mjs';
import { CardToolError, ERROR_CODES, createCardTools } from './cards.mjs';

const COLUMNS = [
  { id: 'c3467', title: 'Triage', position: 0 },
  { id: 'c1', title: 'Todo', position: 1 },
  { id: 'c2', title: 'In Progress', position: 2 },
  { id: 'c3', title: 'Review', position: 3 },
  { id: 'c4', title: 'Done', position: 4 },
];
const RULES = 'test-rules-1';

let dir;
let store;
let tools;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'card-tools-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  for (const column of COLUMNS) store.columns.save(column);
  tools = createCardTools({ store, actor: 'lead', rulesVersion: RULES });
});

afterEach(() => {
  store?.close();
  store = null;
  tools = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

/** Ошибка инструмента с ожидаемым кодом (INVALID_PATCH и т.п.). */
function expectCode(run, code) {
  let caught = null;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(CardToolError);
  expect(caught.code).toBe(code);
  return caught;
}

const eventsOf = (id, kind) => store.events.list({ cardId: id, kind }).reverse();
const ids = (list) => list.map((item) => item.id);

describe('create', () => {
  it('заводит карточку в первой колонке и выдаёт id по порядку', () => {
    const first = tools.create({ title: 'Первая' });
    const second = tools.create({ title: 'Вторая' });

    expect(first).toMatchObject({
      id: 'k1', title: 'Первая', columnId: 'c3467', column: 'Triage', status: 'waiting', tags: [],
    });
    expect(second.id).toBe('k2');
    expect(store.cards.get('k1')).toMatchObject({ columnId: 'c3467', title: 'Первая' });
  });

  it('принимает колонку по id и по имени, неизвестную отклоняет', () => {
    expect(tools.create({ title: 'В работе', column: 'c2' }).column).toBe('In Progress');
    expect(tools.create({ title: 'Готово', column: 'done' }).column).toBe('Done');
    expectCode(() => tools.create({ title: 'Мимо', column: 'нет такой' }), ERROR_CODES.UNKNOWN_COLUMN);
  });

  it('пишет событие с actor и rules_version', () => {
    tools.create({ title: 'Событие' });

    const [event] = eventsOf('k1', 'card_create');
    expect(event.agent).toBe('lead');
    expect(event.payload).toMatchObject({ actor: 'lead', rules_version: RULES, action: 'create' });
  });

  it('требует title', () => {
    expect(() => tools.create({})).toThrow(/title/);
    expect(() => tools.create({ title: '  ' })).toThrow(/title/);
  });
});

describe('find', () => {
  beforeEach(() => {
    store.agents.register({ name: 'coder-1', baseName: 'coder', model: 'subq-savant-1.4' });
    tools.create({ title: 'Эпик хранилища', note: 'разбор слоя store', type: 'process' });
    tools.update('k1', {
      tags: ['store', 'orchestrator'], complexity: 'C3', agent: 'coder-1', release: 'r1', status: 'running',
    });
    tools.create({ title: 'Дочерняя карточка', parent: 'k1' });
    tools.create({ title: 'В работе', column: 'c2', type: 'bug' });
  });

  it('ищет по id, title, note и тегу', () => {
    expect(ids(tools.find({ query: 'k3' }))).toEqual(['k3']);
    expect(ids(tools.find({ query: 'дочерняя' }))).toEqual(['k2']);
    expect(ids(tools.find({ query: 'слоя store' }))).toEqual(['k1']);
    expect(ids(tools.find({ query: 'orchestrator' }))).toEqual(['k1']);
    expect(tools.find({ query: 'нет такого' })).toEqual([]);
  });

  it('фильтрует по column, type, status, agent, model, parent, release и tag', () => {
    expect(ids(tools.find({ column: 'In Progress' }))).toEqual(['k3']);
    expect(ids(tools.find({ column: 'c1' }))).toEqual([]);
    expect(ids(tools.find({ type: 'bug' }))).toEqual(['k3']);
    expect(ids(tools.find({ status: 'running' }))).toEqual(['k1']);
    expect(ids(tools.find({ agent: 'coder-1' }))).toEqual(['k1']);
    expect(ids(tools.find({ model: 'subq-savant-1.4' }))).toEqual(['k1']);
    expect(ids(tools.find({ parent: 'k1' }))).toEqual(['k2']);
    expect(ids(tools.find({ release: 'r1' }))).toEqual(['k1']);
    expect(ids(tools.find({ tag: 'STORE' }))).toEqual(['k1']);
  });

  it('сортирует по колонке и времени создания и соблюдает limit', () => {
    expect(ids(tools.find({ limit: 2 }))).toEqual(['k1', 'k2']);
    expect(() => tools.find({ limit: 0 })).toThrow(/limit/);
  });

  it('неизвестный фильтр - ошибка', () => {
    expect(() => tools.find({ nonsense: 1 })).toThrow(/неизвестные фильтры/);
    expect(() => tools.find({ status: 'летит' })).toThrow(/status/);
  });
});

describe('get', () => {
  it('отдаёт карточку с комментами, детьми и краткой историей', () => {
    tools.create({ title: 'Родитель' });
    tools.comment('k1', 'Разбор', { requiresAck: true });
    tools.create({ title: 'Ребёнок', parent: 'k1' });
    tools.update('k1', { tags: ['a'] });

    const card = tools.get('k1');
    expect(card).toMatchObject({ id: 'k1', tags: ['a'] });
    expect(card.comments).toHaveLength(1);
    expect(card.comments[0]).toMatchObject({ author: 'lead', source: 'agent', requiresAck: true });
    expect(ids(card.children)).toEqual(['k2']);
    expect(card.events.map((event) => event.kind)).toEqual(
      expect.arrayContaining(['card_create', 'card_comment', 'card_update']),
    );
  });

  it('неизвестная карточка - CARD_NOT_FOUND', () => {
    expectCode(() => tools.get('k999'), ERROR_CODES.CARD_NOT_FOUND);
  });
});

describe('update', () => {
  beforeEach(() => {
    tools.create({ title: 'Карточка' });
  });

  it('меняет базовые поля в store и возвращает их', () => {
    const card = tools.update('k1', { title: 'Новое имя', type: 'bug', priority: 'P0', note: 'заметка' });

    expect(card).toMatchObject({ title: 'Новое имя', type: 'bug', priority: 'P0', note: 'заметка' });
    expect(store.cards.get('k1')).toMatchObject({ title: 'Новое имя', type: 'bug', priority: 'P0' });
  });

  it('меняет наложенные поля и нормализует теги и сложность', () => {
    const card = tools.update('k1', {
      tags: ['a', 'a', 'b'], complexity: 'C4', agent: 'coder-1', release: 'r2', orderNo: 2,
      status: 'blocked', statusReason: 'prev',
    });

    expect(card).toMatchObject({
      tags: ['a', 'b'], complexity: 4, agent: 'coder-1', release: 'r2', orderNo: 2,
      status: 'blocked', statusReason: 'prev',
    });
    expect(tools.find({ tag: 'a' }).map((item) => item.id)).toEqual(['k1']);
  });

  it('пустой и неизвестный патч отклоняются', () => {
    expectCode(() => tools.update('k1', {}), ERROR_CODES.INVALID_PATCH);
    expectCode(() => tools.update('k1', { nonsense: 1 }), ERROR_CODES.INVALID_PATCH);
  });

  it('запрещает цикл родителя и prev из чужого эпика', () => {
    tools.create({ title: 'Ребёнок', parent: 'k1' });

    expectCode(() => tools.update('k1', { parent: 'k2' }), ERROR_CODES.PARENT_CYCLE);
    expectCode(() => tools.update('k2', { prev: 'k1' }), ERROR_CODES.ORDER_CONFLICT);
  });

  it('не даёт занять чужой ордер при смене orderNo', () => {
    tools.create({ title: 'Второй', parent: 'k1' });
    tools.create({ title: 'Третий', parent: 'k1' });

    expectCode(() => tools.update('k3', { orderNo: 1 }), ERROR_CODES.ORDER_CONFLICT);
  });

  it('release-block требует confirm', () => {
    expectCode(() => tools.update('k1', { status: 'suspended', statusReason: 'release-block' }), ERROR_CODES.CONFIRM_REQUIRED);

    const card = tools.update('k1', { status: 'suspended', statusReason: 'release-block' }, { confirm: true });
    expect(card).toMatchObject({ status: 'suspended', statusReason: 'release-block' });
  });

  it('единый свитч: настройки отклоняются агенту, обычные поля проходят', () => {
    store.settings.set('agentCannotChangeSettings', true);

    expectCode(() => tools.update('k1', { settings: { 'pool.branch': 'main' } }), ERROR_CODES.SETTINGS_FORBIDDEN);
    expect(store.settings.get('pool.branch')).toBeNull();
    expect(tools.update('k1', { title: 'Можно' }).title).toBe('Можно');

    store.settings.set('agentCannotChangeSettings', false);
    tools.update('k1', { settings: { 'pool.branch': 'dev' } });
    expect(store.settings.get('pool.branch')).toBe('dev');
  });

  it('каждая правка пишет снимок с actor и rules_version', () => {
    tools.update('k1', { tags: ['x'] });
    tools.update('k1', { status: 'running' });

    const [latest] = store.events.list({ cardId: 'k1', kind: 'card_update' });
    expect(latest.payload).toMatchObject({
      actor: 'lead', rules_version: RULES, action: 'update', state: { tags: ['x'], status: 'running' },
    });
  });
});

describe('comment', () => {
  beforeEach(() => {
    tools.create({ title: 'Карточка' });
  });

  it('пишет комментарий с автором и requiresAck', () => {
    const comment = tools.comment('k1', 'Прочитай', { requiresAck: true });

    expect(comment).toMatchObject({ cardId: 'k1', author: 'lead', source: 'agent', text: 'Прочитай', requiresAck: true });
    const [event] = eventsOf('k1', 'card_comment');
    expect(event.payload).toMatchObject({ actor: 'lead', rules_version: RULES, requiresAck: true, commentId: comment.id });
  });

  it('владелец пишет источником human', () => {
    const userTools = createCardTools({ store, actor: 'user' });

    expect(userTools.comment('k1', 'От владельца').source).toBe('human');
  });

  it('пустой текст отклоняется', () => {
    expect(() => tools.comment('k1', '  ')).toThrow(/text/);
  });
});

describe('move', () => {
  beforeEach(() => {
    tools.create({ title: 'Карточка' });
  });

  it('двигает карточку и пишет пару column-событий с actor и rules_version', () => {
    const card = tools.move('k1', 'c2', 'в работу');

    expect(card).toMatchObject({ columnId: 'c2', column: 'In Progress' });
    const [enter] = eventsOf('k1', 'column_enter');
    expect(enter.payload).toMatchObject({
      from: 'c3467', to: 'c2', reason: 'в работу', actor: 'lead', rules_version: RULES,
    });
    expect(eventsOf('k1', 'column_leave')).toHaveLength(1);
  });

  it('в Done без confirm отказывает и не двигает', () => {
    expectCode(() => tools.move('k1', 'Done', 'готово'), ERROR_CODES.CONFIRM_REQUIRED);
    expect(tools.get('k1').columnId).toBe('c3467');

    expect(tools.move('k1', 'Done', 'готово', { confirm: true }).column).toBe('Done');
  });

  it('в ту же колонку событие не пишется, неизвестная колонка отклоняется', () => {
    tools.move('k1', 'Triage', 'туда же');
    expect(eventsOf('k1', 'column_enter')).toHaveLength(0);

    expectCode(() => tools.move('k1', 'нет такой', 'причина'), ERROR_CODES.UNKNOWN_COLUMN);
  });
});

describe('status', () => {
  beforeEach(() => {
    tools.create({ title: 'Карточка' });
  });

  it('меняет статус и пишет событие', () => {
    const card = tools.status('k1', 'suspended', 'manual');

    expect(card).toMatchObject({ status: 'suspended', statusReason: 'manual' });
    const [event] = eventsOf('k1', 'card_status');
    expect(event.payload).toMatchObject({
      actor: 'lead', rules_version: RULES, status: 'suspended', reason: 'manual',
    });
  });

  it('неизвестный статус отклоняется', () => {
    expectCode(() => tools.status('k1', 'летит'), ERROR_CODES.INVALID_STATUS);
  });

  it('release-block требует confirm', () => {
    expectCode(() => tools.status('k1', 'suspended', 'release-block'), ERROR_CODES.CONFIRM_REQUIRED);
    expect(tools.status('k1', 'suspended', 'release-block', { confirm: true }).statusReason).toBe('release-block');
  });
});

describe('epicChildren и epicStack', () => {
  beforeEach(() => {
    tools.create({ title: 'Эпик' });
  });

  it('нумерует детей по порядку и возвращает стек в ордере', () => {
    const children = tools.epicChildren('k1', [{ title: 'Первый' }, { title: 'Второй' }]);

    expect(children.map((child) => child.orderNo)).toEqual([1, 2]);
    expect(ids(tools.epicStack('k1'))).toEqual(['k2', 'k3']);
  });

  it('продолжает нумерацию после уже созданных детей', () => {
    tools.epicChildren('k1', [{ title: 'Первый', orderNo: 5 }]);
    const [second] = tools.epicChildren('k1', [{ title: 'Второй' }]);

    expect(second.orderNo).toBe(6);
  });

  it('дубль ордера отклоняется целиком, без частичного создания', () => {
    tools.epicChildren('k1', [{ title: 'Первый', orderNo: 1 }]);
    const before = store.cards.list().length;

    expectCode(() => tools.epicChildren('k1', [{ title: 'Новый', orderNo: 2 }, { title: 'Дубль', orderNo: 1 }]), ERROR_CODES.ORDER_CONFLICT);
    expect(store.cards.list()).toHaveLength(before);
  });

  it('неизвестный родитель - CARD_NOT_FOUND', () => {
    expectCode(() => tools.epicChildren('k999', [{ title: 'X' }]), ERROR_CODES.CARD_NOT_FOUND);
    expectCode(() => tools.epicStack('k999'), ERROR_CODES.CARD_NOT_FOUND);
  });
});

describe('создание инструментов', () => {
  it('проверяет store, actor и rulesVersion', () => {
    expect(() => createCardTools({})).toThrow(/store/);
    expect(() => createCardTools({ store, actor: 'root' })).toThrow(/actor/);
    expect(() => createCardTools({ store, rulesVersion: ' ' })).toThrow(/rulesVersion/);
  });
});
