// k5979: `dsh-orchestrator --help` печатает usage в stdout и выходит с кодом 0,
// а не роняет его в stderr с exit 2 (находка аудита k5953).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.resolve(HERE, '../../bin/cli.mjs');

const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

describe('k5979: справка CLI пакета', () => {
  for (const flag of ['--help', '-h', 'help']) {
    it(`${flag}: usage в stdout, exit 0, stderr пуст`, () => {
      const result = run([flag]);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /использование: dsh-orchestrator/);
      assert.equal(result.stderr, '');
    });
  }

  it('неизвестная команда по-прежнему: usage в stderr, exit 2', () => {
    const result = run(['no-such-command']);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /использование: dsh-orchestrator/);
    assert.equal(result.stdout, '');
  });
});
