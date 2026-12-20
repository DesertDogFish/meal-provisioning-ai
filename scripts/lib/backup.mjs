/**
 * k4925: обслуживание хранилища оркестратора (§6.6) - backup, prune, restore.
 *
 *   backup({ store, now })   - VACUUM INTO .dsh/backups/<ts>/orchestrator.db + attachments.json,
 *                              integrity_check копии (битая удаляется, BACKUP_INVALID), окно storage.backupKeep,
 *                              событие backup_created (sizeBytesBefore/After; путь - только в лог)
 *   prune({ store, now, maxBytes, keepDays }) - события/замеры старше keepDays, затем самые старые
 *                              до maxBytes; удалённое - JSONL в .dsh/archive/<YYYY-MM>/, событие prune_run
 *   restore({ store, path, confirm }) - проверка копии (integrity_check, версия схемы, reconcile на
 *                              копии); без confirm - только отчёт, с confirm - подмена БД + reconcile после
 *
 * Пороги - из настроек (O.6): storage.maxDbBytes, storage.eventsDays/measurementDays, storage.pruneToMb,
 * storage.backupKeep - окно копий (prune применяет его и отчитывается keep в prune_run).
 * Warn- и prune-пороги §6.6 (700/900 МБ) в реестре O.6 не заведены: они живут конфигом storageLevel,
 * а не магическими числами в логике.
 *
 * Почему SQL здесь, а не в store: prune удаляет старые строки журналов, а репозитории append-only и
 * метода удаления у них нет; backup/restore работают с файлом БД целиком (VACUUM INTO, подмена файла),
 * что вне доменного API хранилища. Доменные записи после prune идут через store.events.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { openStore } from '../../dsh-orchestrator/lib/store/index.mjs';
import {
  BACKUP_KEEP, DEFAULT_BUSY_TIMEOUT_MS, SCHEMA_VERSION, backupsDir, tableExists,
} from '../../dsh-orchestrator/lib/store/db.mjs';
import { pruneEvents, retentionReport } from '../../dsh-orchestrator/lib/store/prune.mjs';
import { TICK_KINDS, tick } from '../../dsh-orchestrator/lib/services/tick.mjs';

/* ---------- константы ---------- */

export const MIB = 1024 * 1024;
export const DAY_MS = 86400000;
/** Минимум storage.maxDbBytes в реестре O.6: сам лимит проверяет слой настроек, здесь - справка. */
export const STORAGE_MIN_BYTES = 256 * MIB;
export const BACKUP_DB_NAME = 'orchestrator.db';
export const ATTACHMENTS_INDEX_NAME = 'attachments.json';
export const ARCHIVE_DIR_NAME = 'archive';
/** Окно агрегатов метрик (§6.6): prune по объёму не трогает строки моложе этого срока. */
export const MIN_KEEP_DAYS = 30;
/** Пачка удаления: один SELECT и один архивный дописываемый блок, транзакция БД не держится часами. */
export const BATCH_ROWS = 500;
/**
 * Период ретенции в запусках backup (§6.6): возраст событий проверяется не на каждой копии,
 * а раз в N запусков. Номер запуска выводится из числа событий backup_created.
 */
export const BACKUP_RETENTION_EVERY = 10;
/**
 * Версия правил для событий обслуживания: тот же дефолт, что у тика (v1). Импортировать его из
 * tick.mjs нельзя: тик позже импортирует prune, и чтение константы на этапе загрузки дало бы цикл.
 */
export const DEFAULT_RULES_VERSION = 'v1';

/**
 * Дефолты O.6 и §6.6. storage.maxDbBytes: реестр допускает 256 МБ..1 ГБ, дефолт - жёсткий лимит
 * владельца 1 ГБ (§6.6). warn/prune-триггер - числа §6.6; storage.pruneToMb - цель prune.
 */
export const DEFAULT_STORAGE_LIMITS = Object.freeze({
  maxBytes: 1024 * MIB,
  warnBytes: 700 * MIB,
  pruneTriggerBytes: 900 * MIB,
  pruneTargetBytes: 700 * MIB,
  eventsDays: 180,
  measurementDays: 365,
  // k5140: возраст событий для retention-прuneа; 0 - хранить всё.
  retentionDays: 90,
});

/** Виды событий из реестра O.2 (своих kind сервис не вводит). */
export const BACKUP_KINDS = Object.freeze({ backupCreated: 'backup_created', pruneRun: 'prune_run' });

export const ERROR_CODES = Object.freeze({
  BACKUP_NOT_FOUND: 'BACKUP_NOT_FOUND',
  BACKUP_UNREADABLE: 'BACKUP_UNREADABLE',
  BACKUP_INVALID: 'BACKUP_INVALID',
  SCHEMA_NEWER_THAN_CODE: 'SCHEMA_NEWER_THAN_CODE',
  RECONCILE_FAILED: 'RECONCILE_FAILED',
  RESTORE_FAILED: 'RESTORE_FAILED',
});

export class BackupError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BackupError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new BackupError(code, message);
};

/* ---------- общие помощники ---------- */

const toDate = (now) => {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) throw new TypeError('backup.now: не разбирается как дата');
  return date;
};

/** Имя каталога копии: ISO-время без символов, запрещённых в путях Windows; порядок - хронологический. */
const stampOf = (iso) => iso.replace(/[:.]/g, '-');

/** Свободное имя каталога: одна и та же миллисекунда не должна затирать предыдущий снимок. */
function uniqueDir(dir) {
  let candidate = dir;
  for (let n = 1; fs.existsSync(candidate); n += 1) candidate = dir + '-' + n;
  return candidate;
}

function requireStore(store, repositories) {
  if (!store || typeof store.file !== 'string' || !store.file) {
    throw new TypeError('backup.store: нужен открытый store (openStore) с путём файла БД');
  }
  for (const name of repositories) {
    if (!store[name]) throw new TypeError('backup.store: нет репозитория ' + name);
  }
  return store;
}

/**
 * Короткоживущее соединение для обслуживания файла: миграции не гоняются (снимок не должен
 * порождать ещё один backup), WAL не переключается - только ожидание чужой блокировки.
 */
function openMaintenanceDb(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout = ' + DEFAULT_BUSY_TIMEOUT_MS);
  return db;
}

/** Заголовок файла SQLite: отличает «не БД» (BACKUP_UNREADABLE) от «битая БД» (BACKUP_INVALID). */
const SQLITE_HEADER = 'SQLite format 3\u0000';

function isSqliteFile(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
  } catch {
    return false;
  }
  try {
    const header = Buffer.alloc(SQLITE_HEADER.length);
    const read = fs.readSync(fd, header, 0, header.length, 0);
    return read === header.length && header.toString('latin1') === SQLITE_HEADER;
  } finally {
    fs.closeSync(fd);
  }
}

/** PRAGMA integrity_check открытой БД: ['ok'] или список проблем; исключение чтения - тоже проблема. */
function integrityProblems(db) {
  try {
    const rows = db.prepare('PRAGMA integrity_check').all();
    const problems = rows.map((row) => String(Object.values(row)[0] ?? ''));
    return problems.length ? problems : ['integrity_check: пустой ответ'];
  } catch (error) {
    return ['integrity_check не выполнился: ' + error.message];
  }
}

const integrityOk = (problems) => problems.length === 1 && problems[0] === 'ok';

/** Отказ BACKUP_INVALID с числами: сколько проблем и первые из них, а не одна строка. */
function failIntegrity(context, problems) {
  const shown = problems.slice(0, 5).join('; ');
  const rest = problems.length > 5 ? ' … и ещё ' + (problems.length - 5) : '';
  fail(ERROR_CODES.BACKUP_INVALID, context + ': integrity_check: ' + problems.length + ' проблем: ' + shown + rest);
}

/**
 * Проверка только что снятой копии (после VACUUM INTO): битый снимок удаляется сразу - окно копий
 * и restore не должны видеть файл, который не открылся бы как БД.
 */
export function assertCopyIntegrity(file) {
  let copy;
  try {
    copy = new DatabaseSync(file, { readOnly: true });
  } catch (error) {
    fs.rmSync(file, { force: true, maxRetries: 5, retryDelay: 50 });
    fail(ERROR_CODES.BACKUP_INVALID, 'backup: копия не открывается (' + file + '): ' + error.message);
  }
  let problems;
  try {
    problems = integrityProblems(copy);
  } finally {
    copy.close();
  }
  if (!integrityOk(problems)) {
    fs.rmSync(file, { force: true, maxRetries: 5, retryDelay: 50 });
    failIntegrity('backup: копия ' + path.basename(file), problems);
  }
}

/** Размер БД по §6.6: PRAGMA page_count × page_size (не размер файла на диске). */
export function dbSize(db) {
  const pages = Number(db.prepare('PRAGMA page_count').get().page_count);
  const pageSize = Number(db.prepare('PRAGMA page_size').get().page_size);
  return pages * pageSize;
}

/** Логический размер без свободных страниц: по нему prune решает, достиг ли цели, до VACUUM. */
function logicalSize(db, pageSize) {
  const pages = Number(db.prepare('PRAGMA page_count').get().page_count);
  const free = Number(db.prepare('PRAGMA freelist_count').get().freelist_count);
  return (pages - free) * pageSize;
}

/* ---------- пороги из настроек ---------- */

const readSetting = (source, key, fallback) => {
  if (!source) return fallback;
  if (typeof source.get === 'function') return source.get(key, fallback);
  return source[key] ?? fallback;
};

/** Границы окна копий: тот же диапазон у реестра storage.backupKeep (store/settings.mjs). */
export const BACKUP_KEEP_MIN = 1;
export const BACKUP_KEEP_MAX = 100;

/**
 * Окно копий: storage.backupKeep из настроек O.6, fallback - константа §6.6 (BACKUP_KEEP).
 * Явный override сильнее настройки (ручной вызов); вне 1..100 - ошибка, а не тихое обрезание.
 */
export function backupKeep(settings = null, override = undefined) {
  const keep = Number(override ?? readSetting(settings, 'storage.backupKeep', BACKUP_KEEP));
  if (!Number.isInteger(keep) || keep < BACKUP_KEEP_MIN || keep > BACKUP_KEEP_MAX) {
    throw new RangeError('backup.keep: целое ' + BACKUP_KEEP_MIN + '..' + BACKUP_KEEP_MAX + ', получено ' + keep);
  }
  return keep;
}

/**
 * Эффективные пороги: настройки O.6 (source - репозиторий settings или обычный объект ключ→значение)
 * поверх дефолтов, явные overrides - поверх настроек. warn/триггер не могут быть больше лимита.
 */
export function storageLimits(settings = null, overrides = {}) {
  const maxBytes = Number(overrides.maxBytes ?? readSetting(settings, 'storage.maxDbBytes', DEFAULT_STORAGE_LIMITS.maxBytes));
  const pruneToMb = Number(overrides.pruneToMb ?? readSetting(settings, 'storage.pruneToMb', DEFAULT_STORAGE_LIMITS.pruneTargetBytes / MIB));
  const eventsDays = Number(overrides.eventsDays ?? readSetting(settings, 'storage.eventsDays', DEFAULT_STORAGE_LIMITS.eventsDays));
  const measurementDays = Number(overrides.measurementDays ?? readSetting(settings, 'storage.measurementDays', DEFAULT_STORAGE_LIMITS.measurementDays));
  const retentionDays = Number(overrides.retentionDays ?? readSetting(settings, 'storage.retentionDays', DEFAULT_STORAGE_LIMITS.retentionDays));
  if (!Number.isFinite(maxBytes) || maxBytes < STORAGE_MIN_BYTES) {
    throw new RangeError('storage.maxDbBytes: минимум ' + STORAGE_MIN_BYTES + ' байт (O.6), получено ' + maxBytes);
  }
  const limits = {
    maxBytes,
    warnBytes: Math.min(Number(overrides.warnBytes ?? DEFAULT_STORAGE_LIMITS.warnBytes), maxBytes),
    pruneTriggerBytes: Math.min(Number(overrides.pruneTriggerBytes ?? DEFAULT_STORAGE_LIMITS.pruneTriggerBytes), maxBytes),
    pruneTargetBytes: Math.min(pruneToMb * MIB, maxBytes),
    eventsDays,
    measurementDays,
    retentionDays,
  };
  for (const [key, value] of Object.entries(limits)) {
    if (!Number.isFinite(value) || value < 0) throw new TypeError('storageLimits.' + key + ': неотрицательное число');
  }
  return limits;
}

/** Уровень хранилища для тика: ok | warn | prune. Пороги - из config, не из литералов в коде. */
export function storageLevel(sizeBytes, limits = DEFAULT_STORAGE_LIMITS) {
  const size = Number(sizeBytes);
  if (!Number.isFinite(size) || size < 0) throw new TypeError('storageLevel.sizeBytes: неотрицательное число');
  if (size >= limits.pruneTriggerBytes) return 'prune';
  if (size >= limits.warnBytes) return 'warn';
  return 'ok';
}

/* ---------- backup ---------- */

/** Индекс вложений: файлы лежат вне БД, поэтому копия БД без него не описывает хранилище. */
function writeAttachmentIndex(db, dir, { createdAt }) {
  const rows = tableExists(db, 'attachments')
    ? db.prepare('SELECT id, card_id, name, mime, size, rel_path, added_by, added_at FROM attachments ORDER BY card_id, id').all()
    : [];
  const attachments = rows.map((row) => ({
    id: row.id, cardId: row.card_id, name: row.name, mime: row.mime, size: row.size,
    relPath: row.rel_path, addedBy: row.added_by, addedAt: row.added_at,
  }));
  fs.writeFileSync(
    path.join(dir, ATTACHMENTS_INDEX_NAME),
    JSON.stringify({ createdAt, count: attachments.length, attachments }, null, 2) + '\n',
    'utf8',
  );
  return { count: attachments.length };
}

/**
 * Один снимок: каталог с консистентной копией БД (VACUUM INTO учитывает WAL), проверенной
 * integrity_check, и индексом вложений. Битый каталог не остаётся: копия удаляется целиком.
 * Экспортируется для теста отказа: битый вывод VACUUM INTO иначе не воспроизвести.
 */
export function createSnapshot(db, dir, { createdAt }) {
  fs.mkdirSync(dir, { recursive: true });
  const dbFile = path.join(dir, BACKUP_DB_NAME);
  try {
    db.prepare('VACUUM INTO ?').run(dbFile);
    assertCopyIntegrity(dbFile);
    const index = writeAttachmentIndex(db, dir, { createdAt });
    return { dir, dbFile, sizeBytes: fs.statSync(dbFile).size, attachments: index.count };
  } catch (error) {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    throw error;
  }
}

/**
 * Окно копий: оставить keep самых свежих каталогов снимков и удалить остальные. Имя - ISO-время,
 * поэтому обратная сортировка строк = от новых к старым. Плоские .db-копии миграций (db.mjs)
 * не трогаются: у них своё окно и своя роль - откат схемы.
 */
export function pruneBackupEntries(dir, keep = BACKUP_KEEP) {
  if (!Number.isInteger(keep) || keep < 1) throw new TypeError('pruneBackups.keep: целое >= 1');
  if (!fs.existsSync(dir)) return { kept: 0, removed: 0 };
  const names = fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{4}-\d{2}-\d{2}T/.test(entry.name))
    .map((entry) => entry.name)
    .sort()
    .reverse();
  const removed = names.slice(keep);
  for (const name of removed) fs.rmSync(path.join(dir, name), { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  return { kept: names.length - removed.length, removed: removed.length };
}

/** Номер текущего запуска backup: число прошлых backup_created + 1. */
function nextBackupRunNumber(db) {
  return Number(db.prepare('SELECT COUNT(*) AS n FROM events WHERE kind = ?').get(BACKUP_KINDS.backupCreated).n) + 1;
}

/**
 * Ретенция журнала раз в pruneEvery запусков (k5140): dry-run по умолчанию, удаление - только apply.
 * Номер запуска выводится из событий backup_created; retention может удалить старые из них, и тогда
 * фаза сдвинется - постоянный счётчик запусков это отдельная карточка, не тихая правка здесь.
 */
function retentionForBackup(db, { store, now, runNumber, pruneEvery, apply, retentionDays }) {
  if (pruneEvery === 0 || runNumber % pruneEvery !== 0) return null;
  const days = Number(retentionDays ?? storageLimits(store.settings).retentionDays);
  if (!Number.isInteger(days) || days < 0) throw new TypeError('backup.retentionDays: целое >= 0');
  if (days === 0) return { days, skipped: true, dryRun: apply !== true, reason: 'storage.retentionDays=0: хранить всё' };
  const sizeBytesBefore = dbSize(db);
  const result = pruneEvents(db, { beforeMs: now.getTime() - days * DAY_MS, dryRun: apply !== true });
  // VACUUM вне транзакции pruneEvents: иначе свободные страницы оставят прежний размер БД.
  if (!result.dryRun && result.removedRows > 0) db.exec('VACUUM');
  const sizeBytesAfter = dbSize(db);
  const report = retentionReport({ ...result, days });
  console.log('retention: ' + report);
  return { days, ...result, sizeBytesBefore, sizeBytesAfter, report };
}

/**
 * Снимок БД с индексом вложений в .dsh/backups/<ts>/; окно - storage.backupKeep (§6.6, Q12; 7 по умолчанию).
 * Событие backup_created получает sizeBytesBefore/After; путь снимка печатается в лог и в событие
 * не попадает (O.2: path - только в лог, не в UI-ответ).
 * Раз в pruneEvery запусков после снимка идёт ретенция журнала (k5140): сухой прогон по умолчанию,
 * apply: true (CLI --apply) удаляет и пишет prune_run с removedRows и размерами до/после.
 */
export function backup({
  store, now = new Date(), keep, rulesVersion = DEFAULT_RULES_VERSION,
  pruneEvery = BACKUP_RETENTION_EVERY, apply = false, retentionDays,
} = {}) {
  requireStore(store, ['events']);
  const windowKeep = backupKeep(store.settings, keep);
  if (!Number.isInteger(pruneEvery) || pruneEvery < 0) throw new TypeError('backup.pruneEvery: целое >= 0');
  if (typeof apply !== 'boolean') throw new TypeError('backup.apply: true или false');
  const date = toDate(now);
  const ts = date.toISOString();
  const root = backupsDir(store.file);
  const dir = uniqueDir(path.join(root, stampOf(ts)));
  const db = openMaintenanceDb(store.file);
  let snapshot;
  let sizeBytesBefore;
  let retention;
  try {
    sizeBytesBefore = dbSize(db);
    const runNumber = nextBackupRunNumber(db);
    snapshot = createSnapshot(db, dir, { createdAt: ts });
    // После снимка: состояние до удаления уже сохранено копией.
    retention = retentionForBackup(db, { store, now: date, runNumber, pruneEvery, apply, retentionDays });
  } catch (error) {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    throw error;
  }
  db.close();
  const window = pruneBackupEntries(root, windowKeep);
  let retentionEvent = null;
  if (retention && !retention.skipped && !retention.dryRun) {
    retentionEvent = store.events.append({
      kind: BACKUP_KINDS.pruneRun,
      ts,
      actor: 'system',
      rulesVersion,
      payload: {
        sizeBytesBefore: retention.sizeBytesBefore,
        sizeBytesAfter: retention.sizeBytesAfter,
        removedRows: retention.removedRows,
      },
    });
  }
  const event = store.events.append({
    kind: BACKUP_KINDS.backupCreated,
    ts,
    actor: 'system',
    rulesVersion,
    payload: { sizeBytesBefore, sizeBytesAfter: snapshot.sizeBytes },
  });
  console.log('backup: ' + snapshot.dbFile);
  return {
    path: snapshot.dbFile,
    sizeBytesBefore,
    sizeBytesAfter: snapshot.sizeBytes,
    attachments: snapshot.attachments,
    kept: window.kept,
    removed: window.removed,
    keep: windowKeep,
    event,
    retention: retention ? { ...retention, event: retentionEvent } : null,
  };
}

/* ---------- prune ---------- */

/** Удалённые строки не теряются: JSONL по таблице и месяцу, дописывается между прогонами. */
function archiveRows({ archiveRoot, table, rows, tsField, archived }) {
  const byMonth = new Map();
  for (const row of rows) {
    const month = String(row[tsField] ?? '').slice(0, 7) || 'unknown';
    if (!byMonth.has(month)) byMonth.set(month, []);
    byMonth.get(month).push(row);
  }
  for (const [month, list] of byMonth) {
    const dir = path.join(archiveRoot, month);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, table + '.jsonl');
    fs.appendFileSync(file, list.map((row) => JSON.stringify(row)).join('\n') + '\n', 'utf8');
    archived.set(file, (archived.get(file) ?? 0) + list.length);
  }
}

function deleteByIds(db, table, ids) {
  const statement = db.prepare('DELETE FROM ' + table + ' WHERE id = ?');
  let removed = 0;
  for (const id of ids) removed += Number(statement.run(id).changes);
  return removed;
}

/** Самая старая пачка строк таблицы, которые ещё можно удалить (моложе floor - неприкосновенны). */
function oldestEligible(db, table, tsField, floorIso) {
  const rows = db.prepare(
    'SELECT * FROM ' + table + ' WHERE ' + tsField + ' < ? ORDER BY ' + tsField + ' ASC, id ASC LIMIT ' + BATCH_ROWS,
  ).all(floorIso);
  return rows.length ? { table, tsField, rows } : null;
}

/** Пачки старше cutoff: архив пишется до удаления, поэтому сбой удаления не теряет строки. */
function removeOlderThan(db, { table, tsField, cutoff, archiveRoot, archived }) {
  let removed = 0;
  for (;;) {
    const rows = db.prepare(
      'SELECT * FROM ' + table + ' WHERE ' + tsField + ' < ? ORDER BY ' + tsField + ' ASC, id ASC LIMIT ' + BATCH_ROWS,
    ).all(cutoff);
    if (!rows.length) return removed;
    archiveRows({ archiveRoot, table, rows, tsField, archived });
    removed += deleteByIds(db, table, rows.map((row) => row.id));
  }
}

/** Prune по объёму: самые старые события, затем замеры, пока логический размер выше цели. */
function pruneForSize(db, { targetBytes, now, archiveRoot, archived, removed }) {
  const floor = new Date(now.getTime() - MIN_KEEP_DAYS * DAY_MS).toISOString();
  const pageSize = Number(db.prepare('PRAGMA page_size').get().page_size);
  while (logicalSize(db, pageSize) > targetBytes) {
    const batch = oldestEligible(db, 'events', 'ts', floor) ?? oldestEligible(db, 'measurements', 'start_ts', floor);
    if (!batch) return;
    archiveRows({ archiveRoot, table: batch.table, rows: batch.rows, tsField: batch.tsField, archived });
    removed[batch.table] += deleteByIds(db, batch.table, batch.rows.map((row) => row.id));
  }
}

/**
 * Prune журналов: сначала по времени (keepDays/настройки), затем по объёму до maxBytes.
 * Архив удалённого - .dsh/archive/<YYYY-MM>/<таблица>.jsonl рядом с БД; событие prune_run
 * пишется всегда (это запись о прогоне, включая «удалять нечего»).
 */
export function prune({
  store, now = new Date(), maxBytes, keepDays, eventsDays, measurementDays,
  rulesVersion = DEFAULT_RULES_VERSION,
} = {}) {
  requireStore(store, ['events', 'measurements', 'settings']);
  const date = toDate(now);
  const ts = date.toISOString();
  const limits = storageLimits(store.settings);
  const keep = backupKeep(store.settings);
  const targetBytes = Number(maxBytes ?? limits.maxBytes);
  if (!Number.isFinite(targetBytes) || targetBytes < 0) throw new TypeError('prune.maxBytes: неотрицательное число байт');
  const cutoff = (days) => {
    const n = Number(days);
    if (!Number.isFinite(n) || n < 0) throw new TypeError('prune: дни хранения - неотрицательное число');
    return new Date(date.getTime() - n * DAY_MS).toISOString();
  };
  const eventCutoff = cutoff(eventsDays ?? keepDays ?? limits.eventsDays);
  const measurementCutoff = cutoff(measurementDays ?? keepDays ?? limits.measurementDays);
  const archiveRoot = path.join(path.dirname(store.file), ARCHIVE_DIR_NAME);
  const archived = new Map();
  const removed = { events: 0, measurements: 0 };
  const db = openMaintenanceDb(store.file);
  let sizeBytesBefore;
  let sizeBytesAfter;
  try {
    sizeBytesBefore = dbSize(db);
    removed.events = removeOlderThan(db, { table: 'events', tsField: 'ts', cutoff: eventCutoff, archiveRoot, archived });
    removed.measurements = removeOlderThan(db, { table: 'measurements', tsField: 'start_ts', cutoff: measurementCutoff, archiveRoot, archived });
    pruneForSize(db, { targetBytes, now: date, archiveRoot, archived, removed });
    if (removed.events + removed.measurements > 0) db.exec('VACUUM');
    sizeBytesAfter = dbSize(db);
  } finally {
    db.close();
  }
  const backupWindow = pruneBackupEntries(backupsDir(store.file), keep);
  const removedRows = removed.events + removed.measurements;
  const event = store.events.append({
    kind: BACKUP_KINDS.pruneRun,
    ts,
    actor: 'system',
    rulesVersion,
    payload: { sizeBytesBefore, sizeBytesAfter, removedRows, keep },
  });
  return {
    sizeBytesBefore,
    sizeBytesAfter,
    removedRows,
    removed: { ...removed },
    keep,
    backupWindow,
    archived: [...archived].map(([file, rows]) => ({ path: file, rows })),
    event,
  };
}

/* ---------- restore ---------- */

/** Путь к БД внутри копии: принимается и каталог снимка, и сам файл. */
function backupDbFile(source) {
  const resolved = path.resolve(source);
  const isDir = (() => { try { return fs.statSync(resolved).isDirectory(); } catch { return false; } })();
  return isDir ? path.join(resolved, BACKUP_DB_NAME) : resolved;
}

/** Проверка копии без записи: файл - БД, integrity_check ok, схема не новее кода, таблицы на месте. */
function validateBackup(file) {
  if (!fs.existsSync(file)) fail(ERROR_CODES.BACKUP_NOT_FOUND, 'restore: копии нет: ' + file);
  // Не SQLite-файл - «не читается», а не «битая БД»: для разных случаев разные коды.
  if (!isSqliteFile(file)) fail(ERROR_CODES.BACKUP_UNREADABLE, 'restore: копия не открывается как БД (' + file + ')');
  let db;
  try {
    db = new DatabaseSync(file, { readOnly: true });
  } catch (error) {
    fail(ERROR_CODES.BACKUP_UNREADABLE, 'restore: копия не открывается (' + file + '): ' + error.message);
  }
  try {
    const problems = integrityProblems(db);
    if (!integrityOk(problems)) failIntegrity('restore: копия ' + file, problems);
    const schemaVersion = Number(db.prepare('PRAGMA user_version').get().user_version ?? 0);
    if (schemaVersion > SCHEMA_VERSION) {
      fail(ERROR_CODES.SCHEMA_NEWER_THAN_CODE, 'restore: БД копии новее кода (v' + schemaVersion + ' > v' + SCHEMA_VERSION + '): обнови плагин или возьми другую копию');
    }
    const required = ['columns', 'cards', 'events', 'measurements', 'settings'];
    const missing = required.filter((table) => !tableExists(db, table));
    if (missing.length) fail(ERROR_CODES.BACKUP_INVALID, 'restore: в копии нет таблиц: ' + missing.join(', '));
    const count = (table) => Number(db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n);
    return {
      file,
      schemaVersion,
      counts: { cards: count('cards'), events: count('events'), measurements: count('measurements') },
    };
  } finally {
    db.close();
  }
}

const summarizeEvents = (events) => events.map((event) => ({ kind: event.kind, cardId: event.cardId, payload: event.payload }));

/**
 * Reconcile на копии: копия открывается как store во временном каталоге и тик чинит её; боевая БД
 * не участвует. Ошибка проверки тика - отказ восстановления (битый снимок не должен лечь поверх живого).
 */
function precheckBackup(file, now) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'restore-precheck-'));
  const copy = path.join(dir, BACKUP_DB_NAME);
  let scratch;
  try {
    fs.copyFileSync(file, copy);
    scratch = openStore({ file: copy });
    const events = tick({ store: scratch, now });
    const errors = events.filter((event) => event.kind === TICK_KINDS.tickError);
    if (errors.length) {
      fail(ERROR_CODES.RECONCILE_FAILED, 'restore: reconcile копии упал: ' + errors.map((event) => event.payload?.message).join('; '));
    }
    return { events: summarizeEvents(events), ok: true };
  } finally {
    scratch?.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
}

/** Снимок живой БД перед подменой: восстановили не ту копию - есть куда вернуться (P14). */
function snapshotBeforeRestore(file, now) {
  const createdAt = toDate(now).toISOString();
  const dir = uniqueDir(path.join(backupsDir(file), stampOf(createdAt) + '-pre-restore'));
  const db = openMaintenanceDb(file);
  try {
    return createSnapshot(db, dir, { createdAt });
  } finally {
    db.close();
  }
}

/**
 * Restore копии: подтверждение обязательно, без confirm - только отчёт (ничего не изменено).
 * После подмены файла store закрыт: восстановленное хранилище возвращается в результате (store),
 * вызывающий работает с ним дальше. Проверка после - тик на восстановленной БД.
 */
export function restore({
  store, path: sourcePath, confirm = false, now = new Date(), keep,
  rulesVersion = DEFAULT_RULES_VERSION,
} = {}) {
  requireStore(store, ['events']);
  if (typeof sourcePath !== 'string' || !sourcePath.trim()) throw new TypeError('restore.path: путь к копии обязателен');
  const windowKeep = backupKeep(store.settings, keep);
  const date = toDate(now);
  const source = backupDbFile(sourcePath);
  const validation = validateBackup(source);
  const precheck = precheckBackup(source, date);
  if (confirm !== true) {
    return {
      dryRun: true,
      confirmRequired: true,
      path: source,
      validation,
      precheck,
      message: 'восстановление не выполнено: ничего не изменено, повтори с confirm: true',
    };
  }
  const liveFile = store.file;
  const snapshot = snapshotBeforeRestore(liveFile, date);
  const window = pruneBackupEntries(backupsDir(liveFile), windowKeep);
  store.close();
  try {
    fs.copyFileSync(source, liveFile);
    // Свежий -wal/-shm старой БД поверх копии накатил бы чужой журнал: удаляются до открытия.
    fs.rmSync(liveFile + '-wal', { force: true });
    fs.rmSync(liveFile + '-shm', { force: true });
  } catch (error) {
    fail(ERROR_CODES.RESTORE_FAILED, 'restore: копия не легла в ' + liveFile + ': ' + error.message + ' (снимок живой БД: ' + snapshot.dbFile + ')');
  }
  const reopened = openStore({ file: liveFile });
  const events = tick({ store: reopened, now: date, config: { rulesVersion } });
  const errors = events.filter((event) => event.kind === TICK_KINDS.tickError);
  console.log('restore: ' + source + ' -> ' + liveFile + ' · снимок до восстановления: ' + snapshot.dbFile);
  return {
    dryRun: false,
    restored: true,
    path: source,
    validation,
    precheck,
    snapshot: { path: snapshot.dbFile, removed: window.removed },
    reconcile: { ok: errors.length === 0, events: summarizeEvents(events), errors: errors.map((event) => event.payload?.message) },
    store: reopened,
  };
}
