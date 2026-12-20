// k4687/k4765: flow-runner - событие двигает карточку через движок флоу и store.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import {
  FLOW_EVENT, advance, applyEvent, evaluateChecks, flowForCard, manualMove, restoreState,
} from './flow-runner.mjs';
import { DEFAULT_FLOW_TYPES } from './flow-engine/flow-defaults.mjs';
import { preset } from './flow-engine/presets.mjs';
import { openStore } from './store/index.mjs';

const CARD = 'k4765';
const COLUMNS = ['todo', 'in_progress', 'review', 'testing', 'pre_release', 'done']
  .map((id, position) => ({ id, title: id, position }));
const TYPES = {
  'flow.types': [
    { name: 'feat', color: '#111111', preset: 'full', testing: true, needsImages: false },
    { name: 'bug', color: '#111111', preset: 'full', testing: false, needsImages: false },
    { name: 'docs', color: '#111111', preset: 'lite', testing: false, needsImages: false },
    { name: 'process', color: '#111111', preset: 'standard', testing: false, needsImages: false },
  ],
};
const MANUAL = { ...TYPES, 'flow.manualMode': true };

let dir;
let store;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  for (const column of COLUMNS) store.columns.save(column);
});

afterEach(() => {
  store?.close();
  store = null;
  dir = null;
});

const newCard = (extra = {}) => store.cards.create({
  id: CARD, columnId: 'todo', title: 'Событие двигает карточку', type: 'feat', ...extra,
});
const apply = (params = {}) => applyEvent({ store, cardId: CARD, actor: 'lead', ...params });
const card = () => store.cards.get(CARD);
const events = (kind) => store.events.list({ cardId: CARD, ...(kind ? { kind } : {}) });
const flowEvents = () => events(FLOW_EVENT).reverse();
const seed = (kind, payload, extra = {}) => store.events.append({ kind, cardId: CARD, actor: 'agent', payload, ...extra });

describe('flowForCard: пресет типа из flow.types[]', () => {
  it('тип карточки маппится на пресет настройкой', () => {
    assert.equal(flowForCard({ type: 'feat' }, TYPES).id, 'full');
    assert.equal(flowForCard({ type: 'docs' }, TYPES).id, 'lite');
    assert.equal(flowForCard({ type: 'process' }, TYPES).id, 'standard');
  });

  it('тип - не имя пресета: "lite" без записи в flow.types[] не выбирает пресет', () => {
    assert.equal(flowForCard({ type: 'lite' }, {}).id, 'standard');
    assert.equal(flowForCard({ type: 'unknown' }, {}).id, 'standard');
    assert.equal(flowForCard(null, {}).id, 'standard');
  });

  it('без flow.types[] действуют дефолты пакета: feat - full с testing (k5990)', () => {
    const flow = flowForCard({ type: 'feat' }, {});
    assert.equal(flow.id, 'full');
    assert.ok(flow.stages.testing);
  });

  it('testing=false деградирует full до standard, а не ломает загрузку', () => {
    assert.equal(flowForCard({ type: 'feat' }, TYPES).id, 'full');
    assert.equal(flowForCard({ type: 'bug' }, TYPES).id, 'standard');
    assert.equal(flowForCard({ type: 'docs' }, TYPES).id, 'lite');
  });

  it('rulesVersion одинаков до и после материализации дефолтов в store (k5990)', () => {
    newCard({ type: 'feat' });
    apply({ event: 'start' });
    const before = flowEvents().at(-1).rulesVersion;

    store.settings.set('flow.types', DEFAULT_FLOW_TYPES);
    apply({ event: 'accept' });

    assert.equal(flowEvents().at(-1).rulesVersion, before);
  });

  it('manualMode - трансформация поверх выбранного пресета', () => {
    const flow = flowForCard({ type: 'feat' }, MANUAL);
    assert.equal(flow.id, 'full');
    assert.equal(flow.stages.coding.attention, 'owner');
    assert.equal(flow.stages.testing.attention, 'owner');
    assert.equal(flow.stages.todo.attention, 'auto');
    assert.equal(flowForCard({ type: 'feat' }, TYPES).stages.coding.attention, 'auto');
  });
});

describe('applyEvent: auto-этап', () => {
  beforeEach(() => newCard({ type: 'process' })); // standard, пресет без owner

  it('двигается без decision и пишет пару колонок и flow_transition', () => {
    const result = apply({ event: 'start' });

    assert.partialDeepStrictEqual(result, { ok: true, moved: true, from: 'todo', to: 'coding', column: { from: 'todo', to: 'in_progress' } });
    assert.equal(card().columnId, 'in_progress');
    assert.equal(card().status, 'waiting');
    const enter = events('column_enter').at(-1);
    const { reason: enterReason, ...enterRest } = enter.payload;
    assert.deepEqual(enterRest, { from: 'todo', to: 'in_progress' });
    assert.match(enterReason, /флоу: todo → coding/);
    const transition = flowEvents().at(-1);
    assert.deepEqual(transition.payload, { from: 'todo', to: 'coding', event: 'start', decision: null, actor: 'lead', preset: 'standard' });
  });

  it('без события идёт по переходу по умолчанию', () => {
    assert.partialDeepStrictEqual(apply({}), { ok: true, moved: true, to: 'coding' });
  });

  it('неизвестное событие не двигает карточку и ничего не пишет', () => {
    apply({ event: 'start' });
    const before = events().length;

    const result = apply({ event: 'nonsense' });

    assert.equal(result.ok, false);
    assert.match(result.reason, /неизвестное событие «nonsense»/);
    assert.equal(card().columnId, 'in_progress');
    assert.equal(events().length, before);
  });

  it('неизвестная карточка - отказ без записи', () => {
    assert.deepEqual(applyEvent({ store, cardId: 'k404', event: 'start' }),
      { ok: false, reason: 'карточка «k404» не найдена', state: null });
  });

  it('финальный этап отклоняет события, кроме manual_move', () => {
    manualMove({ store, cardId: CARD, toColumn: 'done', actor: 'user' });

    assert.partialDeepStrictEqual(apply({ event: 'complete', decision: 'accept' }),
      { ok: false, reason: 'карточка завершена', state: { stage: 'done' } });
  });

  it('невалидный актор - TypeError', () => {
    assert.throws(() => apply({ event: 'start', actor: 'owner' }), /actor: одно из user\|lead\|agent\|system/);
  });

  it('actor пишется в колонку события, а не в agent', () => {
    apply({ event: 'start', actor: 'user' });
    const transition = flowEvents().at(-1);
    assert.equal(transition.actor, 'user');
    assert.equal(transition.agent, null);
    assert.equal(transition.payload.actor, 'user');
    assert.equal(events('column_enter').at(-1).actor, 'user');
  });

  it('кривые настройки - TypeError, а не тихий пропуск', () => {
    assert.throws(() => apply({ event: 'start', settings: 'нет' }), /flow\.settings/);
  });

  it('advance: decision block не двигает этап', () => {
    const state = { stage: 'coding' };
    assert.deepEqual(advance(preset('standard'), state, { event: 'submit', decision: 'block' }), state);
  });
});

describe('applyEvent: дефолтный feat идёт full с testing (k5990)', () => {
  beforeEach(() => newCard({ type: 'feat' }));

  it('todo → coding → review → testing → done без flow.types в store', () => {
    assert.equal(apply({ event: 'start' }).to, 'coding');
    assert.equal(apply({ event: 'accept' }).to, 'review');
    assert.equal(apply({ event: 'accept' }).to, 'testing');
    assert.equal(card().columnId, 'testing');
    const done = apply({ event: 'accept' });
    assert.equal(done.to, 'done');
    assert.equal(card().columnId, 'done');
    assert.equal(card().status, 'done');
  });
});

describe('applyEvent: k6000 режим карточки реально работает и виден в событиях', () => {
  it('bug идёт quick: todo → coding → done без этапа review, preset в каждом переходе', () => {
    newCard({ type: 'bug' });

    assert.equal(apply({ event: 'start' }).to, 'coding');
    assert.equal(flowEvents().at(-1).payload.preset, 'quick');
    const done = apply({ event: 'accept' });

    assert.deepEqual([done.from, done.to], ['coding', 'done']);
    assert.equal(card().columnId, 'done');
    assert.equal(card().status, 'done');
    assert.equal(flowEvents().at(-1).payload.preset, 'quick');
    assert.equal(flowEvents().some((event) => event.payload.to === 'review'), false);
  });

  it('docs-карточка идёт lite, feat - full с testing; тип решает пресет, не текст', () => {
    newCard({ type: 'docs' });
    assert.equal(apply({ event: 'start' }).to, 'coding');
    assert.equal(flowEvents().at(-1).payload.preset, 'lite');

    const featCard = store.cards.create({ id: 'k6001', columnId: 'todo', title: 'баг в тексте', type: 'feat' });
    const feat = applyEvent({ store, cardId: featCard.id, actor: 'lead', event: 'start' });
    assert.equal(feat.to, 'coding');
    const transition = store.events.list({ cardId: featCard.id, kind: FLOW_EVENT }).at(-1);
    assert.equal(transition.payload.preset, 'full');
  });
});

describe('applyEvent: owner-этап (manualMode)', () => {
  beforeEach(() => {
    newCard();
    apply({ event: 'start', settings: MANUAL }); // coding, owner
  });

  it('без decision не двигается и НИЧЕГО не меняет', () => {
    const before = events().length;

    assert.partialDeepStrictEqual(apply({ event: 'submit', settings: MANUAL }), {
      ok: false,
      reason: 'нужно решение оркестратора',
      state: { stage: 'coding' },
    });
    assert.equal(card().columnId, 'in_progress');
    assert.equal(events().length, before);
  });

  it('accept двигает вперёд через review', () => {
    assert.partialDeepStrictEqual(apply({ event: 'submit', decision: 'accept', settings: MANUAL }),
      { ok: true, moved: true, from: 'coding', to: 'review', column: { from: 'in_progress', to: 'review' } });
    assert.equal(card().columnId, 'review');
  });

  it('return ревьюера возвращает в coding по таблице', () => {
    apply({ event: 'submit', decision: 'accept', settings: MANUAL }); // review

    assert.partialDeepStrictEqual(apply({ event: 'approve', decision: 'return', settings: MANUAL }),
      { ok: true, moved: true, from: 'review', to: 'coding', column: { from: 'review', to: 'in_progress' } });
    assert.partialDeepStrictEqual(flowEvents().at(-1).payload, { from: 'review', to: 'coding', decision: 'return' });
  });

  it('возврат тестера идёт в coding, а не в review', () => {
    apply({ event: 'submit', decision: 'accept', settings: MANUAL }); // review
    apply({ event: 'approve', decision: 'accept', settings: MANUAL }); // testing
    assert.equal(card().columnId, 'testing');

    assert.partialDeepStrictEqual(apply({ event: 'pass', decision: 'return', settings: MANUAL }),
      { ok: true, moved: true, from: 'testing', to: 'coding', column: { from: 'testing', to: 'in_progress' } });
  });

  it('block ставит status=blocked с причиной и пишет status_change вместо перехода', () => {
    const transitions = flowEvents().length;

    const result = apply({ event: 'submit', decision: 'block', reason: 'ждём решение', settings: MANUAL });

    assert.partialDeepStrictEqual(result, { ok: true, blocked: true, moved: false });
    assert.equal(card().columnId, 'in_progress');
    assert.equal(card().status, 'blocked');
    assert.equal(card().blockedReason, 'ждём решение');
    assert.equal(flowEvents().length, transitions);
    assert.deepEqual(events('status_change').at(-1).payload, { from: 'waiting', to: 'blocked', reason: 'manual' });
  });

  it('событие block применяется без decision и от агента (intake §9.5)', () => {
    const result = apply({ event: 'block', actor: 'agent', reason: 'нет доступа', settings: MANUAL });

    assert.partialDeepStrictEqual(result, { ok: true, blocked: true });
    assert.equal(card().status, 'blocked');
    assert.equal(card().blockedReason, 'нет доступа');
  });

  it('accept после block снимает пометку и двигает', () => {
    apply({ event: 'submit', decision: 'block', settings: MANUAL });

    assert.partialDeepStrictEqual(apply({ event: 'submit', decision: 'accept', settings: MANUAL }),
      { ok: true, moved: true, to: 'review' });
    assert.equal(card().blockedReason, null);
    assert.equal(card().status, 'waiting');
  });

  it('неизвестное решение - TypeError', () => {
    assert.throws(() => apply({ event: 'submit', decision: 'maybe', settings: MANUAL }), /неизвестное решение «maybe»/);
  });

  it('decision на auto-этапе разрешён только manual_override актора user/lead', () => {
    // coding - auto в базовом пресете: агент не форсирует решение, оркестратор - может
    const byAgent = apply({ event: 'submit', decision: 'accept', actor: 'agent' });
    assert.equal(byAgent.ok, false);
    assert.match(byAgent.reason, /manual_override/);
    assert.partialDeepStrictEqual(apply({ event: 'submit', decision: 'accept', actor: 'lead' }),
      { ok: true, moved: true, to: 'review' });
  });
});

describe('applyEvent: k5907 фактические переходы без обязательных артефактов', () => {
  beforeEach(() => newCard({ type: 'process', commitRef: 'abc1234' }));

  it('coding → review без ready_for_accept и без ручных обходов', () => {
    apply({ event: 'start' }); // coding
    assert.equal(events('ready_for_accept').length, 0);

    const result = apply({ event: 'accept' });

    assert.partialDeepStrictEqual(result, { ok: true, moved: true, from: 'coding', to: 'review' });
    assert.deepEqual(result.checks, []);
    assert.equal(card().columnId, 'review');
  });

  it('review → done по accept/approve: карточка завершена, status done и событие done', () => {
    apply({ event: 'start' });
    apply({ event: 'accept' });

    const result = apply({ event: 'accept' });

    assert.partialDeepStrictEqual(result, { ok: true, moved: true, from: 'review', to: 'done' });
    assert.equal(card().columnId, 'done');
    assert.equal(card().status, 'done');
    assert.notEqual(card().doneAt, null);
    assert.equal(events('done').length, 1);
  });

  it('close завершает открытый замер карточки (слот пула свободен)', () => {
    store.measurements.add({ cardId: CARD, agent: 'coder-1', startTs: '2026-12-18T10:00:00.000Z' });
    apply({ event: 'start' });
    apply({ event: 'accept' });
    apply({ event: 'accept' });

    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0);
  });
});

describe('applyEvent: k6019 уход из In Progress освобождает слот', () => {
  beforeEach(() => {
    newCard({ type: 'process' });
    apply({ event: 'start' }); // coding, in_progress
    store.cards.update(CARD, { status: 'running', currentAgent: 'coder-1d', currentModel: 'sub/subq-savant-1.4' });
    store.measurements.add({ cardId: CARD, agent: 'coder-1d', startTs: '2026-12-18T10:00:00.000Z' });
  });

  it('coding → review: замер закрыт, агент и модель сняты, status_change', () => {
    const result = apply({ event: 'submit' });

    assert.partialDeepStrictEqual(result, { ok: true, moved: true, from: 'coding', to: 'review' });
    assert.equal(card().columnId, 'review');
    assert.equal(card().status, 'waiting');
    assert.equal(card().currentAgent, null);
    assert.equal(card().currentModel, null);
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0);
    assert.deepEqual(events('status_change').at(-1).payload, { from: 'running', to: 'waiting', reason: null });
  });

  it('status уже waiting: агент и замер снимаются, лишний status_change не пишется', () => {
    store.cards.update(CARD, { status: 'waiting' });

    apply({ event: 'submit' });

    assert.equal(card().status, 'waiting');
    assert.equal(card().currentAgent, null);
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0);
    assert.equal(events('status_change').length, 0);
  });

  it('manualMove в Triage подвешивает карточку и тоже освобождает слот', () => {
    store.columns.save({ id: 'triage', title: 'Triage', position: -1 });

    manualMove({ store, cardId: CARD, toColumn: 'triage', actor: 'user' });

    assert.equal(card().columnId, 'triage');
    assert.equal(card().status, 'suspended');
    assert.equal(card().currentAgent, null);
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0);
    assert.deepEqual(events('status_change').at(-1).payload, { from: 'running', to: 'suspended', reason: null });
  });

  it('manualMove в Todo возвращает карточку в очередь: waiting, слот свободен', () => {
    manualMove({ store, cardId: CARD, toColumn: 'todo', actor: 'user' });

    assert.equal(card().status, 'waiting');
    assert.equal(card().currentAgent, null);
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0);
  });
});

describe('evaluateChecks: каталог §8.4/O.4', () => {
  const checkFlow = (checks) => ({
    id: 'check',
    start: 'pre_release',
    stages: {
      pre_release: {
        id: 'pre_release', column: 'pre_release', attention: 'auto', checks, onFail: 'back',
        transitions: { default: 'done', return: 'pre_release' },
      },
      done: { id: 'done', column: 'done', attention: 'auto', checks: [], onFail: 'block', final: true, transitions: {} },
    },
  });
  const runChecks = (checks, settings = {}) => evaluateChecks({
    store, card: card(), flow: checkFlow(checks), state: { stage: 'pre_release' }, settings,
  }).map((c) => ({ id: c.id, ok: c.ok }));

  beforeEach(() => newCard({ type: 'process' }));

  it('report-numbers: ready_for_accept с failed=0 и артефактами', () => {
    seed('ready_for_accept', { numbers: { passed: 3, failed: 0 }, artifacts: ['a'], commitRef: 'abc1234' });
    assert.deepEqual(runChecks(['report-numbers']), [{ id: 'report-numbers', ok: true }]);
  });

  it('review-approve: approve, тот же commitRef и ревьюер не автор', () => {
    seed('ready_for_accept', { numbers: { passed: 1, failed: 0 }, artifacts: ['a'], commitRef: 'abc1234' }, { agent: 'coder-1' });
    seed('review_verdict', { verdict: 'approve', commitRef: 'abc1234' }, { agent: 'review-1' });
    assert.deepEqual(runChecks(['review-approve']), [{ id: 'review-approve', ok: true }]);
  });

  it('review-approve: автор среза не ревьюит себя', () => {
    seed('ready_for_accept', { numbers: { passed: 1, failed: 0 }, artifacts: ['a'], commitRef: 'abc1234' }, { agent: 'coder-1' });
    seed('review_verdict', { verdict: 'approve', commitRef: 'abc1234' }, { agent: 'coder-1' });
    assert.deepEqual(runChecks(['review-approve']), [{ id: 'review-approve', ok: false }]);
  });

  it('tests-pass: test_verdict ok или зелёный gate_run релиза', () => {
    seed('ready_for_accept', { numbers: { passed: 1, failed: 0 }, artifacts: ['a'], commitRef: 'abc1234' });
    seed('test_verdict', { verdict: 'ok', commitRef: 'abc1234' });
    assert.deepEqual(runChecks(['tests-pass']), [{ id: 'tests-pass', ok: true }]);

    store.events.append({ kind: 'gate_run', cardId: CARD, actor: 'system', payload: { name: 'unit', ok: true } });
    assert.deepEqual(runChecks(['tests-pass'], { 'release.checks': [{ name: 'unit', required: true }] }),
      [{ id: 'tests-pass', ok: true }]);
  });

  it('ci-green-dev: последний статус ветки решает (красный после зелёного - провал)', () => {
    seed('ci_green', { branch: 'dev', sha: 'abc1234' });
    assert.deepEqual(runChecks(['ci-green-dev']), [{ id: 'ci-green-dev', ok: true }]);

    seed('ci_red', { branch: 'dev', sha: 'def5678' });
    assert.deepEqual(runChecks(['ci-green-dev']), [{ id: 'ci-green-dev', ok: false }]);
  });

  it('release-checks: обязательные проверки релиза зелёные после scope lock', () => {
    const release = store.cards.releases.create({
      id: 'r1', name: 'R1', sourceBranch: 'dev', releaseBranch: 'release-x', targetBranch: 'main',
      scopeLockedAt: '2026-01-01T00:00:00.000Z',
    });
    store.cards.update(CARD, { releaseId: release.id });
    store.cards.releases.addCheckRun({ releaseId: release.id, name: 'unit', ok: true, ts: '2026-01-02T00:00:00.000Z' });
    assert.deepEqual(runChecks(['release-checks'], { 'release.checks': [{ name: 'unit', required: true }] }),
      [{ id: 'release-checks', ok: true }]);

    store.cards.releases.addCheckRun({ releaseId: release.id, name: 'unit', ok: false, ts: '2026-01-03T00:00:00.000Z' });
    assert.deepEqual(runChecks(['release-checks'], { 'release.checks': [{ name: 'unit', required: true }] }),
      [{ id: 'release-checks', ok: false }]);
  });

  it('ci-green-pr и pr-merged: ПР релиза, merge после зелёного CI', () => {
    const release = store.cards.releases.create({
      id: 'r2', name: 'R2', sourceBranch: 'dev', releaseBranch: 'release-y', targetBranch: 'main',
      prUrl: 'https://example.test/pr/2',
    });
    store.cards.update(CARD, { releaseId: release.id });
    seed('ci_green', { prUrl: release.prUrl, sha: 'abc1234' });
    seed('pr_merged', { prUrl: release.prUrl, mergedBy: 'user' });
    assert.deepEqual(runChecks(['ci-green-pr', 'pr-merged']),
      [{ id: 'ci-green-pr', ok: true }, { id: 'pr-merged', ok: true }]);
  });

  it('guard-clean: зелёный gate_run guard', () => {
    seed('gate_run', { name: 'guard', ok: true });
    assert.deepEqual(runChecks(['guard-clean']), [{ id: 'guard-clean', ok: true }]);
  });

  it('неизвестная проверка - честный провал', () => {
    assert.deepEqual(runChecks(['teleport']), [{ id: 'teleport', ok: false }]);
  });

  it('report-numbers: без артефактов и с чужим commitRef - провал', () => {
    seed('ready_for_accept', { numbers: { passed: 1, failed: 0 }, artifacts: [], commitRef: 'abc1234' });
    assert.deepEqual(runChecks(['report-numbers']), [{ id: 'report-numbers', ok: false }]);

    store.cards.update(CARD, { commitRef: 'abc1234' });
    seed('ready_for_accept', { numbers: { passed: 1, failed: 0 }, artifacts: ['a'], commitRef: 'def5678' });
    assert.deepEqual(runChecks(['report-numbers']), [{ id: 'report-numbers', ok: false }]);
  });

  it('review-approve: без ready_for_accept, не approve и чужой commitRef - провал', () => {
    seed('review_verdict', { verdict: 'return', commitRef: 'abc1234' }, { agent: 'review-1' });
    assert.deepEqual(runChecks(['review-approve']), [{ id: 'review-approve', ok: false }]);

    seed('ready_for_accept', { numbers: { passed: 1, failed: 0 }, artifacts: ['a'], commitRef: 'abc1234' }, { agent: 'coder-1' });
    assert.deepEqual(runChecks(['review-approve']), [{ id: 'review-approve', ok: false }]);

    seed('review_verdict', { verdict: 'approve', commitRef: 'def5678' }, { agent: 'review-1' });
    assert.deepEqual(runChecks(['review-approve']), [{ id: 'review-approve', ok: false }]);
  });

  it('tests-pass: без вердикта и без зелёного gate_run - провал', () => {
    assert.deepEqual(runChecks(['tests-pass']), [{ id: 'tests-pass', ok: false }]);
    seed('test_verdict', { verdict: 'fail', commitRef: 'abc1234' });
    assert.deepEqual(runChecks(['tests-pass']), [{ id: 'tests-pass', ok: false }]);
  });

  it('ci-green-dev: без событий по ветке - провал', () => {
    seed('ci_green', { branch: 'release-x' });
    assert.deepEqual(runChecks(['ci-green-dev']), [{ id: 'ci-green-dev', ok: false }]);
  });

  it('ci-green-pr: без ПР релиза и без CI по ПР - провал', () => {
    assert.deepEqual(runChecks(['ci-green-pr']), [{ id: 'ci-green-pr', ok: false }]);
    const release = store.cards.releases.create({
      id: 'r3', name: 'R3', sourceBranch: 'dev', releaseBranch: 'release-z', targetBranch: 'main',
      prUrl: 'https://example.test/pr/3',
    });
    store.cards.update(CARD, { releaseId: release.id });
    assert.deepEqual(runChecks(['ci-green-pr']), [{ id: 'ci-green-pr', ok: false }]);
  });

  it('pr-merged: не смержен и мерж раньше зелёного CI - провал', () => {
    assert.deepEqual(runChecks(['pr-merged']), [{ id: 'pr-merged', ok: false }]);
    const release = store.cards.releases.create({
      id: 'r4', name: 'R4', sourceBranch: 'dev', releaseBranch: 'release-w', targetBranch: 'main',
      prUrl: 'https://example.test/pr/4',
    });
    store.cards.update(CARD, { releaseId: release.id });
    seed('ci_green', { prUrl: release.prUrl });
    assert.deepEqual(runChecks(['pr-merged']), [{ id: 'pr-merged', ok: false }]);

    const early = store.cards.releases.create({
      id: 'r5', name: 'R5', sourceBranch: 'dev', releaseBranch: 'release-v', targetBranch: 'main',
      prUrl: 'https://example.test/pr/5',
    });
    store.cards.update(CARD, { releaseId: early.id });
    seed('pr_merged', { prUrl: early.prUrl });
    seed('ci_green', { prUrl: early.prUrl });
    assert.deepEqual(runChecks(['pr-merged']), [{ id: 'pr-merged', ok: false }]);
  });

  it('release-checks: карточка не в релизе - провал', () => {
    assert.deepEqual(runChecks(['release-checks']), [{ id: 'release-checks', ok: false }]);
  });

  it('guard-clean: без gate_run guard - провал', () => {
    seed('gate_run', { name: 'unit', ok: true });
    assert.deepEqual(runChecks(['guard-clean']), [{ id: 'guard-clean', ok: false }]);
  });
});

describe('manual_move и восстановление по колонке (O.7)', () => {
  beforeEach(() => newCard({ type: 'process' }));

  it('ручной перенос двигает колонку, пишет manual_move и status', () => {
    apply({ event: 'start' }); // coding, in_progress

    const result = manualMove({ store, cardId: CARD, toColumn: 'review', actor: 'user', reason: 'срочно' });

    assert.partialDeepStrictEqual(result, { ok: true, moved: true, to: 'review', column: { from: 'in_progress', to: 'review' } });
    assert.equal(card().columnId, 'review');
    const transition = flowEvents().at(-1);
    assert.partialDeepStrictEqual(transition.payload, { event: 'manual_move', to: 'review', actor: 'user', reason: 'срочно' });
    assert.equal(transition.actor, 'user');
  });

  it('после manual_move реплей идёт от новой колонки, а не от прежнего этапа', () => {
    apply({ event: 'start' }); // coding
    manualMove({ store, cardId: CARD, toColumn: 'review', actor: 'user' });

    // состояние восстановлено на review, return ведёт в coding
    assert.partialDeepStrictEqual(apply({ event: 'approve', decision: 'return' }),
      { ok: true, moved: true, from: 'review', to: 'coding' });
  });

  it('без журнала этап берётся по колонке карточки (миграция mid-flow)', () => {
    store.cards.move(CARD, 'review');
    const flow = preset('standard');
    assert.deepEqual(restoreState(flow, [], card()), { stage: 'review' });
    assert.deepEqual(restoreState(flow, []), { stage: 'todo' });
  });

  it('перенос в done завершает карточку и снимает агента', () => {
    store.cards.update(CARD, { status: 'running', currentAgent: 'coder-1d', currentModel: 'sub/subq-savant-1.4' });
    manualMove({ store, cardId: CARD, toColumn: 'done', actor: 'user' });
    assert.equal(card().status, 'done');
    assert.notEqual(card().doneAt, null);
    assert.equal(card().currentAgent, null);
    assert.equal(card().currentModel, null);
  });

  it('неизвестная колонка и перенос в ту же колонку - без записи', () => {
    assert.partialDeepStrictEqual(manualMove({ store, cardId: CARD, toColumn: 'ghost', actor: 'user' }),
      { ok: false });
    assert.partialDeepStrictEqual(manualMove({ store, cardId: CARD, toColumn: 'todo', actor: 'user' }),
      { ok: true, moved: false });
    assert.equal(events().length, 0);
  });

  it('пустая колонка - TypeError, неизвестная карточка - отказ без записи', () => {
    assert.throws(() => manualMove({ store, cardId: CARD, toColumn: '  ', actor: 'user' }), /toColumn/);
    assert.deepEqual(manualMove({ store, cardId: 'k404', toColumn: 'review', actor: 'user' }),
      { ok: false, reason: 'карточка «k404» не найдена' });
    assert.equal(events().length, 0);
  });
});

describe('applyEvent: финальный этап', () => {
  it('переход на финальный этап завершает карточку: status done, doneAt, агент снят', () => {
    newCard({ type: 'process' });
    store.cards.update(CARD, { status: 'running', currentAgent: 'coder-1d', currentModel: 'sub/subq-savant-1.4' });

    apply({ event: 'start', settings: MANUAL });
    apply({ event: 'submit', decision: 'accept', settings: MANUAL }); // review
    const result = apply({ event: 'approve', decision: 'accept', settings: MANUAL }); // done

    assert.partialDeepStrictEqual(result, { ok: true, moved: true, to: 'done' });
    assert.equal(card().columnId, 'done');
    assert.equal(card().status, 'done');
    assert.notEqual(card().doneAt, null);
    assert.equal(card().currentAgent, null);
    assert.equal(card().currentModel, null);
    assert.equal(events('done').length, 1);
  });
});

describe('applyEvent: идемпотентность', () => {
  beforeEach(() => newCard({ type: 'process' }));

  it('повтор того же события с тем же решением не двигает второй раз', () => {
    apply({ event: 'start' });
    const before = events().length;

    const again = apply({ event: 'start' });

    assert.partialDeepStrictEqual(again, { ok: true, moved: false, reason: 'событие уже применено', state: { stage: 'coding' } });
    assert.equal(card().columnId, 'in_progress');
    assert.equal(events().length, before);
  });

  it('receipt: повтор с тем же ключом возвращает сохранённый результат без записей', () => {
    store.receipts.once({
      tool: 'flow_event',
      args: { cardId: CARD, event: 'start', decision: null },
      actor: 'lead',
      idemKey: '0',
      execute: () => ({ ok: true, moved: true, marker: 'replayed' }),
    });

    const result = apply({ event: 'start' });

    assert.equal(result.marker, 'replayed');
    assert.equal(events().length, 0);
  });

  it('block идемпотентен по receipt: один status_change на повтор', () => {
    apply({ event: 'start', settings: MANUAL });
    apply({ event: 'submit', decision: 'block', settings: MANUAL });
    apply({ event: 'submit', decision: 'block', settings: MANUAL });

    assert.equal(events('status_change').length, 1);
  });
});
