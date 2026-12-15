#!/usr/bin/env node
// k3879: тик-отчёт оркестратора — один markdown-блок из источников правды.
//   node scripts/tick-report.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import { boardPath } from './lib/board.mjs';
import { mainCheckoutRoot } from './lib/session-files.mjs';
import { formatDateTime } from './lib/dashboard-time.mjs';
import { parseRawRecords, openStartRecords } from './lib/metrics-raw.mjs';
import { parseMetricsRows } from './lib/dashboard-sections.mjs';
import { parsePractices } from './lib/practices.mjs';
import { calibrateCoefficients, lastFinishByCard, parseCardEstimate, predictFor } from './lib/estimate-calibration.mjs';
import { isOpen, parseRegistry } from './lib/hypothesis-registry.mjs';
import { parsePool } from './coder-pool.mjs';
import { processSettings } from './process-budget.mjs';
import { removalJournalPath, readRemovals, removalsSince } from './lib/worktree-journal.mjs';
import { renderTickReport } from './lib/tick-report.mjs';

const ROOT = process.env.TICK_REPORT_ROOT ? path.resolve(process.env.TICK_REPORT_ROOT) : mainCheckoutRoot(process.cwd());

function readRel(rel) {
  try {
    return { text: fs.readFileSync(path.join(ROOT, rel), 'utf8'), error: null };
  } catch (e) {
    const why = e.code === 'ENOENT' ? 'не найден' : e.message;
    return { text: '', error: 'файл ' + rel + ' ' + why };
  }
}

function readJsonRel(rel) {
  const r = readRel(rel);
  if (r.error) return { value: null, error: r.error };
  try {
    return { value: JSON.parse(r.text), error: null };
  } catch (e) {
    return { value: null, error: 'файл ' + rel + ' не JSON: ' + e.message };
  }
}

function readBoard() {
  try {
    return { value: JSON.parse(fs.readFileSync(boardPath(), 'utf8')), error: null };
  } catch (e) {
    return { value: null, error: 'доска ' + boardPath() + ' не прочитана: ' + e.message };
  }
}

function lastStage(records, start) {
  let last = null;
  for (const r of records) {
    if (r.kind !== 'stage' || r.agent !== start.agent || r.name === 'blocked') continue;
    if (Date.parse(r.ts) < Date.parse(start.ts)) continue;
    last = r;
  }
  return last?.name || '';
}

function cardProgress(card, start, records, calibration) {
  const estimate = parseCardEstimate(card.note);
  const complexity = estimate?.complexity ?? start?.complexity ?? null;
  const baseMin = estimate?.min ?? start?.estimate_min ?? null;
  const prediction = complexity != null
    ? predictFor(complexity, { model: start?.model || '', kind: start?.task_kind || '' }, calibration)
    : null;
  const noEstimate = complexity == null && baseMin == null;
  return {
    id: card.id,
    title: card.title ?? '',
    agent: start?.agent ?? null,
    agentReason: start ? undefined : 'нет открытого замера в metrics-raw.jsonl',
    model: start?.model || null,
    stage: start ? lastStage(records, start) : '',
    startedAt: start?.ts ?? null,
    startReason: start ? undefined : 'нет открытого замера в metrics-raw.jsonl',
    complexity,
    baseMin,
    calibratedMin: prediction?.minutes ?? null,
    k: prediction?.k ?? null,
    n: prediction?.n ?? null,
    trust: prediction?.trust ?? null,
    calibrationReason: prediction?.source,
    estimateReason: noEstimate ? 'в note карточки нет строки «Оценка: C… · N мин»' : undefined,
  };
}

function collectInProgress(records, calibration, now) {
  const board = readBoard();
  if (!board.value) return { error: board.error };
  const titles = new Map((board.value.columns ?? []).map((c) => [c.id, c.title]));
  const cards = (board.value.cards ?? []).filter((c) => titles.get(c.columnId) === 'In Progress');
  const open = openStartRecords(records, { now }).filter((r) => (r.role || 'coder') !== 'reviewer');
  const byCard = new Map();
  for (const s of open) {
    const prev = byCard.get(s.card);
    if (!prev || String(s.ts) > String(prev.ts)) byCard.set(s.card, s);
  }
  return { cards: cards.map((c) => cardProgress(c, byCard.get(c.id), records, calibration)) };
}

function parseRetroEntries(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(/^## Итерация (\d+)/i);
    if (!m) continue;
    let j = i + 1;
    while (j < lines.length && !/^## Итерация \d+/i.test(lines[j])) j += 1;
    out.push({
      number: Number(m[1]),
      card: (lines[i].match(/\bk\d+\b/) || [])[0] || '',
      body: lines.slice(i + 1, j).join('\n'),
    });
    i = j - 1;
  }
  return out;
}

function lessonOf(body) {
  const m = String(body ?? '').match(/Урок:\s*([^\n]*?)(?=\s+цикл(?:\s|:|$)|$)/i);
  return m ? m[1].trim().replace(/\s+/g, ' ') : null;
}

function resultOf(finish, metricRow, card) {
  const outcome = String(finish?.outcome ?? '').trim();
  if (outcome && /fail|blocked|провал/i.test(outcome)) return { value: 'провал (' + outcome + ')' };
  if (metricRow || outcome) return { value: 'закрыта' + (outcome ? ' (' + outcome + ')' : '') };
  if (finish) return { value: 'закрыта' };
  return { value: null, reason: 'нет finish-замера и строки metrics-log.md для ' + card };
}

function collectLastIteration(retroText, metricsText, records) {
  const entries = parseRetroEntries(retroText);
  const last = entries.at(-1);
  if (!last) return { error: 'в tasks/retro-log.md нет записей «## Итерация N»' };
  const closedAt = (last.body.match(/^Снято:\s*(\S+)/m) || [])[1] || null;
  const metricRow = parseMetricsRows(metricsText).reverse().find((r) => r.card === last.card) ?? null;
  const finish = lastFinishByCard(records).find((r) => r.card === last.card) ?? null;
  const result = resultOf(finish, metricRow, last.card);
  const estimateMin = Number(finish?.estimate_min) > 0 ? Number(finish.estimate_min) : null;
  const factMin = Number.isFinite(Number(finish?.total_min)) ? Number(finish.total_min) : null;
  const lesson = lessonOf(last.body);
  const iter = {
    number: last.number,
    card: last.card,
    closedAt,
    closedReason: closedAt ? undefined : 'в последней записи ретро нет строки «Снято»',
    result: result.value,
    resultReason: result.reason,
    estimateMin,
    factMin,
    deltaMin: finish?.delta_min ?? null,
    errorPct: finish?.error_pct ?? null,
    factReason: estimateMin == null || factMin == null ? 'в metrics-raw.jsonl нет finish-замера с оценкой для ' + last.card : undefined,
    lesson,
    lessonReason: lesson ? undefined : 'в последней записи ретро нет строки «Урок:»',
  };
  return iter;
}

function collectPractices(text, lastCard) {
  const parsed = parsePractices(text);
  const cardPattern = lastCard ? lastCard.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : null;
  const promoted = cardPattern
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- шаблон из экранированного id карточки, не пользовательский regex
    ? parsed.active.filter((e) => new RegExp('\\b' + cardPattern + '\\b').test(e.text)).map((e) => e.text)
    : null;
  return {
    activeCount: parsed.active.length,
    candidateCount: parsed.candidates.length,
    promoted,
    card: lastCard,
    promotedReason: lastCard ? undefined : 'нет карточки последней итерации',
  };
}

function collectCalibration(records, closedAt, windowSize) {
  const current = calibrateCoefficients(records, { window: windowSize });
  if (current.global == null) {
    return { global: null, n: current.n, error: null, reason: 'в metrics-raw.jsonl нет пар оценка→факт с C' };
  }
  const levels = {};
  for (const level of [1, 2, 3, 4, 5]) {
    levels[level] = { coefficient: current.levels[level]?.coefficient ?? null, n: current.levels[level]?.n ?? 0 };
  }
  let previousGlobal = null;
  let previousReason;
  const cutoff = Date.parse(String(closedAt ?? ''));
  if (!Number.isFinite(cutoff)) {
    previousReason = 'нет времени последней итерации';
  } else {
    const before = records.filter((r) => Number.isFinite(Date.parse(r.ts)) && Date.parse(r.ts) < cutoff);
    const prev = calibrateCoefficients(before, { window: windowSize });
    previousGlobal = prev.global;
    previousReason = prev.global == null ? 'до итерации не было пар оценка→факт с C' : undefined;
  }
  return { global: current.global, n: current.n, window: windowSize, levels, previousGlobal, previousReason };
}

function collectRemovedWorktrees(closedAt) {
  if (!closedAt) return { error: 'нет времени последней итерации для фильтра журнала' };
  const journal = removalJournalPath(ROOT);
  if (!journal) return { error: 'не найден общий git-каталог (git rev-parse --git-common-dir)' };
  if (!fs.existsSync(journal)) {
    return { error: 'журнал сносов ' + journal + ' не создан (его пишет node scripts/worktree.mjs remove)' };
  }
  return { items: removalsSince(readRemovals(journal), closedAt), journal };
}

function tailIds(ids, max = 10) {
  if (ids.length <= max) return ids;
  return ['… всего ' + ids.length].concat(ids.slice(-max));
}

function injectIds() {
  const text = readRel('scripts/inject-template.md').text;
  const line = text.split(/\r?\n/).find((l) => /Гипотезы в инжекте:/.test(l)) ?? '';
  return [...new Set([...line.matchAll(/\bH\d+\b/g)].map((m) => m[0]))];
}

function practiceRouteIds() {
  const parsed = parsePractices(readRel('docs/practices.md').text);
  const ids = new Set();
  for (const e of parsed.active) for (const m of String(e.text).matchAll(/\bH\d+\b/g)) ids.add(m[0]);
  return [...ids];
}

function collectHypotheses(lastIteration) {
  const md = readRel('tasks/improvement-cycle.md');
  if (md.error) return { error: md.error };
  const rows = parseRegistry(md.text);
  if (!rows.length) return { error: 'в tasks/improvement-cycle.md нет строк реестра «| Hn |»' };
  const iter = lastIteration && !lastIteration.error ? lastIteration : null;
  const dateLabel = iter?.closedAt ? formatDateTime(iter.closedAt).slice(8, 10) + '.' + formatDateTime(iter.closedAt).slice(5, 7) : null;
  const fresh = dateLabel ? rows.filter((r) => r.date === dateLabel) : [];
  const observed = new Set();
  if (iter?.number != null) {
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- в шаблон подставляется число (iter.number)
    const re = new RegExp('Наблюдение по (H\\d+)\\s*\\(итерация\\s+' + iter.number + '\\)', 'g');
    for (const m of md.text.matchAll(re)) observed.add(m[1]);
  }
  const confirmedRows = rows.filter((r) => /^подтверждена/i.test(r.status));
  const confirmedNow = confirmedRows.filter((r) => observed.has(r.id) || (iter?.card && String(r.evidence).includes(iter.card)));
  const rulesRes = readJsonRel('scripts/confirmed-rules.json');
  const ruleIds = (rulesRes.value?.rules ?? []).map((r) => r.id);
  return {
    openCount: rows.filter((r) => isOpen(r.status)).length,
    confirmedCount: confirmedRows.length,
    dateLabel,
    new: fresh.map((r) => ({ id: r.id, text: r.text })),
    confirmed: confirmedNow.map((r) => ({ id: r.id, text: r.text })),
    routes: {
      rules: tailIds(ruleIds),
      practices: tailIds(practiceRouteIds()),
      inject: injectIds(),
    },
  };
}

function collectNextCard() {
  const script = path.join(ROOT, 'scripts', 'next-card.mjs');
  if (!fs.existsSync(script)) return { error: 'скрипт ' + script + ' не найден' };
  try {
    const out = execFileSync(process.execPath, [script, '--print'], {
      cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000,
    }).trim();
    const m = out.match(/следующая работа:\s*(.*?)\s*·\s*кандидатов\s*(\d+)\s*·\s*свободных слотов\s*(\d+)/);
    const id = m?.[1]?.split(',')[0]?.trim();
    if (!id || id === 'нет подходящей') return { error: 'next-card.mjs: ' + out };
    const board = readBoard();
    const card = (board.value?.cards ?? []).find((c) => c.id === id);
    const reason = 'первая по next-card.mjs (Todo, файл задачи есть, не blocked, процессный WIP не занят' +
      (card?.priority ? '; приоритет ' + card.priority : '') + '); кандидатов ' + m[2] + ', свободных слотов ' + m[3];
    return { id, title: card?.title ?? '', reason };
  } catch (e) {
    const first = String((e && (e.stderr || e.message)) || e).trim().split('\n')[0];
    return { error: 'next-card.mjs не выполнился: ' + first };
  }
}

function collectPool(records, now) {
  const cfg = readJsonRel('scripts/process-config.json');
  if (!cfg.value) return { error: cfg.error };
  if (!cfg.value.pool) return { error: 'в scripts/process-config.json нет раздела pool' };
  const parsed = parsePool(JSON.stringify(cfg.value.pool));
  const units = parsed.pool.modelUnits ?? [];
  if (!units.length) return { error: 'в scripts/process-config.json → pool.models нет моделей' };
  const openCoders = openStartRecords(records, { now }).filter((r) => (r.role || 'coder') !== 'reviewer');
  const occupiedBy = new Map();
  for (const r of openCoders) {
    const model = r.model || 'модель не указана';
    occupiedBy.set(model, (occupiedBy.get(model) ?? 0) + 1);
  }
  const models = units.map((u) => {
    const occupied = occupiedBy.get(u.model) ?? 0;
    return {
      model: u.model, count: u.count, supportsImages: u.supportsImages,
      occupied: Math.min(u.count, occupied), free: Math.max(0, u.count - occupied),
    };
  });
  const inPool = new Set(units.map((u) => u.model));
  const extra = [...occupiedBy.entries()].filter(([model]) => !inPool.has(model)).map(([model, n]) => model + ' ×' + n);
  return {
    models,
    totalSlots: units.reduce((n, u) => n + u.count, 0),
    occupiedSlots: models.reduce((n, m) => n + m.occupied, 0),
    extra,
  };
}

function collectAll() {
  const now = new Date();
  const rawRes = readRel('tasks/metrics-raw.jsonl');
  const records = parseRawRecords(rawRes.text);
  const budget = readJsonRel('scripts/process-budget.json').value ?? {};
  const settings = processSettings(budget);
  const calibrationAll = calibrateCoefficients(records, { window: settings.calibrationWindow });
  const retroRes = readRel('tasks/retro-log.md');
  const metricsRes = readRel('tasks/metrics-log.md');
  const lastIteration = retroRes.error
    ? { error: retroRes.error }
    : collectLastIteration(retroRes.text, metricsRes.text, records);
  const practicesRes = readRel('docs/practices.md');
  const practices = practicesRes.error
    ? { error: practicesRes.error }
    : collectPractices(practicesRes.text, lastIteration?.card || null);
  return {
    now,
    inProgress: collectInProgress(records, calibrationAll, now),
    lastIteration,
    practices,
    calibration: collectCalibration(records, lastIteration?.closedAt, settings.calibrationWindow),
    removedWorktrees: collectRemovedWorktrees(lastIteration?.closedAt),
    hypotheses: collectHypotheses(lastIteration),
    nextCard: collectNextCard(),
    pool: collectPool(records, now),
  };
}

process.stdout.write(renderTickReport(collectAll()) + '\n');
