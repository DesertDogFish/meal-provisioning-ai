// k4687/k4765: flow-runner - событие двигает карточку через движок флоу и store.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  FLOW_EVENT, advance, applyEvent, evaluateChecks, flowForCard, manualMove, restoreState,
} from './flow-runner.mjs';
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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-runner-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  for (const column of COLUMNS) store.columns.save(column);
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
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
    expect(flowForCard({ type: 'feat' }, TYPES).id).toBe('full');
    expect(flowForCard({ type: 'docs' }, TYPES).id).toBe('lite');
    expect(flowForCard({ type: 'process' }, TYPES).id).toBe('standard');
  });

  it('тип - не имя пресета: без flow.types[] действует standard', () => {
    expect(flowForCard({ type: 'lite' }, {}).id).toBe('standard');
    expect(flowForCard({ type: 'bug' }, {}).id).toBe('standard');
    expect(flowForCard(null, {}).id).toBe('standard');
  });

  it('testing=false деградирует full до standard, а не ломает загрузку', () => {
    expect(flowForCard({ type: 'feat' }, TYPES).id).toBe('full');
    expect(flowForCard({ type: 'bug' }, TYPES).id).toBe('standard');
    expect(flowForCard({ type: 'docs' }, TYPES).id).toBe('lite');
  });

  it('manualMode - трансформация поверх выбранного пресета', () => {
    const flow = flowForCard({ type: 'feat' }, MANUAL);
    expect(flow.id).toBe('full');
    expect(flow.stages.coding.attention).toBe('owner');
    expect(flow.stages.testing.attention).toBe('owner');
    expect(flow.stages.todo.attention).toBe('auto');
    expect(flowForCard({ type: 'feat' }, TYPES).stages.coding.attention).toBe('auto');
  });
});

describe('applyEvent: auto-этап', () => {
  beforeEach(() => newCard({ type: 'process' })); // standard, пресет без owner

  it('двигается без decision и пишет пару колонок и flow_transition', () => {
    const result = apply({ event: 'start' });

    expect(result).toMatchObject({ ok: true, moved: true, from: 'todo', to: 'coding', column: { from: 'todo', to: 'in_progress' } });
    expect(card().columnId).toBe('in_progress');
    expect(card().status).toBe('waiting');
    const enter = events('column_enter').at(-1);
    expect(enter.payload).toEqual({ from: 'todo', to: 'in_progress', reason: expect.stringMatching(/флоу: todo → coding/) });
    const transition = flowEvents().at(-1);
    expect(transition.payload).toEqual({ from: 'todo', to: 'coding', event: 'start', decision: null, actor: 'lead' });
  });

  it('без события идёт по переходу по умолчанию', () => {
    expect(apply({})).toMatchObject({ ok: true, moved: true, to: 'coding' });
  });

  it('неизвестное событие не двигает карточку и ничего не пишет', () => {
    apply({ event: 'start' });
    const before = events().length;

    const result = apply({ event: 'nonsense' });

    expect(result).toMatchObject({ ok: false, reason: expect.stringMatching(/неизвестное событие «nonsense»/) });
    expect(card().columnId).toBe('in_progress');
    expect(events()).toHaveLength(before);
  });

  it('неизвестная карточка - отказ без записи', () => {
    expect(applyEvent({ store, cardId: 'k404', event: 'start' }))
      .toEqual({ ok: false, reason: 'карточка «k404» не найдена', state: null });
  });

  it('финальный этап отклоняет события, кроме manual_move', () => {
    manualMove({ store, cardId: CARD, toColumn: 'done', actor: 'user' });

    expect(apply({ event: 'complete', decision: 'accept' }))
      .toMatchObject({ ok: false, reason: 'карточка завершена', state: { stage: 'done' } });
  });

  it('невалидный актор - TypeError', () => {
    expect(() => apply({ event: 'start', actor: 'owner' })).toThrow(/actor: одно из user\|lead\|agent\|system/);
  });

  it('actor пишется в колонку события, а не в agent', () => {
    apply({ event: 'start', actor: 'user' });
    const transition = flowEvents().at(-1);
    expect(transition.actor).toBe('user');
    expect(transition.agent).toBeNull();
    expect(transition.payload.actor).toBe('user');
    expect(events('column_enter').at(-1).actor).toBe('user');
  });

  it('кривые настройки - TypeError, а не тихий пропуск', () => {
    expect(() => apply({ event: 'start', settings: 'нет' })).toThrow(/flow\.settings/);
  });

  it('advance: decision block не двигает этап', () => {
    const state = { stage: 'coding' };
    expect(advance(preset('standard'), state, { event: 'submit', decision: 'block' })).toEqual(state);
  });
});

describe('applyEvent: owner-этап (manualMode)', () => {
  beforeEach(() => {
    newCard();
    apply({ event: 'start', settings: MANUAL }); // coding, owner
  });

  it('без decision не двигается и НИЧЕГО не меняет', () => {
    const before = events().length;

    expect(apply({ event: 'submit', settings: MANUAL })).toMatchObject({
      ok: false,
      reason: 'нужно решение оркестратора',
      state: { stage: 'coding' },
    });
    expect(card().columnId).toBe('in_progress');
    expect(events()).toHaveLength(before);
  });

  it('accept двигает вперёд через review', () => {
    expect(apply({ event: 'submit', decision: 'accept', settings: MANUAL }))
      .toMatchObject({ ok: true, moved: true, from: 'coding', to: 'review', column: { from: 'in_progress', to: 'review' } });
    expect(card().columnId).toBe('review');
  });

  it('return ревьюера возвращает в coding по таблице', () => {
    apply({ event: 'submit', decision: 'accept', settings: MANUAL }); // review

    expect(apply({ event: 'approve', decision: 'return', settings: MANUAL }))
      .toMatchObject({ ok: true, moved: true, from: 'review', to: 'coding', column: { from: 'review', to: 'in_progress' } });
    expect(flowEvents().at(-1).payload).toMatchObject({ from: 'review', to: 'coding', decision: 'return' });
  });

  it('возврат тестера идёт в coding, а не в review', () => {
    apply({ event: 'submit', decision: 'accept', settings: MANUAL }); // review
    apply({ event: 'approve', decision: 'accept', settings: MANUAL }); // testing
    expect(card().columnId).toBe('testing');

    expect(apply({ event: 'pass', decision: 'return', settings: MANUAL }))
      .toMatchObject({ ok: true, moved: true, from: 'testing', to: 'coding', column: { from: 'testing', to: 'in_progress' } });
  });

  it('block ставит status=blocked с причиной и пишет status_change вместо перехода', () => {
    const transitions = flowEvents().length;

    const result = apply({ event: 'submit', decision: 'block', reason: 'ждём решение', settings: MANUAL });

    expect(result).toMatchObject({ ok: true, blocked: true, moved: false });
    expect(card().columnId).toBe('in_progress');
    expect(card().status).toBe('blocked');
    expect(card().blockedReason).toBe('ждём решение');
    expect(flowEvents()).toHaveLength(transitions);
    expect(events('status_change').at(-1).payload).toEqual({ from: 'waiting', to: 'blocked', reason: 'manual' });
  });

  it('событие block применяется без decision и от агента (intake §9.5)', () => {
    const result = apply({ event: 'block', actor: 'agent', reason: 'нет доступа', settings: MANUAL });

    expect(result).toMatchObject({ ok: true, blocked: true });
    expect(card().status).toBe('blocked');
    expect(card().blockedReason).toBe('нет доступа');
  });

  it('accept после block снимает пометку и двигает', () => {
    apply({ event: 'submit', decision: 'block', settings: MANUAL });

    expect(apply({ event: 'submit', decision: 'accept', settings: MANUAL }))
      .toMatchObject({ ok: true, moved: true, to: 'review' });
    expect(card().blockedReason).toBeNull();
    expect(card().status).toBe('waiting');
  });

  it('неизвестное решение - TypeError', () => {
    expect(() => apply({ event: 'submit', decision: 'maybe', settings: MANUAL })).toThrow(/неизвестное решение «maybe»/);
  });

  it('decision на auto-этапе разрешён только manual_override актора user/lead', () => {
    // coding - auto в базовом пресете: агент не форсирует решение, оркестратор - может
    expect(apply({ event: 'submit', decision: 'accept', actor: 'agent' }))
      .toMatchObject({ ok: false, reason: expect.stringMatching(/manual_override/) });
    expect(apply({ event: 'submit', decision: 'accept', actor: 'lead' }))
      .toMatchObject({ ok: true, moved: true, to: 'review' });
  });
});

describe('applyEvent: checks исполняются', () => {
  beforeEach(() => newCard({ type: 'process', commitRef: 'abc1234' }));

  it('auto-этап двигается, когда проверки зелёные', () => {
    apply({ event: 'start' }); // coding
    seed('ready_for_accept', { numbers: { passed: 12, failed: 0 }, artifacts: ['tmp/report.md'], commitRef: 'abc1234' });

    expect(apply({ event: 'submit' })).toMatchObject({ ok: true, moved: true, to: 'review' });
  });

  it('провал проверки на auto-этапе с onFail=block ставит blocked с именем проверки', () => {
    apply({ event: 'start' }); // coding
    seed('ready_for_accept', { numbers: { passed: 12, failed: 3 }, artifacts: ['tmp/report.md'], commitRef: 'abc1234' });

    const result = apply({ event: 'submit' });

    expect(result).toMatchObject({ ok: true, blocked: true });
    expect(card().status).toBe('blocked');
    expect(card().blockedReason).toMatch(/report-numbers/);
    expect(card().columnId).toBe('in_progress');
  });

  it('провал проверки на auto-этапе с onFail=back возвращает по таблице', () => {
    // review: onFail back, return → coding
    manualMove({ store, cardId: CARD, toColumn: 'review', actor: 'user' });

    const result = apply({ event: 'approve' });

    expect(result).toMatchObject({ ok: true, moved: true, from: 'review', to: 'coding' });
    expect(flowEvents().at(-1).payload.event).toBe('fail');
  });

  it('устаревшая проверка (до входа в этап) не считается', () => {
    seed('ready_for_accept', { numbers: { passed: 1, failed: 0 }, artifacts: ['x'], commitRef: 'abc1234' },
      { ts: '2020-01-01T00:00:00.000Z' });
    apply({ event: 'start' }); // вход в coding позже события

    expect(apply({ event: 'submit' })).toMatchObject({ ok: true, blocked: true });
  });

  it('checks owner-этапа - информация: accept проходит при красных проверках', () => {
    apply({ event: 'start', settings: MANUAL }); // coding, owner

    const result = apply({ event: 'submit', decision: 'accept', settings: MANUAL });

    expect(result).toMatchObject({ ok: true, moved: true, to: 'review' });
    expect(result.checks.find((c) => c.id === 'report-numbers').ok).toBe(false);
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
    expect(runChecks(['report-numbers'])).toEqual([{ id: 'report-numbers', ok: true }]);
  });

  it('review-approve: approve, тот же commitRef и ревьюер не автор', () => {
    seed('ready_for_accept', { numbers: { passed: 1, failed: 0 }, artifacts: ['a'], commitRef: 'abc1234' }, { agent: 'coder-1' });
    seed('review_verdict', { verdict: 'approve', commitRef: 'abc1234' }, { agent: 'review-1' });
    expect(runChecks(['review-approve'])).toEqual([{ id: 'review-approve', ok: true }]);
  });

  it('review-approve: автор среза не ревьюит себя', () => {
    seed('ready_for_accept', { numbers: { passed: 1, failed: 0 }, artifacts: ['a'], commitRef: 'abc1234' }, { agent: 'coder-1' });
    seed('review_verdict', { verdict: 'approve', commitRef: 'abc1234' }, { agent: 'coder-1' });
    expect(runChecks(['review-approve'])).toEqual([{ id: 'review-approve', ok: false }]);
  });

  it('tests-pass: test_verdict ok или зелёный gate_run релиза', () => {
    seed('ready_for_accept', { numbers: { passed: 1, failed: 0 }, artifacts: ['a'], commitRef: 'abc1234' });
    seed('test_verdict', { verdict: 'ok', commitRef: 'abc1234' });
    expect(runChecks(['tests-pass'])).toEqual([{ id: 'tests-pass', ok: true }]);

    store.events.append({ kind: 'gate_run', cardId: CARD, actor: 'system', payload: { name: 'unit', ok: true } });
    expect(runChecks(['tests-pass'], { 'release.checks': [{ name: 'unit', required: true }] }))
      .toEqual([{ id: 'tests-pass', ok: true }]);
  });

  it('ci-green-dev: последний статус ветки решает (красный после зелёного - провал)', () => {
    seed('ci_green', { branch: 'dev', sha: 'abc1234' });
    expect(runChecks(['ci-green-dev'])).toEqual([{ id: 'ci-green-dev', ok: true }]);

    seed('ci_red', { branch: 'dev', sha: 'def5678' });
    expect(runChecks(['ci-green-dev'])).toEqual([{ id: 'ci-green-dev', ok: false }]);
  });

  it('release-checks: обязательные проверки релиза зелёные после scope lock', () => {
    const release = store.cards.releases.create({
      id: 'r1', name: 'R1', sourceBranch: 'dev', releaseBranch: 'release-x', targetBranch: 'main',
      scopeLockedAt: '2026-01-01T00:00:00.000Z',
    });
    store.cards.update(CARD, { releaseId: release.id });
    store.cards.releases.addCheckRun({ releaseId: release.id, name: 'unit', ok: true, ts: '2026-01-02T00:00:00.000Z' });
    expect(runChecks(['release-checks'], { 'release.checks': [{ name: 'unit', required: true }] }))
      .toEqual([{ id: 'release-checks', ok: true }]);

    store.cards.releases.addCheckRun({ releaseId: release.id, name: 'unit', ok: false, ts: '2026-01-03T00:00:00.000Z' });
    expect(runChecks(['release-checks'], { 'release.checks': [{ name: 'unit', required: true }] }))
      .toEqual([{ id: 'release-checks', ok: false }]);
  });

  it('ci-green-pr и pr-merged: ПР релиза, merge после зелёного CI', () => {
    const release = store.cards.releases.create({
      id: 'r2', name: 'R2', sourceBranch: 'dev', releaseBranch: 'release-y', targetBranch: 'main',
      prUrl: 'https://example.test/pr/2',
    });
    store.cards.update(CARD, { releaseId: release.id });
    seed('ci_green', { prUrl: release.prUrl, sha: 'abc1234' });
    seed('pr_merged', { prUrl: release.prUrl, mergedBy: 'user' });
    expect(runChecks(['ci-green-pr', 'pr-merged']))
      .toEqual([{ id: 'ci-green-pr', ok: true }, { id: 'pr-merged', ok: true }]);
  });

  it('guard-clean: зелёный gate_run guard', () => {
    seed('gate_run', { name: 'guard', ok: true });
    expect(runChecks(['guard-clean'])).toEqual([{ id: 'guard-clean', ok: true }]);
  });

  it('неизвестная проверка - честный провал', () => {
    expect(runChecks(['teleport'])).toEqual([{ id: 'teleport', ok: false }]);
  });

  it('report-numbers: без артефактов и с чужим commitRef - провал', () => {
    seed('ready_for_accept', { numbers: { passed: 1, failed: 0 }, artifacts: [], commitRef: 'abc1234' });
    expect(runChecks(['report-numbers'])).toEqual([{ id: 'report-numbers', ok: false }]);

    store.cards.update(CARD, { commitRef: 'abc1234' });
    seed('ready_for_accept', { numbers: { passed: 1, failed: 0 }, artifacts: ['a'], commitRef: 'def5678' });
    expect(runChecks(['report-numbers'])).toEqual([{ id: 'report-numbers', ok: false }]);
  });

  it('review-approve: без ready_for_accept, не approve и чужой commitRef - провал', () => {
    seed('review_verdict', { verdict: 'return', commitRef: 'abc1234' }, { agent: 'review-1' });
    expect(runChecks(['review-approve'])).toEqual([{ id: 'review-approve', ok: false }]);

    seed('ready_for_accept', { numbers: { passed: 1, failed: 0 }, artifacts: ['a'], commitRef: 'abc1234' }, { agent: 'coder-1' });
    expect(runChecks(['review-approve'])).toEqual([{ id: 'review-approve', ok: false }]);

    seed('review_verdict', { verdict: 'approve', commitRef: 'def5678' }, { agent: 'review-1' });
    expect(runChecks(['review-approve'])).toEqual([{ id: 'review-approve', ok: false }]);
  });

  it('tests-pass: без вердикта и без зелёного gate_run - провал', () => {
    expect(runChecks(['tests-pass'])).toEqual([{ id: 'tests-pass', ok: false }]);
    seed('test_verdict', { verdict: 'fail', commitRef: 'abc1234' });
    expect(runChecks(['tests-pass'])).toEqual([{ id: 'tests-pass', ok: false }]);
  });

  it('ci-green-dev: без событий по ветке - провал', () => {
    seed('ci_green', { branch: 'release-x' });
    expect(runChecks(['ci-green-dev'])).toEqual([{ id: 'ci-green-dev', ok: false }]);
  });

  it('ci-green-pr: без ПР релиза и без CI по ПР - провал', () => {
    expect(runChecks(['ci-green-pr'])).toEqual([{ id: 'ci-green-pr', ok: false }]);
    const release = store.cards.releases.create({
      id: 'r3', name: 'R3', sourceBranch: 'dev', releaseBranch: 'release-z', targetBranch: 'main',
      prUrl: 'https://example.test/pr/3',
    });
    store.cards.update(CARD, { releaseId: release.id });
    expect(runChecks(['ci-green-pr'])).toEqual([{ id: 'ci-green-pr', ok: false }]);
  });

  it('pr-merged: не смержен и мерж раньше зелёного CI - провал', () => {
    expect(runChecks(['pr-merged'])).toEqual([{ id: 'pr-merged', ok: false }]);
    const release = store.cards.releases.create({
      id: 'r4', name: 'R4', sourceBranch: 'dev', releaseBranch: 'release-w', targetBranch: 'main',
      prUrl: 'https://example.test/pr/4',
    });
    store.cards.update(CARD, { releaseId: release.id });
    seed('ci_green', { prUrl: release.prUrl });
    expect(runChecks(['pr-merged'])).toEqual([{ id: 'pr-merged', ok: false }]);

    const early = store.cards.releases.create({
      id: 'r5', name: 'R5', sourceBranch: 'dev', releaseBranch: 'release-v', targetBranch: 'main',
      prUrl: 'https://example.test/pr/5',
    });
    store.cards.update(CARD, { releaseId: early.id });
    seed('pr_merged', { prUrl: early.prUrl });
    seed('ci_green', { prUrl: early.prUrl });
    expect(runChecks(['pr-merged'])).toEqual([{ id: 'pr-merged', ok: false }]);
  });

  it('release-checks: карточка не в релизе - провал', () => {
    expect(runChecks(['release-checks'])).toEqual([{ id: 'release-checks', ok: false }]);
  });

  it('guard-clean: без gate_run guard - провал', () => {
    seed('gate_run', { name: 'unit', ok: true });
    expect(runChecks(['guard-clean'])).toEqual([{ id: 'guard-clean', ok: false }]);
  });
});

describe('manual_move и восстановление по колонке (O.7)', () => {
  beforeEach(() => newCard({ type: 'process' }));

  it('ручной перенос двигает колонку, пишет manual_move и status', () => {
    apply({ event: 'start' }); // coding, in_progress

    const result = manualMove({ store, cardId: CARD, toColumn: 'review', actor: 'user', reason: 'срочно' });

    expect(result).toMatchObject({ ok: true, moved: true, to: 'review', column: { from: 'in_progress', to: 'review' } });
    expect(card().columnId).toBe('review');
    const transition = flowEvents().at(-1);
    expect(transition.payload).toMatchObject({ event: 'manual_move', to: 'review', actor: 'user', reason: 'срочно' });
    expect(transition.actor).toBe('user');
  });

  it('после manual_move реплей идёт от новой колонки, а не от прежнего этапа', () => {
    apply({ event: 'start' }); // coding
    manualMove({ store, cardId: CARD, toColumn: 'review', actor: 'user' });

    // состояние восстановлено на review, return ведёт в coding
    expect(apply({ event: 'approve', decision: 'return' }))
      .toMatchObject({ ok: true, moved: true, from: 'review', to: 'coding' });
  });

  it('без журнала этап берётся по колонке карточки (миграция mid-flow)', () => {
    store.cards.move(CARD, 'review');
    const flow = preset('standard');
    expect(restoreState(flow, [], card())).toEqual({ stage: 'review' });
    expect(restoreState(flow, [])).toEqual({ stage: 'todo' });
  });

  it('перенос в done завершает карточку', () => {
    manualMove({ store, cardId: CARD, toColumn: 'done', actor: 'user' });
    expect(card().status).toBe('done');
    expect(card().doneAt).not.toBeNull();
  });

  it('неизвестная колонка и перенос в ту же колонку - без записи', () => {
    expect(manualMove({ store, cardId: CARD, toColumn: 'ghost', actor: 'user' }))
      .toMatchObject({ ok: false });
    expect(manualMove({ store, cardId: CARD, toColumn: 'todo', actor: 'user' }))
      .toMatchObject({ ok: true, moved: false });
    expect(events()).toHaveLength(0);
  });

  it('пустая колонка - TypeError, неизвестная карточка - отказ без записи', () => {
    expect(() => manualMove({ store, cardId: CARD, toColumn: '  ', actor: 'user' })).toThrow(/toColumn/);
    expect(manualMove({ store, cardId: 'k404', toColumn: 'review', actor: 'user' }))
      .toEqual({ ok: false, reason: 'карточка «k404» не найдена' });
    expect(events()).toHaveLength(0);
  });
});

describe('applyEvent: финальный этап', () => {
  it('переход на финальный этап завершает карточку: status done и doneAt', () => {
    newCard({ type: 'process' });

    apply({ event: 'start', settings: MANUAL });
    apply({ event: 'submit', decision: 'accept', settings: MANUAL }); // review
    apply({ event: 'approve', decision: 'accept', settings: MANUAL }); // pre_release
    const result = apply({ event: 'complete', decision: 'accept', settings: MANUAL }); // done

    expect(result).toMatchObject({ ok: true, moved: true, to: 'done' });
    expect(card().columnId).toBe('done');
    expect(card().status).toBe('done');
    expect(card().doneAt).not.toBeNull();
  });
});

describe('applyEvent: идемпотентность', () => {
  beforeEach(() => newCard({ type: 'process' }));

  it('повтор того же события с тем же решением не двигает второй раз', () => {
    apply({ event: 'start' });
    const before = events().length;

    const again = apply({ event: 'start' });

    expect(again).toMatchObject({ ok: true, moved: false, reason: 'событие уже применено', state: { stage: 'coding' } });
    expect(card().columnId).toBe('in_progress');
    expect(events()).toHaveLength(before);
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

    expect(result.marker).toBe('replayed');
    expect(events()).toHaveLength(0);
  });

  it('block идемпотентен по receipt: один status_change на повтор', () => {
    apply({ event: 'start', settings: MANUAL });
    apply({ event: 'submit', decision: 'block', settings: MANUAL });
    apply({ event: 'submit', decision: 'block', settings: MANUAL });

    expect(events('status_change')).toHaveLength(1);
  });
});
