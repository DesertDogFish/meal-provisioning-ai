// Тесты scripts/lib/board-source.mjs: после cutover доска читается только из store,
// файловый .dsh-kanban.json в рантайме не источник. Store и доска - в temp.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { readBoardCard, readBoardSourceSafe } from '../../dsh-orchestrator/lib/guard/lib/board-source.mjs';
import { openStore } from '../../dsh-orchestrator/lib/store/index.mjs';

let dir;
let boardFile;
let storeFile;

const fileCard = (id = 'k1') => ({ id, columnId: 'c1', title: 'из файла', note: '', label: null, comments: [], images: [] });

function writeBoard(cards = [fileCard()]) {
  fs.writeFileSync(boardFile, JSON.stringify({
    schemaVersion: 6,
    completedColumnId: 'c4',
    columns: [{ id: 'c1', title: 'Todo' }, { id: 'c4', title: 'Done' }],
    labels: [],
    cards,
    activities: [],
  }), 'utf8');
}

function seedStore({ marker = true } = {}) {
  fs.mkdirSync(path.dirname(storeFile), { recursive: true });
  const store = openStore({ file: storeFile });
  try {
    ['triage', 'todo', 'in_progress', 'review', 'done'].forEach((id, position) => {
      store.columns.save({ id, title: id, position });
    });
    store.cards.create({ id: 'k9', columnId: 'todo', title: 'только в store', note: 'из store', tags: ['bug'] });
    store.cards.addComment({ id: 'm9', cardId: 'k9', author: 'subagent:lead', source: 'agent', text: 'доказательство' });
    if (marker) store.settings.set('migration.complete', true);
  } finally {
    store.close();
  }
}

const readCard = (id) => readBoardCard(id, { storeFile });
const readBoard = () => readBoardSourceSafe({ storeFile });

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-source-'));
  boardFile = path.join(dir, '.dsh-kanban.json');
  storeFile = path.join(dir, '.dsh', 'orchestrator.db');
  writeBoard();
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

describe('board-source', () => {
  it('карточка в store находится', () => {
    seedStore();
    expect(readCard('k9')).toMatchObject({
      source: 'store',
      card: { id: 'k9', columnId: 'c1', title: 'только в store', note: 'из store', label: 'bug' },
    });
  });

  it('после cutover карточка только в файле НЕ находится', () => {
    seedStore();
    expect(readCard('k1')).toMatchObject({ source: 'store', card: null });
  });

  it('при отсутствии store - пустая доска без падения и без создания БД', () => {
    const { board, source, storeError } = readBoard();
    expect(storeError).toBeUndefined();
    expect(source).toBe('bootstrap');
    expect(board).toMatchObject({ schemaVersion: 6, cards: [], columns: [], completedColumnId: 'c4' });
    expect(readCard('k1')).toMatchObject({ source: 'bootstrap', card: null });
    expect(fs.existsSync(storeFile)).toBe(false);
  });

  it('store без маркера migration.complete - пустая доска, файл не подставляется', () => {
    seedStore({ marker: false });
    expect(readBoard()).toMatchObject({ source: 'bootstrap', board: { cards: [] } });
    expect(readCard('k9')).toMatchObject({ source: 'bootstrap', card: null });
  });

  it('доска из store: колонки, Done, карточки и комментарии в форме файла', () => {
    seedStore();
    const { board, source } = readBoard();
    expect(source).toBe('store');
    expect(board.completedColumnId).toBe('c4');
    expect(board.columns.map((c) => c.id)).toEqual(['c3467', 'c1', 'c2', 'c3', 'c4']);
    expect(board.schemaVersion).toBe(6);
    expect(board.labels).toEqual([{ name: 'bug' }]);
    expect(board.cards[0]).toMatchObject({
      id: 'k9',
      columnId: 'c1',
      comments: [{ id: 'm9', content: 'доказательство', source: 'agent', author: 'subagent:lead' }],
    });
  });
});
