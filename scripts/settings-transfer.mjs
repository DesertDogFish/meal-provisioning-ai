#!/usr/bin/env node
/**
 * k5175: перенос настроек store между инсталляциями.
 *
 *   node scripts/settings-transfer.mjs export --out <файл> [--include-secrets] [--db <файл>]
 *   node scripts/settings-transfer.mjs import --file <файл> [--apply] [--db <файл>]
 *
 * export по умолчанию маскирует секреты: без --include-secrets их значения не выгружаются.
 * import по умолчанию dry-run: печатает план «ключ: старое → новое» и ничего не пишет;
 * запись - только с --apply. Заглушка "<secret>" при импорте пропускается.
 * --db - работа с копией/бэкапом вместо живого store (по умолчанию .dsh/orchestrator.db).
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

import { openDatabase, resolveDbPath } from './lib/store/db.mjs';
import { exportSettings, importSettings, SECRET_PLACEHOLDER } from './lib/store/settings.mjs';

const USAGE = `использование:
  node scripts/settings-transfer.mjs export --out <файл> [--include-secrets] [--db <файл>]
  node scripts/settings-transfer.mjs import --file <файл> [--apply] [--db <файл>]`;

const COMMANDS = Object.freeze({
  export: new Set(['out', 'include-secrets', 'db', 'help']),
  import: new Set(['file', 'apply', 'db', 'help']),
});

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

/** Длинное значение в плане - одной строкой: план читают глазами, а не парсят. */
function short(value) {
  const text = value === null ? '∅' : JSON.stringify(value);
  return text.length > 80 ? text.slice(0, 79) + '…' : text;
}

const dbFile = (args) => (typeof args.db === 'string' ? path.resolve(args.db) : resolveDbPath({}));

/** dry-run импорта и экспорт открывают БД readOnly: они не должны мигрировать схему или переключать WAL. */
function openStoreFile(file, { readOnly }) {
  if (!fs.existsSync(file)) throw new Error('БД не найдена: ' + file);
  return readOnly ? new DatabaseSync(file, { readOnly: true }) : openDatabase({ file });
}

function cmdExport(args) {
  if (typeof args.out !== 'string') return fail('export: нужен --out <файл>');
  const includeSecrets = args['include-secrets'] === true;
  const db = openStoreFile(dbFile(args), { readOnly: true });
  try {
    const data = exportSettings(db, { redacted: !includeSecrets });
    const target = path.resolve(args.out);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify(data, null, 2) + '\n', 'utf8');
    const keys = Object.keys(data).length;
    const masked = Object.values(data).filter((value) => value === SECRET_PLACEHOLDER).length;
    console.log('✓ экспорт: ' + keys + ' ключей'
      + (masked ? ', секретов замаскировано: ' + masked : '')
      + (includeSecrets ? ', секреты включены' : '')
      + ' → ' + target);
  } finally {
    db.close();
  }
  return 0;
}

function cmdImport(args) {
  if (typeof args.file !== 'string') return fail('import: нужен --file <файл>');
  const source = path.resolve(args.file);
  if (!fs.existsSync(source)) return fail('файл не найден: ' + source);
  let data;
  try {
    data = JSON.parse(fs.readFileSync(source, 'utf8'));
  } catch (error) {
    return fail('файл не JSON: ' + error.message);
  }
  const apply = args.apply === true;
  const db = openStoreFile(dbFile(args), { readOnly: !apply });
  try {
    const result = importSettings(db, data, { dryRun: !apply });
    for (const change of result.applied) console.log('  ' + change.key + ': ' + short(change.old) + ' → ' + short(change.new));
    for (const skip of result.skipped) console.log('  ' + skip.key + ': пропущено (' + skip.reason + ')');
    console.log('план: изменится ' + result.applied.length + ', пропущено ' + result.skipped.length
      + ', без изменений ' + result.unchanged.length);
    console.log(apply ? '✓ применено: ' + result.applied.length : 'dry-run: ничего не записано; повтори с --apply');
  } catch (error) {
    return fail('импорт не выполнен: ' + error.message);
  } finally {
    db.close();
  }
  return 0;
}

export function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  const command = args._[0];
  if (command === undefined || args.help) { console.log(USAGE); return 0; }
  if (!Object.hasOwn(COMMANDS, command)) return fail('неизвестная команда: ' + command);
  if (args._.length > 1) return fail('лишние аргументы: ' + args._.slice(1).join(' '));
  const allowed = COMMANDS[command];
  const unknown = Object.keys(args).filter((key) => key !== '_' && !allowed.has(key));
  if (unknown.length) return fail('неизвестные флаги: ' + unknown.map((key) => '--' + key).join(', '));
  try {
    return command === 'export' ? cmdExport(args) : cmdImport(args);
  } catch (error) {
    return fail(error.message);
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) process.exitCode = main();
