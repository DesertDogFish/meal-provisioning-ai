// k6025: поведенческая изоляция CLI бандла при product.scriptsDir='' - продуктовые
// скрипты не запускаются, guard работает, код возврата честный (зелёный/красный).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { UPDATED_PREFIX, contentHash, markerWithHash } from '../../lib/dashboard-sections.mjs';
import { runGuard } from '../../lib/guard/run.mjs';
import { openStore } from '../../lib/store/index.mjs';

const CLI = fileURLToPath(new URL('../../bin/cli.mjs', import.meta.url));
const TRAPS = ['trap-check', 'check-coverage-include'];
const dirs = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function writeFile(dir, rel, body) {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body, 'utf8');
}

/** Продуктовый скрипт-ловушка: падает и оставляет след, если CLI его всё-таки вызвал. */
function writeTrap(dir, name) {
  const body = [
    'import fs from "node:fs";',
    'fs.writeFileSync(new URL("./' + name + '.invoked", import.meta.url), "invoked\\n");',
    'process.exit(1);',
    '',
  ].join('\n');
  writeFile(dir, path.join('scripts', name + '.mjs'), body);
}

function invokedMarkers(dir) {
  return fs.readdirSync(path.join(dir, 'scripts')).filter((name) => name.endsWith('.invoked')).sort();
}

/** Валидный docs/dashboard.md, чтобы чистый guard не упирался в dashboard-missing. */
function writeDashboard(dir) {
  const dashBody = '\n# Дашборд\n\nпустой проектный дашборд\n';
  const dashDate = UPDATED_PREFIX + new Date().toISOString().slice(0, 10) + '\n';
  const draft = markerWithHash('') + '\n' + dashDate + dashBody;
  writeFile(dir, 'docs/dashboard.md', markerWithHash(contentHash(draft)) + '\n' + dashDate + dashBody);
}

/**
 * Мини-проект: base -> продуктовый коммит src/a.ts, store с product.* и скрипты-ловушки.
 * scriptsDir - единственное, что отличает изолированный прогон от контрольного.
 */
function createProject({ scriptsDir, prePush, coverageInclude }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'k6025-cli-'));
  dirs.push(dir);
  writeFile(dir, '.gitignore', '.dsh/\n');
  writeFile(dir, 'vitest.config.ts', 'export default {};\n');
  writeDashboard(dir);
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.email', 't@t');
  git(dir, 'config', 'user.name', 't');
  git(dir, 'config', 'commit.gpgsign', 'false');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'chore: base');
  const baseSha = git(dir, 'rev-parse', 'HEAD');
  writeFile(dir, 'src/a.ts', 'export const a = 1;\n');
  git(dir, 'add', 'src/a.ts');
  git(dir, 'commit', '-q', '-m', 'feat(k6025): product source');
  const head = git(dir, 'rev-parse', 'HEAD');
  const store = openStore({ root: dir });
  try {
    store.settings.set('product.scriptsDir', scriptsDir);
    store.settings.set('product.prePush', prePush);
    store.settings.set('product.sourcePrefixes', ['src/']);
    store.settings.set('product.coverageInclude', coverageInclude);
  } finally {
    store.close();
  }
  for (const name of TRAPS) writeTrap(dir, name);
  return { dir, head, baseSha };
}

/** stdin git pre-push: пуш ветки main с продуктовым изменением src/a.ts. */
function pushRefs({ head, baseSha }) {
  return 'refs/heads/main ' + head + ' refs/heads/main ' + baseSha + '\n';
}

function prePush(project) {
  return spawnSync(process.execPath, [CLI, 'hook', 'pre-push'], {
    cwd: project.dir, input: pushRefs(project), encoding: 'utf8', timeout: 60000,
  });
}

function guard(project) {
  return runGuard({ root: project.dir, strict: true, ci: true, write: () => {} });
}

function commitFile(dir, rel, body, message) {
  writeFile(dir, rel, body);
  git(dir, 'add', rel);
  git(dir, 'commit', '-q', '-m', message);
  return git(dir, 'rev-parse', 'HEAD');
}

describe("k6025: изоляция CLI при product.scriptsDir=''", () => {
  it('pre-push: продуктовые проверки пропущены, чистый guard возвращает 0', () => {
    const project = createProject({ scriptsDir: '', prePush: ['trap-check'], coverageInclude: ['vitest.config.ts'] });
    const result = prePush(project);
    assert.equal(result.error, undefined);
    assert.equal(result.signal, null);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /Всё в порядке/);
    assert.doesNotMatch(result.stdout, /диапазон только процессный/);
    assert.deepEqual(invokedMarkers(project.dir), []);
  });

  it('pre-push: красный guard не маскируется пустым scriptsDir и возвращает 1', () => {
    const project = createProject({ scriptsDir: '', prePush: ['trap-check'], coverageInclude: ['vitest.config.ts'] });
    const head = commitFile(project.dir, 'src/bom.ts', '\ufeffexport const bom = 1;\n', 'feat(k6025): bom');
    const result = prePush({ ...project, head });
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /UTF-8 BOM/);
    assert.match(result.stdout, /Правило: дерево/);
    assert.deepEqual(invokedMarkers(project.dir), []);
    assert.equal(guard({ ...project, head }).exitCode, result.status);
  });

  it('guard: при пустом scriptsDir продуктовый coverage-include не запускается', () => {
    const project = createProject({ scriptsDir: '', prePush: ['trap-check'], coverageInclude: ['vitest.config.ts'] });
    const result = guard(project);
    assert.equal(result.exitCode, 0, JSON.stringify(result.problems));
    assert.deepEqual(result.problems, []);
    assert.deepEqual(invokedMarkers(project.dir), []);
  });

  it('контроль: с настроенным scriptsDir те же ловушки срабатывают', () => {
    const forGuard = createProject({ scriptsDir: 'scripts', prePush: ['trap-check'], coverageInclude: ['vitest.config.ts'] });
    const guardResult = guard(forGuard);
    assert.equal(guardResult.exitCode, 1);
    assert.ok(guardResult.problems.some((problem) => problem.rule === 'coverage-include'));
    assert.deepEqual(invokedMarkers(forGuard.dir), ['check-coverage-include.invoked']);

    const forPush = createProject({ scriptsDir: 'scripts', prePush: ['trap-check'], coverageInclude: [] });
    const pushResult = prePush(forPush);
    assert.equal(pushResult.status, 1, pushResult.stdout + pushResult.stderr);
    assert.match(pushResult.stderr, /pre-push: продуктовая проверка trap-check красная/);
    assert.deepEqual(invokedMarkers(forPush.dir), ['trap-check.invoked']);
  });
});
