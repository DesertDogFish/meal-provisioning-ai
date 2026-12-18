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
 *   tasks/metrics-raw.jsonl      → measurements (start + stage-записи + finish) и events started/stage;
 *   tasks/retro-log.md           → events iteration_closed;
 *   scripts/process-config.json  → settings (pool.models, pool.branch, review.wipLimit,
 *                                  agents.maxSessionMinutes), только ещё не заданные ключи.
 *
 * Идемпотентность: каждый элемент пишется под command receipt
 * (migrate-to-store:<вид>:<id источника>), повтор ничего не дублирует.
 * --apply сначала снимает VACUUM INTO-копию БД в .dsh/backups/ (rollback §M.3).
 * Сверка источник→БД: карточки, комментарии, вложения, замеры, настройки; расхождение -
 * откат транзакции и exit 1.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { boardPath, readBoardSafe } from './lib/board.mjs';
import { parseRawRecords } from './lib/metrics-raw.mjs';
import { mainCheckoutRoot } from './lib/session-files.mjs';
import { STAGE_NAMES } from './lib/stages.mjs';
import {
  LEGACY_COLUMN_IDS, SEMANTIC_COLUMN_IDS,
  backupDatabase, nowIso, openDatabase, resolveDbPath,
} from './lib/store/db.mjs';
import { openStore } from './lib/store/index.mjs';
import { writeMigrationMarker } from './lib/store/settings.mjs';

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
  'использование: node scripts/migrate-to-store.mjs [--dry-run|--apply] [--json]',
  '  [--db <файл>] [--board <файл>] [--metrics <файл>] [--retro <файл>]',
  '  [--process-config <файл>] [--root <каталог>]',
].join('\n');

// --- чистые преобразования источника в форму store -------------------------

/** Приоритет доски (high|medium|low) → P0..P2; пусто и незнакомое - P2 (M.1). */
export function mapPriority(value) {
  return PRIORITY_BY_BOARD[value] ?? DEFAULT_PRIORITY;
}

/** C из note карточки «Оценка: C3 · 30 мин»; нет отметки - null. */
export function complexityFromNote(note) {
  const match = /Оценка:\s*C([1-5])\b/.exec(String(note ?? ''));
  return match ? Number(match[1]) : null;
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
    const semantic = LEGACY_COLUMN_IDS[column?.id];
    if (!semantic) {
      stats.unmappedColumns.push(String(column?.id));
      warnings.push('колонка доски ' + String(column?.id) + ' не имеет семантического id - карточки из неё уйдут в triage');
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

  const columnOf = (card) => {
    const mapped = LEGACY_COLUMN_IDS[card.columnId];
    if (mapped) return mapped;
    return 'triage';
  };
  const unmappedCardColumns = new Map();
  const cards = [];
  const comments = [];
  const attachments = [];
  const parentOf = new Map();
  for (const card of rawCards) {
    if (!asText(card.id)) continue;
    if (!LEGACY_COLUMN_IDS[card.columnId]) {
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
  const columnId = (card) => columnOf(card);
  for (const card of rawCards) {
    const id = asText(card.id);
    if (!id) continue;
    const column = columnId(card);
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
        complexity: complexityFromNote(card.note),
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
    warnings.push('карточки с колонкой ' + column + ': ' + count + ' - перенесены в triage');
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
  const stats = { starts: 0, stages: 0, stagesWithoutStart: 0, finishes: 0, finishOnly: 0, orphans: 0, unknownKinds: 0 };
  const openByAgent = new Map();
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
    } else if (record.kind === 'stage') {
      stats.stages += 1;
      const name = asText(record.name);
      const sec = Number(record.sec);
      if (!Number.isFinite(sec) || sec <= 0) { warnings.push('metrics-raw: stage ' + name + ' без секунд > 0 - пропущен'); continue; }
      const owner = openByAgent.get(agent);
      if (!owner) { stats.stagesWithoutStart += 1; warnings.push('metrics-raw: stage ' + name + ' агента ' + agent + ' без start - пропущен'); continue; }
      owner.measurement.input.stages.push({ name, sec, ts, mode: record.mode ?? null });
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

/** retro-log.md → события iteration_closed (агрегат итерации, без stage - M.2). */
export function planRetro(text, { knownCardIds = new Set() } = {}) {
  const entries = parseRetroLog(text);
  const events = [];
  const problems = [];
  const warnings = [];
  const orphanCards = new Set();
  let missingTotal = 0;
  for (const entry of entries) {
    if (!entry.ts || !Number.isFinite(Date.parse(entry.ts))) {
      problems.push('retro-log: итерация ' + entry.iteration + ' без валидного «Снято»');
      continue;
    }
    const cardId = knownCardIds.has(entry.card) ? entry.card : null;
    if (!cardId) orphanCards.add(entry.card);
    if (entry.totalMin === null) missingTotal += 1;
    events.push({
      key: 'retro:iteration:' + entry.iteration,
      input: {
        kind: 'iteration_closed', ts: entry.ts, cardId, agent: null, model: null, actor: 'system',
        rulesVersion: RULES_VERSION,
        payload: { totalMin: entry.totalMin, iteration: entry.iteration, card: entry.card },
      },
    });
  }
  if (orphanCards.size) {
    warnings.push('retro-log: карточек нет на доске (' + orphanCards.size + ') - card_id null: ' + [...orphanCards].slice(0, 8).join(', ') + (orphanCards.size > 8 ? ' …' : ''));
  }
  if (missingTotal) {
    warnings.push('retro-log: у ' + missingTotal + ' из ' + entries.length + ' итераций нет итога минут - totalMin null (журнал ретро его не хранит; O.2)');
  }
  return { entries: entries.length, events, problems, warnings };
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
 * process-config.json → settings (M.2). Берутся только ключи, у которых есть источник;
 * release.* в process-config нет - это печатается предупреждением, а не выдумывается.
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
  warnings.push('release.*: в scripts/process-config.json источника нет - не импортировано');
  return { settings, warnings };
}

// --- общий план -----------------------------------------------------------

/** Свести все источники в один план: то, что применяется одной транзакцией. */
export function buildPlan({ board = null, boardFile = '', metricsRecords = [], retroText = '', processConfig = null } = {}) {
  const boardPlan = planBoard(board, { boardFile });
  const knownCardIds = new Set(boardPlan.cards.map((card) => card.input.id));
  const metricsPlan = planMetrics(metricsRecords, { knownCardIds });
  const retroPlan = planRetro(retroText, { knownCardIds });
  const settingsPlan = planSettings(processConfig);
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
    columns: boardPlan.columns,
    cards: boardPlan.cards,
    comments: boardPlan.comments,
    attachments: boardPlan.attachments,
    measurements: metricsPlan.measurements,
    events: [...commentEvents, ...metricsPlan.events, ...retroPlan.events],
    settings: settingsPlan.settings,
    boardStats: boardPlan.stats,
    metricsStats: metricsPlan.stats,
    retroEntries: retroPlan.entries,
    problems: [...boardPlan.problems, ...metricsPlan.problems, ...retroPlan.problems],
    warnings: [...boardPlan.warnings, ...metricsPlan.warnings, ...retroPlan.warnings, ...settingsPlan.warnings],
  };
}

// --- применение -----------------------------------------------------------

const emptyEntityCounters = () => ({ created: 0, replayed: 0, existing: 0 });

function emptyCounters() {
  return {
    columns: emptyEntityCounters(), cards: emptyEntityCounters(), comments: emptyEntityCounters(),
    attachments: emptyEntityCounters(), measurements: emptyEntityCounters(),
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

function importCards(store, cards, counters) {
  for (const card of cards) {
    counters.cards[importOnce(store, {
      key: card.key,
      exists: () => Boolean(store.cards.get(card.input.id)),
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
  const counts = { cards: 0, comments: 0, attachments: 0, measurements: 0, settings: 0 };
  const problems = [];
  for (const card of plan.cards) if (store.cards.get(card.input.id)) counts.cards += 1;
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
  const entities = [
    ['карточки', plan.cards.length, counts.cards],
    ['комментарии', plan.comments.length, counts.comments],
    ['вложения', plan.attachments.length, counts.attachments],
    ['замеры', plan.measurements.length, counts.measurements],
    ['настройки', plan.settings.length, counts.settings],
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

function appliedReconciliation(verified) {
  return [
    ['карточки', 'cards'],
    ['комментарии', 'comments'],
    ['вложения', 'attachments'],
    ['замеры', 'measurements'],
    ['настройки', 'settings'],
  ].map(([name, key]) => ({ name, source: verified.source[key], db: verified.counts[key], planned: 0, ok: verified.source[key] === verified.counts[key] }));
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
  metricsFile = '', retroFile = '', processConfigFile = '',
} = {}) {
  const paths = {
    db: resolveDbPath({ root, file: dbFile }),
    board: boardFile ? path.resolve(boardFile) : boardPath(),
    metrics: metricsFile ? path.resolve(metricsFile) : path.join(root, 'tasks', 'metrics-raw.jsonl'),
    retro: retroFile ? path.resolve(retroFile) : path.join(root, 'tasks', 'retro-log.md'),
    processConfig: processConfigFile ? path.resolve(processConfigFile) : path.join(root, 'scripts', 'process-config.json'),
  };
  const report = {
    mode: apply ? 'apply' : 'dry-run',
    paths,
    snapshot: null,
    source: null,
    applied: null,
    db: { cards: 0, comments: 0, attachments: 0, measurements: 0, settings: 0 },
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

  const plan = buildPlan({
    board: boardResult.board,
    boardFile: paths.board,
    metricsRecords: metricsText ? parseRawRecords(metricsText) : [],
    retroText: retroText ?? '',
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
    retroEntries: plan.retroEntries,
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
        : { counts: { cards: 0, comments: 0, attachments: 0, measurements: 0, settings: 0 }, problems: [] };
      report.db = verified.counts;
      const keys = ['cards', 'comments', 'attachments', 'measurements', 'settings'];
      report.reconciliation = [
        ['карточки', plan.cards.length],
        ['комментарии', plan.comments.length],
        ['вложения', plan.attachments.length],
        ['замеры', plan.measurements.length],
        ['настройки', plan.settings.length],
      ].map(([name, source], index) => {
        const db = verified.counts[keys[index]];
        return { name, source, db, planned: source - db, ok: db + (source - db) === source };
      });
      return report;
    }
    const sourceCounts = {
      cards: plan.cards.length, comments: plan.comments.length, attachments: plan.attachments.length,
      measurements: plan.measurements.length, settings: plan.settings.length,
    };
    try {
      // Маркер полноты пишется в той же транзакции (k4971): при расхождении N→N откат
      // возвращает и данные, и маркер - старый true не переживёт неудачную миграцию.
      const outcome = store.transaction(() => {
        const counters = applyPlan(store, plan, { root });
        const verified = verifyPlan(store, plan);
        if (verified.problems.length) throw new ReconciliationError(verified.problems, counters, { ...verified, source: sourceCounts });
        const marker = writeMigrationMarker(store.settings, {
          counts: { cards: verified.counts.cards, comments: verified.counts.comments, measurements: verified.counts.measurements },
        });
        return { counters, verified, marker };
      });
      report.applied = outcome.counters;
      report.db = outcome.verified.counts;
      report.marker = outcome.marker;
      report.reconciliation = appliedReconciliation({ ...outcome.verified, source: sourceCounts });
      report.events.created = outcome.counters.events.created + outcome.counters.settingsEvents;
      report.events.replayed = outcome.counters.events.replayed;
    } catch (error) {
      if (!(error instanceof ReconciliationError)) throw error;
      report.problems.push(...error.problems);
      report.applied = { ...error.counters, rolledBack: true };
      report.reconciliation = appliedReconciliation(error.verified);
      report.exitCode = 1;
    }
  } finally {
    store?.close();
  }
  return report;
}

// --- отчёт ----------------------------------------------------------------

const pad = (value, width) => String(value).padEnd(width);

/** Человекочитаемый отчёт: одна строка на факт, числа рядом с источником. */
export function renderReport(report) {
  const lines = [];
  const source = report.source ?? {};
  const applied = report.applied;
  lines.push('F миграция доски и журналов → ' + report.paths.db + ' (' + report.mode + ')');
  lines.push('  доска:          ' + report.paths.board);
  lines.push('  metrics-raw:    ' + report.paths.metrics);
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
      + '; колонки ' + applied.columns.created + '/' + applied.columns.replayed + '/' + applied.columns.existing);
    lines.push('Настройки: импортировано ' + applied.settings.created + ', повтор ' + applied.settings.replayed
      + ', уже были: ' + (applied.skippedSettings.join(', ') || 'нет'));
  } else if (report.mode === 'dry-run') {
    lines.push('');
    lines.push('План: карточки ' + (source.cards ?? 0) + ', комментарии ' + (source.comments ?? 0)
      + ', вложения ' + (source.attachments ?? 0) + ', замеры ' + (source.measurements ?? 0)
      + ', события ' + (source.events ?? 0) + ', настройки ' + (source.settings ?? 0) + '; записей ретро ' + (source.retroEntries ?? 0));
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
  const opts = { apply: false, json: false, help: false };
  const valueKeys = {
    '--db': 'dbFile', '--board': 'boardFile', '--metrics': 'metricsFile',
    '--retro': 'retroFile', '--process-config': 'processConfigFile', '--root': 'root',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') opts.apply = true;
    else if (arg === '--dry-run') opts.apply = false;
    else if (arg === '--json') opts.json = true;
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
