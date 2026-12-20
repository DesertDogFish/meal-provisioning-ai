/**
 * k5887 (срез 4): статус CI - runtime-состояние store, tmp/ci-status.json - только
 * явный экспорт/импорт для внешних инструментов, а не второй источник.
 *
 *   dsh-orchestrator ci-status import [--file tmp/ci-status.json] [--branch <b>] [--store <db>]
 *   dsh-orchestrator ci-status show   [--branch <b>] [--json] [--store <db>]
 *   dsh-orchestrator ci-status export [--out tmp/ci-status.json] [--branch <b>] [--store <db>]
 *
 * Один статус на ветку (branch - PK): повтор импорта по той же ветке заменяет прежний,
 * история не копится. Читает и пишет store только главного checkout - из worktree
 * не появляется вторая база.
 */
import fs from 'node:fs';
import path from 'node:path';

import { openStore } from '../store/index.mjs';
import { runtimeDbPath } from '../store/db.mjs';
import { poolBranch } from '../session-settings.mjs';

/** Файл-экспорт: не источник правды, поэтому и лежит в эфемерном tmp/. */
export const CI_STATUS_FILE = 'tmp/ci-status.json';

/** Путь store: явный файл важнее корня, корень - как у рантайма (главный checkout). */
export function ciStatusStoreFile({ root, file } = {}) {
  return file ? path.resolve(file) : runtimeDbPath({ root });
}

/** JSON статуса: принимается только объект - массив или строка не станут статусом молча. */
export function parseCiStatusJson(text = '') {
  const data = JSON.parse(String(text ?? ''));
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('ci-status: ожидается JSON-объект { sha, red, conclusion, jobs, at }');
  }
  return data;
}

/**
 * Импорт файла в store: ветка аргумента важнее поля файла, иначе ветка цикла.
 * Поля сверх формы (workflow, runUrl) сохраняются как есть.
 */
export function importCiStatus({ store, file = CI_STATUS_FILE, branch = null } = {}) {
  if (!store?.ciStatus?.save) throw new TypeError('importCiStatus.store: нужен открытый store');
  const data = parseCiStatusJson(fs.readFileSync(file, 'utf8'));
  const target = String(branch || data.branch || poolBranch()).trim();
  return store.ciStatus.save({
    ...data,
    branch: target,
    at: data.at || new Date().toISOString(),
  });
}

/** Статус ветки из store: нет записи - null (гейт остаётся мягким). */
export function readCiStatusEntry({ root, file, branch = poolBranch() } = {}) {
  const dbFile = ciStatusStoreFile({ root, file });
  if (!fs.existsSync(dbFile)) return null;
  const store = openStore({ file: dbFile });
  try {
    return store.ciStatus.get(branch);
  } finally {
    store.close();
  }
}

function parseArgs(argv = []) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) { out[key] = next; i += 1; } else out[key] = true;
  }
  return out;
}

const USAGE = 'использование: ci-status import [--file <json>] [--branch <b>] [--store <db>] | ci-status show [--branch <b>] [--json] [--store <db>] | ci-status export [--out <json>] [--branch <b>] [--store <db>]';

/** CLI статуса CI: импорт старого tmp-файла, чтение store и явный экспорт. */
export function main(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv;
  const args = parseArgs(rest);
  const dbFile = ciStatusStoreFile({ file: typeof args.store === 'string' ? args.store : '' });
  const branch = typeof args.branch === 'string' ? args.branch : poolBranch();
  if (command === 'import') {
    const file = typeof args.file === 'string' ? path.resolve(args.file) : CI_STATUS_FILE;
    if (!fs.existsSync(file)) {
      console.error('файла нет: ' + file + ' (импортировать нечего)');
      return 2;
    }
    const store = openStore({ file: dbFile });
    try {
      const status = importCiStatus({ store, file, branch });
      console.log('импорт ' + file + ' → store: ' + status.branch + ' · ' + (status.conclusion || (status.red ? 'red' : 'green'))
        + ' · ' + String(status.sha || '').slice(0, 8) + ' · jobs ' + status.jobs.length);
      return 0;
    } finally {
      store.close();
    }
  }
  if (command === 'show') {
    const status = readCiStatusEntry({ file: dbFile, branch });
    if (!status) {
      console.log('статуса CI по ' + branch + ' в store нет');
      return 0;
    }
    console.log(args.json
      ? JSON.stringify(status, null, 2)
      : [branch, status.conclusion || (status.red ? 'red' : 'green'), String(status.sha || '').slice(0, 8), status.at, status.jobs.join(', ')].filter(Boolean).join(' · '));
    return 0;
  }
  if (command === 'export') {
    const status = readCiStatusEntry({ file: dbFile, branch });
    if (!status) {
      console.error('статуса CI по ' + branch + ' в store нет - экспортировать нечего');
      return 2;
    }
    const out = typeof args.out === 'string' ? path.resolve(args.out) : CI_STATUS_FILE;
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(status) + '\n', 'utf8');
    console.log('экспорт ' + out + ': ' + branch + ' · ' + (status.conclusion || (status.red ? 'red' : 'green')));
    return 0;
  }
  console.error(USAGE);
  return 2;
}
