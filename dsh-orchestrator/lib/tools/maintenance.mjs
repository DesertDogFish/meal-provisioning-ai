/**
 * Обслуживание хранилища оркестратора (§6.6): снимок БД, восстановление копии и ретенция журнала.
 *
 * Соединение для обслуживания файла открывается здесь короткоживущим: store своё соединение
 * наружу не отдаёт, а pruneEvents() принимает готовое (слой store владеет SQL по своим таблицам).
 * Восстановление поверх живого store не делается: подмена файла - дело вызывающего после
 * store.close(), поэтому копия кладётся в явно указанный target, а без него - отказ.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { BACKUP_KEEP, DEFAULT_BUSY_TIMEOUT_MS, backupDatabase } from '../store/db.mjs';
import { EVENT_ACTORS } from '../store/events.mjs';
import { pruneEvents, retentionReport } from '../store/prune.mjs';

/** Ретенция журнала, если storage.retentionDays не задан: тот же дефолт, что у backup.mjs. */
const DEFAULT_RETENTION_DAYS = 90;
const DAY_MS = 86400000;

export const ERROR_CODES = Object.freeze({
  CONFIRM_REQUIRED: 'CONFIRM_REQUIRED',
  FORBIDDEN: 'FORBIDDEN',
  BACKUP_NOT_FOUND: 'BACKUP_NOT_FOUND',
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  CONFIG: 'CONFIG',
});

export class MaintenanceToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'MaintenanceToolError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new MaintenanceToolError(code, message);
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const requireArgs = (args, name) => {
  if (!isPlainObject(args)) fail(ERROR_CODES.INVALID_ARGUMENT, name + ': аргументы - объект');
  return args;
};

/** Короткоживущее соединение для обслуживания файла: без миграций и переключения WAL. */
function openMaintenanceDb(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout = ' + DEFAULT_BUSY_TIMEOUT_MS);
  return db;
}

/**
 * Инструменты обслуживания хранилища над одним store.
 *
 * @param {{store: object, actor?: 'user'|'lead'|'agent'|'system', root?: string}} params
 *   store - результат openStore; actor - кто вызывает (§16.1, реестр O.2);
 *   root - от чего считаются относительные пути backup_restore (по умолчанию корень проекта).
 */
export function createMaintenanceTools({ store, actor = 'lead', root } = {}) {
  if (!store || typeof store.file !== 'string' || !store.file
    || typeof store.settings?.get !== 'function') {
    throw new MaintenanceToolError(ERROR_CODES.CONFIG,
      'createMaintenanceTools.store: нужен открытый store (openStore) с путём файла БД и настройками');
  }
  if (!EVENT_ACTORS.includes(actor)) {
    fail(ERROR_CODES.INVALID_ARGUMENT, 'createMaintenanceTools.actor: один из ' + EVENT_ACTORS.join(', '));
  }
  if (root !== undefined && root !== null && (typeof root !== 'string' || !root.trim())) {
    fail(ERROR_CODES.INVALID_ARGUMENT, 'createMaintenanceTools.root: непустая строка или пропуск');
  }
  const projectRoot = path.resolve(root ?? path.dirname(path.dirname(store.file)));

  /**
   * backup_create: консистентный снимок БД (VACUUM INTO учитывает WAL) в .dsh/backups/<timestamp>.db
   * с окном BACKUP_KEEP самых свежих копий. Возвращается путь снимка: в UI он не попадает.
   */
  const backupCreate = () => {
    // k5954: окно копий - storage.backupKeep из store; мусор/пусто - дефолт BACKUP_KEEP.
    const rawKeep = Number(store.settings.get('storage.backupKeep', BACKUP_KEEP));
    const keep = Number.isInteger(rawKeep) && rawKeep >= 1 ? rawKeep : BACKUP_KEEP;
    const db = openMaintenanceDb(store.file);
    let file;
    try {
      file = backupDatabase(db, store.file, { keep });
    } finally {
      db.close();
    }
    return { ok: true, path: file, sizeBytes: fs.statSync(file).size, keep };
  };

  /**
   * backup_restore: восстановление - только владелец (actor=user) и только с confirm: true.
   * Пока store открыт, подменять его файл нельзя: копия кладётся в target, иначе отказ CONFIG.
   */
  const backupRestore = (args = {}) => {
    const { file, confirm, target } = requireArgs(args, 'backup_restore');
    if (typeof file !== 'string' || !file.trim()) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'backup_restore.file: непустая строка обязательна');
    }
    if (actor !== 'user') {
      fail(ERROR_CODES.FORBIDDEN, 'backup_restore: восстановление только владельцем (actor=user), получено ' + actor);
    }
    if (confirm !== true) {
      fail(ERROR_CODES.CONFIRM_REQUIRED, 'backup_restore: повтори с confirm: true - копия перезапишет целевой файл');
    }
    if (target !== undefined && target !== null && (typeof target !== 'string' || !target.trim())) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'backup_restore.target: непустая строка или пропуск');
    }
    const source = path.resolve(projectRoot, file.trim());
    if (!fs.existsSync(source)) fail(ERROR_CODES.BACKUP_NOT_FOUND, 'backup_restore: копии нет: ' + source);
    if (!fs.statSync(source).isFile()) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'backup_restore.file: нужен файл копии, а не каталог: ' + source);
    }
    if (target === undefined || target === null) {
      fail(ERROR_CODES.CONFIG, 'backup_restore: store открыт - восстановление на месте невозможно; укажи target, куда положить копию (подмену делать после store.close())');
    }
    const targetFile = path.resolve(projectRoot, target.trim());
    if (targetFile === path.resolve(store.file)) {
      fail(ERROR_CODES.CONFIG, 'backup_restore.target: это файл открытого store; закрой store и подмени БД вручную или укажи другой target');
    }
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    // Старый -wal/-shm поверх копии накатил бы чужой журнал: удаляются до записи файла.
    fs.rmSync(targetFile + '-wal', { force: true });
    fs.rmSync(targetFile + '-shm', { force: true });
    fs.copyFileSync(source, targetFile);
    return { ok: true, restored: true, source, target: targetFile, sizeBytes: fs.statSync(targetFile).size };
  };

  /**
   * prune_run: удаление событий старше storage.retentionDays (0 - хранить всё). Защиты ретенции -
   * в pruneEvents: история карточек и события, на которые ссылаются receipts, остаются.
   */
  const pruneRun = (args = {}) => {
    const { confirm } = requireArgs(args, 'prune_run');
    if (confirm !== true) {
      fail(ERROR_CODES.CONFIRM_REQUIRED, 'prune_run: повтори с confirm: true - удаление событий необратимо');
    }
    const days = Number(store.settings.get('storage.retentionDays', DEFAULT_RETENTION_DAYS));
    if (!Number.isInteger(days) || days < 0) {
      fail(ERROR_CODES.CONFIG, 'prune_run: storage.retentionDays - целое >= 0, получено ' + days);
    }
    if (days === 0) return { ok: true, days, skipped: true, report: 'storage.retentionDays=0: журнал хранится без ограничения срока' };
    const db = openMaintenanceDb(store.file);
    let result;
    try {
      result = pruneEvents(db, { beforeMs: Date.now() - days * DAY_MS, dryRun: false });
      // VACUUM вне транзакции pruneEvents: иначе свободные страницы оставят прежний размер БД.
      if (result.removedRows > 0) db.exec('VACUUM');
    } finally {
      db.close();
    }
    return { ok: true, days, ...result, report: retentionReport({ ...result, days }) };
  };

  return Object.freeze({ backupCreate, backupRestore, pruneRun });
}
