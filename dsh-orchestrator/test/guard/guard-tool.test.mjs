import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import { GuardToolError, createGuardTools } from '../../lib/tools/guard.mjs';

const VERDICT = {
  exitCode: 1,
  problems: [
    { rule: 'доска', section: 'board', text: 'board problem', fix: 'fix board' },
    { rule: 'пуш', section: 'delivery', text: 'push problem', fix: 'fix push' },
  ],
  ok: ['ok line'],
  notes: [],
  foreign: [],
  counts: { problems: 2, foreign: 0, ok: 1, byRule: { доска: 1, пуш: 1 } },
};

describe('guard_check', () => {
  it('берёт cwd сессии и фильтрует проблемы секцией', async () => {
    const calls = [];
    const tools = createGuardTools({
      root: path.resolve('D:/fallback'),
      exec: { agent: { session: { header: { cwd: 'D:/project' } } } },
      run: (options) => { calls.push(options); return VERDICT; },
    });
    const all = await tools.guardCheck({});
    assert.equal(all.ok, false);
    assert.equal(all.problems.length, 2);
    assert.deepEqual(all.passedChecks, ['ok line']);
    assert.equal(calls[0].root, path.resolve('D:/project'));

    const board = await tools.guardCheck({ section: 'board' });
    assert.equal(board.problems.length, 1);
    assert.equal(board.problems[0].section, 'board');

    const clean = await tools.guardCheck({ section: 'agents' });
    assert.equal(clean.ok, true);
    assert.deepEqual(clean.problems, []);
  });

  it('strict и ci прокидываются в прогон', async () => {
    const calls = [];
    const tools = createGuardTools({ root: 'D:/project', run: (options) => { calls.push(options); return VERDICT; } });
    await tools.guardCheck({ strict: true, ci: true });
    assert.equal(calls[0].strict, true);
    assert.equal(calls[0].ci, true);
  });

  it('неизвестная секция - отказ GuardToolError, не throw наружу', async () => {
    const tools = createGuardTools({ root: 'D:/project', run: () => VERDICT });
    await assert.rejects(
      () => tools.guardCheck({ section: 'nope' }),
      (error) => error instanceof GuardToolError && error.code === 'INVALID_ARGUMENT',
    );
  });
});
