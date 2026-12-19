import { afterEach, test } from 'vitest';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { cleanupAll, tempDir } from '../../dsh-orchestrator/testlib/temp.mjs';

import {
  COMMIT_TYPES,
  MAX_SUBJECT_LENGTH,
  changedSeedFiles,
  commitMsgHookBody,
  commitSubject,
  commitSubjectProblem,
  hookBody,
  prePushHookBody,
} from './hooks.mjs';

// k5921: фикстуры этого файла раньше не убирались вовсе — теперь tempDir + cleanupAll после теста.
afterEach(() => {
  cleanupAll();
});

test('в изменённых берутся только сид-файлы библиотеки блюд', () => {
  assert.deepEqual(
    changedSeedFiles(['src/a.ts', 'scripts/dish-library/recipes-batch2.json', 'tasks/x.md']),
    ['scripts/dish-library/recipes-batch2.json'],
  );
});

test('k4530: pre-commit передаёт --pre-commit, pre-push остаётся на guard --ci', () => {
  assert.match(hookBody(), /guard\.mjs --strict --pre-commit/);
  assert.match(prePushHookBody(), /guard\.mjs --strict --ci/);
  assert.doesNotMatch(prePushHookBody(), /--pre-commit/);
});

test('хук прогоняет валидатор по изменённым сидам', () => {
  const body = hookBody();
  assert.match(body, /validate-seed\.mjs/);
  assert.match(body, /git diff --cached --name-only/);
  assert.match(body, /changed_seeds/);
});

const catalog = existsSync('tmp/catalog.json');
const validate = (file) => execFileSync('node', ['scripts/dish-library/validate-seed.mjs', '--seed', file, '--catalog', 'tmp/catalog.json'], { encoding: 'utf8', stdio: 'pipe' });

test('плохой сид - валидатор красный', { skip: !catalog && 'нет tmp/catalog.json' }, () => {
  const dir = tempDir('hook-');
  const file = join(dir, 'bad.json');
  writeFileSync(file, JSON.stringify({ recipes: [{
    name: 'Проба хука', cuisine: 'русская', category: 'супы', complexity: 2, servings: 2, cookMinutes: 10, isTrip: false,
    ingredients: [{ product: 'Несуществующий продукт xyz', qty: 1, unit: 'g' }], steps: ['Сварите.'],
  }] }), 'utf8');
  assert.throws(() => validate(file));
});

test('хороший сид - валидатор зелёный', { skip: !catalog && 'нет tmp/catalog.json' }, () => {
  assert.match(validate('scripts/dish-library/recipes-batch27.json'), /✓/);
});

test('заголовок коммита: валидные форматы проходят', () => {
  for (const ok of [
    'feat(k2564): проверка заголовка коммита',
    'fix(k2457): плавный бегунок в этапах похода',
    'docs: обновить AGENTS.md',
    'chore(deps)!: поднять зависимости',
    'ci(workflows): кэш maven',
    'perf(api/v1): ускорить список',
    'test(k1): граница длины',
  ]) {
    assert.equal(commitSubjectProblem(ok + '\n'), null, ok);
  }
});

test('заголовок коммита: невалидные форматы отклоняются с причиной', () => {
  for (const bad of [
    'k2560: плавный бегунок',
    'update: что-то',
    'feat(K2564): заглавный scope',
    'feat(k 1): пробел в scope',
    'feat:',
    'feat: ',
    '',
  ]) {
    const problem = commitSubjectProblem(bad);
    assert.ok(problem, JSON.stringify(bad));
    assert.match(problem, /Conventional Commits|пустое/);
  }
  assert.ok(COMMIT_TYPES.includes('fix'));
});

test('заголовок коммита: граница длины 100 проходит, 101 - отказ', () => {
  const prefix = 'fix(k1): ';
  const at100 = prefix + 'a'.repeat(MAX_SUBJECT_LENGTH - prefix.length);
  assert.equal([...at100].length, MAX_SUBJECT_LENGTH);
  assert.equal(commitSubjectProblem(at100), null);
  assert.match(commitSubjectProblem(at100 + 'a'), /длиннее 100/);
});

test('commit-msg берёт первую содержательную строку: git-комментарии пропускаются', () => {
  assert.equal(commitSubject('# Please enter the commit message\n\nfix(k1): дело\n\nтело'), 'fix(k1): дело');
});

test('commit-msg хук вызывает проверку заголовка', () => {
  const body = commitMsgHookBody();
  assert.match(body, /check-commit-msg\.mjs/);
  assert.match(body, /"\$1"/);
});

test('check-commit-msg.mjs: хороший заголовок - код 0, плохой - отказ с примером', () => {
  const dir = tempDir('cmsg-');
  const good = join(dir, 'good.txt');
  const bad = join(dir, 'bad.txt');
  writeFileSync(good, 'fix(k2564): заголовок в порядке\n', 'utf8');
  writeFileSync(bad, 'k2564: без типа\n', 'utf8');
  assert.doesNotThrow(() => execFileSync('node', ['scripts/check-commit-msg.mjs', good], { stdio: 'pipe' }));
  let err = null;
  try {
    execFileSync('node', ['scripts/check-commit-msg.mjs', bad], { stdio: 'pipe' });
  } catch (e) {
    err = e;
  }
  assert.ok(err, 'плохой заголовок должен быть отклонён');
  assert.match(String(err.stderr), /Conventional Commits/);
  assert.match(String(err.stderr), /пример: fix\(k2457\)/);
});

test('install-hooks ставит pre-commit и commit-msg в git-репозитории', () => {
  const dir = tempDir('hooks-');
  execFileSync('git', ['init', '-q'], { cwd: dir });
  const out = execFileSync('node', [join(process.cwd(), 'scripts', 'install-hooks.mjs')], { cwd: dir, encoding: 'utf8' });
  assert.match(out, /pre-commit установлен/);
  assert.match(out, /commit-msg установлен/);
  assert.match(readFileSync(join(dir, '.git', 'hooks', 'commit-msg'), 'utf8'), /check-commit-msg\.mjs/);
});
