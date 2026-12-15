/**
 * Реестр советов агентов: один разбор для feedback.mjs, feedback-verify.mjs,
 * guard, iteration-close и дашборда.
 *
 * Зачем: совет без исхода - шум в каждом брифе. Здесь живут статусы совета,
 * схлопывание дублей, возраст в итерациях и правило гейта: открытый совет
 * старше окна блокирует закрытие итерации, а не «висит вечно».
 */
import fs from 'node:fs';

import { analyzeIterations } from '../rules/iteration-log.mjs';

export const FILE = 'tasks/agent-feedback.md';
export const RETRO = 'tasks/retro-log.md';

export const HEADER = [
  '# Фидбек агентов: что улучшить в процессе',
  '',
  'Сводный лог советов из отчётов сабагентов, агрегированный: повторяющиеся всегда сверху,',
  'со счётчиком совпадений. Обязателен к использованию при постановке задач (брифы)',
  'и в цикле улучшений. Записи добавляет оркестратор, разбирая отчёты; у каждой записи',
  'есть исход: карточка, применение или закрытие с причиной. Последний столбец - итерация,',
  'в которой совет появился: по нему гейт считает возраст.',
  '',
  '```bash',
  'node scripts/feedback.mjs add --text "…" --agent <имя> --card <id>',
  'node scripts/feedback.mjs list',
  'node scripts/feedback.mjs triage <n> --card k####        # маршрутизировать в карточку',
  'node scripts/feedback.mjs triage <n> --close "причина"   # дубль/не актуально/принято иначе',
  'node scripts/feedback.mjs triage <n> --apply --card k#### # применён, со ссылкой',
  'node scripts/feedback.mjs dedupe --apply                 # схлопнуть дубли',
  'node scripts/feedback.mjs gate                           # гейт: есть ли зависшие',
  '```',
  '',
  '| n | совет | совпадений | источники | статус | итерация |',
  '|---|---|---:|---|---|---|',
].join('\n');

const norm = (s) => String(s ?? '').trim();
const cell = (v) => String(v ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();

/** Строки таблицы реестра; 5-столбцовые legacy-строки читаются с iteration=null. */
export function parseFeedback(text = '') {
  const rows = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (!/^\|\s*\d+\s*\|/.test(line)) continue;
    const cells = line.replace(/^\|/, '').replace(/\|\s*$/, '').split('|').map((c) => c.trim());
    if (cells.length < 5) continue;
    const iteration = cells[5] === undefined || cells[5] === '' ? null : Number(cells[5]);
    rows.push({
      n: Number(cells[0]),
      text: cells[1],
      count: Number(cells[2]) || 0,
      sources: cells[3],
      status: cells[4],
      iteration: Number.isFinite(iteration) ? iteration : null,
    });
  }
  return rows;
}

/** Реестр обратно в markdown: по частоте, номера пересчитаны, итерация может быть пустой. */
export function serializeFeedback(rows = []) {
  const sorted = [...rows].sort((a, b) => b.count - a.count);
  const body = sorted.map((r, i) => `| ${i + 1} | ${cell(r.text)} | ${r.count} | ${cell(r.sources)} | ${cell(r.status)} | ${r.iteration ?? ''} |`);
  return HEADER + '\n' + body.join('\n') + '\n';
}

export function readRegistry(file = FILE) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

export function writeRegistry(rows, file = FILE) {
  fs.writeFileSync(file, serializeFeedback(rows), 'utf8');
}

// ---------------------------------------------------------------- статусы

export const isOpen = (s) => /^открыт/i.test(norm(s));
export const isApplied = (s) => /^примен[её]н/i.test(norm(s));
export const isDuplicate = (s) => /^дубл/i.test(norm(s));
export const isClosed = (s) => /^(закрыт|отклон)/i.test(norm(s));
export const isInCard = (s) => /^в карточке/i.test(norm(s));
/** Статус из словаря: всё остальное - ручная правка, которую guard перечислит. */
export const isKnownStatus = (s) => isOpen(s) || isApplied(s) || isDuplicate(s) || isClosed(s) || isInCard(s);
/** Ещё не решено: открыт или ждёт карточку. */
export const isUnresolved = (s) => !isApplied(s) && !isDuplicate(s) && !isClosed(s);

/** Ссылки из статуса: карточка и коммит (применённый совет обязан их нести). */
export function statusRef(status) {
  const s = norm(status);
  return {
    card: (s.match(/\bk\d+\b/) || [])[0] ?? null,
    commit: (s.match(/(?:коммит|commit)[:\s]+([0-9a-f]{7,40})/i) || [])[1] ?? null,
  };
}

/** Чего ждёт запись: человеку в дашборде и в отказе гейта. */
export function waitingFor(status) {
  const s = norm(status);
  const { card } = statusRef(s);
  if (isOpen(s)) return 'триажа';
  if (isInCard(s)) return card ? `карточки ${card}` : 'карточки';
  if (isDuplicate(s)) return 'ничего (дубль)';
  return 'ничего';
}

// ---------------------------------------------------------------- дубли

export function normalizedText(s) {
  return String(s ?? '').toLowerCase().replace(/[`*_]/g, ' ').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
}

export function tokens(s) {
  return new Set(normalizedText(s).split(' ').filter((w) => w.length >= 3));
}

/** Жаккар по словам: та же мера, что была у add, теперь общая с dedupe. */
export function similarity(a, b) {
  const A = tokens(a);
  const B = tokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / new Set([...A, ...B]).size;
}

/** Дубль совета: сначала точное совпадение по нормализации, потом близость >= threshold. */
export function findDuplicate(rows, text, threshold = 0.5) {
  const target = normalizedText(text);
  const exact = rows.find((r) => normalizedText(r.text) === target);
  if (exact) return { row: exact, score: 1 };
  let best = null;
  let score = 0;
  for (const r of rows) {
    const s = similarity(r.text, text);
    if (s > score) {
      score = s;
      best = r;
    }
  }
  return best && score >= threshold ? { row: best, score } : null;
}

/** Перенести счётчик и источники дубля в целевую запись; возраст - самый ранний. */
export function mergeInto(target, dup) {
  target.count += dup.count;
  const sources = new Set(`${target.sources}, ${dup.sources}`.split(/,\s*/).filter(Boolean));
  target.sources = [...sources].join(', ');
  if (dup.iteration != null && (target.iteration == null || dup.iteration < target.iteration)) target.iteration = dup.iteration;
  return target;
}

// ---------------------------------------------------------------- возраст

/** Номер последней закрытой итерации по ретро-журналу (единый разбор, rules/iteration-log). */
export function lastIteration(retroText) {
  const a = analyzeIterations(String(retroText ?? ''));
  return Number.isFinite(a.last) ? a.last : 0;
}

/** Итерация, которая идёт сейчас (закрывается следующей). */
export function nextIteration(retroText) {
  const last = lastIteration(retroText);
  return last ? last + 1 : 0;
}

export function currentIteration(file = RETRO) {
  try {
    return nextIteration(fs.readFileSync(file, 'utf8'));
  } catch {
    return 0;
  }
}

/** Карточка → итерация из заголовков ретро («## Итерация 251 · k2928»), по нескольким журналам. */
export function cardIterations(...texts) {
  const map = new Map();
  for (const text of texts) {
    for (const line of String(text ?? '').split(/\r?\n/)) {
      const m = line.match(/^## Итерация (\d+)[^\n]*?\b(k\d+)\b/i);
      if (m && !map.has(m[2])) map.set(m[2], Number(m[1]));
    }
  }
  return map;
}

/** Итерация появления: явная колонка, иначе самая ранняя карточка из источников. */
export function sourceIteration(row, cardMap = new Map()) {
  if (row?.iteration != null) return row.iteration;
  const cards = String(row?.sources ?? '').match(/k\d+/g) || [];
  const known = cards.map((c) => cardMap.get(c)).filter((n) => Number.isFinite(n));
  return known.length ? Math.min(...known) : null;
}

export function ageOf(row, current, cardMap = new Map()) {
  const it = sourceIteration(row, cardMap);
  return it == null || !current ? null : current - it;
}

// ---------------------------------------------------------------- гейт

/**
 * Правило гейта: открытый совет (без исхода) старше окна итераций - нарушение;
 * открытых больше порога - нарушение; повторяющийся открытый совет - нарушение.
 * Записи без возраста (legacy) не блокируют, но перечисляются: их надо backfill-нуть.
 */
export function evaluateGate(rows = [], { current = 0, window = 1, openMax = Infinity, cardMap = new Map() } = {}) {
  const withAge = rows.map((r) => ({ ...r, age: ageOf(r, current, cardMap) }));
  const open = withAge.filter((r) => isOpen(r.status));
  const aged = open.filter((r) => r.age != null && r.age >= window);
  const unknown = open.filter((r) => r.age == null);
  const repeated = open.filter((r) => r.count >= 2);
  const over = Number.isFinite(openMax) && open.length > openMax;
  const unresolved = withAge.filter((r) => isUnresolved(r.status));
  return {
    current,
    window,
    openMax,
    total: rows.length,
    open,
    aged,
    unknown,
    repeated,
    over,
    unresolved,
    ok: !aged.length && !repeated.length && !over,
  };
}

/**
 * Нарушения гейта одним списком для всех потребителей (feedback.mjs, guard, iteration-close):
 * одна формулировка и одна команда починки, чтобы правила не расходились.
 * unknown (legacy без возраста) - подсказка, не блокер: порог открытых ловит их и так.
 */
export function gateProblems(rows = [], { current = 0, window = 1, openMax = Infinity, cardMap = new Map() } = {}) {
  const gate = evaluateGate(rows, { current, window, openMax, cardMap });
  const triage = (r) => `node scripts/feedback.mjs triage ${r.n} --card k#### | --close "причина"`;
  const problems = [];
  for (const r of gate.aged) {
    problems.push({ kind: 'aged', blocking: true, n: r.n, text: `завис #${r.n} ${r.age} итер. без исхода: ${r.text.slice(0, 80)}`, fix: triage(r) });
  }
  for (const r of gate.repeated) {
    problems.push({ kind: 'repeated', blocking: true, n: r.n, text: `повторяющиеся советы не применены: #${r.n} (${r.count}x) ${r.text.slice(0, 60)}`, fix: triage(r) });
  }
  if (gate.over) {
    problems.push({ kind: 'over', blocking: true, text: `открытых ${gate.open.length} больше порога ${openMax}`, fix: 'node scripts/feedback.mjs list → разбери старейшие: triage <n> --card k#### | --close "причина"' });
  }
  for (const r of gate.unknown) {
    problems.push({ kind: 'unknown', blocking: false, n: r.n, text: `#${r.n} без возраста (legacy)`, fix: 'node scripts/feedback.mjs backfill --apply' });
  }
  return { gate, problems };
}

/**
 * Применённые советы, чья карточка относится к указанным итерациям (окно дашборда/итерации).
 * Привязка - по k-id из статуса и карте «карточка → итерация», а не по дате в тексте.
 */
export function appliedInIterations(rows = [], { iterations = [], cardMap = new Map() } = {}) {
  const window = new Set(iterations);
  return rows
    .filter((r) => isApplied(r.status))
    .map((r) => {
      const card = statusRef(r.status).card;
      const iteration = card && cardMap.has(card) ? cardMap.get(card) : null;
      return { ...r, card, iteration, inWindow: iteration != null && window.has(iteration) };
    });
}

/** Короткая подпись записи для сообщений: #n «текст…». */
export function label(row, len = 60) {
  return `#${row.n} ${String(row.text).slice(0, len)}`;
}
