#!/usr/bin/env node
// k6002: CLI worker-процесса автозакрытия Done-итераций.
//
// Запускается supervisor'ом из тика на ОДНО захваченное задание:
//   node lib/cli/auto-iteration-worker.mjs --store <db> --root <dir> --job <id> --worker-id <id>
// Ручные операции того же CLI (фолбэк без тика):
//   --next                    взять следующее готовое задание и обработать
//   --requeue <id|карточка>    снять blocked/failed в pending (свежий бюджет попыток)
//   --status                  показать хвост очереди
// Лог ограничен по размеру (--log): файл не растёт бесконечно.
import fs from 'node:fs';
import path from 'node:path';

import { isCliEntry } from '../cli-entry.mjs';
import { openStore } from '../store/index.mjs';
import { DEFAULT_BACKOFF_SEC, DEFAULT_LEASE_MS, DEFAULT_MAX_ATTEMPTS } from '../store/auto-iteration-queue.mjs';
import { processNextAutoIterationJob, runAutoIterationJob } from '../services/auto-iteration-worker.mjs';

export const USAGE = `
auto-iteration-worker --store <db> [--root <dir>] (--job <id> | --next)
                     [--worker-id <id>] [--max-attempts N] [--backoff 60,300,1800,3600]
                     [--log <file>]
auto-iteration-worker --store <db> --requeue <jobId|cardId>
auto-iteration-worker --store <db> --status
`.trim();

const DEFAULT_LOG_BYTES = 64 * 1024;

const finitePositive = (value, fallback, name) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new Error(name + ': положительное число обязательно');
  return number;
};

export function parseArgs(argv = []) {
  const options = {
    store: '', root: '', job: null, next: false, workerId: '', leaseMs: DEFAULT_LEASE_MS,
    maxAttempts: DEFAULT_MAX_ATTEMPTS, backoffSec: DEFAULT_BACKOFF_SEC, log: '',
    requeue: null, status: false, help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) throw new Error(arg + ': нужно значение');
      i += 1;
      return next;
    };
    switch (arg) {
      case '--store': options.store = value(); break;
      case '--root': options.root = value(); break;
      case '--job': options.job = Number(value()); if (!Number.isInteger(options.job) || options.job <= 0) throw new Error('--job: целый id > 0'); break;
      case '--next': options.next = true; break;
      case '--worker-id': options.workerId = value(); break;
      case '--lease-ms': options.leaseMs = finitePositive(value(), DEFAULT_LEASE_MS, '--lease-ms'); break;
      case '--max-attempts': options.maxAttempts = finitePositive(value(), DEFAULT_MAX_ATTEMPTS, '--max-attempts'); break;
      case '--backoff': {
        const list = value().split(',').map((item) => Number(item.trim())).filter((item) => Number.isFinite(item) && item > 0);
        if (!list.length) throw new Error('--backoff: список секунд через запятую (60,300,1800,3600)');
        options.backoffSec = list;
        break;
      }
      case '--log': options.log = value(); break;
      case '--requeue': options.requeue = value(); break;
      case '--status': options.status = true; break;
      case '--help': case '-h': options.help = true; break;
      default: throw new Error('неизвестный аргумент ' + arg);
    }
  }
  return options;
}

/**
 * Лог с потолком: при переполнении старая половина отбрасывается, а не копится.
 * Ошибка записи лога не роняет воркер - журнал очереди остаётся источником правды.
 */
export function createCappedLog(file, { maxBytes = DEFAULT_LOG_BYTES } = {}) {
  if (!file) return () => {};
  return (text) => {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      let size = 0;
      try { size = fs.statSync(file).size; } catch { size = 0; }
      const line = '[' + new Date().toISOString() + '] ' + String(text) + '\n';
      if (size + Buffer.byteLength(line) > maxBytes) {
        let existing = '';
        try { existing = fs.readFileSync(file, 'utf8'); } catch { existing = ''; }
        fs.writeFileSync(file, existing.slice(-Math.floor(maxBytes / 2)) + line);
      } else {
        fs.appendFileSync(file, line);
      }
    } catch { /* лог не критичен */ }
  };
}

const workerIdOf = (options) => options.workerId
  || 'worker-' + process.pid + '-' + Date.now().toString(36);

/**
 * Один запуск CLI: открыть store, выполнить действие, закрыть store.
 * @returns {number} код выхода: 0 - успех/idle/skipped, 1 - blocked/failed, 2 - ошибка аргументов.
 */
export function main(argv = process.argv.slice(2), {
  createStore = openStore, stdout = process.stdout, stderr = process.stderr,
} = {}) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    stderr.write(String(error?.message ?? error) + '\n' + USAGE + '\n');
    return 2;
  }
  if (options.help) {
    stdout.write(USAGE + '\n');
    return 0;
  }
  if (!options.store) {
    stderr.write('--store <db> обязателен\n' + USAGE + '\n');
    return 2;
  }
  const root = options.root ? path.resolve(options.root) : path.dirname(path.dirname(path.resolve(options.store)));
  let store;
  try {
    store = createStore({ file: options.store });
    if (options.status) {
      stdout.write(JSON.stringify(store.autoIterationQueue.list({ limit: 50 }), null, 2) + '\n');
      return 0;
    }
    if (options.requeue !== null) {
      const numeric = /^\d+$/.test(options.requeue);
      const job = store.autoIterationQueue.requeue(numeric
        ? { id: Number(options.requeue) }
        : { cardId: options.requeue });
      stdout.write(JSON.stringify(job) + '\n');
      return job ? 0 : 1;
    }
    if (options.job === null && !options.next) {
      stderr.write('--job <id>, --next, --requeue или --status обязателен\n' + USAGE + '\n');
      return 2;
    }
    const log = createCappedLog(options.log);
    const common = {
      store, root, log,
      maxAttempts: options.maxAttempts,
      backoffSec: options.backoffSec,
      leaseMs: options.leaseMs,
    };
    const result = options.job !== null
      ? runAutoIterationJob({ ...common, jobId: options.job, workerId: workerIdOf(options) })
      : processNextAutoIterationJob({ ...common, workerId: workerIdOf(options), leaseMs: options.leaseMs });
    stdout.write(JSON.stringify(result) + '\n');
    return result.status === 'blocked' || result.status === 'failed' ? 1 : 0;
  } catch (error) {
    stderr.write('auto-iteration-worker: ' + String(error?.stack ?? error) + '\n');
    return 1;
  } finally {
    try { store?.close(); } catch { /* уже закрыт */ }
  }
}

if (isCliEntry(import.meta.url)) process.exitCode = main();