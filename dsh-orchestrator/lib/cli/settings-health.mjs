#!/usr/bin/env node
/**
 * k5184: health-check реестра настроек store.
 *
 *   node scripts/settings-health.mjs           таблица ключей и итог «ok N, unknown M, invalid K»
 *   node scripts/settings-health.mjs --json    машинный вывод (объект settingsHealth)
 *
 * Читает settings из store (.dsh/orchestrator.db главного checkout) read-only и ничего не меняет:
 * неизвестный ключ, устаревший ключ или невалидное значение - находка диагностики, а не ошибка.
 * Код выхода: 0 - диагностика выполнена при любых находках; 2 - плохие аргументы;
 * 1 - БД не открылась или не читается (команда не выполнена).
 */
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

import { resolveDbPath } from '../store/db.mjs';
import { settingsHealth } from '../store/settings.mjs';
import { deprecatedSettingReason } from '../store/settings-audit.mjs';

const USAGE = `использование:
  node scripts/settings-health.mjs [--json]

Проверяет ключи settings в store против реестра §6.6, ничего не меняя.
  --json  машинный вывод
Код выхода: 0 - диагностика (находки не влияют), 2 - плохие аргументы, 1 - БД не открылась.`;

/** Аргументы: только --json и --help; всё остальное - плохие аргументы (код 2). */
export function parseArgs(argv = []) {
  const args = { json: false, help: false, bad: [] };
  for (const arg of argv) {
    if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else args.bad.push(arg);
  }
  return args;
}

/** Read-only соединение: диагностика не имеет права мигрировать схему или писать WAL. */
function openReadOnly(file) {
  if (!fs.existsSync(file)) throw new Error('БД не найдена: ' + file);
  return new DatabaseSync(file, { readOnly: true });
}

const pad = (text, width) => String(text).padEnd(width);

/** Таблица: ключ, статус, детали; значения валидных секретов не печатаются вообще. */
function printTable(dbFile, health) {
  const rows = [
    ...health.known.map((key) => ({ key, status: 'ok', detail: '' })),
    ...health.deprecated.map((key) => ({ key, status: 'deprecated', detail: 'устарел: ' + (deprecatedSettingReason(key) ?? 'значение больше не читается') })),
    ...health.unknown.map((item) => ({ key: item.key, status: 'unknown', detail: item.valuePreview })),
    ...health.invalid.map((item) => ({ key: item.key, status: 'invalid', detail: item.error })),
  ].sort((a, b) => a.key.localeCompare(b.key));
  console.log('store: ' + dbFile);
  if (rows.length) {
    const keyWidth = Math.max(...rows.map((row) => row.key.length));
    const statusWidth = Math.max(...rows.map((row) => row.status.length));
    console.log(pad('КЛЮЧ', keyWidth) + '  ' + pad('СТАТУС', statusWidth) + '  ЗНАЧЕНИЕ / ОШИБКА');
    for (const row of rows) console.log(pad(row.key, keyWidth) + '  ' + pad(row.status, statusWidth) + '  ' + row.detail);
  } else {
    console.log('настроек в БД нет');
  }
  console.log(`итог: ok ${health.known.length}, unknown ${health.unknown.length}, invalid ${health.invalid.length}`);
}

export function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log(USAGE);
    return 0;
  }
  if (args.bad.length) {
    console.error('✗ неизвестные аргументы: ' + args.bad.join(' '));
    console.error(USAGE);
    return 2;
  }
  const file = resolveDbPath({});
  let db;
  try {
    db = openReadOnly(file);
    const health = settingsHealth(db);
    if (args.json) process.stdout.write(JSON.stringify(health) + '\n');
    else printTable(file, health);
    return 0;
  } catch (error) {
    console.error('✗ health-check не выполнен: ' + error.message);
    return 1;
  } finally {
    db?.close();
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) process.exitCode = main();
