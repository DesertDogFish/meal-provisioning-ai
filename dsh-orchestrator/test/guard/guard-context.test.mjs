import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { projectFs, projectPath, projectRoot, withProjectRoot } from '../../lib/guard/context.mjs';

let dir = null;
afterEach(() => {
  if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe('guard context', () => {
  it('проектные пути и fs идут от корня проекта, корень восстанавливается', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-ctx-'));
    fs.mkdirSync(path.join(dir, 'tasks'));
    fs.writeFileSync(path.join(dir, 'tasks', 'a.md'), 'x', 'utf8');
    const outside = projectRoot();
    withProjectRoot(dir, () => {
      assert.equal(projectRoot(), path.resolve(dir));
      assert.equal(projectPath('tasks/a.md'), path.join(path.resolve(dir), 'tasks', 'a.md'));
      assert.equal(projectFs.readFileSync('tasks/a.md', 'utf8'), 'x');
      assert.equal(projectFs.existsSync('tasks/a.md'), true);
    });
    assert.equal(projectRoot(), outside);
    assert.throws(() => projectFs.readFileSync('tasks/a.md'));
  });
});
