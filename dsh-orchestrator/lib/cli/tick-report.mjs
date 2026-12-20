#!/usr/bin/env node
// k3879: тик-отчёт оркестратора — один markdown-блок из источников правды.
//   node scripts/tick-report.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import { boardPath } from '../guard/lib/board.mjs';
import { mainCheckoutRoot } from '../session-files.mjs';
import { formatDateTime } from '../dashboard-time.mjs';
import { parseRawRecords, openStartRecords } from '../guard/lib/metrics-raw.mjs';
import { parseMetricsRows } from '../dashboard-sections.mjs';
import { parsePractices } from '../guard/lib/practices.mjs';
import { DEFAULT_WINDOW, backtestStats, calibrateCoefficients, calibrationWindowOf, lastFinishByCard, parseCardEstimate, predictFor } from '../guard/lib/estimate-calibration.mjs';
import { isOpen, parseRegistry } from '../guard/lib/hypothesis-registry.mjs';
import { parsePool } from '../guard/lib/coder-pool.mjs';
import { poolConfig } from '../session-settings.mjs';
import { openStore } from '../store/index.mjs';
import { calibrationRecordsFromStore } from '../estimate.mjs';
import { readJournalTexts } from '../services/iteration-journal.mjs';
import { removalJournalPath, readRemovals, removalsSince } from '../process/worktree-journal.mjs';
import { renderTickReport } from '../tick-report.mjs';
import { bundleModule, productFile } from '../runtime-paths.mjs';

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
  const estimate = parseCardEstimate(card);
  const complexity = estimate?.complexity ?? start?.complexity ?? null;
  const baseMin = estimate?.min ?? start?.estimate_min ?? null;
  const role = start?.role || 'coder';
  const lite = start?.lite ?? (Array.isArray(start?.modes) && start.modes.includes('lite') ? true : null);
  const prediction = complexity != null
    ? predictFor(complexity, { model: start?.model || '', kind: start?.task_kind || '', role, lite }, calibration)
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
    p50: prediction?.minutes ?? null,
    p80: prediction?.p80 ?? null,
    p10: prediction?.p10 ?? null,
    p90: prediction?.p90 ?? null,
    k: prediction?.k ?? null,
    n: prediction?.n ?? null,
    trust: prediction?.trust ?? null,
    group: prediction?.group ?? null,
    source: prediction?.source ?? null,
    lowData: prediction?.lowData ?? null,
    calibrationReason: prediction?.source,
    estimateReason: noEstimate ? 'в полях complexity/estimateMinutes карточки нет оценки' : undefined,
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
  const quality = backtestStats(records, { window: windowSize });
  if (current.global == null) {
    return { global: null, n: current.n, error: null, reason: 'в замерах нет пар работа→факт с C', quality, misses: [] };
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
    previousReason = prev.global == null ? 'до итерации не было пар работа→факт с C' : undefined;
  }
  return { ...current, window: windowSize, previousGlobal, previousReason, quality, misses: quality.misses };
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

/** Продуктовый файл по имени: в изоляции чтение честно пустое, а не из чужого scripts/. */
function readProduct(name) {
  const file = productFile(name, { root: ROOT });
  return file ? readRel(path.relative(ROOT, file)) : { text: '', error: 'product.scriptsDir не настроен' };
}

function injectIds() {
  const text = readProduct('inject-template.md').text;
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
  const rulesFile = productFile('confirmed-rules.json', { root: ROOT });
  const rulesRes = rulesFile ? readJsonRel(path.relative(ROOT, rulesFile)) : { value: null, error: 'product.scriptsDir не настроен' };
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
  const script = bundleModule('cli/next-card');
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
  const cfg = poolConfig({ root: ROOT });
  if (!cfg.text) return { error: cfg.source };
  const parsed = parsePool(cfg.text);
  const units = parsed.pool.modelUnits ?? [];
  if (!units.length) return { error: 'в store → pool.models нет моделей' };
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

function calibrationSource(rawRecords) {
  const file = path.join(ROOT, '.dsh', 'orchestrator.db');
  if (fs.existsSync(file)) {
    let store;
    try {
      store = openStore({ file });
      const records = calibrationRecordsFromStore(store);
      const window = calibrationWindowOf(store, DEFAULT_WINDOW);
      if (records.length) return { records, window };
      return { records: rawRecords, window };
    } catch { /* store недоступен - журнал */ } finally {
      store?.close();
    }
  }
  return { records: rawRecords, window: DEFAULT_WINDOW };
}

function collectAll() {
  const now = new Date();
  const rawRes = readRel('tasks/metrics-raw.jsonl');
  const rawRecords = parseRawRecords(rawRes.text);
  const source = calibrationSource(rawRecords);
  const records = source.records;
  const windowSize = source.window;
  const calibrationAll = calibrateCoefficients(records, { window: windowSize });
  // k5887: журналы итераций - из store; markdown-файлы - рендер, не источник.
  const journals = readJournalTexts({ root: ROOT });
  const retroRes = journals.available ? { text: journals.retroText, error: null } : { text: '', error: 'нет store журналов итераций' };
  const metricsRes = journals.available ? { text: journals.metricsText, error: null } : { text: '', error: 'нет store журналов итераций' };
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
    calibration: collectCalibration(records, lastIteration?.closedAt, windowSize),
    removedWorktrees: collectRemovedWorktrees(lastIteration?.closedAt),
    hypotheses: collectHypotheses(lastIteration),
    nextCard: collectNextCard(),
    pool: collectPool(records, now),
  };
}

process.stdout.write(renderTickReport(collectAll()) + '\n');
