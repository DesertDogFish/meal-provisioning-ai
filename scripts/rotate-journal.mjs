#!/usr/bin/env node
/**
 * Штатная ротация журналов процесса с архивом (process-14.12).
 *   node scripts/rotate-journal.mjs [--file tasks/retro-log.md] [--keep 60]           план (dry-run)
 *   node scripts/rotate-journal.mjs --file tasks/retro-log.md --keep 60 --apply       перенести
 *   node scripts/rotate-journal.mjs --json                                           машиночитаемый план
 *
 * Поддерживаются tasks/retro-log.md, tasks/metrics-log.md, tasks/metrics-raw.jsonl и tasks/improvement-cycle.md.
 * Архив — tasks/archive/<YYYY-MM>/. Открытые замеры metrics-raw (start без finish) остаются в живом файле.
 * Живой md-журнал теряет только перенесённые записи и получает строку-указатель; номера итераций
 * не сдвигаются (iterations.mjs читает максимум), guard и iteration-close продолжают работать.
 * JSONL-журнал остаётся чистым JSONL без указателя: каждая строка живёт ровно в одном файле.
 * Ручная резка журнала — обход: форматы проверяются здесь.
 */
import fs from 'node:fs';
import path from 'node:path';

import { rotationFor } from './lib/journal-rotation.mjs';
import { loadProcessBudget, processSettings } from './process-budget.mjs';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes('--' + name);
const arg = (name, def = '') => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def;
};

const file = arg('file', 'tasks/retro-log.md').replace(/\\/g, '/');
const settings = processSettings(loadProcessBudget());
const keep = Number(arg('keep', String(settings.journalKeepIterations))) || settings.journalKeepIterations;
const apply = flag('apply');
const asJson = flag('json');

const rotation = rotationFor(file);
if (!rotation) {
  console.error(`✗ ${file}: ротация поддерживается только для tasks/retro-log.md, tasks/metrics-log.md, tasks/metrics-raw.jsonl и tasks/improvement-cycle.md`);
  process.exit(2);
}
/** Журналы, у которых окно и диапазон считаются в итерациях, а не в строках. */
const byIterations = rotation.kind === 'retro' || rotation.kind === 'improvement';
if (!fs.existsSync(file)) {
  console.error(`✗ ${file} не найден`);
  process.exit(2);
}

const text = fs.readFileSync(file, 'utf8');
const now = new Date();
const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
const ext = path.extname(file) || '.md';
const stem = path.basename(file, ext);

// Планируем сначала без пути, чтобы получить диапазон для имени архива.
const probe = rotation.plan(text, { keep, date: now.toISOString().slice(0, 10), archiveRel: '' });
if (!probe.changed) {
  if (asJson) console.log(JSON.stringify({ file, keep, changed: false, entries: probe.moved.count }));
  else console.log(`${file}: ротация не нужна — ${byIterations ? 'итераций не больше ' + keep : 'переносить нечего (окно ' + keep + ' и открытые замеры)'}`);
  process.exit(0);
}
const range = byIterations ? `${probe.moved.first}-${probe.moved.last}` : `${probe.moved.first}_${probe.moved.last}`;
let archiveRel = `tasks/archive/${month}/${stem}-rotated-${range}${ext}`;
let n = 2;
while (fs.existsSync(archiveRel)) archiveRel = `tasks/archive/${month}/${stem}-rotated-${range}-${n++}${ext}`;

const plan = rotation.plan(text, { keep, date: now.toISOString().slice(0, 10), archiveRel });

if (asJson) {
  console.log(JSON.stringify({
    file, keep, kind: rotation.kind, changed: true, archive: archiveRel,
    moved: plan.moved, lastBefore: plan.lastBefore ?? null, lastAfter: plan.lastAfter ?? null,
    liveBytes: Buffer.byteLength(plan.live), archiveBytes: Buffer.byteLength(plan.archive), apply,
  }, null, 2));
  if (!apply) process.exit(0);
}

if (!apply) {
  console.log(`план ротации ${file}`);
  console.log(`  перенести: ${plan.moved.count} ${byIterations ? 'итераций (' + plan.moved.first + '–' + plan.moved.last + ')' : 'строк (' + plan.moved.first + '–' + plan.moved.last + ')'}`);
  console.log(`  архив: ${archiveRel} (${Math.round(Buffer.byteLength(plan.archive) / 1024)} КБ)`);
  console.log(`  живой файл: ${Math.round(Buffer.byteLength(plan.live) / 1024)} КБ (было ${Math.round(Buffer.byteLength(text) / 1024)} КБ)`);
  if (byIterations) console.log(`  последняя итерация: было ${plan.lastBefore}, станет ${plan.lastAfter} (номер не сдвигается)`);
  console.log('\nприменить: та же команда с --apply');
  process.exit(0);
}

// Запись: сначала архив (данные не теряются при сбое), потом живой файл.
fs.mkdirSync(path.dirname(archiveRel), { recursive: true });
if (rotation.kind === 'raw') {
  fs.writeFileSync(archiveRel, plan.archive + '\n', 'utf8');
} else {
  const header = [
    `# Архив ротации: ${file}`,
    '',
    `> Перенесено ${now.toISOString().slice(0, 10)} из \`${file}\` (живой файл хранит последние ${keep} ${byIterations ? 'итераций' : 'строк'}).`,
    byIterations ? `> Диапазон: итерации ${plan.moved.first}–${plan.moved.last} (${plan.moved.count}).` : `> Диапазон: ${plan.moved.first}–${plan.moved.last} (${plan.moved.count} строк).`,
    '',
  ].join('\n');
  fs.writeFileSync(archiveRel, header + '\n' + plan.archive + '\n', 'utf8');
}
fs.writeFileSync(file, plan.live, 'utf8');

console.log(`✓ ротация: ${file} → ${archiveRel}`);
console.log(`  перенесено ${plan.moved.count}; живой файл ${Math.round(Buffer.byteLength(plan.live) / 1024)} КБ`);
if (rotation.kind === 'raw') console.log('дальше: node scripts/iterations.mjs --check && node scripts/metrics-report.mjs && node scripts/guard-api.mjs --strict');
else console.log('дальше: node scripts/iterations.mjs --check && node scripts/guard-api.mjs');
