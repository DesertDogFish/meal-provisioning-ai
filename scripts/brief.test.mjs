import { test } from 'vitest';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// k2302: бриф не должен виснуть на стенде - --inject-only строго без сети и быстро.
test('--inject-only без сети и быстро', () => {
  const t0 = Date.now();
  const out = execFileSync('node', ['scripts/brief.mjs', '--agent', 'probe', '--card', 'k2211', '--inject-only'], { encoding: 'utf8', timeout: 30000 });
  const ms = Date.now() - t0;
  assert.match(out, /Гипотеза цикла/);
  assert.doesNotMatch(out, /не спрашивается/); // стенд не опрашивался (сам шаблон правил может упоминать стенд)
  assert.ok(ms < 10000, '--inject-only занял ' + ms + ' мс');
});
