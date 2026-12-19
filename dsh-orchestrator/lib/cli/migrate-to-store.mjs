#!/usr/bin/env node
/**
 * F: миграция доски и бэкфилл журналов в SQLite (k4847; эпик tasks/orchestrator-plugin-epic.md,
 * §18 срез F и Приложение M).
 *
 *   node scripts/migrate-to-store.mjs                 # dry-run (по умолчанию): план и сверка, без записи
 *   node scripts/migrate-to-store.mjs --apply         # импорт в .dsh/orchestrator.db + сверка N→N
 *   node scripts/migrate-to-store.mjs --json          # тот же отчёт машинным JSON
 *   node scripts/migrate-to-store.mjs --apply --db <файл> --board <файл> --metrics <файл> \
 *     --retro <файл> --process-config <файл> --root <каталог>
 *
 * Переносится (M.1-M.2):
 *   доска .dsh-kanban.json       → columns (c3467→triage … + сид 8 канонических), cards,
 *                                  card_comments, attachments (images[]);
 *                                  комментарии доски → events comment_added;
 *   tasks/metrics-raw.jsonl      → measurements (start + stage-записи + finish) и events
 *                                  started/stage; stage-start → событие stage с at (O.2),
 *                                  незавершённый этап остаётся в замере с sec null и open;
 *   tasks/retro-log.md + архивы  → events iteration_closed; totalMin из текста, иначе из
 *                                  metrics-log по карточке (одна строка на итерацию);
 *   tasks/metrics-log.md+архивы  → минуты итераций для iteration_closed;
 *   tasks/board-archive-*.json   → карточки, на которые ссылается живой ретро-журнал, но
 *                                  которых нет на доске (Done/Archive не теряются);
 *   scripts/process-config.json  → settings (pool.models, pool.branch, review.wipLimit,
 *                                  agents.maxSessionMinutes, release.*: блок release или
 *                                  значения из доки эпика §12.2/12.5/12.6), только ещё
 *                                  не заданные ключи;
 *   карточки Done/Archive        → releases (легаси-релиз месяца) и cards.release_id.
 *
 * Идемпотентность: каждый элемент пишется под command receipt
 * (migrate-to-store:<вид>:<id источника>), повтор ничего не дублирует.
 * Повтор импорта догоняет уже существующие карточки (k5754): columnId, title, priority,
 * dueAt, tags, status/done_at и release_id сверяются с доской и обновляются по diff;
 * отчёт считает updated/unchanged. История (комментарии, события, замеры) не переписывается.
 * --apply сначала снимает VACUUM INTO-копию БД в .dsh/backups/ (rollback §M.3).
 * Сверка источник→БД: карточки, комментарии, вложения, замеры, настройки; расхождение -
 * откат транзакции и exit 1.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { boardPath, readBoardSafe, SEMANTIC_COLUMN_IDS, semanticColumnId } from '../guard/lib/board.mjs';
import { parseRawRecords } from '../guard/lib/metrics-raw.mjs';
import { mainCheckoutRoot } from '../session-files.mjs';
import { STAGE_NAMES } from '../process/stages.mjs';
import { backupDatabase, nowIso, openDatabase, resolveDbPath } from '../store/db.mjs';
import { openStore } from '../store/index.mjs';
import { writeMigrationMarker } from '../store/settings.mjs';

/** Метка инструмента в command_receipts: по ней видно, что строка пришла из миграции. */
export const MIGRATION_TOOL = 'migrate-to-store';
/** rules_version исторических событий: правила того времени неизвестны, метка честная. */
export const RULES_VERSION = 'pre-cutover';
/** Заголовки канонических колонок (§6.2): у доски их пять, недостающие три - сид. */
export const COLUMN_TITLES = Object.freeze({
  triage: 'Triage', todo: 'Todo', in_progress: 'In Progress', review: 'Review',
  testing: 'Testing', pre_release: 'Pre-release', done: 'Done', archive: 'Archive',
});
const DONE_COLUMNS = new Set(['done', 'archive']);
const PRIORITY_BY_BOARD = Object.freeze({ high: 'P0', medium: 'P1', low: 'P2' });
const DEFAULT_PRIORITY = 'P2';
const MIME_BY_EXT = Object.freeze({
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
});
const USAGE = [
  'использование: node scripts/migrate-to-store.mjs [--dry-run|--apply] [--json] [--no-archive]',
  '  [--db <файл>] [--board <файл>] [--metrics <файл>] [--metrics-log <файл>] [--retro <файл>]',
  '  [--process-config <файл>] [--board-archive <файл>] [--root <каталог>]',
].join('\n');

// --- чистые преобразования источника в форму store -------------------------

/** Приоритет доски (high|medium|low) → P0..P2; пусто и незнакомое - P2 (M.1). */
export function mapPriority(value) {
  return PRIORITY_BY_BOARD[value] ?? DEFAULT_PRIORITY;
}

// Legacy-импорт доски - единственное место, где note ещё разбирается: он ПЕРЕНОСИТ старую
// прозу в поля complexity/estimateMinutes (k5928), а рантайм оценку из note больше не читает.

/** C из note карточки «Оценка: C3 · 30 мин»; нет отметки - null. */
export function complexityFromNote(note) {
  const match = /Оценка:\s*C([1-5])\b/.exec(String(note ?? ''));
  return match ? Number(match[1]) : null;
}

/** Минуты из той же note-строки; дробные округляются до целого (колонка estimate_min - целая). */
export function estimateMinutesFromNote(note) {
  const match = /Оценка:\s*C[1-5]\s*·\s*(\d+(?:[.,]\d+)?)\s*мин/.exec(String(note ?? ''));
  const minutes = match ? Math.round(Number(match[1].replace(',', '.'))) : null;
  return minutes !== null && minutes > 0 ? minutes : null;
}

/** Родитель из note «Родитель: k2928 (tasks/…)»; нет строки - null. */
export function parentFromNote(note) {
  const match = /Родитель:\s*(k\d+)/.exec(String(note ?? ''));
  return match ? match[1] : null;
}

/** Путь файла задачи из note: legacy_source карточки (M.1). */
export function taskFileFromNote(note) {
  const match = /(tasks\/[A-Za-z0-9_./-]+\.md)/.exec(String(note ?? ''));
  return match ? match[1] : null;
}

/** Обязательный комментарий: в старой доске флага не было, признак - слово «обязательный» (M.1). */
export function requiresAck(text) {
  return /обязательн/i.test(String(text ?? ''));
}

/** Тип карточки: своего поля у доски нет; метка bug - единственный сигнал, остальное feat. */
export function typeFromLabel(label) {
  return label === 'bug' ? 'bug' : 'feat';
}

/** Поля карточки в diff-отчёте догона доски (k5754): ключ счётчика → подпись в отчёте. */
export const CARD_SYNC_FIELD_LABELS = Object.freeze({
  column: 'колонка', title: 'заголовок', label: 'метка', priority: 'приоритет',
  dueDate: 'срок', status: 'статус', release: 'релиз',
});

const emptyCardFieldCounters = () => Object.fromEntries(Object.keys(CARD_SYNC_FIELD_LABELS).map((field) => [field, 0]));

const sameValue = (left, right) => JSON.stringify(left ?? null) === JSON.stringify(right ?? null);

/**
 * Diff существующей карточки store с планом доски (k5754): patch для cards.update и имена
 * изменённых полей. Догоняются только поля, у которых доска - источник: колонка, заголовок,
 * приоритет, срок, метка (tags; type - её производное), статус/done_at (производные колонки)
 * и release_id из плана релизов. Прочие поля и история карточки не перетираются.
 */
export function cardSyncPatch(input, current) {
  if (!input || !current) return { patch: {}, fields: [] };
  const patch = {};
  const fields = [];
  const set = (field, key, next) => {
    if (sameValue(current[key], next)) return;
    patch[key] = next;
    fields.push(field);
  };
  set('column', 'columnId', input.columnId);
  set('title', 'title', input.title);
  set('priority', 'priority', input.priority);
  set('dueDate', 'dueAt', input.dueAt ?? null);
  if (!sameValue(current.tags, input.tags ?? [])) {
    patch.tags = input.tags ?? [];
    fields.push('label');
    if (current.type !== input.type) patch.type = input.type;
  }
  // status - производное колонки: done для Done/Archive, waiting для остальных. Боковой
  // статус (running/blocked/…) миграция не перетирает: его ставит workflow, не доска.
  const done = DONE_COLUMNS.has(input.columnId);
  const derivedStatus = done ? 'done' : 'waiting';
  if (done || current.status === 'done' || current.status === 'waiting') {
    set('status', 'status', derivedStatus);
  }
  const doneAt = done ? (input.doneAt ?? current.doneAt ?? null) : null;
  if (!sameValue(current.doneAt, doneAt)) {
    patch.doneAt = doneAt;
    if (!fields.includes('status')) fields.push('status');
  }
  // release_id из плана релизов: догоняем привязку, но снятую не стираем (история карточки).
  if (input.releaseId && !sameValue(current.releaseId, input.releaseId)) {
    patch.releaseId = input.releaseId;
    fields.push('release');
  }
  return { patch, fields };
}

/** Сводка догона по плану: updated/unchanged и сколько раз менялось каждое поле. */
export function diffCards(cards, getCard) {
  const summary = { updated: 0, unchanged: 0, fields: emptyCardFieldCounters() };
  for (const card of cards) {
    const current = getCard(card.input.id);
    if (!current) continue;
    const { fields } = cardSyncPatch(card.input, current);
    if (!fields.length) { summary.unchanged += 1; continue; }
    summary.updated += 1;
    for (const field of fields) summary.fields[field] += 1;
  }
  return summary;
}

function mimeOfName(name) {
  return MIME_BY_EXT[path.extname(String(name ?? '')).toLowerCase()] ?? null;
}

function positiveInt(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function asText(value) {
  return typeof value === 'string' && value.trim() ? value : '';
}

/**
 * Родитель раньше ребёнка: cards.parent_id - внешний ключ, и порядок доски не гарантирует,
 * что родитель вставлен первым. Цикл родителей ломается снятием parent_id (SQLite бы его отверг).
 */
export function orderParentsFirst(cards) {
  const byId = new Map(cards.map((card) => [card.input.id, card]));
  const placed = new Set();
  const visiting = new Set();
  const out = [];
  const conflicts = [];
  const place = (card) => {
    if (placed.has(card.input.id)) return true;
    if (visiting.has(card.input.id)) return false;
    visiting.add(card.input.id);
    const parent = card.input.parentId ? byId.get(card.input.parentId) : null;
    const parentPlaced = !parent || place(parent);
    visiting.delete(card.input.id);
    if (!parentPlaced) return false;
    placed.add(card.input.id);
    out.push(card);
    return true;
  };
  for (const card of cards) {
    if (place(card)) continue;
    conflicts.push(card.input.id);
    card.input.parentId = null;
    card.input.orderNo = null;
    placed.add(card.input.id);
    out.push(card);
  }
  return { cards: out, conflicts };
}

// --- план: доска ----------------------------------------------------------

/**
 * План переноса доски: колонки, карточки, комментарии, вложения. Чистая функция -
 * файловые проверки вложений делает runMigration, здесь только пути.
 */
export function planBoard(board, { boardFile = '' } = {}) {
  const problems = [];
  const warnings = [];
  const stats = { boardColumns: 0, mappedColumns: 0, unmappedColumns: [], cards: 0, comments: 0, attachments: 0 };
  if (!board || typeof board !== 'object' || !Array.isArray(board.cards)) {
    return { columns: [], cards: [], comments: [], attachments: [], problems: ['доска не читается: нет массива cards'], warnings, stats };
  }
  const boardDir = boardFile ? path.dirname(path.resolve(boardFile)) : process.cwd();
  const rawColumns = Array.isArray(board.columns) ? board.columns : [];
  stats.boardColumns = rawColumns.length;
  const titleBySemantic = new Map();
  for (const column of rawColumns) {
    const id = String(column?.id);
    const semantic = semanticColumnId(id);
    if (!semantic) {
      stats.unmappedColumns.push(id);
      warnings.push('колонка доски ' + id + ' не имеет семантического id - карточки из неё не переносятся (словарь: scripts/lib/board.mjs)');
      continue;
    }
    titleBySemantic.set(semantic, asText(column?.title) || COLUMN_TITLES[semantic]);
  }
  stats.mappedColumns = titleBySemantic.size;
  const columns = SEMANTIC_COLUMN_IDS.map((id, position) => ({
    key: 'board:column:' + id,
    id,
    title: titleBySemantic.get(id) ?? COLUMN_TITLES[id],
    position,
    wipLimit: null,
    fromBoard: titleBySemantic.has(id),
  }));

  const rawCards = board.cards.filter((card) => card && typeof card === 'object');
  if (rawCards.length !== board.cards.length) problems.push('доска: ' + (board.cards.length - rawCards.length) + ' карточек не объекты');
  const ids = new Set();
  for (const card of rawCards) {
    const id = asText(card.id);
    if (!id) problems.push('доска: карточка без id');
    else if (ids.has(id)) problems.push('доска: дубль id ' + id);
    else ids.add(id);
  }

  // Колонка - только по семантике: неизвестный id не угадывается и не уводит карточки в triage.
  const columnOf = (card) => semanticColumnId(card.columnId);
  const unmappedCardColumns = new Map();
  const cards = [];
  const comments = [];
  const attachments = [];
  const parentOf = new Map();
  for (const card of rawCards) {
    if (!asText(card.id)) continue;
    if (!columnOf(card)) {
      unmappedCardColumns.set(String(card.columnId), (unmappedCardColumns.get(String(card.columnId)) ?? 0) + 1);
    }
    const parent = parentFromNote(card.note);
    if (parent && !ids.has(parent)) {
      warnings.push('карточка ' + card.id + ': родитель ' + parent + ' не на доске - parent_id null');
      parentOf.set(card.id, null);
    } else {
      parentOf.set(card.id, parent);
    }
  }
  const orderByParent = new Map();
  for (const card of rawCards) {
    const id = asText(card.id);
    if (!id) continue;
    const column = columnOf(card);
    const createdAt = asText(card.createdAt);
    if (!createdAt) problems.push('карточка ' + id + ': нет createdAt');
    const parent = parentOf.get(id) ?? null;
    let orderNo = null;
    if (parent) {
      const next = (orderByParent.get(parent) ?? 0) + 1;
      orderByParent.set(parent, next);
      orderNo = next;
    }
    const label = asText(card.label) || null;
    const images = Array.isArray(card.images) ? card.images : [];
    cards.push({
      key: 'board:card:' + id,
      input: {
        id,
        columnId: column,
        title: asText(card.title) || id,
        type: typeFromLabel(label),
        priority: mapPriority(card.priority),
        status: DONE_COLUMNS.has(column) ? 'done' : 'waiting',
        // Поля карточки главнее note: note-строка - только legacy-источник для карточек без полей.
        complexity: positiveInt(card.complexity) ?? complexityFromNote(card.note),
        estimateMin: positiveInt(card.estimateMinutes ?? card.estimateMin) ?? estimateMinutesFromNote(card.note),
        note: String(card.note ?? ''),
        parentId: parent,
        orderNo,
        tags: label ? [label] : [],
        dueAt: asText(card.dueDate) || null,
        createdAt,
        doneAt: asText(card.completedAt) || null,
        legacySource: taskFileFromNote(card.note),
      },
      images: images.length,
    });
    const seenCommentIds = new Set();
    (Array.isArray(card.comments) ? card.comments : []).forEach((comment, index) => {
      const baseId = asText(comment?.id) || id + '-comment-' + (index + 1);
      const commentId = seenCommentIds.has(baseId) ? baseId + '~' + id : baseId;
      if (seenCommentIds.has(baseId)) warnings.push('карточка ' + id + ': дубль id комментария ' + baseId + ' - переименован в ' + commentId);
      seenCommentIds.add(baseId);
      const text = String(comment?.content ?? comment?.text ?? '');
      if (!text.trim()) problems.push('карточка ' + id + ': комментарий ' + commentId + ' пуст');
      const createdAtComment = asText(comment?.createdAt);
      if (!createdAtComment) problems.push('карточка ' + id + ': у комментария ' + commentId + ' нет createdAt');
      const source = comment?.source === 'human' ? 'human' : 'agent';
      comments.push({
        key: 'board:comment:' + commentId,
        input: {
          id: commentId,
          cardId: id,
          author: asText(comment?.author) || (source === 'human' ? 'owner' : 'agent'),
          source,
          text,
          requiresAck: requiresAck(text),
          createdAt: createdAtComment,
        },
      });
    });
    images.forEach((image, index) => {
      const relative = asText(image?.path);
      const name = path.basename(relative);
      const mime = mimeOfName(name);
      if (!relative) {
        problems.push('карточка ' + id + ': у изображения #' + (index + 1) + ' нет path');
        return;
      }
      if (!mime) {
        problems.push('карточка ' + id + ': изображение ' + name + ' - mime не png/jpeg/webp/gif (§6.5)');
        return;
      }
      attachments.push({
        key: 'board:attachment:' + id + ':' + (asText(image?.attachmentId) || name) + ':' + index,
        input: { cardId: id, name, mime, sourcePath: path.resolve(boardDir, relative), addedAt: createdAt || nowIso() },
      });
    });
  }
  for (const [column, count] of unmappedCardColumns) {
    problems.push('колонка доски ' + column + ' не имеет семантического id (карточек: ' + count + ') - перенос остановлен, чтобы не отправить их в triage (опиши колонку в scripts/lib/board.mjs)');
  }
  const ordered = orderParentsFirst(cards);
  if (ordered.conflicts.length) {
    warnings.push('цикл родителей: ' + ordered.conflicts.join(', ') + ' - parent_id снят');
  }
  cards.length = 0;
  cards.push(...ordered.cards);
  stats.cards = cards.length;
  stats.comments = comments.length;
  stats.attachments = attachments.length;
  return { columns, cards, comments, attachments, problems, warnings, stats };
}

// --- план: metrics-raw ----------------------------------------------------

/**
 * metrics-raw.jsonl → замеры и события. Замер - start-запись; stage-записи привязываются к
 * последнему start своего агента (та же привязка, что в scripts/lib/metrics-raw.mjs), finish
 * закрывает замер по agent+start_ts. kind finish в реестре O.2 отсутствует - он живёт
 * в finish_ts замера, а не отдельным событием.
 */
export function planMetrics(records, { knownCardIds = new Set() } = {}) {
  const measurements = [];
  const events = [];
  const problems = [];
  const warnings = [];
  const stats = {
    starts: 0, stages: 0, stagesWithoutStart: 0, stageStarts: 0, stageStartsOpen: 0,
    finishes: 0, finishOnly: 0, orphans: 0, unknownKinds: 0,
  };
  const openByAgent = new Map();
  // stage-start ждёт своё завершение по start_ts: незакрытый этап не теряется, а помечается open.
  const pendingStageStarts = new Map();
  const occurrences = new Map();
  const eventKey = (kind, ts, agent, stage = '') => {
    const base = kind + ':' + ts + ':' + agent + ':' + stage;
    const n = (occurrences.get(base) ?? 0) + 1;
    occurrences.set(base, n);
    return 'metrics:event:' + base + ':' + n;
  };
  const orphanCards = new Set();
  const cardOf = (card) => {
    const id = asText(card);
    if (!id) return null;
    if (knownCardIds.has(id)) return id;
    stats.orphans += 1;
    orphanCards.add(id);
    return null;
  };
  for (const record of records) {
    if (!record || typeof record !== 'object') { warnings.push('metrics-raw: строка не объект - пропущена'); continue; }
    const ts = asText(record.ts);
    if (!ts || !Number.isFinite(Date.parse(ts))) { warnings.push('metrics-raw: запись ' + String(record.kind) + ' без валидного ts - пропущена'); continue; }
    const agent = asText(record.agent);
    const model = asText(record.model) || null;
    if (record.kind === 'start') {
      stats.starts += 1;
      const cardId = cardOf(record.card);
      const measurement = {
        key: 'metrics:start:' + agent + ':' + ts,
        input: {
          cardId, agent: agent || null, model, startTs: ts, finishTs: null,
          estimateMin: positiveInt(record.estimate_min), complexity: record.complexity ?? null,
          stages: [], stagesSource: 'agent',
        },
      };
      measurements.push(measurement);
      openByAgent.set(agent, { measurement, cardId });
      events.push({
        key: eventKey('started', ts, agent),
        input: {
          kind: 'started', ts, cardId, agent: agent || null, model, actor: 'agent', rulesVersion: RULES_VERSION,
          payload: {
            agent: agent || null, role: asText(record.role) || null, brief: asText(record.brief) || null,
            estimateMin: positiveInt(record.estimate_min), complexity: record.complexity ?? null,
            modes: Array.isArray(record.modes) ? record.modes : [],
          },
        },
      });
    } else if (record.kind === 'stage-start') {
      stats.stageStarts += 1;
      const name = asText(record.name);
      if (!name) { warnings.push('metrics-raw: stage-start без имени этапа - пропущен'); continue; }
      const owner = openByAgent.get(agent);
      const pending = pendingStageStarts.get(agent) ?? [];
      pending.push({ name, ts, mode: record.mode ?? null, matched: false });
      pendingStageStarts.set(agent, pending);
      // O.2: у stage есть необязательный at (ISO) - это маркер старта от хука, sec пишет завершение.
      events.push({
        key: eventKey('stage', ts, agent, name + ':start'),
        input: {
          kind: 'stage', ts, cardId: owner?.cardId ?? null, agent: agent || null, model: null, actor: 'agent', rulesVersion: RULES_VERSION,
          payload: { stage: name, at: ts, ...(record.mode !== undefined ? { mode: record.mode } : {}) },
        },
      });
    } else if (record.kind === 'stage') {
      stats.stages += 1;
      const name = asText(record.name);
      const sec = Number(record.sec);
      if (!Number.isFinite(sec) || sec <= 0) { warnings.push('metrics-raw: stage ' + name + ' без секунд > 0 - пропущен'); continue; }
      const owner = openByAgent.get(agent);
      if (!owner) { stats.stagesWithoutStart += 1; warnings.push('metrics-raw: stage ' + name + ' агента ' + agent + ' без start - пропущен'); continue; }
      const stageEntry = { name, sec, ts, mode: record.mode ?? null };
      const startTs = asText(record.start_ts);
      if (startTs) {
        const paired = (pendingStageStarts.get(agent) ?? []).find((item) => !item.matched && item.name === name && item.ts === startTs);
        if (paired) { paired.matched = true; stageEntry.startedAt = startTs; }
      }
      owner.measurement.input.stages.push(stageEntry);
      if (!STAGE_NAMES.includes(name)) { warnings.push('metrics-raw: stage «' + name + '» не из реестра этапов - в events не пишется'); continue; }
      events.push({
        key: eventKey('stage', ts, agent, name),
        input: {
          kind: 'stage', ts, cardId: owner.cardId, agent: agent || null, model: null, actor: 'agent', rulesVersion: RULES_VERSION,
          payload: { stage: name, sec, ...(record.mode !== undefined ? { mode: record.mode } : {}) },
        },
      });
    } else if (record.kind === 'finish') {
      stats.finishes += 1;
      const startTs = asText(record.start_ts);
      const match = measurements.find((m) => (m.input.agent ?? '') === agent && m.input.startTs === startTs);
      if (match) {
        match.input.finishTs = ts;
        if (!match.input.model && model) match.input.model = model;
      } else {
        stats.finishOnly += 1;
        measurements.push({
          key: 'metrics:finish:' + agent + ':' + (startTs || ts),
          input: {
            cardId: cardOf(record.card), agent: agent || null, model, startTs: startTs || ts, finishTs: ts,
            estimateMin: null, complexity: null, stages: [], stagesSource: 'agent',
          },
        });
        warnings.push('metrics-raw: finish без start (' + agent + ', ' + (startTs || ts) + ') - создан замер только с финишем');
      }
    } else {
      stats.unknownKinds += 1;
      warnings.push('metrics-raw: kind «' + String(record.kind) + '» не переносится (нет в плане M.2)');
    }
  }
  for (const [agent, list] of pendingStageStarts) {
    for (const pending of list) {
      if (pending.matched) continue;
      stats.stageStartsOpen += 1;
      const owner = openByAgent.get(agent);
      if (owner) {
        // Не выдумываем секунды: открытый этап остаётся в замере с sec null и флагом open.
        owner.measurement.input.stages.push({ name: pending.name, sec: null, ts: pending.ts, mode: pending.mode, open: true });
        warnings.push('metrics-raw: stage-start ' + pending.name + ' агента ' + agent + ' без завершения - этап открыт (sec null)');
      } else {
        warnings.push('metrics-raw: stage-start ' + pending.name + ' агента ' + agent + ' без start-замера - только событие');
      }
    }
  }
  if (orphanCards.size) {
    warnings.push('metrics-raw: карточек нет на доске (' + orphanCards.size + ') - card_id null: ' + [...orphanCards].slice(0, 8).join(', ') + (orphanCards.size > 8 ? ' …' : ''));
  }
  return { measurements, events, problems, warnings, stats };
}

// --- план: retro-log ------------------------------------------------------

/** Записи журнала ретро: «## Итерация N · k####», «Снято: ISO», итог минут если он есть в тексте. */
export function parseRetroLog(text) {
  const entries = [];
  for (const part of String(text ?? '').split(/^## /m).slice(1)) {
    const head = (part.split(/\r?\n/)[0] ?? '').trim();
    const match = /^Итерация\s+(\d+)\s*·\s*(\S+)/.exec(head);
    if (!match) continue;
    const ts = /^Снято:\s*(\S+)/m.exec(part)?.[1] ?? '';
    const total = /итого\s+(\d+(?:[.,]\d+)?)/i.exec(part);
    entries.push({
      iteration: Number(match[1]),
      card: match[2],
      ts,
      totalMin: total ? Number(total[1].replace(',', '.')) : null,
      text: part.trim(),
    });
  }
  return entries;
}

/** Строки metrics-log: «| дата | k#### | минуты | …» - одна строка на итерацию (её и берём в totalMin). */
export function parseMetricsLog(text) {
  const rows = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const cells = line.split('|').map((cell) => cell.trim());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cells[1] ?? '')) continue;
    const minutes = Number(String(cells[3] ?? '').replace(',', '.'));
    rows.push({ date: cells[1], card: cells[2] ?? '', minutes: Number.isFinite(minutes) ? minutes : null });
  }
  return rows;
}

/** card → строки минут; одинаковые строки из пересекающихся архивов считаются один раз. */
export function minutesByCard(rows) {
  const seen = new Set();
  const map = new Map();
  for (const row of rows) {
    if (!row.card || !Number.isFinite(row.minutes)) continue;
    const key = row.card + ':' + row.date + ':' + row.minutes;
    if (seen.has(key)) continue;
    seen.add(key);
    const list = map.get(row.card) ?? [];
    list.push(row);
    map.set(row.card, list);
  }
  return map;
}

/**
 * retro-log → события iteration_closed (агрегат итерации, без stage - M.2).
 * totalMin: из текста ретро, а если его там нет - из metrics-log по карточке (одна строка
 * на итерацию). У записи без «Снято» время берётся из даты строки метрик и помечается
 * tsSource - время источника, а не выдуманное. Нечего взять - запись пропускается с warned.
 */
export function planRetro(input, { knownCardIds = new Set(), minutes = new Map() } = {}) {
  const entries = typeof input === 'string' ? parseRetroLog(input) : input;
  const events = [];
  const problems = [];
  const warnings = [];
  const orphanCards = new Set();
  const stats = { entries: entries.length, textTotal: 0, metricsTotal: 0, missingTotal: 0, missingCard: 0, noTs: 0 };
  const occurrences = new Map();
  for (const entry of entries) {
    const occurrenceKey = entry.iteration + ':' + entry.card;
    const occurrence = (occurrences.get(occurrenceKey) ?? 0) + 1;
    occurrences.set(occurrenceKey, occurrence);
    const rows = minutes.get(entry.card) ?? [];
    let totalMin = entry.totalMin;
    let minutesSource = totalMin === null ? null : 'retro';
    if (totalMin === null && rows.length) {
      const unique = [...new Set(rows.map((row) => row.minutes))];
      let chosen = unique.length === 1 ? unique[0] : null;
      if (chosen === null && entry.ts && Number.isFinite(Date.parse(entry.ts))) {
        const sameDay = rows.filter((row) => row.date === entry.ts.slice(0, 10));
        if (sameDay.length === 1) chosen = sameDay[0].minutes;
      }
      if (chosen !== null) { totalMin = chosen; minutesSource = 'metrics-log'; }
    }
    if (minutesSource === 'retro') stats.textTotal += 1;
    else if (minutesSource === 'metrics-log') stats.metricsTotal += 1;
    else stats.missingTotal += 1;
    let ts = entry.ts;
    let tsSource = 'retro';
    if (!ts || !Number.isFinite(Date.parse(ts))) {
      const dated = rows.find((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date));
      if (dated) { ts = dated.date + 'T00:00:00.000Z'; tsSource = 'metrics-log'; }
    }
    if (!ts || !Number.isFinite(Date.parse(ts))) {
      // Сводка в конце: по одной строке на каждую старую запись отчёт бы утопил.
      stats.noTs += 1;
      continue;
    }
    const cardId = knownCardIds.has(entry.card) ? entry.card : null;
    if (!cardId) { orphanCards.add(entry.card); stats.missingCard += 1; }
    events.push({
      // Позиция в журнале: у старых итераций есть дубли номеров, ключ не должен схлопнуть их в один.
      key: 'retro:' + entry.iteration + ':' + entry.card + ':' + occurrence,
      input: {
        kind: 'iteration_closed', ts, cardId, agent: null, model: null, actor: 'system',
        rulesVersion: RULES_VERSION,
        payload: {
          totalMin, iteration: entry.iteration, card: entry.card,
          ...(minutesSource ? { minutesSource } : {}),
          ...(tsSource !== 'retro' ? { tsSource } : {}),
          ...(cardId ? {} : { cardMissing: true }),
        },
      },
    });
  }
  if (orphanCards.size) {
    warnings.push('ретро: карточек нет на доске (' + orphanCards.size + ') - card_id null: ' + [...orphanCards].slice(0, 8).join(', ') + (orphanCards.size > 8 ? ' …' : ''));
  }
  if (stats.missingTotal) {
    warnings.push('ретро: у ' + stats.missingTotal + ' из ' + entries.length + ' итераций нет ни итога в тексте, ни однозначной строки metrics-log - totalMin null');
  }
  if (stats.noTs) {
    warnings.push('ретро: ' + stats.noTs + ' записей без времени источника не перенесены');
  }
  return { entries: entries.length, events, problems, warnings, stats };
}

// --- план: настройки ------------------------------------------------------

function poolModels(models) {
  if (!Array.isArray(models)) return undefined;
  return models.map((entry) => {
    const out = {};
    if (typeof entry?.model === 'string') out.model = entry.model;
    if (Number.isInteger(entry?.count)) out.count = entry.count;
    if (Number.isInteger(entry?.maxWorkers)) out.maxWorkers = entry.maxWorkers;
    if (typeof entry?.supportsImages === 'boolean') out.supportsImages = entry.supportsImages;
    return out;
  });
}

/**
 * process-config.json → settings (M.2). Берутся только ключи, у которых есть источник.
 * release.*: явный блок release в конфиге главнее; без него значения из доки эпика -
 * §12.2 (sourceBranch = интеграционная dev, targetBranch = main, ветка release-{date}),
 * §12.5 (таймаут CI 10 мин), §12.6 (ручной пуш - кнопка владельца). checks/auto* без
 * источника не выдумываются.
 */
export function planSettings(config) {
  const settings = [];
  const warnings = [];
  const push = (key, value) => {
    if (value === undefined || value === null) return;
    settings.push({ key, value });
  };
  push('pool.models', poolModels(config?.pool?.models));
  push('pool.branch', config?.pool?.branch);
  push('review.wipLimit', config?.workers?.reviewWipLimit);
  push('agents.maxSessionMinutes', config?.agents?.maxSessionMinutes);
  const release = config?.release && typeof config.release === 'object' ? config.release : {};
  const fromConfigOrDoc = (key, fallback) => (release[key] === undefined ? fallback : release[key]);
  push('release.sourceBranch', fromConfigOrDoc('sourceBranch', config?.pool?.branch));
  push('release.targetBranch', fromConfigOrDoc('targetBranch', 'main'));
  push('release.branchPattern', fromConfigOrDoc('branchPattern', 'release-{date}'));
  push('release.ciTimeoutMin', fromConfigOrDoc('ciTimeoutMin', 10));
  push('release.pushBy', fromConfigOrDoc('pushBy', 'owner'));
  for (const key of ['checks', 'autoPush', 'autoMergePr', 'blockRemindMin']) {
    if (release[key] !== undefined) push('release.' + key, release[key]);
  }
  const skipped = ['checks', 'autoPush', 'autoMergePr', 'blockRemindMin'].filter((key) => release[key] === undefined);
  if (skipped.length) {
    warnings.push('release.*: нет источника в process-config/доке - не импортированы: ' + skipped.map((key) => 'release.' + key).join(', '));
  }
  return { settings, warnings };
}

/**
 * Релизы из пометок Done/Archive (§12.2, M.1): завершённая карточка попадает в легаси-релиз
 * своего месяца. id и имя детерминированы месяцем - повтор не плодит релизы; статус done,
 * потому что все карточки уже завершены, ветки - из настроек release.*.
 */
export function planReleases(cards, { sourceBranch = 'dev', targetBranch = 'main' } = {}) {
  const groups = new Map();
  let withoutDate = 0;
  for (const card of cards) {
    const doneAt = card.input.doneAt;
    if (!doneAt || !Number.isFinite(Date.parse(doneAt))) { withoutDate += 1; continue; }
    const month = doneAt.slice(0, 7);
    const group = groups.get(month) ?? { month, cardIds: [], first: doneAt, last: doneAt };
    group.cardIds.push(card.input.id);
    if (doneAt < group.first) group.first = doneAt;
    if (doneAt > group.last) group.last = doneAt;
    groups.set(month, group);
  }
  const releases = [...groups.values()].sort((a, b) => a.month.localeCompare(b.month)).map((group) => ({
    key: 'release:legacy:' + group.month,
    input: {
      id: 'legacy-' + group.month,
      name: 'Легаси-релиз ' + group.month,
      sourceBranch: sourceBranch || 'dev',
      releaseBranch: 'release-' + group.month,
      targetBranch: targetBranch || 'main',
      status: 'done',
      createdAt: group.first,
      pushedAt: group.last,
    },
    cardIds: group.cardIds,
  }));
  const linked = [...groups.values()].reduce((sum, group) => sum + group.cardIds.length, 0);
  const warnings = withoutDate ? ['релизы: ' + withoutDate + ' карточек без done_at - release_id null'] : [];
  return { releases, warnings, stats: { cards: cards.length, linked, releases: releases.length } };
}

/**
 * Восстановление карточек из архива доски: только те, на которые ссылаются записи
 * основного журнала ретро и которых нет на живой доске (Done/Archive не теряем, M.1).
 */
export function planArchiveCards(archiveBoards = [], { referenced = new Set(), onBoard = new Set() } = {}) {
  const cards = [];
  const columns = [];
  const warnings = [];
  const problems = [];
  const found = new Set();
  const seen = new Set();
  for (const archive of archiveBoards) {
    const board = archive?.board;
    if (!board || !Array.isArray(board.cards)) continue;
    const wanted = board.cards.filter((card) => referenced.has(card?.id) && !onBoard.has(card.id) && !seen.has(card.id));
    if (!wanted.length) continue;
    const plan = planBoard({ ...board, cards: wanted }, { boardFile: archive.file ?? '' });
    warnings.push(...plan.warnings);
    problems.push(...plan.problems);
    for (const card of plan.cards) {
      if (seen.has(card.input.id)) continue;
      seen.add(card.input.id);
      cards.push(card);
      found.add(card.input.id);
    }
    for (const column of plan.columns) if (!columns.some((item) => item.id === column.id)) columns.push(column);
  }
  const missing = [...referenced].filter((id) => !onBoard.has(id) && !found.has(id));
  if (missing.length) {
    warnings.push('архив доски: ' + missing.length + ' карточек из ретро нет ни на доске, ни в архиве: ' + missing.slice(0, 8).join(', ') + (missing.length > 8 ? ' …' : ''));
  }
  return { cards, columns, warnings, problems, stats: { referenced: referenced.size, recovered: cards.length, missing: missing.length } };
}

// --- общий план -----------------------------------------------------------

/**
 * Свести все источники в один план: то, что применяется одной транзакцией.
 * retroSources: [{path, text, primary}] - основной (живой) журнал помечен primary;
 * его карточки, которых нет на доске, восстанавливаются из архива доски.
 */
export function buildPlan({
  board = null, boardFile = '', metricsRecords = [], retroText = '', retroSources = null,
  metricsLogTexts = [], archiveBoards = [], processConfig = null,
} = {}) {
  const boardPlan = planBoard(board, { boardFile });
  const sources = retroSources ?? [{ path: '', text: retroText, primary: true }];
  const retroEntries = [];
  for (const source of sources) {
    for (const entry of parseRetroLog(source.text)) retroEntries.push({ ...entry, source: source.path ?? '', primary: Boolean(source.primary) });
  }
  const minutes = minutesByCard(metricsLogTexts.flatMap((text) => parseMetricsLog(text)));
  const onBoard = new Set(boardPlan.cards.map((card) => card.input.id));
  const referenced = new Set(retroEntries.filter((entry) => entry.primary).map((entry) => entry.card));
  const archivePlan = planArchiveCards(archiveBoards, { referenced, onBoard });
  const cards = [...boardPlan.cards];
  for (const card of archivePlan.cards) {
    if (onBoard.has(card.input.id)) continue;
    cards.push(card);
    onBoard.add(card.input.id);
  }
  const ordered = orderParentsFirst(cards);
  const columnsById = new Map();
  for (const column of [...boardPlan.columns, ...archivePlan.columns]) if (!columnsById.has(column.id)) columnsById.set(column.id, column);
  const settingsPlan = planSettings(processConfig);
  const settingValue = (key, fallback) => settingsPlan.settings.find((setting) => setting.key === key)?.value ?? fallback;
  const releasePlan = planReleases(ordered.cards, {
    sourceBranch: settingValue('release.sourceBranch', 'dev'),
    targetBranch: settingValue('release.targetBranch', 'main'),
  });
  const releaseByCard = new Map();
  for (const release of releasePlan.releases) for (const cardId of release.cardIds) releaseByCard.set(cardId, release.input.id);
  for (const card of ordered.cards) if (releaseByCard.has(card.input.id)) card.input.releaseId = releaseByCard.get(card.input.id);
  const knownCardIds = new Set(ordered.cards.map((card) => card.input.id));
  const metricsPlan = planMetrics(metricsRecords, { knownCardIds });
  const retroPlan = planRetro(retroEntries, { knownCardIds, minutes });
  const commentEvents = boardPlan.comments.map((comment) => ({
    key: 'board:comment-event:' + comment.input.id,
    input: {
      kind: 'comment_added', ts: comment.input.createdAt, cardId: comment.input.cardId,
      agent: comment.input.source === 'human' ? null : comment.input.author,
      model: null, actor: comment.input.source === 'human' ? 'user' : 'agent', rulesVersion: RULES_VERSION,
      payload: { commentId: comment.input.id, requiresAck: comment.input.requiresAck },
    },
  }));
  return {
    columns: [...columnsById.values()],
    cards: ordered.cards,
    comments: boardPlan.comments,
    attachments: boardPlan.attachments,
    releases: releasePlan.releases,
    measurements: metricsPlan.measurements,
    events: [...commentEvents, ...metricsPlan.events, ...retroPlan.events],
    settings: settingsPlan.settings,
    boardStats: boardPlan.stats,
    metricsStats: metricsPlan.stats,
    archiveStats: archivePlan.stats,
    retroStats: retroPlan.stats,
    releaseStats: releasePlan.stats,
    retroEntries: retroPlan.entries,
    problems: [...boardPlan.problems, ...archivePlan.problems, ...metricsPlan.problems, ...retroPlan.problems],
    warnings: [
      ...boardPlan.warnings, ...archivePlan.warnings, ...metricsPlan.warnings,
      ...retroPlan.warnings, ...settingsPlan.warnings, ...releasePlan.warnings,
    ],
  };
}

// --- применение -----------------------------------------------------------

const emptyEntityCounters = () => ({ created: 0, replayed: 0, existing: 0 });

function emptyCounters() {
  return {
    columns: emptyEntityCounters(),
    cards: { ...emptyEntityCounters(), updated: 0, unchanged: 0, fields: emptyCardFieldCounters() },
    comments: emptyEntityCounters(),
    attachments: emptyEntityCounters(), measurements: emptyEntityCounters(), releases: emptyEntityCounters(),
    events: { created: 0, replayed: 0 }, settings: emptyEntityCounters(), settingsEvents: 0,
    skippedSettings: [],
  };
}

/** Один элемент под receipt: повтор с тем же ключом возвращает сохранённый результат. */
function importOnce(store, { key, exists = null, execute }) {
  if (exists && exists()) return 'existing';
  const result = store.receipts.once({ tool: MIGRATION_TOOL, actor: 'system', idemKey: key, execute });
  return result.replayed ? 'replayed' : 'created';
}

function importColumns(store, columns, counters) {
  for (const column of columns) {
    counters.columns[importOnce(store, {
      key: column.key,
      exists: () => Boolean(store.columns.get(column.id)),
      execute: () => {
        store.columns.save({ id: column.id, title: column.title, position: column.position, wipLimit: column.wipLimit });
        return { id: column.id };
      },
    })] += 1;
  }
}

function importReleases(store, releases, counters) {
  for (const release of releases) {
    counters.releases[importOnce(store, {
      key: release.key,
      exists: () => Boolean(store.cards.releases.get(release.input.id)),
      execute: () => {
        store.cards.releases.create(release.input);
        return { id: release.input.id };
      },
    })] += 1;
  }
}

function importCards(store, cards, counters) {
  for (const card of cards) {
    const current = store.cards.get(card.input.id);
    if (current) {
      counters.cards.existing += 1;
      const { patch, fields } = cardSyncPatch(card.input, current);
      if (!fields.length) {
        counters.cards.unchanged += 1;
        continue;
      }
      store.cards.update(card.input.id, patch);
      counters.cards.updated += 1;
      for (const field of fields) counters.cards.fields[field] += 1;
      continue;
    }
    counters.cards[importOnce(store, {
      key: card.key,
      execute: () => {
        store.cards.create(card.input);
        return { id: card.input.id };
      },
    })] += 1;
  }
}

function importComments(store, comments, counters) {
  for (const comment of comments) {
    counters.comments[importOnce(store, {
      key: comment.key,
      exists: () => store.cards.listComments(comment.input.cardId).some((row) => row.id === comment.input.id),
      execute: () => {
        store.cards.addComment(comment.input);
        return { id: comment.input.id };
      },
    })] += 1;
  }
}

function importAttachments(store, attachments, { root, counters }) {
  for (const attachment of attachments) {
    counters.attachments[importOnce(store, {
      key: attachment.key,
      exists: () => store.cards.listAttachments(attachment.input.cardId).some((row) => row.name === attachment.input.name),
      execute: () => {
        const saved = store.cards.addAttachment({
          cardId: attachment.input.cardId,
          name: attachment.input.name,
          mime: attachment.input.mime,
          size: attachment.input.size,
          addedBy: 'agent',
          addedAt: attachment.input.addedAt,
        });
        fs.mkdirSync(path.dirname(path.join(root, saved.relPath)), { recursive: true });
        fs.copyFileSync(attachment.input.sourcePath, path.join(root, saved.relPath));
        return { id: saved.id };
      },
    })] += 1;
  }
}

function importMeasurements(store, measurements, counters) {
  for (const measurement of measurements) {
    counters.measurements[importOnce(store, {
      key: measurement.key,
      exists: () => store.measurements.list({
        agent: measurement.input.agent ?? undefined,
        since: measurement.input.startTs,
        until: measurement.input.startTs,
        limit: 50,
      }).some((row) => row.startTs === measurement.input.startTs),
      execute: () => {
        const saved = store.measurements.add(measurement.input);
        return { id: saved.id };
      },
    })] += 1;
  }
}

function importEvents(store, events, counters) {
  for (const event of events) {
    counters.events[importOnce(store, {
      key: event.key,
      execute: () => {
        const saved = store.events.append(event.input);
        return { id: saved.id };
      },
    })] += 1;
  }
}

function importSettings(store, settings, counters) {
  for (const setting of settings) {
    if (store.settings.has(setting.key)) {
      counters.skippedSettings.push(setting.key);
      continue;
    }
    counters.settings[importOnce(store, {
      key: 'settings:' + setting.key,
      execute: () => {
        store.settings.set(setting.key, setting.value);
        store.events.append({
          kind: 'settings_change', ts: nowIso(), cardId: null, actor: 'system', rulesVersion: RULES_VERSION,
          payload: { key: setting.key, old: null, new: setting.value, ownerInstruction: null },
        });
        counters.settingsEvents += 1;
        return { key: setting.key };
      },
    })] += 1;
  }
}

/** Применить план целиком; вызывается внутри одной транзакции. */
export function applyPlan(store, plan, { root = '' } = {}) {
  const counters = emptyCounters();
  // Релизы первыми: cards.release_id - внешний ключ.
  importReleases(store, plan.releases, counters);
  importColumns(store, plan.columns, counters);
  importCards(store, plan.cards, counters);
  importComments(store, plan.comments, counters);
  importAttachments(store, plan.attachments, { root, counters });
  importMeasurements(store, plan.measurements, counters);
  importEvents(store, plan.events, counters);
  importSettings(store, plan.settings, counters);
  return counters;
}

// --- сверка ---------------------------------------------------------------

/** Сколько элементов плана реально лежит в БД: источник N → БД N. */
export function verifyPlan(store, plan) {
  const counts = { cards: 0, comments: 0, attachments: 0, measurements: 0, settings: 0, releases: 0, releaseLinks: 0, events: 0 };
  const problems = [];
  // Карточка считается перенесённой, только если её поля совпали с доской (k5754):
  // присутствие строки без догона колонки - это и был дефект репетиции.
  const unsyncedCards = [];
  for (const card of plan.cards) {
    const current = store.cards.get(card.input.id);
    if (!current) continue;
    const { fields } = cardSyncPatch(card.input, current);
    if (fields.length) { unsyncedCards.push(card.input.id + ' (' + fields.join(', ') + ')'); continue; }
    counts.cards += 1;
  }
  if (unsyncedCards.length) {
    problems.push('карточки: поля не совпали с доской ' + unsyncedCards.length + ': '
      + unsyncedCards.slice(0, 5).join('; ') + (unsyncedCards.length > 5 ? ' …' : ''));
  }
  const commentsByCard = new Map();
  for (const comment of plan.comments) {
    const list = commentsByCard.get(comment.input.cardId) ?? [];
    list.push(comment.input.id);
    commentsByCard.set(comment.input.cardId, list);
  }
  for (const [cardId, expected] of commentsByCard) {
    const inDb = new Set(store.cards.listComments(cardId).map((row) => row.id));
    for (const id of expected) if (inDb.has(id)) counts.comments += 1;
  }
  const attachmentsByCard = new Map();
  for (const attachment of plan.attachments) {
    const list = attachmentsByCard.get(attachment.input.cardId) ?? [];
    list.push(attachment.input.name);
    attachmentsByCard.set(attachment.input.cardId, list);
  }
  for (const [cardId, names] of attachmentsByCard) {
    const inDb = store.cards.listAttachments(cardId).map((row) => row.name);
    for (const name of names) {
      const at = inDb.indexOf(name);
      if (at >= 0) { counts.attachments += 1; inDb.splice(at, 1); }
    }
  }
  for (const measurement of plan.measurements) {
    const found = store.measurements.list({
      agent: measurement.input.agent ?? undefined,
      since: measurement.input.startTs,
      until: measurement.input.startTs,
      limit: 50,
    }).some((row) => row.startTs === measurement.input.startTs);
    if (found) counts.measurements += 1;
  }
  for (const setting of plan.settings) if (store.settings.has(setting.key)) counts.settings += 1;
  for (const release of plan.releases) if (store.cards.releases.get(release.input.id)) counts.releases += 1;
  for (const card of plan.cards) {
    if (!card.input.releaseId) continue;
    if (store.cards.get(card.input.id)?.releaseId === card.input.releaseId) counts.releaseLinks += 1;
  }
  // У событий нет своего ключа в таблице: идемпотентность доказана receipt-ключом импорта.
  for (const event of plan.events) {
    const key = store.receipts.key({ tool: MIGRATION_TOOL, actor: 'system', idemKey: event.key });
    if (store.receipts.get(key)) counts.events += 1;
  }
  const releaseLinks = plan.cards.filter((card) => card.input.releaseId).length;
  const entities = [
    ['карточки', plan.cards.length, counts.cards],
    ['комментарии', plan.comments.length, counts.comments],
    ['вложения', plan.attachments.length, counts.attachments],
    ['замеры', plan.measurements.length, counts.measurements],
    ['настройки', plan.settings.length, counts.settings],
    ['релизы', plan.releases.length, counts.releases],
    ['привязки к релизам', releaseLinks, counts.releaseLinks],
    ['события', plan.events.length, counts.events],
  ];
  for (const [name, source, db] of entities) {
    if (source !== db) problems.push(name + ': источник ' + source + ', в БД ' + db);
  }
  return { counts, problems };
}

// --- прогон ---------------------------------------------------------------

function readTextFile(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function readJsonFile(file) {
  const text = readTextFile(file);
  if (text === null) return { value: null, missing: true };
  try {
    return { value: JSON.parse(text), missing: false };
  } catch (error) {
    return { value: null, missing: false, error: error.message };
  }
}

/** Файлы каталога (рекурсивно) по шаблону имени, в стабильном порядке; нет каталога - пусто. */
function listFiles(dir, pattern) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { recursive: true, withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.isFile() && pattern.test(entry.name))
    .map((entry) => path.join(entry.parentPath ?? entry.path ?? dir, entry.name))
    .sort();
}

const RECONCILED = [
  ['карточки', 'cards'], ['комментарии', 'comments'], ['вложения', 'attachments'],
  ['замеры', 'measurements'], ['настройки', 'settings'], ['релизы', 'releases'],
  ['привязки к релизам', 'releaseLinks'], ['события', 'events'],
];

/** Строки сверки «вид: источник → БД»; в apply расхождения уже откатили транзакцию. */
function reconciliationRows(source, db, { applied = false } = {}) {
  return RECONCILED.map(([name, key]) => ({
    name, source: source[key], db: db[key], planned: applied ? 0 : source[key] - db[key], ok: source[key] === db[key],
  }));
}

/** Числа источника плана по видам - один источник и для отчёта, и для сверки. */
function planSourceCounts(plan) {
  return {
    cards: plan.cards.length,
    comments: plan.comments.length,
    attachments: plan.attachments.length,
    measurements: plan.measurements.length,
    settings: plan.settings.length,
    releases: plan.releases.length,
    releaseLinks: plan.cards.filter((card) => card.input.releaseId).length,
    events: plan.events.length,
  };
}

class ReconciliationError extends Error {
  constructor(problems, counters, verified) {
    super('сверка не сошлась: ' + problems.join('; '));
    this.name = 'ReconciliationError';
    this.problems = problems;
    this.counters = counters;
    this.verified = verified;
  }
}

/**
 * Полный прогон миграции. Возвращает отчёт (и exitCode), не бросает на ожидаемых
 * расхождениях; --apply атомарен: при несходстве сверки транзакция откатывается.
 */
export function runMigration({
  apply = false, root = mainCheckoutRoot(process.cwd()), dbFile = '', boardFile = '',
  metricsFile = '', retroFile = '', processConfigFile = '', metricsLogFile = '', boardArchiveFile = '', archives = true,
} = {}) {
  const paths = {
    db: resolveDbPath({ root, file: dbFile }),
    board: boardFile ? path.resolve(boardFile) : boardPath(),
    metrics: metricsFile ? path.resolve(metricsFile) : path.join(root, 'tasks', 'metrics-raw.jsonl'),
    metricsLog: metricsLogFile ? path.resolve(metricsLogFile) : path.join(root, 'tasks', 'metrics-log.md'),
    retro: retroFile ? path.resolve(retroFile) : path.join(root, 'tasks', 'retro-log.md'),
    processConfig: processConfigFile ? path.resolve(processConfigFile) : path.join(root, 'scripts', 'process-config.json'),
    boardArchive: boardArchiveFile ? path.resolve(boardArchiveFile) : '',
  };
  const report = {
    mode: apply ? 'apply' : 'dry-run',
    paths,
    snapshot: null,
    source: null,
    applied: null,
    pending: null,
    db: { cards: 0, comments: 0, attachments: 0, measurements: 0, settings: 0, releases: 0, releaseLinks: 0, events: 0 },
    reconciliation: [],
    marker: null,
    problems: [],
    warnings: [],
    events: null,
    exitCode: 0,
  };

  const boardResult = readBoardSafe(paths.board);
  if (!boardResult.board) {
    report.problems.push('доска не читается: ' + (boardResult.problems.slice(0, 3).join('; ') || paths.board));
    report.exitCode = 1;
    return report;
  }
  const metricsText = readTextFile(paths.metrics);
  if (metricsText === null) report.warnings.push('журнала metrics-raw нет: ' + paths.metrics + ' - 0 записей');
  const retroText = readTextFile(paths.retro);
  if (retroText === null) report.warnings.push('журнала ретро нет: ' + paths.retro + ' - 0 записей');
  const processConfig = readJsonFile(paths.processConfig);
  if (processConfig.missing) report.warnings.push('process-config нет: ' + paths.processConfig + ' - настройки не импортируются');
  if (processConfig.error) report.problems.push('process-config не читается: ' + processConfig.error);
  // Архивы - такие же источники истории, как живые журналы: ретро/метрики в tasks/archive/**,
  // доска - tasks/board-archive-*.json. Основной журнал ретро помечен primary: только его
  // карточки восстанавливаются из архива доски (иначе приехали бы сотни старых карточек).
  const retroSources = [{ path: paths.retro, text: retroText ?? '', primary: true }];
  const metricsLogTexts = [];
  const archiveBoards = [];
  if (archives) {
    const archiveDir = path.join(root, 'tasks', 'archive');
    for (const file of listFiles(archiveDir, /^retro-log.*\.md$/)) retroSources.push({ path: file, text: readTextFile(file) ?? '', primary: false });
    for (const file of listFiles(archiveDir, /^metrics-log.*\.md$/)) {
      const text = readTextFile(file);
      if (text !== null) metricsLogTexts.push(text);
    }
    for (const file of listFiles(path.join(root, 'tasks'), /^board-archive.*\.json$/)) {
      const parsed = readJsonFile(file);
      if (parsed.value) archiveBoards.push({ file, board: parsed.value });
      else report.warnings.push('архив доски не читается: ' + file);
    }
  }
  const metricsLogText = readTextFile(paths.metricsLog);
  if (metricsLogText !== null) metricsLogTexts.push(metricsLogText);
  else report.warnings.push('журнала метрик нет: ' + paths.metricsLog + ' - totalMin только из текста ретро');
  if (paths.boardArchive) {
    const parsed = readJsonFile(paths.boardArchive);
    if (parsed.value) archiveBoards.push({ file: paths.boardArchive, board: parsed.value });
    else report.warnings.push('архив доски не читается: ' + paths.boardArchive);
  }

  const plan = buildPlan({
    board: boardResult.board,
    boardFile: paths.board,
    metricsRecords: metricsText ? parseRawRecords(metricsText) : [],
    retroSources,
    metricsLogTexts,
    archiveBoards,
    processConfig: processConfig.value,
  });
  for (const attachment of plan.attachments) {
    try {
      const stat = fs.statSync(attachment.input.sourcePath);
      attachment.input.size = stat.size;
      if (!stat.size) plan.problems.push('вложение ' + attachment.input.name + ': файл пуст');
    } catch {
      plan.problems.push('вложение ' + attachment.input.name + ': файла нет (' + attachment.input.sourcePath + ')');
    }
  }
  report.problems.push(...plan.problems);
  report.warnings.push(...plan.warnings);
  report.source = {
    columns: plan.columns.length,
    boardColumns: plan.boardStats.boardColumns,
    cards: plan.cards.length,
    comments: plan.comments.length,
    attachments: plan.attachments.length,
    measurements: plan.measurements.length,
    events: plan.events.length + plan.settings.length,
    settings: plan.settings.length,
    releases: plan.releases.length,
    retroEntries: plan.retroEntries,
    stageStarts: plan.metricsStats.stageStarts,
    archiveCards: plan.archiveStats.recovered,
    retroFromText: plan.retroStats.textTotal,
    retroFromMetrics: plan.retroStats.metricsTotal,
    retroMissingTotal: plan.retroStats.missingTotal,
  };
  report.events = {
    metrics: plan.metricsStats,
    planned: plan.events.length + plan.settings.length,
    created: 0,
    replayed: 0,
  };
  if (report.problems.length) {
    report.exitCode = 1;
    return report;
  }

  const dbExists = fs.existsSync(paths.db);
  const store = apply || dbExists ? openStore({ file: paths.db }) : null;
  try {
    if (apply) {
      const raw = openDatabase({ file: store.file });
      try {
        report.snapshot = backupDatabase(raw, store.file);
      } finally {
        raw.close();
      }
    }
    if (!apply) {
      const verified = store
        ? verifyPlan(store, plan)
        : { counts: { cards: 0, comments: 0, attachments: 0, measurements: 0, settings: 0, releases: 0, releaseLinks: 0, events: 0 }, problems: [] };
      report.db = verified.counts;
      // Dry-run тоже показывает, сколько карточек догонит и по каким полям (k5754).
      report.pending = store ? diffCards(plan.cards, (id) => store.cards.get(id)) : null;
      report.reconciliation = reconciliationRows(planSourceCounts(plan), verified.counts);
      return report;
    }
    try {
      // Маркер полноты пишется в той же транзакции (k4971): при расхождении N→N откат
      // возвращает и данные, и маркер - старый true не переживёт неудачную миграцию.
      const outcome = store.transaction(() => {
        const counters = applyPlan(store, plan, { root });
        const verified = verifyPlan(store, plan);
        if (verified.problems.length) throw new ReconciliationError(verified.problems, counters, { ...verified, source: planSourceCounts(plan) });
        const marker = writeMigrationMarker(store.settings, {
          counts: { cards: verified.counts.cards, comments: verified.counts.comments, measurements: verified.counts.measurements },
        });
        return { counters, verified, marker };
      });
      report.applied = outcome.counters;
      report.db = outcome.verified.counts;
      report.marker = outcome.marker;
      report.reconciliation = reconciliationRows(planSourceCounts(plan), outcome.verified.counts, { applied: true });
      report.events.created = outcome.counters.events.created + outcome.counters.settingsEvents;
      report.events.replayed = outcome.counters.events.replayed;
    } catch (error) {
      if (!(error instanceof ReconciliationError)) throw error;
      report.problems.push(...error.problems);
      report.applied = { ...error.counters, rolledBack: true };
      report.reconciliation = reconciliationRows(planSourceCounts(plan), error.verified.counts, { applied: true });
      report.exitCode = 1;
    }
  } finally {
    store?.close();
  }
  return report;
}

// --- отчёт ----------------------------------------------------------------

const pad = (value, width) => String(value).padEnd(width);

const pluralCards = (n) => {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'карточка';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'карточки';
  return 'карточек';
};

/** Строка diff-отчёта догона: «обновлено N карточек (колонка: X, …), без изменений M». */
function cardDiffText(summary, verb = 'обновлено') {
  const fields = Object.entries(CARD_SYNC_FIELD_LABELS)
    .map(([field, label]) => label + ': ' + (summary.fields?.[field] ?? 0)).join(', ');
  return verb + ' ' + summary.updated + ' ' + pluralCards(summary.updated)
    + ' (' + fields + '), без изменений ' + summary.unchanged;
}

/** Человекочитаемый отчёт: одна строка на факт, числа рядом с источником. */
export function renderReport(report) {
  const lines = [];
  const source = report.source ?? {};
  const applied = report.applied;
  lines.push('F миграция доски и журналов → ' + report.paths.db + ' (' + report.mode + ')');
  lines.push('  доска:          ' + report.paths.board);
  lines.push('  metrics-raw:    ' + report.paths.metrics);
  lines.push('  metrics-log:    ' + report.paths.metricsLog);
  lines.push('  retro-log:      ' + report.paths.retro);
  lines.push('  process-config: ' + report.paths.processConfig);
  lines.push('  снапшот БД:     ' + (report.snapshot ?? (report.mode === 'apply' ? 'не создан' : 'не создаётся в dry-run')));
  lines.push('');
  lines.push('Источник → БД:');
  if (report.reconciliation.length) {
    lines.push('  ' + pad('вид', 14) + pad('источник', 10) + pad('в БД', 8) + 'статус');
    for (const row of report.reconciliation) {
      lines.push('  ' + pad(row.name, 14) + pad(row.source, 10) + pad(row.db, 8)
        + (row.ok ? '✓' : '✗ расхождение') + (applied ? '' : ' (к созданию ' + row.planned + ')'));
    }
  } else {
    lines.push('  план не построен: ' + report.problems.join('; '));
  }
  if (report.marker) {
    lines.push('');
    lines.push('Маркер миграции: complete=' + report.marker.complete + ', at ' + report.marker.at
      + ', перенесено карточек ' + report.marker.counts?.cards + ', комментариев ' + report.marker.counts?.comments
      + ', замеров ' + report.marker.counts?.measurements);
  }
  if (applied) {
    lines.push('');
    lines.push((applied.rolledBack ? 'Откатано (транзакция отменена), было насчитано: ' : 'Применено: ') + 'карточки ' + applied.cards.created + ' новых / ' + applied.cards.replayed + ' повтор / ' + applied.cards.existing + ' уже было'
      + '; комментарии ' + applied.comments.created + '/' + applied.comments.replayed + '/' + applied.comments.existing
      + '; вложения ' + applied.attachments.created + '/' + applied.attachments.replayed + '/' + applied.attachments.existing
      + '; замеры ' + applied.measurements.created + '/' + applied.measurements.replayed + '/' + applied.measurements.existing
      + '; события ' + applied.events.created + ' + ' + applied.settingsEvents + ' settings_change / ' + applied.events.replayed + ' повтор'
      + '; колонки ' + applied.columns.created + '/' + applied.columns.replayed + '/' + applied.columns.existing
      + '; релизы ' + applied.releases.created + '/' + applied.releases.replayed + '/' + applied.releases.existing);
    lines.push('Карточки: ' + cardDiffText(applied.cards));
    lines.push('Настройки: импортировано ' + applied.settings.created + ', повтор ' + applied.settings.replayed
      + ', уже были: ' + (applied.skippedSettings.join(', ') || 'нет'));
  } else if (report.mode === 'dry-run') {
    lines.push('');
    if (report.pending) lines.push('Карточки в БД: ' + cardDiffText(report.pending, 'к обновлению'));
    lines.push('План: карточки ' + (source.cards ?? 0) + ', комментарии ' + (source.comments ?? 0)
      + ', вложения ' + (source.attachments ?? 0) + ', замеры ' + (source.measurements ?? 0)
      + ', события ' + (source.events ?? 0) + ', настройки ' + (source.settings ?? 0)
      + ', релизы ' + (source.releases ?? 0) + '; записей ретро ' + (source.retroEntries ?? 0)
      + ' (минуты: текст ' + (source.retroFromText ?? 0) + ', metrics-log ' + (source.retroFromMetrics ?? 0)
      + ', нет ' + (source.retroMissingTotal ?? 0) + '); stage-start ' + (source.stageStarts ?? 0)
      + '; карточек из архива ' + (source.archiveCards ?? 0));
  }
  if (report.warnings.length) {
    lines.push('');
    lines.push('Предупреждения (' + report.warnings.length + '):');
    for (const warning of report.warnings) lines.push('  ! ' + warning);
  }
  if (report.problems.length) {
    lines.push('');
    lines.push('Проблемы (' + report.problems.length + '):');
    for (const problem of report.problems) lines.push('  ✗ ' + problem);
  }
  lines.push('');
  lines.push(report.exitCode === 0 ? '✓ миграция ' + (report.mode === 'apply' ? 'применена' : 'проверена') + ', сверка сошлась' : '✗ миграция не прошла: сверка не сошлась');
  return lines;
}

// --- CLI ------------------------------------------------------------------

class UsageError extends Error {}

export function parseArgs(argv) {
  const opts = { apply: false, json: false, help: false, archives: true };
  const valueKeys = {
    '--db': 'dbFile', '--board': 'boardFile', '--metrics': 'metricsFile', '--metrics-log': 'metricsLogFile',
    '--retro': 'retroFile', '--process-config': 'processConfigFile', '--board-archive': 'boardArchiveFile',
    '--root': 'root',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') opts.apply = true;
    else if (arg === '--dry-run') opts.apply = false;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--no-archive') opts.archives = false;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (valueKeys[arg]) {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new UsageError(arg + ': нужно значение');
      opts[valueKeys[arg]] = value;
      i += 1;
    } else throw new UsageError('неизвестный аргумент: ' + arg);
  }
  return opts;
}

function main(argv) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    console.error(error.message);
    console.error(USAGE);
    return 2;
  }
  if (opts.help) {
    console.log(USAGE);
    return 0;
  }
  let report;
  try {
    report = runMigration(opts);
  } catch (error) {
    console.error('✗ ' + error.message);
    return 1;
  }
  if (opts.json) console.log(JSON.stringify(report, null, 2));
  else for (const line of renderReport(report)) console.log(line);
  return report.exitCode;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) process.exitCode = main(process.argv.slice(2));
