// k5882: guard из worktree обязан читать store главного checkout - иначе открытый
// замер спавна не виден и живой старт красится в «In Progress без открытого замера».
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { after, test } from 'node:test';

import { readMeasurementStates } from './measurement-pauses.mjs';
import { withProjectRoot } from '../context.mjs';
import { openStore } from '../../store/index.mjs';
import { tempDir } from '../../../testlib/temp.mjs';
import { initRepo } from '../../../testlib/repo-fixture.mjs';

const dirs = [];
const mk = (prefix) => {
  const dir = tempDir(prefix);
  dirs.push(dir);
  return dir;
};
after(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
});

test('worktree: открытый замер store главного checkout виден guard', () => {
  const parent = mk('measure-pauses-');
  const main = path.join(parent, 'main');
  const wt = path.join(parent, 'wt');
  fs.mkdirSync(main, { recursive: true });
  fs.writeFileSync(path.join(main, 'README.md'), '# fixture\n');
  initRepo(main);
  execFileSync('git', ['worktree', 'add', '-q', wt, '-b', 'slice'], { cwd: main, stdio: 'ignore' });

  const store = openStore({ root: main });
  try {
    store.columns.save({ id: 'in_progress', title: 'In Progress', position: 1 });
    store.cards.create({ id: 'k1', columnId: 'in_progress', title: 'Поток' });
    store.measurements.add({
      cardId: 'k1', agent: 'coder-test', model: 'sub/test', startTs: new Date().toISOString(), estimateMin: 30, complexity: 2,
    });
  } finally {
    store.close();
  }

  const states = withProjectRoot(wt, () => readMeasurementStates());
  assert.equal(states.open, 1, 'замер из главного checkout не прочитан');
  assert.equal(states.openByAgent.get('coder-test')?.cardId, 'k1');
  assert.ok(states.activeAgents.has('coder-test'));
  assert.deepEqual([...states.openCards], ['k1']);
});
