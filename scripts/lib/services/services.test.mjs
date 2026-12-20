// k4757: тесты сервисов B - спавн (O.5), интеграция среза (§13.5) и живой статус (§13.6).
//
// Хранилище - временная БД (openStore на temp-файле), git - временный репозиторий,
// инфраструктура live-status - фейковые heartbeat/сессии. Ничего реального не трогается.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openStore } from '../../../dsh-orchestrator/lib/store/index.mjs';
import { integrateSlice, lastWorker, matchesExpected } from '../../../dsh-orchestrator/lib/services/integrate.mjs';
import { applyLiveStatus, classifyLive, collectAgentStatus, parsePingReply, pingMessage } from '../../../dsh-orchestrator/lib/services/live-status.mjs';
import { chooseForStage, errorBudget, pendingAckFor, poolSlots, spawnCategory } from '../../../dsh-orchestrator/lib/services/spawn.mjs';

const COLUMNS = ['triage', 'todo', 'in_progress', 'review', 'testing', 'pre_release', 'done'];
const NOW = new Date('2026-12-17T12:00:00.000Z');
const minutesAgo = (minutes) => new Date(NOW.getTime() - minutes * 60000).toISOString();
const MODEL = 'test/model-a';
const POOL = [{ model: MODEL, count: 2, maxWorkers: 1, supportsImages: false }];

let dir;
let store;
let repos;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'services-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  COLUMNS.forEach((id, position) => store.columns.save({ id, title: id, position }));
  repos = [];
});

afterEach(() => {
  store?.close();
  store = null;
  for (const repo of repos) fs.rmSync(repo, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
  repos = [];
});

const settings = (extra = {}) => ({ 'board.stop': false, 'pool.models': POOL, ...extra });
const makeCard = (patch = {}) => store.cards.create({ id: 'k1', columnId: 'todo', title: 'Карточка', ...patch });
const kinds = (cardId) => store.events.list({ cardId, limit: 1000 }).map((event) => event.kind);

describe('spawn: chooseForStage (O.5)', () => {
  it('стоп-кнопка - первая проверка: idle(stop) и событие spawn_idle', () => {
    makeCard();
    const result = chooseForStage(store.cards.get('k1'), 'coder', {
      store, settings: settings({ 'board.stop': true }), now: NOW,
    });
    expect(result.idle.reason).toBe('stop');
    expect(kinds('k1')).toContain('spawn_idle');
  });

  it('несуществующая карточка - idle(not_found)', () => {
    expect(chooseForStage(null, 'coder', { store, settings: settings(), now: NOW }).idle.reason).toBe('not_found');
  });

  it('не та колонка для роли - idle(wrong_column) до проверки статуса', () => {
    makeCard({ columnId: 'done' });
    const result = chooseForStage(store.cards.get('k1'), 'coder', { store, settings: settings(), now: NOW });
    expect(result.idle.reason).toBe('wrong_column');
  });

  it('боковой статус карточки - idle(статус)', () => {
    makeCard({ status: 'suspended' });
    const result = chooseForStage(store.cards.get('k1'), 'coder', { store, settings: settings(), now: NOW });
    expect(result.idle.reason).toBe('suspended');
  });

  it('prev не в Pre-release - idle(prev_wait), manual_override снимает ожидание', () => {
    makeCard({ id: 'k0', title: 'prev' });
    makeCard({ id: 'k1', prevId: 'k0' });
    expect(chooseForStage(store.cards.get('k1'), 'coder', { store, settings: settings(), now: NOW }).idle.reason)
      .toBe('prev_wait');
    store.events.append({ kind: 'manual_override', cardId: 'k1', payload: { from: 'todo', to: 'todo', what: 'prev' } });
    const after = chooseForStage(store.cards.get('k1'), 'coder', { store, settings: settings(), now: NOW });
    expect(after.assigned?.agent).toBeTruthy();
  });

  it('prev в Pre-release - спавн разрешён', () => {
    makeCard({ id: 'k0', columnId: 'pre_release', title: 'prev' });
    makeCard({ id: 'k1', prevId: 'k0' });
    expect(chooseForStage(store.cards.get('k1'), 'coder', { store, settings: settings(), now: NOW }).assigned).toBeTruthy();
  });

  it('review_wip: ревьюер не стартует сверх лимита карточек в Review', () => {
    for (const id of ['k1', 'k2', 'k3']) makeCard({ id, columnId: 'review', title: id });
    const result = chooseForStage(store.cards.get('k1'), 'reviewer', {
      store, settings: settings({ 'review.wipLimit': 3 }), now: NOW,
    });
    expect(result.idle.reason).toBe('review_wip');
  });

  it('бюджет ошибок: 30% красных событий блокирует продукт, ci-red проходит', () => {
    for (let i = 1; i <= 20; i += 1) makeCard({ id: 'k' + i, title: 'card ' + i });
    for (let i = 1; i <= 6; i += 1) {
      store.events.append({ kind: 'integrate_refusal', cardId: 'k' + i, payload: { reason: 'dirty', detail: 'x' } });
    }
    expect(errorBudget(store, { windowCards: 20 })).toMatchObject({ redEvents: 6, cards: 20, redPct: 30 });
    const blocked = chooseForStage(store.cards.get('k1'), 'coder', { store, settings: settings(), now: NOW });
    expect(blocked.idle.reason).toBe('error_budget');
    store.cards.update('k1', { tags: ['ci-red'] });
    const allowed = chooseForStage(store.cards.get('k1'), 'coder', { store, settings: settings(), now: NOW });
    expect(allowed.assigned).toBeTruthy();
  });

  it('нет свободного слота - idle(no_slots)', () => {
    store.agents.register({ name: 'coder-1m', baseName: 'coder-1m', model: MODEL });
    makeCard({ id: 'k0', columnId: 'in_progress', currentAgent: 'coder-1m', status: 'running' });
    makeCard({ id: 'k1' });
    const result = chooseForStage(store.cards.get('k1'), 'coder', {
      store, settings: settings({ 'pool.models': [{ model: MODEL, count: 1, maxWorkers: 1 }] }), now: NOW,
    });
    expect(result.idle.reason).toBe('no_slots');
  });

  it('exclusive: занятый ревьюер держит слот модели, pair - нет', () => {
    store.agents.register({ name: 'review-1m', baseName: 'review-1m', model: MODEL });
    makeCard({ id: 'k0', columnId: 'review', currentAgent: 'review-1m', status: 'running' });
    const pool = [{ model: MODEL, count: 1, maxWorkers: 1 }];
    makeCard({ id: 'k1' });
    const exclusive = chooseForStage(store.cards.get('k1'), 'coder', {
      store, settings: settings({ 'pool.models': pool, 'pool.slotSemantics': 'exclusive' }), now: NOW,
    });
    expect(exclusive.idle.reason).toBe('no_slots');
    makeCard({ id: 'k2' });
    const pair = chooseForStage(store.cards.get('k2'), 'coder', {
      store, settings: settings({ 'pool.models': pool, 'pool.slotSemantics': 'pair' }), now: NOW,
    });
    expect(pair.assigned).toBeTruthy();
  });

  it('needs_images: приоритет модели с картинками, без такой - любая', () => {
    const pool = [
      { model: 'test/plain', count: 1, maxWorkers: 1, supportsImages: false },
      { model: 'test/visual', count: 1, maxWorkers: 1, supportsImages: true },
    ];
    makeCard({ id: 'k1', needsImages: true });
    const withImages = chooseForStage(store.cards.get('k1'), 'coder', {
      store, settings: settings({ 'pool.models': pool }), now: NOW,
    });
    expect(withImages.assigned.model).toBe('test/visual');
    makeCard({ id: 'k2', needsImages: true });
    const withoutImages = chooseForStage(store.cards.get('k2'), 'coder', {
      store, settings: settings({ 'pool.models': [pool[0]] }), now: NOW,
    });
    expect(withoutImages.assigned.model).toBe('test/plain');
  });

  it('переиспользование агента на той же карточке и роли в пределах TTL', () => {
    store.agents.register({ name: 'coder-1m', baseName: 'coder-1m', model: MODEL, createdAt: minutesAgo(5) });
    makeCard({ id: 'k1', columnId: 'in_progress', currentAgent: 'coder-1m', status: 'waiting' });
    const result = chooseForStage(store.cards.get('k1'), 'coder', {
      store, settings: settings({ 'pool.models': [{ model: MODEL, count: 1, maxWorkers: 1 }] }), now: NOW,
    });
    expect(result.assigned).toMatchObject({ agent: 'coder-1m', reused: true });
  });

  it('новое назначение: имя, агент в реестре, карточка in_progress и spawn_assigned', () => {
    makeCard();
    const result = chooseForStage(store.cards.get('k1'), 'coder', {
      store, settings: settings({ 'pool.models': [{ model: MODEL, count: 1, maxWorkers: 1 }] }), now: NOW,
    });
    expect(result.assigned.agent).toMatch(/^coder-1/);
    expect(store.agents.get(result.assigned.agent)).toBeTruthy();
    expect(store.cards.get('k1')).toMatchObject({
      columnId: 'in_progress', currentAgent: result.assigned.agent, currentModel: MODEL, status: 'running',
    });
    expect(kinds('k1')).toEqual(expect.arrayContaining(['column_leave', 'column_enter', 'spawn_assigned']));
  });

  it('pendingAck для брифа: непрочитанные requires_ack и снятие после ack', () => {
    makeCard();
    const comment = store.cards.addComment({ cardId: 'k1', author: 'lead', text: 'прочти', requiresAck: true });
    expect(pendingAckFor({ store, cardId: 'k1', agent: 'coder-1m' })).toEqual([comment.id]);
    store.cards.ackComment(comment.id, 'coder-1m');
    expect(pendingAckFor({ store, cardId: 'k1', agent: 'coder-1m' })).toEqual([]);
  });

  it('poolSlots: сумма maxWorkers=0 даёт эффективный потолок кодеров 1 (§13.1)', () => {
    const slots = poolSlots({ pool: [{ model: MODEL, count: 2, maxWorkers: 0 }], busy: [], semantics: 'exclusive' });
    expect(slots[0].freeCoders).toBe(1);
  });

  it('переиспользование отклоняется: отставленный агент', () => {
    store.agents.register({ name: 'coder-1m', baseName: 'coder-1m', model: MODEL, createdAt: minutesAgo(5) });
    makeCard({ id: 'k1', columnId: 'in_progress', currentAgent: 'coder-1m', status: 'waiting' });
    const opts = { store, settings: settings({ 'pool.models': [{ model: MODEL, count: 1, maxWorkers: 1 }] }), now: NOW };
    expect(chooseForStage(store.cards.get('k1'), 'coder', opts).assigned).toMatchObject({ agent: 'coder-1m', reused: true });

    store.agents.retire('coder-1m');
    expect(chooseForStage(store.cards.get('k1'), 'coder', opts).assigned).toMatchObject({ reused: false });
  });

  it('переиспользование отклоняется: другая роль агента', () => {
    store.agents.register({ name: 'review-1m', baseName: 'review-1m', model: MODEL, createdAt: minutesAgo(5) });
    makeCard({ id: 'k1', columnId: 'in_progress', currentAgent: 'review-1m', status: 'waiting' });
    const assigned = chooseForStage(store.cards.get('k1'), 'coder', {
      store, settings: settings({ 'pool.models': [{ model: MODEL, count: 1, maxWorkers: 1 }] }), now: NOW,
    }).assigned;
    expect(assigned).toBeTruthy();
    expect(assigned.reused).toBe(false);
  });

  it('переиспользование отклоняется: возраст сверх maxSessionMinutes', () => {
    store.agents.register({ name: 'coder-2m', baseName: 'coder-2m', model: MODEL, createdAt: minutesAgo(90) });
    makeCard({ id: 'k1', columnId: 'in_progress', currentAgent: 'coder-2m', status: 'waiting' });
    const opts = { store, settings: settings({ 'pool.models': [{ model: MODEL, count: 1, maxWorkers: 1 }] }), now: NOW };
    expect(chooseForStage(store.cards.get('k1'), 'coder', opts).assigned).toMatchObject({ reused: false });

    store.cards.update('k1', { currentAgent: 'coder-2m', status: 'waiting' });
    expect(chooseForStage(store.cards.get('k1'), 'coder', {
      ...opts, settings: settings({ 'pool.models': [{ model: MODEL, count: 1, maxWorkers: 1 }], 'agents.maxSessionMinutes': 120 }),
    }).assigned).toMatchObject({ agent: 'coder-2m', reused: true });
  });

  it('переиспользование отклоняется: контекст агента больше лимита', () => {
    store.agents.register({ name: 'coder-1m', baseName: 'coder-1m', model: MODEL, createdAt: minutesAgo(5) });
    makeCard({ id: 'k1', columnId: 'in_progress', currentAgent: 'coder-1m', status: 'waiting' });
    const opts = {
      store,
      settings: settings({ 'pool.models': [{ model: MODEL, count: 1, maxWorkers: 1 }], 'agents.maxContextTokens': 100 }),
      now: NOW,
      contextTokens: { 'coder-1m': 250 },
    };
    expect(chooseForStage(store.cards.get('k1'), 'coder', opts).assigned).toMatchObject({ reused: false });

    store.cards.update('k1', { currentAgent: 'coder-1m', status: 'waiting' });
    expect(chooseForStage(store.cards.get('k1'), 'coder', { ...opts, contextTokens: () => 50 }).assigned)
      .toMatchObject({ agent: 'coder-1m', reused: true });
  });

  it('контракт пула: битые модели отклоняются, пустой пул - простой с причиной', () => {
    makeCard();
    const run = (pool) => chooseForStage(store.cards.get('k1'), 'coder', { store, settings: settings({ 'pool.models': pool }), now: NOW });
    expect(() => run([{ model: '', count: 1 }])).toThrow(/pool\.models\[0\]\.model/);
    expect(() => run([{ model: MODEL, count: -1 }])).toThrow(/count/);
    expect(() => run([{ model: MODEL, count: 1, maxWorkers: -1 }])).toThrow(/maxWorkers/);
    expect(run([]).idle).toEqual({ reason: 'no_slots', detail: 'пул моделей пуст' });
  });

  it('контракт chooseForStage: роль и хранилище обязательны', () => {
    expect(() => chooseForStage(null, 'owner', { store })).toThrow(/role/);
    expect(() => chooseForStage(null, 'coder', {})).toThrow(/store/);
  });

  it('spawnCategory: тег ci-red, процессные типы и продукт', () => {
    expect(spawnCategory({ tags: ['ci-red'], type: 'feat' })).toBe('ci-red');
    expect(spawnCategory({ type: 'process' })).toBe('process');
    expect(spawnCategory({ type: 'docs' })).toBe('process');
    expect(spawnCategory({ type: 'feat' })).toBe('product');
    expect(spawnCategory(null)).toBe('product');
  });
});

// --- интеграция среза -------------------------------------------------------

const git = (repo, args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();

function makeRepo() {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'integrate-svc-'));
  repos.push(repo);
  git(repo, ['init', '-q']);
  git(repo, ['symbolic-ref', 'HEAD', 'refs/heads/dev']);
  git(repo, ['config', 'user.email', 'test@test']);
  git(repo, ['config', 'user.name', 'test']);
  fs.writeFileSync(path.join(repo, 'a.txt'), 'base\n', 'utf8');
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', 'base']);
  return repo;
}

function coderBranch(repo, { extra = null, content = 'change\n' } = {}) {
  git(repo, ['checkout', '-q', '-b', 'coder-x']);
  fs.appendFileSync(path.join(repo, 'a.txt'), content, 'utf8');
  if (extra) fs.writeFileSync(path.join(repo, extra), 'extra\n', 'utf8');
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', 'feat(k1): срез']);
  git(repo, ['checkout', '-q', 'dev']);
}

describe('integrate: мерж среза и refusal-причины', () => {
  it('грязное дерево - отказ dirty', () => {
    const repo = makeRepo();
    makeCard();
    fs.appendFileSync(path.join(repo, 'a.txt'), 'dirty\n', 'utf8');
    const result = integrateSlice({ store, cardId: 'k1', branch: 'dev', repo, now: NOW });
    expect(result.refusal.reason).toBe('dirty');
    expect(store.events.list({ cardId: 'k1', kind: 'integrate_refusal', limit: 1 })[0].payload.reason).toBe('dirty');
  });

  it('файлы вне списка при preCheck=false - отказ files', () => {
    const repo = makeRepo();
    makeCard();
    coderBranch(repo, { extra: 'b.txt' });
    const result = integrateSlice({
      store, cardId: 'k1', branch: 'coder-x', repo, expectedFiles: ['a.txt'], preCheck: false, now: NOW,
    });
    expect(result.refusal.reason).toBe('files');
    expect(result.refusal.detail).toMatch(/b\.txt/);
  });

  it('preCheck: список дополняется диффом, мерж проходит, событие integrate_ok', () => {
    const repo = makeRepo();
    makeCard();
    coderBranch(repo, { extra: 'b.txt' });
    const result = integrateSlice({
      store, cardId: 'k1', branch: 'coder-x', repo, expectedFiles: ['a.txt'], preCheck: true, now: NOW,
    });
    expect(result.ok).toBe(true);
    expect(fs.existsSync(path.join(repo, 'b.txt'))).toBe(true);
    expect(kinds('k1')).toEqual(expect.arrayContaining(['integrate_attempt', 'integrate_files_augmented', 'integrate_ok']));
    expect(git(repo, ['log', '-1', '--format=%s'])).toBe('chore(k1): merge coder-x');
  });

  it('красный CI - отказ ci, карточка ci-red мержится', () => {
    const repo = makeRepo();
    makeCard();
    coderBranch(repo);
    const ciStatus = { red: true, branch: 'dev', failedJobs: ['lint'] };
    const refused = integrateSlice({ store, cardId: 'k1', branch: 'coder-x', repo, ciStatus, now: NOW });
    expect(refused.refusal.reason).toBe('ci');
    expect(refused.refusal.detail).toMatch(/lint/);
    const allowed = integrateSlice({ store, cardId: 'k1', branch: 'coder-x', repo, ciStatus, ciRedCard: true, now: NOW });
    expect(allowed.ok).toBe(true);
  });

  it('конфликт - отказ conflict, мерж отменён, отдан последнему работавшему', () => {
    const repo = makeRepo();
    makeCard({ currentAgent: 'coder-9' });
    coderBranch(repo, { content: 'branch line\n' });
    fs.writeFileSync(path.join(repo, 'a.txt'), 'dev line\n', 'utf8');
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-q', '-m', 'dev line']);
    const result = integrateSlice({ store, cardId: 'k1', branch: 'coder-x', repo, now: NOW });
    expect(result.refusal.reason).toBe('conflict');
    expect(result.refusal.assignee).toBe('coder-9');
    expect(git(repo, ['status', '--porcelain'])).toBe('');
    expect(fs.existsSync(path.join(repo, '.git', 'MERGE_HEAD'))).toBe(false);
  });

  it('успех считает время от первой попытки интеграции', () => {
    const repo = makeRepo();
    makeCard();
    store.events.append({ kind: 'integrate_refusal', cardId: 'k1', ts: minutesAgo(5), payload: { reason: 'dirty', detail: 'x' } });
    coderBranch(repo);
    const result = integrateSlice({ store, cardId: 'k1', branch: 'coder-x', repo, now: NOW });
    expect(result.ok).toBe(true);
    expect(result.durationSec).toBe(300);
    const ok = store.events.list({ cardId: 'k1', kind: 'integrate_ok', limit: 1 })[0];
    expect(ok.payload).toMatchObject({ branch: 'coder-x', commitRef: result.commitRef, durationSec: 300 });
  });

  it('matchesExpected: точный путь, каталог и glob', () => {
    expect(matchesExpected('scripts/a.mjs', ['scripts/a.mjs'])).toBe(true);
    expect(matchesExpected('scripts/lib/b.mjs', ['scripts/'])).toBe(true);
    expect(matchesExpected('scripts/lib/b.mjs', ['scripts/**/*.mjs'])).toBe(true);
    expect(matchesExpected('src/b.ts', ['scripts/**/*.mjs'])).toBe(false);
  });

  it('lastWorker: текущий агент, затем замер, событие и автор коммита ветки', () => {
    const repo = makeRepo();
    makeCard();
    expect(lastWorker({ store, cardId: 'k1', branch: 'dev', repo })).toBe('test');

    store.events.append({ kind: 'spawn_assigned', cardId: 'k1', agent: 'coder-event' });
    expect(lastWorker({ store, cardId: 'k1', branch: 'dev', repo })).toBe('coder-event');

    store.measurements.add({ cardId: 'k1', agent: 'coder-measured', model: MODEL, startTs: NOW.toISOString() });
    expect(lastWorker({ store, cardId: 'k1', branch: 'dev', repo })).toBe('coder-measured');

    store.cards.update('k1', { currentAgent: 'coder-current' });
    expect(lastWorker({ store, cardId: 'k1', branch: 'dev', repo })).toBe('coder-current');
  });

  it('preflight: неизвестная ветка и чужая текущая ветка - честные ошибки', () => {
    const repo = makeRepo();
    makeCard();
    expect(() => integrateSlice({ store, cardId: 'k1', branch: 'no-such', repo })).toThrow(/не найдена/);
    git(repo, ['checkout', '-q', '-b', 'other']);
    expect(() => integrateSlice({ store, cardId: 'k1', branch: 'dev', repo })).toThrow(/только в sourceBranch/);
  });

  it('контракт integrateSlice: обязательные параметры', () => {
    expect(() => integrateSlice({})).toThrow(/integrateSlice\.store/);
    expect(() => integrateSlice({ store })).toThrow(/cardId/);
    expect(() => integrateSlice({ store, cardId: 'k1' })).toThrow(/branch/);
    expect(() => integrateSlice({ store, cardId: 'k1', branch: 'b' })).toThrow(/repo/);
  });
});

// --- живой статус ----------------------------------------------------------

function liveAgent({ name = 'coder-1m', cardId = 'k1', createdAt = minutesAgo(5) } = {}) {
  store.agents.register({ name, baseName: name, model: MODEL, createdAt });
  store.cards.create({ id: cardId, columnId: 'in_progress', title: 'работа', currentAgent: name, status: 'running' });
}

describe('live-status: статус из инфраструктуры (§13.6)', () => {
  it('running: свежий lease и stage дают статус и метку последнего действия', () => {
    liveAgent();
    store.events.append({ kind: 'stage', cardId: 'k1', agent: 'coder-1m', ts: minutesAgo(2), payload: { stage: 'implement' } });
    const report = collectAgentStatus({
      store, now: NOW, leases: [{ owner: 'coder-1m', worktree: 'D:/wt-coder-3', heartbeat: minutesAgo(1) }],
    });
    expect(report.agents[0]).toMatchObject({
      status: 'running', lastActionLabel: 'stage:implement', worktree: 'D:/wt-coder-3',
    });
    expect(report.pings).toEqual([]);
    expect(report.failures).toEqual([]);
  });

  it('завис: нет действий дольше stalePingMin - шаблонный пинг, не agent_fail', () => {
    liveAgent();
    store.events.append({ kind: 'stage', cardId: 'k1', agent: 'coder-1m', ts: minutesAgo(15), payload: { stage: 'tests' } });
    const report = collectAgentStatus({
      store, now: NOW, leases: [{ owner: 'coder-1m', heartbeat: minutesAgo(1) }], stalePingMin: 10,
    });
    expect(report.agents[0].status).toBe('stale');
    expect(report.pings).toHaveLength(1);
    expect(report.pings[0].message).toMatch(/нет действий 15 мин/);
    expect(report.failures).toEqual([]);
  });

  it('мёртв (сессия закрыта): agent_fail, retired и запись статуса writer-портом', () => {
    liveAgent();
    const report = collectAgentStatus({
      store, now: NOW, sessions: { 'coder-1m': { status: 'closed', lastSeenAt: minutesAgo(1) } },
    });
    expect(report.failures[0]).toMatchObject({ agent: 'coder-1m', reason: 'crashed' });
    const written = [];
    const result = applyLiveStatus({ store, report, now: NOW, recordLive: (update) => written.push(update) });
    expect(result).toMatchObject({ updated: 1, failed: 1 });
    expect(written[0]).toMatchObject({ name: 'coder-1m', status: 'dead', lastActionLabel: 'created' });
    expect(store.agents.get('coder-1m').retiredAt).toBeTruthy();
    expect(store.events.list({ kind: 'agent_fail', limit: 1 })[0].payload).toMatchObject({ reason: 'crashed', agent: 'coder-1m' });
  });

  it('мёртв по TTL: нет контакта дольше ttlMin - agent_fail(timeout)', () => {
    store.agents.register({ name: 'coder-2m', baseName: 'coder-2m', model: MODEL, createdAt: minutesAgo(90) });
    const report = collectAgentStatus({ store, now: NOW, ttlMin: 60 });
    expect(report.failures[0]).toMatchObject({ agent: 'coder-2m', reason: 'timeout' });
  });

  it('idle: живая сессия без действий не считается зависшей', () => {
    liveAgent();
    store.events.append({ kind: 'ready_for_accept', cardId: 'k1', agent: 'coder-1m', ts: minutesAgo(3) });
    const report = collectAgentStatus({
      store, now: NOW, sessions: { 'coder-1m': { status: 'idle', lastSeenAt: minutesAgo(1) } },
    });
    expect(report.agents[0].status).toBe('idle');
    expect(report.pings).toEqual([]);
  });

  it('без writer-порта запись статуса падает явно, а не молчит', () => {
    // k4796: порт теперь есть в store.agents - отсутствие проверяем на хранилище без него.
    const withoutPort = { ...store, agents: { ...store.agents, recordLive: undefined } };
    expect(() => applyLiveStatus({ store: withoutPort, report: { agents: [], pings: [], failures: [] } })).toThrow(/recordLive/);
  });

  it('классификация и формат пинга проверяются без модели', () => {
    expect(classifyLive({ now: NOW, lastSeenAt: minutesAgo(1), lastActionAt: minutesAgo(1) }).status).toBe('running');
    expect(classifyLive({ now: NOW, lastSeenAt: minutesAgo(1), lastActionAt: minutesAgo(30) })).toMatchObject({ status: 'stale' });
    expect(classifyLive({ now: NOW, lastSeenAt: minutesAgo(90), lastActionAt: minutesAgo(90) })).toMatchObject({ status: 'dead', reason: 'timeout' });
    expect(parsePingReply('status=running next=пишу тесты')).toEqual({ ok: true, status: 'running', next: 'пишу тесты' });
    expect(parsePingReply('ок')).toEqual({ ok: false });
    expect(pingMessage({ agent: 'coder-1m', minutes: 12 })).toMatch(/^\[live-status\] coder-1m: нет действий 12 мин/);
  });

  it('недоступная сессия - dead(unavailable), а не timeout', () => {
    liveAgent();
    const report = collectAgentStatus({
      store, now: NOW, sessions: { 'coder-1m': { status: 'unavailable', lastSeenAt: minutesAgo(1) } },
    });
    expect(report.failures[0]).toMatchObject({ agent: 'coder-1m', reason: 'unavailable' });
  });

  it('метка последнего действия: инструмент из события', () => {
    liveAgent();
    store.events.append({ kind: 'tool_call', cardId: 'k1', agent: 'coder-1m', ts: minutesAgo(1), payload: { tool: 'bash' } });
    expect(collectAgentStatus({ store, now: NOW }).agents[0].lastActionLabel).toBe('tool:bash');
  });

  it('пинги доставляются хостом: sendPing зовётся, имена возвращаются', () => {
    liveAgent();
    store.events.append({ kind: 'stage', cardId: 'k1', agent: 'coder-1m', ts: minutesAgo(15), payload: { stage: 'tests' } });
    const report = collectAgentStatus({
      store, now: NOW, leases: [{ owner: 'coder-1m', heartbeat: minutesAgo(1) }], stalePingMin: 10,
    });
    const sent = [];
    const result = applyLiveStatus({ store, report, now: NOW, sendPing: (ping) => sent.push(ping) });
    expect(result.pinged).toEqual(['coder-1m']);
    expect(sent[0].message).toMatch(/нет действий 15 мин/);
  });

  it('контракт applyLiveStatus: хранилище и отчёт обязательны', () => {
    expect(() => applyLiveStatus({})).toThrow(/store/);
    expect(() => applyLiveStatus({ store })).toThrow(/report/);
    expect(() => applyLiveStatus({ store, report: { agents: 'нет' } })).toThrow(/report/);
  });
});
