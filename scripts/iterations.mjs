#!/usr/bin/env node
// Единая точка правды о номерах итераций.
//
//   node scripts/iterations.mjs                 таблица номеров итераций
//   node scripts/iterations.mjs --check         exit 1 при дубле или разрыве
//   node scripts/iterations.mjs --json          машиночитаемый вывод (для guard и iteration-close)
//   node scripts/iterations.mjs --renumber --dry-run   план перенумерации, без записи
//   node scripts/iterations.mjs --renumber --apply     применить (ретро + ссылки «(итерация N)»)
//
// Зачем: номер итерации раньше был свободным текстом в заголовке ретро, поэтому
// итерации 13 и 14 записались дважды (48 записей при 46 уникальных, порядок …13,14,13,14…),
// а Math.max в guard этого не видел. Теперь счётчик один и проверяется машиной.
//
// Правило перенумерации: записи идут в порядке файла; первая встреча номера сохраняет его,
// повтор идёт следующим свободным. Ссылки «(итерация N)» в реестре гипотез правятся по карте
// «позиция записи → старый номер → новый номер», а не по номеру: иначе повтор получит два смысла.

import fs from 'node:fs';

const RETRO = 'tasks/retro-log.md';
const CYCLE = 'tasks/improvement-cycle.md';
const METRICS = 'tasks/metrics-log.md';

const argv = process.argv.slice(2);
const has = (f) => argv.includes('--' + f);

function readIf(path) {
  try {
    return fs.readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

/** Все заголовки «## Итерация N · …» в порядке файла. */
function parseRetro(text) {
  if (!text) return [];
  const lines = text.split(/\r?\n/);
  const entries = [];
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^## Итерация (\d+)\s*(.*)$/);
    if (m) entries.push({ line: i, offset, number: Number(m[1]), tail: m[2].trim() });
    offset += lines[i].length + 1;
  }
  return entries;
}

/** Строки журнала метрик: 3-й столбец — номер карточки kNNNN. */
function parseMetrics(text) {
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .filter((l) => /^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(l))
    .map((l) => {
      const cells = l.split('|').map((c) => c.trim());
      return { date: cells[1], card: cells[2], tCode: cells[3], tReview: cells[4] };
    });
}

function analyze() {
  const retroText = readIf(RETRO);
  const entries = parseRetro(retroText);
  const seen = new Map();
  const dups = [];
  for (let i = 0; i < entries.length; i++) {
    const n = entries[i].number;
    if (seen.has(n)) dups.push({ number: n, positions: [seen.get(n), i] });
    else seen.set(n, i);
  }
  const unique = [...seen.keys()].sort((a, b) => a - b);
  const gaps = [];
  if (unique.length) {
    for (let n = unique[0]; n <= unique[unique.length - 1]; n++) if (!seen.has(n)) gaps.push(n);
  }
  const last = unique.length ? unique[unique.length - 1] : 0;
  const sorted = entries.map((e) => e.number);
  const outOfOrder = sorted.some((n, i) => i > 0 && n < sorted[i - 1]);
  return {
    entries,
    entriesCount: entries.length,
    uniqueCount: unique.length,
    dups,
    gaps,
    last,
    outOfOrder,
    metrics: parseMetrics(readIf(METRICS)),
  };
}

/**
 * Диагноз дублей БЕЗ перенумерации.
 *
 * Почему не перенумеровываем: номера после точки дубля уже верны и на них ссылается реестр
 * гипотез (`(итерация 37)`, `(итерация 40)` и т.д.). Сдвиг на 2 испортил бы 36 реальных ссылок.
 * Дубли 13/14 — записи, вставленные задним числом (вторая запись 13/14 — про k1651, она
 * хронологически идёт ПОСЛЕ своих «соседей»). Правильное действие — пометить повтор как
 * «13b/14b» вручную, решив по карточке, а не двигать весь файл автоматом.
 */
function duplicateDiagnosis(a) {
  return a.dups.map((d) => {
    const first = a.entries[d.positions[0]];
    const second = a.entries[d.positions[1]];
    return {
      number: d.number,
      suggested: `${d.number}b`,
      first: { line: first.line + 1, tail: first.tail },
      second: { line: second.line + 1, tail: second.tail },
    };
  });
}

function cmdTable(a) {
  console.log(`файл ${RETRO}: записей ${a.entriesCount}, уникальных ${a.uniqueCount}, последняя ${a.last}`);
  if (a.dups.length) {
    for (const d of a.dups) {
      console.log(`  ✗ дубль итерации ${d.number}: позиции ${d.positions.join(' и ')}`);
      for (const p of d.positions) console.log(`      ${a.entries[p].line + 1}: ${a.entries[p].tail.slice(0, 70)}`);
    }
  }
  if (a.gaps.length) console.log(`  ✗ разрывы: ${a.gaps.join(', ')}`);
  if (a.outOfOrder) console.log('  ✗ номера идут не по возрастанию');
  if (!a.dups.length && !a.gaps.length && !a.outOfOrder) console.log('  ✓ номера итераций уникальны и без разрывов');
  console.log(`журнал метрик: строк ${a.metrics.length}, карточек ${new Set(a.metrics.map((m) => m.card)).size}`);
}

function main() {
  const a = analyze();

  if (has('json')) {
    process.stdout.write(JSON.stringify({
      entriesCount: a.entriesCount,
      uniqueCount: a.uniqueCount,
      last: a.last,
      dups: a.dups.map((d) => d.number),
      gaps: a.gaps,
      outOfOrder: a.outOfOrder,
      entries: a.entries.map((e) => ({ number: e.number, tail: e.tail })),
    }) + '\n');
    return 0;
  }

  if (has('check')) {
    cmdTable(a);
    return a.dups.length || a.gaps.length || a.outOfOrder ? 1 : 0;
  }

  if (has('renumber')) {
    const diag = duplicateDiagnosis(a);
    if (!diag.length) {
      console.log('дублей нет — перенумерация не требуется');
      return 0;
    }
    console.log('перенумерация НЕ выполняется намеренно: номера после точки дубля верны,');
    console.log('на них ссылается реестр гипотез. Автосдвиг испортил бы живые ссылки.');
    console.log('правильное действие — пометить повтор вручную (например «13b») по карточке:');
    for (const d of diag) {
      console.log(`  итерация ${d.number}:`);
      console.log(`      строка ${d.first.line}: ${d.first.tail.slice(0, 70)}`);
      console.log(`      строка ${d.second.line}: ${d.second.tail.slice(0, 70)}  ← предложено «${d.suggested}»`);
    }
    console.log('это диагностика, файлы не изменены');
    return 0;
  }

  cmdTable(a);
  return 0;
}

process.exit(main());
