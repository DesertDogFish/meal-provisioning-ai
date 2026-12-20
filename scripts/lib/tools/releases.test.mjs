// k4798: релизный сервис - репозиторий релизов и инструменты release_*.
// Каждый тест работает на временной БД и фейковом GitProvider: прямого git и сети нет.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openStore } from '../../../dsh-orchestrator/lib/store/index.mjs';
import { createReleasesRepository } from '../../../dsh-orchestrator/lib/store/releases.mjs';
import { ERROR_CODES, ReleaseToolError, createReleaseTools } from '../../../dsh-orchestrator/lib/tools/releases.mjs';

const RULES = 'test-rules-1';
const NOW = new Date('2026-12-17T12:00:00.000Z');
const RELEASE_ID = 'rel-2026-12-17';
const RELEASE_BRANCH = 'release-2026-12-17';
const COLUMNS = [
  { id: 'triage', title: 'Triage', position: 0 },
  { id: 'todo', title: 'Todo', position: 1 },
  { id: 'in_progress', title: 'In Progress', position: 2 },
  { id: 'review', title: 'Review', position: 3 },
  { id: 'testing', title: 'Testing', position: 4 },
  { id: 'pre_release', title: 'Pre-release', position: 5 },
  { id: 'done', title: 'Done', position: 6 },
  { id: 'archive', title: 'Archive', position: 7 },
];

/** Фейковый GitProvider (§12.5): статусы CI задаются тестом, вызовы и ПР записываются. */
function fakeProvider() {
  const branchCi = new Map();
  const prCi = new Map();
  const calls = [];
  const prs = [];
  const merged = [];
  const ci = (status) => ({ status, sha: 'sha-' + status, jobs: [], runUrl: null, reason: null });
  return {
    branchCi,
    prCi,
    calls,
    prs,
    merged,
    prCiDefault: 'green',
    setBranchCi: (branch, status) => branchCi.set(branch, ci(status)),
    setPrCi: (url, status) => prCi.set(url, ci(status)),
    async getBranchCi(branch) {
      calls.push(['getBranchCi', branch]);
      return branchCi.get(branch) ?? ci('green');
    },
    async getPrCi(url) {
      calls.push(['getPrCi', url]);
      return prCi.get(url) ?? ci(this.prCiDefault);
    },
    async createPr({ from, to, title, body }) {
      calls.push(['createPr', from, to]);
      const pr = { url: 'https://example.test/pull/' + (prs.length + 1), from, to, title, body };
      prs.push(pr);
      return { url: pr.url };
    },
    async mergePr(url) {
      calls.push(['mergePr', url]);
      merged.push(url);
      return { merged: true };
    },
  };
}

let dir;
let store;
let releases;
let provider;
let tools;
let pushCalls;
let checkCalls;
let checkResults;

const pushAdapter = async (args) => {
  pushCalls.push(args);
  return { pushed: true, sha: 'sha-1' };
};

const runChecksAdapter = async ({ release, checks }) => {
  checkCalls.push({ release: release.id, checks: checks.map((check) => check.name) });
  return checks.map((check) => checkResults.find((result) => result.name === check.name)
    ?? { name: check.name, ok: true, numbers: { passed: 10, failed: 0 }, durationSec: 1 });
};

const makeTools = (overrides = {}) => createReleaseTools({
  store,
  releases,
  provider,
  pushBranch: pushAdapter,
  runChecks: runChecksAdapter,
  actor: 'lead',
  rulesVersion: RULES,
  now: () => NOW,
  ...overrides,
});

/** Ошибка инструмента с ожидаемым машинным кодом. */
function expectCode(run, code) {
  let caught = null;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ReleaseToolError);
  expect(caught.code).toBe(code);
  return caught;
}

const eventKinds = () => store.events.list({ limit: 1000 }).map((event) => event.kind);
const seedCard = (id, columnId = 'todo') => store.cards.create({ id, columnId, title: 'Карточка ' + id });
const moveCard = (id, columnId) => store.cards.update(id, { columnId });

/** Проверки релиза из настроек: две обязательные, база проекта. */
const seedChecks = () => store.settings.set('release.checks', [
  { name: 'tests', command: 'npm run test', required: true, timeoutMin: 10 },
  { name: 'guard', command: 'node scripts/guard.mjs --strict', required: true, timeoutMin: 5 },
]);

/** Готовый к пушу релиз: карточки набраны и доведены до Pre-release. */
function readyRelease({ id = RELEASE_ID, releaseBranch = RELEASE_BRANCH, cardIds = ['k1'] } = {}) {
  for (const cardId of cardIds) if (!store.cards.get(cardId)) seedCard(cardId);
  const release = tools.create({ id, releaseBranch, targetBranch: 'main' });
  tools.scope({ release: id, cards: cardIds });
  for (const cardId of cardIds) moveCard(cardId, 'pre_release');
  return release;
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-tools-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  for (const column of COLUMNS) store.columns.save(column);
  releases = createReleasesRepository(store);
  provider = fakeProvider();
  pushCalls = [];
  checkCalls = [];
  checkResults = [];
  tools = makeTools();
});

afterEach(() => {
  store?.close();
  store = null;
  releases = null;
  provider = null;
  tools = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

describe('release_create', () => {
  it('берёт ветки из настроек и пишет release_created с actor и rules_version', () => {
    store.settings.set('release.sourceBranch', 'dev');

    const release = tools.create({});

    expect(release).toMatchObject({
      id: RELEASE_ID, name: RELEASE_BRANCH, sourceBranch: 'dev', releaseBranch: RELEASE_BRANCH,
      targetBranch: 'main', status: 'preparing', blocked: false,
    });
    const [event] = store.events.list({ kind: 'release_created' });
    expect(event).toMatchObject({ actor: 'lead', rulesVersion: RULES });
    expect(event.payload).toEqual({ releaseId: RELEASE_ID });
  });

  it('id не повторяется: второй релиз того же дня получает суффикс', () => {
    expect(tools.create({}).id).toBe(RELEASE_ID);
    expect(tools.create({}).id).toBe(RELEASE_ID + '-2');
  });

  it('одинаковые release- и target-ветки отклоняются', () => {
    expect(() => tools.create({ releaseBranch: 'main', targetBranch: 'main' })).toThrow(/различаться/);
  });
});

describe('release_scope', () => {
  it('набирает карточки и пишет одно событие release_add на набор', () => {
    seedCard('k1');
    seedCard('k2');
    tools.create({ id: RELEASE_ID });

    const result = tools.scope({ release: RELEASE_ID, cards: ['k1', 'k2'] });

    expect(result.added.map((card) => card.id)).toEqual(['k1', 'k2']);
    expect(store.cards.get('k1').releaseId).toBe(RELEASE_ID);
    const [event] = store.events.list({ kind: 'release_add' });
    expect(event.payload).toMatchObject({ releaseId: RELEASE_ID, cards: ['k1', 'k2'] });
  });

  it('карточка другого релиза и неизвестная карточка отклоняются', () => {
    seedCard('k1');
    tools.create({ id: 'rel-a', releaseBranch: 'release-a' });
    tools.create({ id: 'rel-b', releaseBranch: 'release-b' });
    tools.scope({ release: 'rel-a', cards: ['k1'] });

    expectCode(() => tools.scope({ release: 'rel-b', cards: ['k1'] }), 'CARD_IN_OTHER_RELEASE');
    expectCode(() => tools.scope({ release: 'rel-b', cards: ['k999'] }), 'CARD_NOT_FOUND');
    expect(store.cards.get('k1').releaseId).toBe('rel-a');
  });

  it('пустой список карточек отклоняется', () => {
    tools.create({ id: RELEASE_ID });
    expect(() => tools.scope({ release: RELEASE_ID, cards: [] })).toThrow(/cards/);
  });
});

describe('scope lock', () => {
  it('не закреплён, пока карточка релиза в работе; закреплён, когда все в Pre-release', () => {
    seedCard('k1');
    tools.create({ id: RELEASE_ID });
    tools.scope({ release: RELEASE_ID, cards: ['k1'] });

    expect(releases.scopeLocked(RELEASE_ID)).toMatchObject({ locked: false });
    moveCard('k1', 'in_progress');
    expect(releases.scopeLocked(RELEASE_ID).locked).toBe(false);
    moveCard('k1', 'pre_release');
    expect(releases.scopeLocked(RELEASE_ID)).toMatchObject({ locked: true, reason: null });
  });

  it('пустой релиз не закреплён', () => {
    tools.create({ id: RELEASE_ID });
    expect(releases.scopeLocked(RELEASE_ID)).toMatchObject({ locked: false, reason: 'в релизе нет карточек' });
  });
});

describe('release_checks', () => {
  it('требует закреплённый скоуп', async () => {
    seedCard('k1');
    tools.create({ id: RELEASE_ID });
    tools.scope({ release: RELEASE_ID, cards: ['k1'] });

    await expect(tools.checks({ release: RELEASE_ID })).rejects.toMatchObject({ code: ERROR_CODES.RELEASE_SCOPE_NOT_LOCKED });
  });

  it('прогоняет проверки, пишет прогоны и события, закрепляет скоуп', async () => {
    seedChecks();
    readyRelease();

    const result = await tools.checks({ release: RELEASE_ID });

    expect(result).toMatchObject({ ok: true, passed: 2, failed: 0, failedRequired: [] });
    expect(checkCalls).toEqual([{ release: RELEASE_ID, checks: ['tests', 'guard'] }]);
    expect(releases.checks(RELEASE_ID)).toHaveLength(2);
    expect(eventKinds()).toEqual(expect.arrayContaining(['gate_run', 'gate_run']));
    expect(releases.get(RELEASE_ID)).toMatchObject({ status: 'running', scopeLockedAt: expect.any(String) });
  });

  it('упавшая обязательная проверка делает прогон красным', async () => {
    seedChecks();
    readyRelease();
    checkResults = [{ name: 'tests', ok: false, numbers: { passed: 1, failed: 2 }, durationSec: 3 }];

    const result = await tools.checks({ release: RELEASE_ID });

    expect(result).toMatchObject({ ok: false, failedRequired: ['tests'], passed: 1, failed: 1 });
    expect(eventKinds()).toContain('gate_failed');
  });

  it('без исполнителя проверок честный отказ CONFIG', async () => {
    readyRelease();
    tools = makeTools({ runChecks: undefined });

    await expect(tools.checks({ release: RELEASE_ID })).rejects.toMatchObject({ code: ERROR_CODES.CONFIG });
  });
});

describe('release_push', () => {
  beforeEach(() => {
    seedChecks();
    // Пуш оркестратора разрешён настройкой (auto); тест прав выставляет release.pushBy сам.
    store.settings.set('release.pushBy', 'auto');
  });

  it('confirm обязателен', async () => {
    readyRelease();
    await expect(tools.push({ release: RELEASE_ID })).rejects.toMatchObject({ code: ERROR_CODES.CONFIRM_REQUIRED });
    expect(pushCalls).toHaveLength(0);
  });

  it('требует закреплённый скоуп и зелёные обязательные проверки', async () => {
    seedCard('k1');
    tools.create({ id: RELEASE_ID });
    tools.scope({ release: RELEASE_ID, cards: ['k1'] });
    await expect(tools.push({ release: RELEASE_ID, confirm: true })).rejects.toMatchObject({ code: ERROR_CODES.RELEASE_SCOPE_NOT_LOCKED });

    moveCard('k1', 'pre_release');
    await expect(tools.push({ release: RELEASE_ID, confirm: true })).rejects.toMatchObject({ code: ERROR_CODES.RELEASE_CHECKS_FAILED });

    checkResults = [{ name: 'guard', ok: false }];
    await tools.checks({ release: RELEASE_ID });
    await expect(tools.push({ release: RELEASE_ID, confirm: true })).rejects.toMatchObject({ code: ERROR_CODES.RELEASE_CHECKS_FAILED });
  });

  it('полный уголок: scope lock -> checks -> push -> PR -> merge', async () => {
    store.settings.set('release.autoMergePr', true);
    readyRelease();
    await tools.checks({ release: RELEASE_ID });

    const result = await tools.push({ release: RELEASE_ID, confirm: true });

    expect(result).toMatchObject({ ok: true, pushed: true, merged: true });
    expect(pushCalls).toEqual([expect.objectContaining({ branch: RELEASE_BRANCH, remote: 'origin' })]);
    expect(provider.prs).toHaveLength(1);
    expect(provider.prs[0]).toMatchObject({ from: RELEASE_BRANCH, to: 'main' });
    expect(provider.merged).toEqual([provider.prs[0].url]);
    expect(releases.get(RELEASE_ID)).toMatchObject({ status: 'done', prUrl: provider.prs[0].url, pushedAt: NOW.toISOString() });
    expect(eventKinds()).toEqual(expect.arrayContaining(['push', 'pr_created', 'pr_merged']));
  });

  it('без autoMergePr останавливается на созданном ПР', async () => {
    readyRelease();
    await tools.checks({ release: RELEASE_ID });

    const result = await tools.push({ release: RELEASE_ID, confirm: true });

    expect(result).toMatchObject({ ok: true, pushed: true, merged: false, prUrl: provider.prs[0].url });
    expect(provider.merged).toEqual([]);
    expect(releases.get(RELEASE_ID)).toMatchObject({ status: 'pushing', prUrl: provider.prs[0].url });
  });

  it('второй активный релиз блокирует релиз до пуша', async () => {
    readyRelease({ id: 'rel-a', releaseBranch: 'release-a', cardIds: ['k1'] });
    readyRelease({ id: 'rel-b', releaseBranch: 'release-b', cardIds: ['k2'] });

    await tools.checks({ release: 'rel-a' });
    await tools.push({ release: 'rel-a', confirm: true });
    await tools.checks({ release: 'rel-b' });
    const result = await tools.push({ release: 'rel-b', confirm: true });

    expect(releases.active().id).toBe('rel-a');
    expect(result).toMatchObject({ ok: false, code: ERROR_CODES.RELEASE_ACTIVE_CONFLICT, blockedBy: 'rel-a' });
    expect(releases.get('rel-b')).toMatchObject({ blocked: true, blockReason: 'другой активный релиз: rel-a' });
    expect(pushCalls.filter((call) => call.branch === 'release-b')).toHaveLength(0);
    expect(eventKinds()).toContain('release_block');
  });

  it('release.pushBy: владелец пушит всегда, оркестратор - при orchestrator|auto, owner - только владелец', async () => {
    readyRelease({ id: 'rel-1', releaseBranch: 'release-1', cardIds: ['k1'] });
    store.settings.set('release.pushBy', 'owner');
    await tools.checks({ release: 'rel-1' });
    await expect(tools.push({ release: 'rel-1', confirm: true })).rejects.toMatchObject({ code: ERROR_CODES.RELEASE_FORBIDDEN });

    const userTools = makeTools({ actor: 'user' });
    expect(await userTools.push({ release: 'rel-1', confirm: true })).toMatchObject({ ok: true, pushed: true });
    releases.setStatus('rel-1', 'done');

    readyRelease({ id: 'rel-2', releaseBranch: 'release-2', cardIds: ['k2'] });
    await tools.checks({ release: 'rel-2' });
    store.settings.set('release.pushBy', 'orchestrator');
    expect(await tools.push({ release: 'rel-2', confirm: true })).toMatchObject({ ok: true, pushed: true });
    releases.setStatus('rel-2', 'done');

    readyRelease({ id: 'rel-3', releaseBranch: 'release-3', cardIds: ['k3'] });
    await tools.checks({ release: 'rel-3' });
    store.settings.set('release.pushBy', 'auto');
    expect(await tools.push({ release: 'rel-3', confirm: true })).toMatchObject({ ok: true, pushed: true });

    // 'agent' - прежнее значение вне реестра O.6: настройка его не принимает.
    expect(() => store.settings.set('release.pushBy', 'agent')).toThrow(/release\.pushBy/);
  });

  it('красный CI ветки не создаёт ПР', async () => {
    readyRelease();
    await tools.checks({ release: RELEASE_ID });
    provider.setBranchCi(RELEASE_BRANCH, 'red');

    const result = await tools.push({ release: RELEASE_ID, confirm: true });

    expect(result).toMatchObject({ ok: false, code: ERROR_CODES.CI_RED });
    expect(provider.prs).toHaveLength(0);
    expect(eventKinds()).toContain('ci_red');
  });

  it('красный CI ПР не мержит', async () => {
    store.settings.set('release.autoMergePr', true);
    readyRelease();
    await tools.checks({ release: RELEASE_ID });
    provider.prCiDefault = 'red';

    const result = await tools.push({ release: RELEASE_ID, confirm: true });

    expect(result).toMatchObject({ ok: false, code: ERROR_CODES.PR_CI_RED });
    expect(provider.merged).toEqual([]);
    expect(eventKinds()).toContain('pr_ci_red');
  });

  it('заблокированный релиз не пушится', async () => {
    readyRelease();
    await tools.checks({ release: RELEASE_ID });
    tools.block({ release: RELEASE_ID, reason: 'стабилизация' });

    await expect(tools.push({ release: RELEASE_ID, confirm: true })).rejects.toMatchObject({ code: ERROR_CODES.RELEASE_BLOCKED });
  });
});

describe('release_block и release_show', () => {
  it('блокирует релиз с причиной и событием', () => {
    tools.create({ id: RELEASE_ID });

    const blocked = tools.block({ release: RELEASE_ID, reason: 'стабилизация' });

    expect(blocked).toMatchObject({ blocked: true, blockReason: 'стабилизация' });
    const [event] = store.events.list({ kind: 'release_block' });
    expect(event.payload).toMatchObject({ releaseId: RELEASE_ID, reason: 'стабилизация' });
    expectCode(() => tools.block({ release: 'rel-nope' }), ERROR_CODES.RELEASE_NOT_FOUND);
  });

  it('отдаёт карточки, прогоны проверок, скоуп и активность', async () => {
    seedChecks();
    store.settings.set('release.pushBy', 'auto');
    readyRelease();
    await tools.checks({ release: RELEASE_ID });

    const view = tools.show({ release: RELEASE_ID });
    expect(view.cards.map((card) => card.id)).toEqual(['k1']);
    expect(view.checks).toHaveLength(2);
    expect(view).toMatchObject({ scopeLocked: true, active: false });

    await tools.push({ release: RELEASE_ID, confirm: true });
    expect(tools.show({ release: RELEASE_ID }).active).toBe(true);
  });
});

describe('права и сборка инструментов', () => {
  it('агент не может release_*', async () => {
    readyRelease();
    const agentTools = makeTools({ actor: 'agent' });

    expectCode(() => agentTools.create({}), ERROR_CODES.RELEASE_FORBIDDEN);
    expectCode(() => agentTools.scope({ release: RELEASE_ID, cards: ['k1'] }), ERROR_CODES.RELEASE_FORBIDDEN);
    expectCode(() => agentTools.block({ release: RELEASE_ID }), ERROR_CODES.RELEASE_FORBIDDEN);
    expectCode(() => agentTools.show({ release: RELEASE_ID }), ERROR_CODES.RELEASE_FORBIDDEN);
    await expect(agentTools.checks({ release: RELEASE_ID })).rejects.toMatchObject({ code: ERROR_CODES.RELEASE_FORBIDDEN });
    await expect(agentTools.push({ release: RELEASE_ID, confirm: true })).rejects.toMatchObject({ code: ERROR_CODES.RELEASE_FORBIDDEN });
  });

  it('проверяет store, репозиторий, провайдера, актора и rulesVersion', () => {
    expect(() => createReleaseTools({})).toThrow(/store/);
    expect(() => createReleaseTools({ store, releases })).toThrow(/provider/);
    expect(() => createReleaseTools({ store, releases, provider, actor: 'root' })).toThrow(/actor/);
    expect(() => createReleaseTools({ store, releases, provider, rulesVersion: ' ' })).toThrow(/rulesVersion/);
    expect(() => createReleaseTools({ store, releases: {}, provider })).toThrow(/releases/);
  });
});
