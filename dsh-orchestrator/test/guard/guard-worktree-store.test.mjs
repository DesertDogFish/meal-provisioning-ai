// k5965: guard из worktree обязан читать общий store ГЛАВНОГО checkout, а не свою копию.
// Раньше часть проверок открывала .dsh/orchestrator.db от корня worktree: store там нет,
// проверки молча пропускались, а «In Progress без открытого замера» ложно блокировала коммит.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { after, test } from 'node:test';

import { mainProjectRoot, withProjectRoot } from '../../lib/guard/context.mjs';
import { runGuard } from '../../lib/guard/run.mjs';
import { openStore } from '../../lib/store/index.mjs';
import { tempDir } from '../../testlib/temp.mjs';
import { initRepo } from '../../testlib/repo-fixture.mjs';

const dirs = [];
after(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

/**
 * Главный checkout с доской k1 в In Progress и linked worktree кодера.
 * measurement: 'open' - открытый замер в главном store, 'closed' - закрытый,
 * 'absent' - замера нет.
 */
function worktreeProject({ measurement = 'open' } = {}) {
  const parent = tempDir('guard-worktree-store-');
  dirs.push(parent);
  const main = path.join(parent, 'main');
  const wt = path.join(parent, 'wt');
  fs.mkdirSync(path.join(main, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(main, 'README.md'), '# fixture\n');
  // Журнал замеров существует: без него guard пропускает секцию живых агентов целиком.
  fs.writeFileSync(path.join(main, 'tasks', 'metrics-raw.jsonl'), '');
  initRepo(main);
  execFileSync('git', ['worktree', 'add', '-q', wt, '-b', 'slice'], { cwd: main, stdio: 'ignore' });

  const store = openStore({ root: main });
  try {
    store.settings.set('migration.complete', true);
    store.columns.save({ id: 'in_progress', title: 'In Progress', position: 0 });
    store.cards.create({ id: 'k1', columnId: 'in_progress', title: 'Поток' });
    if (measurement !== 'absent') {
      const row = store.measurements.add({
        cardId: 'k1', agent: 'coder-x', model: 'sub/test', startTs: new Date().toISOString(),
        estimateMin: 30, complexity: 2,
      });
      if (measurement === 'closed') store.measurements.finish(row.id);
    }
  } finally {
    store.close();
  }
  return { main, wt };
}

const guardFrom = (root) => runGuard({ root, argv: ['--pre-commit'], write: () => {} });
// Проблемы группируются по карточке (groupByCard), поэтому признак - текст, а не part.
const inProgressProblems = (verdict) => verdict.problems.filter((p) => /In Progress без открытого замера/.test(p.text));

test('worktree: mainProjectRoot указывает на главный checkout, а не на дерево кодера', () => {
  const { main, wt } = worktreeProject();
  const project = withProjectRoot(wt, () => mainProjectRoot());
  assert.equal(project.toLowerCase(), path.resolve(main).toLowerCase());
});

test('guard в worktree: открытый замер главного store снимает «In Progress без открытого замера»', () => {
  const { wt } = worktreeProject({ measurement: 'open' });
  assert.deepEqual(inProgressProblems(guardFrom(wt)), []);
});

for (const measurement of ['closed', 'absent']) {
  test(`guard в worktree: замер ${measurement === 'closed' ? 'закрыт' : 'отсутствует'} - правило ловит k1`, () => {
    const { wt } = worktreeProject({ measurement });
    const found = inProgressProblems(guardFrom(wt));
    assert.equal(found.length, 1);
    assert.deepEqual(found[0].cards, ['k1']);
  });
}

test('guard в worktree: статус CI читается из store главного checkout', () => {
  const { main, wt } = worktreeProject();
  const store = openStore({ root: main });
  try {
    store.ciStatus.save({ branch: 'main', sha: 'c28f2fd', red: false, conclusion: 'success', at: new Date().toISOString() });
  } finally {
    store.close();
  }
  // В worktree своей БД нет: без главного store статус не читается и строки CI нет.
  const line = guardFrom(wt).ok.find((l) => l.startsWith('ci:'));
  assert.ok(line, 'строки CI нет - guard не увидел ci_status главного checkout');
  assert.match(line, /ci_status\[main\]/);
});

test('guard в worktree: бюджет инжекта считается по store главного checkout', () => {
  const { main, wt } = worktreeProject();
  const store = openStore({ root: main });
  try {
    store.injects.add({
      id: 'small', text: 'мал', condition: { role: 'coder' }, status: 'active',
      evidence: 'k1: 1 тест', score: 1,
    });
  } finally {
    store.close();
  }
  // Без чтения общего store проверка молча пропускается: строки нет вообще.
  const line = guardFrom(wt).ok.find((l) => l.startsWith('инжект-бюджет:'));
  assert.ok(line, 'строка бюджета инжекта не напечатана - store главного checkout не прочитан');
  assert.match(line, /активно 1/);
});
