// k6007: возврат карточки в Triage требует комментария с причиной после последнего
// старта/перехода: старый комментарий из прошлого захода новый возврат не объясняет.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { CardToolError, ERROR_CODES, createCardTools } from './cards.mjs';
import { openStore } from '../store/index.mjs';

const CARD = 'k6007';
const CREATED = '2026-12-20T10:00:00.000Z';
const at = (minute) => '2026-12-20T10:' + String(minute).padStart(2, '0') + ':00.000Z';
const COLUMNS = ['triage', 'todo', 'in_progress', 'review', 'testing', 'pre_release', 'done', 'archive']
  .map((id, position) => ({ id, title: id, position }));

let store;
let tools;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  for (const column of COLUMNS) store.columns.save(column);
  store.cards.create({ id: CARD, columnId: 'in_progress', title: 'Возврат в Triage', createdAt: CREATED });
  tools = createCardTools({ store, actor: 'lead', rulesVersion: '9' });
});

afterEach(() => {
  store?.close();
  store = null;
});

/** Переход карточки в текущую колонку: column_leave + column_enter в журнале. */
const enterColumn = (ts) => store.events.columnMove({ cardId: CARD, from: 'todo', to: 'in_progress', actor: 'lead', ts });

/** Старт работы агента: spawn_assigned. */
const startWork = (ts) => store.events.append({
  kind: 'spawn_assigned', cardId: CARD, actor: 'lead', agent: 'coder-1', ts,
  payload: { agent: 'coder-1', model: 'sub/subq-savant-1.4', role: 'coder', worktree: null, slot: 's1' },
});

const comment = (createdAt, text = 'нужна декомпозиция: карточка на два среза') => store.cards.addComment({
  cardId: CARD, author: 'lead', source: 'agent', text, createdAt,
});

/** Отказ возврата в Triage: код TRIAGE_COMMENT_REQUIRED и понятный текст с путём починки. */
const triageRefusal = (run) => {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof CardToolError, 'ошибка инструмента карточки');
    assert.equal(error.code, ERROR_CODES.TRIAGE_COMMENT_REQUIRED);
    assert.match(error.message, /Triage/);
    assert.match(error.message, /комментар/);
    assert.match(error.message, /card_comment/);
    return error;
  }
  assert.fail('ожидался отказ: возврат в Triage без свежего комментария');
};

describe('k6007: возврат в Triage требует комментарий с причиной', () => {
  it('без комментария после последнего перехода возврат отклоняется, карточка не двигается', () => {
    enterColumn(at(5));
    const eventsBefore = store.events.list({ cardId: CARD }).length;

    triageRefusal(() => tools.move(CARD, 'Triage', 'нужна декомпозиция'));

    assert.equal(store.cards.get(CARD).columnId, 'in_progress');
    assert.equal(store.events.list({ cardId: CARD }).length, eventsBefore, 'отказ не пишет событий');
    assert.equal(store.events.list({ cardId: CARD, kind: 'manual_move' }).length, 0);
  });

  it('комментарий после последнего перехода пропускает возврат', () => {
    enterColumn(at(5));
    comment(at(6));

    const moved = tools.move(CARD, 'Triage', 'нужна декомпозиция');

    assert.equal(moved.columnId, 'triage');
    assert.equal(moved.status, 'suspended');
    assert.equal(store.events.list({ cardId: CARD, kind: 'manual_move' }).length, 1);
  });

  it('старый комментарий до последнего перехода не считается', () => {
    comment(at(4));
    enterColumn(at(5));

    triageRefusal(() => tools.move(CARD, 'Triage', 'нужна декомпозиция'));
    assert.equal(store.cards.get(CARD).columnId, 'in_progress');
  });

  it('из нескольких комментариев достаточно одного свежего', () => {
    comment(at(2));
    comment(at(4));
    enterColumn(at(5));
    comment(at(7));

    assert.equal(tools.move(CARD, 'Triage', 'вопрос владельцу').columnId, 'triage');
  });

  it('старт работы после комментария делает комментарий старым', () => {
    comment(at(4));
    startWork(at(5));

    triageRefusal(() => tools.move(CARD, 'Triage', 'нужна декомпозиция'));
  });

  it('комментарий в ту же миллисекунду, что переход, не старше перехода', () => {
    enterColumn(at(5));
    comment(at(5));

    assert.equal(tools.move(CARD, 'Triage', 'нужна декомпозиция').columnId, 'triage');
  });

  it('у карточки без переходов причина нужна после создания', () => {
    triageRefusal(() => tools.move(CARD, 'Triage', 'нужна декомпозиция'));
    comment(at(1));

    assert.equal(tools.move(CARD, 'Triage', 'нужна декомпозиция').columnId, 'triage');
  });

  it('перенос внутри Triage не требует комментария', () => {
    store.cards.move(CARD, 'triage');

    assert.equal(tools.move(CARD, 'Triage', 'остаётся на месте').columnId, 'triage');
  });

  it('перенос в другую колонку не затронут', () => {
    assert.equal(tools.move(CARD, 'Review', 'на ревью').columnId, 'review');
  });
});
