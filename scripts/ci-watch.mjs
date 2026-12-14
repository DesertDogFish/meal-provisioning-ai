#!/usr/bin/env node
/**
 * process-14.12: CI-замер для гипотез «ожидает-ci» — числами, а не «снята без замера».
 *   node scripts/ci-watch.mjs --sha <push> --hypothesis H71 [--observe]
 *   node scripts/ci-watch.mjs --fixture <check-runs.json> --hypothesis H71
 * Токен GH_TOKEN/GITHUB_TOKEN необязателен для публичного репо; репозиторий —
 * GITHUB_REPOSITORY или git remote origin. --observe дописывает наблюдение в реестр.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

/** Сводка check-runs GitHub API: passed/failed/pending и имена упавших job. */
export function summarizeCheckRuns(data) {
  const runs = Array.isArray(data?.check_runs) ? data.check_runs : [];
  const done = runs.filter((r) => r.status === 'completed');
  const passed = done.filter((r) => r.conclusion === 'success').length;
  const failed = done.filter((r) => r.conclusion === 'failure' || r.conclusion === 'timed_out' || r.conclusion === 'cancelled');
  const pending = runs.length - done.length;
  return {
    total: runs.length,
    passed,
    failed: failed.length,
    pending,
    failedNames: failed.map((r) => r.name).filter(Boolean),
  };
}

export function observationText(summary, sha) {
  const parts = [`CI ${String(sha).slice(0, 12)}: ${summary.passed}/${summary.total} passed`];
  if (summary.failed) parts.push(`failed: ${summary.failedNames.join(', ') || summary.failed}`);
  if (summary.pending) parts.push(`pending: ${summary.pending}`);
  return parts.join('; ');
}

const argv = process.argv.slice(2);
const arg = (n, d = '') => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};
const isMain = process.argv[1] && import.meta.url === new URL('file://' + process.argv[1].replace(/\\/g, '/')).href;
if (isMain) {
  const hypothesis = arg('hypothesis');
  const fixture = arg('fixture');
  const sha = arg('sha');
  if (!hypothesis || (!sha && !fixture)) {
    console.error('нужно --hypothesis H<n> и --sha <push> или --fixture <file.json>');
    process.exit(2);
  }
  let data;
  let displaySha = sha || 'fixture';
  try {
    if (fixture) {
      data = JSON.parse(fs.readFileSync(fixture, 'utf8'));
      displaySha = data?.head_sha || 'fixture';
    } else {
      let repo = arg('repo') || process.env.GITHUB_REPOSITORY || '';
      if (!repo) {
        const url = execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim();
        repo = url.match(/github\.com[/:]([^/]+\/[^/.]+)(?:\.git)?/i)?.[1] || '';
      }
      if (!repo) {
        console.error('не определён GitHub repository — задай --repo owner/repo или GITHUB_REPOSITORY');
        process.exit(3);
      }
      const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
      const res = await fetch(`https://api.github.com/repos/${repo}/commits/${sha}/check-runs`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'process-guard',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      data = await res.json();
    }
  } catch (e) {
    console.error('ci-watch не получил check-runs: ' + (e && e.message ? e.message : String(e)));
    process.exit(4);
  }
  const summary = summarizeCheckRuns(data);
  const text = observationText(summary, displaySha);
  console.log(text);
  fs.mkdirSync('tmp', { recursive: true });
  fs.writeFileSync(`tmp/ci-watch-${hypothesis}.json`, JSON.stringify({ hypothesis, sha: displaySha, summary, text, at: new Date().toISOString() }) + '\n');
  if (argv.includes('--observe')) {
    const retro = fs.existsSync('tasks/retro-log.md') ? fs.readFileSync('tasks/retro-log.md', 'utf8') : '';
    const lastIter = Math.max(0, ...[...retro.matchAll(/^## Итерация (\d+)/gm)].map((m) => Number(m[1])));
    const block = `\n- Наблюдение по ${hypothesis} (итерация ${lastIter + 1}): ${text}\n`;
    fs.appendFileSync('tasks/improvement-cycle.md', block);
    console.log('наблюдение записано в реестр');
  }
  if (summary.failed) process.exit(1);
}
