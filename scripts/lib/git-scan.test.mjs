import { test } from 'vitest';
import assert from 'node:assert/strict';

import { scanCommits } from '../../dsh-orchestrator/lib/guard/lib/git-scan.mjs';

const fakeRun = (map) => (cmd) => {
  for (const [key, value] of Object.entries(map)) if (cmd.includes(key)) return value;
  return '';
};

test('суммирует файлы и строки по коммитам карточки', () => {
  const run = fakeRun({
    'git log': 'aaa\nbbb\n',
    'git show --shortstat --format= aaa': ' 3 files changed, 40 insertions(+), 5 deletions(-)',
    'git show --shortstat --format= bbb': ' 2 files changed, 10 insertions(+)',
  });
  assert.deepEqual(scanCommits(run, 'k1'), { commits: 2, files: 5, lines: 55 });
});

test('коммитов нет - нули', () => {
  assert.deepEqual(scanCommits(fakeRun({}), 'k9'), { commits: 0, files: 0, lines: 0 });
});

test('удаления тоже считаются', () => {
  const run = fakeRun({
    'git log': 'ccc',
    'git show --shortstat --format= ccc': ' 1 file changed, 2 deletions(-)',
  });
  assert.deepEqual(scanCommits(run, 'k1'), { commits: 1, files: 1, lines: 2 });
});
