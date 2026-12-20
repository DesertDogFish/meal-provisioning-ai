#!/usr/bin/env node
// Архивация Done-карточек доски (k2615): Done сверх лимита уходят в терминальную колонку Archive.
//
//   node scripts/archive-done.mjs                  # архивировать Done сверх лимита (кроме удержанных)
//   node scripts/archive-done.mjs --dry-run        # только посчитать, ничего не писать
//   node scripts/archive-done.mjs --force          # не удерживать карточки с активным файлом задачи
//   node scripts/archive-done.mjs --store <файл> --tasks <каталог> --limit <N>
//
// Правила:
//   • источник доски - store (scripts/lib/board-source.mjs): после cutover .dsh-kanban.json не читается;
//   • перенос - cards.move в Archive: doneAt сохраняется, id и история остаются в store;
//   • Done-карточка, на активный файл задачи которой ссылается только она, по умолчанию ОСТАЁТСЯ:
//     иначе guard скажет «файлов задач без карточки» (правило guard не ослабляем).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { warnPanelWriter } from '../guard/lib/board.mjs';
import { readBoardSourceSafe } from '../guard/lib/board-source.mjs';
import { openStore } from '../store/index.mjs';
import { loadProcessBudget, processSettings } from '../guard/lib/process-budget.mjs';

const DEFAULT_TASKS = 'tasks';

export const doneColumnOf = (board) =>
  board.completedColumnId || ((board.columns || []).find((c) => /done|готово/i.test(c.title || '')) || {}).id || 'c4';

/** Потолок Done - тот же, что у guard (scripts/process-budget.json), а не своё число. */
export function doneLimit() {
  return processSettings(loadProcessBudget()).doneLimit;
}

/** Активные файлы задач (tasks/*.md) и уже перенесённые в tasks/done/**. */
export function taskFilesOf(tasksDir = DEFAULT_TASKS) {
  const active = new Set();
  const done = new Set();
  try {
    for (const f of fs.readdirSync(tasksDir)) if (String(f).endsWith('.md')) active.add(String(f));
  } catch { active.clear(); }
  try {
    for (const f of fs.readdirSync(path.join(tasksDir, 'done'), { recursive: true })) {
      const s = String(f);
      if (s.endsWith('.md')) done.add(s.split(/[\\/]/).pop());
    }
  } catch { done.clear(); }
  return { active, done };
}

/** Ссылка карточки на файл задачи - тем же правилом, что у guard (активный или tasks/done). */
export function refOf(card, files) {
  const m = (card.note || '').match(/tasks\/((?:done\/[0-9-]+\/)?[A-Za-z0-9_.-]+\.md)/);
  if (!m) return null;
  const base = m[1].split('/').pop();
  return m[1].includes('/') || files.active.has(base) || files.done.has(base) ? base : null;
}

/** Первая ссылка на АКТИВНЫЙ tasks/<файл>.md (без done/). */
function activeRefOf(card, active) {
  const m = (card.note || '').match(/tasks\/([A-Za-z0-9_.-]+\.md)/);
  return m && active.has(m[1]) ? m[1] : null;
}

/** Разделить Done на «архивировать» и «удержать» (удержание - чтобы guard не покраснел). */
export function splitDone(board, { tasksDir = DEFAULT_TASKS, keepActive = true } = {}) {
  const files = taskFilesOf(tasksDir);
  const doneCol = doneColumnOf(board);
  const doneCards = (board.cards || []).filter((c) => c.columnId === doneCol);
  const openCards = (board.cards || []).filter((c) => c.columnId !== doneCol);
  const openActive = new Set(openCards.map((c) => activeRefOf(c, files.active)).filter(Boolean));
  const kept = [];
  const remove = [];
  for (const card of doneCards) {
    const taskFile = activeRefOf(card, files.active);
    if (keepActive && taskFile && !openActive.has(taskFile)) {
      kept.push({ id: card.id, taskFile, reason: 'активный файл задачи покрыт только этой Done-карточкой' });
    } else {
      remove.push(card);
    }
  }
  return { doneCol, doneCards, kept, remove };
}

const doneAge = (card) => String(card.completedAt ?? card.createdAt ?? '');
const oldestFirst = (a, b) => doneAge(a).localeCompare(doneAge(b)) || String(a.id).localeCompare(String(b.id));

/**
 * Что уйдёт в Archive: Done сверх лимита, старейшие первыми. Удержанная карточка места
 * не занимает - вместо неё берётся следующая по возрасту, иначе один занятый файл задачи
 * держал бы Done сверх лимита, пока файл не закроют.
 */
export function planArchive(board, { tasksDir = DEFAULT_TASKS, keepActive = true, limit = doneLimit() } = {}) {
  const { doneCol, doneCards, kept } = splitDone(board, { tasksDir, keepActive });
  const keptIds = new Set(kept.map((entry) => entry.id));
  const need = Math.max(0, doneCards.length - limit);
  const ids = [...doneCards]
    .sort(oldestFirst)
    .filter((card) => !keptIds.has(card.id))
    .slice(0, need)
    .map((card) => card.id);
  return { doneCol, doneCards, kept, ids };
}

/** Колонка Archive в store: семантический id, иначе по названию; без неё переносить некуда. */
function archiveColumnOf(store) {
  const columns = store.columns.list();
  const column = columns.find((c) => c.id === 'archive') ?? columns.find((c) => /archive|архив/i.test(String(c.title ?? '')));
  if (!column) throw new Error('в store нет колонки Archive (archive) - переносить Done некуда');
  return column;
}

/**
 * Архивировать Done-карточки сверх лимита: перенос в Archive через store, doneAt не меняется.
 * Возвращает числа для отчёта; ничего не пишет при dryRun.
 */
export function archiveDone({ storeFile, tasksDir = DEFAULT_TASKS, keepActive = true, dryRun = false, limit = doneLimit() } = {}) {
  const read = readBoardSourceSafe({ storeFile });
  if (!read.board) {
    const reasons = [read.storeError, ...read.problems].filter(Boolean).slice(0, 3);
    throw new Error('доска не читается (' + read.source + ': ' + read.path + ') - ' + reasons.join('; '));
  }
  const plan = planArchive(read.board, { tasksDir, keepActive, limit });
  const base = {
    source: read.source,
    store: read.path,
    limit,
    doneBefore: plan.doneCards.length,
    wouldArchive: plan.ids.length,
    kept: plan.kept,
  };
  if (dryRun) return { ...base, dryRun: true, archived: 0, doneAfter: plan.doneCards.length };
  if (!plan.ids.length) return { ...base, dryRun: false, archived: 0, doneAfter: plan.doneCards.length };
  if (read.source !== 'store') {
    throw new Error('источник доски - не store (' + read.source + ': ' + read.path + '): архивация невозможна до миграции');
  }

  const store = openStore({ file: storeFile });
  let archived = 0;
  try {
    const archive = archiveColumnOf(store);
    store.transaction(() => {
      for (const id of plan.ids) {
        if (!store.cards.get(id)) continue;
        store.cards.move(id, archive.id);
        archived += 1;
      }
    });
  } finally {
    store.close();
  }

  const after = readBoardSourceSafe({ storeFile });
  const doneAfter = after.board ? after.board.cards.filter((c) => c.columnId === plan.doneCol).length : null;
  return { ...base, dryRun: false, archived, doneAfter };
}

function parseArgs(argv) {
  const opts = { dryRun: false, keepActive: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--force') opts.keepActive = false;
    else if (a === '--store') opts.storeFile = argv[++i];
    else if (a === '--tasks') opts.tasksDir = argv[++i];
    else if (a === '--limit') opts.limit = Number(argv[++i]);
    else throw new Error('неизвестный аргумент: ' + a);
  }
  if (opts.limit !== undefined && (!Number.isInteger(opts.limit) || opts.limit < 0)) throw new Error('--limit: целое >= 0');
  return opts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (!opts.dryRun) warnPanelWriter();
    console.log(JSON.stringify(archiveDone(opts), null, 2));
  } catch (e) {
    console.error('archive-done: ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
  }
}
