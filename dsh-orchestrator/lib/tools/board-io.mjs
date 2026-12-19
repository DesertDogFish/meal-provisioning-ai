/**
 * k4855: обслуживание доски - board_export / board_import (App J #24, §16.2).
 *
 * Экспорт - read-only дамп store в JSON: колонки, карточки со всеми полями, комментарии
 * и подтверждения, релизы с проверками, настройки без секретов, окно событий и замеры.
 * Импорт - восстановление того же дампа: по умолчанию dry-run, запись только с confirm,
 * идемпотентность - receipt с хэшем файла, отчёт сверки N→N по каждой таблице.
 *
 * SQL здесь нет: только репозитории store (граница слоёв: инструмент -> store).
 * Секреты (isSecretSetting и access.tokenHash) не попадают в дамп никогда (§6.8).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  clearMigrationMarker, isMigrationMarkerSetting, isSecretSetting, settingSchema, writeMigrationMarker,
} from '../store/settings.mjs';

/** Акторы вызова (§16.1): экспорт - всем, импорт - владельцу и оркестратору по настройке. */
export const ACTORS = Object.freeze(['user', 'lead', 'agent', 'system']);
export const DUMP_FORMAT = 'orchestrator-board-export';
/**
 * k5823: версия формата дампа - отдельно от SCHEMA_VERSION. Бамп схемы БД не инвалидирует
 * старые дампы: версия растёт только при несовместимом изменении состава или формы дампа.
 */
export const DUMP_VERSION = 6;

/**
 * Конвертации старых форматов дампа: ключ - версия файла, значение - функция, возвращающая
 * дамп следующей версии. Импорт применяет цепочку до DUMP_VERSION.
 */
const DUMP_CONVERSIONS = Object.freeze({
  // v5 -> v6: схема v6 добавила notifications, но в дамп эта таблица не входит (DUMP_TABLES),
  // её создаёт migrate() при открытии store. Данные дампа те же - меняется версия формата.
  5: (dump) => ({ ...dump, version: 6 }),
});

/** Версии дампа, которые принимает импорт: текущая и те, для которых объявлена конвертация. */
export const SUPPORTED_DUMP_VERSIONS = Object.freeze(
  [DUMP_VERSION, ...Object.keys(DUMP_CONVERSIONS).map(Number)].sort((a, b) => a - b),
);

export const LEAD_CAN_CHANGE_SETTINGS = 'automation.leadCanChangeSettings';
export const DEFAULT_EVENTS_DAYS = 30;
export const DEFAULT_EVENTS_LIMIT = 5000;
export const DEFAULT_MEASUREMENTS_LIMIT = 5000;
/** Потолок выборки для подсчёта строк: у журналов нет count-метода, а сверка требует числа. */
export const COUNT_LIMIT = 1_000_000;

export const DUMP_TABLES = Object.freeze([
  'columns', 'releases', 'release_check_runs', 'cards', 'card_comments',
  'card_comment_acks', 'settings', 'events', 'measurements',
]);

export const ERROR_CODES = Object.freeze({
  INVALID_DUMP: 'INVALID_DUMP',
  // Версия дампа вне поддерживаемых: код оставлен прежним ради совместимости потребителей.
  SCHEMA_MISMATCH: 'SCHEMA_MISMATCH',
  SECRETS_IN_DUMP: 'SECRETS_IN_DUMP',
  CONFIRM_REQUIRED: 'CONFIRM_REQUIRED',
  IMPORT_FORBIDDEN: 'IMPORT_FORBIDDEN',
  EXPORT_FAILED: 'EXPORT_FAILED',
});

export class BoardIoError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BoardIoError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new BoardIoError(code, message);
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

const requirePositiveInteger = (value, name) => {
  if (!Number.isInteger(value) || value < 1) throw new TypeError(name + ': целое число >= 1 обязательно');
  return value;
};

/** Ключ, значение которого нельзя класть в дамп: секреты §6.8 и хэш data-токена. */
const isSensitiveSetting = (key) => isSecretSetting(key) || key === 'access.tokenHash';

const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');

/** Естественные ключи строк для таблиц без переносимого id (журналы append-only). */
const eventKey = (event) => JSON.stringify([
  event.ts, event.kind, event.cardId ?? null, event.agent ?? null, event.model ?? null,
  event.actor ?? null, event.expId ?? null, event.arm ?? null, event.rulesVersion ?? '', event.payload ?? null,
]);
const measurementKey = (row) => JSON.stringify([
  row.cardId ?? null, row.agent ?? null, row.model ?? null, row.startTs, row.finishTs ?? null,
  row.estimateMin ?? null, row.complexity ?? null, row.stagesSource, row.stages ?? [],
  row.tokensIn ?? null, row.tokensOut ?? null, row.toolCalls ?? null, row.retries ?? null, row.rounds ?? null,
]);
const checkRunKey = (run) => JSON.stringify([run.releaseId, run.name, run.ok, run.numbers ?? {}, run.durationSec ?? null, run.ts]);

/** Числа строк дампа по таблицам - основа отчёта сверки N→N. */
const countsOf = (tables) => Object.fromEntries(DUMP_TABLES.map((name) => [
  name, Array.isArray(tables[name]) ? tables[name].length : Object.keys(tables[name] ?? {}).length,
]));

/**
 * Инструменты обслуживания доски над одним хранилищем.
 *
 * @param {{store: object, actor?: 'user'|'lead'|'agent'|'system', now?: () => Date|string}} params
 *   store - результат openStore; actor - кто вызывает (§16.1); now - часы (тест).
 */
export function createBoardIoTools({ store, actor = 'lead', now = () => new Date() } = {}) {
  const required = ['cards', 'columns', 'events', 'settings', 'measurements', 'receipts'];
  if (!store || required.some((name) => !store[name]) || typeof store.transaction !== 'function') {
    throw new TypeError('createBoardIoTools.store: нужен открытый store (openStore)');
  }
  if (!ACTORS.includes(actor)) throw new TypeError('createBoardIoTools.actor: один из ' + ACTORS.join(', '));
  if (typeof now !== 'function') throw new TypeError('createBoardIoTools.now: функция часов обязательна');

  const stamp = () => {
    const value = now();
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) throw new TypeError('createBoardIoTools.now: невалидная дата');
    return date.toISOString();
  };

  /* ---------- чтение store ---------- */

  const countCurrent = () => {
    const releases = store.cards.releases.list();
    const cards = store.cards.list();
    const comments = cards.flatMap((card) => store.cards.listComments(card.id));
    return {
      columns: store.columns.list().length,
      releases: releases.length,
      release_check_runs: releases.reduce((sum, release) => sum + store.cards.releases.listCheckRuns(release.id).length, 0),
      cards: cards.length,
      card_comments: comments.length,
      card_comment_acks: comments.reduce((sum, comment) => sum + store.cards.listAcks(comment.id).length, 0),
      // Маркер миграции - производное состояние, а не данные доски: в сверке N→N не считается.
      settings: Object.keys(store.settings.all()).filter((key) => !isMigrationMarkerSetting(key)).length,
      events: store.events.list({ limit: COUNT_LIMIT }).length,
      measurements: store.measurements.list({ limit: COUNT_LIMIT }).length,
    };
  };

  /* ---------- экспорт ---------- */

  const collect = ({ eventsDays, eventsLimit, measurementsLimit }) => {
    const exportedAt = stamp();
    const since = new Date(Date.parse(exportedAt) - eventsDays * 86400000).toISOString();
    const releases = store.cards.releases.list();
    const cards = store.cards.list();
    const comments = cards.flatMap((card) => store.cards.listComments(card.id));
    const events = store.events.list({ since, limit: eventsLimit });
    const tables = {
      columns: store.columns.list(),
      releases,
      release_check_runs: releases.flatMap((release) => store.cards.releases.listCheckRuns(release.id)),
      cards,
      card_comments: comments,
      card_comment_acks: comments.flatMap((comment) => store.cards.listAcks(comment.id)),
      // Настройки - только нечувствительные ключи: секреты расшифрованы в памяти, но в файл не идут;
      // маркер миграции - производное состояние, его ставит импорт после сверки, а не дамп.
      settings: Object.fromEntries(Object.entries(store.settings.all())
        .filter(([key]) => !isSensitiveSetting(key) && !isMigrationMarkerSetting(key))
        .sort(([a], [b]) => a.localeCompare(b))),
      events,
      measurements: store.measurements.list({ limit: measurementsLimit }),
    };
    return {
      format: DUMP_FORMAT,
      version: DUMP_VERSION,
      exportedAt,
      eventsWindow: { days: eventsDays, since, limit: eventsLimit, returned: events.length },
      tables,
      counts: countsOf(tables),
    };
  };

  /**
   * boardExport: read-only дамп store. path не передан - дамп возвращается объектом
   * (его отдаёт UI для скачивания); передан - пишется UTF-8 JSON-файлом.
   */
  const boardExport = ({
    path: filePath = null, eventsDays = DEFAULT_EVENTS_DAYS, eventsLimit = DEFAULT_EVENTS_LIMIT,
    measurementsLimit = DEFAULT_MEASUREMENTS_LIMIT,
  } = {}) => {
    if (filePath !== null && filePath !== undefined) requireText(filePath, 'board_export.path');
    requirePositiveInteger(eventsDays, 'board_export.eventsDays');
    requirePositiveInteger(eventsLimit, 'board_export.eventsLimit');
    requirePositiveInteger(measurementsLimit, 'board_export.measurementsLimit');
    const dump = collect({ eventsDays, eventsLimit, measurementsLimit });
    const summary = { exportedAt: dump.exportedAt, eventsWindow: dump.eventsWindow, counts: dump.counts };
    if (filePath === null || filePath === undefined) return { ...summary, dump };
    const resolved = path.resolve(filePath);
    try {
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      fs.writeFileSync(resolved, JSON.stringify(dump, null, 2) + '\n', 'utf8');
    } catch (error) {
      fail(ERROR_CODES.EXPORT_FAILED, 'board_export: файл не записан (' + resolved + '): ' + error.message);
    }
    return { ...summary, path: resolved };
  };

  /* ---------- импорт: проверка дампа ---------- */

  /** Ссылки дампа проверяются до записи: битый файл - понятная ошибка, а не SQL-сбой в транзакции. */
  const assertReferences = (dump) => {
    const tables = dump.tables;
    const ids = (rows) => new Set(rows.map((row) => row?.id).filter((id) => typeof id === 'string'));
    const merge = (...sets) => new Set(sets.flatMap((set) => [...set]));
    const columnIds = merge(new Set(store.columns.list().map((column) => column.id)), ids(tables.columns));
    const releaseIds = merge(new Set(store.cards.releases.list().map((release) => release.id)), ids(tables.releases));
    const cardIds = merge(new Set(store.cards.list().map((card) => card.id)), ids(tables.cards));
    const commentIds = merge(
      new Set(store.cards.list().flatMap((card) => store.cards.listComments(card.id)).map((comment) => comment.id)),
      ids(tables.card_comments),
    );
    const broken = [];
    const known = (set, value) => value === null || value === undefined || set.has(value);
    for (const card of tables.cards) {
      if (!known(columnIds, card.columnId)) broken.push('cards[' + card.id + '].columnId=' + card.columnId);
      if (!known(releaseIds, card.releaseId)) broken.push('cards[' + card.id + '].releaseId=' + card.releaseId);
      if (!known(cardIds, card.parentId)) broken.push('cards[' + card.id + '].parentId=' + card.parentId);
      if (!known(cardIds, card.prevId)) broken.push('cards[' + card.id + '].prevId=' + card.prevId);
    }
    for (const comment of tables.card_comments) {
      if (!known(cardIds, comment.cardId)) broken.push('card_comments[' + comment.id + '].cardId=' + comment.cardId);
    }
    for (const ack of tables.card_comment_acks) {
      if (!known(commentIds, ack.commentId)) broken.push('card_comment_acks[' + ack.commentId + '].commentId');
    }
    for (const run of tables.release_check_runs) {
      if (!known(releaseIds, run.releaseId)) broken.push('release_check_runs[' + run.name + '].releaseId=' + run.releaseId);
    }
    if (broken.length) {
      fail(ERROR_CODES.INVALID_DUMP, 'дамп ссылается на отсутствующие записи: ' + broken.slice(0, 10).join(', ')
        + (broken.length > 10 ? ' … ещё ' + (broken.length - 10) : ''));
    }
  };

  /**
   * Привести дамп поддерживаемой старой версии к текущей. Неподдерживаемая версия (в том числе
   * будущая) - отказ с перечнем: молча читать чужой формат нельзя, это потеря полей.
   */
  const convertDump = (dump) => {
    let current = dump;
    while (current.version !== DUMP_VERSION) {
      const convert = DUMP_CONVERSIONS[current.version];
      if (typeof convert !== 'function') {
        fail(ERROR_CODES.SCHEMA_MISMATCH, 'версия дампа ' + JSON.stringify(current.version)
          + ' не поддерживается (поддерживаются: ' + SUPPORTED_DUMP_VERSIONS.join(', ')
          + '): обнови плагин или сделай дамп заново');
      }
      current = convert(current);
    }
    return current;
  };

  /** Разбор и проверка дампа: формат, версия дампа, таблицы, секреты, ссылки. */
  const parseDump = (text) => {
    let dump;
    try {
      dump = JSON.parse(text);
    } catch (error) {
      fail(ERROR_CODES.INVALID_DUMP, 'дамп не JSON: ' + error.message);
    }
    if (!isPlainObject(dump)) fail(ERROR_CODES.INVALID_DUMP, 'дамп: JSON-объект обязателен');
    if (dump.format !== DUMP_FORMAT) {
      fail(ERROR_CODES.INVALID_DUMP, 'format «' + dump.format + '» - это не дамп доски (ожидается ' + DUMP_FORMAT + ')');
    }
    dump = convertDump(dump);
    if (!isPlainObject(dump.tables)) fail(ERROR_CODES.INVALID_DUMP, 'tables: объект таблиц обязателен');
    for (const name of DUMP_TABLES) {
      const table = dump.tables[name];
      if (name === 'settings') {
        if (!isPlainObject(table)) fail(ERROR_CODES.INVALID_DUMP, 'tables.settings: объект обязателен');
        const secretKeys = Object.keys(table).filter(isSensitiveSetting);
        if (secretKeys.length) {
          fail(ERROR_CODES.SECRETS_IN_DUMP, 'в дампе секретные ключи (' + secretKeys.join(', ')
            + '): экспорт секретов не делает - файл повреждён или подделан');
        }
        const unknown = Object.keys(table).filter((key) => settingSchema(key) === null);
        if (unknown.length) fail(ERROR_CODES.INVALID_DUMP, 'tables.settings: ключи вне реестра §6.6: ' + unknown.join(', '));
        continue;
      }
      if (!Array.isArray(table)) fail(ERROR_CODES.INVALID_DUMP, 'tables.' + name + ': массив обязателен');
      table.forEach((row, index) => {
        if (!isPlainObject(row)) fail(ERROR_CODES.INVALID_DUMP, 'tables.' + name + '[' + index + ']: объект обязателен');
      });
    }
    // Маркер миграции из дампа не восстанавливается: его ставит сам импорт после сверки N→N.
    for (const key of Object.keys(dump.tables.settings)) {
      if (isMigrationMarkerSetting(key)) delete dump.tables.settings[key];
    }
    assertReferences(dump);
    return dump;
  };

  /** Права импорта: агент не восстанавливает доску; оркестратор - по свитчу automation.leadCanChangeSettings. */
  const assertCanImport = () => {
    if (actor !== 'user' && actor !== 'lead') {
      fail(ERROR_CODES.IMPORT_FORBIDDEN, 'board_import: восстановление доски - действие владельца или оркестратора, актор «' + actor + '» его не делает');
    }
    if (actor === 'lead' && store.settings.get(LEAD_CAN_CHANGE_SETTINGS, true) === false) {
      fail(ERROR_CODES.IMPORT_FORBIDDEN, 'board_import: ' + LEAD_CAN_CHANGE_SETTINGS + '=false - оркестратор не восстанавливает доску');
    }
  };

  /* ---------- импорт: сверка и запись ---------- */

  /**
   * Планы таблиц: одна пара exists/insert на таблицу - и для отчёта dry-run, и для записи.
   * Порядок планов = порядок восстановления: ссылки создаются раньше тех, кто на них смотрит.
   */
  const boardPlans = (dump, { pendingLinks }) => {
    const tables = dump.tables;
    const releases = store.cards.releases;
    return [
      { name: 'columns', rows: tables.columns, exists: (row) => Boolean(store.columns.get(row.id)), insert: (row) => store.columns.save(row) },
      { name: 'releases', rows: tables.releases, exists: (row) => Boolean(releases.get(row.id)), insert: (row) => releases.create(row) },
      {
        name: 'release_check_runs',
        rows: tables.release_check_runs,
        exists: (row) => releases.listCheckRuns(row.releaseId).some((run) => checkRunKey(run) === checkRunKey(row)),
        insert: (row) => releases.addCheckRun(row),
      },
      {
        name: 'cards',
        rows: tables.cards,
        exists: (row) => Boolean(store.cards.get(row.id)),
        insert: (row) => {
          // parent/prev - вторым проходом: FK cards.parent_id не даёт создать ребёнка раньше родителя.
          const { parentId = null, prevId = null, ...rest } = row;
          store.cards.create({ ...rest, parentId: null, prevId: null });
          if (parentId !== null || prevId !== null) pendingLinks.push({ id: row.id, parentId, prevId });
        },
      },
      {
        name: 'card_comments',
        rows: tables.card_comments,
        exists: (row) => store.cards.listComments(row.cardId).some((comment) => comment.id === row.id),
        insert: (row) => store.cards.addComment(row),
      },
      {
        name: 'card_comment_acks',
        rows: tables.card_comment_acks,
        exists: (row) => store.cards.listAcks(row.commentId).some((ack) => ack.agent === row.agent),
        insert: (row) => store.cards.ackComment(row.commentId, row.agent, row.ackedAt),
      },
      {
        name: 'settings',
        rows: Object.entries(tables.settings).map(([key, value]) => ({ key, value })),
        exists: (row) => store.settings.has(row.key),
        insert: (row) => store.settings.set(row.key, row.value),
      },
    ];
  };

  /** Журналы append-only: id не переносится, поэтому повтор ловится естественным ключом строки. */
  const journalPlans = (dump) => {
    const tables = dump.tables;
    const existingEvents = new Set(store.events.list({ limit: COUNT_LIMIT }).map(eventKey));
    const existingMeasurements = new Set(store.measurements.list({ limit: COUNT_LIMIT }).map(measurementKey));
    return [
      {
        name: 'events',
        rows: [...tables.events].sort((a, b) => String(a.ts).localeCompare(String(b.ts))),
        exists: (row) => existingEvents.has(eventKey(row)),
        insert: (row) => store.events.append(row),
      },
      {
        name: 'measurements',
        rows: tables.measurements,
        exists: (row) => existingMeasurements.has(measurementKey(row)),
        insert: (row) => store.measurements.add(row),
      },
    ];
  };

  const buildPlans = (dump, options) => [...boardPlans(dump, options), ...journalPlans(dump)];

  const runPlan = (plan, apply) => {
    let inserted = 0;
    let skipped = 0;
    for (const row of plan.rows) {
      if (plan.exists(row)) {
        skipped += 1;
        continue;
      }
      if (apply) plan.insert(row);
      inserted += 1;
    }
    return { inserted, skipped };
  };

  const applyPendingLinks = (links) => {
    for (const link of links) {
      const patch = {};
      if (link.parentId !== null && link.parentId !== undefined) patch.parentId = link.parentId;
      if (link.prevId !== null && link.prevId !== undefined) patch.prevId = link.prevId;
      if (Object.keys(patch).length) store.cards.update(link.id, patch);
    }
  };

  /** Сверка N→N: file - строк в дампе, before/after - в БД, complete - каждая строка дампа учтена. */
  const reconcile = (dump, { apply }) => {
    const fileCounts = countsOf(dump.tables);
    const before = countCurrent();
    const pendingLinks = [];
    const plans = buildPlans(dump, { pendingLinks });
    const results = {};
    let after = null;
    if (apply) {
      store.transaction(() => {
        for (const plan of plans) results[plan.name] = runPlan(plan, true);
        applyPendingLinks(pendingLinks);
        // Числа - до записи маркера: сам маркер не должен менять отчёт сверки.
        after = countCurrent();
        // Полный импорт помечает БД; неполный снимает старый true, чтобы гейт CLI не поверил ему.
        if (DUMP_TABLES.every((name) => after[name] === fileCounts[name])) {
          writeMigrationMarker(store.settings, {
            at: stamp(),
            counts: { cards: after.cards, comments: after.card_comments, measurements: after.measurements },
          });
        } else {
          clearMigrationMarker(store.settings);
        }
      });
    } else {
      for (const plan of plans) results[plan.name] = runPlan(plan, false);
    }
    const tables = {};
    for (const name of DUMP_TABLES) {
      const { inserted, skipped } = results[name];
      const afterCount = apply ? after[name] : before[name] + inserted;
      tables[name] = {
        file: fileCounts[name],
        before: before[name],
        inserted,
        skipped,
        after: afterCount,
        complete: inserted + skipped === fileCounts[name],
        match: afterCount === fileCounts[name],
      };
    }
    const summary = Object.values(tables);
    return { ok: summary.every((table) => table.complete), countsMatch: summary.every((table) => table.match), tables };
  };

  /**
   * boardImport: dry-run по умолчанию, запись только с confirm: true.
   * Идемпотентность - receipt по хэшу файла (§6.4): повтор возвращает сохранённый отчёт.
   */
  const boardImport = ({ path: filePath, confirm = false } = {}) => {
    assertCanImport();
    const file = path.resolve(requireText(filePath, 'board_import.path'));
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (error) {
      fail(ERROR_CODES.INVALID_DUMP, 'board_import: файл не прочитан (' + file + '): ' + error.message);
    }
    const dump = parseDump(text);
    const receiptArgs = { path: file };
    const receiptKeyMaterial = { tool: 'board_import', args: receiptArgs, actor: '', idemKey: sha256(text) };
    if (confirm !== true) {
      // dry-run читает только: ни одной записи, даже receipt.
      const alreadyImported = Boolean(store.receipts.get(store.receipts.key(receiptKeyMaterial)));
      return {
        dryRun: true,
        confirmRequired: true,
        path: file,
        alreadyImported,
        report: reconcile(dump, { apply: false }),
        message: 'импорт не выполнен: ничего не записано, повтори с confirm: true',
      };
    }
    const outcome = store.receipts.once({
      ...receiptKeyMaterial,
      execute: () => ({
        ok: true,
        path: file,
        importedAt: stamp(),
        report: reconcile(dump, { apply: true }),
      }),
    });
    if (outcome.replayed) {
      return { replayed: true, ...outcome.receipt.result, message: 'этот файл уже импортирован: повтор ничего не изменил' };
    }
    return { replayed: false, ...outcome.receipt.result };
  };

  return Object.freeze({ boardExport, boardImport });
}
