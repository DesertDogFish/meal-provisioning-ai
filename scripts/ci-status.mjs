#!/usr/bin/env node
/**
 * process-14.12 (P2): производитель machine-readable статуса CI для spawn-guard.
 *   node scripts/ci-status.mjs        записать tmp/ci-status.json
 *
 * Нет токена/сети — файл НЕ пишется, local-гейт остаётся мягким (не парализует работу).
 * Токен: GH_TOKEN или GITHUB_TOKEN (process env или .env); репозиторий: GITHUB_REPOSITORY или git remote origin.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { ciRunsUrl, poolBranch } from './lib/ci-status.mjs';
import { loadEnvFile } from './lib/env-file.mjs';

try {
  loadEnvFile();
} catch (e) {
  console.error('не удалось прочитать .env: ' + (e && e.message ? e.message : String(e)));
}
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
// k4373: ветка цикла - pool.branch из process-config.json, не хардкод main.
const branch = poolBranch();
try {
  const res = await fetch(ciRunsUrl(repo, branch), {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'process-guard' },
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json();
  // Только workflow «CI»: раньше брался новейший прогон любого workflow — зелёный
  // Docker Stack Smoke маскировал красный CI (14.12.2026). Предпочитаем завершённый.
  const all = data.workflow_runs || [];
  // Только push-прогоны ветки: PR-прогоны делят head_sha с пушем и красили гейт
  // заголовком PR («Dev»), а не кодом (18.12.2026, PR #88).
  const ciRuns = all.filter((r) => r.name === 'CI' && r.event === 'push');
  const run = ciRuns.find((r) => r.status === 'completed') || ciRuns[0] || all[0];
  if (!run) throw new Error('нет запусков workflow');
  let jobs = [];
  try {
    const jr = await fetch(`https://api.github.com/repos/${repo}/actions/runs/${run.id}/jobs?per_page=50`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'process-guard' },
    });
    if (jr.ok) {
      const jj = await jr.json();
      jobs = (jj.jobs || []).filter((x) => x.conclusion === 'failure').map((x) => x.name);
    }
  } catch { /* job'ы не получили — список останется пустым, sha всё равно пишется */ }
  const status = {
    red: run.conclusion === 'failure' || run.conclusion === 'timed_out',
    conclusion: run.conclusion || run.status,
    jobs,
    sha: run.head_sha || '',
    workflow: run.name || '',
    at: new Date().toISOString(),
    runUrl: run.html_url,
  };
  fs.mkdirSync('tmp', { recursive: true });
  fs.writeFileSync('tmp/ci-status.json', JSON.stringify(status) + '\n');
  console.log(`CI (${branch}): ${status.conclusion} · red=${status.red} · ${status.runUrl}`);
} catch (e) {
  console.error('не удалось прочитать статус CI: ' + (e && e.message ? e.message : String(e)));
  process.exit(4);
}
