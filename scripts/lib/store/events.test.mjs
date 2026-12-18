// k5082: payload-контракт O.2 для attachment_added в реестре событий store.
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
