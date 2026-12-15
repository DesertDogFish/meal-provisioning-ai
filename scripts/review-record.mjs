#!/usr/bin/env node
/**
 * k2147: машинная запись независимого ревью карточки.
 * node scripts/review-record.mjs --card k2140 --reviewer reviewer-1 --verdict approve --commit <sha> --review-dir <снимок> --notes "..."
 * Append-only лог tasks/reviews.jsonl (--out <файл> для тестов), идемпотентность по card+commit.
 *
 * reviewer-readonly: approve принимается только из проверенного read-only снимка
 * (scripts/review-checkout.mjs) и только не от автора кода. Это не текст в брифе, а гейт:
 * без --review-dir или с изменённым деревом вердикт не записывается.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { verifyReviewDir } from './lib/review-readonly.mjs';

export const VERDICTS = ['approve', 'block'];

export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) { out[key] = next; i++; } else out[key] = true;
  }
  return out;
}

export function validate(rec) {
  const errors = [];
  if (!rec.card) errors.push('нужно --card <id>');
  if (!rec.reviewer) errors.push('нужно --reviewer <имя>');
  if (!VERDICTS.includes(rec.verdict)) errors.push('--verdict: approve|block');
  if (!rec.commit) errors.push('нужно --commit <sha>');
  if (rec.minutes != null && !(Number.isFinite(Number(rec.minutes)) && Number(rec.minutes) >= 0)) {
    errors.push('--minutes: неотрицательное число минут ревью');
  }
  return errors;
}

/** Кодерские старты из журнала замеров: по ним видно, что «ревьюер» на самом деле кодил. */
export function coderStartsFrom(records = []) {
  return (records ?? [])
    .filter((r) => r && r.kind === 'start' && (r.role || 'coder') === 'coder')
    .map((r) => ({ card: r.card, agent: r.agent }));
}

/**
 * Механический гейт approve: вердикт отделён от кода.
 *  - без read-only снимка (--review-dir) approve не пишется;
 *  - снимок должен быть цел (карточка/коммит совпадают, дерево не менялось, .git нет);
 *  - тот, кто по этой карточке стартовал кодером, approve не даёт.
 */
export function approveProblems({ rec, snapshot = null, coderStarts = [] }) {
  const problems = [];
  if (!rec.reviewDir) {
    problems.push('approve требует --review-dir: сначала node scripts/review-checkout.mjs create --card ' + rec.card + ' --commit ' + rec.commit + ' --reviewer ' + rec.reviewer);
  } else if (!snapshot) {
    problems.push('снимок ревью не проверен: ' + rec.reviewDir);
  } else if (!snapshot.ok) {
    problems.push(...(snapshot.problems ?? []).map((p) => 'ревью-снимок: ' + p));
  }
  if ((coderStarts ?? []).some((s) => s && s.card === rec.card && s.agent === rec.reviewer)) {
    problems.push(rec.reviewer + ' уже кодил ' + rec.card + ' (кодерский замер в журнале): approve даёт другой поток');
  }
  return problems;
}

export function existingKeys(file) {
  if (!existsSync(file)) return new Set();
  const keys = new Set();
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t) continue;
    try { const j = JSON.parse(t); keys.add(j.card + '@' + j.commit); } catch { continue; }
  }
  return keys;
}

export function recordReview({ file, card, reviewer, verdict, notes = '', commit, minutes = null, reviewDir = null, treeHash = null, at = new Date().toISOString() }) {
  const key = card + '@' + commit;
  if (existingKeys(file).has(key)) return { written: false, reason: 'уже записано (card+commit)', key };
  mkdirSync(dirname(file), { recursive: true });
  const entry = { at, card, reviewer, verdict, notes, commit };
  if (minutes != null && Number.isFinite(Number(minutes))) entry.minutes = Number(minutes);
  if (reviewDir) entry.reviewDir = String(reviewDir).replace(/\\/g, '/');
  if (treeHash) entry.treeHash = String(treeHash);
  appendFileSync(file, JSON.stringify(entry) + '\n', 'utf8');
  return { written: true, entry, key };
}

/** Записи журнала замеров: битая строка пропускается, отсутствующий файл - пусто. */
function readMetrics(file) {
  try {
    return readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean)
      .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch { return []; }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const minutesRaw = args.minutes ?? args['t-review'];
  const rec = {
    card: args.card, reviewer: args.reviewer, verdict: args.verdict,
    notes: typeof args.notes === 'string' ? args.notes : '', commit: args.commit,
    minutes: minutesRaw === true || minutesRaw == null ? null : Number(minutesRaw),
  };
  const errors = validate(rec);
  if (errors.length) { console.error('✗ ' + errors.join('; ')); process.exit(1); }
  let reviewDir = null;
  let treeHash = null;
  if (rec.verdict === 'approve') {
    reviewDir = typeof args['review-dir'] === 'string' ? resolve(args['review-dir']) : '';
    const snapshot = reviewDir ? verifyReviewDir(reviewDir, { card: rec.card, commit: rec.commit }) : null;
    const metricsFile = typeof args.metrics === 'string' ? args.metrics : 'tasks/metrics-raw.jsonl';
    const problems = approveProblems({ rec: { ...rec, reviewDir }, snapshot, coderStarts: coderStartsFrom(readMetrics(metricsFile)) });
    if (problems.length) {
      console.error('✗ approve отклонён — вердикт не отделён от кода:');
      for (const p of problems) console.error('  - ' + p);
      process.exit(1);
    }
    treeHash = snapshot.manifest.treeHash;
  }
  const file = typeof args.out === 'string' ? args.out : 'tasks/reviews.jsonl';
  const res = recordReview({ file, ...rec, reviewDir, treeHash });
  console.log(res.written ? '✓ ревью записано: ' + rec.card + ' ' + rec.verdict + ' (' + rec.commit + ')' : '= ' + res.reason + ': ' + rec.card + ' ' + rec.commit);
  console.log('[BOARD] ' + rec.card + ': ' + rec.verdict + ' от ' + rec.reviewer + ' — ' + (rec.notes || 'без заметок'));
}
