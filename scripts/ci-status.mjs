#!/usr/bin/env node
/**
 * process-14.12 (P2): производитель machine-readable статуса CI для spawn-guard.
 *   node scripts/ci-status.mjs        записать tmp/ci-status.json
 *
 * Нет токена/сети — файл НЕ пишется, local-гейт остаётся мягким (не парализует работу).
 * Токен: GH_TOKEN или GITHUB_TOKEN; репозиторий: GITHUB_REPOSITORY или git remote origin.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
if (!token) {
  console.error('нет GH_TOKEN/GITHUB_TOKEN — статус CI не записан (локальный гейт остаётся мягким)');
  process.exit(2);
}
let repo = process.env.GITHUB_REPOSITORY || '';
if (!repo) {
  try {
    const url = execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim();
    const m = url.match(/github\.com[/:]([^/]+\/[^/.]+)(?:\.git)?/i);
    if (m) repo = m[1];
  } catch { /* нет remote */ }
}
if (!repo) {
  console.error('не определён GitHub repository — задай GITHUB_REPOSITORY=owner/repo');
  process.exit(3);
}
try {
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/runs?branch=main&per_page=1`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'process-guard' },
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json();
  const run = (data.workflow_runs || [])[0];
  if (!run) throw new Error('нет запусков workflow');
  const status = {
    red: run.conclusion === 'failure' || run.conclusion === 'timed_out',
    conclusion: run.conclusion || run.status,
    jobs: [],
    at: new Date().toISOString(),
    runUrl: run.html_url,
  };
  fs.mkdirSync('tmp', { recursive: true });
  fs.writeFileSync('tmp/ci-status.json', JSON.stringify(status) + '\n');
  console.log(`CI: ${status.conclusion} · red=${status.red} · ${status.runUrl}`);
} catch (e) {
  console.error('не удалось прочитать статус CI: ' + (e && e.message ? e.message : String(e)));
  process.exit(4);
}
