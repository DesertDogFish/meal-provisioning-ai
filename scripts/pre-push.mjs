#!/usr/bin/env node
/**
 * k4373: pre-push-гейт «не пушить при красном CI, кроме пуша с CI-фиксом».
 *
 *   git push (хук)  → stdin: <local ref> <local sha> <remote ref> <remote sha>
 *   node scripts/pre-push.mjs        ручной прогон: судит текущую ветку, если она - ветка цикла
 *
 * Правила (owner, 16.12.2026):
 *   - красный CI по отправляемому коммиту и в диапазоне нет CI-фикса → exit 1;
 *   - есть коммит с маркером «ci-red» → exit 0 (анти-дедлок: накопленное заливается с фиксом);
 *   - зелёный CI / нет статуса / статус от другого коммита → exit 0 (мягко, как guard).
 * Ветка цикла - pool.branch из scripts/process-config.json (не хардкод main).
 * Гейт вызывается из scripts/ci-local.mjs, который гоняет установленный pre-push хук.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import {
  ciFixCommits, parsePushRefs, poolBranch, poolPushRefs, prePushDecision, readCiStatus,
} from './lib/ci-status.mjs';

/** git без наследования stdin: хук не должен отдать свои refs чужому процессу. */
export function gitOutput(args, { cwd = process.cwd(), allowFail = false } = {}) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch (e) {
    if (allowFail) return null;
    throw e;
  }
}

/** Коммиты диапазона from..to как [{ sha, message }]; null - git не ответил (мягкий режим). */
export function commitsInRange(from, to, cwd = process.cwd()) {
  if (!from || !to) return null;
  const out = gitOutput(['log', '--format=%H%x1f%B%x1e', `${from}..${to}`], { cwd, allowFail: true });
  if (out == null) return null;
  return out
    .split('\x1e')
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      const [sha, ...rest] = chunk.split('\x1f');
      return { sha: sha.trim(), message: rest.join('\x1f') };
    })
    .filter((c) => c.sha);
}

/** stdin хука; пусто для TTY (ручной запуск) или закрытого stdin. */
export function readStdinRefs() {
  if (process.stdin.isTTY) return '';
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

/** Какую ветку и какой диапазон судим: refs хука или текущая ветка при ручном прогоне. */
export function resolvePushRange({ refsInput = '', branch, cwd = process.cwd(), git = gitOutput } = {}) {
  const refs = parsePushRefs(refsInput);
  if (refs.length) {
    const pushes = poolPushRefs(refs, branch);
    if (!pushes.length) return { skip: `пуш не в ветку цикла ${branch} - CI-гейт не применяется` };
    return { remoteSha: pushes[0].remoteSha, localSha: pushes[0].localSha };
  }
  const current = git(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd, allowFail: true });
  if (!current || current !== branch) {
    return { skip: `текущая ветка ${current || '?'} не ветка цикла ${branch} - CI-гейт не применяется` };
  }
  return {
    remoteSha: git(['rev-parse', '--verify', 'origin/' + branch], { cwd, allowFail: true }),
    localSha: git(['rev-parse', 'HEAD'], { cwd, allowFail: true }),
  };
}

export function main({ refsInput = readStdinRefs(), cwd = process.cwd(), statusFile } = {}) {
  const branch = poolBranch();
  const range = resolvePushRange({ refsInput, branch, cwd });
  if (range.skip) {
    console.log('pre-push: ' + range.skip);
    return 0;
  }
  const status = readCiStatus(statusFile);
  const commits = commitsInRange(range.remoteSha, range.localSha, cwd) ?? [];
  const fixes = ciFixCommits(commits);
  const decision = prePushDecision({ status, branch, remoteSha: range.remoteSha, hasCiFix: fixes.length > 0 });
  console.log('pre-push: ' + decision.reason);
  if (fixes.length) console.log('pre-push: CI-фикс в диапазоне: ' + fixes.map((c) => c.sha.slice(0, 10)).join(', '));
  return decision.block ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main());
}
