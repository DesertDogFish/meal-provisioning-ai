#!/usr/bin/env node
/**
 * kanban.mjs — CLI доски задач для субагентов.
 *
 * У главного агента (оркестратора) есть MCP-tool kanban_*, у субагентов его нет — они ходят сюда.
 * Доска: .dsh-kanban.json (schemaVersion 6), колонки c1..c4 = Todo / In Progress / Review / Done.
 * Без новых зависимостей, Node >= 22.
 *
 * Команды:
 *   list [--column c1|c2|c3|c4]                  таблица id / колонка / заголовок
 *   show <id>                                    тикет: заголовок + note + все комментарии
 *   move <id> <c1|c2|c3|c4>                      переход по статусу
 *   comment <id> --text "..." [--author ...]     добавить комментарий (автор: subagent:<имя>)
 *   done <id> [--text "..."] [--author ...]      комментарий (необязательно) + перенос в c4 + completedAt
 *   new --title "..." [--note @file | --note "..."] [--label L] [--priority high|medium|low]
 *                                                создать тикет в c1 и вывести его id
 *
 * Переменные окружения:
 *   KANBAN_BOARD_FILE — путь к доске (по умолчанию <корень репозитория>/.dsh-kanban.json).
 *
 * Вывод: JSON в stdout. Код 0 — успех, 1 — ошибка (текст на русском в stderr).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardPath, detectLoss, readBoardSafe, repairBoard } from './lib/board.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_BOARD_FILE = path.resolve(SCRIPT_DIR, '..', '.dsh-kanban.json');
const COLUMN_IDS = ['c1', 'c2', 'c3', 'c4'];
const DONE_COLUMN = 'c4';
const WRITE_RETRIES = 5;
const RETRY_DELAY_MIN_MS = 200;
const RETRY_DELAY_MAX_MS = 800;
const LOCK_TTL_MS = 10000;
const LOCK_WAIT_TRIES = 40;

class CliError extends Error {}

function boardFile() {
  const fromEnv = process.env.KANBAN_BOARD_FILE;
  return fromEnv ? path.resolve(fromEnv) : DEFAULT_BOARD_FILE;
}

/** Ошибки, которыми Windows сообщает «файл занят другим процессом»; лечатся повтором. */
const TRANSIENT_CODES = new Set(['EBUSY', 'EAGAIN', 'EACCES', 'EPERM', 'EMFILE', 'ENFILE', 'EIO']);

function isTransientFsError(err) {
  return Boolean(err && TRANSIENT_CODES.has(err.code));
}

/** Пауза между попытками: 200, 350, 500, 650, 800 мс. */
function retryDelayMs(attempt) {
  const step = (RETRY_DELAY_MAX_MS - RETRY_DELAY_MIN_MS) / (WRITE_RETRIES - 1);
  return Math.round(RETRY_DELAY_MIN_MS + step * Math.min(attempt, WRITE_RETRIES - 1));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sleepSync = (ms) => {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    /* короткие паузы 200–800 мс в синхронной секции */
  }
};

function describeError(err) {
  if (!err) return 'неизвестная ошибка';
  return (err.code ? err.code + ' ' : '') + (err.message || String(err));
}

function readBoardSync() {
  const file = boardFile();
  if (!fs.existsSync(file)) throw new CliError('Файл доски не найден: ' + file);
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    throw new CliError('Не удалось прочитать доску «' + file + '»: ' + describeError(err));
  }
  let board;
  try {
    board = JSON.parse(raw);
  } catch (err) {
    throw new CliError('Файл доски повреждён (невалидный JSON): ' + file + ' — ' + err.message);
  }
  if (!board || typeof board !== 'object' || !Array.isArray(board.cards)) {
    throw new CliError('Неожиданный формат доски (нет массива cards): ' + file);
  }
  return board;
}

/**
 * Атомарная запись: сначала tmp-файл рядом, потом rename поверх доски.
 * Ретраи на Windows: в момент записи файл может держать GUI/оркестратор (EIO/EBUSY/EPERM).
 */
function writeBoardSync(board) {
  const file = boardFile();
  const tmp = file + '.' + process.pid + '.' + Date.now() + '.tmp';
  const payload = JSON.stringify(board, null, 2) + '\n';
  let lastErr;
  for (let attempt = 0; attempt < WRITE_RETRIES; attempt++) {
    try {
      fs.writeFileSync(tmp, payload, 'utf8');
      fs.renameSync(tmp, file);
      return;
    } catch (err) {
      lastErr = err;
      try {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      } catch {
        /* tmp не создался — это не мешает следующей попытке */
      }
      if (!isTransientFsError(err) || attempt === WRITE_RETRIES - 1) break;
      sleepSync(retryDelayMs(attempt));
    }
  }
  throw new CliError(
    'Не удалось записать доску «' + file + '» после ' + WRITE_RETRIES + ' попыток: ' + describeError(lastErr) +
      '. Файл занят другим процессом (на Windows это бывает EIO/EBUSY) — повторите позже.',
  );
}

/**
 * Чтение-изменение-запись:
 *  - mutator синхронный => внутри процесса гонки между чтением и записью нет;
 *  - кросс-процессная сериализация — lock-каталог рядом с доской (с TTL на аварийный случай),
 *    поэтому параллельные CLI не затирают комментарии друг друга;
 *  - сама запись повторяется при EIO/EBUSY.
 */
async function mutateBoard(mutator) {
  const file = boardFile();
  const lockDir = file + '.cli-lock';
  let locked = false;
  for (let attempt = 0; attempt < LOCK_WAIT_TRIES && !locked; attempt++) {
    try {
      fs.mkdirSync(lockDir);
      locked = true;
    } catch (err) {
      if (err.code !== 'EEXIST') throw new CliError('Не удалось взять блокировку доски: ' + describeError(err));
      try {
        if (Date.now() - fs.statSync(lockDir).mtimeMs > LOCK_TTL_MS) {
          fs.rmSync(lockDir, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      await sleep(20 + attempt * 10);
    }
  }
  if (!locked) {
    throw new CliError(
      'Доска занята другим процессом дольше ожидаемого (' + lockDir + '). Повторите через пару секунд.',
    );
  }
  try {
    const board = readBoardSync();
    const result = mutator(board);
    writeBoardSync(board);
    return result;
  } finally {
    try {
      fs.rmSync(lockDir, { recursive: true, force: true });
    } catch {
      /* lock устареет по TTL */
    }
  }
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

function findCard(board, id) {
  const key = String(id === undefined || id === true ? '' : id).trim();
  if (!key) throw new CliError('Не указан id тикета. Пример: node scripts/kanban.mjs show k473');
  const card = board.cards.find((c) => c && c.id === key);
  if (!card) {
    throw new CliError('Тикет «' + key + '» не найден на доске. Посмотрите id: node scripts/kanban.mjs list');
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

/** id комментария уникален на ВСЕЙ доске (как у MCP-tool kanban_*). */
function makeComment(board, flags, text) {
  const existing = [];
  for (const card of board.cards) {
    for (const c of Array.isArray(card && card.comments) ? card.comments : []) existing.push(c);
  }
  // Плагин доски принимает source только 'human' | 'agent'; иначе доска считается испорченной
  // и открывается пустой (11.12.2026). Автора сохраняем отдельным полем.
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

function cmdList(flags) {
  const board = readBoardSync();
  const only = flags.column === undefined ? null : requireColumn(flags.column);
  const cards = only ? board.cards.filter((c) => c.columnId === only) : board.cards;
  return { command: 'list', file: boardFile(), ...formatTable(cards, board) };
}

function cmdShow(positional) {
  const board = readBoardSync();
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

async function cmdMove(positional) {
  const columnId = requireColumn(positional[1]);
  const result = await mutateBoard((board) => {
    const card = findCard(board, positional[0]);
    const from = card.columnId;
    card.columnId = columnId;
    if (columnId === DONE_COLUMN) {
      if (!card.completedAt) card.completedAt = new Date().toISOString();
    } else {
      card.completedAt = null;
    }
    return { id: card.id, from, to: columnId, title: card.title };
  });
  return { command: 'move', file: boardFile(), ...result };
}

async function cmdComment(positional, flags) {
  const text = textOf(flags, 'comment');
  const result = await mutateBoard((board) => {
    const card = findCard(board, positional[0]);
    if (!Array.isArray(card.comments)) card.comments = [];
    const comment = makeComment(board, flags, text);
    card.comments.push(comment);
    return { id: card.id, commentId: comment.id, author: comment.author ?? comment.source, comments: card.comments.length };
  });
  return { command: 'comment', file: boardFile(), ...result };
}

async function cmdDone(positional, flags) {
  const hasText = flags.text !== undefined && flags.text !== true && String(flags.text).trim() !== '';
  const result = await mutateBoard((board) => {
    const card = findCard(board, positional[0]);
    if (!Array.isArray(card.comments)) card.comments = [];
    let comment = null;
    if (hasText) {
      comment = makeComment(board, flags, String(flags.text));
      card.comments.push(comment);
    }
    const from = card.columnId;
    card.columnId = DONE_COLUMN;
    if (!card.completedAt) card.completedAt = new Date().toISOString();
    return {
      id: card.id,
      from,
      to: DONE_COLUMN,
      completedAt: card.completedAt,
      commentId: comment ? comment.id : null,
      comments: card.comments.length,
    };
  });
  return { command: 'done', file: boardFile(), ...result };
}

async function cmdNew(flags) {
  const title = typeof flags.title === 'string' && flags.title.trim() ? flags.title.trim() : null;
  if (!title) throw new CliError('Нужен заголовок: --title "..."');
  const note = readNote(flags.note);
  const now = new Date().toISOString();
  const result = await mutateBoard((board) => {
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
  });
  return { command: 'new', file: boardFile(), ...result };
}

/** Привести доску к схеме плагина: source только human|agent, id уникальны, поля валидны. */
async function cmdNormalize() {
  const report = { comments: 0, source: 0, ids: 0, content: 0, createdAt: 0 };
  await mutateBoard((board) => {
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
  return { command: 'normalize', file: boardFile(), ...report };
}

/** Обновить note карточки (например, после переноса файла задачи в tasks/done/). */
async function cmdNote(positional, flags) {
  const raw = flags.note;
  if (raw === undefined || raw === true || String(raw).trim() === '') {
    throw new CliError('Нужен текст: --note "<новый note>" или --note @<файл>');
  }
  const note = readNote(raw);
  const result = await mutateBoard((board) => {
    const card = findCard(board, positional[0]);
    const before = String(card.note || '');
    card.note = note;
    return { id: card.id, before: before.slice(0, 120), after: note.slice(0, 120) };
  });
  return { command: 'note', file: boardFile(), ...result };
}

/** Выровнять Status файлов задач под колонки доски. Без --apply только показывает. */
async function cmdAlign(flags) {
  const apply = flags.apply === true || flags.apply === 'true';
  const board = readBoardSync();
  const WANT = { c1: 'READY', c2: 'IN_PROGRESS', c3: 'REVIEW', c4: 'DONE' };
  const byFile = new Map();
  for (const card of board.cards) {
    const m = (card.note || '').match(/tasks\/((?:done\/[0-9-]+\/)?[A-Za-z0-9_.-]+\.md)/);
    if (!m) continue;
    byFile.set(m[0], [...(byFile.get(m[0]) || []), card]);
  }
  const changes = [];
  for (const [path, cards] of byFile) {
    if (cards.length > 1) continue; // пачка: один файл на несколько карточек
    const want = WANT[cards[0].columnId];
    if (!want || !fs.existsSync(path)) continue;
    const text = fs.readFileSync(path, 'utf8');
    const line = (text.match(/^Status:.*$/m) || [])[0];
    if (!line) continue;
    const cur = line.replace(/^Status:\s*/, '').toUpperCase().replace(/[^A-Z]+/g, '_').replace(/^_|_$/g, '');
    const curHead = cur.startsWith('IN_PROGRESS') ? 'IN_PROGRESS' : cur.startsWith('IN_REVIEW') || cur.startsWith('REVIEW') ? 'REVIEW' : cur.startsWith('DONE') ? 'DONE' : cur.startsWith('READY') ? 'READY' : cur;
    if (curHead === want) continue;
    changes.push(`${cards[0].id}(${cards[0].columnId}) ${path}: ${curHead || 'нет'} → ${want}`);
    if (apply) fs.writeFileSync(path, text.replace(/^Status:.*$/m, 'Status: ' + want), 'utf8');
  }
  return {
    command: 'align', apply, changed: changes.length, changes,
    scanned: byFile.size,
    sample: [...byFile.entries()].slice(0, 4).map(([p, cs]) => p + ' [' + cs.map((c) => c.id + ':' + c.columnId).join(',') + ']'),

  };
}

/** Резюме задачи из файла: строка «Цель:» или первый содержательный абзац. */
function summaryOf(text) {
  const lines = String(text).split(/\r?\n/);
  const KEY = /^\**\s*(Цель|Задача|Тема)\s*\**\s*:\s*/i;
  const LABEL = /^\**\s*[A-ZА-Я][\w \-()/.]{0,24}\s*\**\s*:/;
  const META = LABEL;
  const take = (i, first) => {
    const rest = [];
    for (let j = i + 1; j < lines.length && rest.length < 2; j++) {
      const l = lines[j].trim();
      if (!l || META.test(l) || /^#/.test(l)) break;
      rest.push(l);
    }
    return [first, ...rest].filter(Boolean).join(' ').trim();
  };
  const ki = lines.findIndex((l) => KEY.test(l.trim()));
  if (ki >= 0) {
    const out = take(ki, lines[ki].trim().replace(KEY, '')).trim();
    if (out) return out.slice(0, 400);
  }
  return lines
    .map((l) => l.trim())
    .slice(0, 40)
    .filter((l) => l && !META.test(l) && !/^#/.test(l) && !/^[-*|]/.test(l) && l.length > 40)
    .slice(0, 2)
    .join(' ')
    .slice(0, 400);
}

/** Дописать в note строку «Кратко: …» под путём файла задачи. */
async function cmdSummarize(flags) {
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
  if (apply) changes = await mutateBoard(plan);
  else changes = plan(readBoardSync());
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

/* ---------- точка входа ---------- */

function usage() {
  return [
    'Использование: node scripts/kanban.mjs <команда> [аргументы]',
    '',
    '  list [--column c1|c2|c3|c4]              таблица id/колонка/заголовок',
    '  show <id>                                тикет: заголовок + note + все комментарии',
    '  move <id> <c1|c2|c3|c4>                  переход по статусу',
    '  comment <id> --text "..." [--author X]   добавить комментарий',
    '  done <id> [--text "..."] [--author X]    комментарий + перенос в c4 + completedAt',
    '  note <id> --note "..." | --note @file     обновить note карточки (после переноса файла в done/)',
  '  normalize                                привести доску к схеме плагина (source human|agent, id, поля)',
  '  new --title "..." [--note @file]         создать тикет в c1, вывести id',
  '  verify                                   проверить доску: схема, потеря карточек против снимка, битые id',
  '  repair [--force]                         восстановить доску из .bak/.last-good, если она невалидна',
  ].join('\n');
}

/** Проверка доски: годится ли она, не потерялись ли карточки против прошлого снимка. */
function cmdVerify() {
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
function cmdRepair(flags) {
  const force = flags.force === true;
  const cur = readBoardSafe();
  if (cur.board && !force) return { command: 'repair', repaired: false, reason: 'доска валидна — чинить нечего (--force перезапишет из копии)' };
  const r = repairBoard();
  return { command: 'repair', file: boardPath(), ...r };
}

async function main(argv) {
  const [command, ...rest] = argv;
  const { positional, flags } = parseArgs(rest);
  switch (command) {
    case 'list':
      return cmdList(flags);
    case 'show':
      return cmdShow(positional);
    case 'normalize':
      return await cmdNormalize();
    case 'note':
      return await cmdNote(positional, flags);
    case 'align':
      return await cmdAlign(flags);
    case 'summarize':
      return await cmdSummarize(flags);
    case 'move':
      return await cmdMove(positional);
    case 'comment':
      return await cmdComment(positional, flags);
    case 'done':
      return await cmdDone(positional, flags);
    case 'new':
      return await cmdNew(flags);
    case 'verify':
      return cmdVerify();
    case 'repair':
      return cmdRepair(flags);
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

main(process.argv.slice(2))
  .then((result) => {
    if (result) process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    process.exitCode = 0;
  })
  .catch((err) => {
    const message = err instanceof CliError ? err.message : 'Непредвиденная ошибка: ' + (err && err.stack ? err.stack : String(err));
    process.stderr.write('ОШИБКА: ' + message + '\n');
    process.exitCode = 1;
  });
