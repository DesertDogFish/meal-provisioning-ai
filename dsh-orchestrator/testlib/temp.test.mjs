// k5921: тесты учёта временных каталогов (testlib/temp.mjs).
// Проверяем: tempDir и mkdtemp* в os.tmpdir() уходят в project-local tmp/test-tmp,
// каждый каталог учтён (перезапись переменной dir не теряет прежние), cleanupAll
// удаляет всё, а процесс с preload --import чистит за собой на exit/ошибке/SIGINT.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  cleanupAll,
  installTempTracking,
  pendingTempDirs,
  tempDir,
  tempRoot,
} from './temp.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// k5981: корень пакета, как в temp.mjs (тесты бандла не выходят в продуктовый репозиторий).
const PROJECT_ROOT = path.resolve(HERE, '..');
const PROJECT_TEST_TMP = path.join(PROJECT_ROOT, 'tmp', 'test-tmp');
const TRACKER = pathToFileURL(path.join(HERE, 'temp-tracker.mjs')).href;

// При запуске через npm test preload уже выполнен; при прямом запуске файла включаем сами.
installTempTracking();

let seq = 0;
const uniquePrefix = (base) => `k5921-${base}-${process.pid}-${Date.now().toString(36)}-${++seq}-`;
const inProjectTestTmp = (dir) => path.resolve(dir).startsWith(PROJECT_TEST_TMP + path.sep);
const entriesInTmp = (prefix) => fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith(prefix));

function childWithPreload(prefix, tail) {
  const script = `
import { existsSync, mkdtempSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
let dir = '';
const dirs = [];
for (let i = 0; i < 3; i += 1) {
  dir = mkdtempSync(join(tmpdir(), ${JSON.stringify(prefix)}));
  dirs.push(dir);
}
writeSync(1, JSON.stringify({ dirs, exists: dirs.map((d) => existsSync(d)) }) + '\\n');
${tail}
`;
  const run = spawnSync(process.execPath, ['--import', TRACKER, '--input-type=module', '-e', script], {
    encoding: 'utf8',
    timeout: 30000,
  });
  const first = (run.stdout || '').trim().split(/\r?\n/)[0];
  return { ...run, payload: first ? JSON.parse(first) : null };
}

describe('testlib/temp: учёт и уборка временных фикстур', () => {
  afterEach(() => { cleanupAll(); });

  it('tempDir кладёт каталоги в project-local tmp/test-tmp и помнит каждый', () => {
    const one = tempDir('k5921-a-');
    const two = tempDir('k5921-b-');
    const root = tempRoot();
    assert.notEqual(one, two);
    assert.equal(fs.existsSync(one), true);
    assert.equal(fs.existsSync(two), true);
    assert.equal(inProjectTestTmp(one), true);
    assert.equal(inProjectTestTmp(two), true);
    assert.equal(path.dirname(one), root);
    assert.equal(path.dirname(two), root);
    assert.ok(pendingTempDirs().includes(one));
    assert.ok(pendingTempDirs().includes(two));

    const result = cleanupAll();
    assert.deepEqual(result.remaining, []);
    assert.equal(fs.existsSync(one), false);
    assert.equal(fs.existsSync(two), false);
    assert.equal(fs.existsSync(root), false);
    assert.deepEqual(pendingTempDirs(), []);
  });

  it('mkdtempSync в os.tmpdir() перехватывается: перезапись dir не теряет прежние каталоги', () => {
    const created = [];
    let dir = '';
    for (let i = 0; i < 3; i += 1) {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'k5921-raw-'));
      created.push(dir);
    }
    assert.equal(new Set(created).size, 3);
    for (const d of created) {
      assert.equal(fs.existsSync(d), true);
      assert.equal(inProjectTestTmp(d), true);
      assert.ok(pendingTempDirs().includes(path.resolve(d)));
    }
    assert.equal(dir, created.at(-1));
    cleanupAll();
    for (const d of created) assert.equal(fs.existsSync(d), false);
  });

  it('fs.promises.mkdtemp и callback-вариант тоже попадают в учёт', async () => {
    const promiseDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'k5921-promise-'));
    const callbackDir = await new Promise((resolve, reject) => {
      fs.mkdtemp(path.join(os.tmpdir(), 'k5921-callback-'), (error, value) => (error ? reject(error) : resolve(value)));
    });
    assert.equal(inProjectTestTmp(promiseDir), true);
    assert.equal(inProjectTestTmp(callbackDir), true);
    assert.ok(pendingTempDirs().includes(path.resolve(promiseDir)));
    assert.ok(pendingTempDirs().includes(path.resolve(callbackDir)));
    cleanupAll();
    assert.equal(fs.existsSync(promiseDir), false);
    assert.equal(fs.existsSync(callbackDir), false);
  });

  it('фикстура в tmp/test-tmp не видит внешний git-репозиторий, а свой .git находит', () => {
    const dir = tempDir('k5921-git-');
    assert.throws(
      () => execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: dir, stdio: 'ignore' }),
      'git из фикстуры не должен подниматься до worktree проекта',
    );
    execFileSync('git', ['init', '-q'], { cwd: dir, stdio: 'ignore' });
    const top = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: dir, encoding: 'utf8' }).trim();
    assert.equal(path.resolve(top), path.resolve(dir));
  });

  it('намеренный каталог в tmp/ проекта не переносится, но ставится на учёт', () => {
    const dir = fs.mkdtempSync(path.join(PROJECT_ROOT, 'tmp', 'k5921-local-'));
    // Перехват переносит только префиксы внутри os.tmpdir(): если сам проект там
    // (изолированная копия бандла прогнана из %TEMP%), каталог не отличить от системного.
    const projectInSystemTmp = path.resolve(PROJECT_ROOT).toLowerCase().startsWith(path.resolve(os.tmpdir()).toLowerCase());
    assert.equal(inProjectTestTmp(dir), projectInSystemTmp);
    assert.equal(dir.startsWith(path.join(PROJECT_ROOT, 'tmp') + path.sep), true);
    assert.ok(pendingTempDirs().includes(path.resolve(dir)));
    cleanupAll();
    assert.equal(fs.existsSync(dir), false);
  });

  it('процесс с preload --import: после exit ни каталогов, ни новых папок в os.tmpdir()', () => {
    const prefix = uniquePrefix('exit');
    const beforeTmp = entriesInTmp(prefix).length;
    const r = childWithPreload(prefix, '');
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.payload, 'дочерний процесс должен напечатать созданные каталоги');
    assert.equal(r.payload.dirs.length, 3);
    assert.deepEqual(r.payload.exists, [true, true, true]);
    const root = path.dirname(r.payload.dirs[0]);
    for (const d of r.payload.dirs) {
      assert.equal(path.dirname(d), root);
      assert.equal(inProjectTestTmp(d), true);
      assert.equal(fs.existsSync(d), false);
    }
    assert.equal(fs.existsSync(root), false);
    assert.equal(entriesInTmp(prefix).length, beforeTmp);
  });

  it('процесс с preload падает исключением — каталоги всё равно убраны', () => {
    const prefix = uniquePrefix('throw');
    const r = childWithPreload(prefix, "throw new Error('k5921: падение теста');");
    assert.notEqual(r.status, 0);
    assert.ok(r.payload);
    for (const d of r.payload.dirs) {
      assert.equal(inProjectTestTmp(d), true);
      assert.equal(fs.existsSync(d), false);
    }
    assert.equal(fs.existsSync(path.dirname(r.payload.dirs[0])), false);
    assert.equal(entriesInTmp(prefix).length, 0);
  });

  it('процесс с preload получает SIGINT — уборка срабатывает до выхода', () => {
    const prefix = uniquePrefix('sigint');
    const r = childWithPreload(prefix, "setTimeout(() => process.emit('SIGINT', 'SIGINT'), 10);");
    assert.equal(r.status, 130, r.stderr);
    assert.ok(r.payload);
    for (const d of r.payload.dirs) {
      assert.equal(inProjectTestTmp(d), true);
      assert.equal(fs.existsSync(d), false);
    }
    assert.equal(fs.existsSync(path.dirname(r.payload.dirs[0])), false);
    assert.equal(entriesInTmp(prefix).length, 0);
  });
});
