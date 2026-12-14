/**
 * k2573: один владелец реестра гипотез.
 *
 * Реестр живёт в Markdown (tasks/improvement-cycle.md) - это ИСТОЧНИК.
 * tasks/improvement-cycle.json - только кэш разбора: он валиден, пока его штамп
 * sourceHash совпадает с sha256 текущего Markdown и строки в нём те же.
 * Штамп не совпал (или кэш битый) - кэш игнорируется целиком; никакого «кто свежее
 * по mtime». Почему так: вердикты писались в один файл, sync - в другой, и mtime
 * решал, кто прав; вердикт «терялся», а guard и iteration-close видели разные реестры.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';

export const REGISTRY_MD = 'tasks/improvement-cycle.md';
export const REGISTRY_JSON = 'tasks/improvement-cycle.json';

// Статусы одной лексикой для всех потребителей (guard, hypotheses, iteration-close, brief).
export const isOpen = (s) => /^(проверяется|в проверке|ожидает-ci|ожидает ci)/i.test(String(s ?? '').trim());
export const isVerdict = (s) => /подтверждена|опровергнута|отброшена|недостаточно данных/.test(String(s ?? ''));
export const isClosed = (s) => /снята|заморожена/i.test(String(s ?? ''));

/**
 * process-14.12 (P1-2): гипотеза - это гипотеза, а не формулировка ради количества.
 * Нормализуём ё/е, регистр и разделители: «устный остаток карточки…» и
 * «Устный остаток карточки …» считаются одной и той же записью.
 */
export function normalizeHypothesis(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/gi, '')
    .trim();
}

/** Возвращает id уже существующей гипотезы с таким же текстом (или null). */
export function duplicateOf(rows, text) {
  const key = normalizeHypothesis(text);
  if (key.length < 8) return null; // короткий текст ничего не различает — не блокируем
  // Реестр хранит текст гипотезы в поле `text` (см. parseRegistry); `hypothesis` — только в тестовых фикстурах.
  const hit = (rows || []).find((r) => normalizeHypothesis(r.text ?? r.hypothesis) === key);
  return hit ? hit.id : null;
}

/** Токены гипотезы для нечёткого сравнения: переформулировка не должна обходить dedup. */
export function hypothesisTokens(text) {
  return new Set(String(text ?? '').toLowerCase().replace(/ё/g, 'е').split(/[^a-zа-я0-9]+/i).filter(Boolean));
}

export function tokenJaccard(a, b) {
  const A = hypothesisTokens(a);
  const B = hypothesisTokens(b);
  if (!A.size || !B.size) return 0;
  const inter = [...A].filter((x) => B.has(x)).length;
  return inter / (A.size + B.size - inter);
}

/**
 * Ближайшая существующая гипотеза по токенам. Порог 0.75 ловит H68/H69 (0.79),
 * при этом обычные разные гипотезы с общим бойлерплейтом остаются ниже.
 */
export function similarHypothesis(rows, text, { threshold = 0.75 } = {}) {
  let best = null;
  for (const r of Array.isArray(rows) ? rows : []) {
    const score = tokenJaccard(r.text ?? r.hypothesis, text);
    if (score >= threshold && (!best || score > best.score)) best = { id: r.id, score: Math.round(score * 100) / 100 };
  }
  return best;
}

/**
 * «Снята» при живом наблюдении с числами — кандидат на воскрешение/пересмотр:
 * числа в наблюдении означают, что гипотезу меряли, а не бросили без замера.
 */
export function removedWithNumericObservations(rows, cycleText) {
  const obs = new Map();
  for (const m of String(cycleText ?? '').matchAll(/Наблюдение по (H\d+)\s*\(итерация\s+(\d+)\):\s*([^\n]+)/g)) {
    if (!obs.has(m[1])) obs.set(m[1], []);
    obs.get(m[1]).push(m[3]);
  }
  return (rows ?? [])
    .filter((r) => /^снята/i.test(String(r.status ?? '')))
    .map((r) => ({ id: r.id, observations: (obs.get(r.id) ?? []).filter((x) => /\d/.test(x)) }))
    .filter((x) => x.observations.length);
}

/** Штамп кэша: хэш ровно того Markdown, из которого он собран. */
export function sourceHash(mdText) {
  return crypto.createHash('sha256').update(String(mdText ?? ''), 'utf8').digest('hex');
}

export function readRegistryText(mdPath = REGISTRY_MD) {
  try {
    return fs.readFileSync(mdPath, 'utf8');
  } catch {
    return '';
  }
}

/**
 * Строки таблицы «| Hn | дата | гипотеза | предсказание | ... | статус | доказательство |».
 * ВАЖНО: строка может содержать лишние «|» внутри предсказания (дроби, перечни), поэтому
 * индекс «последняя минус два» неверен. Статус берётся из СВОЕЙ колонки по шапке таблицы;
 * старый формат без шапки со «статусом» читается как раньше - последняя непустая ячейка.
 */
const STATUS_TOKEN = /^(проверяется|в проверке|ожидает-ci|ожидает ci|подтверждена|опровергнута|снята|заморожена|отброшена|недостаточно данных)/i;

export function parseRegistry(mdText) {
  const lines = String(mdText ?? '').split(/\r?\n/);
  let statusCol = -1;
  let evidenceCol = -1;
  let deadlineCol = -1;
  let headerCells = 0;
  for (const line of lines) {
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
  const rows = [];
  for (const line of lines) {
    const m = line.match(/^\|\s*(H\d+)\s*\|\s*(\d{2}\.\d{2})\s*\|/);
    if (!m) continue;
    const cells = line.split('|').map((c) => c.trim());
    const nonEmpty = cells.filter(Boolean);
    // Колонке верим, только если ячеек ровно столько же, сколько в шапке: иначе они сдвинуты.
    const byColumn = statusCol > 0 && cells.length === headerCells;
    // Старый формат: статус был последней ячейкой, потом справа добавили доказательство,
    // а строки не нормализовали. Если последняя ячейка - не статус, а предпоследняя - статус,
    // значит последняя и есть доказательство (иначе H54 с «подтверждена» читалась как «прочее»).
    const last = nonEmpty[nonEmpty.length - 1] || '';
    const prev = nonEmpty[nonEmpty.length - 2] || '';
    const fallback = STATUS_TOKEN.test(last) || !STATUS_TOKEN.test(prev) ? last : prev;
    const status = (byColumn ? cells[statusCol] : fallback).trim();
    const summary = (byColumn ? cells[3] : nonEmpty[2] || '').trim().slice(0, 70);
    const evidence = (byColumn && evidenceCol > 0 ? cells[evidenceCol] : nonEmpty[nonEmpty.length - 1] || '').trim();
    const deadlineCell = byColumn && deadlineCol > 0 ? cells[deadlineCol] : '';
    rows.push({ id: m[1], date: m[2], text: summary, status, evidence, deadlineCell });
  }
  return rows;
}

/** Одинаков ли кэш и текущий разбор: один id/статус/доказательство важны так же, как штамп. */
function sameRegistry(a, b) {
  if (!Array.isArray(a) || a.length !== b.length) return false;
  const key = (r) => [r.id, r.date, r.text, r.status, r.evidence, r.deadlineCell].join('\u0000');
  return a.every((r, i) => key(r) === key(b[i]));
}

/**
 * Состояние кэша: fresh (штамп и содержимое совпадают с Markdown) / stale / missing.
 * Причина возвращается строкой - guard показывает её, не делая нарушением.
 */
export function readCache(mdText, jsonPath = REGISTRY_JSON, rows = parseRegistry(mdText)) {
  const stamp = sourceHash(mdText);
  try {
    const j = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    if (!j || typeof j.sourceHash !== 'string') return { state: 'stale', stamp, hypotheses: null, reason: 'в кэше нет штампа sourceHash' };
    if (j.sourceHash !== stamp) return { state: 'stale', stamp, hypotheses: null, reason: 'штамп не совпадает с Markdown' };
    if (!sameRegistry(j.hypotheses, rows)) return { state: 'stale', stamp, hypotheses: null, reason: 'штамп верный, а строки расходятся с Markdown' };
    return { state: 'fresh', stamp, hypotheses: j.hypotheses, generatedAt: j.generatedAt ?? null, reason: null };
  } catch {
    return { state: 'missing', stamp, hypotheses: null, reason: 'кэша нет или он битый' };
  }
}

/** Один вход для всех: Markdown - источник, JSON - кэш; registry выбирается только по штампу. */
export function loadRegistry({ mdPath = REGISTRY_MD, jsonPath = REGISTRY_JSON } = {}) {
  const mdText = readRegistryText(mdPath);
  const rows = parseRegistry(mdText);
  const cache = readCache(mdText, jsonPath, rows);
  return { mdText, rows, cache, registry: cache.state === 'fresh' ? cache.hypotheses : rows, source: cache.state === 'fresh' ? 'json-кэш' : 'markdown' };
}

/** Запись кэша: всегда из Markdown, всегда со штампом этого Markdown. */
export function writeCache(mdText, rows = parseRegistry(mdText), { mdPath = REGISTRY_MD, jsonPath = REGISTRY_JSON } = {}) {
  const body = { source: mdPath, sourceHash: sourceHash(mdText), generatedAt: new Date().toISOString(), hypotheses: rows };
  fs.writeFileSync(jsonPath, JSON.stringify(body, null, 2) + '\n');
  return body;
}
