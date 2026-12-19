#!/usr/bin/env node
/**
 * k5191: миграция устаревших ключей settings по карте переименований.
 *
 *   node scripts/settings-migrate.mjs [--apply] [--db <файл>]
 *
 * По умолчанию dry-run: печатает таблицу «from → to: renamed/duplicate/invalid» и ничего не пишет.
 * --apply применяет миграцию одной транзакцией; повторный запуск ничего не меняет (идемпотентно).
 * --db - работа с копией/бэкапом вместо живого store (по умолчанию .dsh/orchestrator.db).
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

import { openDatabase, resolveDbPath } from './lib/store/db.mjs';
import { migrateSettings, SETTINGS_RENAME_MAP } from './lib/store/settings.mjs';

const USAGE = `использование:
  node scripts/settings-migrate.mjs [--apply] [--db <файл>]`;

const FLAGS = new Set(['apply', 'db', 'help']);

/** Аргументы как у прочих CLI: --флаг [значение]; всё без флага - позиционные. */
export function parseArgs(argv = []) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { out._.push(arg); continue; }
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next != null && !next.startsWith('--')) { out[key] = next; i++; } else out[key] = true;
  }
  return out;
}

function fail(text) {
  console.error('✗ ' + text);
  console.error(USAGE);
  return 1;
}

const dbFile = (args) => (typeof args.db === 'string' ? path.resolve(args.db) : resolveDbPath({}));

/** dry-run открывает БД readOnly: он не должен ни мигрировать схему, ни переключать WAL. */
function openStoreFile(file, { readOnly }) {
  if (!fs.existsSync(file)) throw new Error('БД не найдена: ' + file);
  return readOnly ? new DatabaseSync(file, { readOnly: true }) : openDatabase({ file });
}

/** Таблица миграции: ключи - ASCII, поэтому padEnd даёт ровные колонки. */
function printTable(rows) {
  const fromWidth = Math.max(...rows.map((row) => row.from.length), 'from'.length);
  const toWidth = Math.max(...rows.map((row) => row.to.length), 'to'.length);
  console.log('  ' + 'from'.padEnd(fromWidth) + '  →  ' + 'to'.padEnd(toWidth) + '  статус');
  for (const row of rows) {
    console.log('  ' + row.from.padEnd(fromWidth) + '  →  ' + row.to.padEnd(toWidth) + '  ' + row.status);
  }
}

function cmdMigrate(args) {
  const apply = args.apply === true;
  const db = openStoreFile(dbFile(args), { readOnly: !apply });
  try {
    const result = migrateSettings(db, { dryRun: !apply });
    const rows = [
      ...result.renamed.map(({ from, to }) => ({ from, to, status: 'renamed' })),
      ...result.skipped.map(({ from, reason }) => ({ from, to: SETTINGS_RENAME_MAP[from] ?? '?', status: reason })),
    ];
    if (rows.length === 0) {
      console.log('нечего мигрировать: устаревших ключей нет');
      return 0;
    }
    printTable(rows);
    const count = (status) => rows.filter((row) => row.status === status).length;
    console.log('');
    console.log('итого: renamed ' + count('renamed') + ', duplicate ' + count('duplicate') + ', invalid ' + count('invalid'));
    if (count('invalid') > 0) console.log('invalid: значение не по реестру нового ключа - старый ключ оставлен как есть');
    console.log(apply ? '✓ миграция завершена' : 'dry-run: ничего не записано; повтори с --apply');
  } catch (error) {
    return fail('миграция не выполнена: ' + error.message);
  } finally {
    db.close();
  }
  return 0;
}

export function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) { console.log(USAGE); return 0; }
  if (args._.length === 0 && !args.apply && !args.db) { console.log(USAGE); return 0; }
  if (args._.length > 0) return fail('лишние аргументы: ' + args._.join(' '));
  const unknown = Object.keys(args).filter((key) => key !== '_' && !FLAGS.has(key));
  if (unknown.length) return fail('неизвестные флаги: ' + unknown.map((key) => '--' + key).join(', '));
  return cmdMigrate(args);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) process.exitCode = main();
