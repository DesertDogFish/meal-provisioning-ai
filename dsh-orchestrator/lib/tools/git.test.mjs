// k5915: инструменты git-цикла на синтетическом temp-репозитории.
// Проверяем статус/дифф, коммит только файлов среза, права акторов, мерж с отказом
// на конфликт/грязь и пуш без обхода pre-push. Проектных путей и скриптов здесь нет.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, describe, it } from 'node:test';

import { tempDir } from '../../testlib/temp.mjs';
import { createGitTools, ERROR_CODES, GitToolError } from './git.mjs';
import { createToolDefinitions, createWorkspaceScope } from './registry.mjs';

const bases = [];

afterEach(() => {
  for (const base of bases.splice(0)) {
    try {
      fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      /* общий учёт temp.mjs доберёт на exit */
    }
  }
});

function git(cwd, args) {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function makeRepo({ withOrigin = false, branch = 'dev' } = {}) {
  const base = tempDir('k5915-');
  bases.push(base);
  const repo = path.join(base, 'repo');
  fs.mkdirSync(repo, { recursive: true });
  git(repo, ['init', '-q', '-b', branch]);
  git(repo, ['config', 'user.email', 'test@example.test']);
  git(repo, ['config', 'user.name', 'Git Tools Test']);
  git(repo, ['config', 'commit.gpgsign', 'false']);
  fs.writeFileSync(path.join(repo, '.gitignore'), '.dsh/\n', 'utf8');
  fs.writeFileSync(path.join(repo, 'readme.txt'), 'base\n', 'utf8');
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'src', 'a.ts'), 'export const a = 1;\n', 'utf8');
  fs.writeFileSync(path.join(repo, 'src', 'b.ts'), 'export const b = 1;\n', 'utf8');
  git(repo, ['add', '.gitignore', 'readme.txt', 'src/a.ts', 'src/b.ts']);
  git(repo, ['commit', '-q', '-m', 'chore: init']);
  let origin = null;
  if (withOrigin) {
    origin = path.join(base, 'origin.git');
    execFileSync('git', ['init', '-q', '--bare', origin], { encoding: 'utf8' });
    git(repo, ['remote', 'add', 'origin', origin]);
    git(repo, ['push', '-q', '-u', 'origin', branch]);
  }
  return { base, repo, origin };
}

function makeStore({ branch = 'dev', cards = {}, briefs = null } = {}) {
  const events = [];
  return {
    settings: { get: (key, fallback) => (key === 'pool.branch' ? branch : fallback) },
    cards: { get: (id) => cards[id] ?? null },
    ...(briefs ? { briefs: { current: (card) => briefs[card] ?? null } } : {}),
    events: { append: (event) => { events.push(event); return { id: events.length, ...event }; } },
    eventsList: events,
  };
}

function makeTools(repo, { actor = 'lead', agent = null, store = makeStore(), cwd = repo, now } = {}) {
  return createGitTools({ root: repo, cwd, store, actor, agent, ...(now ? { now } : {}) });
}

function writeLease(repo, { owner, card, worktree = repo }) {
  const file = path.join(repo, '.git', 'worktree-leases.json');
  fs.writeFileSync(file, JSON.stringify({
    leases: [{ worktree: worktree.replace(/\\/g, '/'), owner, card, heartbeat: new Date().toISOString() }],
  }, null, 2), 'utf8');
}

const errorOf = (fn) => {
  try {
    fn();
  } catch (error) {
    assert.ok(error instanceof GitToolError, 'ожидался GitToolError, получено ' + error);
    return error;
  }
  assert.fail('ожидалась ошибка');
};

const headSha = (repo) => git(repo, ['rev-parse', 'HEAD']);
const commitCount = (repo) => Number(git(repo, ['rev-list', '--count', 'HEAD']));

describe('git_status и git_diff - только чтение', () => {
  it('показывает ветку, upstream, ahead/behind и изменения; дифф - файлы и shortstat', () => {
    const { repo } = makeRepo({ withOrigin: true });
    const tools = makeTools(repo);

    fs.appendFileSync(path.join(repo, 'readme.txt'), 'local\n', 'utf8');
    fs.writeFileSync(path.join(repo, 'src', 'new.ts'), 'export const n = 1;\n', 'utf8');

    const status = tools.gitStatus({});
    assert.equal(status.ok, true);
    assert.equal(status.path, repo);
    assert.equal(status.branch, 'dev');
    assert.equal(status.detached, false);
    assert.equal(status.upstream, 'origin/dev');
    assert.equal(status.ahead, 0);
    assert.equal(status.behind, 0);
    assert.equal(status.clean, false);
    assert.deepEqual(status.changes.map((entry) => entry.path).sort(), ['readme.txt', 'src/new.ts']);
    assert.ok(status.head);

    const diff = tools.gitDiff({});
    assert.equal(diff.ok, true);
    assert.equal(diff.range, 'working tree (HEAD)');
    assert.deepEqual(diff.files.map((file) => [file.status, file.path]), [['M', 'readme.txt']]);
    assert.match(diff.shortstat, /1 file changed/);
    assert.match(diff.stat, /readme\.txt/);
    assert.equal(diff.patch, undefined);

    const patched = tools.gitDiff({ patch: true, maxLines: 3 });
    assert.equal(patched.truncated, true);
    assert.equal(patched.patchLines, 3);
    assert.match(patched.patch, /readme/);

    git(repo, ['checkout', '-q', '-b', 'feature']);
    fs.appendFileSync(path.join(repo, 'readme.txt'), 'feature\n', 'utf8');
    git(repo, ['add', 'readme.txt']);
    git(repo, ['commit', '-q', '-m', 'feat: feature']);
    git(repo, ['checkout', '-q', 'dev']);

    const ranged = tools.gitDiff({ base: 'dev', branch: 'feature' });
    assert.equal(ranged.range, 'dev...feature');
    assert.deepEqual(ranged.files.map((file) => file.path), ['readme.txt']);

    const explicit = tools.gitDiff({ range: 'dev..feature' });
    assert.equal(explicit.range, 'dev..feature');
    assert.ok(explicit.files.length >= 1);
  });

  it('не-git каталог - CONFIG, пустой путь - INVALID_ARGUMENT', () => {
    const base = tempDir('k5915-nogit-');
    bases.push(base);
    const tools = createGitTools({ root: base, cwd: base, store: makeStore() });
    assert.equal(errorOf(() => tools.gitStatus({})).code, ERROR_CODES.CONFIG);
    assert.throws(() => tools.gitDiff({ path: '   ' }), /непустая строка/);
  });
});

describe('slice_commit - только файлы среза', () => {
  it('коммитит файлы карточки и оставляет чужие изменения в дереве', () => {
    const { repo } = makeRepo();
    const store = makeStore({ cards: { k10: { id: 'k10', note: 'Срез\nфайлы: src/a.ts' } } });
    const tools = makeTools(repo, { store });

    fs.appendFileSync(path.join(repo, 'src', 'a.ts'), 'export const a2 = 2;\n', 'utf8');
    fs.appendFileSync(path.join(repo, 'src', 'b.ts'), 'export const b2 = 2;\n', 'utf8');
    const before = commitCount(repo);

    const committed = tools.sliceCommit({ card: 'k10', message: 'feat(k10): a' });
    assert.equal(committed.ok, true);
    assert.equal(committed.card, 'k10');
    assert.equal(committed.branch, 'dev');
    assert.deepEqual(committed.files, ['src/a.ts']);
    assert.equal(committed.message, 'feat(k10): a');
    assert.match(committed.shortstat, /1 file changed/);
    assert.equal(commitCount(repo), before + 1);
    assert.equal(git(repo, ['log', '-1', '--format=%s']), 'feat(k10): a');
    assert.equal(git(repo, ['log', '-1', '--format=%an']), 'Git Tools Test');
    assert.equal(git(repo, ['status', '--porcelain=v1', '--', 'src/b.ts']).trim(), 'M src/b.ts');
    assert.doesNotMatch(git(repo, ['show', '--name-only', '--format=', 'HEAD']), /src\/b\.ts/);
  });

  it('чужой файл в индексе - GIT_SCOPE без коммита', () => {
    const { repo } = makeRepo();
    const store = makeStore({ cards: { k10: { id: 'k10', note: 'файлы: src/a.ts' } } });
    const tools = makeTools(repo, { store });
    fs.appendFileSync(path.join(repo, 'src', 'a.ts'), 'a2\n', 'utf8');
    fs.appendFileSync(path.join(repo, 'src', 'b.ts'), 'b2\n', 'utf8');
    git(repo, ['add', 'src/b.ts']);
    const before = headSha(repo);

    const error = errorOf(() => tools.sliceCommit({ card: 'k10', message: 'feat(k10): a' }));
    assert.equal(error.code, ERROR_CODES.SCOPE);
    assert.match(error.message, /src\/b\.ts/);
    assert.equal(headSha(repo), before);
  });

  it('нет изменений среза - GIT_NOTHING_TO_COMMIT', () => {
    const { repo } = makeRepo();
    const tools = makeTools(repo, { store: makeStore() });
    const error = errorOf(() => tools.sliceCommit({ files: ['src/a.ts'], message: 'feat: a' }));
    assert.equal(error.code, ERROR_CODES.NOTHING_TO_COMMIT);
  });

  it('неверный заголовок и чужой scope - GIT_MESSAGE без коммита', () => {
    const { repo } = makeRepo();
    const tools = makeTools(repo, { store: makeStore() });
    fs.appendFileSync(path.join(repo, 'readme.txt'), 'x\n', 'utf8');
    const before = headSha(repo);

    const plain = errorOf(() => tools.sliceCommit({ files: ['readme.txt'], message: 'просто правка' }));
    assert.equal(plain.code, ERROR_CODES.MESSAGE);
    assert.match(plain.message, /Conventional Commits/);

    const wrongScope = errorOf(() => tools.sliceCommit({ card: 'k10', files: ['readme.txt'], message: 'feat(k99): x' }));
    assert.equal(wrongScope.code, ERROR_CODES.MESSAGE);
    assert.match(wrongScope.message, /scope заголовка должен быть k10/);
    assert.equal(headSha(repo), before);
  });

  it('бриф lite задаёт список файлов среза', () => {
    const { repo } = makeRepo();
    const brief = path.join(repo, 'brief.md');
    fs.writeFileSync(brief, '## Файлы среза\nФайлы среза: 1 · строк: 2\n- src/a.ts\n', 'utf8');
    const tools = makeTools(repo, { store: makeStore() });
    fs.appendFileSync(path.join(repo, 'src', 'a.ts'), 'x\n', 'utf8');
    fs.appendFileSync(path.join(repo, 'src', 'b.ts'), 'y\n', 'utf8');

    const committed = tools.sliceCommit({ brief: 'brief.md', message: 'feat: brief slice' });
    assert.deepEqual(committed.files, ['src/a.ts']);
    assert.equal(git(repo, ['status', '--porcelain=v1', '--', 'src/b.ts']).trim(), 'M src/b.ts');
  });
});

describe('slice_commit - права агента', () => {
  it('агент коммитит свой срез по lease-карточке; чужая карточка и чужой репозиторий - GIT_FORBIDDEN', () => {
    const { base, repo } = makeRepo();
    const other = path.join(base, 'other');
    fs.mkdirSync(other, { recursive: true });
    git(other, ['init', '-q', '-b', 'dev']);
    git(other, ['config', 'user.email', 'test@example.test']);
    git(other, ['config', 'user.name', 'Git Tools Test']);
    fs.writeFileSync(path.join(other, 'x.txt'), 'x\n', 'utf8');
    git(other, ['add', 'x.txt']);
    git(other, ['commit', '-q', '-m', 'chore: other']);

    writeLease(repo, { owner: 'coder-a', card: 'k10' });
    const store = makeStore({ cards: { k10: { id: 'k10', note: 'файлы: src/a.ts' } } });
    const coder = makeTools(repo, { actor: 'agent', agent: 'coder-a', store });

    fs.appendFileSync(path.join(repo, 'src', 'a.ts'), 'a2\n', 'utf8');
    const committed = coder.sliceCommit({ message: 'feat(k10): a' });
    assert.equal(committed.card, 'k10');
    assert.deepEqual(committed.files, ['src/a.ts']);

    fs.appendFileSync(path.join(repo, 'src', 'a.ts'), 'a3\n', 'utf8');
    const foreignCard = errorOf(() => coder.sliceCommit({ card: 'k11', message: 'feat(k11): a' }));
    assert.equal(foreignCard.code, ERROR_CODES.FORBIDDEN);
    assert.match(foreignCard.message, /k10/);

    const foreignRepo = errorOf(() => coder.sliceCommit({ path: other, files: ['x.txt'], message: 'feat: x' }));
    assert.equal(foreignRepo.code, ERROR_CODES.FORBIDDEN);

    const merge = errorOf(() => coder.sliceMerge({ branch: 'dev' }));
    assert.equal(merge.code, ERROR_CODES.FORBIDDEN);
    const push = errorOf(() => coder.gitPush({ branch: 'dev', confirm: true }));
    assert.equal(push.code, ERROR_CODES.FORBIDDEN);
  });

  it('k5966: по брифу «только код» агент не коммитит - коммит у оркестратора; старый бриф не блокирует', () => {
    const { repo } = makeRepo();
    writeLease(repo, { owner: 'coder-b', card: 'k20' });
    const cards = { k20: { id: 'k20', note: 'файлы: src/a.ts' } };
    const coderBrief = { current: () => ({ text: '## Карточка k20\n- ничего не коммить, не мержить: обвязку делает оркестратор.' }) };
    const store = makeStore({ cards, briefs: { k20: coderBrief.current() } });
    const coder = makeTools(repo, { actor: 'agent', agent: 'coder-b', store });

    fs.appendFileSync(path.join(repo, 'src', 'a.ts'), 'a4\n', 'utf8');
    const refused = errorOf(() => coder.sliceCommit({ message: 'feat(k20): a' }));
    assert.equal(refused.code, ERROR_CODES.FORBIDDEN);
    assert.match(refused.message, /оркестратор/);
    assert.match(git(repo, ['status', '--porcelain=v1', '--', 'src/a.ts']), /M src\/a\.ts/);

    // Тот же агент, но бриф прежний (без контракта) - коммит разрешён, переход не ломает цикл.
    const legacyStore = makeStore({ cards });
    const legacyCoder = makeTools(repo, { actor: 'agent', agent: 'coder-b', store: legacyStore });
    const committed = legacyCoder.sliceCommit({ message: 'feat(k20): a' });
    assert.equal(committed.ok, true);
    assert.deepEqual(committed.files, ['src/a.ts']);
  });
});

describe('slice_merge - ветка среза в ветку цикла', () => {
  it('мержит --no-ff в pool.branch, пишет integrate_attempt/integrate_ok', () => {
    const { repo } = makeRepo();
    const store = makeStore({ branch: 'dev' });
    const tools = makeTools(repo, { store });
    git(repo, ['checkout', '-q', '-b', 'slice-1']);
    fs.writeFileSync(path.join(repo, 'feature.txt'), 'feature\n', 'utf8');
    git(repo, ['add', 'feature.txt']);
    git(repo, ['commit', '-q', '-m', 'feat: feature']);
    git(repo, ['checkout', '-q', 'dev']);
    const baseSha = headSha(repo);

    const merged = tools.sliceMerge({ branch: 'slice-1', card: 'k10' });
    assert.equal(merged.ok, true);
    assert.equal(merged.merged, true);
    assert.equal(merged.upToDate, false);
    assert.equal(merged.branch, 'slice-1');
    assert.equal(merged.target, 'dev');
    assert.equal(merged.files, 1);
    assert.equal(merged.message, 'chore(k10): merge slice-1');
    assert.notEqual(merged.commitRef, baseSha);
    assert.equal(git(repo, ['rev-parse', 'HEAD']), merged.commitRef);
    assert.equal(git(repo, ['log', '-1', '--format=%s']), 'chore(k10): merge slice-1');
    assert.equal(git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']), 'dev');
    assert.deepEqual(store.eventsList.map((event) => event.kind), ['integrate_attempt', 'integrate_ok']);
    assert.deepEqual(store.eventsList.map((event) => event.cardId), ['k10', 'k10']);
    assert.equal(store.eventsList[1].payload.files, 1);
    assert.equal(store.eventsList[1].payload.sourceBranch, 'dev');

    const again = tools.sliceMerge({ branch: 'slice-1' });
    assert.equal(again.merged, false);
    assert.equal(again.upToDate, true);
    assert.equal(again.commitRef, merged.commitRef);
  });

  it('конфликт - GIT_MERGE_CONFLICT, дерево откатано, integrate_refusal записан', () => {
    const { repo } = makeRepo();
    const store = makeStore({ branch: 'dev' });
    const tools = makeTools(repo, { store });
    git(repo, ['checkout', '-q', '-b', 'conflict']);
    fs.writeFileSync(path.join(repo, 'readme.txt'), 'branch\n', 'utf8');
    git(repo, ['commit', '-q', '-am', 'feat: branch readme']);
    git(repo, ['checkout', '-q', 'dev']);
    fs.writeFileSync(path.join(repo, 'readme.txt'), 'dev\n', 'utf8');
    git(repo, ['commit', '-q', '-am', 'feat: dev readme']);
    const before = headSha(repo);

    const error = errorOf(() => tools.sliceMerge({ branch: 'conflict', card: 'k10' }));
    assert.equal(error.code, ERROR_CODES.MERGE_CONFLICT);
    assert.match(error.message, /readme\.txt/);
    assert.equal(headSha(repo), before);
    assert.equal(git(repo, ['status', '--porcelain=v1']), '');
    assert.deepEqual(store.eventsList.map((event) => event.kind), ['integrate_attempt', 'integrate_refusal']);
    assert.equal(store.eventsList[1].payload.reason, 'conflict');
  });

  it('грязное дерево - GIT_DIRTY с integrate_refusal(dirty); чужая текущая ветка - GIT_BRANCH', () => {
    const { repo } = makeRepo();
    const store = makeStore({ branch: 'dev' });
    const tools = makeTools(repo, { store });
    git(repo, ['checkout', '-q', '-b', 'slice-2']);
    fs.writeFileSync(path.join(repo, 'two.txt'), 'two\n', 'utf8');
    git(repo, ['add', 'two.txt']);
    git(repo, ['commit', '-q', '-m', 'feat: two']);
    git(repo, ['checkout', '-q', 'dev']);

    fs.appendFileSync(path.join(repo, 'readme.txt'), 'dirty\n', 'utf8');
    const dirty = errorOf(() => tools.sliceMerge({ branch: 'slice-2', card: 'k10' }));
    assert.equal(dirty.code, ERROR_CODES.DIRTY);
    assert.deepEqual(store.eventsList.map((event) => event.kind), ['integrate_refusal']);
    assert.equal(store.eventsList[0].payload.reason, 'dirty');

    git(repo, ['checkout', '--', 'readme.txt']);
    git(repo, ['branch', 'slice-3', 'dev']);
    git(repo, ['checkout', '-q', 'slice-2']);
    const wrongBranch = errorOf(() => tools.sliceMerge({ branch: 'slice-3' }));
    assert.equal(wrongBranch.code, ERROR_CODES.BRANCH);
    assert.match(wrongBranch.message, /slice-2/);
  });
});

describe('git_push - обычный push без обхода хуков', () => {
  it('пушит ветку pool.branch по confirm, пишет событие push', () => {
    const { repo, origin } = makeRepo({ withOrigin: true });
    const store = makeStore({ branch: 'dev' });
    const tools = makeTools(repo, { store });
    fs.appendFileSync(path.join(repo, 'readme.txt'), 'next\n', 'utf8');
    git(repo, ['commit', '-q', '-am', 'feat: next']);
    const sha = headSha(repo);

    const noConfirm = errorOf(() => tools.gitPush({}));
    assert.equal(noConfirm.code, ERROR_CODES.CONFIRM_REQUIRED);

    const pushed = tools.gitPush({ confirm: true, card: 'k10' });
    assert.equal(pushed.ok, true);
    assert.equal(pushed.branch, 'dev');
    assert.equal(pushed.remote, 'origin');
    assert.equal(pushed.sha, sha);
    assert.equal(pushed.pushed, true);
    assert.equal(pushed.upToDate, false);
    assert.equal(pushed.dryRun, false);
    assert.equal(pushed.aheadCommits, 1);
    assert.equal(git(origin, ['rev-parse', 'dev']), sha);
    assert.equal(pushed.remoteSha, sha);
    assert.deepEqual(store.eventsList.map((event) => [event.kind, event.cardId]), [['push', 'k10']]);
    assert.equal(store.eventsList[0].payload.branch, 'dev');
    assert.equal(store.eventsList[0].payload.sha, sha);

    const second = tools.gitPush({ confirm: true });
    assert.equal(second.upToDate, true);
    assert.equal(second.pushed, false);
  });

  it('pre-push отказ не обходится --no-verify; после снятия хука пуш проходит', () => {
    const { repo, origin } = makeRepo({ withOrigin: true });
    const tools = makeTools(repo, { store: makeStore({ branch: 'dev' }) });
    const hook = path.join(repo, '.git', 'hooks', 'pre-push');
    fs.writeFileSync(hook, '#!/bin/sh\necho "pre-push: push запрещён тестом" >&2\nexit 1\n', 'utf8');
    fs.appendFileSync(path.join(repo, 'readme.txt'), 'blocked\n', 'utf8');
    git(repo, ['commit', '-q', '-am', 'feat: blocked']);
    const blockedSha = headSha(repo);
    const before = git(origin, ['rev-parse', 'dev']);

    const error = errorOf(() => tools.gitPush({ confirm: true }));
    assert.equal(error.code, ERROR_CODES.PUSH_FAILED);
    assert.match(error.message, /pre-push/);
    assert.match(error.message, /--no-verify/);
    assert.equal(git(origin, ['rev-parse', 'dev']), before);

    fs.rmSync(hook, { force: true });
    const pushed = tools.gitPush({ confirm: true });
    assert.equal(pushed.sha, blockedSha);
    assert.equal(git(origin, ['rev-parse', 'dev']), blockedSha);
  });

  it('dry-run ничего не отправляет и не пишет событие; агент не пушит', () => {
    const { repo, origin } = makeRepo({ withOrigin: true });
    const store = makeStore({ branch: 'dev' });
    const tools = makeTools(repo, { store });
    fs.appendFileSync(path.join(repo, 'readme.txt'), 'dry\n', 'utf8');
    git(repo, ['commit', '-q', '-am', 'feat: dry']);
    const before = git(origin, ['rev-parse', 'dev']);

    const dry = tools.gitPush({ confirm: true, dryRun: true });
    assert.equal(dry.ok, true);
    assert.equal(dry.dryRun, true);
    assert.equal(git(origin, ['rev-parse', 'dev']), before);
    assert.equal(store.eventsList.length, 0);

    const coder = makeTools(repo, { actor: 'agent', agent: 'coder-a', store });
    const forbidden = errorOf(() => coder.gitPush({ confirm: true }));
    assert.equal(forbidden.code, ERROR_CODES.FORBIDDEN);
  });
});

describe('реестр инструментов', () => {
  it('git_status/git_diff/slice_commit/slice_merge/git_push подключены к DSH-адаптеру', async () => {
    const { repo } = makeRepo({ withOrigin: true });
    const workspace = createWorkspaceScope({ checkoutRoot: (cwd) => cwd });
    try {
      workspace.storeFor(repo).settings.set('pool.branch', 'dev');
      const definitions = createToolDefinitions({ workspace, catalog: async () => ['test/model'] });
      const byName = new Map(definitions.map((tool) => [tool.name, tool]));
      const execFor = (header = {}) => ({
        agent: { session: { id: 'sess-lead', header: { cwd: repo, ...header } } },
        signal: new AbortController().signal,
      });
      const leadExec = execFor();
      const agentExec = execFor({ id: 'coder-a', parentSession: 'sess-lead' });

      const status = await byName.get('git_status').execute({}, leadExec);
      assert.equal(status.ok, true);
      assert.equal(status.result.path, repo);
      assert.equal(status.result.branch, 'dev');
      const statusText = byName.get('git_status').output.render({}, status)[0].text;
      assert.match(statusText, /dev/);
      assert.match(statusText, /чисто/);

      fs.appendFileSync(path.join(repo, 'readme.txt'), 'registry\n', 'utf8');
      const diff = await byName.get('git_diff').execute({ patch: true }, leadExec);
      assert.equal(diff.ok, true);
      assert.deepEqual(diff.result.files.map((file) => file.path), ['readme.txt']);
      assert.match(byName.get('git_diff').output.render({}, diff)[0].text, /readme\.txt/);

      const committed = await byName.get('slice_commit')
        .execute({ files: ['readme.txt'], message: 'feat(k1): readme' }, leadExec);
      assert.equal(committed.ok, true);
      assert.equal(committed.result.files[0], 'readme.txt');
      assert.match(byName.get('slice_commit').output.render({}, committed)[0].text, /^commit /);

      git(repo, ['checkout', '-q', '-b', 'slice-reg']);
      fs.writeFileSync(path.join(repo, 'reg.txt'), 'reg\n', 'utf8');
      git(repo, ['add', 'reg.txt']);
      git(repo, ['commit', '-q', '-m', 'feat: reg']);
      git(repo, ['checkout', '-q', 'dev']);

      const merged = await byName.get('slice_merge').execute({ branch: 'slice-reg' }, leadExec);
      assert.equal(merged.ok, true);
      assert.equal(merged.result.target, 'dev');
      assert.match(byName.get('slice_merge').output.render({}, merged)[0].text, /merge slice-reg -> dev/);

      const pushed = await byName.get('git_push').execute({ confirm: true }, leadExec);
      assert.equal(pushed.ok, true);
      assert.match(byName.get('git_push').output.render({}, pushed)[0].text, /push dev -> origin/);

      const mergeAsAgent = await byName.get('slice_merge').execute({ branch: 'slice-reg' }, agentExec);
      assert.deepEqual([mergeAsAgent.ok, mergeAsAgent.code], [false, ERROR_CODES.FORBIDDEN]);
      const pushAsAgent = await byName.get('git_push').execute({ confirm: true }, agentExec);
      assert.deepEqual([pushAsAgent.ok, pushAsAgent.code], [false, ERROR_CODES.FORBIDDEN]);
    } finally {
      workspace.dispose();
    }
  });
});

describe('k5911: slice_commit пишет ready_for_accept (сдача среза)', () => {
  it('числения из аргументов: commitRef, numbers, artifacts, summary', () => {
    const { repo } = makeRepo();
    const store = makeStore({ cards: { k10: { id: 'k10', note: 'файлы: src/a.ts' } } });
    const tools = makeTools(repo, { store });
    fs.appendFileSync(path.join(repo, 'src', 'a.ts'), 'export const a2 = 2;\n', 'utf8');

    const committed = tools.sliceCommit({
      card: 'k10', message: 'feat(k10): a',
      numbers: { passed: 5, failed: 0 }, artifacts: ['tmp/report.md'], summary: 'срез готов',
    });

    assert.equal(committed.ok, true);
    assert.deepEqual(store.eventsList.map((event) => event.kind), ['ready_for_accept']);
    const [event] = store.eventsList;
    assert.equal(event.cardId, 'k10');
    assert.equal(event.payload.commitRef, committed.sha);
    assert.deepEqual(event.payload.numbers, { passed: 5, failed: 0 });
    assert.deepEqual(event.payload.artifacts, ['tmp/report.md']);
    assert.equal(event.payload.summary, 'срез готов');
  });

  it('без чисел берёт последний test_run карточки, артефакты - файлы среза', () => {
    const { repo } = makeRepo();
    const store = makeStore({ cards: { k10: { id: 'k10', note: 'файлы: src/a.ts' } } });
    store.events.list = ({ kind, cardId }) => (kind === 'test_run' && cardId === 'k10'
      ? [{ payload: { passed: 7, failed: 0 } }]
      : store.eventsList);
    const tools = makeTools(repo, { store });
    fs.appendFileSync(path.join(repo, 'src', 'a.ts'), 'export const a3 = 3;\n', 'utf8');

    const committed = tools.sliceCommit({ card: 'k10', message: 'feat(k10): a3' });

    assert.equal(committed.ok, true);
    const [event] = store.eventsList.filter((item) => item.kind === 'ready_for_accept');
    assert.deepEqual(event.payload.numbers, { passed: 7, failed: 0 });
    assert.deepEqual(event.payload.artifacts, ['src/a.ts']);
  });

  it('k5976: числа - из финального прогона кодера среза, а не из более свежего чужого test_run', () => {
    const { repo } = makeRepo();
    const store = makeStore({ cards: { k10: { id: 'k10', note: 'файлы: src/a.ts', currentAgent: 'coder-a' } } });
    store.events.list = ({ kind, cardId }) => (kind === 'test_run' && cardId === 'k10'
      ? [
        { agent: 'reviewer-x', payload: { passed: 3, failed: 2 } },
        { agent: 'coder-a', payload: { passed: 9, failed: 0 } },
        { agent: 'coder-a', payload: { passed: 5, failed: 0 } },
      ]
      : store.eventsList);
    const tools = makeTools(repo, { store });
    fs.appendFileSync(path.join(repo, 'src', 'a.ts'), 'export const a5 = 5;\n', 'utf8');

    const committed = tools.sliceCommit({ card: 'k10', message: 'feat(k10): a4' });

    assert.equal(committed.ok, true);
    const [event] = store.eventsList.filter((item) => item.kind === 'ready_for_accept');
    assert.deepEqual(event.payload.numbers, { passed: 9, failed: 0 });
  });

  it('k5976: без агента у карточки берётся последний test_run', () => {
    const { repo } = makeRepo();
    const store = makeStore({ cards: { k10: { id: 'k10', note: 'файлы: src/a.ts' } } });
    store.events.list = ({ kind, cardId }) => (kind === 'test_run' && cardId === 'k10'
      ? [{ agent: 'reviewer-x', payload: { passed: 3, failed: 2 } }, { agent: 'coder-a', payload: { passed: 5, failed: 0 } }]
      : store.eventsList);
    const tools = makeTools(repo, { store });
    fs.appendFileSync(path.join(repo, 'src', 'a.ts'), 'export const a6 = 6;\n', 'utf8');

    const committed = tools.sliceCommit({ card: 'k10', message: 'feat(k10): a5' });

    assert.equal(committed.ok, true);
    const [event] = store.eventsList.filter((item) => item.kind === 'ready_for_accept');
    assert.deepEqual(event.payload.numbers, { passed: 3, failed: 2 });
  });

  it('k5971: slice_commit коммитит в worktree субагента по эффективному cwd, а не в главный checkout', async () => {
    const { base, repo } = makeRepo();
    const worktree = path.join(base, 'wt-coder-a');
    git(repo, ['worktree', 'add', '-q', '-b', 'coder-a', worktree]);
    writeLease(repo, { owner: 'coder-a', card: 'k10', worktree });
    const workspace = createWorkspaceScope({ checkoutRoot: (cwd) => cwd });
    try {
      const store = workspace.storeFor(repo);
      store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
      store.cards.create({ id: 'k10', columnId: 'todo', title: 'срез', note: 'файлы: src/a.ts' });
      store.settings.set('pool.branch', 'dev');
      const catalog = async () => ['test/model'];
      const exec = {
        agent: {
          session: {
            id: 'sess-coder',
            header: { cwd: repo, id: 'ac22e466-4cd0-4abf-8364-21f4a797cffe', parentSession: 'sess-lead' },
          },
        },
        signal: new AbortController().signal,
      };
      fs.appendFileSync(path.join(worktree, 'src', 'a.ts'), 'export const a2 = 2;\n', 'utf8');
      const mainHead = headSha(repo);
      const worktreeHead = headSha(worktree);

      // Без резолвера cwd: repo = header.cwd (главный checkout) - изменений среза там нет.
      const broken = new Map(createToolDefinitions({ workspace, catalog, agentNameOf: () => 'coder-a' })
        .map((tool) => [tool.name, tool]));
      const nothing = await broken.get('slice_commit').execute({ files: ['src/a.ts'], message: 'feat(k10): a' }, exec);
      assert.equal(nothing.ok, false);
      assert.equal(nothing.code, ERROR_CODES.NOTHING_TO_COMMIT);

      // С резолвером cwd: repo = эффективный каталог сессии (worktree) - коммит идёт туда.
      const fixed = new Map(createToolDefinitions({
        workspace, catalog, agentNameOf: () => 'coder-a', cwdOf: () => worktree,
      }).map((tool) => [tool.name, tool]));
      const status = await fixed.get('git_status').execute({}, exec);
      assert.equal(status.ok, true);
      assert.equal(status.result.path, worktree);

      const committed = await fixed.get('slice_commit').execute({ message: 'feat(k10): a' }, exec);
      assert.equal(committed.ok, true);
      assert.equal(committed.result.card, 'k10');
      assert.deepEqual(committed.result.files, ['src/a.ts']);
      assert.equal(headSha(worktree), committed.result.sha);
      assert.notEqual(headSha(worktree), worktreeHead);
      assert.equal(headSha(repo), mainHead, 'главный checkout не тронут');
    } finally {
      workspace.dispose();
    }
  });

  it('без карточки ready_for_accept не пишется (карточка обязательна контрактом)', () => {
    const { repo } = makeRepo();
    const store = makeStore();
    const tools = makeTools(repo, { store });
    fs.appendFileSync(path.join(repo, 'src', 'a.ts'), 'export const a4 = 4;\n', 'utf8');

    const committed = tools.sliceCommit({ files: ['src/a.ts'], message: 'chore: no card' });

    assert.equal(committed.ok, true);
    assert.deepEqual(store.eventsList, []);
  });
});
