// k5216: комментарии карточек - store.deleteComment и CLI comment list/delete.
// k5229: удаление пишет событие comment_deleted (O.2), а не card_updated с changes.commentDeleted.
// CLI проверяется в temp-проекте (доска + полный store с маркером миграции): реальные
// доска и база не трогаются, KANBAN_BOARD_FILE и cwd указывают в mkdtemp.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { validateEventPayload } from '../../../dsh-orchestrator/lib/store/events.mjs';
import { openStore } from '../../../dsh-orchestrator/lib/store/index.mjs';

const ROOT = process.cwd();
const CLI = path.join(ROOT, 'dsh-orchestrator', 'lib', 'cli', 'kanban.mjs');

let dir;
let boardFile;
let storeFile;

const open = () => openStore({ file: storeFile });

function seedStore() {
  fs.mkdirSync(path.dirname(storeFile), { recursive: true });
  const store = open();
  try {
    store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
    store.columns.save({ id: 'done', title: 'Done', position: 1 });
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'Комментарии' });
    store.cards.addComment({ id: 'm1', cardId: 'k1', author: 'subagent:lead', source: 'agent', text: 'агентский' });
    store.cards.addComment({
      id: 'm2', cardId: 'k1', author: 'subagent:owner', source: 'human', text: 'владельца', requiresAck: true,
    });
    store.settings.set('migration.complete', true);
  } finally {
    store.close();
  }
}

function seedBoard() {
  fs.writeFileSync(boardFile, JSON.stringify({
    schemaVersion: 6,
    completedColumnId: 'c4',
    columns: [
      { id: 'c1', title: 'Todo' }, { id: 'c2', title: 'In Progress' },
      { id: 'c3', title: 'Review' }, { id: 'c4', title: 'Done' },
    ],
    labels: [],
    cards: [{
      id: 'k1', columnId: 'c1', title: 'Комментарии', note: '',
      comments: [
        { id: 'm1', content: 'агентский', source: 'agent', author: 'subagent:lead', createdAt: '2026-12-18T08:00:00.000Z' },
        { id: 'm2', content: 'владельца', source: 'human', author: 'subagent:owner', createdAt: '2026-12-18T08:01:00.000Z' },
      ],
      images: [],
    }],
    activities: [],
  }), 'utf8');
}

function runCli(args) {
  const r = spawnSync(process.execPath, [CLI, ...args], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 60000,
    env: { ...process.env, KANBAN_BOARD_FILE: boardFile },
  });
  let json = null;
  try {
    json = JSON.parse(r.stdout);
  } catch {
    // stdout не JSON - команда отказала, ответ читается из stderr
  }
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, json };
}

const commentsOf = (cardId = 'k1') => {
  const store = open();
  try {
    return store.cards.listComments(cardId);
  } finally {
    store.close();
  }
};

const deletedEvents = () => {
  const store = open();
  try {
    return store.events.list({ cardId: 'k1', kind: 'comment_deleted' });
  } finally {
    store.close();
  }
};

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kcomments-'));
  boardFile = path.join(dir, '.dsh-kanban.json');
  storeFile = path.join(dir, '.dsh', 'orchestrator.db');
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
  boardFile = null;
  storeFile = null;
});

describe('store.cards: комментарии', () => {
  it('listComments отдаёт комментарии только своей карточки', () => {
    seedStore();
    const store = open();
    try {
      store.cards.create({ id: 'k2', columnId: 'todo', title: 'Другая' });
      store.cards.addComment({ id: 'm3', cardId: 'k2', author: 'coder-x', source: 'agent', text: 'чужая' });

      expect(store.cards.listComments('k1').map((c) => c.id)).toEqual(['m1', 'm2']);
      expect(store.cards.listComments('k2').map((c) => c.id)).toEqual(['m3']);
    } finally {
      store.close();
    }
  });

  it('deleteComment удаляет по id, acks каскадом, неизвестный - null', () => {
    seedStore();
    const store = open();
    try {
      store.cards.ackComment('m2', 'coder-1');
      expect(store.cards.listAcks('m2')).toHaveLength(1);

      expect(store.cards.deleteComment('m2')).toMatchObject({ id: 'm2', cardId: 'k1', source: 'human' });
      expect(store.cards.listComments('k1').map((c) => c.id)).toEqual(['m1']);
      expect(store.cards.listAcks('m2')).toEqual([]);
      expect(store.cards.deleteComment('m2')).toBeNull();
      expect(() => store.cards.deleteComment('')).toThrow(/card_comments\.id/);
    } finally {
      store.close();
    }
  });
});

describe('kanban.mjs: comment list/delete', () => {
  it('list --card отдаёт комментарии карточки; --json без текстового представления', () => {
    seedStore();
    const asJson = runCli(['comment', 'list', '--card', 'k1', '--json']);
    expect(asJson.code).toBe(0);
    expect(asJson.json.count).toBe(2);
    expect(asJson.json.comments.map((c) => c.id)).toEqual(['m1', 'm2']);
    expect(asJson.json.text).toBeUndefined();

    const withText = runCli(['comment', 'list', '--card', 'k1']);
    expect(withText.code).toBe(0);
    expect(withText.json.text).toMatch(/m1/);
    expect(withText.json.text).toMatch(/владельца/);
  });

  it('delete без --confirm - отказ с кодом 2 и подсказкой, комментарий на месте', () => {
    seedStore();
    const r = runCli(['comment', 'delete', '--card', 'k1', '--comment', 'm1', '--author', 'lead']);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/--confirm/);
    expect(commentsOf().map((c) => c.id)).toContain('m1');
  });

  it('delete с --confirm удаляет и пишет comment_deleted с валидным payload', () => {
    seedStore();
    const r = runCli(['comment', 'delete', '--card', 'k1', '--comment', 'm1', '--author', 'lead', '--confirm']);
    expect(r.code).toBe(0);
    expect(r.json).toMatchObject({ action: 'delete', cardId: 'k1', commentId: 'm1', deleted: true, comments: 1 });
    expect(commentsOf().map((c) => c.id)).toEqual(['m2']);

    const [event] = deletedEvents();
    expect(event.payload).toEqual({ commentId: 'm1', author: 'subagent:lead' });
    expect(event.actor).toBe('lead');
    expect(event.rulesVersion).toBe('1');
    expect(() => validateEventPayload(event.kind, event.payload, { cardId: event.cardId })).not.toThrow();
  });

  it('чужой комментарий не удаляется без права: агент не может, оркестратор - только агентский', () => {
    seedStore();
    const byAgent = runCli(['comment', 'delete', '--card', 'k1', '--comment', 'm1', '--author', 'coder-x', '--confirm']);
    expect(byAgent.code).not.toBe(0);
    expect(byAgent.stderr).toMatch(/Нет права/);
    expect(commentsOf().map((c) => c.id)).toContain('m1');

    const humanByLead = runCli(['comment', 'delete', '--card', 'k1', '--comment', 'm2', '--author', 'lead', '--confirm']);
    expect(humanByLead.code).not.toBe(0);
    expect(humanByLead.stderr).toMatch(/Нет права/);
    expect(commentsOf().map((c) => c.id)).toContain('m2');

    const humanByOwner = runCli(['comment', 'delete', '--card', 'k1', '--comment', 'm2', '--author', 'owner', '--confirm']);
    expect(humanByOwner.code).toBe(0);
    expect(commentsOf().map((c) => c.id)).toEqual(['m1']);
  });

  it('без store delete работает по файлу доски', () => {
    seedBoard();
    const r = runCli(['comment', 'delete', '--card', 'k1', '--comment', 'm1', '--author', 'lead', '--confirm']);
    expect(r.code).toBe(0);
    const board = JSON.parse(fs.readFileSync(boardFile, 'utf8'));
    expect(board.cards[0].comments.map((c) => c.id)).toEqual(['m2']);
  });
});
