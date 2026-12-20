// k5914: worktree/lease инструменты на синтетическом temp-репозитории.
// Проверяем путь/ветку/lease в ответах, права акторов, отказ на чужой lease и грязь,
// sync и снос с освобождением lease. Проектных путей и скриптов здесь нет.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, describe, it } from 'node:test';

import { tempDir } from '../../testlib/temp.mjs';
import { normalizeWorktree } from '../worktree-lease.mjs';
import { createToolDefinitions, createWorkspaceScope } from './registry.mjs';
import { createWorktreeTools, ERROR_CODES, WorktreeToolError } from './worktree.mjs';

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
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function makeRepo({ withOrigin = false, branchName = 'main' } = {}) {
  const base = tempDir('k5914-');
  bases.push(base);
  const repo = path.join(base, 'main');
  fs.mkdirSync(repo, { recursive: true });
  git(repo, ['init', '-q', '-b', branchName]);
  git(repo, ['config', 'user.email', 'test@example.test']);
  git(repo, ['config', 'user.name', 'Worktree Test']);
  git(repo, ['config', 'commit.gpgsign', 'false']);
  fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules/\n.env\ntmp/\n', 'utf8');
  fs.writeFileSync(path.join(repo, 'readme.txt'), 'base\n', 'utf8');
  fs.mkdirSync(path.join(repo, 'node_modules'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'node_modules', 'marker.txt'), 'module\n', 'utf8');
  fs.writeFileSync(path.join(repo, '.env'), 'SECRET=1\n', 'utf8');
  git(repo, ['add', '.gitignore', 'readme.txt']);
  git(repo, ['commit', '-q', '-m', 'chore: init']);
  let origin = null;
  if (withOrigin) {
    origin = path.join(base, 'origin.git');
    execFileSync('git', ['init', '-q', '--bare', origin], { encoding: 'utf8' });
    git(repo, ['remote', 'add', 'origin', origin]);
    git(repo, ['push', '-q', '-u', 'origin', branchName]);
  }
  return { base, repo, origin };
}

function fakeStore(branch = 'main') {
  return { settings: { get: (key, fallback) => (key === 'pool.branch' ? branch : fallback) } };
}

function makeTools(repo, { actor = 'lead', agent = null, branch = 'main', now = () => new Date() } = {}) {
  return createWorktreeTools({ root: repo, store: fakeStore(branch), actor, agent, now });
}

const leaseFileOf = (repo) => path.join(repo, '.git', 'worktree-leases.json');
const readLeaseRecords = (repo) => JSON.parse(fs.readFileSync(leaseFileOf(repo), 'utf8')).leases;
const errorOf = (fn) => {
  try {
    fn();
  } catch (error) {
    assert.ok(error instanceof WorktreeToolError, 'ожидался WorktreeToolError, получено ' + error);
    return error;
  }
  assert.fail('ожидалась ошибка');
};

describe('worktree_add → lease → worktree_list → worktree_remove', () => {
  it('создаёт дерево, ветку, lease, node_modules и .env; отдаёт путь/ветку/lease; удаляет всё', () => {
    const { base, repo } = makeRepo();
    const lead = makeTools(repo);
    const expectedPath = path.join(base, 'wt-coder-a');

    const added = lead.worktreeAdd({ agent: 'coder-a', card: 'k10' });
    assert.equal(added.ok, true);
    assert.equal(added.created, true);
    assert.equal(added.path, expectedPath);
    assert.equal(added.branch, 'coder-a');
    assert.equal(added.agent, 'coder-a');
    assert.equal(added.card, 'k10');
    assert.equal(added.lease.owner, 'coder-a');
    assert.equal(added.lease.card, 'k10');
    assert.equal(added.lease.live, true);
    assert.equal(added.linkedNodeModules, true);
    assert.equal(added.copiedEnv, true);
    assert.match(added.isolationLine, /Изоляция: worktree /);
    assert.equal(fs.existsSync(expectedPath), true);
    assert.equal(git(expectedPath, ['rev-parse', '--abbrev-ref', 'HEAD']), 'coder-a');
    assert.equal(fs.readFileSync(path.join(expectedPath, '.env'), 'utf8'), 'SECRET=1\n');
    assert.equal(fs.lstatSync(path.join(expectedPath, 'node_modules')).isSymbolicLink(), true);
    assert.equal(readLeaseRecords(repo).length, 1);
    assert.equal(readLeaseRecords(repo)[0].worktree, normalizeWorktree(expectedPath));
    assert.equal(readLeaseRecords(repo)[0].owner, 'coder-a');
    assert.equal(readLeaseRecords(repo)[0].card, 'k10');

    const listed = lead.worktreeList({});
    assert.equal(listed.ok, true);
    assert.equal(listed.count, 2);
    const node = listed.worktrees.find((item) => item.path === expectedPath);
    assert.ok(node, 'worktree в списке');
    assert.equal(node.branch, 'coder-a');
    assert.equal(node.main, false);
    assert.equal(node.lease.owner, 'coder-a');
    assert.equal(node.lease.card, 'k10');
    assert.equal(node.lease.live, true);
    assert.equal(listed.worktrees.find((item) => item.main).path, repo);

    const removed = lead.worktreeRemove({ agent: 'coder-a' });
    assert.equal(removed.ok, true);
    assert.equal(removed.removed, true);
    assert.equal(removed.path, expectedPath);
    assert.equal(removed.branch, 'coder-a');
    assert.equal(removed.branchDeleted, true);
    assert.equal(removed.leaseReleased, true);
    assert.equal(fs.existsSync(expectedPath), false);
    assert.equal(fs.existsSync(path.join(repo, 'node_modules', 'marker.txt')), true, 'цель junction не тронута');
    assert.deepEqual(readLeaseRecords(repo), []);
    assert.equal(git(repo, ['branch', '--list', 'coder-a']), '');
    assert.equal(lead.worktreeList({}).count, 1);
  });

  it('worktree_add принимает свою ветку и имя; list/remove находят по владельцу', () => {
    const { base, repo } = makeRepo();
    const lead = makeTools(repo);
    const added = lead.worktreeAdd({ agent: 'coder-x', name: 'probe', card: 'k9', branch: 'feature/probe' });
    assert.equal(added.path, path.join(base, 'wt-probe'));
    assert.equal(added.branch, 'feature/probe');
    assert.equal(git(added.path, ['rev-parse', '--abbrev-ref', 'HEAD']), 'feature/probe');
    const listed = lead.worktreeList({ agent: 'coder-x' });
    assert.equal(listed.count, 1);
    assert.equal(listed.worktrees[0].path, added.path);
    const removed = lead.worktreeRemove({ agent: 'coder-x' });
    assert.equal(removed.branch, 'feature/probe');
    assert.equal(removed.branchDeleted, true);
  });

  it('повторный add того же владельца идемпотентен и продлевает lease', () => {
    const { base, repo } = makeRepo();
    const lead = makeTools(repo);
    lead.worktreeAdd({ agent: 'coder-a', card: 'k10' });
    const again = lead.worktreeAdd({ agent: 'coder-a', card: 'k11' });
    assert.equal(again.created, false);
    assert.equal(again.existing, true);
    assert.equal(again.path, path.join(base, 'wt-coder-a'));
    assert.equal(again.lease.card, 'k11');
    assert.equal(readLeaseRecords(repo).length, 1);
    lead.worktreeRemove({ agent: 'coder-a' });
  });

  it('агент создаёт и видит только свой worktree; чужой адрес и чужое дерево - отказ', () => {
    const { repo } = makeRepo();
    const coderA = makeTools(repo, { actor: 'agent', agent: 'coder-a' });
    const coderB = makeTools(repo, { actor: 'agent', agent: 'coder-b' });
    const lead = makeTools(repo);

    const added = coderA.worktreeAdd({ card: 'k20' });
    assert.equal(added.path, path.join(path.dirname(repo), 'wt-coder-a'));
    assert.equal(added.agent, 'coder-a');
    assert.equal(coderA.worktreeList({}).count, 1);
    assert.equal(coderA.worktreeList({}).worktrees[0].lease.owner, 'coder-a');
    assert.equal(coderB.worktreeList({}).count, 0);

    const foreignAdd = errorOf(() => coderB.worktreeAdd({ agent: 'coder-a' }));
    assert.equal(foreignAdd.code, ERROR_CODES.FORBIDDEN);
    const foreignEdit = errorOf(() => coderB.worktreeSync({ path: added.path }));
    assert.equal(foreignEdit.code, ERROR_CODES.FORBIDDEN);
    const foreignRemove = errorOf(() => coderB.worktreeRemove({ path: added.path }));
    assert.equal(foreignRemove.code, ERROR_CODES.FORBIDDEN);
    const listOther = errorOf(() => coderB.worktreeList({ agent: 'coder-a' }));
    assert.equal(listOther.code, ERROR_CODES.FORBIDDEN);

    const own = coderA.worktreeRemove({});
    assert.equal(own.ok, true);
    assert.equal(lead.worktreeList({}).count, 1);
  });
});

describe('отказ при чужом live lease и грязном дереве', () => {
  it('add на пути с живым чужим lease - WORKTREE_BUSY, реестр не меняется', () => {
    const { base, repo } = makeRepo();
    const lead = makeTools(repo);
    const target = path.join(base, 'wt-coder-a');
    lead.worktreeAdd({ agent: 'coder-a', card: 'k1' });

    const busy = errorOf(() => lead.worktreeAdd({ agent: 'coder-b', path: target }));
    assert.equal(busy.code, ERROR_CODES.BUSY);
    assert.match(busy.message, /coder-a/);
    assert.match(busy.message, /k1/);
    const records = readLeaseRecords(repo);
    assert.equal(records.length, 1);
    assert.equal(records[0].owner, 'coder-a');
    assert.equal(records[0].card, 'k1');
    lead.worktreeRemove({ agent: 'coder-a' });
  });

  it('remove без имени владельца при живом чужом lease - WORKTREE_BUSY; с owner - снимает', () => {
    const { base, repo } = makeRepo();
    const lead = makeTools(repo);
    const target = path.join(base, 'wt-coder-a');
    lead.worktreeAdd({ agent: 'coder-a', card: 'k1' });

    const busy = errorOf(() => lead.worktreeRemove({ path: target }));
    assert.equal(busy.code, ERROR_CODES.BUSY);
    assert.equal(fs.existsSync(target), true);
    assert.equal(readLeaseRecords(repo).length, 1);

    const removed = lead.worktreeRemove({ path: target, agent: 'coder-a' });
    assert.equal(removed.removed, true);
    assert.equal(removed.leaseReleased, true);
    assert.deepEqual(readLeaseRecords(repo), []);
  });

  it('remove грязного дерева - WORKTREE_DIRTY, дерево и lease целы', () => {
    const { repo } = makeRepo();
    const lead = makeTools(repo);
    const added = lead.worktreeAdd({ agent: 'coder-a', card: 'k2' });
    fs.appendFileSync(path.join(added.path, 'readme.txt'), 'dirty\n', 'utf8');

    const dirty = errorOf(() => lead.worktreeRemove({ agent: 'coder-a' }));
    assert.equal(dirty.code, ERROR_CODES.DIRTY);
    assert.match(dirty.message, /readme\.txt/);
    assert.equal(fs.existsSync(added.path), true);
    assert.notEqual(readLeaseRecords(repo).length, 0);

    const syncDirty = errorOf(() => lead.worktreeSync({ agent: 'coder-a' }));
    assert.equal(syncDirty.code, ERROR_CODES.DIRTY);
    assert.equal(fs.existsSync(added.path), true);
  });
});

describe('worktree_sync', () => {
  it('подтягивает fetch + merge ветки из store pool.branch, untracked паркует', () => {
    const { repo, origin } = makeRepo({ withOrigin: true, branchName: 'trunk' });
    const lead = makeTools(repo, { branch: 'trunk' });
    const added = lead.worktreeAdd({ agent: 'coder-a', card: 'k3' });
    assert.ok(origin);

    fs.writeFileSync(path.join(repo, 'later.txt'), 'later\n', 'utf8');
    git(repo, ['add', 'later.txt']);
    git(repo, ['commit', '-q', '-m', 'feat: later']);
    git(repo, ['push', '-q', 'origin', 'trunk']);
    assert.equal(fs.existsSync(path.join(added.path, 'later.txt')), false);

    fs.writeFileSync(path.join(added.path, 'draft.txt'), 'draft\n', 'utf8');
    const synced = lead.worktreeSync({ agent: 'coder-a' });
    assert.equal(synced.ok, true);
    assert.equal(synced.path, added.path);
    assert.equal(synced.branch, 'coder-a');
    assert.equal(synced.upstream, 'origin/trunk');
    assert.equal(synced.before, 1);
    assert.equal(synced.after, 0);
    assert.equal(synced.merged, true);
    assert.equal(synced.parked.length, 1);
    assert.equal(synced.parked[0].from, 'draft.txt');
    assert.equal(fs.existsSync(path.join(added.path, 'later.txt')), true);
    assert.equal(fs.existsSync(path.join(added.path, 'draft.txt')), false);
    assert.equal(fs.readFileSync(path.join(added.path, synced.parked[0].to), 'utf8'), 'draft\n');

    const upToDate = lead.worktreeSync({ path: added.path });
    assert.equal(upToDate.ok, true);
    assert.equal(upToDate.before, 0);
    assert.equal(upToDate.merged, false);
    lead.worktreeRemove({ agent: 'coder-a' });
  });

  it('keepUntracked оставляет файл на месте и мержит', () => {
    const { repo } = makeRepo({ withOrigin: true });
    const lead = makeTools(repo);
    const added = lead.worktreeAdd({ agent: 'coder-a', card: 'k4' });
    fs.writeFileSync(path.join(repo, 'later.txt'), 'later\n', 'utf8');
    git(repo, ['add', 'later.txt']);
    git(repo, ['commit', '-q', '-m', 'feat: later']);
    git(repo, ['push', '-q', 'origin', 'main']);
    fs.writeFileSync(path.join(added.path, 'keep.txt'), 'keep\n', 'utf8');

    const synced = lead.worktreeSync({ agent: 'coder-a', keepUntracked: true });
    assert.equal(synced.merged, true);
    assert.equal(synced.parked.length, 0);
    assert.equal(synced.keptUntracked, 1);
    assert.equal(fs.existsSync(path.join(added.path, 'keep.txt')), true);
    assert.equal(fs.existsSync(path.join(added.path, 'later.txt')), true);
    fs.rmSync(path.join(added.path, 'keep.txt'), { force: true });
    lead.worktreeRemove({ agent: 'coder-a' });
  });

  it('неизвестный worktree и отсутствующая базовая ветка - читаемые ошибки', () => {
    const { repo } = makeRepo();
    const lead = makeTools(repo);
    const notFound = errorOf(() => lead.worktreeSync({ agent: 'nobody' }));
    assert.equal(notFound.code, ERROR_CODES.NOT_FOUND);
    const added = lead.worktreeAdd({ agent: 'coder-a', card: 'k5' });
    const noBase = errorOf(() => lead.worktreeSync({ path: added.path, baseBranch: 'no-such-branch' }));
    assert.equal(noBase.code, ERROR_CODES.BASE_NOT_FOUND);
    lead.worktreeRemove({ agent: 'coder-a' });
  });
});

describe('ошибки аргументов и не-git корень', () => {
  it('не-git корень - CONFIG; пустые/конфликтные аргументы - TypeError/INVALID_ARGUMENT', () => {
    const base = tempDir('k5914-nogit-');
    bases.push(base);
    const tools = createWorktreeTools({ root: base, store: fakeStore(), actor: 'lead' });
    const config = errorOf(() => tools.worktreeList({}));
    assert.equal(config.code, ERROR_CODES.CONFIG);
    const { repo } = makeRepo();
    const lead = makeTools(repo);
    assert.throws(() => lead.worktreeAdd({}), /agent/);
    assert.throws(() => lead.worktreeAdd({ agent: 'coder-a', path: 'x', baseDir: 'y' }), /взаимоисключающие/);
    const badBranch = errorOf(() => lead.worktreeAdd({ agent: 'coder-a', branch: 'bad name' }));
    assert.equal(badBranch.code, ERROR_CODES.INVALID_ARGUMENT);
    const mainRemove = errorOf(() => lead.worktreeRemove({ path: repo }));
    assert.equal(mainRemove.code, ERROR_CODES.MAIN);
    const mainAdd = errorOf(() => lead.worktreeAdd({ agent: 'coder-a', path: repo }));
    assert.equal(mainAdd.code, ERROR_CODES.MAIN);
  });
});

describe('реестр инструментов', () => {
  it('worktree_* подключены к DSH-адаптеру: ответ с путём/веткой/lease, рендер и отказ значением', async () => {
    const { repo } = makeRepo();
    const workspace = createWorkspaceScope({ checkoutRoot: (cwd) => cwd });
    try {
      const definitions = createToolDefinitions({ workspace, catalog: async () => ['test/model'] });
      const byName = new Map(definitions.map((tool) => [tool.name, tool]));
      const execFor = (header = {}) => ({
        agent: { session: { id: 'sess-lead', header: { cwd: repo, ...header } } },
        signal: new AbortController().signal,
      });
      const leadExec = execFor();
      const agentExec = execFor({ id: 'coder-a', parentSession: 'sess-lead' });

      const added = await byName.get('worktree_add').execute({ agent: 'coder-a', card: 'k1' }, leadExec);
      assert.equal(added.ok, true);
      assert.equal(added.result.created, true);
      assert.equal(added.result.branch, 'coder-a');
      assert.equal(added.result.lease.owner, 'coder-a');
      const addText = byName.get('worktree_add').output.render({}, added)[0].text;
      assert.match(addText, /worktree ready:/);
      assert.match(addText, /branch=coder-a/);
      assert.match(addText, /lease=coder-a\/k1 live/);

      const listed = await byName.get('worktree_list').execute({}, agentExec);
      assert.equal(listed.ok, true);
      assert.equal(listed.result.count, 1);
      const listText = byName.get('worktree_list').output.render({}, listed)[0].text;
      assert.match(listText, /worktrees: 1/);
      assert.match(listText, /branch=coder-a/);
      assert.match(listText, /lease=coder-a\/k1 live/);

      const foreign = await byName.get('worktree_list').execute({ agent: 'coder-b' }, agentExec);
      assert.equal(foreign.ok, false);
      assert.equal(foreign.code, ERROR_CODES.FORBIDDEN);

      const removed = await byName.get('worktree_remove').execute({}, agentExec);
      assert.equal(removed.ok, true);
      const removeText = byName.get('worktree_remove').output.render({}, removed)[0].text;
      assert.match(removeText, /worktree removed:/);
      assert.match(removeText, /lease released/);
    } finally {
      workspace.dispose();
    }
  });

  it('k5971: субагент с UUID сессии в header видит свой worktree/lease по имени из резолвера', async () => {
    const { repo } = makeRepo();
    const workspace = createWorkspaceScope({ checkoutRoot: (cwd) => cwd });
    try {
      const catalog = async () => ['test/model'];
      const definitions = createToolDefinitions({
        workspace, catalog,
        agentNameOf: (agent) => (agent?.session ? 'coder-a' : null),
      });
      const byName = new Map(definitions.map((tool) => [tool.name, tool]));
      const signal = new AbortController().signal;
      const execFor = (header = {}) => ({
        agent: { session: { id: 'sess-lead', header: { cwd: repo, ...header } } },
        signal,
      });
      await byName.get('worktree_add').execute({ agent: 'coder-a', card: 'k1' }, execFor());

      // Реальная сессия субагента: header.id - UUID сессии, а не имя агента.
      const agentExec = execFor({ id: 'ac22e466-4cd0-4abf-8364-21f4a797cffe', parentSession: 'sess-lead' });
      const legacy = createToolDefinitions({ workspace, catalog });
      const legacyList = await new Map(legacy.map((tool) => [tool.name, tool])).get('worktree_list').execute({}, agentExec);
      assert.equal(legacyList.ok, true);
      assert.equal(legacyList.result.count, 0, 'без резолвера имени lease не виден - исходный баг');

      const listed = await byName.get('worktree_list').execute({}, agentExec);
      assert.equal(listed.ok, true);
      assert.equal(listed.result.count, 1);
      assert.equal(listed.result.worktrees[0].lease.owner, 'coder-a');
      assert.equal(listed.result.worktrees[0].lease.card, 'k1');
      assert.match(byName.get('worktree_list').output.render({}, listed)[0].text, /lease=coder-a\/k1 live/);

      const synced = await byName.get('worktree_sync').execute({}, agentExec);
      assert.equal(synced.ok, true);
      assert.equal(synced.result.branch, 'coder-a');

      const removed = await byName.get('worktree_remove').execute({}, agentExec);
      assert.equal(removed.ok, true);
      assert.equal(removed.result.leaseReleased, true);
    } finally {
      workspace.dispose();
    }
  });
});
