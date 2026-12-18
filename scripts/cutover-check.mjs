#!/usr/bin/env node
/**
 * Cutover-чеклист: готовность переключения доски на store (k4975; эпик
 * tasks/orchestrator-plugin-epic.md, Приложение M.3 и приёмка среза F в §18).
 *
 *   node scripts/cutover-check.mjs                 # таблица проверок, итог и план переключения
 *   node scripts/cutover-check.mjs --json          # тот же отчёт машинным JSON
 *   node scripts/cutover-check.mjs --panel-off     # панель старой доски отключена явно: mtime не проверяется
 *   node scripts/cutover-check.mjs --quiet-min 15  # порог тишины файла доски, минут (по умолчанию 10)
 *   node scripts/cutover-check.mjs --db <файл> --board <файл> --ci-status <файл> --root <каталог>
 *
 * Скрипт ТОЛЬКО читает: БД открывается read-only соединением, доска и файлы задач не пишутся.
 * Проверки:
 *   db           БД существует и открывается, обязательные таблицы на месте;
 *   marker       settings migration.complete = true;
 *   counts       migration.counts сходится с БД и доской (карточки/комментарии/замеры);
 *   status-drift колонка доски ↔ ручной Status файлов задач (scripts/rules/task-status.mjs);
 *   panel        файл доски не менялся N минут ИЛИ --panel-off;
 *   in-progress  у всех карточек In Progress есть открытый замер;
 *   ci           последний статус CI зелёный; статуса нет - warn (гейт мягкий).
 * Итог: ГОТОВО / НЕ ГОТОВО: <что исправить>; exit 1 при любом fail.
 *
 * Маркер миграции: settings-ключи migration.complete (boolean true) и migration.counts
 * ({cards, comments, measurements}) пишет миграция при cutover; этот скрипт их только читает
 * (в реестре §6.6 ключей пока нет - отдельная карточка на migrate-to-store).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { boardPath, readBoardSafe } from './lib/board.mjs';
import { readCiStatus } from './lib/ci-status.mjs';
import { mainCheckoutRoot } from './lib/session-files.mjs';
import { resolveDbPath } from './lib/store/db.mjs';
import { boardStatusDrift } from './rules/task-status.mjs';

/** Порог тишины файла доски: за это время панель успела бы записать всё, что держала в памяти. */
export const DEFAULT_QUIET_MIN = 10;
/** Ключи маркера завершённой миграции (settings, §6.6). */
export const MIGRATION_COMPLETE_KEY = 'migration.complete';
export const MIGRATION_COUNTS_KEY = 'migration.counts';
/** Без этих таблиц БД не является хранилищем оркестратора. */
export const REQUIRED_TABLES = Object.freeze(['cards', 'card_comments', 'measurements', 'settings']);
/** Счётчики, которые сверяет migration.counts: три числа приёмки среза F. */
export const COUNTED_ENTITIES = Object.freeze(['cards', 'comments', 'measurements']);
export const STATUS_LABELS = Object.freeze({ ok: 'ок', warn: 'warn', fail: 'fail' });
const DAY_MS = 86_400_000;

const USAGE = [
  'использование: node scripts/cutover-check.mjs [--json] [--panel-off] [--quiet-min N]',
  '  [--db <файл>] [--board <файл>] [--ci-status <файл>] [--root <каталог>]',
].join('\n');

const pad = (value, width) => String(value).padEnd(width);

/** Сумма комментариев по карточкам доски: сверка идёт с историей источника, а не с числом карточек. */
export function boardCommentCount(board) {
  return (board?.cards ?? []).reduce((sum, card) => sum + (Array.isArray(card?.comments) ? card.comments.length : 0), 0);
}

/** Значение settings-ключа из read-only БД: present=false - ключа нет, error - value_json не JSON. */
export function readSetting(db, key) {
  const row = db.prepare('SELECT value_json FROM settings WHERE key = ?').get(key);
  if (!row) return { present: false, value: null };
  try {
    return { present: true, value: JSON.parse(String(row.value_json)) };
  } catch {
    return { present: true, value: null, error: 'value_json не разбирается как JSON' };
  }
}

/** Фактические счётчики БД: те же три вида, что в migration.counts. */
export function readDbCounts(db) {
  const one = (sql) => Number(db.prepare(sql).get().n);
  return {
    cards: one('SELECT COUNT(*) AS n FROM cards'),
    comments: one('SELECT COUNT(*) AS n FROM card_comments'),
    measurements: one('SELECT COUNT(*) AS n FROM measurements'),
  };
}

/**
 * Сверка migration.counts с БД и доской. Карточки и комментарии сверяются с обоими
 * источниками (маркер и живая доска), замеры - только с БД: на доске их нет.
 * Расхождение печатается числами обеих сторон, чтобы не гадать, кто отстал.
 */
export function compareMigrationCounts({ markerCounts, dbCounts = null, boardCounts = null } = {}) {
  if (!markerCounts || typeof markerCounts !== 'object' || Array.isArray(markerCounts)) {
    return { ok: false, rows: [], problems: [MIGRATION_COUNTS_KEY + ': нет значения или это не объект'] };
  }
  const rows = [];
  const problems = [];
  const defs = [
    { key: 'cards', name: 'карточки', withBoard: true },
    { key: 'comments', name: 'комментарии', withBoard: true },
    { key: 'measurements', name: 'замеры', withBoard: false },
  ];
  for (const def of defs) {
    const marker = markerCounts[def.key];
    const row = {
      key: def.key,
      name: def.name,
      marker: Number.isInteger(marker) && marker >= 0 ? marker : null,
      db: dbCounts ? dbCounts[def.key] : null,
      board: def.withBoard && boardCounts ? boardCounts[def.key] : null,
    };
    rows.push(row);
    if (row.marker === null) {
      problems.push(def.name + ': в ' + MIGRATION_COUNTS_KEY + ' нет целого ' + def.key);
      continue;
    }
    if (row.db !== null && row.db !== row.marker) {
      problems.push(def.name + ': ' + MIGRATION_COUNTS_KEY + '=' + row.marker + ', в БД=' + row.db);
    }
    if (row.board !== null && row.board !== row.marker) {
      problems.push(def.name + ': ' + MIGRATION_COUNTS_KEY + '=' + row.marker + ', на доске=' + row.board);
    }
  }
  return { ok: problems.length === 0, rows, problems };
}

/** Панель старой доски: recent mtime - риск потери записи из памяти панели, явный флаг снимает вопрос. */
export function panelVerdict({ panelOff = false, mtimeMs = null, now = new Date(), quietMin = DEFAULT_QUIET_MIN } = {}) {
  if (panelOff) {
    return { status: 'ok', detail: 'панель старой доски отключена явно (--panel-off): mtime не проверяется' };
  }
  if (!Number.isFinite(mtimeMs)) {
    return { status: 'fail', detail: 'файла доски нет или его mtime не читается - проверить нечего' };
  }
  const ageMin = Math.max(0, (now.getTime() - mtimeMs) / 60_000);
  if (ageMin >= quietMin) {
    return { status: 'ok', detail: 'файл доски не менялся ' + Math.floor(ageMin) + ' мин (порог ' + quietMin + ')' };
  }
  return {
    status: 'fail',
    detail: 'файл доски менялся ' + Math.floor(ageMin) + ' мин назад (< ' + quietMin + '): закрой панель старой доски '
      + 'или передай --panel-off после явного отключения',
  };
}

/** Статус CI: красный по свежему коммиту - fail; устаревший/чужой/отсутствующий - warn, не блокирует. */
export function ciVerdict(status, { now = new Date(), headSha = '' } = {}) {
  if (!status) return { status: 'warn', detail: 'статуса CI нет (tmp/ci-status.json): CI не проверен, гейт мягкий' };
  const at = Date.parse(String(status.at ?? ''));
  if (!Number.isFinite(at)) {
    return { status: 'warn', detail: 'у статуса CI нет времени «at»: свежесть не определить, пересобери node scripts/ci-status.mjs' };
  }
  const fresh = now.getTime() - at <= DAY_MS;
  const sha = String(status.sha ?? status.headSha ?? '');
  const short = sha ? sha.slice(0, 8) : '';
  const otherSha = Boolean(headSha && sha && sha.toLowerCase() !== String(headSha).toLowerCase());
  if (status.red) {
    if (!fresh) return { status: 'warn', detail: 'красный CI старше суток (' + status.at + '): пересобери node scripts/ci-status.mjs' };
    if (otherSha) return { status: 'warn', detail: 'красный CI от другого коммита (' + short + ', HEAD ' + headSha.slice(0, 8) + '): пересобери статус' };
    return {
      status: 'fail',
      detail: 'CI красный: ' + ((status.jobs ?? []).join(', ') || 'job-ы не перечислены') + (status.runUrl ? ' · ' + status.runUrl : ''),
    };
  }
  if (/in_progress|queued|pending/i.test(String(status.conclusion ?? status.status ?? ''))) {
    return { status: 'warn', detail: 'CI ещё идёт (' + (status.conclusion ?? status.status) + '): дождись финального статуса' };
  }
  if (!fresh) return { status: 'warn', detail: 'статус CI старше суток (' + status.at + '): зелёный мог устареть, пересобери' };
  if (otherSha) return { status: 'warn', detail: 'статус CI от другого коммита (' + short + ', HEAD ' + headSha.slice(0, 8) + ')' };
  return { status: 'ok', detail: 'CI зелёный' + (short ? ' · ' + short : '') + (status.conclusion ? ' · ' + status.conclusion : '') };
}

/** План переключения и отката текстом: что нажать, что закоммитить, как вернуться (M.3). */
export function cutoverPlan({ quietMin = DEFAULT_QUIET_MIN } = {}) {
  return {
    switch: [
      'Закрыть панель старой доски в DSH и не открывать её: файл .dsh-kanban.json должен '
        + quietMin + ' мин не меняться (или панель отключена явно: --panel-off).',
      'Прогнать node scripts/guard.mjs --strict: должен быть чистый (этот чеклист проверяет маркер, '
        + 'счётчики и In Progress, guard - остальные правила).',
      'Снять свежий backup БД в .dsh/backups/: VACUUM INTO делает node scripts/migrate-to-store.mjs --apply '
        + 'перед записью; самый свежий .db - точка отката.',
      'Включить плагин оркестратора в профиле DSH (plugin_manager или cordis.patch.yml) и перезапустить DSH: '
        + 'старая панель доски больше не поднимается.',
      'Проверить в новой панели: карточек столько же, сколько на доске, In Progress - с открытыми замерами.',
    ],
    commit: [
      'В ветку цикла (pool.branch из scripts/process-config.json): код и тесты cutover-check, '
        + 'tasks/cutover-checklist.md и отчёт среза.',
      'Не коммитить .dsh/orchestrator.db* (он в .gitignore) и tmp-файлы: БД и статусы - локальное состояние, не исходники.',
      '.dsh-kanban.json остаётся архивом источника: после cutover его правки - только импорт/экспорт (Приложение M.1).',
    ],
    rollback: [
      'Выключить или снять плагин оркестратора, перезапустить DSH.',
      'При остановленном плагине восстановить БД: скопировать самый свежий .dsh/backups/<дата>.db поверх '
        + '.dsh/orchestrator.db и удалить оставшиеся orchestrator.db-wal / orchestrator.db-shm.',
      'Снова включить прежнюю панель доски и перезагрузить DSH.',
      'Сверить .dsh-kanban.json с .last-good / .bak (ревизия и карточки): detectLoss из scripts/lib/board.mjs '
        + 'покажет пропажу; расхождение - восстановить снимок.',
      'Причину отката записать в карточку; повторный cutover - только после зелёного node scripts/cutover-check.mjs.',
    ],
  };
}

/** SHA текущего HEAD для сверки статуса CI; не git - пустая строка (сверка отключается). */
function headShaOf(dir) {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function readCiStatusFile(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Полный прогон чеклиста. Только чтение; возвращает отчёт и exitCode, не бросает на
 * ожидаемых расхождениях (битая БД, отсутствующий маркер - это данные отчёта, не падение).
 */
export function runCutoverCheck({
  root = mainCheckoutRoot(process.cwd()), dbFile = '', boardFile = '', ciStatusFile = '',
  panelOff = false, quietMin = DEFAULT_QUIET_MIN, now = new Date(), headSha = '',
} = {}) {
  const paths = {
    root,
    db: resolveDbPath({ root, file: dbFile }),
    board: boardPath(boardFile),
    ciStatus: ciStatusFile ? path.resolve(ciStatusFile) : '(tmp/ci-status.json главного checkout)',
  };
  const checks = [];
  const add = (id, title, status, detail) => checks.push({ id, title, status, detail });

  const boardResult = readBoardSafe(paths.board);
  const board = boardResult.board;
  const boardProblem = boardResult.problems.slice(0, 3).join('; ') || 'доска не читается';

  let db = null;
  try {
    // 1) БД существует и открывается (read-only: схема не мигрируется молча).
    if (!fs.existsSync(paths.db)) {
      add('db', 'БД существует и открывается', 'fail', 'нет файла БД: ' + paths.db);
    } else {
      try {
        db = new DatabaseSync(paths.db, { readOnly: true });
        const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => String(row.name)));
        const missing = REQUIRED_TABLES.filter((name) => !tables.has(name));
        if (missing.length) {
          add('db', 'БД существует и открывается', 'fail', 'в БД нет таблиц: ' + missing.join(', '));
          db.close();
          db = null;
        } else {
          const version = Number(db.prepare('PRAGMA user_version').get().user_version ?? 0);
          add('db', 'БД существует и открывается', 'ok', 'открылась read-only: ' + path.basename(paths.db) + ', user_version ' + version);
        }
      } catch (error) {
        if (db) {
          try { db.close(); } catch { /* соединение уже мертво */ }
          db = null;
        }
        add('db', 'БД существует и открывается', 'fail', 'не открывается: ' + (error?.message ?? String(error)));
      }
    }

    // 2) маркер завершённой миграции.
    let markerCounts = null;
    if (!db) {
      add('marker', 'маркер ' + MIGRATION_COMPLETE_KEY, 'fail', 'не проверить: БД не открылась');
    } else {
      const marker = readSetting(db, MIGRATION_COMPLETE_KEY);
      if (!marker.present) add('marker', 'маркер ' + MIGRATION_COMPLETE_KEY, 'fail', MIGRATION_COMPLETE_KEY + ' нет в settings: миграция не отмечена завершённой');
      else if (marker.value !== true) add('marker', 'маркер ' + MIGRATION_COMPLETE_KEY, 'fail', MIGRATION_COMPLETE_KEY + ' = ' + JSON.stringify(marker.value) + ', нужно true');
      else add('marker', 'маркер ' + MIGRATION_COMPLETE_KEY, 'ok', MIGRATION_COMPLETE_KEY + ' = true');
      const counts = readSetting(db, MIGRATION_COUNTS_KEY);
      if (counts.present) markerCounts = counts.value;
    }

    // 3) счётчики: маркер ↔ БД ↔ доска.
    if (!db) {
      add('counts', 'счётчики ' + MIGRATION_COUNTS_KEY, 'fail', 'не проверить: БД не открылась');
    } else {
      const dbCounts = readDbCounts(db);
      const boardCounts = board ? { cards: board.cards.length, comments: boardCommentCount(board) } : null;
      const verdict = compareMigrationCounts({ markerCounts, dbCounts, boardCounts });
      const numbers = 'карточки ' + dbCounts.cards + ', комментарии ' + dbCounts.comments + ', замеры ' + dbCounts.measurements;
      const boardNote = board ? '' : ' (доска не читается - с ней не сверено)';
      if (verdict.ok) add('counts', 'счётчики ' + MIGRATION_COUNTS_KEY, 'ok', 'сходится с БД: ' + numbers + boardNote);
      else add('counts', 'счётчики ' + MIGRATION_COUNTS_KEY, 'fail', verdict.problems.join('; '));
    }

    // 4) колонка доски ↔ ручной Status файлов задач (то же правило, что у guard).
    if (!board) {
      add('status-drift', 'колонка доски ↔ Status файлов', 'fail', 'доска не читается: ' + boardProblem);
    } else {
      const drift = boardStatusDrift(board, { readFile: (rel) => fs.readFileSync(path.resolve(root, rel), 'utf8') });
      if (drift.items.length) {
        const brief = drift.items.slice(0, 5).map((d) => d.card + ': доска=' + d.columnName + ', файл=' + d.fileStatus + ' (' + d.file + ')').join('; ');
        add('status-drift', 'колонка доски ↔ Status файлов', 'fail',
          drift.items.length + ' расхождений из ' + drift.cards + ' карточек: ' + brief + (drift.items.length > 5 ? ' …' : ''));
      } else {
        add('status-drift', 'колонка доски ↔ Status файлов', 'ok',
          'расхождений нет: карточек ' + drift.cards + ', ручных Status ' + drift.manual + ', производных ' + drift.generated);
      }
    }

    // 5) старая панель не пишет доску.
    let mtimeMs = null;
    try { mtimeMs = fs.statSync(paths.board).mtimeMs; } catch { mtimeMs = null; }
    const panel = panelVerdict({ panelOff, mtimeMs, now, quietMin });
    add('panel', 'старая панель не пишет доску', panel.status, panel.detail);

    // 6) In Progress без открытого замера.
    if (!db) {
      add('in-progress', 'In Progress с открытыми замерами', 'fail', 'не проверить: БД не открылась');
    } else {
      const cards = db.prepare("SELECT id FROM cards WHERE column_id = 'in_progress' ORDER BY id").all().map((row) => String(row.id));
      const open = new Set(db.prepare('SELECT card_id FROM measurements WHERE finish_ts IS NULL AND card_id IS NOT NULL').all().map((row) => String(row.card_id)));
      const missing = cards.filter((id) => !open.has(id));
      if (missing.length) add('in-progress', 'In Progress с открытыми замерами', 'fail',
        missing.length + ' из ' + cards.length + ' In Progress без открытого замера: ' + missing.join(', '));
      else add('in-progress', 'In Progress с открытыми замерами', 'ok',
        cards.length ? 'все ' + cards.length + ' In Progress имеют открытый замер' : 'In Progress пуст - нарушений нет');
    }

    // 7) CI последнего пуша.
    const ciStatus = ciStatusFile ? readCiStatusFile(paths.ciStatus) : readCiStatus();
    const ci = ciVerdict(ciStatus, { now, headSha });
    add('ci', 'последний пуш CI зелёный', ci.status,
      ciStatusFile && !ciStatus ? 'файл статуса CI не читается: ' + paths.ciStatus : ci.detail);
  } finally {
    if (db) {
      try { db.close(); } catch { /* уже закрыта */ }
    }
  }

  const fails = checks.filter((check) => check.status === 'fail');
  const warns = checks.filter((check) => check.status === 'warn');
  const ready = fails.length === 0;
  const summary = ready ? 'ГОТОВО' : 'НЕ ГОТОВО: ' + fails.map((check) => check.title).join('; ');
  return {
    ready,
    summary,
    exitCode: ready ? 0 : 1,
    at: now.toISOString(),
    paths,
    checks,
    fails: fails.length,
    warns: warns.length,
    plan: cutoverPlan({ quietMin }),
  };
}

/** Человекочитаемый отчёт: таблица проверок, итог и план переключения/отката. */
export function renderReport(report) {
  const lines = [];
  lines.push('Cutover-чеклист: доска → store');
  lines.push('  БД:        ' + report.paths.db);
  lines.push('  доска:     ' + report.paths.board);
  lines.push('  статус CI: ' + report.paths.ciStatus);
  lines.push('');
  const titleWidth = Math.max(12, ...report.checks.map((check) => check.title.length));
  lines.push(pad('проверка', titleWidth + 2) + pad('статус', 8) + 'детали');
  lines.push(pad('-'.repeat(titleWidth), titleWidth + 2) + pad('------', 8) + '------');
  for (const check of report.checks) {
    lines.push(pad(check.title, titleWidth + 2) + pad(STATUS_LABELS[check.status] ?? check.status, 8) + check.detail);
  }
  lines.push('');
  lines.push('ИТОГ: ' + report.summary);
  if (report.warns) lines.push('предупреждений: ' + report.warns + ' (не блокируют готовность)');
  lines.push('');
  lines.push('План переключения:');
  report.plan.switch.forEach((step, index) => lines.push('  ' + (index + 1) + '. ' + step));
  lines.push('Что закоммитить:');
  report.plan.commit.forEach((step, index) => lines.push('  ' + (index + 1) + '. ' + step));
  lines.push('Откат:');
  report.plan.rollback.forEach((step, index) => lines.push('  ' + (index + 1) + '. ' + step));
  return lines;
}

// --- CLI ------------------------------------------------------------------

class UsageError extends Error {}

export function parseArgs(argv) {
  const opts = { json: false, panelOff: false, quietMin: DEFAULT_QUIET_MIN, dbFile: '', boardFile: '', ciStatusFile: '', root: '', help: false };
  const valueKeys = { '--db': 'dbFile', '--board': 'boardFile', '--ci-status': 'ciStatusFile', '--root': 'root' };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') opts.json = true;
    else if (arg === '--panel-off') opts.panelOff = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--quiet-min') {
      const value = argv[i + 1];
      const n = Number(value);
      if (value === undefined || value.startsWith('--') || !Number.isFinite(n) || n < 0) throw new UsageError('--quiet-min: нужно неотрицательное число минут');
      opts.quietMin = n;
      i += 1;
    } else if (valueKeys[arg]) {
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
  const report = runCutoverCheck({
    root: opts.root ? path.resolve(opts.root) : mainCheckoutRoot(process.cwd()),
    dbFile: opts.dbFile,
    boardFile: opts.boardFile,
    ciStatusFile: opts.ciStatusFile,
    panelOff: opts.panelOff,
    quietMin: opts.quietMin,
    headSha: headShaOf(opts.root ? path.resolve(opts.root) : process.cwd()),
  });
  if (opts.json) console.log(JSON.stringify(report, null, 2));
  else for (const line of renderReport(report)) console.log(line);
  return report.exitCode;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) process.exitCode = main(process.argv.slice(2));
