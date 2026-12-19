#!/usr/bin/env node
/**
 * process-14.12 (P2): производитель machine-readable статуса CI.
 *   node scripts/ci-status.mjs [--out <файл>]
 *
 * Статус живёт в store (k5843): ветка цикла - ключ, поэтому все worktree видят одно
 * состояние, а tmp-файл не нужен. --out - явный экспорт файла для внешних инструментов,
 * не источник правды.
 * Нет токена/сети - статус НЕ пишется, local-гейт остаётся мягким (не парализует работу).
 * Токен: GH_TOKEN или GITHUB_TOKEN (process env или .env); репозиторий: GITHUB_REPOSITORY или git remote origin.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ciRunsUrl, poolBranch, writeCiStatus } from '../process/ci-status.mjs';
import { loadEnvFile } from '../process/env-file.mjs';

/** Статус прогона GitHub Actions в форме гейтов: только поля, которые они читают. */
export function ciStatusFromRun(run, jobs = [], { branch = '', at = new Date().toISOString() } = {}) {
  return {
    branch,
    red: run.conclusion === 'failure' || run.conclusion === 'timed_out',
    conclusion: run.conclusion || run.status || '',
    jobs: Array.isArray(jobs) ? jobs : [],
    sha: run.head_sha || '',
    runUrl: run.html_url || '',
    at,
  };
}

/**
 * Прочитать статус CI с GitHub API. Только workflow «CI» и push-прогоны ветки:
 * новейший прогон любого workflow маскировал красный CI, а PR-прогоны делят head_sha
 * с пушем и красили гейт заголовком PR (18.12.2026, PR #88).
 */
export async function fetchCiStatus({ repo, branch, token, fetchImpl = fetch, now = () => new Date().toISOString() }) {
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'process-guard' };
  const res = await fetchImpl(ciRunsUrl(repo, branch), { headers });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json();
  const all = data.workflow_runs || [];
  const ciRuns = all.filter((r) => r.name === 'CI' && r.event === 'push');
  const run = ciRuns.find((r) => r.status === 'completed') || ciRuns[0] || all[0];
  if (!run) throw new Error('нет запусков workflow');
  let jobs = [];
  try {
    const jr = await fetchImpl(`https://api.github.com/repos/${repo}/actions/runs/${run.id}/jobs?per_page=50`, { headers });
    if (jr.ok) {
      const jj = await jr.json();
      jobs = (jj.jobs || []).filter((x) => x.conclusion === 'failure').map((x) => x.name);
    }
  } catch { /* job'ы не получили - список останется пустым, sha всё равно пишется */ }
  return { status: ciStatusFromRun(run, jobs, { branch, at: now() }), run };
}

/** Записать статус в store и, если просили, экспортировать файл. Возвращает код выхода. */
export async function main(argv = process.argv.slice(2), { fetchImpl = fetch, cwd = process.cwd(), storeFile } = {}) {
  try {
    loadEnvFile();
  } catch (e) {
    console.error('не удалось прочитать .env: ' + (e && e.message ? e.message : String(e)));
  }
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) {
    console.error('нет GH_TOKEN/GITHUB_TOKEN — статус CI не записан (локальный гейт остаётся мягким)');
    return 2;
  }
  let repo = process.env.GITHUB_REPOSITORY || '';
  if (!repo) {
    try {
      const url = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd, encoding: 'utf8' }).trim();
      const m = url.match(/github\.com[/:]([^/]+\/[^/.]+)(?:\.git)?/i);
      if (m) repo = m[1];
    } catch { /* нет remote */ }
  }
  if (!repo) {
    console.error('не определён GitHub repository — задай GITHUB_REPOSITORY=owner/repo');
    return 3;
  }
  // k4373: ветка цикла - pool.branch из process-config.json, не хардкод main.
  const branch = poolBranch();
  try {
    const { status, run } = await fetchCiStatus({ repo, branch, token, fetchImpl });
    // Без storeFile путь - store главного checkout: из worktree не появляется вторая база.
    writeCiStatus(status, storeFile ? { storeFile } : {});
    const outIndex = argv.indexOf('--out');
    const out = outIndex >= 0 ? argv[outIndex + 1] : '';
    if (out) {
      fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
      fs.writeFileSync(out, JSON.stringify(status) + '\n');
    }
    console.log(`CI (${branch}): ${status.conclusion} · red=${status.red} · ${run.html_url}`);
    return 0;
  } catch (e) {
    console.error('не удалось прочитать статус CI: ' + (e && e.message ? e.message : String(e)));
    return 4;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main();
}
