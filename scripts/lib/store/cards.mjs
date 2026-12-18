// Репозитории доски (k4636, k4721): колонки, карточки, комментарии, подтверждения,
// вложения и релизы. Весь SQL по ним живёт здесь.
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { nowIso } from './db.mjs';

export const CARD_STATUSES = Object.freeze(['running', 'suspended', 'blocked', 'waiting', 'done', 'failed']);
export const CARD_STATUS_REASONS = Object.freeze(['manual', 'release_block', 'prev', 'stop']);
export const CARD_PRIORITIES = Object.freeze(['P0', 'P1', 'P2', 'P3']);
export const RELEASE_STATUSES = Object.freeze(['preparing', 'running', 'blocked', 'pushing', 'done', 'cancelled']);
export const ATTACHMENT_MIME_TYPES = Object.freeze(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
export const ATTACHMENT_MAX_PER_CARD = 10;
export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;

// Поля карточки, которые можно менять через update: имя в API -> колонка в БД.
const CARD_PATCH_COLUMNS = Object.freeze({
  columnId: 'column_id',
  title: 'title',
  type: 'type',
  priority: 'priority',
  status: 'status',
  statusReason: 'status_reason',
  blockedReason: 'blocked_reason',
  complexity: 'complexity',
  estimateMin: 'estimate_min',
  dueAt: 'due_at',
  releaseId: 'release_id',
  parentId: 'parent_id',
  prevId: 'prev_id',
  orderNo: 'order_no',
  needsImages: 'needs_images',
  tags: 'tags_json',
  note: 'note',
  currentAgent: 'current_agent',
  currentModel: 'current_model',
  prUrl: 'pr_url',
  commitRef: 'commit_ref',
  legacySource: 'legacy_source',
  doneAt: 'done_at',
});

const parseJson = (text, fallback) => {
  if (text === null || text === undefined) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
};

const toColumn = (row) => (row
  ? { id: row.id, title: row.title, position: row.position, wipLimit: row.wip_limit }
  : null);

const toCard = (row) => (row
  ? {
    id: row.id,
    columnId: row.column_id,
    title: row.title,
    type: row.type,
    priority: row.priority,
    status: row.status,
    statusReason: row.status_reason,
    blockedReason: row.blocked_reason,
    complexity: row.complexity,
    estimateMin: row.estimate_min,
    dueAt: row.due_at,
    releaseId: row.release_id,
    parentId: row.parent_id,
    prevId: row.prev_id,
    orderNo: row.order_no,
    needsImages: Boolean(row.needs_images),
    tags: parseJson(row.tags_json, []),
    note: row.note,
    currentAgent: row.current_agent,
    currentModel: row.current_model,
    prUrl: row.pr_url,
    commitRef: row.commit_ref,
    legacySource: row.legacy_source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    doneAt: row.done_at,
  }
  : null);

const toComment = (row) => (row
  ? {
    id: String(row.id),
    cardId: row.card_id,
    author: row.author,
    source: row.source,
    text: row.text,
    requiresAck: Boolean(row.requires_ack),
    createdAt: row.created_at,
  }
  : null);

const toAttachment = (row) => (row
  ? {
    id: row.id,
    cardId: row.card_id,
    name: row.name,
    mime: row.mime,
    size: row.size,
    relPath: row.rel_path,
    addedBy: row.added_by,
    addedAt: row.added_at,
  }
  : null);

const toRelease = (row) => (row
  ? {
    id: row.id,
    name: row.name,
    sourceBranch: row.source_branch,
    releaseBranch: row.release_branch,
    targetBranch: row.target_branch,
    status: row.status,
    blocked: Boolean(row.blocked),
    blockReason: row.block_reason,
    scopeLockedAt: row.scope_locked_at,
    prUrl: row.pr_url,
    createdAt: row.created_at,
    pushedAt: row.pushed_at,
  }
  : null);

const toCheckRun = (row) => (row
  ? {
    id: Number(row.id),
    releaseId: row.release_id,
    name: row.name,
    ok: Boolean(row.ok),
    numbers: parseJson(row.numbers_json, {}),
    durationSec: row.duration_sec,
    ts: row.ts,
  }
  : null);

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

const requireInteger = (value, name) => {
  if (!Number.isInteger(value)) throw new TypeError(name + ': целое число обязательно');
  return value;
};

const requireEnum = (value, allowed, name) => {
  if (!allowed.includes(value)) throw new TypeError(name + ': одно из ' + allowed.join('|') + ', получено «' + value + '»');
  return value;
};

const optionalText = (value, name) => {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw new TypeError(name + ': строка или null');
  return value;
};

const optionalInteger = (value, name, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) => {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || value < min || value > max) throw new RangeError(name + ': целое ' + min + '..' + max + ' или null');
  return value;
};

const normalizeTags = (tags) => {
  if (!Array.isArray(tags) || tags.some((tag) => typeof tag !== 'string')) {
    throw new TypeError('cards.tags: массив строк обязателен');
  }
  return JSON.stringify(tags);
};

/** Значение поля карточки в форме колонки БД; незнакомое поле - ошибка, а не тихий no-op. */
function normalizeCardValue(key, value) {
  switch (key) {
    case 'columnId':
    case 'title':
      return requireText(value, 'cards.' + key);
    case 'type':
      // null из старых вызовов - это дефолт v3, а не нарушение NOT NULL
      return value === null || value === undefined ? 'feat' : requireText(value, 'cards.type');
    case 'priority':
      return value === null || value === undefined ? 'P2' : requireEnum(value, CARD_PRIORITIES, 'cards.priority');
    case 'status':
      return requireEnum(value, CARD_STATUSES, 'cards.status');
    case 'statusReason':
      return value === null ? null : requireEnum(value, CARD_STATUS_REASONS, 'cards.statusReason');
    case 'blockedReason':
    case 'dueAt':
    case 'currentAgent':
    case 'currentModel':
    case 'prUrl':
    case 'commitRef':
    case 'legacySource':
    case 'doneAt':
      return optionalText(value, 'cards.' + key);
    case 'note':
      return value === null || value === undefined ? '' : optionalText(value, 'cards.note');
    case 'releaseId':
    case 'parentId':
    case 'prevId':
      return optionalText(value, 'cards.' + key);
    case 'complexity':
      return optionalInteger(value, 'cards.complexity', { min: 1, max: 5 });
    case 'estimateMin':
      return optionalInteger(value, 'cards.estimateMin', { min: 0 });
    case 'orderNo':
      return optionalInteger(value, 'cards.orderNo', { min: 1 });
    case 'needsImages':
      if (value === null || value === undefined) return 0;
      return value ? 1 : 0;
    case 'tags':
      return normalizeTags(value);
    default:
      throw new TypeError('cards.' + key + ': неизвестное поле карточки');
  }
}

/** Частичное обновление карточки: меняются только переданные поля, updated_at - всегда. */
function patchCard(db, id, patch) {
  const entries = Object.entries(CARD_PATCH_COLUMNS)
    .filter(([key]) => patch[key] !== undefined)
    .map(([key, column]) => [column, normalizeCardValue(key, patch[key])]);
  if (!entries.length) return;
  const set = entries.map(([column]) => column + ' = ?').join(', ');
  const values = entries.map(([, value]) => value);
  db.prepare('UPDATE cards SET ' + set + ', updated_at = ? WHERE id = ?').run(...values, nowIso(), id);
}

/** Имя файла вложения: без разделителей пути и спецсимволов, расширение сохраняется. */
export function sanitizeAttachmentName(name) {
  const base = path.basename(String(name)).replace(/[^\p{L}\p{N}._-]+/gu, '_').replace(/^[._]+/, '');
  const safe = base.slice(0, 120);
  return safe || 'file';
}

export function createColumnsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM columns WHERE id = ?');
  const listStmt = db.prepare('SELECT * FROM columns ORDER BY position, id');
  const upsertStmt = db.prepare(
    'INSERT INTO columns (id, title, position, wip_limit) VALUES (?, ?, ?, ?) '
    + 'ON CONFLICT(id) DO UPDATE SET title = excluded.title, position = excluded.position, wip_limit = excluded.wip_limit',
  );
  const removeStmt = db.prepare('DELETE FROM columns WHERE id = ?');

  return {
    get: (id) => toColumn(getStmt.get(id)),
    list: () => listStmt.all().map(toColumn),
    /** Создать колонку или обновить её порядок/лимит (доска приходит целиком). */
    save({ id, title, position, wipLimit = null }) {
      requireText(id, 'columns.id');
      requireText(title, 'columns.title');
      requireInteger(position, 'columns.position');
      if (wipLimit !== null) requireInteger(wipLimit, 'columns.wipLimit');
      upsertStmt.run(id, title, position, wipLimit);
      return toColumn(getStmt.get(id));
    },
    /** Удаление колонки с карточками отклоняет внешний ключ, а не тихая потеря данных. */
    remove: (id) => removeStmt.run(id).changes > 0,
  };
}

export function createCardsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM cards WHERE id = ?');
  const listStmt = db.prepare('SELECT * FROM cards ORDER BY created_at, id');
  const listByColumnStmt = db.prepare('SELECT * FROM cards WHERE column_id = ? ORDER BY created_at, id');
  const listChildrenStmt = db.prepare('SELECT * FROM cards WHERE parent_id = ? ORDER BY order_no, created_at, id');
  const countByColumnStmt = db.prepare('SELECT COUNT(*) AS n FROM cards WHERE column_id = ?');
  const maxOrderStmt = db.prepare('SELECT COALESCE(MAX(order_no), 0) AS n FROM cards WHERE parent_id = ?');
  const insertStmt = db.prepare(
    'INSERT INTO cards (id, column_id, title, type, priority, status, status_reason, blocked_reason, complexity, '
    + 'estimate_min, due_at, release_id, parent_id, prev_id, order_no, needs_images, tags_json, note, current_agent, '
    + 'current_model, pr_url, commit_ref, legacy_source, created_at, updated_at, done_at) '
    + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const removeStmt = db.prepare('DELETE FROM cards WHERE id = ?');
  const insertCommentStmt = db.prepare(
    'INSERT INTO card_comments (id, card_id, author, source, text, requires_ack, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  const getCommentStmt = db.prepare('SELECT * FROM card_comments WHERE id = ?');
  const listCommentsStmt = db.prepare('SELECT * FROM card_comments WHERE card_id = ? ORDER BY created_at, id');
  const listUnackedStmt = db.prepare(
    'SELECT * FROM card_comments WHERE requires_ack = 1 AND (card_id = ? OR ? IS NULL) '
    + 'AND NOT EXISTS (SELECT 1 FROM card_comment_acks a WHERE a.comment_id = card_comments.id AND a.agent = ?) '
    + 'ORDER BY created_at, id',
  );
  const insertAckStmt = db.prepare('INSERT OR IGNORE INTO card_comment_acks (comment_id, agent, acked_at) VALUES (?, ?, ?)');
  const listAcksStmt = db.prepare('SELECT * FROM card_comment_acks WHERE comment_id = ? ORDER BY agent');
  const removeCommentStmt = db.prepare('DELETE FROM card_comments WHERE id = ?');
  const getAttachmentStmt = db.prepare('SELECT * FROM attachments WHERE id = ?');
  const listAttachmentsStmt = db.prepare('SELECT * FROM attachments WHERE card_id = ? ORDER BY added_at, id');
  const countAttachmentsStmt = db.prepare('SELECT COUNT(*) AS n FROM attachments WHERE card_id = ?');
  const insertAttachmentStmt = db.prepare(
    'INSERT INTO attachments (id, card_id, name, mime, size, rel_path, added_by, added_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const removeAttachmentStmt = db.prepare('DELETE FROM attachments WHERE id = ?');

  return {
    get: (id) => toCard(getStmt.get(id)),
    list: () => listStmt.all().map(toCard),
    listByColumn: (columnId) => listByColumnStmt.all(columnId).map(toCard),
    /** Дети эпика в порядке order_no (стек карточек одной ветки). */
    listChildren: (parentId) => listChildrenStmt.all(requireText(parentId, 'cards.parentId')).map(toCard),
    countByColumn: (columnId) => Number(countByColumnStmt.get(columnId).n),
    /** Следующий свободный order_no внутри эпика. */
    nextOrderNo: (parentId) => Number(maxOrderStmt.get(parentId ?? null).n) + 1,
    create({
      id, columnId, title, type = 'feat', priority = 'P2', status = 'waiting', statusReason = null,
      blockedReason = null, complexity = null, estimateMin = null, dueAt = null, releaseId = null,
      parentId = null, prevId = null, orderNo = null, needsImages = false, tags = [], note = '',
      currentAgent = null, currentModel = null, prUrl = null, commitRef = null, legacySource = null,
      createdAt = nowIso(), doneAt = null,
    }) {
      requireText(id, 'cards.id');
      requireText(columnId, 'cards.columnId');
      requireText(title, 'cards.title');
      if (parentId !== null && parentId === id) throw new TypeError('cards.parentId: карточка не может быть родителем самой себе');
      insertStmt.run(
        id, columnId, title,
        normalizeCardValue('type', type), normalizeCardValue('priority', priority),
        normalizeCardValue('status', status), normalizeCardValue('statusReason', statusReason),
        normalizeCardValue('blockedReason', blockedReason), normalizeCardValue('complexity', complexity),
        normalizeCardValue('estimateMin', estimateMin), normalizeCardValue('dueAt', dueAt),
        normalizeCardValue('releaseId', releaseId), normalizeCardValue('parentId', parentId),
        normalizeCardValue('prevId', prevId), normalizeCardValue('orderNo', orderNo),
        normalizeCardValue('needsImages', needsImages), normalizeCardValue('tags', tags),
        normalizeCardValue('note', note ?? ''), normalizeCardValue('currentAgent', currentAgent),
        normalizeCardValue('currentModel', currentModel), normalizeCardValue('prUrl', prUrl),
        normalizeCardValue('commitRef', commitRef), normalizeCardValue('legacySource', legacySource),
        createdAt, createdAt, normalizeCardValue('doneAt', doneAt),
      );
      return toCard(getStmt.get(id));
    },
    update(id, patch = {}) {
      if (patch.parentId !== undefined && patch.parentId === id) {
        throw new TypeError('cards.parentId: карточка не может быть родителем самой себе');
      }
      patchCard(db, id, patch);
      return toCard(getStmt.get(id));
    },
    move(id, columnId) {
      requireText(columnId, 'cards.columnId');
      patchCard(db, id, { columnId });
      return toCard(getStmt.get(id));
    },
    /** Боковое состояние карточки: status и причина (manual|release_block|prev|stop). */
    setStatus(id, status, statusReason = null) {
      patchCard(db, id, { status, statusReason });
      return toCard(getStmt.get(id));
    },
    complete(id, doneAt = nowIso()) {
      patchCard(db, id, { doneAt, status: 'done' });
      return toCard(getStmt.get(id));
    },
    /** Удаление карточки каскадом удаляет её комментарии и вложения (см. schema.sql). */
    remove: (id) => removeStmt.run(id).changes > 0,
    addComment({ cardId, author, source = 'agent', text, requiresAck = false, id = randomUUID(), createdAt = nowIso() }) {
      requireText(cardId, 'card_comments.cardId');
      requireText(author, 'card_comments.author');
      requireText(text, 'card_comments.text');
      if (source !== 'human' && source !== 'agent') throw new TypeError("card_comments.source: 'human' или 'agent'");
      insertCommentStmt.run(String(id), cardId, author, source, text, requiresAck ? 1 : 0, createdAt);
      return toComment(getCommentStmt.get(String(id)));
    },
    listComments: (cardId) => listCommentsStmt.all(cardId).map(toComment),
    /** Удаление комментария по id: подтверждения прочтения уходят каскадом (schema.sql). */
    deleteComment(commentId) {
      requireText(commentId, 'card_comments.id');
      const comment = toComment(getCommentStmt.get(commentId));
      if (!comment) return null;
      removeCommentStmt.run(commentId);
      return comment;
    },
    /** Комментарии с requires_ack без подтверждения агента: cardId=null - по всем карточкам. */
    listUnacked: (agent, cardId = null) => listUnackedStmt.all(cardId, cardId, requireText(agent, 'card_comment_acks.agent')).map(toComment),
    /** Подтверждение идемпотентно: повторный ack того же агента не ошибка и не дубликат. */
    ackComment(commentId, agent, ackedAt = nowIso()) {
      requireText(commentId, 'card_comment_acks.commentId');
      requireText(agent, 'card_comment_acks.agent');
      insertAckStmt.run(commentId, agent, ackedAt);
      return listAcksStmt.all(commentId).map((row) => ({ commentId: row.comment_id, agent: row.agent, ackedAt: row.acked_at }));
    },
    listAcks(commentId) {
      requireText(commentId, 'card_comment_acks.commentId');
      return listAcksStmt.all(commentId).map((row) => ({ commentId: row.comment_id, agent: row.agent, ackedAt: row.acked_at }));
    },
    /**
     * Метаданные вложения: файл кладётся вызывающим сервисом по relPath, наружу отдаётся id.
     * Лимиты §6.5 - 10 на карточку, 5 МБ, png/jpeg/webp/gif - проверяются здесь.
     */
    addAttachment({ cardId, name, mime, size, addedBy = 'agent', addedAt = nowIso() }) {
      requireText(cardId, 'attachments.cardId');
      requireText(name, 'attachments.name');
      requireText(addedBy, 'attachments.addedBy');
      requireEnum(mime, ATTACHMENT_MIME_TYPES, 'attachments.mime');
      if (!Number.isInteger(size) || size < 0 || size > ATTACHMENT_MAX_BYTES) {
        throw new RangeError('attachments.size: целое 0..' + ATTACHMENT_MAX_BYTES + ' байт');
      }
      if (Number(countAttachmentsStmt.get(cardId).n) >= ATTACHMENT_MAX_PER_CARD) {
        throw new RangeError('attachments: не больше ' + ATTACHMENT_MAX_PER_CARD + ' файлов на карточку');
      }
      const id = randomUUID();
      const relPath = path.posix.join('.dsh', 'attachments', cardId, id + '-' + sanitizeAttachmentName(name));
      insertAttachmentStmt.run(id, cardId, name, mime, size, relPath, addedBy, addedAt);
      return toAttachment(getAttachmentStmt.get(id));
    },
    getAttachment: (id) => toAttachment(getAttachmentStmt.get(id)),
    listAttachments: (cardId) => listAttachmentsStmt.all(cardId).map(toAttachment),
    /** Удаляет только запись: сам файл вложения убирает сервис, у store нет прав на файлы. */
    removeAttachment: (id) => removeAttachmentStmt.run(id).changes > 0,
    releases: createReleasesRepository(db),
  };
}

/** Релизы и их проверки: доска release-режима (§6.1 releases/release_check_runs). */
export function createReleasesRepository(db) {
  const getStmt = db.prepare('SELECT * FROM releases WHERE id = ?');
  const listStmt = db.prepare('SELECT * FROM releases ORDER BY created_at, id');
  const insertStmt = db.prepare(
    'INSERT INTO releases (id, name, source_branch, release_branch, target_branch, status, blocked, block_reason, '
    + 'scope_locked_at, pr_url, created_at, pushed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const insertCheckStmt = db.prepare(
    'INSERT INTO release_check_runs (release_id, name, ok, numbers_json, duration_sec, ts) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const getCheckStmt = db.prepare('SELECT * FROM release_check_runs WHERE id = ?');
  const listChecksStmt = db.prepare('SELECT * FROM release_check_runs WHERE release_id = ? ORDER BY ts, id');

  const checkBranch = (releaseBranch, targetBranch) => {
    requireText(releaseBranch, 'releases.releaseBranch');
    requireText(targetBranch, 'releases.targetBranch');
    if (releaseBranch === targetBranch) throw new TypeError('releases: releaseBranch и targetBranch должны различаться');
  };

  return {
    create({
      id, name, sourceBranch, releaseBranch, targetBranch, status = 'preparing', blocked = false,
      blockReason = null, scopeLockedAt = null, prUrl = null, createdAt = nowIso(), pushedAt = null,
    }) {
      requireText(id, 'releases.id');
      requireText(name, 'releases.name');
      requireText(sourceBranch, 'releases.sourceBranch');
      checkBranch(releaseBranch, targetBranch);
      requireEnum(status, RELEASE_STATUSES, 'releases.status');
      insertStmt.run(
        id, name, sourceBranch, releaseBranch, targetBranch, status, blocked ? 1 : 0, blockReason,
        scopeLockedAt, prUrl, createdAt, pushedAt,
      );
      return toRelease(getStmt.get(id));
    },
    get: (id) => toRelease(getStmt.get(id)),
    list: () => listStmt.all().map(toRelease),
    update(id, patch = {}) {
      const columns = {
        name: 'name', sourceBranch: 'source_branch', releaseBranch: 'release_branch', targetBranch: 'target_branch',
        status: 'status', blocked: 'blocked', blockReason: 'block_reason', scopeLockedAt: 'scope_locked_at',
        prUrl: 'pr_url', pushedAt: 'pushed_at',
      };
      const entries = [];
      for (const [key, column] of Object.entries(columns)) {
        if (patch[key] === undefined) continue;
        let value = patch[key];
        if (key === 'status') value = requireEnum(value, RELEASE_STATUSES, 'releases.status');
        if (key === 'blocked') value = value ? 1 : 0;
        if (['name', 'sourceBranch', 'releaseBranch', 'targetBranch'].includes(key)) value = requireText(value, 'releases.' + key);
        if (['blockReason', 'scopeLockedAt', 'prUrl', 'pushedAt'].includes(key)) value = optionalText(value, 'releases.' + key);
        entries.push([column, value]);
      }
      if (!entries.length) return toRelease(getStmt.get(id));
      const current = toRelease(getStmt.get(id));
      if (!current) return null;
      const nextRelease = entries.find(([column]) => column === 'release_branch')?.[1] ?? current.releaseBranch;
      const nextTarget = entries.find(([column]) => column === 'target_branch')?.[1] ?? current.targetBranch;
      checkBranch(nextRelease, nextTarget);
      const set = entries.map(([column]) => column + ' = ?').join(', ');
      db.prepare('UPDATE releases SET ' + set + ' WHERE id = ?').run(...entries.map(([, value]) => value), id);
      return toRelease(getStmt.get(id));
    },
    /** Проверка релиза: числа хранятся JSON-объектом, ok - булево в API и 0/1 в БД. */
    addCheckRun({ releaseId, name, ok, numbers = {}, durationSec = null, ts = nowIso() }) {
      requireText(releaseId, 'release_check_runs.releaseId');
      requireText(name, 'release_check_runs.name');
      if (!Number.isInteger(durationSec) && durationSec !== null) throw new TypeError('release_check_runs.durationSec: целое или null');
      const result = insertCheckStmt.run(releaseId, name, ok ? 1 : 0, JSON.stringify(numbers ?? {}), durationSec, ts);
      return toCheckRun(getCheckStmt.get(result.lastInsertRowid));
    },
    listCheckRuns: (releaseId) => listChecksStmt.all(requireText(releaseId, 'release_check_runs.releaseId')).map(toCheckRun),
  };
}
