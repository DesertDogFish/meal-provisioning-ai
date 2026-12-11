#!/usr/bin/env node
// scripts/feedback.mjs - сводный лог советов агентов «что улучшить».
// Не инкрементальный список: одинаковые советы сливаются, повторяющиеся всегда сверху.
//
//   node scripts/feedback.mjs add --text "…" --agent coder-x --card k1691
//   node scripts/feedback.mjs list
//   node scripts/feedback.mjs close --id 3 --status "применён"
import fs from 'node:fs';

const FILE = 'tasks/agent-feedback.md';
const HEADER = [
  '# Фидбек агентов: что улучшить в процессе',
  '',
  'Сводный лог советов из отчётов сабагентов, агрегированный: повторяющиеся всегда сверху,',
  'со счётчиком совпадений. Обязателен к использованию при постановке задач (брифы)',
  'и в цикле улучшений. Записи добавляет оркестратор, разбирая отчёты.',
  '',
  '```bash',
  'node scripts/feedback.mjs add --text "…" --agent <имя> --card <id>',
  'node scripts/feedback.mjs list',
  'node scripts/feedback.mjs close --id <n> --status "применён|отклонён"',
  '```',
  '',
  '| n | совет | совпадений | источники | статус |',
  '|---|---|---:|---|---|',
].join('\n');

const argv = process.argv.slice(2);
const cmd = argv[0] || 'list';
const arg = (n, d = '') => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};
const tokens = (s) => new Set(
  s.toLowerCase().replace(/[`*_]/g, ' ').replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter((w) => w.length >= 3),
);
const jaccard = (a, b) => {
  const A = tokens(a);
  const B = tokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / new Set([...A, ...B]).size;
};

function readRows() {
  if (!fs.existsSync(FILE)) return [];
  return fs.readFileSync(FILE, 'utf8').split('\n')
    .map((l) => l.match(/^\|\s*(\d+)\s*\|\s*(.+?)\s*\|\s*(\d+)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|$/))
    .filter(Boolean)
    .map((m) => ({ text: m[2], count: Number(m[3]), sources: m[4], status: m[5].trim() }));
}
function writeRows(rows) {
  const sorted = [...rows].sort((a, b) => b.count - a.count);
  fs.writeFileSync(FILE, HEADER + '\n' + sorted.map((r, i) => `| ${i + 1} | ${r.text} | ${r.count} | ${r.sources} | ${r.status} |`).join('\n') + '\n', 'utf8');
}

const rows = readRows();
if (cmd === 'add') {
  const text = arg('text').trim();
  if (!text) {
    console.error('нужно --text');
    process.exit(2);
  }
  const source = [arg('agent'), arg('card') ? `(${arg('card')})` : ''].filter(Boolean).join(' ');
  let best = null;
  let bestScore = 0;
  for (const r of rows) {
    const s = jaccard(r.text, text);
    if (s > bestScore) { bestScore = s; best = r; }
  }
  if (best && bestScore >= 0.5) {
    best.count += 1;
    if (source && !best.sources.includes(source)) best.sources += `, ${source}`;
    console.log(`слился (${bestScore.toFixed(2)}) → ${best.count}x: ${best.text}`);
  } else {
    rows.push({ text, count: 1, sources: source || 'оркестратор', status: 'открыт' });
    console.log(`новая запись: ${text}`);
  }
  writeRows(rows);
} else if (cmd === 'close') {
  const id = Number(arg('id'));
  const status = arg('status', 'применён');
  const target = [...rows].sort((a, b) => b.count - a.count)[id - 1];
  if (!target) {
    console.error('нет записи #' + id);
    process.exit(2);
  }
  target.status = status;
  writeRows(rows);
  console.log(`#${id} → ${status}: ${target.text}`);
} else {
  for (const [i, r] of [...rows].sort((a, b) => b.count - a.count).entries()) {
    console.log(`${i + 1}. [${r.count}] ${r.status} · ${r.text} · ${r.sources}`);
  }
}
