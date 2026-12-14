#!/usr/bin/env node
/**
 * k2147: машинная запись независимого ревью карточки.
 * node scripts/review-record.mjs --card k2140 --reviewer reviewer-1 --verdict approve --notes "..." --commit <sha>
 * Append-only лог tasks/reviews.jsonl (--out <файл> для тестов), идемпотентность по card+commit.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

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

export function existingKeys(file) {
  if (!existsSync(file)) return new Set();
  const keys = new Set();
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t) continue;
    try { const j = JSON.parse(t); keys.add(j.card + '@' + j.commit); } catch { /* битая строка не ломает запись */ }
  }
  return keys;
}

export function recordReview({ file, card, reviewer, verdict, notes = '', commit, minutes = null, at = new Date().toISOString() }) {
  const key = card + '@' + commit;
  if (existingKeys(file).has(key)) return { written: false, reason: 'уже записано (card+commit)', key };
  mkdirSync(dirname(file), { recursive: true });
  const entry = { at, card, reviewer, verdict, notes, commit };
  // process-14.12: минуты ревью пишутся в журнал — без них медиана ревью пуста.
  if (minutes != null && Number.isFinite(Number(minutes))) entry.minutes = Number(minutes);
  appendFileSync(file, JSON.stringify(entry) + '\n', 'utf8');
  return { written: true, entry, key };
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
  const file = typeof args.out === 'string' ? args.out : 'tasks/reviews.jsonl';
  const res = recordReview({ file, ...rec });
  console.log(res.written ? '✓ ревью записано: ' + rec.card + ' ' + rec.verdict + ' (' + rec.commit + ')' : '= ' + res.reason + ': ' + rec.card + ' ' + rec.commit);
  console.log('[BOARD] ' + rec.card + ': ' + rec.verdict + ' от ' + rec.reviewer + ' — ' + (rec.notes || 'без заметок'));
}
