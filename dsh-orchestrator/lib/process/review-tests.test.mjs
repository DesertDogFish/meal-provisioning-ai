// k5980: стороны продукта и их команды - настройка product.testCommands, а не литералы src/backend.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { evidenceProblems, sidesForPaths, testCommandSides } from './review-tests.mjs';

const COMMANDS = [
  { side: 'web', prefixes: ['src/'], command: 'npm run test', parser: 'vitest' },
  { side: 'api', prefixes: ['backend/'], command: 'mvn -B test', parser: 'maven' },
];

describe('review-tests: стороны из product.testCommands', () => {
  it('стороны идут из настройки, дубли и пустые имена отбрасываются', () => {
    assert.deepEqual(testCommandSides(COMMANDS), ['web', 'api']);
    assert.deepEqual(testCommandSides([{ side: 'web' }, { side: 'web' }, { side: '  ' }, {}]), ['web']);
    assert.deepEqual(testCommandSides([]), []);
  });

  it('пути коммита распределяются по префиксам настроенных сторон', () => {
    assert.deepEqual(sidesForPaths(['src/app.ts'], { testCommands: COMMANDS }), ['web']);
    assert.deepEqual(sidesForPaths(['backend\\App.java'], { testCommands: COMMANDS }), ['api']);
    assert.deepEqual(sidesForPaths(['src/app.ts', 'backend/App.java'], { testCommands: COMMANDS }), ['web', 'api']);
  });

  it('пустой набор команд: сторон нет, прогонять нечего', () => {
    assert.deepEqual(sidesForPaths(['src/app.ts', 'backend/App.java'], { testCommands: [] }), []);
  });

  it('сторона без prefixes не матчит ничего: путь не угадывается', () => {
    assert.deepEqual(sidesForPaths(['src/app.ts'], { testCommands: [{ side: 'web', prefixes: [], command: 'npm test', parser: 'vitest' }] }), []);
  });

  it('evidence: сторона прогона обязана быть объявлена в sides', () => {
    const base = { version: 1, card: 'k1', commit: 'abcdef1234567', at: '2026-12-20T00:00:00Z', source: 'D:/wt', sides: ['web'], ok: true };
    const run = { side: 'web', command: 'npm test', exitCode: 0, timedOut: false, durationSec: 1, testFiles: 1, tests: 2, passed: 2, failed: 0, skipped: 0 };
    assert.deepEqual(evidenceProblems({ evidence: { ...base, runs: [run] }, card: 'k1', commit: 'abcdef1234567' }), []);
    const unknown = evidenceProblems({ evidence: { ...base, runs: [{ ...run, side: 'api' }] }, card: 'k1', commit: 'abcdef1234567' });
    assert.ok(unknown.some((p) => /side api нет в sides/.test(p)), unknown.join('; '));
  });
});
