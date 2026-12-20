#!/usr/bin/env node
/**
 * k4328: полный прогон тестов затронутой стороны для approve.
 *
 *   node scripts/review-tests.mjs --card k4328 --commit <sha> [--from <worktree>] [--out <json>]
 *                                 [--only <сторона из product.testCommands>] [--timeout-min 20] [--keep]
 *
 * Почему writable worktree: read-only снимок ревью запечатан (review-readonly.mjs) - тесты
 * туда не пишут ни coverage, ни target, ни кеши. Раннер делает отдельный НЕзапечатанный
 * worktree ровно на ревьюируемом коммите, линкует node_modules и .env, гоняет:
 *   стороны и команды → product.testCommands (префиксы путей, команда, каталог, парсер)
 * и пишет evidence JSON (его проверяет review-record перед approve).
 * Таймаут - явный отказ (timedOut: true, ok: false), а не «молча зелено».
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { productTestCommands } from '../runtime-paths.mjs';
import { loadEnvFile } from '../process/env-file.mjs';
import {
  changedFilesOf, EVIDENCE_VERSION, parseMavenSummary, parseVitestSummary, sidesForPaths, testCommandSides,
} from '../process/review-tests.mjs';

const isWindows = () => process.platform === 'win32';

function argOf(argv, name, fallback = '') {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
}

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function writeEvidence(file, evidence) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(evidence, null, 2) + '\n', 'utf8');
}

/** node_modules из исходного дерева: junction на Windows, symlink на POSIX (как review-checkout). */
function linkNodeModules(source, dir) {
  const src = path.join(source, 'node_modules');
  const dst = path.join(dir, 'node_modules');
  if (!fs.existsSync(src) || fs.existsSync(dst)) return;
  try {
    fs.symlinkSync(src, dst, isWindows() ? 'junction' : 'dir');
  } catch (e) {
    console.error('review-tests: node_modules не слинкован: ' + e.message);
  }
}

function copyEnv(source, dir) {
  const src = path.join(source, '.env');
  const dst = path.join(dir, '.env');
  if (!fs.existsSync(src) || fs.existsSync(dst)) return;
  try {
    fs.copyFileSync(src, dst);
  } catch (e) {
    console.error('review-tests: .env не скопирован: ' + e.message);
  }
}

/**
 * Один набор: команда стороны из product.testCommands, вывод парсится в числа.
 * Команда - строка проекта (npm.cmd на Windows, mvn, ...), поэтому запускается через shell;
 * это настройка владельца, а не ввод пользователя (DEP0190, тот же приём, что ci-local.mjs).
 */
export function runSuite({ entry, cwd, timeoutMs = 20 * 60 * 1000 } = {}) {
  const command = String(entry?.command ?? '').trim();
  if (!command) throw new TypeError('runSuite.entry.command: команда тестов обязательна');
  const runCwd = entry.cwd ? path.resolve(cwd, String(entry.cwd)) : cwd;
  if (entry.envFile) {
    try { loadEnvFile(path.resolve(runCwd, String(entry.envFile))); } catch (e) { console.error('review-tests: env не прочитан: ' + e.message); }
  }
  const started = Date.now();
  // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true, javascript.lang.security.detect-child-process.detect-child-process -- команда из настроек проекта (product.testCommands), не ввод пользователя
  const res = spawnSync(command, { cwd: runCwd, shell: true, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, env: { ...process.env } });
  const elapsed = Date.now() - started;
  const output = String(res.stdout ?? '') + String(res.stderr ?? '');
  const timedOut = Boolean(res.error && res.error.code === 'ETIMEDOUT') || (Boolean(res.signal) && elapsed >= timeoutMs - 2000);
  const parsed = entry.parser === 'maven' ? parseMavenSummary(output) : entry.parser === 'vitest' ? parseVitestSummary(output) : null;
  return {
    side: String(entry.side),
    command,
    exitCode: Number.isInteger(res.status) ? res.status : 1,
    timedOut,
    durationSec: Math.round(elapsed / 100) / 10,
    testFiles: parsed?.testFiles ?? null,
    tests: parsed?.tests ?? 0,
    passed: parsed?.passed ?? 0,
    failed: parsed?.failed ?? 0,
    skipped: parsed?.skipped ?? 0,
  };
}

export function main(argv = process.argv.slice(2)) {
  const card = argOf(argv, 'card');
  const commitArg = argOf(argv, 'commit');
  const from = path.resolve(argOf(argv, 'from', process.cwd()));
  const only = argOf(argv, 'only');
  const timeoutMin = Number(argOf(argv, 'timeout-min', '20'));
  const keep = argv.includes('--keep');
  if (!card || !commitArg) {
    console.error('нужно --card <id> и --commit <sha>');
    return 2;
  }
  const commands = productTestCommands();
  const knownSides = testCommandSides(commands);
  const bySide = new Map(commands.map((entry) => [String(entry.side), entry]));
  if (only && !bySide.has(only)) {
    console.error('--only: одна из настроенных сторон (' + (knownSides.join(', ') || 'product.testCommands пуст') + ')');
    return 2;
  }
  if (!Number.isFinite(timeoutMin) || timeoutMin <= 0) {
    console.error('--timeout-min: положительное число');
    return 2;
  }
  let commit;
  try {
    commit = git(from, ['rev-parse', '--verify', commitArg + '^{commit}']);
  } catch {
    console.error('review-tests: коммит ' + commitArg + ' не найден в ' + from);
    return 2;
  }
  const changed = changedFilesOf(commit, { from });
  if (changed == null) {
    console.error('review-tests: не удалось прочитать файлы коммита ' + commit.slice(0, 10));
    return 2;
  }
  const sides = only ? [only] : sidesForPaths(changed, { testCommands: commands });
  const out = path.resolve(argOf(argv, 'out', path.join('tmp', 'review-tests-' + card + '-' + commit.slice(0, 7) + '.json')));
  const evidence = {
    version: EVIDENCE_VERSION, card, commit, at: new Date().toISOString(),
    source: from.split(path.sep).join('/'), sides, runs: [], ok: true,
  };
  if (!sides.length) {
    writeEvidence(out, evidence);
    console.log('review-tests: коммит ' + commit.slice(0, 10) + ' не трогает пути сторон (' + (knownSides.join(', ') || 'product.testCommands не задан') + '; ' + changed.length + ' файлов) - полный прогон не нужен');
    console.log('evidence: ' + out);
    return 0;
  }
  const dir = path.join(path.dirname(from), 'wt-review-tests-' + card + '-' + commit.slice(0, 7));
  try {
    if (fs.existsSync(dir)) git(from, ['worktree', 'remove', '--force', dir]);
  } catch { /* старый каталог уберём ниже ошибкой worktree add */ }
  try {
    git(from, ['worktree', 'add', '--detach', dir, commit]);
    linkNodeModules(from, dir);
    copyEnv(from, dir);
    for (const side of sides) {
      const entry = bySide.get(side);
      console.log('review-tests: ' + side + ' в ' + dir + ' (таймаут ' + timeoutMin + ' мин)');
      const run = runSuite({ entry, cwd: dir, timeoutMs: timeoutMin * 60000 });
      evidence.runs.push(run);
      console.log('review-tests: ' + side + ' exit ' + run.exitCode + (run.timedOut ? ' (таймаут)' : '') +
        ' · tests ' + run.tests + ' · passed ' + run.passed + ' · failed ' + run.failed + ' · ' + run.durationSec + ' с');
    }
  } catch (e) {
    console.error('review-tests: прогон не выполнен: ' + (e && e.message ? e.message : String(e)));
    evidence.ok = false;
    writeEvidence(out, evidence);
    return 1;
  } finally {
    if (!keep) {
      try {
        git(from, ['worktree', 'remove', '--force', dir]);
      } catch (e) {
        console.error('review-tests: worktree не удалён (' + dir + '): ' + e.message);
      }
    }
  }
  evidence.ok = evidence.runs.length > 0 && evidence.runs.every((r) => r.exitCode === 0 && r.failed === 0 && r.tests > 0 && !r.timedOut);
  writeEvidence(out, evidence);
  console.log('evidence: ' + out + ' · ok=' + evidence.ok);
  return evidence.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main());
}
