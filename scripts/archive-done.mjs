#!/usr/bin/env node
// Архивация Done-карточек доски (k2615): Done уходят с доски в JSON-архив, ids остаются.
//
//   node scripts/archive-done.mjs                 # архивировать Done (кроме удержанных)
//   node scripts/archive-done.mjs --dry-run       # только посчитать, ничего не писать
//   node scripts/archive-done.mjs --force         # архивировать и удержанные (сломает guard!)
//   node scripts/archive-done.mjs --board <файл> --archive <файл> --tasks <каталог>
//
// Правила:
//   • k4576: панель доски - единственный писатель; CLI допустим только headless и предупреждает об этом в stderr;
//   • доска меняется ТОЛЬКО через scripts/lib/board.mjs (блокировка, схема, .bak, .last-good, ревизия);
//   • сначала архив (атомарно), потом удаление с доски: сбой посредине не теряет карточки;
//   • Done-карточка, на файл задачи которой до сих пор ссылается только она (файл активен),
//     по умолчанию ОСТАЁТСЯ: иначе guard скажет «файлов задач без карточки» (правило guard не ослабляем);
//   • архив дописывается: повторный прогон не теряет ранее сохранённые карточки (merge по id).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { PANEL_WRITER_WARNING, boardPath, readBoardSafe, revisionOf, withBoard } from './lib/board.mjs';

const DEFAULT_TASKS = 'tasks';

export const doneColumnOf = (board) =>
  board.completedColumnId || ((board.columns || []).find((c) => /done|готово/i.test(c.title || '')) || {}).id || 'c4';

export function defaultArchiveFile(tasksDir = DEFAULT_TASKS, now = new Date()) {
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return path.join(tasksDir, `board-archive-${ym}.json`);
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

/** Ссылка карточки на файл задачи — тем же правилом, что у guard (активный или tasks/done). */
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

function readArchive(file) {
  try {
    const a = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { archivedAt: typeof a.archivedAt === 'string' ? a.archivedAt : null, cards: Array.isArray(a.cards) ? a.cards : [] };
  } catch {
    return { archivedAt: null, cards: [] };
  }
}

function writeArchive(file, archive) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(archive, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file); 
}

/** Разделить Done на «архивировать» и «удержать» (удержание — чтобы guard не покраснел). */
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

/**
 * Архивировать Done-карточки и убрать их с доски.
 * Возвращает числа для отчёта; ничего не пишет при dryRun.
 */
export function archiveDone({ file, archiveFile, tasksDir = DEFAULT_TASKS, keepActive = true, dryRun = false } = {}) {
  const boardFile = boardPath(file);
  const archivePath = path.resolve(archiveFile || defaultArchiveFile(tasksDir));
  const before = readBoardSafe(boardFile);
  if (!before.board) throw new Error('доска не читается: ' + before.problems.slice(0, 3).join('; '));

  const preview = splitDone(before.board, { tasksDir, keepActive });
  const base = {
    board: boardFile,
    archiveFile: archivePath,
    doneBefore: preview.doneCards.length,
    wouldArchive: preview.remove.length,
    kept: preview.kept,
  };
  if (dryRun) return { ...base, dryRun: true, archived: 0, doneAfter: preview.doneCards.length, revisionBefore: revisionOf(before.board), revisionAfter: revisionOf(before.board) };
  if (!preview.remove.length) {
    return { ...base, dryRun: false, archived: 0, doneAfter: preview.doneCards.length, revisionBefore: revisionOf(before.board), revisionAfter: revisionOf(before.board) };
  }

  let applied = null;
  withBoard((board) => {
    const { remove, kept } = splitDone(board, { tasksDir, keepActive });
    if (!remove.length) {
      applied = { archived: 0, kept };
      return;
    }
    const now = new Date().toISOString();
    const prev = readArchive(archivePath);
    const byId = new Map(prev.cards.map((c) => [c && c.id, c]));
    for (const card of remove) {
      if (!byId.has(card.id)) byId.set(card.id, { ...card, archivedAt: now });
    }
    writeArchive(archivePath, { archivedAt: now, cards: [...byId.values()] });
    const ids = new Set(remove.map((c) => c.id));
    board.cards = board.cards.filter((c) => !ids.has(c.id));
    applied = { archived: remove.length, kept };
  }, { file: boardFile });

  const after = readBoardSafe(boardFile);
  const doneAfter = after.board ? after.board.cards.filter((c) => c.columnId === preview.doneCol).length : null;
  return {
    ...base,
    dryRun: false,
    archived: applied ? applied.archived : 0,
    kept: applied ? applied.kept : preview.kept,
    doneAfter,
    revisionBefore: revisionOf(before.board),
    revisionAfter: after.board ? revisionOf(after.board) : null,
  };
}

function parseArgs(argv) {
  const opts = { dryRun: false, keepActive: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--force') opts.keepActive = false;
    else if (a === '--board') opts.file = argv[++i];
    else if (a === '--archive') opts.archiveFile = argv[++i];
    else if (a === '--tasks') opts.tasksDir = argv[++i];
    else throw new Error('неизвестный аргумент: ' + a);
  }
  return opts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (!opts.dryRun) console.error(PANEL_WRITER_WARNING);
    console.log(JSON.stringify(archiveDone(opts), null, 2));
  } catch (e) {
    console.error('archive-done: ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
  }
}
