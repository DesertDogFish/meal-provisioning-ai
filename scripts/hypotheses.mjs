#!/usr/bin/env node
// Приборная панель гипотез: что открыто, сколько наблюдений, где буксует.
//
//   node scripts/hypotheses.mjs               таблица открытых и мёртвых гипотез
//   node scripts/hypotheses.mjs --json        для guard
//   node scripts/hypotheses.mjs --stale 3     считать буксующей, если последнее наблюдение старше 3 итераций
//
// Зачем: к итерации 48 из шести открытых гипотез двигалась одна (H25). Наблюдения
// сыпались на уже подтверждённые (H22, H15), а H24 не получила ни одного. Правило
// «раз в 5 итераций вердикт» этого не видит: формально наблюдения есть.

import fs from 'node:fs';

import { HYPOTHESIS_STALE_AFTER, VERDICT_N, nextHypothesisId } from './lib/hypothesis-machine.mjs';
import { REGISTRY_JSON, REGISTRY_MD, duplicateOf, loadRegistry, removedWithNumericObservations, similarHypothesis, writeCache } from './lib/hypothesis-registry.mjs';
import { hypothesisStatus } from './lib/hypothesis-status.mjs';

const CYCLE = REGISTRY_MD;
const RETRO = 'tasks/retro-log.md';

const argv = process.argv.slice(2);
const arg = (n, d) => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};
const has = (f) => argv.includes('--' + f);
const STALE = Number(arg('stale', String(HYPOTHESIS_STALE_AFTER)));

// Отсутствующий файл — не повод падать: прибор должны вызывать и на полупустом дереве
// (guard, бриф, тесты). Нет реестра — открытых гипотез нет; нет ретро — итерация 0.
const readOr = (p) => {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return '';
  }
};
const cycle = readOr(CYCLE);
const retro = readOr(RETRO);

if (argv[0] === 'add') {
  const text = arg('text', '').trim();
  const prediction = arg('prediction', '').trim();
  if (!text || !prediction) {
    console.error('нужно: node scripts/hypotheses.mjs add --text "гипотеза" --prediction "что и по какой метрике"');
    process.exit(2);
  }
  const rows = loadRegistry().rows;
  const dup = duplicateOf(rows, text);
  if (dup) {
    console.error(`гипотеза дословно дублирует ${dup} — дай вердикт или наблюдение по ней: node scripts/hypotheses.mjs verdict ${dup} --status <...> --evidence "…"`);
    process.exit(3);
  }
  const similar = similarHypothesis(rows, text);
  if (similar) {
    console.error(`гипотеза почти дублирует ${similar.id} (Jaccard ${similar.score}) — дай вердикт или наблюдение по ней, новую не заводим`);
    process.exit(3);
  }
  const ids = [...cycle.matchAll(/^\|\s*H(\d+)\s*\|/gm)].map((m) => Number(m[1]));
  const next = String(Math.max(0, ...ids) + 1);
  const today = new Date().toISOString().slice(5, 10).split('-').reverse().join('.');
  const row = `| H${next} | ${today} | ${text.replace(/\|/g, '/')} | ${prediction.replace(/\|/g, '/')} | проверяется |`;
  const lines = cycle.split(/\r?\n/);
  let last = -1;
  for (let i = 0; i < lines.length; i++) if (/^\|\s*H\d+\s*\|/.test(lines[i])) last = i;
  if (last < 0) {
    console.error('не нашёл реестр гипотез (строки «| Hn |») в ' + CYCLE);
    process.exit(4);
  }
  lines.splice(last + 1, 0, row);
  fs.writeFileSync(CYCLE, lines.join('\n'));
  console.log(`${next} добавлена: ${row}`);
  process.exit(0);
}

if (argv[0] === 'verdict') {
  const id = (argv[1] || '').trim().toUpperCase();
  const status = arg('status', '');
  const evidence = arg('evidence', '').trim();
  const ALLOWED = ['подтверждена', 'опровергнута', 'снята', 'ожидает-ci'];
  if (!/^H\d+$/.test(id)) {
    console.error('нужно: node scripts/hypotheses.mjs verdict H<n> --status <...> --evidence "..."');
    process.exit(2);
  }
  if (!ALLOWED.includes(status)) {
    console.error('--status: ' + ALLOWED.join(' | '));
    process.exit(2);
  }
  if (!evidence) {
    console.error('нужно --evidence "<числа/факт, на чём основан вердикт>"');
    process.exit(2);
  }
  const lines = cycle.split(/\r?\n/);
  let headerCells = 0;
  let statusIdx = -1;
  let evIdx = -1;
  for (const line of lines) {
    if (!/^\|\s*#\s*\|/.test(line)) continue;
    const cells = line.split('|').map((c) => c.trim());
    headerCells = cells.length;
    statusIdx = cells.findIndex((c, n) => n > 0 && /^статус/i.test(c));
    evIdx = cells.findIndex((c, n) => n > 0 && /^доказательств/i.test(c));
    break;
  }
  const rowIdx = lines.findIndex((l) => new RegExp('^\\|\\s*' + id + '\\s*\\|').test(l));
  if (rowIdx < 0) {
    console.error(`${id} нет в живом реестре (итоговые H лежат в архиве и не редактируются)`);
    process.exit(2);
  }
  if (status === 'снята' && !/причин|план|замер|почему|невозможно проверить/i.test(evidence)) {
    console.error('снята требует --evidence с причиной и планом замера: почему гипотеза не проверяется и что вместо неё будет измеряться');
    process.exit(2);
  }
  const cells = lines[rowIdx].split('|');
  const byColumn = statusIdx > 0 && cells.length === headerCells;
  const ev = evidence.replace(/\|/g, '/');
  if (byColumn) {
    cells[statusIdx] = ' ' + status + ' ';
    if (evIdx > 0) cells[evIdx] = ' ' + ev + ' ';
    else cells.splice(cells.length - 1, 0, ' ' + ev + ' ');
  } else {
    let last = cells.length - 1;
    while (last > 0 && !cells[last].trim()) last--;
    cells[last] = ' ' + status + ' ';
    cells.splice(cells.length - 1, 0, ' ' + ev + ' ');
  }
  lines[rowIdx] = cells.join('|');
  fs.writeFileSync(CYCLE, lines.join('\n'));
  console.log(`${id}: ${status} · ${ev}`);
  process.exit(0);
}

const loaded = loadRegistry({ mdPath: CYCLE, jsonPath: REGISTRY_JSON });
const mdRegistry = loaded.rows;
if (has('next-id') || argv[0] === 'next-id') {
  console.log(nextHypothesisId(mdRegistry.map((r) => r.id)));
  process.exit(0);
}

if (argv[0] === 'reconcile') {
  const list = removedWithNumericObservations(mdRegistry, cycle);
  if (!list.length) console.log('снятых гипотез с числовыми наблюдениями нет');
  for (const x of list) console.log(`${x.id}: снята при наблюдении с числами — пересмотри вердикт: ${x.observations.join(' | ').slice(0, 160)}`);
  if (has('strict') && list.length) process.exit(1);
  process.exit(0);
}

if (has('sync')) {
  // Кэш всегда собирается из Markdown и подписывается штампом этого Markdown.
  const stamp = writeCache(loaded.mdText, mdRegistry, { mdPath: CYCLE, jsonPath: REGISTRY_JSON });
  console.log(`реестр синхронизирован: ${REGISTRY_JSON} · H ${mdRegistry.length} · штамп ${stamp.sourceHash.slice(0, 12)}`);
  process.exit(0);
}
// Источник выбирает штамп, а не mtime: без совпадения штампа решения читают Markdown.
const registry = loaded.registry;
const registrySource = loaded.source;

// Статусы распознаются одной лексикой из scripts/lib/hypothesis-registry.mjs:
// «проверяется» - это статус ячейки, а не строка наблюдения с укушенным словом
// (\b перед кириллицей в JS-регэкспе не работает).

const status = hypothesisStatus({
  registry,
  cycleText: cycle,
  retroText: retro,
  staleAfter: STALE,
});

if (has('json')) {
  process.stdout.write(
    JSON.stringify({
      lastIter: status.lastIter,
      registrySource,
      staleAfter: status.staleAfter,
      open: status.open,
      dead: status.dead,
      fresh: status.fresh,
      stuck: status.stuck,
      moving: status.moving,
      noData: status.noData,
      waitingCi: status.waitingCi,
      overdue: status.overdue,
      extended: status.extended,
    }) + '\n',
  );
  process.exit(0);
}

const { open, moving, stuck, dead, fresh } = status;
console.log(`итерация ${status.lastIter} · открытых ${open.length}: движется ${moving.length}, буксует ${stuck.length}, мёртвых ${dead.length}, новых ${fresh.length}`);
// A-5 (k4541): moving/stuck/dead/fresh приходят id-строками (hypothesis-status.mjs:136-140),
// а fmt писался под строку реестра - r.id у строки undefined и padEnd падал.
// Разрешаем id в строку реестра, недостающие поля - безопасными значениями.
const rowById = new Map(status.rows.map((r) => [r.id, r]));
const fmt = (r) => {
  const row = typeof r === 'string' ? rowById.get(r) : r;
  if (!row) return `  ${String(r)}`;
  const extension = row.extension;
  return `  ${String(row.id ?? '?').padEnd(4)} n=${String(row.n ?? 0).padEnd(2)} последнее=${String(row.lastObs ?? '—').padEnd(3)} без движения=${String(row.idle ?? '—').padEnd(3)} дедлайн=${row.deadline ?? '—'}${row.overdue ? ' ПРОСРОЧЕН' : ''}${extension != null ? ' продлён(n=' + extension + ')' : ''} ${row.text ?? ''}`;
};
if (moving.length) {
  console.log(`движутся (n<${VERDICT_N} — идут к вердикту):`);
  for (const r of moving) console.log(fmt(r));
}
if (stuck.length) {
  console.log(`буксуют (последнее наблюдение старше ${STALE} итераций):`);
  for (const r of stuck) console.log(fmt(r));
}
if (dead.length) {
  console.log('мёртвые (нет ни одного наблюдения):');
  for (const r of dead) console.log(fmt(r));
}
console.log(`всего в реестре ${status.rows.length}, с вердиктом ${status.verdicts}`);
