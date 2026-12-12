/**
 * k2099: статистика по режимам среза (mode) из сырого журнала метрик.
 *
 * mode - токен брифа (plan, code, tests, checks, research, parity, review, docs,
 * backfill, fix). Записи старого формата без mode читаются как "unknown" и не теряются.
 * Модуль чистый (кроме readModeEntries): его функции покрыты mode-stats.test.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';

const MODE_SPLIT = /[,\s]+/;

/** mode записи: строка или массив токенов; пусто → ['unknown']. */
export function modeTokens(mode) {
  const list = Array.isArray(mode) ? mode : String(mode ?? '').split(MODE_SPLIT);
  const tokens = list.map((m) => String(m).trim()).filter(Boolean);
  return tokens.length ? tokens : ['unknown'];
}

/** Привязка stage-записей к карточке по последнему start своего агента (как metric.mjs). */
export function parseModeEntries(records = []) {
  const starts = new Map();
  for (const r of records) {
    if (r?.kind !== 'start' || !r.agent) continue;
    if (!starts.has(r.agent)) starts.set(r.agent, []);
    starts.get(r.agent).push({ ts: Date.parse(r.ts), card: r.card });
  }
  for (const list of starts.values()) list.sort((a, b) => a.ts - b.ts);
  const entries = [];
  for (const r of records) {
    if (r?.kind !== 'stage' || !r.agent) continue;
    const ts = Date.parse(r.ts);
    const sec = Number(r.sec) || 0;
    if (!Number.isFinite(ts) || sec <= 0) continue;
    let owner = null;
    for (const s of starts.get(r.agent) || []) { if (s.ts <= ts) owner = s; else break; }
    if (!owner?.card) continue;
    const tokens = modeTokens(r.mode);
    for (const mode of tokens) entries.push({ card: String(owner.card), mode, sec: sec / tokens.length });
  }
  return entries;
}

/** Читает metrics-raw.jsonl; нет файла - пусто (не падение). */
export function readModeEntries(rawPath = path.join(process.cwd(), 'tasks', 'metrics-raw.jsonl')) {
  try {
    const records = fs.readFileSync(rawPath, 'utf8').split('\n').filter(Boolean)
      .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    return parseModeEntries(records);
  } catch {
    return [];
  }
}

/** Квантиль по отсортированному массиву (линейная интерполяция), 1 знак. */
export function quantile(sorted, q) {
  if (!sorted.length) return 0;
  if (sorted.length === 1) return Math.round(sorted[0] * 10) / 10;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return Math.round((sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)) * 10) / 10;
}

export const median = (values) => quantile([...values].sort((a, b) => a - b), 0.5);

/** По режиму: n, медиана, среднее, p25-p75 (минуты). */
export function modeStats(entries = []) {
  const byMode = new Map();
  for (const e of entries) {
    if (!byMode.has(e.mode)) byMode.set(e.mode, []);
    byMode.get(e.mode).push(e.sec / 60);
  }
  return [...byMode.entries()]
    .map(([mode, values]) => {
      const sorted = [...values].sort((a, b) => a - b);
      const sum = sorted.reduce((s, v) => s + v, 0);
      return { mode, n: sorted.length, median: quantile(sorted, 0.5), mean: Math.round((sum / sorted.length) * 10) / 10, p25: quantile(sorted, 0.25), p75: quantile(sorted, 0.75) };
    })
    .sort((a, b) => b.median - a.median || a.mode.localeCompare(b.mode));
}

/** Медианы по карточкам и тренд между последними двумя. */
export function modeTrend(entries = []) {
  const cards = [...new Set(entries.map((e) => e.card))];
  if (cards.length < 2) return { prevCard: null, card: cards[0] ?? null, moved: [] };
  const [prevCard, card] = cards.slice(-2);
  const medOf = (cardId) => {
    const m = new Map();
    for (const e of entries.filter((x) => x.card === cardId)) {
      if (!m.has(e.mode)) m.set(e.mode, []);
      m.get(e.mode).push(e.sec / 60);
    }
    return new Map([...m.entries()].map(([mode, v]) => [mode, median(v)]));
  };
  const prev = medOf(prevCard);
  const cur = medOf(card);
  const moved = [...new Set([...prev.keys(), ...cur.keys()])]
    .map((mode) => ({ mode, prevMedian: prev.get(mode) ?? 0, median: cur.get(mode) ?? 0 }))
    .filter((t) => t.prevMedian !== t.median)
    .sort((a, b) => Math.abs(b.median - b.prevMedian) - Math.abs(a.median - a.prevMedian));
  return { prevCard, card, moved };
}

/** Частые комбинации режимов карточки и их стоимость. */
export function modeCombinations(entries = []) {
  const byCard = new Map();
  for (const e of entries) {
    if (!byCard.has(e.card)) byCard.set(e.card, { modes: new Set(), sec: 0 });
    byCard.get(e.card).modes.add(e.mode);
    byCard.get(e.card).sec += e.sec;
  }
  const combos = new Map();
  for (const { modes, sec } of byCard.values()) {
    const key = [...modes].sort().join('+');
    const c = combos.get(key) || { key, count: 0, min: 0 };
    c.count += 1;
    c.min = Math.round((c.min + sec / 60) * 10) / 10;
    combos.set(key, c);
  }
  return [...combos.values()].sort((a, b) => b.count - a.count || b.min - a.min);
}

/** Прогноз по истории: сумма медиан режимов + p25-p75 + n карточек; lowData при n<3. */
export function estimateModes(entries = [], wanted = []) {
  const modes = wanted.length ? wanted : [...new Set(entries.map((e) => e.mode))];
  const perMode = modes.map((mode) => {
    const values = entries.filter((e) => e.mode === mode).map((e) => e.sec / 60).sort((a, b) => a - b);
    return { mode, n: values.length, median: quantile(values, 0.5), p25: quantile(values, 0.25), p75: quantile(values, 0.75) };
  });
  const round = (n) => Math.round(n * 10) / 10;
  return {
    perMode,
    totalMedian: round(perMode.reduce((s, m) => s + m.median, 0)),
    p25: round(perMode.reduce((s, m) => s + m.p25, 0)),
    p75: round(perMode.reduce((s, m) => s + m.p75, 0)),
    n: new Set(entries.map((e) => e.card)).size,
    lowData: perMode.filter((m) => m.n < 3).map((m) => m.mode),
  };
}
