#!/usr/bin/env node
/**
 * k5024: read-only отчёт «разгрузить Review».
 *
 *   node dsh-orchestrator/lib/cli/review-drain.mjs [--json] [--board <файл>] [--reviews <файл>]
 *     [--metrics <файл>] [--waivers <файл>] [--repo <каталог>] [--ref origin/dev]
 *   node dsh-orchestrator/lib/cli/review-drain.mjs --close <k-id[,k-id…]> --confirm
 *
 * Почему: в Review копятся карточки, которые уже влиты в origin/dev, но не закрыты в Done.
 * Отчёт отвечает на два вопроса: что можно закрыть и что блокирует. Доску скрипт не меняет:
 * закрытие - это итерация, перенос файла задачи, Done и guard; их делает scripts/card.mjs
 * (и только оркестратор).
 *
 * Классификация (приоритет сверху вниз):
 *   БЕЗ КОДА          - в origin/dev нет коммита с id карточки (git log --grep);
 *   ЖДЁТ РЕВЬЮ        - код есть, но нет approve в tasks/reviews.jsonl и нет waiver «ревью:<id>»;
 *   ЖДЁТ ИТЕРАЦИИ     - ревью есть, но в tasks/metrics-log.md нет строки карточки;
 *   ГОТОВО К ЗАКРЫТИЮ - все три условия выполнены.
 * Комментарий-доказательство - отдельная колонка (approve / block / отчёт / нет): он показывает,
 * чем карточка доказана, но классификацию не меняет - её определяют три гейта выше.
 *
 * --close печатает команды закрытия ТОЛЬКО для явного списка, только для ГОТОВО-карточек и
 * только с --confirm. Сами карточки скрипт не закрывает никогда.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import { boardPath, readBoardSafe } from '../guard/lib/board.mjs';
import { latestApprove, metricRowForCard } from '../process/card-close.mjs';
import { resolveProjectFile } from '../session-files.mjs';
import { loadWaivers } from '../guard/lib/waivers.mjs';

export const CLASSES = {
  ready: 'ГОТОВО К ЗАКРЫТИЮ',
  iteration: 'ЖДЁТ ИТЕРАЦИИ',
  review: 'ЖДЁТ РЕВЬЮ',
  noCode: 'БЕЗ КОДА',
};
export const CLASS_ORDER = ['ready', 'iteration', 'review', 'noCode'];
export const DEFAULT_REF = 'origin/dev';
export const DEFAULT_RETRO = 'review-drain: карточка уже влита в origin/dev, ревью и итерация записаны - закрываю после сверки Review';

/** Флаги CLI: значение или true; повторяемый флаг собирается в массив (как в card.mjs). */
export function parseArgs(argv = []) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      out[key] = out[key] === undefined ? next : [].concat(out[key], next);
      i++;
    } else out[key] = true;
  }
  return out;
}

const readText = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

/** JSONL-журналы (reviews, waivers): битая строка не роняет чтение. */
export function parseJsonLines(text = '') {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const rec = JSON.parse(line);
      if (rec && typeof rec === 'object') out.push(rec);
    } catch { /* битая строка не доказательство */ }
  }
  return out;
}

/** git без падения на ненулевом коде: stdout+stderr в out, код в code. */
export function git(args, cwd) {
  try {
    const out = execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
    return { code: 0, out: String(out ?? '').trim() };
  } catch (e) {
    return { code: e?.status ?? 1, out: String(e?.stdout ?? '') + String(e?.stderr ?? '') };
  }
}

/** Полный sha ветки или '' (ветки нет - вызывающий решает, это ошибка или фикстура). */
export function resolveRef(repo, ref) {
  const r = git(['rev-parse', '--verify', ref + '^{commit}'], repo);
  return r.code === 0 ? r.out.trim() : '';
}

/** Коммит входит в ветку (0 - да, 1 - нет, прочее - не разобрались): ошибка считается «нет». */
export function isAncestor(repo, commit, ref) {
  if (!commit || !ref) return false;
  return git(['merge-base', '--is-ancestor', String(commit), String(ref)], repo).code === 0;
}

/** Коммиты origin/dev, в сообщении которых встречается id карточки (--grep, как в задаче). */
export function commitMatches({ repo = process.cwd(), ref = DEFAULT_REF, card } = {}) {
  const r = git(['log', ref, '--oneline', '--grep=' + card], repo);
  if (r.code) return { matches: [], error: r.out.split(/\r?\n/)[0] || ('git log ' + ref + ' не прошёл') };
  return { matches: r.out.split(/\r?\n/).filter(Boolean), error: '' };
}

/**
 * Лучшее доказательство из матчей --grep: сначала тема, где id стоит в скобках или перед
 * двоеточием («feat(k1): …», «chore(k1): merge»), иначе самый свежий матч. --grep ловит и
 * упоминания в чужих сообщениях, поэтому одного «есть матч» мало - показываем тему.
 */
export function bestCommit(matches = [], card = '') {
  const id = String(card).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- id - id карточки, экранированный строкой выше; не пользовательский regex
  const strong = matches.find((line) => new RegExp('\\(' + id + '\\)|(^|\\s)' + id + ':').test(String(line).replace(/^[0-9a-f]+\s+/, '')));
  return strong || matches[0] || '';
}

const SHA_RE = /\b[0-9a-f]{7,40}\b/i;
const RUN_RE = /(тест|test|passed|failed|прогон|зелён|зелен)/i;

/**
 * Вердикт в тексте комментария. Верхний регистр решает первым (явный BLOCK/APPROVE),
 * затем lower-case без дефиса: «approve-коммит не ловится» - это не approve.
 */
export function verdictOf(text = '') {
  const body = String(text);
  if (/\bAPPROVE\b/.test(body)) return 'approve';
  if (/\bBLOCK\b/.test(body)) return 'block';
  if (/\bapprove\b(?!-)/i.test(body)) return 'approve';
  if (/\bblock\b/i.test(body)) return 'block';
  return '';
}

/**
 * Комментарий-доказательство: последний комментарий карточки с признаком результата.
 * approve - вердикт ревью, block - замечания, report - отчёт с коммитом/числами тестов, none - нет.
 * Это подсказка для человека, а не гейт: гейты - коммит, ревью и итерация.
 */
export function proofComment(comments = []) {
  const list = (Array.isArray(comments) ? comments : []).filter((m) => m && typeof m.content === 'string');
  for (const m of [...list].reverse()) {
    const text = m.content;
    const base = { at: m.createdAt || '', text: text.slice(0, 200) };
    const verdict = verdictOf(text);
    if (verdict) return { kind: verdict, ...base };
    if (SHA_RE.test(text) || RUN_RE.test(text)) return { kind: 'report', ...base };
  }
  return { kind: 'none', at: '', text: '' };
}

/** Активный waiver ревью карточки (просроченные loadWaivers отсекает сам). */
export function reviewWaiver(waivers = [], card = '') {
  return (waivers || []).find((w) => w && w.rule === 'ревью' && w.id === card) ?? null;
}

/** Класс карточки: сначала код, потом ревью, потом итерация (тест задачи задаёт порядок). */
export function classify({ code = false, review = false, iteration = false } = {}) {
  if (!code) return 'noCode';
  if (!review) return 'review';
  if (!iteration) return 'iteration';
  return 'ready';
}

/** Колонка Review по названию (как guard), иначе c3 - id по умолчанию. */
export function reviewColumnId(board) {
  const col = (board?.columns || []).find((c) => /review/i.test(String(c?.title || '')));
  return col?.id ?? 'c3';
}

/**
 * Сводка по карточкам Review.
 * commitOf(card) -> { matches, error } (git-запуск снаружи - функция остаётся проверяемой).
 */
export function drainCards({ cards = [], reviews = [], metricsText = '', waivers = [], ref = DEFAULT_REF, commitOf, containsCommit } = {}) {
  const rows = cards.map((card) => {
    const id = card.id;
    const { matches = [], error = '' } = commitOf ? commitOf(id) : {};
    const approve = latestApprove(reviews, id);
    const waiver = reviewWaiver(waivers, id);
    const iteration = metricRowForCard(metricsText, id);
    const proof = proofComment(card.comments);
    const best = bestCommit(matches, id);
    const commit = best ? { sha: best.split(/\s+/)[0], subject: best.replace(/^[0-9a-f]+\s+/, '') } : null;
    // approve по коммиту, которого нет в ветке, не закрывает карточку: guard проверяет доставку.
    const approveInRef = approve ? (containsCommit ? containsCommit(approve.commit) : true) : false;
    const reviewSource = approve && approveInRef ? 'approve' : waiver ? 'waiver' : '';
    const cls = classify({ code: Boolean(commit), review: Boolean(reviewSource), iteration });
    const blockers = [];
    if (!commit) blockers.push('код: нет коммита в ' + ref + (error ? ' (' + error + ')' : ''));
    else if (approve && !approveInRef && !waiver) blockers.push('ревью: approve-коммит ' + String(approve.commit).slice(0, 8) + ' не в ' + ref + ' - ревью не по влитому коду');
    else if (!reviewSource) blockers.push('ревью: нет approve в tasks/reviews.jsonl и нет waiver «ревью:' + id + '»');
    else if (!iteration) blockers.push('итерация: нет строки ' + id + ' в tasks/metrics-log.md');
    return {
      id,
      title: card.title || '',
      class: cls,
      commit,
      commitCount: matches.length,
      approve: approve ? { reviewer: approve.reviewer || '', commit: approve.commit || '', at: approve.at || '' } : null,
      approveInRef,
      waiver: waiver ? { reason: waiver.reason || '', until: waiver.until || '' } : null,
      reviewSource,
      iteration,
      proof,
      blockers,
    };
  });
  const counts = { total: rows.length, ready: 0, iteration: 0, review: 0, noCode: 0 };
  for (const row of rows) counts[row.class]++;
  return { rows, counts };
}

/** Первичный блокер каждой карточки: что именно мешает закрытию. */
export function blockerSummary(rows = []) {
  const out = { code: [], review: [], iteration: [] };
  for (const row of rows) {
    if (!row.commit) out.code.push(row.id);
    else if (!row.reviewSource) out.review.push(row.id);
    else if (!row.iteration) out.iteration.push(row.id);
  }
  return out;
}

/** Явный список id из --close (строка «k1,k2» или повтор флага). */
export function closeIds(value) {
  const list = Array.isArray(value) ? value : value === undefined || value === true ? [] : [value];
  return [...new Set(list.flatMap((v) => String(v).split(/[,\s]+/)).map((s) => s.trim()).filter(Boolean))];
}

/** План закрытия: команды только для ГОТОВО-карточек; остальное - отказ с блокерами. */
export function closePlan({ ids = [], rows = [], retro = DEFAULT_RETRO } = {}) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ready = [];
  const blocked = [];
  const unknown = [];
  for (const id of ids) {
    const row = byId.get(id);
    if (!row) unknown.push(id);
    else if (row.class === 'ready') ready.push(id);
    else blocked.push({ id, class: row.class, blockers: row.blockers });
  }
  const commands = ready.map((id) => 'node scripts/card.mjs close ' + id + ' --retro "' + retro + '"');
  return { ids, ready, blocked, unknown, commands };
}

/** Текстовый отчёт: строка на карточку, группы по классам, итог и команда закрытия. */
export function renderReport(report) {
  const lines = [];
  lines.push('Review-очередь: ' + report.counts.total + ' карточек · ' + report.ref + ' ' + String(report.refSha).slice(0, 8) + ' · доска: ' + (report.board || '?'));
  const ordered = [...report.cards].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  for (const key of CLASS_ORDER) {
    const group = ordered.filter((c) => c.class === key);
    lines.push('');
    lines.push(CLASSES[key] + ' (' + group.length + ')');
    for (const c of group) {
      const review = c.approve ? 'approve ' + (c.approve.reviewer || '?') : c.waiver ? 'waiver до ' + (c.waiver.until || '?') : 'нет';
      lines.push('  ' + c.id.padEnd(7) + ' коммит ' + (c.commit ? c.commit.sha : 'нет').padEnd(9)
        + ' ревью ' + review.padEnd(18) + ' итерация ' + (c.iteration ? 'да' : 'нет').padEnd(4)
        + ' коммент ' + c.proof.kind);
    }
  }
  lines.push('');
  lines.push('Итог: можно закрыть ' + report.counts.ready + ' · ждёт итерации ' + report.counts.iteration
    + ' · ждёт ревью ' + report.counts.review + ' · без кода ' + report.counts.noCode);
  const ids = (list) => list.slice(0, 12).join(', ') + (list.length > 12 ? ' …' : '');
  if (report.blockers.code.length) lines.push('  нет коммита в ' + report.ref + ': ' + report.blockers.code.length + ' (' + ids(report.blockers.code) + ')');
  if (report.blockers.review.length) lines.push('  нет approve/waiver: ' + report.blockers.review.length + ' (' + ids(report.blockers.review) + ')');
  if (report.blockers.iteration.length) lines.push('  нет строки итерации: ' + report.blockers.iteration.length + ' (' + ids(report.blockers.iteration) + ')');
  if (report.closeCommand) lines.push('  команда закрытия: ' + report.closeCommand);
  return lines.join('\n');
}

export function main(argv = process.argv.slice(2), { log = console.log, error = console.error } = {}) {
  const args = parseArgs(argv);
  const json = args.json === true;
  const repo = path.resolve(typeof args.repo === 'string' ? args.repo : process.cwd());
  const ref = typeof args.ref === 'string' ? args.ref : DEFAULT_REF;
  const boardFile = typeof args.board === 'string' ? path.resolve(args.board) : boardPath();
  const reviewsFile = typeof args.reviews === 'string' ? path.resolve(args.reviews) : resolveProjectFile('tasks/reviews.jsonl');
  const metricsFile = typeof args.metrics === 'string' ? path.resolve(args.metrics) : resolveProjectFile('tasks/metrics-log.md');
  const waiversFile = typeof args.waivers === 'string' ? path.resolve(args.waivers) : resolveProjectFile('tasks/waivers.jsonl');

  const parsed = readBoardSafe(boardFile);
  if (!parsed.board) {
    error('✗ доска не читается: ' + boardFile + ' - ' + (parsed.problems || []).slice(0, 3).join('; '));
    return 2;
  }
  const refSha = resolveRef(repo, ref);
  if (!refSha) {
    error('✗ ветка ' + ref + ' не найдена в ' + repo + ' (сделай git fetch origin)');
    return 2;
  }
  const board = parsed.board;
  const reviewCol = reviewColumnId(board);
  const cards = (board.cards || []).filter((c) => c && c.columnId === reviewCol);
  const { rows, counts } = drainCards({
    cards,
    reviews: parseJsonLines(readText(reviewsFile)),
    metricsText: readText(metricsFile),
    waivers: loadWaivers(waiversFile).records,
    ref,
    commitOf: (id) => commitMatches({ repo, ref, card: id }),
    containsCommit: (sha) => isAncestor(repo, sha, ref),
  });
  const blockers = blockerSummary(rows);
  const readyIds = rows.filter((r) => r.class === 'ready').map((r) => r.id);
  const report = {
    ok: true,
    generatedAt: new Date().toISOString(),
    ref,
    refSha,
    board: boardFile,
    reviewColumn: reviewCol,
    counts,
    cards: rows,
    blockers,
    closeCommand: readyIds.length ? 'node dsh-orchestrator/lib/cli/review-drain.mjs --close ' + readyIds.join(',') + ' --confirm' : '',
  };

  if (args.close !== undefined) {
    const ids = closeIds(args.close);
    if (!ids.length) {
      error('✗ --close: нужен явный список id, например --close k4603,k4026');
      return 2;
    }
    const plan = closePlan({ ids, rows });
    if (args.confirm !== true) {
      error('✗ --close без --confirm: карточки не закрываются и команды не выдаются');
      error('  проверь список и повтори: node dsh-orchestrator/lib/cli/review-drain.mjs --close ' + ids.join(',') + ' --confirm');
      return 2;
    }
    if (plan.unknown.length) {
      error('✗ не в Review: ' + plan.unknown.join(', ') + ' - список --close должен ссылаться на карточки Review');
      return 1;
    }
    if (plan.blocked.length) {
      error('✗ закрыть нельзя ' + plan.blocked.length + ' из ' + ids.length + ':');
      for (const b of plan.blocked) error('  ' + b.id + ' [' + CLASSES[b.class] + ']: ' + (b.blockers.join('; ') || 'не готово'));
      return 1;
    }
    if (json) {
      log(JSON.stringify({ ok: true, close: plan, executed: false }, null, 2));
      return 0;
    }
    log('Закрытие НЕ выполнено этим скриптом (read-only). Выполняй по одной, последовательно:');
    for (const command of plan.commands) log('  ' + command);
    return 0;
  }

  if (json) log(JSON.stringify(report, null, 2));
  else log(renderReport(report));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main();
}
