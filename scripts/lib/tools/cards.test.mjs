// k4709, k4806: инструменты карточки поверх store - каждый инструмент на временной БД.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openStore } from '../../../dsh-orchestrator/lib/store/index.mjs';
import {
  ACTORS, CardToolError, ERROR_CODES, EVENT_KIND, REDACTED, createCardTools,
} from '../../../dsh-orchestrator/lib/tools/cards.mjs';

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
const addRelease = (id) => store.cards.releases.create({
  id, name: 'Релиз ' + id, sourceBranch: 'dev', releaseBranch: 'release-' + id, targetBranch: 'main',
});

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

  it('пишет card_created: actor и rules_version в колонки, в payload только изменения', () => {
    tools.create({ title: 'Событие' });

    const [event] = eventsOf('k1', 'card_created');
    expect(event.kind).toBe(EVENT_KIND.cardCreated);
    expect(event.actor).toBe('lead');
    expect(event.rulesVersion).toBe(RULES);
    expect(event.agent).toBeNull();
    expect(event.payload).toEqual({ changes: { title: 'Событие', columnId: 'c3467' } });
  });

  it('агент пишет своё имя в agent, а actor остаётся agent', () => {
    const agentTools = createCardTools({ store, actor: 'agent', agent: 'coder-1', rulesVersion: RULES });
    agentTools.create({ title: 'От агента' });

    const [event] = eventsOf('k1', 'card_created');
    expect(event.actor).toBe('agent');
    expect(event.agent).toBe('coder-1');
  });

  it('требует title', () => {
    expect(() => tools.create({})).toThrow(/title/);
    expect(() => tools.create({ title: '  ' })).toThrow(/title/);
  });
});

describe('find', () => {
  beforeEach(() => {
    addRelease('r1');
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
      expect.arrayContaining(['card_created', 'comment_added', 'card_updated']),
    );
  });

  it('requiresAck - из колонки card_comments, а не из payload события', () => {
    tools.create({ title: 'Карточка' });
    tools.comment('k1', 'Прочитай', { requiresAck: true });
    const [comment] = store.cards.listComments('k1');
    expect(comment.requiresAck).toBe(true);

    // Событие с противоположным флагом не меняет источник правды - строку комментария.
    store.events.append({
      kind: 'comment_added', cardId: 'k1', actor: 'system', rulesVersion: RULES,
      payload: { commentId: comment.id, requiresAck: false },
    });
    expect(tools.get('k1').comments[0].requiresAck).toBe(true);
  });

  it('неизвестная карточка - CARD_NOT_FOUND', () => {
    expectCode(() => tools.get('k999'), ERROR_CODES.CARD_NOT_FOUND);
  });
});

describe('update', () => {
  beforeEach(() => {
    addRelease('r1');
    tools.create({ title: 'Карточка' });
  });

  it('меняет базовые поля в store и возвращает их', () => {
    const card = tools.update('k1', { title: 'Новое имя', type: 'bug', priority: 'P0', note: 'заметка' });

    expect(card).toMatchObject({ title: 'Новое имя', type: 'bug', priority: 'P0', note: 'заметка' });
    expect(store.cards.get('k1')).toMatchObject({ title: 'Новое имя', type: 'bug', priority: 'P0' });
  });

  it('пишет поля карточки в колонки и нормализует теги и сложность', () => {
    const card = tools.update('k1', {
      tags: ['a', 'a', 'b'], complexity: 'C4', agent: 'coder-1', release: 'r1', orderNo: 2,
      status: 'blocked', statusReason: 'prev',
    });

    expect(card).toMatchObject({
      tags: ['a', 'b'], complexity: 4, agent: 'coder-1', release: 'r1', orderNo: 2,
      status: 'blocked', statusReason: 'prev',
    });
    expect(store.cards.get('k1')).toMatchObject({
      tags: ['a', 'b'], complexity: 4, currentAgent: 'coder-1', releaseId: 'r1', orderNo: 2,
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

  it('release_block требует confirm и канонизируется из release-block', () => {
    expectCode(
      () => tools.update('k1', { status: 'suspended', statusReason: 'release-block' }),
      ERROR_CODES.CONFIRM_REQUIRED,
    );

    const card = tools.update('k1', { status: 'suspended', statusReason: 'release-block' }, { confirm: true });
    expect(card).toMatchObject({ status: 'suspended', statusReason: 'release_block' });
  });

  it('settings убраны из патча: канал - settingChange', () => {
    const error = expectCode(
      () => tools.update('k1', { settings: { 'pool.branch': 'main' } }),
      ERROR_CODES.INVALID_PATCH,
    );
    expect(error.message).toMatch(/settingChange/);
    expect(store.settings.get('pool.branch')).toBeNull();
    expect(tools.update('k1', { title: 'Можно' }).title).toBe('Можно');
  });

  it('каждая правка пишет card_updated с колонками actor/rules_version и patch-ключами', () => {
    tools.update('k1', { tags: ['x'], status: 'running' });

    const [latest] = store.events.list({ cardId: 'k1', kind: 'card_updated' });
    expect(latest.actor).toBe('lead');
    expect(latest.rulesVersion).toBe(RULES);
    expect(latest.payload).toEqual({ changes: { tags: ['x'], status: 'running' } });
  });
});

describe('settingChange', () => {
  const settingsEvents = () => store.events.list({ kind: 'settings_change' }).reverse();

  it('владелец меняет настройку без инструкции и пишет settings_change', () => {
    store.settings.set('release.autoPush', false);
    const userTools = createCardTools({ store, actor: 'user', rulesVersion: RULES });

    const result = userTools.settingChange({ key: 'release.autoPush', value: true });

    expect(result).toMatchObject({ key: 'release.autoPush', old: false, new: true, ownerInstruction: null });
    expect(store.settings.get('release.autoPush')).toBe(true);
    const [event] = settingsEvents();
    expect(event.cardId).toBeNull();
    expect(event.actor).toBe('user');
    expect(event.rulesVersion).toBe(RULES);
    expect(event.payload).toMatchObject({
      key: 'release.autoPush', old: false, new: true, ownerInstruction: null,
    });
  });

  it('lead без ownerInstruction получает NEEDS_OWNER_INSTRUCTION, с ней - меняет', () => {
    expectCode(
      () => tools.settingChange({ key: 'release.autoPush', value: true }),
      ERROR_CODES.NEEDS_OWNER_INSTRUCTION,
    );
    expect(store.settings.get('release.autoPush')).toBeNull();

    const result = tools.settingChange({
      key: 'release.autoPush', value: true, ownerInstruction: 'включи авто-пуш',
    });
    expect(result.new).toBe(true);
    const [event] = settingsEvents();
    expect(event.payload.ownerInstruction).toBe('включи авто-пуш');
    expect(event.actor).toBe('lead');
  });

  it('агент не меняет настройки по свитчу agentCannotChangeSettings (дефолт true)', () => {
    const agentTools = createCardTools({ store, actor: 'agent', agent: 'coder-1', rulesVersion: RULES });

    expectCode(
      () => agentTools.settingChange({ key: 'release.autoPush', value: true }),
      ERROR_CODES.SETTINGS_FORBIDDEN,
    );
    expect(store.settings.get('release.autoPush')).toBeNull();

    store.settings.set('automation.agentCannotChangeSettings', false);
    expect(agentTools.settingChange({ key: 'release.autoPush', value: true }).new).toBe(true);
  });

  it('leadCanChangeSettings=false понижает оркестратора до propose', () => {
    store.settings.set('automation.leadCanChangeSettings', false);

    expectCode(
      () => tools.settingChange({ key: 'release.autoPush', value: true, ownerInstruction: 'включи' }),
      ERROR_CODES.SETTINGS_FORBIDDEN,
    );
  });

  it('неизвестный ключ отклоняется реестром O.6', () => {
    expectCode(
      () => tools.settingChange({ key: 'nope.key', value: 1, ownerInstruction: 'проверка' }),
      ERROR_CODES.INVALID_SETTING,
    );
  });

  it('секрет не попадает ни в журнал, ни в ответ', () => {
    const userTools = createCardTools({ store, actor: 'user', rulesVersion: RULES });

    const result = userTools.settingChange({ key: 'secret.gitToken', value: 'top-secret' });

    expect(result.new).toBe(REDACTED);
    const [event] = settingsEvents();
    expect(event.payload.old).toBe(REDACTED);
    expect(event.payload.new).toBe(REDACTED);
    expect(JSON.stringify(event.payload)).not.toContain('top-secret');
  });
});

describe('comment', () => {
  beforeEach(() => {
    tools.create({ title: 'Карточка' });
  });

  it('пишет комментарий с автором и requires_ack в колонку', () => {
    const comment = tools.comment('k1', 'Прочитай', { requiresAck: true });

    expect(comment).toMatchObject({ cardId: 'k1', author: 'lead', source: 'agent', text: 'Прочитай', requiresAck: true });
    expect(store.cards.listComments('k1')[0].requiresAck).toBe(true);
    const [event] = eventsOf('k1', 'comment_added');
    expect(event.payload).toEqual({ commentId: comment.id, requiresAck: true });
    expect(event.actor).toBe('lead');
    expect(event.rulesVersion).toBe(RULES);
  });

  it('владелец пишет источником human', () => {
    const userTools = createCardTools({ store, actor: 'user' });

    expect(userTools.comment('k1', 'От владельца').source).toBe('human');
  });

  it('агент подписывается своим именем', () => {
    const agentTools = createCardTools({ store, actor: 'agent', agent: 'coder-1', rulesVersion: RULES });

    expect(agentTools.comment('k1', 'От агента').author).toBe('coder-1');
    const [event] = eventsOf('k1', 'comment_added');
    expect(event.actor).toBe('agent');
    expect(event.agent).toBe('coder-1');
  });

  it('пустой текст отклоняется', () => {
    expect(() => tools.comment('k1', '  ')).toThrow(/text/);
  });
});

describe('ack', () => {
  let agentTools;
  let comment;

  beforeEach(() => {
    tools.create({ title: 'Карточка' });
    agentTools = createCardTools({ store, actor: 'agent', agent: 'coder-1', rulesVersion: RULES });
    comment = agentTools.comment('k1', 'Прочитай', { requiresAck: true });
  });

  it('подтверждает прочтение: строка ack, событие comment_ack, pendingAck пуст', () => {
    const result = agentTools.ack('k1', comment.id);

    expect(result.agent).toBe('coder-1');
    expect(result.acks).toHaveLength(1);
    expect(store.cards.listUnacked('coder-1')).toEqual([]);
    const [event] = eventsOf('k1', 'comment_ack');
    expect(event.payload).toEqual({ commentId: comment.id, agent: 'coder-1' });
    expect(event.actor).toBe('agent');
    expect(event.agent).toBe('coder-1');
  });

  it('повторный ack идемпотентен: одна строка и одно событие', () => {
    agentTools.ack('k1', comment.id);
    agentTools.ack('k1', comment.id);

    expect(store.cards.listAcks(comment.id)).toHaveLength(1);
    expect(eventsOf('k1', 'comment_ack')).toHaveLength(1);
  });

  it('неизвестный или чужой комментарий - COMMENT_NOT_FOUND', () => {
    tools.create({ title: 'Другая' });
    const foreign = tools.comment('k2', 'Чужой', { requiresAck: true });

    expectCode(() => tools.ack('k1', foreign.id), ERROR_CODES.COMMENT_NOT_FOUND);
    expectCode(() => tools.ack('k1', 'нет такого'), ERROR_CODES.COMMENT_NOT_FOUND);
  });
});

describe('move', () => {
  beforeEach(() => {
    tools.create({ title: 'Карточка' });
  });

  it('двигает карточку и пишет колонки, manual_move и flow_transition', () => {
    const card = tools.move('k1', 'c2', 'в работу');

    expect(card).toMatchObject({ columnId: 'c2', column: 'In Progress' });
    const [enter] = eventsOf('k1', 'column_enter');
    expect(enter.payload).toEqual({ from: 'c3467', to: 'c2', reason: 'в работу' });
    expect(eventsOf('k1', 'column_leave')).toHaveLength(1);

    const [manual] = eventsOf('k1', 'manual_move');
    expect(manual.payload).toEqual({ from: 'c3467', to: 'c2', reason: 'в работу', actor: 'lead' });
    expect(manual.actor).toBe('lead');
    expect(manual.rulesVersion).toBe(RULES);

    const [flow] = eventsOf('k1', 'flow_transition');
    expect(flow.payload).toEqual({
      from: 'c3467', to: 'c2', event: 'manual_move', reason: 'в работу', actor: 'lead',
    });
    expect(flow.actor).toBe('lead');
  });

  it('в Done без confirm отказывает и не двигает', () => {
    expectCode(() => tools.move('k1', 'Done', 'готово'), ERROR_CODES.CONFIRM_REQUIRED);
    expect(tools.get('k1').columnId).toBe('c3467');

    expect(tools.move('k1', 'Done', 'готово', { confirm: true }).column).toBe('Done');
  });

  it('в ту же колонку событие не пишется, неизвестная колонка отклоняется', () => {
    tools.move('k1', 'Triage', 'туда же');
    expect(eventsOf('k1', 'column_enter')).toHaveLength(0);
    expect(eventsOf('k1', 'manual_move')).toHaveLength(0);

    expectCode(() => tools.move('k1', 'нет такой', 'причина'), ERROR_CODES.UNKNOWN_COLUMN);
  });
});

describe('status', () => {
  beforeEach(() => {
    tools.create({ title: 'Карточка' });
  });

  it('меняет статус и пишет status_change с from/to', () => {
    const card = tools.status('k1', 'suspended', 'manual');

    expect(card).toMatchObject({ status: 'suspended', statusReason: 'manual' });
    expect(store.cards.get('k1').status).toBe('suspended');
    const [event] = eventsOf('k1', 'status_change');
    expect(event.payload).toEqual({ from: 'waiting', to: 'suspended', reason: 'manual' });
    expect(event.actor).toBe('lead');
    expect(event.rulesVersion).toBe(RULES);
  });

  it('неизвестный статус отклоняется', () => {
    expectCode(() => tools.status('k1', 'летит'), ERROR_CODES.INVALID_STATUS);
  });

  it('release_block требует confirm и канонизируется', () => {
    expectCode(() => tools.status('k1', 'suspended', 'release-block'), ERROR_CODES.CONFIRM_REQUIRED);
    expect(tools.status('k1', 'suspended', 'release-block', { confirm: true }).statusReason).toBe('release_block');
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
    expect(eventsOf('k2', 'card_created')).toHaveLength(1);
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
  it('проверяет store, actor, agent и rulesVersion', () => {
    expect(ACTORS).toContain('agent');
    expect(() => createCardTools({})).toThrow(/store/);
    expect(() => createCardTools({ store, actor: 'root' })).toThrow(/actor/);
    expect(() => createCardTools({ store, rulesVersion: ' ' })).toThrow(/rulesVersion/);
    expect(() => createCardTools({ store, agent: ' ' })).toThrow(/agent/);
    expect(() => createCardTools({ store, actor: 'agent' })).toThrow(/agent/);
  });
});
