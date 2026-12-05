#!/usr/bin/env node
/**
 * scripts/kanban-watchdog.mjs — сторож доски: находит тикеты, которые «зависли».
 *
 * Зачем: агент-исполнитель может умереть молча (rate limit, падение потока).
 * Тогда тикет остаётся в «In Progress» без движения, и без машинной проверки
 * это видно только если кто-то глазами смотрит в доску.
 *
 * Правило (по умолчанию): тикет в c2/c3 без новых комментариев дольше N минут —
 * подозрение на зависание. Сторож НЕ меняет статусы сам (решение — за
 * оркестратором, у которого есть контекст), он отвечает на вопрос «что чинить».
 *
 *   node scripts/kanban-watchdog.mjs [--stale-min 20] [--json]
 * Код выхода: 0 — зависших нет, 1 — есть зависшие (удобно в цикле/CI).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BOARD_PATH = process.env.KANBAN_FILE
  ? process.env.KANBAN_FILE
  : join(dirname(fileURLToPath(import.meta.url)), '..', '.dsh-kanban.json');

const args = process.argv.slice(2);
const staleMinutes = Number(args[args.indexOf('--stale-min') + 1]) || 20;
const asJson = args.includes('--json');

const board = JSON.parse(readFileSync(BOARD_PATH, 'utf8'));
const now = Date.now();

const active = board.cards.filter((card) => card.columnId === 'c2' || card.columnId === 'c3');
const stale = [];
const fresh = [];

for (const card of active) {
  const comments = card.comments || [];
  const lastAt = comments.length ? Date.parse(comments[comments.length - 1].createdAt || '') : NaN;
  const since = Number.isFinite(lastAt) ? now - lastAt : Infinity;
  const minutes = Math.round(since / 60000);
  const entry = {
    id: card.id,
    column: card.columnId,
    title: card.title,
    idleMinutes: Number.isFinite(minutes) ? minutes : null,
    lastAuthor: comments.length ? comments[comments.length - 1].source || comments[comments.length - 1].author : null,
  };
  (minutes >= staleMinutes || !Number.isFinite(minutes) ? stale : fresh).push(entry);
}

// Тикеты, которые «готова к проверке» дольше N минут — тоже забота оркестратора.
const reviewTooLong = board.cards
  .filter((card) => card.columnId === 'c3')
  .map((card) => {
    const comments = card.comments || [];
    const lastAt = comments.length ? Date.parse(comments[comments.length - 1].createdAt || '') : NaN;
    return { id: card.id, title: card.title, idleMinutes: Number.isFinite(lastAt) ? Math.round((now - lastAt) / 60000) : null };
  })
  .filter((entry) => entry.idleMinutes === null || entry.idleMinutes >= staleMinutes);

if (asJson) {
  process.stdout.write(JSON.stringify({ stale, reviewTooLong, fresh }, null, 2) + '\n');
} else {
  process.stdout.write('Активных тикетов: ' + active.length + ', зависших (>' + staleMinutes + ' мин): ' + stale.length + '\n');
  for (const entry of stale) {
    process.stdout.write('  ЗАВИС ' + entry.id + ' [' + entry.column + '] ' + entry.title + ' — ' + (entry.idleMinutes ?? '?') + ' мин, последний: ' + (entry.lastAuthor || 'нет записей') + '\n');
  }
  for (const entry of reviewTooLong) {
    if (stale.some((s) => s.id === entry.id)) continue;
    process.stdout.write('  НА ПРОВЕРКЕ ' + entry.id + ' ' + entry.title + ' — ждёт ' + (entry.idleMinutes ?? '?') + ' мин\n');
  }
  for (const entry of fresh) {
    process.stdout.write('  ок ' + entry.id + ' ' + entry.title + ' (' + entry.idleMinutes + ' мин назад)\n');
  }
}
process.exit(stale.length > 0 ? 1 : 0);
