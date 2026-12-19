// Единый источник доски: store после cutover, иначе пустая доска-bootstrap.
// k4951/k4971: тот же выбор источника, что у kanban.mjs, но только чтение - бриф, guard,
// spawn-guard и dispatch не должны видеть доску по-своему. Старый .dsh-kanban.json
// в рантайме не читается: его импорт - отдельная команда migrate-to-store.
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_BUSY_TIMEOUT_MS, LEGACY_COLUMN_IDS, SCHEMA_VERSION, runtimeDbPath } from '../../store/db.mjs';
import { openStore } from '../../store/index.mjs';
import { createImprovementsRepository } from '../../store/improvements.mjs';
import { readMigrationMarker } from '../../store/settings.mjs';
import { projectFs } from '../context.mjs';

/** Пустая доска-bootstrap: store ещё нет или миграция не отмечена завершённой. */
const emptyBoard = () => ({
  schemaVersion: 6,
  completedColumnId: 'c4',
  columns: [],
  labels: [],
  cards: [],
  activities: [],
});

/** id колонки store -> имя колонки доски: классические c1..c4 остаются прежними (как в kanban.mjs). */
function columnNamer(columns) {
  const present = new Set(columns.map((column) => column.id));
  const legacyOf = Object.fromEntries(Object.entries(LEGACY_COLUMN_IDS).map(([legacy, semantic]) => [semantic, legacy]));
  return (storeId) => {
    const legacy = legacyOf[storeId];
    return legacy && !present.has(legacy) ? legacy : storeId;
  };
}

/** Карточка store в форме файловой доски - те же поля, что читает kanban.mjs. */
function cardFromStore(store, card, columnId) {
  return {
    id: card.id,
    columnId: columnId(card.columnId),
    title: card.title,
    type: card.type ?? null,
    agent: card.currentAgent ?? null,
    model: card.currentModel ?? null,
    note: card.note ?? '',
    complexity: card.complexity ?? null,
    estimateMinutes: card.estimateMin ?? null,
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

/** Доска в памяти из store - тот же объект, что читает файловый путь. */
function boardFromStore(store) {
  const columns = store.columns.list();
  const columnId = columnNamer(columns);
  const mappedColumns = columns.map((column) => ({ id: columnId(column.id), title: column.title }));
  const cards = store.cards.list().map((card) => cardFromStore(store, card, columnId));
  const done = mappedColumns.find((column) => column.id === 'c4') ?? mappedColumns[mappedColumns.length - 1] ?? null;
  return {
    schemaVersion: 6,
    completedColumnId: done ? done.id : null,
    columns: mappedColumns,
    labels: [...new Set(cards.map((card) => card.label).filter(Boolean))].map((name) => ({ name })),
    cards,
    activities: [],
  };
}

/**
 * Доска из store. Маркер migration.complete - единственный переключатель: есть маркер -
 * читается только store (полнота по колонкам/карточкам больше не угадывается), нет -
 * пустая доска. Отсутствие store - тоже пустая доска, без создания файла и падения.
 */
function readStoreBoard(storeFile) {
  const file = runtimeDbPath({ file: storeFile });
  if (!projectFs.existsSync(file)) return { board: emptyBoard(), path: file, source: 'bootstrap' };
  let store;
  try {
    store = openStore({ file });
    const migrated = readMigrationMarker(store.settings)?.complete === true;
    return { board: migrated ? boardFromStore(store) : emptyBoard(), path: file, source: migrated ? 'store' : 'bootstrap' };
  } catch (error) {
    return { board: null, path: file, source: 'bootstrap', error: `store ${file} не открылся: ${error?.message ?? error}` };
  } finally {
    store?.close();
  }
}

/** Доска из актуального источника в форме readBoardSafe плюс source (store|bootstrap). */
export function readBoardSourceSafe({ storeFile } = {}) {
  const read = readStoreBoard(storeFile);
  return { board: read.board, problems: [], path: read.path, source: read.source, ...(read.error ? { storeError: read.error } : {}) };
}

/** Доска из актуального источника; пустая доска - валидный ответ, нечитаемый store - ошибка. */
export function readBoardSource(options = {}) {
  const read = readBoardSourceSafe(options);
  if (!read.board) {
    const reasons = [read.storeError, ...read.problems].filter(Boolean).slice(0, 3);
    throw new Error(`доска не читается (${read.source}: ${read.path}) - ${reasons.join('; ')}`);
  }
  return read;
}

/** Карточка из актуального источника: после cutover - только store, иначе пусто. */
export function readBoardCard(cardId, options = {}) {
  const { board, source, path } = readBoardSource(options);
  const card = board.cards.find((c) => c && c.id === cardId) ?? null;
  return { card, source, path };
}

/**
 * k5894: улучшения для guard - ТОЛЬКО чтение: БД открывается readOnly и без миграции.
 * Guard не имеет права мигрировать общий store главного checkout из непромерженного
 * worktree: downgrade запрещён, и старый код перестал бы открывать базу. Нет store,
 * другая версия схемы или ошибка - available:false с причиной: правило молчит, а не
 * красит чужим долгом.
 * @returns {{available: boolean, rows: object[], settings: object, path: string, reason?: string}}
 */
export function readImprovementsSource({ storeFile } = {}) {
  const file = runtimeDbPath({ file: storeFile });
  if (!projectFs.existsSync(file)) return { available: false, rows: [], settings: {}, path: file, reason: 'store нет' };
  let db;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    db.exec('PRAGMA busy_timeout = ' + DEFAULT_BUSY_TIMEOUT_MS);
    const version = Number(db.prepare('PRAGMA user_version').get().user_version ?? 0);
    if (version !== SCHEMA_VERSION) {
      return { available: false, rows: [], settings: {}, path: file, reason: 'схема v' + version + ', код v' + SCHEMA_VERSION };
    }
    const settings = {};
    for (const row of db.prepare("SELECT key, value_json FROM settings WHERE key LIKE 'improvements.%'").all()) {
      try {
        settings[row.key] = JSON.parse(row.value_json);
      } catch {
        // битое значение настройки не должно ронять guard: остаётся дефолт
      }
    }
    return { available: true, rows: createImprovementsRepository(db).list({ limit: 1000 }), settings, path: file };
  } catch (error) {
    return { available: false, rows: [], settings: {}, path: file, reason: String(error?.message ?? error) };
  } finally {
    try {
      db?.close();
    } catch {
      // соединение уже закрыто - нечего делать
    }
  }
}
