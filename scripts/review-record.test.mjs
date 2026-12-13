import { test } from 'vitest';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { recordReview, validate } from './review-record.mjs';

const fresh = () => join(mkdtempSync(join(tmpdir(), 'review-')), 'reviews.jsonl');
const lines = (file) => readFileSync(file, 'utf8').trim().split('\n').filter(Boolean);

test('approve пишется одной JSONL-строкой', () => {
  const file = fresh();
  const r = recordReview({ file, card: 'k1', reviewer: 'r1', verdict: 'approve', notes: 'ок', commit: 'abc' });
  assert.equal(r.written, true);
  assert.equal(lines(file).length, 1);
  assert.equal(JSON.parse(lines(file)[0]).verdict, 'approve');
});

test('block пишется', () => {
  const file = fresh();
  recordReview({ file, card: 'k1', reviewer: 'r1', verdict: 'block', notes: 'нет', commit: 'abc' });
  assert.equal(JSON.parse(lines(file)[0]).verdict, 'block');
});

test('идемпотентность по card+commit', () => {
  const file = fresh();
  recordReview({ file, card: 'k1', reviewer: 'r1', verdict: 'approve', commit: 'abc' });
  const second = recordReview({ file, card: 'k1', reviewer: 'r2', verdict: 'block', commit: 'abc' });
  assert.equal(second.written, false);
  assert.equal(lines(file).length, 1);
});

test('другой commit пишется отдельно', () => {
  const file = fresh();
  recordReview({ file, card: 'k1', reviewer: 'r1', verdict: 'approve', commit: 'abc' });
  recordReview({ file, card: 'k1', reviewer: 'r1', verdict: 'approve', commit: 'def' });
  assert.equal(lines(file).length, 2);
});

test('валидация ловит плохой verdict', () => {
  assert.equal(validate({ card: 'k1', reviewer: 'r1', verdict: 'maybe', commit: 'abc' }).length, 1);
});

test('валидация требует card и commit', () => {
  assert.equal(validate({ reviewer: 'r1', verdict: 'approve' }).length, 2);
});

test('CLI без --card завершается кодом 1', () => {
  assert.throws(() => execFileSync(process.execPath, ['scripts/review-record.mjs', '--verdict', 'approve'], { stdio: 'pipe' }));
});
