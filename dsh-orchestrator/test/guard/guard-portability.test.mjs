import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'lib', 'guard', 'cli.mjs');
let dir = null;
afterEach(() => {
  if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe('переносимость guard', () => {
  it('проект без scripts/ - guard стартует и отдаёт JSON', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-portable-'));
    execFileSync('git', ['init', '-q'], { cwd: dir });
    execFileSync('git', ['config', 'user.email', 't@t'], { cwd: dir });
    execFileSync('git', ['config', 'user.name', 't'], { cwd: dir });
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| дата | карточка |\n|---|---|\n');
    fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), '');
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), '');
    assert.equal(fs.existsSync(path.join(dir, 'scripts')), false);

    const out = execFileSync(process.execPath, [CLI, '--json'], { cwd: dir, encoding: 'utf8', timeout: 60000 });
    const verdict = JSON.parse(out.trim().split('\n').at(-1));
    assert.equal(typeof verdict.ci, 'boolean');
    assert.ok(Array.isArray(verdict.problems));
    assert.ok(Array.isArray(verdict.ok));
    // k6023: изоляция продукта не молчит - пропущенные продуктовые проверки названы.
    assert.ok(verdict.notes.some((n) => /продукт не настроен/.test(n)), 'изоляция продукта названа в notes');
  });
});
