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
//
// k2022: блокеры — отдельная секция. По реестру считается из сырого журнала (stage blocked
// с полем reason), по карточкам — из маркера «[блокеры: …]», который пишет metric.mjs.

import fs from 'node:fs';
import path from 'node:path';
// k4903: статистика метрик (медиана, перцентили) живёт в metrics/queries.mjs - своей копии не держим.
import { median, nearestRankPercentile } from '../process/metrics/queries.mjs';
// k5912: производные метрики §14.2 из store - тот же сервис, что у панели.
import { derivedMetrics } from '../services/derived-metrics.mjs';
import { openStore } from '../store/index.mjs';
import { readJournalTexts } from '../services/iteration-journal.mjs';
import { productFile } from '../runtime-paths.mjs';

const RAW = 'tasks/metrics-raw.jsonl';

const argv = process.argv.slice(2);
const has = (f) => argv.includes('--' + f);
const argValue = (name) => {
  const index = argv.indexOf('--' + name);
  if (index < 0) return undefined;
  const next = argv[index + 1];
  return next && !next.startsWith('--') ? next : null;
};
const daysArg = argValue('days');
const derivedDays = daysArg === undefined ? undefined : Number(daysArg);
if (derivedDays !== undefined && (!Number.isFinite(derivedDays) || derivedDays <= 0)) {
  console.error('--days: положительное число дней');
  process.exit(2);
}

const readIf = (p) => {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return null;
  }
};

const num = (v) => {
  const s = String(v ?? '').trim();
  if (!s || /^~+$/.test(s)) return null;
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

/**
 * k1893: этапы из строки метрики, которую пишет metric.mjs:
 * «[этапы: study 4 · implement 12 · итого 16]» или «[этапы: не применимо]».
 * Старые строки маркера не имеют → null: это «~», а не нули, парсер не ломается.
 */
/** k1908: машинный ключ этапа → русская подпись (для печати человеку). */
const STAGE_LABEL = {
  bootstrap: 'подготовка',
  study: 'изучение',
  data: 'данные',
  implement: 'правки',
  tests: 'тесты',
  gates: 'гейты',
  interactive: 'проверка руками',
  report: 'отчёт',
  blocked: 'блокировка',
  other: 'прочее',
};

/** k1908: русская подпись этапа → машинный ключ (для сводок по этапам). */
const STAGE_KEY = {
  'подготовка': 'bootstrap',
  'изучение': 'study',
  'данные': 'data',
  'правки': 'implement',
  'тесты': 'tests',
  'гейты': 'gates',
  'проверка руками': 'interactive',
  'отчёт': 'report',
  'блокировка': 'blocked',
  'прочее': 'other',
};

const parseStages = (note) => {
  const m = String(note || '').match(/\[этапы:\s*([^\]]+)\]/);
  if (!m) return null;
  if (/не\s+применимо/i.test(m[1])) return { na: true, stages: [], total: 0 };
  const stages = [];
  let total = 0;
  for (const part of m[1].split('·')) {
    const p = part.trim().match(/^([A-Za-z_А-Яа-яЁё\s]+?)\s+(-?\d+(?:\.\d+)?)(?:\s*мин)?$/);
    if (!p) continue;
    const name = p[1].trim();
    if (/^(итого|total)$/i.test(name)) total = Number(p[2]);
    else stages.push({ name: STAGE_KEY[name] || name, min: Number(p[2]) });
  }
  return { na: false, stages, total: total || stages.reduce((s, x) => s + x.min, 0) };
};

/**
 * k2022: блокеры из строки metric.mjs:
 * «[блокеры: всего 7 мин из 16 (44%) · docker 5 · lock 2]».
 * Старые строки маркера не имеют → null («не замерено»), а не нули.
 */
const parseBlockers = (note) => {
  const m = String(note || '').match(/\[блокеры:\s*([^\]]+)\]/);
  if (!m) return null;
  const body = m[1];
  const total = Number(body.match(/всего\s+(-?\d+(?:\.\d+)?)/)?.[1] ?? 0);
  const share = Number(body.match(/\((\d+)%\)/)?.[1] ?? 0);
  const byReason = [];
  for (const part of body.split('·').slice(1)) {
    const p = part.trim().match(/^(.+?)\s+(-?\d+(?:\.\d+)?)$/);
    if (p) byReason.push({ reason: p[1].trim(), min: Number(p[2]) });
  }
  return { total, share, byReason };
};

const rows = [];
// k5887: журнал метрик - из store; tasks/metrics-log.md - рендер, не источник.
const text = readJournalTexts({ root: process.cwd() }).metricsText;
for (const line of text.split(/\r?\n/)) {
  if (!/^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(line)) continue;
  const c = line.split('|').map((x) => x.trim());
  // Раскладка строки metric.mjs: | дата | карточка | t_code | t_review | раунды | гейтов | флейки | файлов | дерево | итог | заметка |
  // (до k1893 читались c[7]/c[8]/c[10] — со сдвигом на колонку: files=флейки, tree=файлы, note=итог.)
  const note = c[11] || '';
  rows.push({ date: c[1], card: c[2], tCode: num(c[3]), tReview: num(c[4]), files: num(c[8]), tree: num(c[9]), note, stages: parseStages(note), blockers: parseBlockers(note) });
}

const byCard = new Map();
for (const r of rows) {
  if (!/^k\d+$/.test(r.card || '')) continue;
  const e = byCard.get(r.card) || {
    card: r.card, lines: 0, tCodes: [], tReviews: [], files: [], note: '',
    blockedMin: 0, stageMin: 0, blockedReasons: {},
  };
  e.lines++;
  if (r.tCode !== null) e.tCodes.push(r.tCode);
  if (r.tReview !== null) e.tReviews.push(r.tReview);
  if (r.files !== null) e.files.push(r.files);
  if (r.note) e.note = r.note;
  if (r.blockers) {
    e.blockedMin += r.blockers.total;
    for (const b of r.blockers.byReason) e.blockedReasons[b.reason] = (e.blockedReasons[b.reason] || 0) + b.min;
  }
  if (r.stages && !r.stages.na) e.stageMin += r.stages.total;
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

const round1 = (v) => Math.round(v * 10) / 10;
const stageByCard = new Map();
for (const r of rows) {
  if (!r.stages || r.stages.na) continue;
  const e = stageByCard.get(r.card) || { card: r.card, mins: {}, total: 0 };
  for (const s of r.stages.stages) e.mins[s.name] = (e.mins[s.name] || 0) + s.min;
  e.total += r.stages.total;
  stageByCard.set(r.card, e);
}
const stagesByCard = [...stageByCard.values()].map((e) => {
  const total = round1(e.total);
  const stages = Object.entries(e.mins)
    .map(([name, min]) => ({ name, min: round1(min), pct: total ? Math.round((min / total) * 100) : 0 }))
    .sort((a, b) => b.min - a.min);
  return { card: e.card, total, stages, top2: stages.slice(0, 2).map((s) => s.name) };
});
// тренд «этап → доля» между последними двумя карточками с этапами: что выросло, что упало
const stageTrend = (() => {
  const [prev, cur] = stagesByCard.slice(-2);
  if (!prev || !cur) return [];
  const share = (c, name) => c.stages.find((s) => s.name === name)?.pct ?? 0;
  const names = [...new Set([...prev.stages.map((s) => s.name), ...cur.stages.map((s) => s.name)])];
  return names
    .map((name) => ({ stage: name, prevPct: share(prev, name), pct: share(cur, name), delta: share(cur, name) - share(prev, name) }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
})();

const blockersByCard = [...byCard.values()]
  .filter((e) => e.blockedMin > 0)
  .map((e) => {
    const reasons = Object.entries(e.blockedReasons)
      .map(([reason, min]) => ({ reason, min: round1(min), pct: e.blockedMin ? Math.round((min / e.blockedMin) * 100) : 0 }))
      .sort((a, b) => b.min - a.min);
    return {
      card: e.card,
      total: round1(e.blockedMin),
      share: e.stageMin ? Math.round((e.blockedMin / e.stageMin) * 100) : 0,
      byReason: reasons,
      top: reasons.slice(0, 2).map((r) => r.reason),
    };
  });
// тренд блокеров между последними двумя карточками: выросла ли доля простоя и за счёт чего
const blockerTrend = (() => {
  const [prev, cur] = blockersByCard.slice(-2);
  if (!prev || !cur) return null;
  const reasonPct = (c, reason) => c.byReason.find((r) => r.reason === reason)?.pct ?? 0;
  const names = [...new Set([...prev.byReason.map((r) => r.reason), ...cur.byReason.map((r) => r.reason)])];
  return {
    prevCard: prev.card,
    card: cur.card,
    prevShare: prev.share,
    share: cur.share,
    delta: cur.share - prev.share,
    reasons: names
      .map((reason) => ({ reason, prevPct: reasonPct(prev, reason), pct: reasonPct(cur, reason), delta: reasonPct(cur, reason) - reasonPct(prev, reason) }))
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)),
  };
})();
const stageMarked = rows.filter((r) => r.stages).length;
const stageNa = rows.filter((r) => r.stages?.na).length;

const stageSec = {};
const blockedSecByReason = {};
let stageTotal = 0;
let blockedTotal = 0;
let interactiveTotal = 0;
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
    if (r.name === 'blocked') {
      // старые записи без причины читаются как «категория не указана», а не теряются
      const reason = String(r.reason || '').trim() || 'не указана';
      blockedSecByReason[reason] = (blockedSecByReason[reason] || 0) + sec;
      blockedTotal += sec;
    }
    if (r.name === 'interactive') interactiveTotal += sec;
  }
}
const stages = Object.entries(stageSec)
  .map(([name, sec]) => ({ name, min: Math.round(sec / 60), pct: stageTotal ? Math.round((sec / stageTotal) * 100) : 0 }))
  .sort((a, b) => b.min - a.min);
const top2 = stages.slice(0, 2).map((s) => s.name);

const blockerReasons = Object.entries(blockedSecByReason)
  .map(([reason, sec]) => ({ reason, min: Math.round(sec / 60), pct: blockedTotal ? Math.round((sec / blockedTotal) * 100) : 0 }))
  .sort((a, b) => b.min - a.min);
const blockers = {
  total: Math.round(blockedTotal / 60),
  share: stageTotal ? Math.round((blockedTotal / stageTotal) * 100) : 0,
  byReason: blockerReasons,
  top: blockerReasons.slice(0, 3).map((r) => r.reason),
  byCard: blockersByCard,
  trend: blockerTrend,
  interactive: {
    min: Math.round(interactiveTotal / 60),
    pct: stageTotal ? Math.round((interactiveTotal / stageTotal) * 100) : 0,
  },
};

// p90 - nearest-rank, поэтому массивы отсортированы заранее: медиане порядок безразличен.
const tCodeAll = cards.map((c) => c.tCode).filter((v) => v !== null).sort((a, b) => a - b);
const tReviewAll = cards.map((c) => c.tReview).filter((v) => v !== null).sort((a, b) => a - b);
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

/** Производные метрики §14.2 из store: окно 30 дней (--days N), иначе честная причина. */
const derived = (() => {
  const dbArg = argValue('db');
  const dbFile = dbArg ? path.resolve(dbArg) : path.join(process.cwd(), '.dsh', 'orchestrator.db');
  if (!fs.existsSync(dbFile)) {
    return { window: null, status: 'no-data', reason: 'БД store не найдена: ' + dbFile, metrics: {} };
  }
  let store;
  try {
    store = openStore({ file: dbFile });
    const result = derivedMetrics(store, derivedDays === undefined ? {} : { days: derivedDays });
    return { status: 'ok', ...result };
  } catch (error) {
    return { window: null, status: 'no-data', reason: 'store не открылся: ' + (error?.message ?? error), metrics: {} };
  } finally {
    try { store?.close(); } catch { /* закрытие уже закрытого store не важно */ }
  }
})();
const report = {
  rows: rows.length,
  cards: cards.length,
  tCode: { median: median(tCodeAll), p90: nearestRankPercentile(tCodeAll, 0.9), n: tCodeAll.length },
  tReview: {
    median: median(tReviewAll),
    p90: nearestRankPercentile(tReviewAll, 0.9),
    n: tReviewAll.length,
    // t_review уходит в отчёт только если в колонке лежат настоящие замеры
    reliable: reviewReliable,
    suspiciousFillers: reviewSuspicious.count,
    fillerValue: reviewSuspicious.value,
    noData: rows.length - tReviewAll.length,
  },
  stages,
  top2,
  stagesByCard,
  stageTrend,
  blockers,
  stageMarked,
  stageNa,
  emptyRuns,
  multiLineCards: cards.filter((c) => c.lines > 1).map((c) => `${c.card}×${c.lines}`),
  derived,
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
const ru = (name) => STAGE_LABEL[name] || name;
console.log('этапы по времени:');
for (const s of report.stages) console.log(`  ${ru(s.name).padEnd(16)} ${String(s.min).padStart(5)} мин  ${String(s.pct).padStart(3)}%`);
if (stagesByCard.length) {
  console.log('этапы по карточкам (из строк метрики):');
  for (const c of stagesByCard.slice(-5)) {
    console.log(`  ${c.card}: ${c.total} мин — ${c.stages.map((s) => `${ru(s.name)} ${s.min} (${s.pct}%)`).join(' · ')}`);
  }
  const moved = stageTrend.filter((t) => t.delta !== 0).slice(0, 4);
  const [prev, cur] = stagesByCard.slice(-2);
  if (moved.length && prev && cur) {
    console.log(`тренд этапов (${prev.card} → ${cur.card}): ` + moved.map((t) => `${t.stage} ${t.prevPct}%→${t.pct}%`).join(', '));
  }
} else {
  console.log('этапы по карточкам: строк с этапами нет (метрика без [этапы: …])');
}
console.log('блокеры:');
if (report.blockers.total) {
  console.log(`  всего ${report.blockers.total} мин (${report.blockers.share}% времени этапов) · топ: ${report.blockers.top.join(', ')}`);
  console.log('  причины: ' + report.blockers.byReason.map((r) => `${r.reason} ${r.min} мин (${r.pct}%)`).join(' · '));
} else {
  console.log('  не записано ни одного этапа blocked (агенты не отмечали простои)');
}
if (report.blockers.byCard.length) {
  console.log('  по карточкам: ' + report.blockers.byCard.slice(-5).map((c) => `${c.card} ${c.total} мин (${c.share}%)`).join(' · '));
}
if (report.blockers.trend) {
  const t = report.blockers.trend;
  const moved = t.reasons.filter((r) => r.delta !== 0).slice(0, 3);
  console.log(`  тренд (${t.prevCard} → ${t.card}): доля ${t.prevShare}%→${t.share}% (${t.delta >= 0 ? '+' : ''}${t.delta})` + (moved.length ? ' · ' + moved.map((r) => `${r.reason} ${r.prevPct}%→${r.pct}%`).join(', ') : ''));
}
console.log(`  interactive (ожидание руками, НЕ блокер): ${report.blockers.interactive.min} мин (${report.blockers.interactive.pct}%)`);
console.log(`СЛЕДУЮЩИЙ ЦИКЛ ДОЛЖЕН БИТЬ ПО: ${report.top2.join(' и ')}`);
console.log('§14.2 производные метрики (store):');
if (report.derived.status !== 'ok' || !report.derived.window) {
  console.log('  нет данных: ' + report.derived.reason);
} else {
  console.log(`  окно ${report.derived.window.from} → ${report.derived.window.to}`);
  const fmt = (value) => (value === null || value === undefined ? '—' : Math.round(value * 10) / 10);
  for (const metric of Object.values(report.derived.metrics)) {
    if (metric.status === 'ok') {
      let extra = '';
      if (metric.id === 'leadTime') extra = ` (p50 ${fmt(metric.detail.p50)}, p85 ${fmt(metric.detail.p85)}, p95 ${fmt(metric.detail.p95)})`;
      else if (metric.id === 'cycleTimeStability') extra = ` (IQR ${fmt(metric.detail.iqrMin)} мин)`;
      else if (metric.id === 'reviewDepth') extra = ` (до вердикта ${fmt(metric.detail.timeToFirstVerdictMin)} мин)`;
      console.log(`  ${metric.title.padEnd(26)} ${fmt(metric.value)} ${metric.unit}${extra} · n=${metric.n}`);
    } else {
      console.log(`  ${metric.title.padEnd(26)} — нет данных: ${metric.reason}`);
    }
  }
}

// k4595: калибровка прогноза по реальному журналу - n, LOO и уровень доверия.
// В урезанном дереве (тесты отчёта копируют только его самого) модулей может не быть:
// тогда секция честно пропускается, а отчёт продолжает работать.
try {
  const [{ DEFAULT_WINDOW, calibrateCoefficients, looStats, backtestStats }] = await Promise.all([
    import('../guard/lib/estimate-calibration.mjs'),
  ]);
  // k5929: окно калибровки - одно (store/DEFAULT_WINDOW=180), не process-budget.
  const calibrationWindowSize = DEFAULT_WINDOW;
  const rawRecords = (raw || '')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  const calibration = calibrateCoefficients(rawRecords, { window: calibrationWindowSize });
  console.log('калибровка оценок:');
  if (calibration.n) {
    const loo = looStats(rawRecords, { window: calibrationWindowSize });
    const trusts = calibration.groups.reduce((acc, g) => {
      acc[g.trust] = (acc[g.trust] || 0) + 1;
      return acc;
    }, {});
    console.log(`  пар в окне ${calibration.n} из ${calibration.withC} с C (окно ${calibrationWindowSize}) · исключено: ожидание ${calibration.excludedWait}, other ${calibration.excludedUnknownWork}, пустых ${calibration.excludedEmpty}, дублей ${calibration.excludedDuplicate} · глобальный k ${calibration.global}`);
    console.log(`  LOO: n=${loo.n} · MedAPE ${loo.medianAbsErrorPct ?? '—'}% · в пределах ±30% ${loo.within30}/${loo.n} (${loo.shareWithin30 ?? '—'}%) · bias ${loo.biasMedian ?? '—'}% · покрытие [P10;P90] ${loo.coverage80 ?? '—'}% / P80 ${loo.coverageP80 ?? '—'}%`);
    const bt = backtestStats(rawRecords, { window: calibrationWindowSize });
    if (bt.n) console.log(`  rolling-origin: n=${bt.n} · MedAPE ${bt.medApe}% · ±30% ${bt.shareWithin30}% · bias ${bt.biasMedian}% · покрытие [P10;P90] ${bt.coverage80 ?? '—'}% / P80 ${bt.coverageP80 ?? '—'}%`);
    console.log('  доверие групп: ' + (Object.entries(trusts).map(([trust, count]) => trust + ' ×' + count).join(' · ') || 'групп нет'));
    const byFeature = calibration.features
      .filter((f) => f.n >= 2)
      .sort((a, b) => b.n - a.n)
      .slice(0, 8)
      .map((f) => f.label + ' ' + f.value + ' n=' + f.n + ' k=' + (f.k ?? '—'));
    if (byFeature.length) console.log('  k по признакам: ' + byFeature.join(' · '));
  } else {
    console.log('  нет пар с оценкой, фактом и C - калибровать нечего'
      + (calibration.excludedEmpty ? ` · исключено пустых: ${calibration.excludedEmpty}` : ''));
  }
} catch (e) {
  console.log('калибровка оценок: недоступна (' + (e && e.message ? e.message : e) + ')');
}
try {
  const { fileStats, formatSection, trend, worstFiles } = await import('../process/quality-metrics.mjs');
  const entries = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = d + '/' + e.name;
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name)) {
        const text = fs.readFileSync(p, 'utf8');
        entries.push({ path: p, lines: text.split('\n').length, text });
      }
    }
  };
  walk('src');
  const stats = fileStats(entries);
  const baselineFile = productFile('coverage-baseline.json');
  const baseline = baselineFile && fs.existsSync(baselineFile)
    ? JSON.parse(fs.readFileSync(baselineFile, 'utf8')).modules
    : null;
  const trendFile = 'tasks/quality-trend.jsonl';
  const history = fs.existsSync(trendFile)
    ? fs.readFileSync(trendFile, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean)
    : [];
  const prev = history[history.length - 1] || null;
  const dupBudgetFile = productFile('dup-budget.json');
  const dupBudget = dupBudgetFile && fs.existsSync(dupBudgetFile) ? JSON.parse(fs.readFileSync(dupBudgetFile, 'utf8')) : null;
  const duplicates = dupBudget ? `${dupBudget.percentage}% (${dupBudget.clones} клонов)` : 'нет jscpd';
  for (const line of formatSection({ stats, worst: worstFiles(entries), delta: trend(prev, stats), coverage: baseline, duplicates })) console.log(line);
  fs.appendFileSync(trendFile, JSON.stringify({ at: new Date().toISOString(), ...stats }) + '\n');
} catch (e) {
  console.log('quality: не удалось собрать (' + (e && e.message ? e.message : e) + ')');
}

const { modeCombinations, modeStats, modeTrend, readModeEntries } = await import('../process/mode-stats.mjs');
const modeEntries = readModeEntries();
const modeRows = modeStats(modeEntries);
console.log('режимы среза:');
if (modeRows.length) {
  for (const m of modeRows.slice(0, 8)) {
    console.log(`  ${m.mode}: медиана ${m.median} · среднее ${m.mean} · n=${m.n} · p25-p75 ${m.p25}-${m.p75}`);
  }
  const trend = modeTrend(modeEntries);
  if (trend.prevCard) {
    console.log(`  тренд (${trend.prevCard} → ${trend.card}): ` + (trend.moved.map((t) => `${t.mode} ${t.prevMedian}→${t.median}`).join(', ') || 'без изменений'));
  }
  const combos = modeCombinations(modeEntries);
  if (combos.length) console.log('  комбинации: ' + combos.slice(0, 3).map((c) => `${c.key} ×${c.count} (${c.min} мин)`).join(' · '));
} else {
  console.log('  mode в stage-записях нет (старый формат журнала)');
}
