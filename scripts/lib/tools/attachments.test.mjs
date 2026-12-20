// k4859: вложения - метаданные в БД, файлы в .dsh/attachments/, лимиты §6.5 и событие attachment_added.
// Каждый тест работает на временной БД и реальных файлах во временном каталоге.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openStore } from '../../../dsh-orchestrator/lib/store/index.mjs';
import { createAttachmentsRepository, mimeOfName } from '../../../dsh-orchestrator/lib/store/attachments.mjs';
import {
  ERROR_CODES, EVENT_KIND, AttachmentError, createAttachmentTools,
} from '../../../dsh-orchestrator/lib/tools/attachments.mjs';

const RULES = 'test-rules-1';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let dir;
let store;
let repository;
let tools;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'attachments-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
  store.cards.create({ id: 'k1', columnId: 'todo', title: 'Первая' });
  store.cards.create({ id: 'k2', columnId: 'todo', title: 'Вторая' });
  repository = createAttachmentsRepository({ store, root: dir });
  tools = createAttachmentTools({ store, root: dir, actor: 'lead', rulesVersion: RULES });
});

afterEach(() => {
  store?.close();
  store = null;
  repository = null;
  tools = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

/** Реальный исходный файл: имя решает mime, содержимое - размер. */
function sourceFile(name, bytes = 100) {
  const sourceDir = path.join(dir, 'in');
  fs.mkdirSync(sourceDir, { recursive: true });
  const file = path.join(sourceDir, name);
  fs.writeFileSync(file, Buffer.alloc(bytes, 7));
  return file;
}

/** Что реально лежит в каталоге вложений карточки. */
function storedFiles(cardId = 'k1') {
  const cardDir = path.join(dir, '.dsh', 'attachments', cardId);
  return fs.existsSync(cardDir) ? fs.readdirSync(cardDir) : [];
}

function expectCode(run, code) {
  let caught = null;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AttachmentError);
  expect(caught.code).toBe(code);
  return caught;
}

describe('card_attach: файл и метаданные', () => {
  it('копирует файл под id-именем и не отдаёт путь на диске', () => {
    const source = sourceFile('photo.png', 128);
    const added = tools.attach({ id: 'k1', path: source });

    expect(added).toMatchObject({ cardId: 'k1', name: 'photo.png', mime: 'image/png', size: 128 });
    expect(added.id).toMatch(UUID);
    expect(added.url).toBe('attachment://' + added.id);
    expect(Object.keys(added).sort()).toEqual(['addedAt', 'addedBy', 'cardId', 'id', 'mime', 'name', 'size', 'url']);

    const files = storedFiles('k1');
    expect(files).toEqual([added.id + '-photo.png']);
    expect(fs.readFileSync(path.join(dir, '.dsh', 'attachments', 'k1', files[0]))).toEqual(fs.readFileSync(source));
    expect(store.cards.listAttachments('k1')[0].relPath.startsWith('.dsh/attachments/k1/')).toBe(true);
  });

  it('list и get отдают вложения карточки, remove убирает файл и строку', () => {
    const first = tools.attach({ id: 'k1', path: sourceFile('a.png', 10) });
    const second = tools.attach({ id: 'k1', path: sourceFile('b.gif', 20) });

    expect(repository.list('k1').map((item) => item.id)).toEqual([first.id, second.id]);
    expect(repository.get(second.id)).toMatchObject({ id: second.id, mime: 'image/gif', size: 20 });
    expect(repository.get('нет такого')).toBeNull();

    const removed = repository.remove(first.id);
    expect(removed.id).toBe(first.id);
    expect(repository.get(first.id)).toBeNull();
    expect(repository.list('k1')).toHaveLength(1);
    expect(storedFiles('k1')).toEqual([second.id + '-b.gif']);
    expect(repository.remove(first.id)).toBeNull();
  });

  it('mime берётся из расширения для png/jpeg/webp/gif, регистр не важен', () => {
    expect(mimeOfName('PHOTO.PNG')).toBe('image/png');
    expect(mimeOfName('doc.pdf')).toBeNull();
    for (const [name, mime] of [['x.jpg', 'image/jpeg'], ['x.jpeg', 'image/jpeg'], ['x.webp', 'image/webp'], ['x.gif', 'image/gif']]) {
      expect(tools.attach({ id: 'k1', path: sourceFile(name, 5) }).mime).toBe(mime);
    }
  });
});

describe('card_attach: лимиты и ошибки', () => {
  it('mime вне png/jpeg/webp/gif отклоняется, файл не копируется и строка не пишется', () => {
    expectCode(() => tools.attach({ id: 'k1', path: sourceFile('doc.pdf', 10) }), ERROR_CODES.ATTACHMENT_MIME);
    expect(storedFiles('k1')).toEqual([]);
    expect(store.cards.listAttachments('k1')).toEqual([]);
  });

  it('одиннадцатое вложение отклоняется лимитом 10, файл не остаётся', () => {
    for (let i = 0; i < 10; i += 1) tools.attach({ id: 'k1', path: sourceFile('f' + i + '.png', 10) });
    expectCode(() => tools.attach({ id: 'k1', path: sourceFile('f10.png', 10) }), ERROR_CODES.ATTACHMENT_LIMIT);
    expect(store.cards.listAttachments('k1')).toHaveLength(10);
    expect(storedFiles('k1')).toHaveLength(10);
  });

  it('файл больше 5 МБ отклоняется, файл не копируется', () => {
    const big = sourceFile('big.png', 5 * 1024 * 1024 + 1);
    expectCode(() => tools.attach({ id: 'k1', path: big }), ERROR_CODES.ATTACHMENT_TOO_LARGE);
    expect(store.cards.listAttachments('k1')).toEqual([]);
    expect(storedFiles('k1')).toEqual([]);
  });

  it('пустой, отсутствующий источник и неверный size отклоняются', () => {
    expectCode(() => tools.attach({ id: 'k1', path: sourceFile('empty.png', 0) }), ERROR_CODES.ATTACHMENT_SOURCE);
    expectCode(() => tools.attach({ id: 'k1', path: path.join(dir, 'нет.png') }), ERROR_CODES.ATTACHMENT_SOURCE);
    expectCode(
      () => repository.add('k1', { path: sourceFile('ok.png', 10), size: 999 }),
      ERROR_CODES.ATTACHMENT_SOURCE,
    );
    expect(store.cards.listAttachments('k1')).toEqual([]);
  });

  it('неизвестная карточка - CARD_NOT_FOUND', () => {
    expectCode(() => tools.attach({ id: 'k999', path: sourceFile('a.png', 10) }), ERROR_CODES.CARD_NOT_FOUND);
    expectCode(() => tools.detach({ id: 'k999', attachmentId: 'x' }), ERROR_CODES.CARD_NOT_FOUND);
  });
});

describe('событие attachment_added', () => {
  it('пишется с id, именем, mime и размером вложения', () => {
    const added = tools.attach({ id: 'k1', path: sourceFile('photo.png', 128) });

    const [event] = store.events.list({ cardId: 'k1', kind: EVENT_KIND.attachmentAdded });
    expect(event).toMatchObject({
      kind: 'attachment_added',
      cardId: 'k1',
      actor: 'lead',
      agent: null,
      rulesVersion: RULES,
      payload: { attachmentId: added.id, name: 'photo.png', mime: 'image/png', size: 128 },
    });
  });

  it('агент пишет своё имя в agent события и addedBy строки', () => {
    const agentTools = createAttachmentTools({ store, root: dir, actor: 'agent', agent: 'coder-1', rulesVersion: RULES });
    agentTools.attach({ id: 'k1', path: sourceFile('a.png', 10) });

    const [event] = store.events.list({ cardId: 'k1', kind: EVENT_KIND.attachmentAdded });
    expect(event).toMatchObject({ actor: 'agent', agent: 'coder-1' });
    expect(store.cards.listAttachments('k1')[0].addedBy).toBe('coder-1');
  });

  it('если событие не записалось, вложение откатывается вместе с файлом', () => {
    const brokenStore = {
      ...store,
      events: { ...store.events, append: () => { throw new Error('journal down'); } },
    };
    const brokenTools = createAttachmentTools({ store: brokenStore, root: dir, actor: 'lead', rulesVersion: RULES });

    expect(() => brokenTools.attach({ id: 'k1', path: sourceFile('a.png', 10) })).toThrow('journal down');
    expect(store.cards.listAttachments('k1')).toEqual([]);
    expect(storedFiles('k1')).toEqual([]);
  });
});

describe('card_detach', () => {
  it('удаляет файл и строку; повтор и вложение другой карточки - ATTACHMENT_NOT_FOUND', () => {
    const first = tools.attach({ id: 'k1', path: sourceFile('a.png', 10) });
    const foreign = tools.attach({ id: 'k2', path: sourceFile('b.png', 10) });

    expectCode(() => tools.detach({ id: 'k1', attachmentId: foreign.id }), ERROR_CODES.ATTACHMENT_NOT_FOUND);
    expect(storedFiles('k2')).toHaveLength(1);

    expect(tools.detach({ id: 'k1', attachmentId: first.id })).toEqual({ id: first.id, cardId: 'k1', removed: true });
    expect(storedFiles('k1')).toEqual([]);
    expect(repository.get(first.id)).toBeNull();
    expectCode(() => tools.detach({ id: 'k1', attachmentId: first.id }), ERROR_CODES.ATTACHMENT_NOT_FOUND);
  });
});
