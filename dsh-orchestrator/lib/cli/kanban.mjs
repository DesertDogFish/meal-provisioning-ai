#!/usr/bin/env node
/**
 * kanban.mjs — CLI доски задач для субагентов.
 *
 * У главного агента (оркестратора) есть MCP-tool kanban_*, у субагентов его нет — они ходят сюда.
 * k4576: панель доски - единственный писатель; CLI допустим только headless и предупреждает об этом в stderr.
 * k4951: если .dsh/orchestrator.db существует, CLI - тонкий клиент store (scripts/lib/store):
 * операции идут в БД, .dsh-kanban.json не пишется. Нет БД - прежний путь по файлу (§18/F).
 * Доска: .dsh-kanban.json (schemaVersion 6), колонки c1..c4 = Todo / In Progress / Review / Done.
 * Без новых зависимостей, Node >= 22.
 *
 * Команды:
 *   list [--column c1|c2|c3|c4]                  таблица id / колонка / заголовок
 *   show <id>                                    тикет: заголовок + note + все комментарии
 *   export [--json] [--column <id|title>] [--out <file>]
 *                                                доска как .dsh-kanban.json (--json — pretty,
 *                                                --column — только карточки колонки, --out — в файл)
 *   move <id> <c1|c2|c3|c4>                      переход по статусу
 *   comment <id> --text "..." [--author ...]     добавить комментарий (автор: subagent:<имя>)
 *   delete <id>                                  удалить карточку (только через писателя доски)
 *   done <id> [--text "..."] [--author ...]      комментарий (необязательно) + перенос в c4 + completedAt
 *   new --title "..." [--note @file | --note "..."] [--label L] [--priority high|medium|low]
 *                                                создать тикет в c1 и вывести его id
 *   release list [--json]                        релизы из store: id / версия / статус / карточек / даты
 *   release show <id> [--json]                   релиз и его карточки с колонками
 *   import --file <json> [--apply]               привести доску к файлу: план +N ~M -K, --apply пишет
 *   history <card> [--limit N] [--json]           события карточки из store по возрастанию id
 *
 * Переменные окружения:
 *   KANBAN_BOARD_FILE — путь к доске (по умолчанию <корень репозитория>/.dsh-kanban.json).
 *
 * Вывод: JSON в stdout. Код 0 — успех, 1 — ошибка (текст на русском в stderr).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { NO_CHANGE, boardPath, detectLoss, readBoardSafe, repairBoard, serializeBoard, unchanged, validate, warnPanelWriter, withBoard } from '../guard/lib/board.mjs';
import { readMetricsRawJournal } from '../guard/lib/metrics-raw.mjs';
import { mainCheckoutRoot } from '../session-files.mjs';
import { leaseFileIn, releaseIdleForCard } from '../worktree-lease.mjs';
import { COLUMN_EXPECTED_STATUS, formatStatusLine, isGeneratedStatusLine, normalizeTaskStatus, statusLineFromTaskText } from '../guard/rules/task-status.mjs';
import { liveTimers } from '../guard/rules/timer-journal.mjs';

const COLUMN_IDS = ['c1', 'c2', 'c3', 'c4'];
const DONE_COLUMN = 'c4';
/** Версия правил мутации для events.rules_version (та же, что RULES_VERSION в tools/cards.mjs). */
const RULES_VERSION = '1';

/** Ошибка CLI; exitCode 2 - отказ использования (например, удаление без --confirm). */
class CliError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.exitCode = exitCode;
  }
}

function describeError(err) {
  if (!err) return 'неизвестная ошибка';
  return (err.code ? err.code + ' ' : '') + (err.message || String(err));
}

/** Канонический путь доски: из linked worktree — доска главного checkout (общий git-каталог). */
function boardFile() {
  return boardPath();
}

function readBoardSync() {
  const file = boardFile();
  if (!fs.existsSync(file)) throw new CliError('Файл доски не найден: ' + file);
  const parsed = readBoardSafe(file);
  if (!parsed.board) {
    const problems = parsed.problems.slice(0, 5).join('; ');
    throw new CliError('Файл доски повреждён или невалиден: ' + file + ' — ' + problems);
  }
  return parsed.board;
}

/** Ключ идемпотентности из --key/--idempotency-key: повтор возвращает сохранённый результат. */
function idempotencyKeyOf(flags) {
  const raw = flags.key !== undefined ? flags.key : flags['idempotency-key'] !== undefined ? flags['idempotency-key'] : flags['op-id'];
  if (raw === undefined || raw === true) return '';
  const key = String(raw).trim();
  if (!key) throw new CliError('Пустое значение --key');
  return key;
}

/**
 * Чтение-изменение-запись целиком в scripts/lib/board.mjs: общая блокировка
 * (в том числе между worktree), транзакционные снимки и повтор записи на EIO.
 */
async function mutateBoard(mutator, opKey = '') {
  try {
    return withBoard(mutator, { file: boardFile(), opKey });
  } catch (err) {
    if (err instanceof CliError) throw err;
    throw new CliError(err && err.message ? err.message : String(err));
  }
}

/**
 * k5007: lease worktree освобождается при переходе карточки по доске.
 * Устаревший lease (владелец без открытого замера, карточка не In Progress) снимается;
 * живой замер и карточка в работе lease защищают. Ошибки реестра доску не ломают.
 */
function releaseLeasesOfCard(cardId, columnId) {
  try {
    const common = execFileSync('git', ['rev-parse', '--git-common-dir'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const { started } = liveTimers(readMetricsRawJournal().records);
    return releaseIdleForCard({
      file: leaseFileIn(path.resolve(common)),
      card: cardId,
      activeAgents: [...started.keys()],
      cards: [{ id: cardId, columnId }],
    });
  } catch {
    return [];
  }
}

/** Результат перехода + сведения о lease (только если lease карточки вообще были). */
function withLeaseRelease(payload, cardId, columnId) {
  const results = releaseLeasesOfCard(cardId, columnId);
  if (!results.length) return payload;
  return {
    ...payload,
    lease: results.map((r) => ({ released: r.released, worktree: r.lease?.worktree ?? null, owner: r.lease?.owner ?? null, reason: r.reason })),
  };
}

/* ---------- источник доски: файл или store (k4951, переходный период §18/F) ---------- */

/**
 * Путь хранилища от корня проекта: та же константа, что DEFAULT_DB_RELATIVE_PATH в
 * scripts/lib/store/db.mjs. Повторена намеренно: файловый режим не должен грузить node:sqlite
 * (на Node 22 его импорт пишет ExperimentalWarning в stderr), поэтому store подключается
 * динамически уже после проверки «БД существует».
 */
const STORE_RELATIVE_PATH = path.join('.dsh', 'orchestrator.db');

/**
 * Полнота миграции доски в store (k4971): в первую очередь маркер migration.complete,
 * который пишут migrate-to-store --apply и board_import после сверки N→N. Сравнение
 * числа карточек с доской - вторичная страховка для легаси-БД без маркера: у такой БД
 * точного признака нет, и число остаётся эвристикой.
 */
function storeCompleteness(store, board, marker) {
  if (marker) {
    if (marker.complete !== true) return { complete: false, reason: 'маркер миграции неполный (migration.complete=false)' };
    if (!store.columns.list().length) return { complete: false, reason: 'маркер миграции есть, а колонок в store нет' };
    const counts = marker.counts
      ? ' (карточек ' + marker.counts.cards + ', комментариев ' + marker.counts.comments + ', замеров ' + marker.counts.measurements + ')'
      : '';
    return { complete: true, reason: 'маркер миграции' + counts + (marker.at ? ' от ' + marker.at : '') };
  }
  const columns = store.columns.list().length;
  const cards = store.cards.list().length;
  if (!columns) return { complete: false, reason: 'в store нет ни одной колонки' };
  if (!board) return { complete: true, reason: 'файла доски нет - store единственный источник' };
  const boardCards = Array.isArray(board.cards) ? board.cards.length : 0;
  if (cards !== boardCards) return { complete: false, reason: 'карточек в store ' + cards + ', на доске ' + boardCards };
  return { complete: true, reason: 'карточек ' + cards + ' = на доске' };
}

/** Неполная БД: работаем по файлу, но громко говорим почему - тихая работа на частичной БД запрещена. */
function warnIncompleteStore(file, reason) {
  process.stderr.write(
    'ПРЕДУПРЕЖДЕНИЕ: ' + file + ' есть, но доска в него перенесена неполно (' + reason + '). ' +
      'Работаю по файлу доски: ' + boardFile() + '. Полная миграция: node scripts/migrate-to-store.mjs --apply - ' +
      'после неё CLI сам переключится на store.\n',
  );
}

/** Файловая доска: прежний путь без изменений. */
function createFileBackend() {
  return {
    kind: 'file',
    file: boardFile(),
    readBoard: readBoardSync,
    mutate: mutateBoard,
    /** Привести доску к desired (см. reconcileBoard): одна транзакция withBoard; без изменений - без записи. */
    writeBoard: (desired, opKey = '') => mutateBoard((current) => reconcileBoard(current, desired), opKey),
    close() {},
  };
}

/** Карточка store в форме доски: имена прежние, значения из колонок. */
function cardFromStore(store, card, cliColumnId) {
  return {
    id: card.id,
    columnId: cliColumnId(card.columnId),
    title: card.title,
    note: card.note ?? '',
    label: card.tags.length ? card.tags[0] : null,
    priority: card.priority ?? null,
    dueDate: card.dueAt ?? null,
    createdAt: card.createdAt,
    createdBy: null,
    comments: store.cards.listComments(card.id).map((comment) => ({
      id: comment.id,
      content: comment.text,
      source: comment.source,
      author: comment.author,
      createdAt: comment.createdAt,
    })),
    images: [],
    completedAt: card.doneAt ?? null,
  };
}

/** Доска в памяти из store - тот же объект, что читает файловый путь, поэтому команды не меняются. */
function boardFromStore(store, cliColumnId) {
  const columns = store.columns.list().map((column) => ({ id: cliColumnId(column.id), title: column.title }));
  const cards = store.cards.list().map((card) => cardFromStore(store, card, cliColumnId));
  const done = columns.find((column) => column.id === 'c4') ?? columns[columns.length - 1];
  return {
    schemaVersion: 6,
    completedColumnId: done ? done.id : null,
    columns,
    labels: [],
    cards,
    activities: [],
  };
}

/**
 * Существующие комментарии store не правятся; удаление - только явно разрешённое командой
 * (context.commentDelete), иначе это ошибка, а не тихая потеря чужой заметки.
 */
function applyCommentDiff(store, cardId, beforeComments, afterComments, context = {}) {
  const beforeById = new Map(beforeComments.map((comment) => [comment.id, comment]));
  const afterIds = new Set(afterComments.map((comment) => comment.id));
  for (const comment of afterComments) {
    const old = beforeById.get(comment.id);
    if (!old) {
      store.cards.addComment({
        id: comment.id,
        cardId,
        author: comment.author || (comment.source === 'human' ? 'owner' : 'agent'),
        source: comment.source === 'human' ? 'human' : 'agent',
        text: comment.content,
        createdAt: comment.createdAt,
      });
      continue;
    }
    if (old.content !== comment.content || old.source !== comment.source || old.author !== comment.author) {
      throw new CliError(
        'Комментарий ' + comment.id + ' уже есть в store: правка комментариев не поддерживается (normalize к БД не применим).',
      );
    }
  }
  for (const comment of beforeComments) {
    if (afterIds.has(comment.id)) continue;
    const allowed = context.commentDelete;
    if (!allowed) {
      throw new CliError('Комментарий ' + comment.id + ' не удаляется через CLI: store убирает их только каскадом карточки.');
    }
    if (!store.cards.deleteComment(comment.id)) {
      throw new CliError('Комментарий ' + comment.id + ' не найден в store при удалении.');
    }
    // O.2: comment_deleted (k5229); если реестр вида ещё не знает - store откатится на card_updated.
    store.events.commentDeleted({
      cardId,
      commentId: comment.id,
      author: comment.author,
      actor: allowed.actor,
      agent: allowed.agent,
      rulesVersion: allowed.rulesVersion,
    });
  }
}

/** Разница «доска до и после мутатора» -> вызовы репозиториев store (SQL остаётся в store). */
function applyBoardDiff(store, before, after, storeColumnId, context = {}) {
  const beforeCards = new Map(before.cards.map((card) => [card.id, card]));
  const afterIds = new Set(after.cards.map((card) => card.id));
  for (const card of before.cards) {
    if (!afterIds.has(card.id)) store.cards.remove(card.id);
  }
  for (const card of after.cards) {
    const old = beforeCards.get(card.id);
    if (!old) {
      store.cards.create({
        id: card.id,
        columnId: storeColumnId(card.columnId),
        title: card.title,
        priority: card.priority ?? undefined,
        note: card.note ?? '',
        tags: card.label ? [card.label] : [],
        dueAt: card.dueDate ?? null,
        createdAt: card.createdAt,
        doneAt: card.completedAt ?? null,
      });
      applyCommentDiff(store, card.id, [], card.comments ?? [], context);
      continue;
    }
    const patch = {};
    if (old.columnId !== card.columnId) patch.columnId = storeColumnId(card.columnId);
    if ((old.completedAt ?? null) !== (card.completedAt ?? null)) patch.doneAt = card.completedAt ?? null;
    if (old.note !== card.note) patch.note = card.note;
    if (old.title !== card.title) patch.title = card.title;
    if (Object.keys(patch).length) store.cards.update(card.id, patch);
    applyCommentDiff(store, card.id, old.comments ?? [], card.comments ?? [], context);
  }
}

/** Store-бэкенд: чтение и запись через репозитории, файл доски не трогается вовсе. */
function createStoreBackend(store, legacyColumnIds, releases) {
  const reverse = Object.fromEntries(Object.entries(legacyColumnIds).map(([legacy, semantic]) => [semantic, legacy]));
  /** id колонки store -> имя колонки CLI: классические c1..c4 (и c3467=Triage) остаются прежними. */
  const cliColumnId = (storeId) => {
    const legacy = reverse[storeId];
    if (!legacy) return storeId;
    // Легаси-имя отдаём, только если колонки с ним буквально нет: два столбца с одним id не появляются.
    return store.columns.list().some((column) => column.id === legacy) ? storeId : legacy;
  };
  /** имя колонки CLI -> id колонки store: c2 понимается и как c2, и как in_progress. */
  const storeColumnId = (cliId) => {
    const columns = store.columns.list();
    if (columns.some((column) => column.id === cliId)) return cliId;
    const semantic = legacyColumnIds[cliId];
    if (semantic && columns.some((column) => column.id === semantic)) return semantic;
    throw new CliError(
      'Колонка «' + cliId + '» не найдена в store (есть: ' + (columns.map((column) => column.id).join(', ') || 'ни одной') + ').',
    );
  };
  const readBoard = () => boardFromStore(store, cliColumnId);
  const mutate = async (mutator, opKey = '', context = {}) => {
    const run = () => {
      const before = readBoard();
      const working = structuredClone(before);
      const result = mutator(working);
      if (result && typeof result === 'object' && result[NO_CHANGE]) return result.value;
      applyBoardDiff(store, before, working, storeColumnId, context);
      return result;
    };
    try {
      if (!opKey) return store.transaction(run);
      const outcome = store.receipts.once({ tool: 'kanban.mjs', args: null, actor: '', idemKey: String(opKey), execute: run });
      return outcome.receipt.result;
    } catch (err) {
      if (err instanceof CliError) throw err;
      throw new CliError(err && err.message ? err.message : String(err));
    }
  };
  return {
    kind: 'store',
    file: store.file,
    readBoard,
    mutate,
    /** То же приведение к desired, но одной транзакцией store (SQL остаётся в store). */
    writeBoard: (desired, opKey = '') => mutate((working) => reconcileBoard(working, desired), opKey),
    releases,
    events: store.events,
    columns: () => store.columns.list(),
    close: () => store.close(),
  };
}

/**
 * Бэкенд по состоянию проекта: БД нет - файл доски; БД есть и миграция полная - store;
 * БД есть, но неполная - файл доски с явным предупреждением (тихая работа на частичной БД
 * запрещена: move/done/note теряли бы карточки, которых в БД ещё нет). БД есть, но не
 * открылась - ошибка, а не тихий откат на файл.
 */
async function createBackend() {
  const file = path.resolve(mainCheckoutRoot(process.cwd()), STORE_RELATIVE_PATH);
  if (!fs.existsSync(file)) return createFileBackend();
  const [{ openStore }, { LEGACY_COLUMN_IDS }, { readMigrationMarker }, { createReleasesRepository }] = await Promise.all([
    import('../store/index.mjs'),
    import('../store/db.mjs'),
    import('../store/settings.mjs'),
    import('../store/releases.mjs'),
  ]);
  let store;
  try {
    store = openStore({ file });
  } catch (err) {
    throw new CliError(
      'База ' + file + ' существует, но не открывается: ' + describeError(err) +
        '. Работать по файлу доски нельзя - получились бы два писателя (переходный период §18/F).',
    );
  }
  const hasBoardFile = fs.existsSync(boardFile());
  const parsed = hasBoardFile ? readBoardSafe(boardFile()) : { board: null };
  // Битый файл доски - не повод уходить в store: файловый путь покажет понятную ошибку.
  const completeness = hasBoardFile && !parsed.board
    ? { complete: false, reason: 'файл доски не читается' }
    : storeCompleteness(store, parsed.board, readMigrationMarker(store.settings));
  if (!completeness.complete) {
    store.close();
    warnIncompleteStore(file, completeness.reason);
    return createFileBackend();
  }
  return createStoreBackend(store, LEGACY_COLUMN_IDS, createReleasesRepository(store));
}

/* ---------- разбор аргументов ---------- */

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--') && arg.length > 2) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function requireColumn(value) {
  const col = String(value === undefined || value === true ? '' : value).trim();
  if (!COLUMN_IDS.includes(col)) {
    throw new CliError(
      'Неизвестная колонка «' + col + '». Допустимо: ' + COLUMN_IDS.join(', ') +
        ' (c1=Todo, c2=In Progress, c3=Review, c4=Done).',
    );
  }
  return col;
}

function findCard(board, id, exitCode = 1) {
  const key = String(id === undefined || id === true ? '' : id).trim();
  if (!key) throw new CliError('Не указан id тикета. Пример: node scripts/kanban.mjs show k473', exitCode);
  const card = board.cards.find((c) => c && c.id === key);
  if (!card) {
    throw new CliError('Тикет «' + key + '» не найден на доске. Посмотрите id: node scripts/kanban.mjs list', exitCode);
  }
  return card;
}

/** Следующий свободный id вида <prefix><число> (k — карточки, m — комментарии). */
function nextId(items, prefix) {
  let max = 0;
  for (const item of items) {
    const id = item && item.id;
    if (typeof id !== 'string' || !id.startsWith(prefix)) continue;
    const m = /^\D*(\d+)$/.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return prefix + (max + 1);
}

function readNote(noteArg) {
  if (noteArg === undefined || noteArg === true) return '';
  const text = String(noteArg);
  if (text.startsWith('@')) {
    const file = path.resolve(process.cwd(), text.slice(1));
    if (!fs.existsSync(file)) throw new CliError('Файл для --note не найден: ' + file);
    try {
      return fs.readFileSync(file, 'utf8');
    } catch (err) {
      throw new CliError('Не удалось прочитать файл для --note: ' + describeError(err));
    }
  }
  return text;
}

/** Автор всегда в пространстве subagent:<имя>, чтобы на доске было видно, кто писал. */
function authorOf(flags) {
  const raw = flags.author === undefined || flags.author === true ? 'subagent' : String(flags.author).trim();
  if (!raw) throw new CliError('Пустое значение --author');
  return raw.startsWith('subagent:') ? raw : 'subagent:' + raw;
}

function textOf(flags, command) {
  const text = flags.text;
  if (text === undefined || text === true || String(text).trim() === '') {
    throw new CliError('Нужен текст: --text "<что сделано>" (команда ' + command + ')');
  }
  return String(text);
}

function requiredFlag(flags, name, hint) {
  const value = flags[name];
  if (value === undefined || value === true || String(value).trim() === '') {
    throw new CliError('Нужен --' + name + ': ' + hint);
  }
  return String(value).trim();
}

/** id комментария уникален на ВСЕЙ доске (как у MCP-tool kanban_*). */
function makeComment(board, flags, text) {
  const existing = [];
  for (const card of board.cards) {
    for (const c of Array.isArray(card && card.comments) ? card.comments : []) existing.push(c);
  }
  const author = authorOf(flags);
  return {
    id: nextId(existing, 'm'),
    content: text,
    source: author.startsWith('subagent:human') || author === 'subagent:owner' ? 'human' : 'agent',
    author,
    createdAt: new Date().toISOString(),
  };
}

/* ---------- команды ---------- */

function formatTable(cards, board) {
  const titles = new Map((board.columns || []).map((c) => [c.id, c.title || c.id]));
  const rows = cards.map((c) => ({
    id: String(c.id || ''),
    column: String(c.columnId || ''),
    status: titles.get(c.columnId) || String(c.columnId || ''),
    title: String(c.title || ''),
  }));
  const w = (key) => Math.max(key.length, ...rows.map((r) => r[key].length));
  const widths = { id: w('id'), column: w('column'), status: w('status') };
  const fmt = (r) => r.id.padEnd(widths.id) + '  ' + r.column.padEnd(widths.column) + '  ' +
    r.status.padEnd(widths.status) + '  ' + r.title;
  const header = fmt({ id: 'id', column: 'column', status: 'статус', title: 'заголовок' });
  return {
    columns: (board.columns || []).map((c) => ({ id: c.id, title: c.title })),
    cards: rows,
    total: rows.length,
    text: [header, '-'.repeat(header.length), ...rows.map(fmt)].join('\n'),
  };
}

function cmdList(backend, flags) {
  const board = backend.readBoard();
  const only = flags.column === undefined ? null : requireColumn(flags.column);
  const cards = only ? board.cards.filter((c) => c.columnId === only) : board.cards;
  return { command: 'list', file: backend.file, ...formatTable(cards, board) };
}

function cmdShow(backend, positional) {
  const board = backend.readBoard();
  const card = findCard(board, positional[0]);
  const comments = Array.isArray(card.comments) ? card.comments : [];
  const head = ['Тикет ' + card.id + ' [' + card.columnId + '] ' + (card.title || '')];
  if (card.label) head.push('Метка: ' + card.label);
  if (card.priority) head.push('Приоритет: ' + card.priority);
  if (card.createdBy) head.push('Создал: ' + card.createdBy);
  if (card.completedAt) head.push('Закрыт: ' + card.completedAt);
  head.push('', 'note:', card.note && String(card.note).trim() ? String(card.note) : '  (пусто)', '');
  head.push('Комментарии (' + comments.length + '):');
  for (const c of comments) {
    head.push('--- ' + (c.id || '?') + ' · ' + (c.author || c.source || 'unknown') + ' · ' + (c.createdAt || '?'));
    head.push(String(c.content || ''));
    head.push('');
  }
  return {
    command: 'show',
    id: card.id,
    columnId: card.columnId,
    title: card.title,
    label: card.label ?? null,
    priority: card.priority ?? null,
    createdBy: card.createdBy ?? null,
    completedAt: card.completedAt ?? null,
    note: card.note ?? '',
    comments,
    text: head.join('\n'),
  };
}

/** Колонка фильтра экспорта: id или заголовок (регистр не важен); неизвестная - отказ со списком. */
function resolveColumnId(columns, value) {
  const key = String(value === undefined || value === true ? '' : value).trim();
  if (!key) throw new CliError('Пустое значение --column');
  const lower = key.toLowerCase();
  const found = columns.find((c) => c
    && (String(c.id).toLowerCase() === lower || String(c.title ?? '').trim().toLowerCase() === lower));
  if (!found) {
    const known = columns.map((c) => c.id + (c.title ? ' (' + c.title + ')' : '')).join(', ');
    throw new CliError('Колонка «' + key + '» не найдена на доске. Есть: ' + (known || 'ни одной'));
  }
  return found.id;
}

/**
 * Экспорт доски: по умолчанию - канонический формат доски (serializeBoard: ровно то, что лежит
 * в .dsh-kanban.json), --json - pretty JSON, --column - только карточки колонки, --out - в файл.
 * Свой JSON.stringify формату доски не пишем: он живёт в scripts/lib/board.mjs (k2620).
 */
function cmdExport(backend, flags) {
  const board = backend.readBoard();
  const columns = Array.isArray(board.columns) ? board.columns : [];
  const only = flags.column === undefined ? null : resolveColumnId(columns, flags.column);
  const exported = only ? { ...board, cards: board.cards.filter((card) => card && card.columnId === only) } : board;
  const payload = flags.json === true ? JSON.stringify(exported, null, 2) : serializeBoard(exported);
  if (flags.out === undefined) {
    process.stdout.write(payload);
    return null;
  }
  const out = path.resolve(process.cwd(), requiredFlag(flags, 'out', 'путь к файлу экспорта'));
  try {
    fs.writeFileSync(out, payload, 'utf8');
  } catch (err) {
    throw new CliError('Не удалось записать экспорт в ' + out + ': ' + describeError(err));
  }
  return {
    command: 'export',
    file: backend.file,
    out,
    format: flags.json === true ? 'json' : 'board',
    column: only,
    cards: exported.cards.length,
    bytes: Buffer.byteLength(payload),
  };
}

async function cmdMove(backend, positional, flags) {
  const columnId = requireColumn(positional[1]);
  const result = await backend.mutate((board) => {
    const card = findCard(board, positional[0]);
    const from = card.columnId;
    const completionReady = columnId === DONE_COLUMN ? Boolean(card.completedAt) : card.completedAt == null;
    if (from === columnId && completionReady) return unchanged({ id: card.id, from, to: columnId, title: card.title });
    card.columnId = columnId;
    if (columnId === DONE_COLUMN) {
      if (!card.completedAt) card.completedAt = new Date().toISOString();
    } else {
      card.completedAt = null;
    }
    return { id: card.id, from, to: columnId, title: card.title };
  }, idempotencyKeyOf(flags));
  return withLeaseRelease({ command: 'move', file: backend.file, ...result }, result.id, result.to);
}

/** process-14.12 (P2): удаление старых Done — через единственного писателя доски. */
async function cmdDelete(backend, positional, flags) {
  const result = await backend.mutate((board) => {
    const card = findCard(board, positional[0]);
    board.cards = board.cards.filter((c) => c.id !== card.id);
    return { id: card.id, title: card.title, deleted: true };
  }, idempotencyKeyOf(flags));
  return { command: 'delete', file: backend.file, ...result };
}

/** Комментарий, повторяющий последний (тот же автор и текст), не дублируется. */
function appendCommentOnce(board, card, flags, text) {
  if (!Array.isArray(card.comments)) card.comments = [];
  const author = authorOf(flags);
  const last = card.comments[card.comments.length - 1];
  if (last && String(last.content ?? '') === text && (last.author ?? last.source) === author) {
    return { comment: last, added: false };
  }
  const comment = makeComment(board, flags, text);
  card.comments.push(comment);
  return { comment, added: true };
}

/** Кто выполняет удаление: --author lead - оркестратор, owner/human - владелец, остальные - агент. */
function actorOfAuthor(author) {
  const name = String(author).replace(/^subagent:/, '').toLowerCase();
  if (name === 'owner' || name === 'human' || name === 'user') return 'user';
  if (name === 'lead' || name === 'orchestrator') return 'lead';
  return 'agent';
}

/** Право на удаление комментария: владелец - любой, оркестратор - только агентский (source agent). */
function canDeleteComment(source, actor) {
  if (actor === 'user') return true;
  if (actor === 'lead') return source !== 'human';
  return false;
}

function formatCommentList(cardId, comments) {
  if (!comments.length) return 'У карточки ' + cardId + ' комментариев нет.';
  const lines = ['Комментарии карточки ' + cardId + ' (' + comments.length + '):'];
  for (const c of comments) {
    lines.push('--- ' + (c.id ?? '?') + ' · ' + (c.author ?? '?') + ' · ' + (c.source ?? '?') + ' · ' + (c.createdAt ?? '?'));
    lines.push(c.text);
  }
  return lines.join('\n');
}

function cmdCommentList(backend, flags) {
  const cardId = requiredFlag(flags, 'card', 'id карточки, например --card k5216');
  const card = findCard(backend.readBoard(), cardId);
  const comments = (Array.isArray(card.comments) ? card.comments : []).map((c) => ({
    id: c.id ?? null,
    author: c.author ?? c.source ?? null,
    source: c.source ?? null,
    text: String(c.content ?? ''),
    createdAt: c.createdAt ?? null,
  }));
  const payload = {
    command: 'comment', action: 'list', file: backend.file, cardId: card.id, count: comments.length, comments,
  };
  return flags.json === true ? payload : { ...payload, text: formatCommentList(card.id, comments) };
}

async function cmdCommentDelete(backend, flags) {
  const cardId = requiredFlag(flags, 'card', 'id карточки, например --card k5216');
  const commentId = requiredFlag(flags, 'comment', 'id комментария, например --comment m17');
  const author = authorOf(flags);
  const actor = actorOfAuthor(author);
  const card = findCard(backend.readBoard(), cardId);
  const target = (Array.isArray(card.comments) ? card.comments : []).find((c) => c && c.id === commentId);
  if (!target) {
    throw new CliError('Комментарий «' + commentId + '» у карточки «' + cardId + '» не найден: '
      + 'node scripts/kanban.mjs comment list --card ' + cardId);
  }
  const source = target.source === 'human' ? 'human' : 'agent';
  if (!canDeleteComment(source, actor)) {
    throw new CliError(
      'Нет права удалять комментарий «' + commentId + '» (source ' + source + ', выполняет ' + author + '). '
        + 'Владелец (--author owner) удаляет любой, оркестратор (--author lead) - только агентский; агент не удаляет.',
    );
  }
  if (flags.confirm !== true) {
    throw new CliError('Удаление комментария «' + commentId + '» у карточки «' + cardId
      + '» требует подтверждения: повтори с --confirm.', 2);
  }
  const result = await backend.mutate((board) => {
    const working = findCard(board, cardId);
    const comments = Array.isArray(working.comments) ? working.comments : [];
    const index = comments.findIndex((c) => c && c.id === commentId);
    if (index < 0) throw new CliError('Комментарий «' + commentId + '» у карточки «' + cardId + '» уже удалён.');
    comments.splice(index, 1);
    return { cardId, commentId, deleted: true, comments: comments.length };
  }, idempotencyKeyOf(flags), {
    commentDelete: {
      actor,
      agent: actor === 'agent' ? author.replace(/^subagent:/, '') : null,
      rulesVersion: RULES_VERSION,
    },
  });
  return { command: 'comment', action: 'delete', file: backend.file, ...result };
}

async function cmdComment(backend, positional, flags) {
  if (positional[0] === 'list') return cmdCommentList(backend, flags);
  if (positional[0] === 'delete') return cmdCommentDelete(backend, flags);
  const text = textOf(flags, 'comment');
  const result = await backend.mutate((board) => {
    const card = findCard(board, positional[0]);
    const { comment, added } = appendCommentOnce(board, card, flags, text);
    const payload = { id: card.id, commentId: comment.id, author: comment.author ?? comment.source, comments: card.comments.length };
    return added ? payload : unchanged(payload);
  }, idempotencyKeyOf(flags));
  return { command: 'comment', file: backend.file, ...result };
}

async function cmdDone(backend, positional, flags) {
  const hasText = flags.text !== undefined && flags.text !== true && String(flags.text).trim() !== '';
  const result = await backend.mutate((board) => {
    const card = findCard(board, positional[0]);
    if (!Array.isArray(card.comments)) card.comments = [];
    const from = card.columnId;
    let comment = null;
    let added = false;
    if (hasText) {
      const out = appendCommentOnce(board, card, flags, String(flags.text));
      comment = out.comment;
      added = out.added;
    }
    const payload = {
      id: card.id,
      from,
      to: DONE_COLUMN,
      completedAt: card.completedAt,
      commentId: comment ? comment.id : null,
      comments: card.comments.length,
    };
    if (!added && from === DONE_COLUMN && card.completedAt) return unchanged(payload);
    card.columnId = DONE_COLUMN;
    if (!card.completedAt) card.completedAt = new Date().toISOString();
    payload.completedAt = card.completedAt;
    return payload;
  }, idempotencyKeyOf(flags));
  return withLeaseRelease({ command: 'done', file: backend.file, ...result }, result.id, result.to);
}

async function cmdNew(backend, flags) {
  const title = typeof flags.title === 'string' && flags.title.trim() ? flags.title.trim() : null;
  if (!title) throw new CliError('Нужен заголовок: --title "..."');
  const note = readNote(flags.note);
  const now = new Date().toISOString();
  const result = await backend.mutate((board) => {
    const card = {
      id: nextId(board.cards, 'k'),
      columnId: COLUMN_IDS[0],
      title,
      note,
      label: typeof flags.label === 'string' && flags.label.trim() ? flags.label.trim() : null,
      priority: typeof flags.priority === 'string' && flags.priority.trim() ? flags.priority.trim() : null,
      dueDate: null,
      createdAt: now,
      createdBy: authorOf(flags),
      comments: [],
      images: [],
      completedAt: null,
    };
    board.cards.push(card);
    return { id: card.id, columnId: card.columnId, title: card.title };
  }, idempotencyKeyOf(flags));
  return { command: 'new', file: backend.file, ...result };
}

/** Привести доску к схеме плагина: source только human|agent, id уникальны, поля валидны. */
async function cmdNormalize(backend) {
  const report = { comments: 0, source: 0, ids: 0, content: 0, createdAt: 0 };
  await backend.mutate((board) => {
    const seen = new Set();
    for (const card of board.cards) {
      if (!Array.isArray(card.comments)) continue;
      for (const c of card.comments) {
        if (!c || typeof c !== 'object') continue;
        report.comments++;
        if (typeof c.id !== 'string' || !c.id || seen.has(c.id)) {
          c.id = nextId([...seen].map((id) => ({ id })), 'm');
          report.ids++;
        }
        seen.add(c.id);
        if (!['human', 'agent'].includes(c.source)) {
          const old = String(c.source || '');
          if (old && !c.author) c.author = old;
          c.source = /^human|owner|владелец/i.test(old) ? 'human' : 'agent';
          report.source++;
        }
        if (typeof c.content !== 'string' || !c.content.trim()) {
          c.content = '(пустой комментарий)';
          report.content++;
        } else if (c.content.length > 2000) {
          c.content = c.content.slice(0, 2000);
          report.content++;
        }
        if (typeof c.createdAt !== 'string' || !c.createdAt) {
          c.createdAt = new Date().toISOString();
          report.createdAt++;
        }
      }
    }
    return report;
  });
  return { command: 'normalize', file: backend.file, ...report };
}

/** Обновить note карточки (например, после переноса файла задачи в tasks/done/). */
async function cmdNote(backend, positional, flags) {
  const raw = flags.note;
  if (raw === undefined || raw === true || String(raw).trim() === '') {
    throw new CliError('Нужен текст: --note "<новый note>" или --note @<файл>');
  }
  const note = readNote(raw);
  const result = await backend.mutate((board) => {
    const card = findCard(board, positional[0]);
    const before = String(card.note || '');
    const payload = { id: card.id, before: before.slice(0, 120), after: note.slice(0, 120) };
    if (before === note) return unchanged(payload);
    card.note = note;
    return payload;
  }, idempotencyKeyOf(flags));
  return { command: 'note', file: backend.file, ...result };
}

/** Выровнять Status файлов задач под колонки доски. Без --apply только показывает. */
async function cmdAlign(backend, flags) {
  const apply = flags.apply === true || flags.apply === 'true';
  const board = backend.readBoard();
  const byFile = new Map();
  for (const card of board.cards) {
    const m = (card.note || '').match(/tasks\/((?:done\/[0-9-]+\/)?[A-Za-z0-9_.-]+\.md)/);
    if (!m) continue;
    byFile.set(m[0], [...(byFile.get(m[0]) || []), card]);
  }
  const changes = [];
  let manual = 0;
  let generated = 0;
  let stale = 0;
  let skippedDone = 0;
  let pendingMove = 0;
  for (const [path, cards] of byFile) {
    if (cards.length > 1) continue; 
    if (/tasks\/done\//.test(path)) { skippedDone++; continue; } // история заморожена
    const want = (COLUMN_EXPECTED_STATUS[cards[0].columnId] || [])[0];
    if (!want || !fs.existsSync(path)) continue;
    const text = fs.readFileSync(path, 'utf8');
    const line = statusLineFromTaskText(text);
    if (!line) continue; // строку Status не выдумываем: файл задачи создаётся как раньше
    const cur = normalizeTaskStatus(line.replace(/^Status:\s*/, ''));
    const marked = isGeneratedStatusLine(line);
    if (marked) generated++; else manual++;
    if (cards[0].columnId === (board.completedColumnId || 'c4')) {
      // перенос файла в done/ - часть закрытия; DONE в tasks/ красит guard «не перенесён»
      pendingMove++;
      changes.push(`${cards[0].id}(c4) ${path}: перенеси файл в tasks/done/`);
      continue;
    }
    if (cur === want && marked) continue;
    if (marked && cur !== want) stale++;
    changes.push(`${cards[0].id}(${cards[0].columnId}) ${path}: ${cur || 'нет'}${marked ? ' (производный)' : ''} → ${want}${marked ? '' : ' + маркер'}`);
    if (apply) fs.writeFileSync(path, text.replace(/^Status:.*$/m, formatStatusLine(want)), 'utf8');
  }
  return {
    command: 'status', apply, changed: changes.length, changes,
    scanned: byFile.size, manual, generated, stale, skippedDone, pendingMove,
    sample: [...byFile.entries()].slice(0, 4).map(([p, cs]) => p + ' [' + cs.map((c) => c.id + ':' + c.columnId).join(',') + ']'),

  };
}

/** Дописать в note строку «Кратко: …» под путём файла задачи. */
async function cmdSummarize(backend, flags) {
  const apply = flags.apply === true || flags.apply === 'true';
  const plan = (board) => {
    const changes = [];
    for (const card of board.cards) {
      const m = (card.note || '').match(/tasks\/((?:done\/[0-9-]+\/)?[A-Za-z0-9_.-]+\.md)/);
      if (!m || !fs.existsSync(m[0])) continue;
      const summary = summaryOf2(fs.readFileSync(m[0], 'utf8'));
      if (!summary) continue;
      changes.push(`${card.id}: ${summary.slice(0, 100)}`);
      if (!apply) continue;
      const noteLines = String(card.note).split(/\r?\n/).filter((l) => !/^Кратко:/.test(l.trim()));
      while (noteLines.length && !noteLines[noteLines.length - 1].trim()) noteLines.pop();
      const idx = noteLines.findIndex((l) => l.includes(m[0]));
      if (idx >= 0) noteLines.splice(idx + 1, 0, '', 'Кратко: ' + summary);
      else noteLines.push('', 'Кратко: ' + summary);
      card.note = noteLines.join('\n');
    }
    return changes;
  };
  let changes;
  if (apply) changes = await backend.mutate(plan, idempotencyKeyOf(flags));
  else changes = plan(backend.readBoard());
  return { command: 'summarize', apply, changed: changes.length, changes };
}

/** Резюме задачи: раздел «## Цель», строка «Цель:/Тема:», содержательный заголовок, первый абзац. */
function summaryOf2(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim());
  const gi = lines.findIndex((l) => /^#+\s*(Цель|Что делаем|Задача|Суть)\b/i.test(l));
  if (gi >= 0) {
    const para = [];
    for (let i = gi + 1; i < lines.length && para.length < 3; i++) {
      const l = lines[i];
      if (!l) { if (para.length) break; continue; }
      if (/^#/.test(l)) break;
      para.push(l);
    }
    const out = para.join(' ');
    if (out) return out.slice(0, 400);
  }
  const KEY = /^\**\s*(Цель|Задача|Тема)\s*\**\s*:\s*/i;
  const ki = lines.findIndex((l) => KEY.test(l));
  if (ki >= 0) {
    const first = lines[ki].replace(KEY, '');
    const rest = [];
    for (let i = ki + 1; i < lines.length && rest.length < 2; i++) {
      const l = lines[i];
      if (!l || /^[A-ZА-Я][\w \-()/.]{0,24}:/.test(l) || /^#/.test(l)) break;
      rest.push(l);
    }
    const out = [first, ...rest].join(' ').trim();
    if (out) return out.slice(0, 400);
  }
  const title = (lines[0] || '').replace(/^#+\s*/, '').trim();
  if (title.length > 25 && !/^(задача|баг|пачка)\b/i.test(title)) return title.slice(0, 400);
  return lines
    .slice(0, 40)
    .filter((l) => l && !/^[A-ZА-Я][\w \-()/.]{0,24}:/.test(l) && !/^#/.test(l) && !/^[-*|]/.test(l) && l.length > 40)
    .slice(0, 2)
    .join(' ')
    .slice(0, 400);
}

/* ---------- импорт доски (k5280) ---------- */

/**
 * Сверка текущей доски с файлом импорта: что добавить (+), изменить (~), удалить (-).
 * У существующих карточек меняются только колонка и заголовок: файл импорта может быть
 * старым снимком, и полная замена молча стёрла бы свежие комментарии и note.
 * Порядок карточек сохраняется, новые встают в конец - план не врёт о перестановках.
 */
function diffBoards(current, desired) {
  const currentById = new Map(current.cards.map((card) => [card.id, card]));
  const desiredById = new Map(desired.cards.map((card) => [card.id, card]));
  const added = desired.cards.filter((card) => !currentById.has(card.id));
  const removed = current.cards.filter((card) => !desiredById.has(card.id));
  const changed = [];
  const kept = [];
  for (const card of current.cards) {
    const want = desiredById.get(card.id);
    if (!want) continue;
    const column = card.columnId === want.columnId ? null : { from: card.columnId, to: want.columnId };
    const title = String(card.title ?? '') === String(want.title ?? '')
      ? null
      : { from: card.title ?? '', to: want.title ?? '' };
    if (!column && !title) {
      kept.push(card);
      continue;
    }
    const next = { ...card, columnId: want.columnId, title: want.title };
    // Инвариант move: в Done карточка имеет completedAt, вне Done - не имеет.
    if (column) next.completedAt = want.columnId === DONE_COLUMN ? card.completedAt || new Date().toISOString() : null;
    changed.push({ id: card.id, column, title });
    kept.push(next);
  }
  return { cards: [...kept, ...added], added, changed, removed };
}

/** Мутатор записи импорта для обоих backend'ов: сверка и подмена карточек; без изменений - unchanged. */
function reconcileBoard(current, desired) {
  const diff = diffBoards(current, desired);
  if (!diff.added.length && !diff.changed.length && !diff.removed.length) return unchanged(diffPayload(diff));
  current.cards = diff.cards;
  return diffPayload(diff);
}

/** Числа плана одной строкой: «+N ~M -K». */
function diffSummary(diff) {
  return '+' + diff.added.length + ' ~' + diff.changed.length + ' -' + diff.removed.length;
}

/** План с именами: первая строка - числа, дальше по строке на каждое изменение. */
function diffText(diff) {
  const lines = [diffSummary(diff)];
  for (const card of diff.added) lines.push('+ ' + card.id + ' «' + (card.title ?? '') + '» (' + card.columnId + ')');
  for (const item of diff.changed) {
    const parts = [];
    if (item.column) parts.push('колонка ' + item.column.from + '→' + item.column.to);
    if (item.title) parts.push('заголовок «' + item.title.from + '» → «' + item.title.to + '»');
    lines.push('~ ' + item.id + ' ' + parts.join('; '));
  }
  for (const card of diff.removed) lines.push('- ' + card.id + ' «' + (card.title ?? '') + '» (' + card.columnId + ')');
  return lines.join('\n');
}

/** Итог сверки без карточек: его возвращает backend.writeBoard и показывает --apply. */
function diffPayload(diff) {
  return {
    summary: diffSummary(diff),
    counts: { added: diff.added.length, changed: diff.changed.length, removed: diff.removed.length },
    added: diff.added.map((card) => card.id),
    changed: diff.changed.map((item) => item.id),
    removed: diff.removed.map((card) => card.id),
  };
}

/** Применимость файла импорта к текущей доске: колонки и метки новых карточек должны быть объявлены. */
function assertImportable(current, desired) {
  const columns = new Set((current.columns || []).map((column) => column && column.id).filter(Boolean));
  const labels = new Set((current.labels || []).map((label) => label && label.name).filter(Boolean));
  const currentById = new Map(current.cards.map((card) => [card.id, card]));
  const problems = [];
  for (const card of desired.cards) {
    const existing = currentById.get(card.id);
    if (card.columnId && !columns.has(card.columnId) && existing?.columnId !== card.columnId) {
      problems.push(card.id + ': колонка ' + card.columnId + ' не объявлена на доске');
    }
    if (!existing && card.label && !labels.has(card.label)) {
      problems.push(card.id + ': метка ' + card.label + ' не объявлена на доске');
    }
  }
  if (problems.length) {
    throw new CliError('Файл импорта не подходит к текущей доске: ' + problems.slice(0, 5).join('; '));
  }
}

/**
 * import --file <json> [--apply]: план «+N ~M -K» с именами; без --apply ничего не пишет.
 * --apply - одна запись через backend.writeBoard под блокировкой доски; повтор идемпотентен:
 * после применения сверка даёт 0/0/0 и доска не меняется.
 */
async function cmdImport(backend, flags) {
  const apply = flags.apply === true || flags.apply === 'true';
  const source = path.resolve(process.cwd(), requiredFlag(flags, 'file', 'путь к JSON-файлу доски'));
  let desired;
  try {
    desired = JSON.parse(fs.readFileSync(source, 'utf8'));
  } catch (err) {
    throw new CliError('Файл импорта не читается как JSON (' + source + '): ' + describeError(err));
  }
  const problems = validate(desired);
  if (problems.length) {
    throw new CliError('Файл импорта не похож на доску (' + source + '): ' + problems.slice(0, 5).join('; '));
  }
  const current = backend.readBoard();
  assertImportable(current, desired);
  const plan = diffBoards(current, desired);
  const payload = {
    command: 'import',
    file: backend.file,
    source,
    apply,
    ...diffPayload(plan),
    text: diffText(plan),
    written: false,
  };
  if (!apply) return payload;
  const applied = await backend.writeBoard(desired, idempotencyKeyOf(flags));
  const written = applied.counts.added + applied.counts.changed + applied.counts.removed > 0;
  return { ...payload, written, applied };
}

/* ---------- релизы (k5260): данные только из store ---------- */

/** Релизы хранит store (§6.1): файловая доска их не знает - честный отказ лучше пустого списка. */
function releasesOf(backend) {
  if (!backend.releases) {
    throw new CliError(
      'Релизы есть только в store (' + STORE_RELATIVE_PATH + '): файловая доска их не хранит. '
        + 'Полная миграция: node scripts/migrate-to-store.mjs --apply',
    );
  }
  return backend.releases;
}

/** Строка списка: id, версия (name), статус, число карточек, даты создания и пуша. */
function releaseRow(releases, release) {
  return {
    id: release.id,
    name: release.name,
    status: release.status,
    blocked: release.blocked,
    cards: releases.cards(release.id).length,
    createdAt: release.createdAt,
    pushedAt: release.pushedAt ?? null,
  };
}

const RELEASE_HEADER = ['id', 'версия', 'статус', 'карточек', 'создан', 'отправлен'];

function formatReleases(rows) {
  const cells = (row) => [
    row.id,
    row.name,
    row.status + (row.blocked ? ' (blocked)' : ''),
    String(row.cards),
    row.createdAt ?? '-',
    row.pushedAt ?? '-',
  ];
  const lines = [RELEASE_HEADER, ...rows.map(cells)];
  const widths = RELEASE_HEADER.map((_, index) => Math.max(...lines.map((line) => line[index].length)));
  const fmt = (line) => line.map((value, index) => value.padEnd(widths[index])).join('  ').trimEnd();
  const header = fmt(RELEASE_HEADER);
  const body = rows.length
    ? rows.map((row) => fmt(cells(row)))
    : ['(релизов нет - создайте релиз в панели доски или инструментом release_create)'];
  return [header, '-'.repeat(header.length), ...body].join('\n');
}

function cmdReleaseList(backend, flags) {
  const releases = releasesOf(backend);
  const rows = releases.list().map((release) => releaseRow(releases, release));
  const payload = { command: 'release', action: 'list', file: backend.file, count: rows.length, releases: rows };
  return flags.json === true ? payload : { ...payload, text: formatReleases(rows) };
}

function formatReleaseShow(release, cards) {
  const lines = [
    'Релиз ' + release.id + ' «' + release.name + '» [' + release.status + (release.blocked ? ', blocked' : '') + ']',
    'Ветки: ' + release.sourceBranch + ' -> ' + release.releaseBranch + ' -> ' + release.targetBranch,
    'Создан: ' + (release.createdAt ?? '?') + ' · Отправлен: ' + (release.pushedAt ?? 'нет'),
    'Скоуп закреплён: ' + (release.scopeLockedAt ?? 'нет'),
    'ПР: ' + (release.prUrl ?? 'нет'),
    'Блокировка: ' + (release.blocked ? (release.blockReason ?? 'без причины') : 'нет'),
    'Карточки (' + cards.length + '):',
  ];
  if (!cards.length) lines.push('  (в релизе нет карточек)');
  for (const card of cards) lines.push('  ' + card.id + '  [' + card.columnId + '/' + card.columnTitle + ']  ' + card.title);
  return lines.join('\n');
}

function cmdReleaseShow(backend, positional, flags) {
  const releases = releasesOf(backend);
  const id = String(positional[0] === undefined ? '' : positional[0]).trim();
  if (!id) throw new CliError('Не указан id релиза. Пример: node scripts/kanban.mjs release show rel-1', 2);
  const release = releases.get(id);
  if (!release) throw new CliError('Релиз «' + id + '» не найден. Посмотрите id: node scripts/kanban.mjs release list', 2);
  const titles = new Map(backend.columns().map((column) => [column.id, column.title]));
  const cards = releases.cards(release.id).map((card) => ({
    id: card.id,
    columnId: card.columnId,
    columnTitle: titles.get(card.columnId) ?? card.columnId,
    title: card.title,
    priority: card.priority ?? null,
  }));
  const payload = { command: 'release', action: 'show', file: backend.file, release, count: cards.length, cards };
  return flags.json === true ? payload : { ...payload, text: formatReleaseShow(release, cards) };
}

function cmdRelease(backend, positional, flags) {
  const sub = positional[0];
  if (sub === 'list') return cmdReleaseList(backend, flags);
  if (sub === 'show') return cmdReleaseShow(backend, positional.slice(1), flags);
  throw new CliError('Неизвестная подкоманда release «' + (sub ?? '') + '». Допустимо: release list, release show <id>.', 2);
}

/* ---------- история карточки (k5284): лента событий store ---------- */

/** Длина payload в текстовой ленте: полный payload отдаёт --json. */
const HISTORY_PAYLOAD_LIMIT = 120;

function briefPayload(payload) {
  if (payload === null || payload === undefined) return '-';
  const text = JSON.stringify(payload);
  return text.length > HISTORY_PAYLOAD_LIMIT ? text.slice(0, HISTORY_PAYLOAD_LIMIT - 1) + '…' : text;
}

function formatHistory(cardId, events) {
  if (!events.length) return 'История карточки ' + cardId + ': событий нет.';
  const lines = ['История карточки ' + cardId + ' (' + events.length + '):'];
  for (const event of events) {
    lines.push('#' + event.id + '  ' + (event.ts ?? '?') + '  ' + event.kind + '  ' + (event.actor ?? '?')
      + '  ' + briefPayload(event.payload));
  }
  return lines.join('\n');
}

/** --limit: положительное целое; пустой флаг - отказ, а не размер по умолчанию. */
function historyLimit(flags) {
  if (flags.limit === undefined) return undefined;
  const raw = flags.limit === true ? '' : String(flags.limit).trim();
  if (!/^\d+$/.test(raw) || Number(raw) < 1) {
    throw new CliError('--limit: нужно целое число событий >= 1, получено «' + raw + '»', 2);
  }
  return Number(raw);
}

/**
 * События карточки из store: tail идёт от начала журнала по возрастанию id -
 * это хронология, а не «свежие первыми», как у list.
 */
function cmdHistory(backend, positional, flags) {
  if (!backend.events) {
    throw new CliError(
      'История событий есть только в store (' + STORE_RELATIVE_PATH + '): файловая доска событий не хранит. '
        + 'Полная миграция: node scripts/migrate-to-store.mjs --apply',
    );
  }
  const card = findCard(backend.readBoard(), positional[0], 2);
  const limit = historyLimit(flags);
  const { events } = backend.events.tail({ cardId: card.id, ...(limit === undefined ? {} : { limit }) });
  const payload = { command: 'history', file: backend.file, cardId: card.id, count: events.length, events };
  return flags.json === true ? payload : { ...payload, text: formatHistory(card.id, events) };
}

/* ---------- точка входа ---------- */

function usage() {
  return [
    'Использование: node scripts/kanban.mjs <команда> [аргументы]',
    '',
    '  list [--column c1|c2|c3|c4]              таблица id/колонка/заголовок',
    '  show <id>                                тикет: заголовок + note + все комментарии',
    '  export [--json] [--column <id|title>] [--out <file>]',
    '                                          доска в формате файла (--json pretty, --column карточки колонки, --out файл)',
    '  move <id> <c1|c2|c3|c4>                  переход по статусу',
    '  comment <id> --text "..." [--author X]   добавить комментарий',
    '  comment list --card <id> [--json]        комментарии карточки (--json - без текста)',
    '  comment delete --card <id> --comment <id> --confirm [--author X]',
    '                                          удалить комментарий (право: владелец - любой, оркестратор - агентский)',
    '  done <id> [--text "..."] [--author X]    комментарий + перенос в c4 + completedAt',
    '  note <id> --note "..." | --note @file     обновить note карточки (после переноса файла в done/)',
    '  status [--apply]                        Status файлов задач = колонка доски (--apply пишет; маркер «генерируется»)',
    '  align                                   алиас status (старое имя)',
    '  release list [--json]                   релизы из store: id/версия/статус/карточек/даты',
    '  release show <id> [--json]              релиз и его карточки с колонками',
    '  import --file <json> [--apply]          привести доску к файлу: план +N ~M -K (--apply пишет)',
    '  history <card> [--limit N] [--json]      события карточки из store по возрастанию id',
  '  normalize                                привести доску к схеме плагина (source human|agent, id, поля)',
  '  new --title "..." [--note @file] [--key K] создать тикет в c1, вывести id (--key — идемпотентный повтор)',
  '  verify                                   проверить доску: схема, потеря карточек против снимка, битые id',
  '  repair [--force]                         восстановить доску из .bak/.last-good, если она невалидна',
  ].join('\n');
}

/** Проверка доски: годится ли она, не потерялись ли карточки против прошлого снимка. */
function cmdVerify(backend) {
  // В store доска читается схемой самой БД: снимок .last-good и починка файла не нужны.
  if (backend.kind === 'store') {
    const board = backend.readBoard();
    return {
      command: 'verify',
      file: backend.file,
      valid: true,
      problems: [],
      cards: board.cards.length,
      loss: { ok: true, reason: 'store: доска в SQLite, транзакции вместо снимков файла', lost: [] },
    };
  }
  const cur = readBoardSafe();
  const loss = detectLoss();
  const result = {
    command: 'verify',
    file: boardPath(),
    valid: Boolean(cur.board),
    problems: cur.problems,
    cards: cur.board ? cur.board.cards.length : null,
    loss: { ok: loss.ok, reason: loss.reason, lost: loss.lost.slice(0, 20) },
  };
  if (!cur.board) throw new CliError('доска невалидна: ' + cur.problems.slice(0, 5).join('; ') + '\n  восстановить: node scripts/kanban.mjs repair');
  if (!loss.ok) throw new CliError('доска валидна, но подозрение на потерю: ' + loss.reason + '\n  снимок прошлой версии: ' + boardPath() + '.last-good');
  return result;
}

/** Восстановление: только если текущая доска невалидна (или явно --force). Испорченная копия сохраняется. */
function cmdRepair(backend, flags) {
  if (backend.kind === 'store') {
    return { command: 'repair', file: backend.file, repaired: false, reason: 'store: доска в SQLite — чинить нечего (восстановление из .dsh/backups, §6.6)' };
  }
  const force = flags.force === true;
  const cur = readBoardSafe();
  if (cur.board && !force) return { command: 'repair', repaired: false, reason: 'доска валидна — чинить нечего (--force перезапишет из копии)' };
  const r = repairBoard();
  return { command: 'repair', file: boardPath(), ...r };
}

/** k4576: команды, которые пишут доску - только для них предупреждаем о панели. */
const WRITE_COMMANDS = new Set(['new', 'move', 'comment', 'delete', 'done', 'note', 'normalize']);

/** Писала ли команда доску (status/summarize - только с --apply, repair - только при починке). */
function wroteBoard(result) {
  if (!result) return false;
  if (result.command === 'comment') return result.action !== 'list';
  if (WRITE_COMMANDS.has(result.command)) return true;
  if (result.command === 'status' || result.command === 'summarize') return result.apply === true;
  if (result.command === 'import') return result.written === true;
  if (result.command === 'repair') return result.repaired === true;
  return false;
}

async function dispatch(command, rest, backend) {
  const { positional, flags } = parseArgs(rest);
  switch (command) {
    case 'list':
      return cmdList(backend, flags);
    case 'show':
      return cmdShow(backend, positional);
    case 'export':
      return cmdExport(backend, flags);
    case 'normalize':
      return await cmdNormalize(backend);
    case 'note':
      return await cmdNote(backend, positional, flags);
    case 'status':
    case 'align':
      return await cmdAlign(backend, flags);
    case 'summarize':
      return await cmdSummarize(backend, flags);
    case 'move':
      return await cmdMove(backend, positional, flags);
    case 'comment':
      return await cmdComment(backend, positional, flags);
    case 'delete':
      return await cmdDelete(backend, positional, flags);
    case 'done':
      return await cmdDone(backend, positional, flags);
    case 'new':
      return await cmdNew(backend, flags);
    case 'release':
      return cmdRelease(backend, positional, flags);
    case 'import':
      return await cmdImport(backend, flags);
    case 'history':
      return cmdHistory(backend, positional, flags);
    case 'verify':
      return cmdVerify(backend);
    case 'repair':
      return cmdRepair(backend, flags);
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      process.stdout.write(usage() + '\n');
      return null;
    default:
      throw new CliError('Неизвестная команда «' + command + '».\n' + usage());
  }
}

/** Точка входа: бэкенд открывается один раз на команду и закрывается после неё. */
async function main(argv) {
  const [command, ...rest] = argv;
  if (command === undefined || command === 'help' || command === '--help' || command === '-h') {
    process.stdout.write(usage() + '\n');
    return null;
  }
  const backend = await createBackend();
  try {
    const result = await dispatch(command, rest, backend);
    // Предупреждение о панели - только для файловой доски: копию store панель не перетирает.
    if (wroteBoard(result) && backend.kind === 'file') warnPanelWriter();
    return result;
  } finally {
    backend.close();
  }
}

main(process.argv.slice(2))
  .then((result) => {
    if (result) process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    process.exitCode = 0;
  })
  .catch((err) => {
    const message = err instanceof CliError ? err.message : 'Непредвиденная ошибка: ' + (err && err.stack ? err.stack : String(err));
    process.stderr.write('ОШИБКА: ' + message + '\n');
    process.exitCode = err instanceof CliError ? err.exitCode : 1;
  });
