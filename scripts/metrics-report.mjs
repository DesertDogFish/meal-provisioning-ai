#!/usr/bin/env node
// Отчёт по метрикам: агрегат ПО КАРТОЧКЕ, а не по строке, и куда должен бить следующий цикл.
//
//   node scripts/metrics-report.mjs             сводка: этапы, медианы, карточки, топ-2 этапа
//   node scripts/metrics-report.mjs --json      для guard
//   node scripts/metrics-report.mjs --last 20   только последние N итераций
//
// Зачем: в metrics-log.md одна карточка занимает несколько строк (k1691 — 6, k1700 — 3),
// поэтому «медиана t_code 20» считалась по строкам, а по карточкам выходило другое.
// Этапы берём из сырого журнала tasks/metrics-raw.jsonl (тип stage) — там минуты по фазам.

import fs from 'node:fs';

const METRICS = 'tasks/metrics-log.md';
const RAW = 'tasks/metrics-raw.jsonl';

const argv = process.argv.slice(2);
const has = (f) => argv.includes('--' + f);
const arg = (n, d) => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};

const readIf = (p) => {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return null;
  }
};

const median = (arr) => {
  if (!arr.length) return null;
  const a = [...arr].sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
};
const p90 = (arr) => {
  if (!arr.length) return null;
  const a = [...arr].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor(a.length * 0.9))];
};
const num = (v) => {
  // Внимание: String('нет').replace(/[^\d.]/g,'') === '', а Number('') === 0 —
  // именно так «нет» раньше превращалось в измеренный ноль и портило медиану.
  const s = String(v ?? '').trim();
  if (!s || /^~+$/.test(s)) return null;
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

// ----- строки журнала метрик (построчно)
const rows = [];
const text = readIf(METRICS) || '';
for (const line of text.split(/\r?\n/)) {
  if (!/^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(line)) continue;
  const c = line.split('|').map((x) => x.trim());
  rows.push({ date: c[1], card: c[2], tCode: num(c[3]), tReview: num(c[4]), files: num(c[7]), tree: num(c[8]), note: c[10] || '' });
}

// ----- агрегат по карточке: берём максимум по файлам, медиану по t_code (карточка = несколько строк)
const byCard = new Map();
for (const r of rows) {
  if (!/^k\d+$/.test(r.card || '')) continue;
  const e = byCard.get(r.card) || { card: r.card, lines: 0, tCodes: [], tReviews: [], files: [], note: '' };
  e.lines++;
  if (r.tCode !== null) e.tCodes.push(r.tCode);
  if (r.tReview !== null) e.tReviews.push(r.tReview);
  if (r.files !== null) e.files.push(r.files);
  if (r.note) e.note = r.note;
  byCard.set(r.card, e);
}
const cards = [...byCard.values()].map((e) => ({
  card: e.card,
  lines: e.lines,
  tCode: median(e.tCodes),
  tReview: median(e.tReviews),
  files: e.files.length ? Math.max(...e.files) : null,
  ci: e.note.match(/\[тип:\s*([^\]]+)\]/)?.[1] || '—',
}));

// ----- этапы из сырого журнала
const stageSec = {};
let stageTotal = 0;
const raw = readIf(RAW);
if (raw) {
  for (const line of raw.split('\n').filter(Boolean)) {
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      continue;
    }
    if (r.kind !== 'stage') continue;
    const sec = Number(r.sec) || 0;
    if (sec <= 0) continue;
    stageSec[r.name] = (stageSec[r.name] || 0) + sec;
    stageTotal += sec;
  }
}
const stages = Object.entries(stageSec)
  .map(([name, sec]) => ({ name, min: Math.round(sec / 60), pct: stageTotal ? Math.round((sec / stageTotal) * 100) : 0 }))
  .sort((a, b) => b.min - a.min);
const top2 = stages.slice(0, 2).map((s) => s.name);

const tCodeAll = cards.map((c) => c.tCode).filter((v) => v !== null);
const tReviewAll = cards.map((c) => c.tReview).filter((v) => v !== null);
const emptyRuns = rows.filter((r) => r.files === 0 && r.tree === 0).length;
// Заглушки: в колонке t_review массово стоит одно и то же значение («5» — 11 строк из 46).
// Настоящие замеры ревью не могут повторяться ровно с такими же числами, поэтому признак —
// доминирование одного значения СРЕДИ СЫРЫХ ЯЧЕЕК (не среди медиан по карточкам: там нули — это норма).
const reviewRawValues = rows.map((r) => r.tReview).filter((v) => v !== null);
const reviewSuspicious = (() => {
  const freq = new Map();
  for (const v of reviewRawValues) freq.set(v, (freq.get(v) || 0) + 1);
  let best = [null, 0];
  for (const [v, n] of freq) if (n > best[1]) best = [v, n];
  return { value: best[0], count: best[1], dominant: reviewRawValues.length > 0 && best[1] / reviewRawValues.length > 0.4 };
})();
const reviewReliable = reviewRawValues.length > 0 && !reviewSuspicious.dominant;

const report = {
  rows: rows.length,
  cards: cards.length,
  tCode: { median: median(tCodeAll), p90: p90(tCodeAll), n: tCodeAll.length },
  tReview: {
    median: median(tReviewAll),
    p90: p90(tReviewAll),
    n: tReviewAll.length,
    // t_review уходит в отчёт только если в колонке лежат настоящие замеры
    reliable: reviewReliable,
    suspiciousFillers: reviewSuspicious.count,
    fillerValue: reviewSuspicious.value,
    noData: rows.length - tReviewAll.length,
  },
  stages,
  top2,
  emptyRuns,
  multiLineCards: cards.filter((c) => c.lines > 1).map((c) => `${c.card}×${c.lines}`),
};

if (has('json')) {
  process.stdout.write(JSON.stringify(report) + '\n');
  process.exit(0);
}

console.log(`строк в журнале ${report.rows}, карточек ${report.cards}, карточек с несколькими строками: ${report.multiLineCards.join(', ') || 'нет'}`);
console.log(`t_code по карточкам: медиана ${report.tCode.median ?? '—'} мин, p90 ${report.tCode.p90 ?? '—'} (n=${report.tCode.n})`);
if (report.tReview.reliable) {
  console.log(`t_review по карточкам: медиана ${report.tReview.median ?? '—'} мин, p90 ${report.tReview.p90 ?? '—'} (n=${report.tReview.n})`);
} else {
  console.log(`t_review НЕ ИЗМЕРЯЕТСЯ: значение «${report.tReview.fillerValue}» занимает ${report.tReview.suspiciousFillers} строк — заполнитель, ещё ${report.tReview.noData} строк «нет». Медиана по такой колонке бессмысленна`);
}
console.log(`строк с нулевым объёмом (files=0, tree=0): ${report.emptyRuns} — в средние их тянуть нельзя`);
console.log('этапы по времени:');
for (const s of report.stages) console.log(`  ${s.name.padEnd(12)} ${String(s.min).padStart(5)} мин  ${String(s.pct).padStart(3)}%`);
console.log(`СЛЕДУЮЩИЙ ЦИКЛ ДОЛЖЕН БИТЬ ПО: ${report.top2.join(' и ')}`);
