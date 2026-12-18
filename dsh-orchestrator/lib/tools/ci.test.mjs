// Инструменты CI и проверок: статус через manual-провайдер и прогоны из store.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { createManualProvider } from '../git-provider/manual.mjs';
import { ProviderError } from '../git-provider/provider.mjs';
import { openStore } from '../store/index.mjs';
import { CiToolError, createCiTools } from './ci.mjs';

const PR = 'https://example.test/pr/7';
const RELEASE = 'rel-1';

let dir;
let store;
let provider;
let ci;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-tools-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
  store.cards.releases.create({
    id: RELEASE, name: 'Релиз', sourceBranch: 'dev', releaseBranch: 'release-1', targetBranch: 'main',
  });
  store.cards.create({ id: 'k1', columnId: 'todo', title: 'Карточка', releaseId: RELEASE });
  provider = createManualProvider();
  ci = createCiTools({ store, provider });
});

afterEach(() => {
  store?.close();
  store = null;
  ci = null;
  provider = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

const isCode = (code) => (error) => error instanceof CiToolError && error.code === code;

describe('ci_status', () => {
  it('ПР без введённого статуса - unknown, после setPrCi - red', async () => {
    const before = await ci.ciStatus({ pr: PR });
    assert.equal(before.status, 'unknown');
    assert.equal(before.panel, 'CI не проверен');
    assert.deepEqual(before.target, { pr: PR });

    provider.setPrCi(PR, 'red');
    const after = await ci.ciStatus({ pr: PR });
    assert.equal(after.status, 'red');
    assert.equal(after.panel, 'CI красный');
  });

  it('ветка читается через getBranchCi и отдаёт job-ы', async () => {
    provider.setBranchCi('main', {
      status: 'green', sha: 'abc123', jobs: [{ name: 'checks', status: 'completed', conclusion: 'success' }],
    });

    const result = await ci.ciStatus({ branch: 'main' });

    assert.equal(result.status, 'green');
    assert.equal(result.sha, 'abc123');
    assert.deepEqual(result.jobs.map((job) => job.name), ['checks']);
    assert.deepEqual(result.target, { branch: 'main' });
  });

  it('нужен ровно один из branch/pr', async () => {
    await assert.rejects(() => ci.ciStatus({}), isCode('INVALID_ARGUMENT'));
    await assert.rejects(() => ci.ciStatus({ branch: 'main', pr: PR }), isCode('INVALID_ARGUMENT'));
    await assert.rejects(() => ci.ciStatus({ branch: '  ' }), isCode('INVALID_ARGUMENT'));
  });

  it('ошибка провайдера - PROVIDER_ERROR с исходным кодом', async () => {
    const broken = {
      getBranchCi: async () => { throw new ProviderError('NETWORK', 'нет сети'); },
    };
    const tool = createCiTools({ store, provider: broken });

    await assert.rejects(
      () => tool.ciStatus({ branch: 'main' }),
      (error) => error instanceof CiToolError && error.code === 'PROVIDER_ERROR' && error.providerCode === 'NETWORK',
    );
  });
});

describe('check_run', () => {
  it('по карточке: прогоны релиза, события проверок и этапов', () => {
    store.cards.releases.addCheckRun({
      releaseId: RELEASE, name: 'unit', ok: true, numbers: { passed: 12 }, durationSec: 5, ts: '2026-01-01T10:00:00.000Z',
    });
    store.events.append({
      kind: 'gate_failed', ts: '2026-01-01T11:00:00.000Z', actor: 'system',
      payload: { name: 'guard', ok: false, numbers: { failed: 2 }, releaseId: RELEASE },
    });
    store.events.append({
      kind: 'stage', ts: '2026-01-01T12:00:00.000Z', cardId: 'k1', actor: 'agent', payload: { stage: 'tests', sec: 30 },
    });

    const result = ci.checkRun({ card: 'k1' });

    assert.deepEqual(result.scope, { card: 'k1', release: RELEASE, stage: null });
    assert.deepEqual(result.results.map((item) => item.name ?? item.stage), ['unit', 'guard', 'tests']);
    assert.equal(result.passed, 1);
    assert.equal(result.failed, 1);
  });

  it('stage фильтрует события этапов карточки', () => {
    store.events.append({ kind: 'stage', ts: '2026-01-01T10:00:00.000Z', cardId: 'k1', actor: 'agent', payload: { stage: 'code', sec: 10 } });
    store.events.append({ kind: 'stage', ts: '2026-01-01T11:00:00.000Z', cardId: 'k1', actor: 'agent', payload: { stage: 'tests', sec: 20 } });

    const result = ci.checkRun({ card: 'k1', stage: 'tests' });

    assert.deepEqual(result.results.map((item) => item.stage), ['tests']);
    assert.equal(result.results[0].sec, 20);
  });

  it('нет данных, неизвестная карточка или релиз - INVALID_ARGUMENT', () => {
    store.cards.create({ id: 'k2', columnId: 'todo', title: 'Без релиза' });

    assert.throws(() => ci.checkRun({}), isCode('INVALID_ARGUMENT'));
    assert.throws(() => ci.checkRun({ card: 'k1' }), isCode('INVALID_ARGUMENT'));
    assert.throws(() => ci.checkRun({ card: 'k2' }), isCode('INVALID_ARGUMENT'));
    assert.throws(() => ci.checkRun({ card: 'nope' }), isCode('INVALID_ARGUMENT'));
    assert.throws(() => ci.checkRun({ release: 'rel-nope' }), isCode('INVALID_ARGUMENT'));
  });
});

describe('конфигурация', () => {
  it('без provider - CONFIG, без store - CONFIG, чужой актор - INVALID_ARGUMENT', async () => {
    const withoutProvider = createCiTools({ store });

    await assert.rejects(() => withoutProvider.ciStatus({ branch: 'main' }), isCode('CONFIG'));
    assert.throws(() => createCiTools({}), isCode('CONFIG'));
    assert.throws(() => createCiTools({ store, actor: 'chef' }), isCode('INVALID_ARGUMENT'));
  });
});
