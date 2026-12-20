// k6023: журналы итерации не держат продуктовых путей - инжект-шаблон добавляет iteration-close.
import assert from 'node:assert/strict';
import test from 'node:test';

import { JOURNAL_FILES, journalCommitPlan, journalCommitMessage } from './stages.mjs';

test('JOURNAL_FILES: только процессные журналы, продуктовый инжект сюда не входит', () => {
  assert.deepEqual(JOURNAL_FILES.filter((f) => f.startsWith('scripts/')), []);
});

test('journalCommitPlan: свой список журналов учитывает продуктовый инжект', () => {
  const journalFiles = [...JOURNAL_FILES, 'scripts/inject-template.md'];
  const plan = journalCommitPlan({ changed: ['scripts/inject-template.md'], branch: 'coder-1', poolBranch: 'dev', journalFiles });
  assert.equal(plan.commit, true);
  assert.deepEqual(plan.files, ['scripts/inject-template.md']);
});

test('journalCommitPlan: без списка продуктовый инжект не считается журналом', () => {
  const plan = journalCommitPlan({ changed: ['scripts/inject-template.md'], branch: 'coder-1', poolBranch: 'dev' });
  assert.equal(plan.commit, false);
  assert.deepEqual(plan.files, []);
});

test('journalCommitPlan: в основной ветке журналы не коммитит кодер', () => {
  const plan = journalCommitPlan({ changed: ['tasks/metrics-log.md'], branch: 'dev', poolBranch: 'dev' });
  assert.equal(plan.commit, false);
  assert.match(plan.reason, /оркестратор/);
});

test('journalCommitMessage: Conventional Commits со scope карточки', () => {
  assert.equal(journalCommitMessage({ card: 'k6023', iteration: 555 }), 'chore(k6023): журналы итерации 555');
});
