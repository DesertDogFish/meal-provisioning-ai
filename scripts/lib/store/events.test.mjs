// k5082: payload-контракт O.2 для attachment_added в реестре событий store.
// k5125: tail - хвост журнала по курсору id с фильтрами и ограниченной страницей.
// k5229: comment_deleted в реестре O.2 и откат на card_updated, пока вид не заведён.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildPlan } from '../../migrate-to-store.mjs';
import { createAttachmentTools } from '../tools/attachments.mjs';
import { EVENT_PAYLOADS, validateEventPayload } from './events.mjs';
import { openStore } from './index.mjs';

const PAYLOAD = Object.freeze({ attachmentId: 'att-1', name: 'photo.png', mime: 'image/png', size: 128 });

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'events-o2-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  store.cards.create({ id: 'k1', columnId: 'todo', title: 'карточка' });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe('реестр O.2: attachment_added', () => {
  it('тип есть: контракт - поля реального писателя, карточка обязательна', () => {
    expect(EVENT_PAYLOADS.attachment_added).toBeDefined();
    expect(EVENT_PAYLOADS.attachment_added.cardRequired).toBe(true);
    expect(Object.keys(EVENT_PAYLOADS.attachment_added.fields)).toEqual(['attachmentId', 'name', 'mime', 'size']);
    expect(Object.isFrozen(EVENT_PAYLOADS.attachment_added)).toBe(true);
  });

  it('без cardId событие отклоняется и не пишется', () => {
    expect(() => store.events.append({ kind: 'attachment_added', payload: PAYLOAD }))
      .toThrow(/attachment_added\.cardId/);
    expect(store.events.list({ kind: 'attachment_added' })).toEqual([]);
  });

  it('payload обязателен и полон: нет поля или мусор - отказ без записи', () => {
    expect(() => store.events.append({ kind: 'attachment_added', cardId: 'k1' }))
      .toThrow(/payload: нужен объект/);
    expect(() => store.events.append({ kind: 'attachment_added', cardId: 'k1', payload: {} }))
      .toThrow(/payload\.attachmentId: обязательное поле/);
    expect(() => store.events.append({ kind: 'attachment_added', cardId: 'k1', payload: { ...PAYLOAD, name: ' ' } }))
      .toThrow(/payload\.name/);
    expect(() => store.events.append({ kind: 'attachment_added', cardId: 'k1', payload: { ...PAYLOAD, size: '128' } }))
      .toThrow(/payload\.size/);
    expect(() => store.events.append({ kind: 'attachment_added', cardId: 'k1', payload: { ...PAYLOAD, size: 0 } }))
      .toThrow(/payload\.size/);
    expect(store.events.list({ kind: 'attachment_added' })).toEqual([]);
  });

  it('cardId - колонка события, payload читается обратно без потерь', () => {
    const event = store.events.append({ kind: 'attachment_added', cardId: 'k1', payload: PAYLOAD });
    expect(event).toMatchObject({ kind: 'attachment_added', cardId: 'k1', payload: PAYLOAD });
    expect(store.events.get(event.id).payload).toEqual(PAYLOAD);
  });

  it('виды вне реестра пишутся как раньше: контракт не ломает живой журнал', () => {
    expect(() => store.events.append({ kind: 'card_created', cardId: 'k1', payload: { changes: { title: 'x' } } }))
      .not.toThrow();
  });

  it('реальный писатель card_attach проходит реестр своим payload', () => {
    const source = path.join(dir, 'photo.png');
    fs.writeFileSync(source, Buffer.alloc(128, 1));
    const added = createAttachmentTools({ store, root: dir }).attach({ id: 'k1', path: source });

    const [event] = store.events.list({ kind: 'attachment_added', cardId: 'k1' });
    expect(event.payload).toEqual({ attachmentId: added.id, name: 'photo.png', mime: 'image/png', size: 128 });
    expect(() => validateEventPayload(event.kind, event.payload, { cardId: event.cardId })).not.toThrow();
  });

  it('мигратор проходит: его события валидны, вложение он пишет через store, а не событием', () => {
    const boardFile = path.join(dir, '.dsh-kanban.json');
    fs.mkdirSync(path.join(dir, 'img'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'img', 'shot.png'), Buffer.alloc(10, 1));
    const board = {
      columns: [{ id: 'c1', title: 'Todo' }],
      cards: [{
        id: 'k1',
        columnId: 'c1',
        title: 'карточка',
        createdAt: '2026-12-18T00:00:00.000Z',
        images: [{ attachmentId: 'att-1', path: 'img/shot.png' }],
        comments: [{ id: 'm1', content: 'обязательный комментарий', createdAt: '2026-12-18T00:00:00.000Z' }],
      }],
    };

    const plan = buildPlan({ board, boardFile });
    expect(plan.attachments).toHaveLength(1);
    // Проверенный факт: мигратор вложений не событием, а строкой store (migrate-to-store.mjs, importAttachments).
    expect(plan.events.filter((event) => event.input.kind === 'attachment_added')).toEqual([]);
    expect(plan.events.length).toBeGreaterThan(0);
    for (const event of plan.events) {
      expect(() => validateEventPayload(event.input.kind, event.input.payload, { cardId: event.input.cardId }))
        .not.toThrow();
    }
  });
});

describe('реестр O.2: comment_deleted', () => {
  it('тип есть: payload - commentId, карточка обязательна', () => {
    expect(EVENT_PAYLOADS.comment_deleted).toBeDefined();
    expect(EVENT_PAYLOADS.comment_deleted.cardRequired).toBe(true);
    expect(Object.keys(EVENT_PAYLOADS.comment_deleted.fields)).toEqual(['commentId']);
    expect(Object.isFrozen(EVENT_PAYLOADS.comment_deleted)).toBe(true);
  });

  it('без cardId или commentId событие отклоняется и не пишется', () => {
    expect(() => store.events.append({ kind: 'comment_deleted', payload: { commentId: 'm1' } }))
      .toThrow(/comment_deleted\.cardId/);
    expect(() => store.events.append({ kind: 'comment_deleted', cardId: 'k1' }))
      .toThrow(/payload: нужен объект/);
    expect(() => store.events.append({ kind: 'comment_deleted', cardId: 'k1', payload: {} }))
      .toThrow(/comment_deleted\.payload\.commentId: обязательное поле/);
    expect(() => store.events.append({ kind: 'comment_deleted', cardId: 'k1', payload: { commentId: ' ' } }))
      .toThrow(/comment_deleted\.payload\.commentId: нужно непустая строка/);
    expect(store.events.list({ kind: 'comment_deleted' })).toEqual([]);
  });

  it('commentDeleted пишет comment_deleted с валидным payload; author необязателен', () => {
    const event = store.events.commentDeleted({
      cardId: 'k1', commentId: 'm1', author: 'subagent:lead', actor: 'lead', rulesVersion: '1',
    });
    expect(event).toMatchObject({
      kind: 'comment_deleted', cardId: 'k1', actor: 'lead', rulesVersion: '1',
      payload: { commentId: 'm1', author: 'subagent:lead' },
    });
    expect(() => validateEventPayload(event.kind, event.payload, { cardId: event.cardId })).not.toThrow();

    const withoutAuthor = store.events.commentDeleted({ cardId: 'k1', commentId: 'm2' });
    expect(withoutAuthor.payload).toEqual({ commentId: 'm2' });
    expect(store.events.list({ kind: 'comment_deleted' })).toHaveLength(2);
  });

  it('реестр вида не знает - откат на card_updated, а не падение', () => {
    const event = store.events.commentDeleted({ cardId: 'k1', commentId: 'm1', actor: 'lead' }, {});
    expect(event).toMatchObject({
      kind: 'card_updated', cardId: 'k1', payload: { changes: { commentDeleted: 'm1' } },
    });
    expect(store.events.list({ kind: 'comment_deleted' })).toEqual([]);
  });
});

describe('tail: хвост журнала по курсору', () => {
  const append = (kind, extra = {}) => store.events.append({ kind, rulesVersion: 'v1', ...extra });

  it('пустой журнал: пустая страница и нулевой курсор', () => {
    expect(store.events.tail()).toEqual({ events: [], cursor: 0 });
  });

  it('порядок по id, а не по времени: ts может идти назад', () => {
    const late = append('started', { ts: '2026-01-03T00:00:00.000Z' });
    const early = append('done', { ts: '2026-01-01T00:00:00.000Z' });
    const middle = append('stage', { ts: '2026-01-02T00:00:00.000Z' });
    expect(store.events.tail().events.map((event) => event.id)).toEqual([late.id, early.id, middle.id]);
  });

  it('курсор: страницы без пропусков и повторов, пустая страница его не двигает', () => {
    const ids = Array.from({ length: 5 }, () => append('stage').id);
    const first = store.events.tail({ limit: 2 });
    expect(first.events.map((event) => event.id)).toEqual(ids.slice(0, 2));
    expect(first.events[0]).toMatchObject({ kind: 'stage', rulesVersion: 'v1' });
    expect(first.cursor).toBe(ids[1]);
    const second = store.events.tail({ since: first.cursor, limit: 2 });
    expect(second.events.map((event) => event.id)).toEqual(ids.slice(2, 4));
    const third = store.events.tail({ since: second.cursor, limit: 2 });
    expect(third.events.map((event) => event.id)).toEqual(ids.slice(4));
    expect(third.cursor).toBe(ids[4]);
    expect(store.events.tail({ since: third.cursor, limit: 2 })).toEqual({ events: [], cursor: ids[4] });
  });

  it('лимит: по умолчанию страница 100, явный лимит меньше', () => {
    for (let i = 0; i < 105; i += 1) append('stage');
    expect(store.events.tail().events).toHaveLength(100);
    expect(store.events.tail({ limit: 7 }).events).toHaveLength(7);
  });

  it('фильтры kind/actor/cardId - по отдельности и вместе с курсором', () => {
    store.cards.create({ id: 'k2', columnId: 'todo', title: 'вторая' });
    const a = append('stage', { actor: 'agent', cardId: 'k1' });
    const b = append('done', { actor: 'lead', cardId: 'k2' });
    const c = append('stage', { actor: 'lead', cardId: 'k1' });
    expect(store.events.tail({ kind: 'stage' }).events.map((event) => event.id)).toEqual([a.id, c.id]);
    expect(store.events.tail({ actor: 'lead' }).events.map((event) => event.id)).toEqual([b.id, c.id]);
    expect(store.events.tail({ cardId: 'k2' }).events.map((event) => event.id)).toEqual([b.id]);
    expect(store.events.tail({ kind: 'stage', actor: 'lead', cardId: 'k1' }).events.map((event) => event.id))
      .toEqual([c.id]);
    expect(store.events.tail({ since: a.id, kind: 'stage' }).events.map((event) => event.id)).toEqual([c.id]);
    expect(store.events.tail({ since: c.id, kind: 'stage' })).toEqual({ events: [], cursor: c.id });
  });

  it('since и limit валидируются: мусор - RangeError, а не весь остаток журнала', () => {
    append('stage');
    for (const since of [-1, 1.5, null, '1']) {
      expect(() => store.events.tail({ since })).toThrow(/events\.tail\.since/);
    }
    for (const limit of [0, -1, 1.5, null]) {
      expect(() => store.events.tail({ limit })).toThrow(/events\.tail\.limit/);
    }
  });
});

