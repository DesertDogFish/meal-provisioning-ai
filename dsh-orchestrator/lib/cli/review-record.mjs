#!/usr/bin/env node
/**
 * k2147: машинная запись независимого ревью карточки.
 * node scripts/review-record.mjs --card k2140 --reviewer reviewer-1 --verdict approve --commit <sha> --review-dir <снимок> --notes "..."
 * Append-only лог tasks/reviews.jsonl (--out <файл> для тестов), идемпотентность по card+commit.
 *
 * reviewer-readonly: approve принимается только из проверенного read-only снимка
 * (scripts/review-checkout.mjs) и только не от автора кода. Это не текст в брифе, а гейт:
 * без --review-dir или с изменённым деревом вердикт не записывается.
 *
 * k4328: approve - ещё и только с машинным evidence полного прогона тестов затронутой
 * стороны (scripts/review-tests.mjs, writable worktree). Формат и правила проверки -
 * lib/review-tests.mjs. block принимается всегда, старые записи журнала не пересуживаются.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { verifyReviewDir } from '../process/review-readonly.mjs';
import { changedFilesOf, evidenceProblems, sidesForPaths } from '../process/review-tests.mjs';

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
 * Механический гейт approve: вердикт отделён от кода и от прогона.
 *  - без read-only снимка (--review-dir) approve не пишется;
 *  - снимок должен быть цел (карточка/коммит совпадают, дерево не менялось, .git нет);
 *  - тот, кто по этой карточке стартовал кодером, approve не даёт;
 *  - k4328: без evidence полного прогона затронутой стороны (--tests) approve не пишется,
 *    evidence проверяется строго и привязывается к коммиту снимка.
 */
export function approveProblems({ rec, snapshot = null, coderStarts = [], testEvidence = null, changedFiles = null }) {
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
  if (!rec.testsFile) {
    problems.push('approve требует --tests <evidence>: сначала node scripts/review-tests.mjs --card ' + rec.card + ' --commit ' + rec.commit + ' --from <worktree>');
  } else if (!testEvidence) {
    problems.push('evidence не прочитан: ' + rec.testsFile);
  } else if (changedFiles == null) {
    problems.push('не могу определить файлы коммита ' + String(rec.commit).slice(0, 10) + ' - evidence сторон не проверить (--from <worktree с этим коммитом>)');
  } else {
    problems.push(...evidenceProblems({
      evidence: testEvidence,
      card: rec.card,
      commit: snapshot?.manifest?.commit || rec.commit,
      requiredSides: sidesForPaths(changedFiles),
    }));
  }
  return problems;
}

/** Evidence-файл раннера: битый/отсутствующий - null (решение принимает approveProblems). */
export function readEvidence(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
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

export function recordReview({ file, card, reviewer, verdict, notes = '', commit, minutes = null, reviewDir = null, treeHash = null, tests = null, at = new Date().toISOString() }) {
  const key = card + '@' + commit;
  if (existingKeys(file).has(key)) return { written: false, reason: 'уже записано (card+commit)', key };
  mkdirSync(dirname(file), { recursive: true });
  const entry = { at, card, reviewer, verdict, notes, commit };
  if (minutes != null && Number.isFinite(Number(minutes))) entry.minutes = Number(minutes);
  if (reviewDir) entry.reviewDir = String(reviewDir).replace(/\\/g, '/');
  if (treeHash) entry.treeHash = String(treeHash);
  if (tests) entry.tests = tests;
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
  let tests = null;
  if (rec.verdict === 'approve') {
    reviewDir = typeof args['review-dir'] === 'string' ? resolve(args['review-dir']) : '';
    const snapshot = reviewDir ? verifyReviewDir(reviewDir, { card: rec.card, commit: rec.commit }) : null;
    const testsFile = typeof args.tests === 'string' ? resolve(args.tests) : '';
    const testEvidence = testsFile ? readEvidence(testsFile) : null;
    const from = typeof args.from === 'string' ? resolve(args.from) : process.cwd();
    const changedFiles = testsFile ? changedFilesOf(rec.commit, { from }) : null;
    const metricsFile = typeof args.metrics === 'string' ? args.metrics : 'tasks/metrics-raw.jsonl';
    const problems = approveProblems({
      rec: { ...rec, reviewDir, testsFile }, snapshot, coderStarts: coderStartsFrom(readMetrics(metricsFile)), testEvidence, changedFiles,
    });
    if (problems.length) {
      console.error('✗ approve отклонён — вердикт не отделён от кода и прогона:');
      for (const p of problems) console.error('  - ' + p);
      process.exit(1);
    }
    treeHash = snapshot.manifest.treeHash;
    tests = {
      file: testsFile.replace(/\\/g, '/'),
      commit: testEvidence.commit,
      sides: testEvidence.sides,
      at: testEvidence.at,
      runs: testEvidence.runs.map((r) => ({
        side: r.side, command: r.command, exitCode: r.exitCode, tests: r.tests,
        passed: r.passed, failed: r.failed, skipped: r.skipped, durationSec: r.durationSec,
      })),
    };
  }
  const file = typeof args.out === 'string' ? args.out : 'tasks/reviews.jsonl';
  const res = recordReview({ file, ...rec, reviewDir, treeHash, tests });
  console.log(res.written ? '✓ ревью записано: ' + rec.card + ' ' + rec.verdict + ' (' + rec.commit + ')' : '= ' + res.reason + ': ' + rec.card + ' ' + rec.commit);
  console.log('[BOARD] ' + rec.card + ': ' + rec.verdict + ' от ' + rec.reviewer + ' — ' + (rec.notes || 'без заметок'));
}
