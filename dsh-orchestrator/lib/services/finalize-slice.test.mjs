// k5968: авто-финализация среза на временных git-репозиториях.
// Успешный срез, пустой diff, конфликт, красные тесты, файлы вне среза и откат
// мержа при красных тестах ПОСЛЕ мержа - каждый кейс с настоящим git и store.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { finalizeSlice, numstatLines, resolveScopePatterns, inSliceScope } from './finalize-slice.mjs';
import { tempDir } from '../../testlib/temp.mjs';

const CARD = 'k9001';
let dir;
let main;
let wt;
let store;

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
};
const events = (kind) => store.events.list({ cardId: CARD, kind, limit: 100 });
const run = (options = {}) => finalizeSlice({
  store, root: main, card: CARD, worktree: wt, tests: ['node slice/check.mjs'], ...options,
});

beforeEach(() => {
  dir = tempDir('finalize-');
  main = path.join(dir, 'main');
  wt = path.join(dir, 'wt-coder');
  fs.mkdirSync(main, { recursive: true });
  git(main, 'init', '-q');
  git(main, 'checkout', '-q', '-b', 'dev');
  git(main, 'config', 'user.email', 't@t');
  git(main, 'config', 'user.name', 't');
  git(main, 'config', 'commit.gpgsign', 'false');
  write(path.join(main, 'README.md'), 'base\n');
  git(main, 'add', '-A');
  git(main, 'commit', '-q', '-m', 'base');
  git(main, 'worktree', 'add', '-q', '-b', 'coder-1', wt, 'dev');

  store = openStore({ file: ':memory:' });
  store.columns.save({ id: 'c2', title: 'In Progress', position: 1 });
  store.columns.save({ id: 'c4', title: 'Review', position: 2 });
  store.columns.save({ id: 'c5', title: 'Done', position: 3 });
  store.cards.create({ id: CARD, columnId: 'c2', title: 'Срез финализации', type: 'feat', note: 'файлы: slice/' });
  store.settings.set('pool.branch', 'dev');
});

afterEach(() => {
  store?.close();
  store = null;
});

/** Срез в worktree: изменённый файл плюс скрипт теста. */
function slice({ check = "console.log('ok')", file = 'feature.mjs' } = {}) {
  write(path.join(wt, 'slice', file), 'export const value = 1\n');
  write(path.join(wt, 'slice', 'check.mjs'), check + '\n');
}

describe('finalizeSlice: успешный срез', () => {
  it('коммитит worktree, гоняет тесты, мержит в ветку цикла и пишет события', () => {
    slice();
    const result = run();
    assert.equal(result.ok, true, result.message);
    assert.equal(result.commit.created, true);
    assert.match(git(wt, 'log', '-1', '--pretty=%s'), /^feat\(k9001\): /);
    assert.equal(git(wt, 'status', '--porcelain'), '');
    assert.ok(fs.existsSync(path.join(main, 'slice', 'feature.mjs')), 'срез влит в dev');
    assert.equal(result.tests.failed, 0);
    assert.equal(result.postMergeTests.failed, 0);
    assert.ok(events('ready_for_accept').length === 1, 'ready_for_accept один');
    assert.ok(events('integrate_ok').length === 1, 'integrate_ok один');
    assert.ok(events('stage').length >= 1, 'этап отчёта записан');
    const runs = events('test_run');
    assert.equal(runs.length, 2, 'прогон до и после мержа');
    assert.ok(runs.every((event) => event.payload.failed === 0));
    // k5976: прогоны финализации привязаны к карточке и агенту среза - иначе последний
    // прогон карточки в store не отличить от чужого/устаревшего.
    assert.ok(runs.every((event) => event.cardId === CARD && event.agent === result.agent),
      'test_run финализации несёт cardId и agent');
    const accepted = events('ready_for_accept')[0];
    assert.deepEqual(accepted.payload.numbers, { passed: result.tests.passed, failed: result.tests.failed },
      'ready_for_accept несёт числа финального прогона до мержа');
    assert.equal(result.stepsSaved, 5, 'шаги: commit, tests, merge, post-merge tests, events');
  });

  it('dryRun только планирует: worktree не закоммичен, ветка цикла не тронута', () => {
    slice();
    const head = git(main, 'rev-parse', 'HEAD');
    const result = run({ dryRun: true });
    assert.equal(result.ok, true, result.message);
    assert.equal(result.commit.created, false);
    assert.notEqual(git(wt, 'status', '--porcelain'), '');
    assert.equal(git(main, 'rev-parse', 'HEAD'), head);
  });

  it('повтор идемпотентен: второй вызов ничего не коммитит и не мержит', () => {
    slice();
    assert.equal(run().ok, true);
    const head = git(main, 'rev-parse', 'HEAD');
    const again = run();
    assert.equal(again.ok, true, again.message);
    assert.equal(again.noop, true);
    assert.equal(git(main, 'rev-parse', 'HEAD'), head);
    assert.equal(events('integrate_ok').length, 1);
  });
});

describe('finalizeSlice: отказы', () => {
  it('пустой diff - EMPTY без коммита и мержа', () => {
    const head = git(main, 'rev-parse', 'HEAD');
    const result = run();
    assert.equal(result.ok, false);
    assert.equal(result.code, 'EMPTY');
    assert.equal(git(main, 'rev-parse', 'HEAD'), head);
  });

  it('файлы вне списка среза - FILES, чужое не коммитится', () => {
    slice();
    write(path.join(wt, 'other', 'junk.txt'), 'junk\n');
    const result = run({ preCheck: false });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'FILES');
    assert.match(result.message, /other\/junk\.txt/);
    assert.ok(git(wt, 'ls-files', '--others', '--exclude-standard').includes('other/junk.txt'), 'чужой файл остался untracked');
    assert.equal(git(wt, 'log', '-1', '--pretty=%s'), 'base', 'коммита среза нет');
    assert.equal(events('integrate_ok').length, 0);
  });

  it('красные тесты - TESTS, мержа нет, прогон записан', () => {
    slice({ check: "console.error('boom'); process.exit(1)" });
    const head = git(main, 'rev-parse', 'HEAD');
    const result = run();
    assert.equal(result.ok, false);
    assert.equal(result.code, 'TESTS');
    assert.equal(git(main, 'rev-parse', 'HEAD'), head);
    const runs = events('test_run');
    assert.equal(runs.length, 1);
    assert.ok(runs[0].payload.failed >= 1);
  });

  it('конфликт мержа - CONFLICT, дерево dev возвращено к прежнему коммиту', () => {
    write(path.join(main, 'slice', 'feature.mjs'), 'dev version\n');
    git(main, 'add', '-A');
    git(main, 'commit', '-q', '-m', 'dev edit');
    const head = git(main, 'rev-parse', 'HEAD');
    slice();
    const result = run();
    assert.equal(result.ok, false);
    assert.equal(result.code, 'CONFLICT');
    assert.equal(git(main, 'rev-parse', 'HEAD'), head);
    assert.equal(git(main, 'status', '--porcelain'), '');
    assert.ok(events('integrate_refusal').some((event) => event.payload.reason === 'conflict'));
  });

  it('красные тесты ПОСЛЕ мержа - TESTS_AFTER_MERGE и безопасный откат мержа', () => {
    slice({ check: "import {execSync} from 'node:child_process'; const b = execSync('git branch --show-current').toString().trim(); if (b === 'dev') { console.error('red after merge'); process.exit(1); } console.log('ok')" });
    const head = git(main, 'rev-parse', 'HEAD');
    const result = run();
    assert.equal(result.ok, false);
    assert.equal(result.code, 'TESTS_AFTER_MERGE');
    assert.equal(result.details.reverted, true);
    assert.equal(git(main, 'rev-parse', 'HEAD'), head);
    assert.ok(!fs.existsSync(path.join(main, 'slice', 'feature.mjs')));
    assert.ok(events('board_rollback').some((event) => event.payload.reason === 'TESTS_AFTER_MERGE'));
  });
});

describe('k6001: лимиты liteWork в finalizeSlice', () => {
  const liteCard = (settings = {}) => {
    store.cards.update(CARD, { type: 'chore' });
    store.settings.set('liteWork.enabled', settings.enabled ?? true);
    store.settings.set('liteWork.maxFiles', settings.maxFiles ?? 6);
    store.settings.set('liteWork.maxLines', settings.maxLines ?? 400);
  };

  it('lite-срез в лимитах финализируется', () => {
    liteCard({ maxFiles: 2, maxLines: 2 });
    slice();
    const result = run();
    assert.equal(result.ok, true, result.message);
  });

  it('lite: файлов больше maxFiles - LITE до коммита и мержа', () => {
    liteCard({ maxFiles: 1 });
    slice();
    const head = git(wt, 'rev-parse', 'HEAD');
    const target = git(main, 'rev-parse', 'HEAD');
    const result = run();
    assert.equal(result.ok, false);
    assert.equal(result.code, 'LITE');
    assert.match(result.message, /maxFiles/);
    assert.equal(result.details.files, 2);
    assert.equal(git(wt, 'rev-parse', 'HEAD'), head, 'коммита среза нет');
    assert.equal(git(main, 'rev-parse', 'HEAD'), target, 'мержа нет');
    assert.equal(events('ready_for_accept').length, 0);
    assert.equal(events('test_run').length, 0, 'тесты не запускались');
  });

  it('lite: строк больше maxLines - LITE', () => {
    liteCard({ maxFiles: 10, maxLines: 1 });
    slice();
    const result = run();
    assert.equal(result.ok, false);
    assert.equal(result.code, 'LITE');
    assert.match(result.message, /maxLines/);
    assert.equal(result.details.lines, 2);
  });

  it('lite: закоммиченная ветка сверх лимита - LITE по диффу ветки', () => {
    liteCard({ maxFiles: 1 });
    slice();
    git(wt, 'add', '-A');
    git(wt, 'commit', '-q', '-m', 'feat(k9001): ручной коммит');
    const target = git(main, 'rev-parse', 'HEAD');
    const result = run();
    assert.equal(result.ok, false);
    assert.equal(result.code, 'LITE');
    assert.equal(result.details.files, 2);
    assert.equal(git(main, 'rev-parse', 'HEAD'), target, 'мержа нет');
  });

  it('выключенный liteWork не отменяет числовой потолок lite-среза', () => {
    liteCard({ enabled: false, maxFiles: 1 });
    slice();
    const result = run();
    assert.equal(result.ok, false);
    assert.equal(result.code, 'LITE');
  });

  it('standard/full карточку лимиты lite не трогают', () => {
    store.settings.set('liteWork.enabled', true);
    store.settings.set('liteWork.maxFiles', 1);
    store.settings.set('liteWork.maxLines', 1);
    slice();
    const result = run();
    assert.equal(result.ok, true, result.message);
  });
});

describe('решения без git', () => {
  it('resolveScopePatterns: files -> карточка -> бриф', () => {
    assert.deepEqual(resolveScopePatterns({ files: ['a/'], card: { note: 'файлы: b/' }, brief: '## Файлы среза\n- c/x.mjs' }), { patterns: ['a/'], source: 'files' });
    assert.deepEqual(resolveScopePatterns({ card: { note: 'файлы: b/' }, brief: '## Файлы среза\n- c/x.mjs' }), { patterns: ['b/'], source: 'card' });
    assert.deepEqual(resolveScopePatterns({ brief: '## Файлы среза\n- c/x.mjs' }), { patterns: ['c/x.mjs'], source: 'brief' });
    assert.deepEqual(resolveScopePatterns({}), { patterns: [], source: null });
  });

  it('inSliceScope: список карточки плюс процессные файлы', () => {
    assert.equal(inSliceScope('slice/a.mjs', ['slice/']), true);
    assert.equal(inSliceScope('other/a.mjs', ['slice/']), false);
    assert.equal(inSliceScope('docs/practices.md', []), true);
  });

  it('numstatLines: сумма added+deleted, бинарные и мусорные строки не считаются', () => {
    assert.equal(numstatLines(''), 0);
    assert.equal(numstatLines('3\t1\tslice/a.mjs'), 4);
    assert.equal(numstatLines('-\t-\tslice/logo.png'), 0);
    assert.equal(numstatLines(['2\t0\ta', '0\t5\tb', '-\t-\tc', 'мусор'].join('\n')), 7);
  });
});
