// k5949: CLI - отчёт обходов и отказ импортов хвоста при gates.forbidBypass=true.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { openStore } from '../../lib/store/index.mjs';

const CLI = fileURLToPath(new URL('../../bin/cli.mjs', import.meta.url));
const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

/** Мини-проект: 10 итераций ретро (маркер в markerAt) и store с ручкой. */
function project({ forbid = true, markerAt = 10 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bypass-cli-'));
  dirs.push(dir);
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  const retro = Array.from({ length: 10 }, (_, i) => [
    '## Итерация ' + (i + 1) + ' · k' + (1000 + i),
    'Снято: 2026-12-18',
    '',
    markerAt === i + 1 ? '--no-verify' : 'шли по плану',
    '',
  ].join('\n')).join('\n');
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), retro, 'utf8');
  const store = openStore({ root: dir });
  try {
    store.settings.set('gates.forbidBypass', forbid);
  } finally {
    store.close();
  }
  return dir;
}

const run = (dir, ...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: dir, encoding: 'utf8' });

describe('k5949: CLI обходов', () => {
  it('bypass --json отдаёт отчёт счётчика и его код возврата', () => {
    const result = run(project({ markerAt: 10 }), 'bypass', '--json');
    assert.equal(result.status, 1);
    const report = JSON.parse(result.stdout);
    assert.deepEqual(report.threshold.hits, [{ marker: 'no-verify', iteration: 10 }]);
  });

  it('импорт хвоста journals/theories/ci-status отказывает с штатным путём', () => {
    const dir = project({ forbid: true });
    for (const command of ['journals', 'theories', 'ci-status']) {
      const result = run(dir, command, 'import');
      assert.equal(result.status, 1, command + ': ' + result.stderr);
      assert.match(result.stderr, /обход запрещён/, command);
      assert.match(result.stderr, /Штатный путь:/, command);
    }
  });

  it('при выключенной ручке импорт не отклоняется ручкой', () => {
    const dir = project({ forbid: false });
    const result = run(dir, 'theories', 'import');
    assert.doesNotMatch(result.stderr, /обход запрещён/);
  });

  it('рендер журнала - не импорт: ручка его не трогает', () => {
    const dir = project({ forbid: true });
    const result = run(dir, 'theories', 'render');
    assert.doesNotMatch(result.stderr, /обход запрещён/);
  });
});
