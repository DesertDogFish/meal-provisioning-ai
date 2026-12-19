#!/usr/bin/env node
/**
 * k5163: read-only отчёт расхождений receipts - что result_json заявил, а в store нет.
 *
 *   node scripts/receipts-audit.mjs                 # таблица расхождений и итог
 *   node scripts/receipts-audit.mjs --dry-run       # то же явно: аудит никогда ничего не меняет
 *   node scripts/receipts-audit.mjs --json          # { checked, mismatches } для машин
 *   node scripts/receipts-audit.mjs --limit 100     # только 100 самых свежих receipts
 *   node scripts/receipts-audit.mjs --db copy.db    # аудит копии/бэкапа, а не живого store
 *
 * Ничего не удаляет и не правит: только SELECT. Поэтому код выхода 0 - отчёт напечатан
 * (расхождения и предупреждения - данные отчёта, а не ошибка), 1 - плохие аргументы или БД не открылась.
 * Путь реальной БД берётся из store-слоя (openStore), а сам аудит читает её read-only соединением:
 * второй БД из worktree не появляется, строки не меняются.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

import { openStore } from './lib/store/index.mjs';
import { resolveDbPath } from './lib/store/db.mjs';
import { auditReceipts, receiptAuditText } from './lib/store/receipt-audit.mjs';

const USAGE = 'использование: node scripts/receipts-audit.mjs [--dry-run] [--json] [--limit N] [--db файл]';
const FLAGS = new Set(['dry-run', 'json', 'limit', 'db', 'help']);

/** Аргументы как у прочих CLI: --флаг [значение]; всё без флага - ошибка. */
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

/**
 * Цель аудита: --db - явный файл (копия/бэкап) и только read-only; иначе реальная БД проекта,
 * открытая через openStore - единую точку правды о её пути и схеме (свой путь CLI не держит).
 * Аудит всё равно читает БД вторым read-only соединением: он ничего не меняет.
 */
function openTarget(args) {
  const explicit = typeof args.db === 'string';
  const file = explicit ? path.resolve(args.db) : resolveDbPath({});
  if (!fs.existsSync(file)) throw new Error('БД не найдена: ' + file);
  let store = null;
  let db;
  try {
    if (!explicit) store = openStore({ file });
    db = new DatabaseSync(file, { readOnly: true });
  } catch (error) {
    store?.close();
    throw new Error('БД не открылась: ' + error.message, { cause: error });
  }
  return { db, close: () => { db.close(); store?.close(); } };
}

function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) { console.log(USAGE); return 0; }
  if (args._.length) return fail('лишние аргументы: ' + args._.join(' '));
  const unknown = Object.keys(args).filter((key) => key !== '_' && !FLAGS.has(key));
  if (unknown.length) return fail('неизвестные флаги: ' + unknown.map((key) => '--' + key).join(', '));
  let limit;
  if (args.limit !== undefined) {
    if (typeof args.limit !== 'string') return fail('--limit: нужно целое >= 1');
    limit = Number(args.limit);
    if (!Number.isInteger(limit) || limit < 1) return fail('--limit: целое >= 1');
  }
  if (args.db !== undefined && typeof args.db !== 'string') return fail('--db: нужен путь к файлу БД');
  let target;
  try {
    target = openTarget(args);
  } catch (error) {
    return fail(error.message);
  }
  let report;
  try {
    report = auditReceipts(target.db, { limit });
  } catch (error) {
    return fail('аудит не выполнен: ' + error.message);
  } finally {
    target.close();
  }
  console.log(args.json ? JSON.stringify(report, null, 2) : receiptAuditText(report));
  return 0;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) process.exitCode = main();
