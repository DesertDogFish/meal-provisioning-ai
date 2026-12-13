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

import { nextHypothesisId } from './lib/hypothesis-machine.mjs';

const CYCLE = 'tasks/improvement-cycle.md';
const RETRO = 'tasks/retro-log.md';

const argv = process.argv.slice(2);
const arg = (n, d) => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};
const has = (f) => argv.includes('--' + f);
const STALE = Number(arg('stale', '3'));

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

// k2042: запись вердикта - единственный способ закрыть H. Иначе при n=4 можно
// было записать 5-е наблюдение и упереться в guard.
if (argv[0] === 'verdict') {
  const id = (argv[1] || '').trim().toUpperCase();
  const status = arg('status', '');
  const evidence = arg('evidence', '').trim();
  const ALLOWED = ['подтверждена', 'опровергнута', 'снята'];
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
const DEADLINE_ROUNDS = 5;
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

// Реестр: строки таблицы «| Hn | дата | гипотеза | предсказание | статус |».
// ВАЖНО: строка может содержать лишние «|» внутри предсказания (дроби, перечни), поэтому
// индекс «последняя минус два» неверен. Статус — последняя НЕПУСТАЯ ячейка строки.
// k2042: статус читается из СВОЕЙ колонки (по шапке таблицы), а не «последняя ячейка»:
// в новом формате последняя колонка - доказательство. Старый формат без шапки со
// «статусом» читается как раньше (последняя непустая ячейка) - история совместима.
let statusCol = -1;
let evidenceCol = -1;
let deadlineCol = -1;
let headerCells = 0;
for (const line of cycle.split(/\r?\n/)) {
  if (!/^\|\s*#\s*\|/.test(line)) continue;
  const cells = line.split('|').map((c) => c.trim());
  const i = cells.findIndex((c, n) => n > 0 && /^статус/i.test(c));
  if (i > 0) {
    statusCol = i;
    headerCells = cells.length;
    evidenceCol = cells.findIndex((c, n) => n > 0 && /^доказательств/i.test(c));
    deadlineCol = cells.findIndex((c, n) => n > 0 && /^дедлайн/i.test(c));
  }
  break;
}
const mdRegistry = [];
for (const line of cycle.split(/\r?\n/)) {
  const m = line.match(/^\|\s*(H\d+)\s*\|\s*(\d{2}\.\d{2})\s*\|/);
  if (!m) continue;
  const cells = line.split('|').map((c) => c.trim());
  const nonEmpty = cells.filter(Boolean);
  // Колонке верим, только если ячеек ровно столько же, сколько в шапке: строка
  // со «|» внутри предсказания (старый формат) сдвигает колонки - тогда последняя непустая.
  const byColumn = statusCol > 0 && cells.length === headerCells;
  const status = (byColumn ? cells[statusCol] : nonEmpty[nonEmpty.length - 1] || '').trim();
  const text = (byColumn ? cells[3] : nonEmpty[2] || '').trim().slice(0, 70);
  const evidence = (byColumn && evidenceCol > 0 ? cells[evidenceCol] : nonEmpty[nonEmpty.length - 1] || '').trim();
  const deadlineCell = byColumn && deadlineCol > 0 ? cells[deadlineCol] : '';
  const row = { id: m[1], date: m[2], text, status, evidence, deadlineCell };
  // k2429: дедлайн-итерация считается для каждой H и попадает в машинный реестр (--sync).
  row.deadline = deadlineOf(row);
  row.extension = extensionOf(row);
  mdRegistry.push(row);
}

// k2042: машинный реестр. Markdown остаётся источником для человека и правок,
// JSON - быстрый машинный снимок: предпочитаем его, только если он не старше MD.
const REGISTRY_JSON = 'tasks/improvement-cycle.json';
// k2163: номер выдаёт машина - ручная запись H-номера запрещена.
if (has('next-id') || argv[0] === 'next-id') {
  console.log(nextHypothesisId(mdRegistry.map((r) => r.id)));
  process.exit(0);
}

if (has('sync')) {
  fs.writeFileSync(REGISTRY_JSON, JSON.stringify({ generatedAt: new Date().toISOString(), source: CYCLE, hypotheses: mdRegistry }, null, 2) + '\n');
  console.log(`реестр синхронизирован: ${REGISTRY_JSON} · H ${mdRegistry.length}`);
  process.exit(0);
}
let registry = mdRegistry;
let registrySource = 'markdown';
try {
  const j = JSON.parse(fs.readFileSync(REGISTRY_JSON, 'utf8'));
  if (fs.statSync(REGISTRY_JSON).mtimeMs >= fs.statSync(CYCLE).mtimeMs && Array.isArray(j.hypotheses)) {
    registry = j.hypotheses;
    registrySource = 'json';
  }
} catch { /* машинного реестра нет - читаем Markdown */ }

// «Проверяется» — только если это статус ячейки, а не строка наблюдения с укушенным «проверяется».
// \b не работает перед кириллицей в JS-регэкспе (флаг u не помогает): «проверяется» сразу
// после начала строки \b не даёт. Поэтому проверяем префикс явно, без границы слова.
const isOpen = (s) => /^(проверяется|в проверке)/.test(s);
const isVerdict = (s) => /подтверждена|опровергнута|отброшена|недостаточно данных/.test(s);
const isDead = (s) => /снята|заморожена/i.test(s);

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
  const state = !isOpen(r.status)
    ? isVerdict(r.status)
      ? 'вердикт'
      : isDead(r.status)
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
  const overdue = isOpen(r.status) && lastIter > deadline && extension === null;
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
  console.log('движутся (n<4 — идут к вердикту):');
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
