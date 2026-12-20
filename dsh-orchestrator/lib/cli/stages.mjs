#!/usr/bin/env node
// k6010: CLI backfill этапов старых замеров из сохранённых сессий DSH.
//
//   stages backfill --card <id> [--dry-run] [--sessions-root <dir>]... [--session <id>]... [--store <db>] [--json]
//
// Источник - сохранённые сессии DSH ($DSH_HOME/sessions по умолчанию, архивы - явным
// --sessions-root): этапы восстанавливаются тем же проектором, что у lifecycle, и пишутся
// в store API замера. Без --sessions-root читается только $DSH_HOME/sessions.
import fs from 'node:fs';
import path from 'node:path';

import { isCliEntry } from '../cli-entry.mjs';
import { resolveDbPath } from '../store/db.mjs';
import { openStore } from '../store/index.mjs';
import { sessionRoots } from '../services/dsh-sessions.mjs';
import { applyStagesBackfill, formatBackfillReport, planStagesBackfill } from '../services/stages-backfill.mjs';

export const USAGE = `
stages backfill --card <id> [--dry-run] [--sessions-root <dir>]... [--session <id>]...
                [--store <db>] [--json]

  --card <id>            карточка, чьи закрытые замеры чинятся
  --dry-run              только показать план, store не менять
  --sessions-root <dir>  корень хранилища сессий (можно несколько; архивы - явно)
  --session <id>         явно названная сессия: её этапы раскладываются по окнам замеров
  --store <db>           store оркестратора (по умолчанию .dsh/orchestrator.db главного checkout)
  --json                 машинный отчёт вместо строк
`.trim();

const CARD_RE = /^k\d+$/;

/** Разбор аргументов; неизвестный аргумент - ошибка, а не молчаливое игнорирование. */
export function parseArgs(argv = []) {
  const command = argv[0] ?? '';
  const options = {
    command, card: '', store: '', sessionsRoots: [], sessions: [], dryRun: false, json: false,
    help: ['--help', '-h', 'help'].includes(command),
  };
  const rest = argv.slice(1);
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    const value = () => {
      const next = rest[i + 1];
      if (next === undefined || next.startsWith('--')) throw new Error(arg + ': нужно значение');
      i += 1;
      return next;
    };
    switch (arg) {
      case '--card': options.card = value(); break;
      case '--store': options.store = value(); break;
      case '--sessions-root': options.sessionsRoots.push(value()); break;
      case '--session': options.sessions.push(value()); break;
      case '--dry-run': options.dryRun = true; break;
      case '--json': options.json = true; break;
      case '--help': case '-h': options.help = true; break;
      default: throw new Error('неизвестный аргумент ' + arg);
    }
  }
  if (options.card && !CARD_RE.test(options.card)) throw new Error('--card: id карточки вида k6010');
  return options;
}

/**
 * Один запуск CLI: открыть store, спланировать backfill, применить (кроме dry-run), напечатать отчёт.
 * @returns {Promise<number>} код выхода: 0 - успех, 1 - ошибка store/чтения, 2 - ошибка аргументов
 */
export async function main(argv = process.argv.slice(2), { createStore = openStore, stdout = process.stdout, stderr = process.stderr } = {}) {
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
  if (options.command !== 'backfill') {
    stderr.write('stages: подкоманда backfill обязательна\n' + USAGE + '\n');
    return 2;
  }
  if (!options.card) {
    stderr.write('stages backfill: --card <id> обязателен\n' + USAGE + '\n');
    return 2;
  }
  const dbFile = options.store ? path.resolve(options.store) : resolveDbPath({});
  if (!fs.existsSync(dbFile)) {
    stderr.write('stages backfill: store не найден: ' + dbFile + '\n');
    return 1;
  }
  const store = createStore({ file: dbFile });
  try {
    const plan = await planStagesBackfill({
      store,
      card: options.card,
      roots: options.sessionsRoots.length ? options.sessionsRoots : sessionRoots(),
      sessions: options.sessions,
      dryRun: options.dryRun,
    });
    const applied = options.dryRun ? [] : applyStagesBackfill({ store, plan });
    stdout.write(options.json
      ? JSON.stringify({ ...plan, applied }, null, 2) + '\n'
      : formatBackfillReport(plan, { applied }));
    return 0;
  } catch (error) {
    stderr.write('stages backfill: ' + (error?.message ?? error) + '\n');
    return 1;
  } finally {
    store.close?.();
  }
}

if (isCliEntry(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }).catch((error) => {
    console.error('stages: ' + (error?.message ?? error));
    process.exitCode = 1;
  });
}