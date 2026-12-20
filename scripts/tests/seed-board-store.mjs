// Тестовая заводка store из файловой доски: рантайм читает доску только из store
// (scripts/lib/board-source.mjs), поэтому фикстуры тестов должны сначала импортировать
// свой .dsh-kanban.json. Это тестовый мост, а не рантайм-фолбэк: продовый импорт -
// отдельная команда migrate-to-store.
import fs from 'node:fs';
import path from 'node:path';

import { openStore } from '../../dsh-orchestrator/lib/store/index.mjs';

/** Легаси id доски -> семантический id колонки store (как в scripts/lib/store/db.mjs). */
const COLUMN_OF = {
  c3467: 'triage', c1: 'todo', c2: 'in_progress', c3: 'review', c4: 'done',
  c5: 'testing', c6: 'pre_release', c5287: 'archive',
};

const cardColumn = (id) => COLUMN_OF[id] ?? id ?? 'todo';
const defaultColumns = () => ['triage', 'todo', 'in_progress', 'review', 'done'].map((id, position) => ({ id, title: id, position }));

/** Записать .dsh/ в git-exclude проекта: рантайм-store не должен делать дерево грязным. */
function ignoreRuntime(projectRoot) {
  try {
    fs.appendFileSync(path.join(projectRoot, '.git', 'info', 'exclude'), '\n.dsh/\n');
  } catch { /* не git-проект - нечего исключать */ }
}

/**
 * Пересобрать store из доски (объекта или файла). Старая БД удаляется, чтобы тест видел
 * ровно текущее состояние доски, а не накопленный импорт прошлых шагов.
 * Возвращает путь к orchestrator.db.
 */
export function seedBoardStore({ board = null, boardFile = '', storeFile }) {
  const data = board ?? JSON.parse(fs.readFileSync(boardFile, 'utf8'));
  const cards = Array.isArray(data.cards) ? data.cards : [];
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(storeFile + suffix, { force: true });
  fs.mkdirSync(path.dirname(storeFile), { recursive: true });
  ignoreRuntime(path.dirname(path.dirname(storeFile)));
  const store = openStore({ file: storeFile });
  try {
    const declared = Array.isArray(data.columns) && data.columns.length ? data.columns : defaultColumns();
    const saved = new Set();
    declared.forEach((column, position) => {
      const id = cardColumn(column?.id);
      if (saved.has(id)) return;
      saved.add(id);
      store.columns.save({ id, title: column?.title || id, position });
    });
    for (const card of cards) {
      const id = cardColumn(card?.columnId);
      if (saved.has(id)) continue;
      saved.add(id);
      store.columns.save({ id, title: card?.columnId || id, position: saved.size - 1 });
    }
    for (const card of cards) {
      if (!card || !card.id) continue;
      store.cards.create({
        id: card.id,
        columnId: cardColumn(card.columnId),
        title: card.title ?? card.id,
        type: card.type ?? 'feat',
        note: card.note ?? '',
        complexity: card.complexity ?? null,
        estimateMin: card.estimateMinutes ?? card.estimateMin ?? null,
        tags: card.label ? [card.label] : [],
        priority: card.priority ?? 'P2',
        createdAt: card.createdAt ?? '2026-12-01T00:00:00.000Z',
        doneAt: card.completedAt ?? null,
      });
      for (const [index, comment] of (card.comments ?? []).entries()) {
        store.cards.addComment({
          id: comment?.id || card.id + '-m' + index,
          cardId: card.id,
          author: comment?.author ?? 'agent',
          source: comment?.source === 'human' ? 'human' : 'agent',
          text: comment?.content ?? comment?.text ?? '',
          createdAt: comment?.createdAt ?? '2026-12-01T00:00:00.000Z',
        });
      }
    }
    store.settings.set('migration.complete', true);
  } finally {
    store.close();
  }
  return storeFile;
}
