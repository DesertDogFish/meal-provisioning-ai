// Сборка релизного сервиса из store.releases на temp-store и manual GitProvider.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { createManualProvider } from '../git-provider/manual.mjs';
import { openStore } from '../store/index.mjs';
import { ERROR_CODES, ReleaseToolError } from './releases.mjs';
import { RELEASE_REPOSITORY_METHODS, createReleaseRuntime } from './release-runtime.mjs';

const NOW = new Date('2026-12-18T12:00:00.000Z');
const RELEASE_ID = 'rel-2026-12-18';
const RELEASE_BRANCH = 'release-2026-12-18';
const COLUMNS = [
  { id: 'triage', title: 'Triage', position: 0 },
  { id: 'todo', title: 'Todo', position: 1 },
  { id: 'in_progress', title: 'In Progress', position: 2 },
  { id: 'review', title: 'Review', position: 3 },
  { id: 'testing', title: 'Testing', position: 4 },
  { id: 'pre_release', title: 'Pre-release', position: 5 },
  { id: 'done', title: 'Done', position: 6 },
];

let dir;
let store;
let provider;
let runtime;
let checkCalls;
let checkResults;

const runChecksAdapter = async ({ release, checks }) => {
  checkCalls.push({ release: release.id, checks: checks.map((check) => check.name) });
  return checks.map((check) => checkResults.find((result) => result.name === check.name)
    ?? { name: check.name, ok: true, numbers: { passed: 3, failed: 0 }, durationSec: 1 });
};

const makeRuntime = (overrides = {}) => createReleaseRuntime({
  store,
  provider,
  runChecks: runChecksAdapter,
  now: () => NOW,
  ...overrides,
});

const seedCard = (id, columnId = 'todo') => store.cards.create({ id, columnId, title: 'Карточка ' + id });
const moveCard = (id, columnId) => store.cards.update(id, { columnId });
const eventKinds = () => store.events.list({ limit: 1000 }).map((event) => event.kind);

/** Машинный код отказа инструмента. */
function errorCode(run) {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof ReleaseToolError, 'ожидался ReleaseToolError, получено ' + error);
    return error.code;
  }
  assert.fail('ожидался отказ, вызов прошёл');
}

const seedChecks = () => store.settings.set('release.checks', [
  { name: 'tests', command: 'npm run test', required: true, timeoutMin: 10 },
  { name: 'guard', command: 'node scripts/guard.mjs --strict', required: true, timeoutMin: 5 },
]);

/** Релиз с карточками в Pre-release: скоуп закреплён, проверки можно гонять. */
function readyRelease({ id = RELEASE_ID, releaseBranch = RELEASE_BRANCH, cardIds = ['k1'] } = {}) {
  for (const cardId of cardIds) if (!store.cards.get(cardId)) seedCard(cardId);
  const release = runtime.create({ id, releaseBranch, targetBranch: 'main' });
  runtime.scope({ release: id, cards: cardIds });
  for (const cardId of cardIds) moveCard(cardId, 'pre_release');
  return release;
}

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  for (const column of COLUMNS) store.columns.save(column);
  // store.releases - доменный фасад openStore, как в рабочем дереве.
  provider = createManualProvider({ now: () => NOW.getTime() });
  checkCalls = [];
  checkResults = [];
  runtime = makeRuntime();
});

afterEach(() => {
  store?.close();
  store = null;
  provider = null;
  runtime = null;
  dir = null;
});

describe('сборка runtime', () => {
  it('без store.releases отказ перечисляет все недостающие методы и store не подменяет', () => {
    const { releases: attached, ...withoutReleases } = store;

    assert.throws(
      () => createReleaseRuntime({ store: withoutReleases, provider }),
      (error) => error instanceof TypeError
        && error.message.includes('store.releases')
        && RELEASE_REPOSITORY_METHODS.every((method) => error.message.includes(method)),
    );
    assert.equal(store.releases, attached);
  });

  it('неполный фасад называет только недостающие методы', () => {
    const partial = { ...store, releases: { ...store.releases, create: undefined, lockScope: undefined } };

    assert.throws(
      () => createReleaseRuntime({ store: partial, provider }),
      (error) => /store\.releases: нет методов create, lockScope( -|$)/.test(error.message),
    );
  });

  it('openStore отдаёт store.releases с полным контрактом на temp-БД', () => {
    assert.deepEqual(
      RELEASE_REPOSITORY_METHODS.filter((method) => typeof store.releases[method] !== 'function'),
      [],
    );
    const created = createReleaseRuntime({ store, provider, now: () => NOW })
      .create({ id: RELEASE_ID, releaseBranch: RELEASE_BRANCH });
    assert.equal(created.id, RELEASE_ID);
    assert.equal(store.releases.get(RELEASE_ID).releaseBranch, RELEASE_BRANCH);
    assert.equal(store.releases.list().length, 1);
  });

  it('без provider сборка отклоняется', () => {
    assert.throws(() => createReleaseRuntime({ store }), /provider/);
  });

  it('manual-провайдер ничего не проверяет сам: до ввода статус unknown, после - введённый', async () => {
    assert.equal(provider.kind, 'manual');
    assert.equal((await provider.getBranchCi(RELEASE_BRANCH)).status, 'unknown');

    provider.setBranchCi(RELEASE_BRANCH, 'green');

    assert.equal((await provider.getBranchCi(RELEASE_BRANCH)).status, 'green');
  });
});

describe('release_create', () => {
  it('берёт ветки из настроек и пишет release_created с actor и rulesVersion', () => {
    store.settings.set('release.sourceBranch', 'dev');

    const release = runtime.create({ id: RELEASE_ID, releaseBranch: RELEASE_BRANCH });

    assert.deepEqual(release, {
      id: RELEASE_ID, name: RELEASE_BRANCH, sourceBranch: 'dev', releaseBranch: RELEASE_BRANCH,
      targetBranch: 'main', status: 'preparing', blocked: false, blockReason: null,
      scopeLockedAt: null, prUrl: null, createdAt: release.createdAt, pushedAt: null,
    });
    const [event] = store.events.list({ kind: 'release_created' });
    assert.equal(event.actor, 'lead');
    assert.equal(event.rulesVersion, '1');
    assert.deepEqual(event.payload, { releaseId: RELEASE_ID });
  });
});

describe('release_scope и release_show', () => {
  it('набирает карточки в релиз и показывает их в release_show', () => {
    seedCard('k1');
    seedCard('k2');
    runtime.create({ id: RELEASE_ID, releaseBranch: RELEASE_BRANCH });

    const scoped = runtime.scope({ release: RELEASE_ID, cards: ['k1', 'k2'] });
    const view = runtime.show({ release: RELEASE_ID });

    assert.deepEqual(scoped.added.map((card) => card.id), ['k1', 'k2']);
    assert.deepEqual(view.cards.map((card) => card.id), ['k1', 'k2']);
    assert.equal(view.scopeLocked, false);
    assert.equal(view.active, false);
    assert.equal(store.cards.get('k1').releaseId, RELEASE_ID);
  });

  it('карточка другого релиза отклоняется', () => {
    seedCard('k1');
    runtime.create({ id: 'rel-a', releaseBranch: 'release-a' });
    runtime.create({ id: 'rel-b', releaseBranch: 'release-b' });
    runtime.scope({ release: 'rel-a', cards: ['k1'] });

    assert.equal(errorCode(() => runtime.scope({ release: 'rel-b', cards: ['k1'] })), 'CARD_IN_OTHER_RELEASE');
  });
});

describe('release_checks', () => {
  it('требует закреплённый скоуп', async () => {
    seedCard('k1');
    runtime.create({ id: RELEASE_ID, releaseBranch: RELEASE_BRANCH });
    runtime.scope({ release: RELEASE_ID, cards: ['k1'] });

    await assert.rejects(runtime.checks({ release: RELEASE_ID }), { code: ERROR_CODES.RELEASE_SCOPE_NOT_LOCKED });
  });

  it('прогоняет проверки, пишет прогоны и закрепляет скоуп', async () => {
    seedChecks();
    readyRelease();

    const result = await runtime.checks({ release: RELEASE_ID });

    assert.deepEqual(
      { ok: result.ok, passed: result.passed, failed: result.failed, failedRequired: result.failedRequired },
      { ok: true, passed: 2, failed: 0, failedRequired: [] },
    );
    assert.deepEqual(checkCalls, [{ release: RELEASE_ID, checks: ['tests', 'guard'] }]);
    assert.equal(store.releases.checks(RELEASE_ID).length, 2);
    assert.equal(store.releases.get(RELEASE_ID).status, 'running');
    assert.equal(typeof store.releases.get(RELEASE_ID).scopeLockedAt, 'string');
    assert.equal(eventKinds().filter((kind) => kind === 'gate_run').length, 2);
  });

  it('упавшая обязательная проверка делает прогон красным', async () => {
    seedChecks();
    readyRelease();
    checkResults = [{ name: 'tests', ok: false, numbers: { passed: 1, failed: 2 }, durationSec: 3 }];

    const result = await runtime.checks({ release: RELEASE_ID });

    assert.equal(result.ok, false);
    assert.deepEqual(result.failedRequired, ['tests']);
    assert.equal(eventKinds().filter((kind) => kind === 'gate_failed').length, 1);
  });
});

describe('release_block', () => {
  it('блокирует релиз с причиной и событием', () => {
    runtime.create({ id: RELEASE_ID, releaseBranch: RELEASE_BRANCH });

    const blocked = runtime.block({ release: RELEASE_ID, reason: 'стабилизация' });

    assert.equal(blocked.blocked, true);
    assert.equal(blocked.blockReason, 'стабилизация');
    const [event] = store.events.list({ kind: 'release_block' });
    assert.deepEqual(event.payload, { releaseId: RELEASE_ID, reason: 'стабилизация' });
    assert.equal(errorCode(() => runtime.block({ release: 'rel-nope' })), ERROR_CODES.RELEASE_NOT_FOUND);
  });
});

describe('release_unblock', () => {
  it('снимает блокировку и пишет release_unblock с прежней причиной', () => {
    runtime.create({ id: RELEASE_ID, releaseBranch: RELEASE_BRANCH });
    runtime.block({ release: RELEASE_ID, reason: 'стабилизация' });

    const unblocked = runtime.unblock({ release: RELEASE_ID });

    assert.equal(unblocked.blocked, false);
    assert.equal(unblocked.blockReason, null);
    assert.equal(store.releases.get(RELEASE_ID).blocked, false);
    const [event] = store.events.list({ kind: 'release_unblock' });
    assert.equal(event.actor, 'lead');
    assert.deepEqual(event.payload, { releaseId: RELEASE_ID, reason: 'стабилизация' });
  });

  it('незаблокированный релиз: флаг остаётся снятым, событие честно с reason null', () => {
    runtime.create({ id: RELEASE_ID, releaseBranch: RELEASE_BRANCH });

    const same = runtime.unblock({ release: RELEASE_ID });

    assert.equal(same.blocked, false);
    const [event] = store.events.list({ kind: 'release_unblock' });
    assert.deepEqual(event.payload, { releaseId: RELEASE_ID, reason: null });
  });

  it('неизвестный релиз - RELEASE_NOT_FOUND, агент потока - RELEASE_FORBIDDEN', () => {
    runtime.create({ id: RELEASE_ID, releaseBranch: RELEASE_BRANCH });

    assert.equal(errorCode(() => runtime.unblock({ release: 'rel-nope' })), ERROR_CODES.RELEASE_NOT_FOUND);
    assert.equal(
      errorCode(() => makeRuntime({ actor: 'agent' }).unblock({ release: RELEASE_ID })),
      ERROR_CODES.RELEASE_FORBIDDEN,
    );
  });
});

describe('release_cancel', () => {
  it('confirm обязателен: без него релиз не отменяется', () => {
    runtime.create({ id: RELEASE_ID, releaseBranch: RELEASE_BRANCH });

    assert.equal(errorCode(() => runtime.cancel({ release: RELEASE_ID })), ERROR_CODES.CONFIRM_REQUIRED);
    assert.equal(store.releases.get(RELEASE_ID).status, 'preparing');
    assert.equal(eventKinds().includes('release_cancelled'), false);
  });

  it('отменяет релиз и пишет release_cancelled', () => {
    runtime.create({ id: RELEASE_ID, releaseBranch: RELEASE_BRANCH });

    const cancelled = runtime.cancel({ release: RELEASE_ID, confirm: true });

    assert.equal(cancelled.status, 'cancelled');
    assert.equal(store.releases.get(RELEASE_ID).status, 'cancelled');
    const [event] = store.events.list({ kind: 'release_cancelled' });
    assert.deepEqual(event.payload, { releaseId: RELEASE_ID });
    assert.equal(event.actor, 'lead');
  });

  it('отмена заблокированного релиза снимает блок и пишет причину в release_cancelled', () => {
    runtime.create({ id: RELEASE_ID, releaseBranch: RELEASE_BRANCH });
    runtime.block({ release: RELEASE_ID, reason: 'стабилизация' });

    const cancelled = runtime.cancel({ release: RELEASE_ID, confirm: true });

    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.blocked, false);
    assert.equal(cancelled.blockReason, null);
    const [event] = store.events.list({ kind: 'release_cancelled' });
    assert.deepEqual(event.payload, { releaseId: RELEASE_ID, reason: 'стабилизация' });
  });

  it('повторная отмена - INVALID_STATE, неизвестный релиз - RELEASE_NOT_FOUND', () => {
    runtime.create({ id: RELEASE_ID, releaseBranch: RELEASE_BRANCH });
    runtime.cancel({ release: RELEASE_ID, confirm: true });

    assert.equal(errorCode(() => runtime.cancel({ release: RELEASE_ID, confirm: true })), ERROR_CODES.INVALID_STATE);
    assert.equal(errorCode(() => runtime.cancel({ release: 'rel-nope', confirm: true })), ERROR_CODES.RELEASE_NOT_FOUND);
  });

  it('агент потока не может отменить релиз: отказ подписан release_cancel, не release_show', () => {
    runtime.create({ id: RELEASE_ID, releaseBranch: RELEASE_BRANCH });
    const agentRuntime = makeRuntime({ actor: 'agent' });

    assert.throws(
      () => agentRuntime.cancel({ release: RELEASE_ID, confirm: true }),
      (error) => error.code === ERROR_CODES.RELEASE_FORBIDDEN
        && error.message.startsWith('release_cancel:')
        && !error.message.includes('release_show'),
    );
    assert.equal(store.releases.get(RELEASE_ID).status, 'preparing');
  });
});

describe('k5911: release_push пишет ci_green ветки и ПР', () => {
  it('зелёный CI ветки и ПР -> push, ci_green ветки, pr_created, ci_green ПР', async () => {
    const PR_URL = 'https://example.test/pr/11';
    store.settings.set('release.pushBy', 'auto');
    readyRelease();
    const ciProvider = {
      kind: 'manual',
      getBranchCi: async () => ({ status: 'green', sha: 'branch-sha', jobs: [], runUrl: null }),
      getPrCi: async () => ({ status: 'green', sha: 'pr-sha', jobs: [], runUrl: null }),
      createPr: async () => ({ url: PR_URL }),
      mergePr: async () => ({ merged: true }),
    };
    const pushed = [];
    const tool = makeRuntime({
      provider: ciProvider,
      pushBranch: async ({ branch }) => { pushed.push(branch); return { pushed: true, sha: 'branch-sha' }; },
    });

    const result = await tool.push({ release: RELEASE_ID, confirm: true });

    assert.equal(result.ok, true);
    assert.equal(result.prUrl, PR_URL);
    assert.equal(result.merged, false);
    assert.deepEqual(pushed, [RELEASE_BRANCH]);
    const greens = store.events.list({ kind: 'ci_green' }).sort((a, b) => a.id - b.id);
    assert.equal(greens.length, 2);
    assert.deepEqual(greens.map((event) => event.payload), [
      { branch: RELEASE_BRANCH, sha: 'branch-sha' },
      { branch: RELEASE_BRANCH, sha: 'pr-sha', prUrl: PR_URL },
    ]);
    assert.equal(store.events.list({ kind: 'push' }).length, 1);
    assert.equal(store.events.list({ kind: 'pr_created' }).length, 1);
  });
});
