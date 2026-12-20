#!/usr/bin/env node
/**
 * k5808: штатная ротация журналов процесса с архивом - сервис пакета.
 *
 *   rotate-journal [--file tasks/retro-log.md] [--keep 60]           план (dry-run)
 *   rotate-journal --file tasks/retro-log.md --keep 60 --apply       перенести
 *   rotate-journal --json                                           машиночитаемый план
 *
 * Поддерживаются retro-log.md, metrics-log.md, metrics-raw.jsonl и improvement-cycle.md
 * (имена файлов; расположение - из workspace-конфига). Архив - <journals.archive>/<YYYY-MM>/.
 * Открытые замеры metrics-raw (start без finish) остаются в живом файле. Живой md-журнал
 * теряет только перенесённые записи и получает строку-указатель; номера итераций
 * не сдвигаются (iterations читает максимум), guard и iteration-close продолжают работать.
 * JSONL-журнал остаётся чистым JSONL без указателя: каждая строка живёт ровно в одном файле.
 * Ручная резка журнала - обход: форматы проверяются здесь.
 */
import fs from 'node:fs';
import path from 'node:path';

import { rotationFor, rotationForKind } from '../process/journal-rotation.mjs';
import { processSettings } from '../guard/lib/process-budget.mjs';
import { workspaceJournalPaths } from './iteration.mjs';
import { isCliEntry } from '../cli-entry.mjs';
import { productFile } from '../runtime-paths.mjs';

/** Бюджет процесса из product.scriptsDir: окно ротации и потолки журналов; в изоляции - дефолты. */
function readBudget(root) {
  const file = productFile('process-budget.json', { root });
  if (!file) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

/**
 * Один прогон ротации: план или применение с архивом.
 *
 * @param {{root?: string, file?: string, keep?: number, apply?: boolean, json?: boolean,
 *   now?: Date, paths?: object, log?: Function}} [params]
 *   root - корень проекта; file - журнал (по умолчанию retro из конфига); keep - окно в итерациях/строках;
 *   apply - перенести (иначе только план); json - машинный вывод; now - часы для тестов; log - вывод CLI.
 * @returns {{code: number, error?: string, file?: string, keep?: number, kind?: string, changed?: boolean,
 *   archive?: string|null, moved?: object, lastBefore?: number|null, lastAfter?: number|null,
 *   liveBytes?: number, archiveBytes?: number, applied?: boolean}}
 */
export function rotateJournal({
  root = process.cwd(),
  file,
  keep,
  apply = false,
  json = false,
  now = new Date(),
  paths = workspaceJournalPaths({ root }),
  log = console.log,
} = {}) {
  const settings = processSettings(readBudget(root));
  const fileRel = String(file ?? paths.retro).replace(/\\/g, '/');
  const keepN = Number(keep) || settings.journalKeepIterations;
  // Вид журнала известен конфигурации проекта и при переименованном файле; имя - фолбэк.
  const CONFIG_KINDS = { retro: 'retro', metrics: 'metrics', raw: 'raw', cycle: 'improvement' };
  const configured = Object.entries(CONFIG_KINDS)
    .find(([key]) => typeof paths[key] === 'string' && paths[key].replace(/\\/g, '/') === fileRel);
  const rotation = configured ? rotationForKind(configured[1]) : rotationFor(fileRel);
  if (!rotation) {
    return {
      code: 2,
      file: fileRel,
      error: `✗ ${fileRel}: ротация поддерживается только для tasks/retro-log.md, tasks/metrics-log.md, tasks/metrics-raw.jsonl и tasks/improvement-cycle.md`,
    };
  }
  /** Журналы, у которых окно и диапазон считаются в итерациях, а не в строках. */
  const byIterations = rotation.kind === 'retro' || rotation.kind === 'improvement';
  const absFile = path.resolve(root, fileRel);
  if (!fs.existsSync(absFile)) return { code: 2, file: fileRel, error: `✗ ${fileRel} не найден` };

  const text = fs.readFileSync(absFile, 'utf8');
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const ext = path.extname(fileRel) || '.md';
  const stem = path.basename(fileRel, ext);
  const date = now.toISOString().slice(0, 10);
  const archiveRoot = String(paths.archive ?? 'tasks/archive').replace(/\\/g, '/').replace(/\/$/, '');

  // Планируем сначала без пути, чтобы получить диапазон для имени архива.
  const probe = rotation.plan(text, { keep: keepN, date, archiveRel: '' });
  if (!probe.changed) {
    if (json) log(JSON.stringify({ file: fileRel, keep: keepN, changed: false, entries: probe.moved.count }));
    else log(`${fileRel}: ротация не нужна — ${byIterations ? 'итераций не больше ' + keepN : 'переносить нечего (окно ' + keepN + ' и открытые замеры)'}`);
    return { code: 0, file: fileRel, keep: keepN, kind: rotation.kind, changed: false, archive: null, moved: probe.moved, applied: false };
  }
  const range = byIterations ? `${probe.moved.first}-${probe.moved.last}` : `${probe.moved.first}_${probe.moved.last}`;
  let archiveRel = `${archiveRoot}/${month}/${stem}-rotated-${range}${ext}`;
  let n = 2;
  while (fs.existsSync(path.resolve(root, archiveRel))) archiveRel = `${archiveRoot}/${month}/${stem}-rotated-${range}-${n++}${ext}`;

  const plan = rotation.plan(text, { keep: keepN, date, archiveRel });
  const liveBytes = Buffer.byteLength(plan.live);
  const archiveBytes = Buffer.byteLength(plan.archive);
  const result = {
    code: 0,
    file: fileRel,
    keep: keepN,
    kind: rotation.kind,
    changed: true,
    archive: archiveRel,
    moved: plan.moved,
    lastBefore: plan.lastBefore ?? null,
    lastAfter: plan.lastAfter ?? null,
    liveBytes,
    archiveBytes,
    applied: false,
  };

  if (json) {
    log(JSON.stringify({
      file: fileRel, keep: keepN, kind: rotation.kind, changed: true, archive: archiveRel,
      moved: plan.moved, lastBefore: plan.lastBefore ?? null, lastAfter: plan.lastAfter ?? null,
      liveBytes, archiveBytes, apply,
    }, null, 2));
    if (!apply) return result;
  }

  if (!apply) {
    log(`план ротации ${fileRel}`);
    log(`  перенести: ${plan.moved.count} ${byIterations ? 'итераций (' + plan.moved.first + '–' + plan.moved.last + ')' : 'строк (' + plan.moved.first + '–' + plan.moved.last + ')'}`);
    log(`  архив: ${archiveRel} (${Math.round(archiveBytes / 1024)} КБ)`);
    log(`  живой файл: ${Math.round(liveBytes / 1024)} КБ (было ${Math.round(Buffer.byteLength(text) / 1024)} КБ)`);
    if (byIterations) log(`  последняя итерация: было ${plan.lastBefore}, станет ${plan.lastAfter} (номер не сдвигается)`);
    log('\nприменить: та же команда с --apply');
    return result;
  }

  // Запись: сначала архив (данные не теряются при сбое), потом живой файл.
  const absArchive = path.resolve(root, archiveRel);
  fs.mkdirSync(path.dirname(absArchive), { recursive: true });
  if (rotation.kind === 'raw') {
    fs.writeFileSync(absArchive, plan.archive + '\n', 'utf8');
  } else {
    const header = [
      `# Архив ротации: ${fileRel}`,
      '',
      `> Перенесено ${date} из \`${fileRel}\` (живой файл хранит последние ${keepN} ${byIterations ? 'итераций' : 'строк'}).`,
      byIterations ? `> Диапазон: итерации ${plan.moved.first}–${plan.moved.last} (${plan.moved.count}).` : `> Диапазон: ${plan.moved.first}–${plan.moved.last} (${plan.moved.count} строк).`,
      '',
    ].join('\n');
    fs.writeFileSync(absArchive, header + '\n' + plan.archive + '\n', 'utf8');
  }
  fs.writeFileSync(absFile, plan.live, 'utf8');

  result.applied = true;
  log(`✓ ротация: ${fileRel} → ${archiveRel}`);
  log(`  перенесено ${plan.moved.count}; живой файл ${Math.round(liveBytes / 1024)} КБ`);
  if (rotation.kind === 'raw') log('дальше: node scripts/iterations.mjs --check && node scripts/metrics-report.mjs && node scripts/guard-api.mjs --strict');
  else log('дальше: node scripts/iterations.mjs --check && node scripts/guard-api.mjs');
  return result;
}

/**
 * CLI ротации: код возврата вместо process.exit.
 * @param {string[]} [argv] аргументы без имени скрипта.
 * @param {{root?: string, log?: Function, error?: Function}} [opts]
 * @returns {number} 0 - план/применено; 2 - неподдерживаемый журнал или файла нет.
 */
export function main(argv = process.argv.slice(2), {
  root = process.cwd(),
  log = console.log,
  error = console.error,
} = {}) {
  const flag = (name) => argv.includes('--' + name);
  const arg = (name, def = '') => {
    const i = argv.indexOf('--' + name);
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def;
  };
  const result = rotateJournal({
    root,
    file: arg('file') || undefined,
    keep: arg('keep') || undefined,
    apply: flag('apply'),
    json: flag('json'),
    log,
  });
  if (result.code !== 0) error(result.error);
  return result.code;
}

if (isCliEntry(import.meta.url)) process.exitCode = main();
