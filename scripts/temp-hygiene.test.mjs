// k5921: регрессия для vitest-сюиты scripts/: setup-файл перехватывает mkdtemp*
// и ведёт временные фикстуры в project-local tmp/test-tmp; дочерние процессы с
// preload --import убирают за собой на exit/исключении/SIGINT, не оставляя папок в %TEMP%.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

import { pendingTempDirs, tempDir, tempRoot } from '../dsh-orchestrator/testlib/temp.mjs';

const ROOT = process.cwd();
const PROJECT_TEST_TMP = path.join(ROOT, 'tmp', 'test-tmp');
const TRACKER = pathToFileURL(path.join(ROOT, 'dsh-orchestrator', 'testlib', 'temp-tracker.mjs')).href;

let seq = 0;
const uniquePrefix = (base) => `k5921-${base}-${process.pid}-${Date.now().toString(36)}-${++seq}-`;
const inProjectTestTmp = (dir) => path.resolve(dir).startsWith(PROJECT_TEST_TMP + path.sep);
const entriesInTmp = (prefix) => readdirSync(os.tmpdir()).filter((name) => name.startsWith(prefix));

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

describe('k5921: временные фикстуры scripts/ не копятся в %TEMP%', () => {
  it('setup vitest перехватывает именованный mkdtempSync и tempDir', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'k5921-vitest-'));
    const helper = tempDir('k5921-helper-');
    const root = tempRoot();
    expect(inProjectTestTmp(dir)).toBe(true);
    expect(inProjectTestTmp(helper)).toBe(true);
    expect(existsSync(dir)).toBe(true);
    expect(existsSync(helper)).toBe(true);
    expect(path.dirname(dir)).toBe(root);
    expect(path.dirname(helper)).toBe(root);
    expect(pendingTempDirs()).toContain(path.resolve(dir));
    expect(pendingTempDirs()).toContain(path.resolve(helper));
  });

  it('дочерний процесс с preload: после exit каталогов и новых папок в os.tmpdir() нет', () => {
    const prefix = uniquePrefix('exit');
    const before = entriesInTmp(prefix).length;
    const r = childWithPreload(prefix, '');
    expect(r.status).toBe(0);
    expect(r.payload).not.toBeNull();
    expect(r.payload.dirs.length).toBe(3);
    expect(r.payload.exists).toEqual([true, true, true]);
    for (const d of r.payload.dirs) {
      expect(inProjectTestTmp(d)).toBe(true);
      expect(existsSync(d)).toBe(false);
    }
    expect(existsSync(path.dirname(r.payload.dirs[0]))).toBe(false);
    expect(entriesInTmp(prefix).length).toBe(before);
  });

  it('дочерний процесс с preload: исключение всё равно убирает каталоги', () => {
    const prefix = uniquePrefix('throw');
    const r = childWithPreload(prefix, "throw new Error('k5921: падение теста');");
    expect(r.status).not.toBe(0);
    expect(r.payload).not.toBeNull();
    for (const d of r.payload.dirs) {
      expect(existsSync(d)).toBe(false);
    }
    expect(entriesInTmp(prefix).length).toBe(0);
  });

  it('дочерний процесс с preload: SIGINT убирает каталоги до выхода', () => {
    const prefix = uniquePrefix('sigint');
    const r = childWithPreload(prefix, "setTimeout(() => process.emit('SIGINT', 'SIGINT'), 10);");
    expect(r.status).toBe(130);
    expect(r.payload).not.toBeNull();
    for (const d of r.payload.dirs) {
      expect(existsSync(d)).toBe(false);
    }
    expect(entriesInTmp(prefix).length).toBe(0);
  });
});
