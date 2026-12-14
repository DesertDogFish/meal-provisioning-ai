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

import { DEADLINE_ROUNDS, HYPOTHESIS_STALE_AFTER, VERDICT_N, nextHypothesisId } from './lib/hypothesis-machine.mjs';
import { REGISTRY_JSON, REGISTRY_MD, duplicateOf, isClosed, isOpen, isVerdict, loadRegistry, removedWithNumericObservations, similarHypothesis, writeCache } from './lib/hypothesis-registry.mjs';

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

// process-14.12 (P1-2): официальная точка добавления H — та самая "hypotheses add",
// где владелец требовал dedup. iteration-close использует тот же общий helper.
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

// k2042: запись вердикта - единственный способ закрыть H. Иначе при n=4 можно
// было записать 5-е наблюдение и упереться в guard.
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
  // process-14.12 (P1-2): «снята» — аварийный сброс, а не вердикт. Без причины и плана замера
  // она превращается в способ накопить долг, ничего не доказав (30 снятых против 1 опровергнутой).
  // Проверка после существования H, чтобы неизвестный номер получал свой точный отказ.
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

const lastIter = Math.max(...[...retro.matchAll(/^## Итерация (\d+)/gm)].map((m) => Number(m[1])), 0);

// Наблюдения: «Наблюдение по Hn (итерация N)».
const obs = new Map();
for (const m of cycle.matchAll(/Наблюдение по (H\d+)\s*\(итерация\s+(\d+)\)/g)) {
  if (!obs.has(m[1])) obs.set(m[1], new Set());
  obs.get(m[1]).add(Number(m[2]));
}

// k2429: дедлайн открытой H - итерация, к которой нужен вердикт.
// Явный дедлайн (колонка «дедлайн» или «дедлайн: итерация N» в статусе/доказательстве) главнее;
// иначе последнее наблюдение + 5; без наблюдений - первое упоминание в ретро (или текущая + 5).
const retroSections = String(retro)
  .split(/^## Итерация /m)
  .slice(1)
  .map((p) => ({ iter: Number((p.match(/^(\d+)/) || [])[1] || 0), text: p }));
const firstMentionOf = (id) => {
  const iters = retroSections
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- id гипотезы из реестра
    .filter((s) => new RegExp('\\b' + id + '\\b').test(s.text))
    .map((s) => s.iter)
    .filter(Boolean)
    .sort((a, b) => a - b);
  return iters.length ? iters[0] : null;
};
const explicitDeadlineOf = (r) => {
  const m = [r.deadlineCell, r.status, r.evidence].filter(Boolean).join(' ').match(/дедлайн[^|\d]*(\d+)/i);
  return m ? Number(m[1]) : null;
};
const extensionOf = (r) => {
  const m = [r.status, r.evidence].filter(Boolean).join(' ').match(/нужен ещё замер[^|]*?n\s*=\s*(\d+)/i);
  return m ? Number(m[1]) : null;
};
const deadlineOf = (r) => {
  const explicit = explicitDeadlineOf(r);
  if (explicit) return explicit;
  const iters = [...(obs.get(r.id) || [])].sort((a, b) => a - b);
  const anchor = iters.length ? iters[iters.length - 1] : firstMentionOf(r.id) ?? lastIter;
  return anchor + DEADLINE_ROUNDS;
};

// k2573: реестр разбирает ОДИН модуль (scripts/lib/hypothesis-registry.mjs).
// Markdown - источник правды, JSON - кэш разбора со штампом; кэш годится, только если
// его штамп совпадает с текущим Markdown. mtime больше не решает, кто прав.
const loaded = loadRegistry({ mdPath: CYCLE, jsonPath: REGISTRY_JSON });
const mdRegistry = loaded.rows;
// k2163: номер выдаёт машина - ручная запись H-номера запрещена.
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

// k2042: H, заведённая сегодня, без наблюдений - не «мёртвая»: её просто ещё не проверяли.
// Иначе бриф уходил в фолбэк «все открытые мёртвые» и закрыть итерацию было нельзя.
const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(5, 10).split('-').reverse().join('.');
const rows = registry.map((r) => {
  const iters = [...(obs.get(r.id) || [])].sort((a, b) => a - b);
  const n = iters.length;
  const lastObs = n ? iters[n - 1] : null;
  // Если журнал ретро пуст (lastIter = 0), «без движения» не вычислить: не пишем отрицательные
  // и не считаем такую гипотезу движущейся — состояние «нет данных».
  const idle = lastObs === null || !lastIter ? null : Math.max(0, lastIter - lastObs);
  const state = /^ожидает-ci/i.test(String(r.status ?? '').trim())
    ? 'ожидает-ci'
    : !isOpen(r.status)
    ? isVerdict(r.status)
      ? 'вердикт'
      : isClosed(r.status)
        ? 'закрыта'
        : 'прочее'
    : n === 0
      ? r.date === today ? 'новая' : 'мёртвая'
      : idle === null
        ? 'нет данных'
        : idle > STALE
          ? 'буксует'
          : 'движется';
  // k2429: дедлайн и явное продление («нужен ещё замер, n=k»).
  const deadline = r.deadline ?? deadlineOf(r);
  const extension = r.extension ?? extensionOf(r);
  const overdue = isOpen(r.status) && state !== 'ожидает-ci' && lastIter > deadline && extension === null;
  return { id: r.id, text: r.text, status: r.status.slice(0, 40), n, lastObs, idle, state, deadline, extension, overdue };
});

const open = rows.filter((r) => ['мёртвая', 'буксует', 'движется', 'нет данных', 'новая'].includes(r.state));
const moving = rows.filter((r) => r.state === 'движется');
const stuck = rows.filter((r) => r.state === 'буксует');
const dead = rows.filter((r) => r.state === 'мёртвая');
const fresh = rows.filter((r) => r.state === 'новая');
const noData = rows.filter((r) => r.state === 'нет данных');

if (has('json')) {
  process.stdout.write(
    JSON.stringify({
      lastIter,
      registrySource,
      staleAfter: STALE,
      open,
      dead: dead.map((d) => d.id),
      fresh: fresh.map((f) => f.id),
      stuck: stuck.map((s) => s.id),
      moving: moving.map((m) => m.id),
      noData: noData.map((x) => x.id),
      waitingCi: rows.filter((r) => r.state === 'ожидает-ci').map((r) => r.id),
      // k2429: просроченные дедлайны и явные продления - для guard.
      overdue: rows.filter((r) => r.overdue).map((r) => ({ id: r.id, deadline: r.deadline, n: r.n })),
      extended: rows.filter((r) => isOpen(r.status) && r.extension !== null).map((r) => ({ id: r.id, n: r.n, declared: r.extension })),
    }) + '\n',
  );
  process.exit(0);
}

console.log(`итерация ${lastIter} · открытых ${open.length}: движется ${moving.length}, буксует ${stuck.length}, мёртвых ${dead.length}, новых ${fresh.length}`);
const fmt = (r) =>
  `  ${r.id.padEnd(4)} n=${String(r.n).padEnd(2)} последнее=${String(r.lastObs ?? '—').padEnd(3)} без движения=${String(r.idle ?? '—').padEnd(3)} дедлайн=${r.deadline}${r.overdue ? ' ПРОСРОЧЕН' : ''}${r.extension !== null ? ' продлён(n=' + r.extension + ')' : ''} ${r.text}`;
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
const verdicts = rows.filter((r) => r.state === 'вердикт').length;
console.log(`всего в реестре ${rows.length}, с вердиктом ${verdicts}`);
