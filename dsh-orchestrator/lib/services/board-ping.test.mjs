// k6003: пинг доски и пула - сводки на временном store, формат сообщения и ритм доставки.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import {
  BOARD_PING_DEFAULTS, BOARD_PING_STATE_FILE, boardPingStatePath, formatPing, pingDecision, runBoardPing,
  signatureOf, summarizeBoard, summarizePool,
} from './board-ping.mjs';
import { TICK_KINDS, tick } from './tick.mjs';

const NOW = new Date('2026-12-20T12:00:00.000Z');
/** Время через min минут от NOW: ритм тиков проверяется без часов процесса. */
const at = (min) => new Date(NOW.getTime() + min * 60000);
const ago = (min) => new Date(NOW.getTime() - min * 60000).toISOString();

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-ping-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  [
    ['triage', 'Triage'], ['todo', 'Todo'], ['in_progress', 'In Progress'],
    ['review', 'Review'], ['testing', 'Testing'], ['pre_release', 'Pre-release'], ['done', 'Done'],
  ].forEach(([id, title], position) => store.columns.save({ id, title, position }));
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

const card = (id, columnId = 'todo', extra = {}) => store.cards.create({ id, columnId, title: 'Карточка ' + id, ...extra });
const agent = (name, model = 'sub/model', extra = {}) => store.agents.register({ name, baseName: name, model, createdAt: ago(5), ...extra });
const live = (name, status = 'running') => store.agents.recordLive({ name, status, lastActionAt: ago(1), lastSeenAt: ago(1) });
const measurement = (cardId, name, min = 5) => store.measurements.add({ cardId, agent: name, startTs: ago(min) });
const counts = (summary) => summary.columns;

describe('board-ping: сводка доски', () => {
  it('Triage весь, Todo waiting/running без blocked/suspended, Review/Testing/Pre-release, Done не считается', () => {
    card('k1', 'triage');
    card('k2', 'triage', { status: 'blocked' });
    card('k3', 'todo');
    card('k4', 'todo', { status: 'running' });
    card('k5', 'todo', { status: 'blocked' });
    card('k6', 'todo', { status: 'suspended', statusReason: 'manual' });
    card('k7', 'review');
    card('k8', 'testing');
    card('k9', 'pre_release');
    card('k10', 'done');
    const summary = summarizeBoard(store, { now: NOW });
    assert.deepEqual(counts(summary), { triage: 2, todo: 2, review: 1, testing: 1, preRelease: 1, inProgress: 0, attention: 0 });
    assert.equal(summary.waiting, 7);
  });

  it('In Progress: внимание у карточки без замера, с упавшим/ушедшим агентом и у failed', () => {
    card('p1', 'in_progress');
    agent('coder-live');
    live('coder-live');
    card('p2', 'in_progress');
    measurement('p2', 'coder-live');
    agent('coder-stale');
    live('coder-stale', 'stale');
    card('p3', 'in_progress');
    measurement('p3', 'coder-stale');
    agent('coder-retired');
    store.agents.retire('coder-retired', ago(1));
    card('p4', 'in_progress');
    measurement('p4', 'coder-retired');
    card('p5', 'in_progress', { status: 'suspended', statusReason: 'manual' });
    card('p6', 'in_progress');
    measurement('p6', 'agent-без-строки');
    card('p7', 'in_progress', { status: 'failed' });
    const summary = summarizeBoard(store, { now: NOW });
    assert.deepEqual([counts(summary).inProgress, counts(summary).attention], [7, 5]);
  });

  it('дети эпиков считаются как обычные карточки, а не как один родитель', () => {
    card('k-epic', 'todo', { type: 'epic' });
    card('k-child-1', 'todo', { parentId: 'k-epic' });
    card('k-child-2', 'triage', { parentId: 'k-epic' });
    const summary = summarizeBoard(store, { now: NOW });
    assert.deepEqual([counts(summary).todo, counts(summary).triage], [2, 1]);
  });

  it('колонки находятся по заголовку, если id легаси (c1..c4)', () => {
    store.columns.remove('todo');
    store.columns.remove('in_progress');
    store.columns.save({ id: 'c1', title: 'Todo', position: 20 });
    store.columns.save({ id: 'c2', title: 'In Progress', position: 21 });
    card('legacy-todo', 'c1');
    card('legacy-progress', 'c2');
    const summary = summarizeBoard(store, { now: NOW });
    assert.deepEqual([counts(summary).todo, counts(summary).inProgress, counts(summary).attention], [1, 1, 1]);
  });
});

describe('board-ping: сводка пула', () => {
  it('свободные слоты - только доступные модели; cooldown отдельным списком', () => {
    store.settings.set('pool.models', [
      { model: 'sub/alpha', count: 2 },
      { model: 'tokenharbor/beta', count: 1 },
    ]);
    card('k-busy', 'todo');
    agent('coder-alpha', 'sub/alpha');
    measurement('k-busy', 'coder-alpha');
    store.modelAvailability.markUnavailable({
      provider: 'tokenharbor', model: 'beta', windowKind: 'minute',
      until: new Date(NOW.getTime() + 60000).toISOString(), reason: '429', source: 'auto', streak: 1, now: NOW.toISOString(),
    });
    const pool = summarizePool(store, { now: NOW });
    assert.equal(pool.poolFree, 1);
    assert.equal(pool.free, 1);
    assert.deepEqual(pool.cooldown.map((row) => [row.short, row.slots]), [['beta', 1]]);
  });

  it('maxWorkers меньше count ограничивает слоты', () => {
    store.settings.set('pool.models', [{ model: 'sub/alpha', count: 4, maxWorkers: 1 }]);
    assert.equal(summarizePool(store, { now: NOW }).poolFree, 1);
  });

  it('ёмкость дерева субагентов ограничивает свободные слоты, если она меньше', () => {
    store.settings.set('pool.models', [{ model: 'sub/alpha', count: 2 }]);
    assert.equal(summarizePool(store, { now: NOW, subagentCapacity: { running: 7, limit: 8 } }).free, 1);
    assert.equal(summarizePool(store, { now: NOW, subagentCapacity: { running: 1, limit: 8 } }).free, 2);
    const summary = summarizeBoard(store, { now: NOW, subagentCapacity: { running: 7, limit: 8 } });
    assert.equal(summary.pool.subFree, 1);
  });
});

describe('board-ping: формат сообщения', () => {
  const summary = (pool = {}) => ({
    columns: { triage: 1, todo: 22, review: 0, testing: 0, preRelease: 2, inProgress: 3, attention: 1 },
    waiting: 26,
    pool: { free: 1, subFree: 1, cooldown: [{ model: 'tokenharbor/x', short: 'tokenharbor', slots: 1 }], ...pool },
  });

  it('разбивка по колонкам, слоты, sub и cooldown', () => {
    assert.equal(
      formatPing(summary()),
      '[доска] ждут обработки: Triage 1 · Todo 22 · Review 0 · Testing 0 · Pre-release 2 · In Progress 3 (внимание 1) · свободно слотов пула: 1 (sub 1) · в cooldown: tokenharbor 1. Проверь доску и запусти воркеров; если делать нечего - ответь одной строкой.',
    );
  });

  it('без ёмкости субагентов и cooldown - только число слотов', () => {
    const text = formatPing(summary({ subFree: null, cooldown: [] }));
    assert.match(text, /свободно слотов пула: 1\./);
    assert.doesNotMatch(text, /sub |cooldown/);
  });
});

describe('board-ping: решение о пинге', () => {
  const summary = ({ waiting = 0, free = 0, triage = 0 } = {}) => ({
    columns: { triage, todo: 0, review: 0, testing: 0, preRelease: 0, inProgress: 0, attention: 0 },
    waiting,
    pool: { free, subFree: null, cooldown: [] },
  });
  const state = (lastSignature = null, lastPingAt = null) => ({ ticks: 0, lastSignature, lastPingAt });

  it('есть работа - пинг, даже если числа не менялись', () => {
    const current = summary({ waiting: 2, free: 1 });
    const decision = pingDecision({ summary: current, state: state(signatureOf(current), at(0).toISOString()), now: at(5) });
    assert.equal(decision.shouldPing, true);
    assert.equal(decision.reason, 'work');
  });

  it('простой и неизменные числа - молчит до heartbeat', () => {
    const current = summary();
    const persisted = state(signatureOf(current), at(0).toISOString());
    assert.equal(pingDecision({ summary: current, state: persisted, now: at(10) }).shouldPing, false);
    assert.equal(pingDecision({ summary: current, state: persisted, now: at(30) }).reason, 'heartbeat');
  });

  it('числа изменились - пинг', () => {
    const current = summary({ waiting: 1, triage: 1 });
    const decision = pingDecision({ summary: current, state: state(signatureOf(summary()), at(0).toISOString()), now: at(1) });
    assert.equal(decision.reason, 'changed');
  });

  it('quietWhenUnchanged=false - строго каждый вызов', () => {
    const current = summary();
    const decision = pingDecision({
      summary: current,
      state: state(signatureOf(current), at(0).toISOString()),
      settings: { ...BOARD_PING_DEFAULTS, quietWhenUnchanged: false },
      now: at(1),
    });
    assert.equal(decision.shouldPing, true);
    assert.equal(decision.reason, 'always');
  });
});

describe('board-ping: ритм и доставка', () => {
  const deliverTo = (sent) => (text) => { sent.push(text); return true; };

  it('доставляет ровно на каждом 5-м тике', () => {
    const sent = [];
    for (let i = 1; i <= 4; i += 1) assert.equal(runBoardPing({ store, now: at(i), deliver: deliverTo(sent) }), null);
    assert.equal(sent.length, 0);
    const result = runBoardPing({ store, now: at(5), deliver: deliverTo(sent) });
    assert.equal(sent.length, 1);
    assert.equal(result.reason, 'changed');
    assert.match(sent[0], /^\[доска\] ждут обработки: Triage 0/);
  });

  it('everyTicks из настройки меняет ритм', () => {
    store.settings.set('boardPing.everyTicks', 2);
    const sent = [];
    runBoardPing({ store, now: at(1), deliver: deliverTo(sent) });
    runBoardPing({ store, now: at(2), deliver: deliverTo(sent) });
    assert.equal(sent.length, 1);
  });

  it('disabled не вызывает доставку', () => {
    store.settings.set('boardPing.enabled', false);
    const sent = [];
    for (let i = 1; i <= 10; i += 1) runBoardPing({ store, now: at(i), deliver: deliverTo(sent) });
    assert.deepEqual(sent, []);
  });

  it('нет порта доставки (нет корневого агента) - вызова нет, ритм идёт', () => {
    for (let i = 1; i <= 5; i += 1) assert.equal(runBoardPing({ store, now: at(i) }), null);
    const sent = [];
    for (let i = 6; i <= 10; i += 1) runBoardPing({ store, now: at(i), deliver: deliverTo(sent) });
    assert.equal(sent.length, 1);
  });

  it('простой: одинаковые числа не спамят, напоминание раз в heartbeatMin', () => {
    const sent = [];
    for (let i = 1; i <= 35; i += 1) runBoardPing({ store, now: at(i), deliver: deliverTo(sent) });
    assert.equal(sent.length, 2, 'пинг на 5-м тике и напоминание через 30 минут');
  });

  it('изменение чисел доски - пинг на следующем 5-м тике', () => {
    const sent = [];
    for (let i = 1; i <= 5; i += 1) runBoardPing({ store, now: at(i), deliver: deliverTo(sent) });
    card('k-new', 'triage');
    for (let i = 6; i <= 10; i += 1) runBoardPing({ store, now: at(i), deliver: deliverTo(sent) });
    assert.equal(sent.length, 2);
  });

  it('quietWhenUnchanged=false - каждый 5-й тик', () => {
    store.settings.set('boardPing.quietWhenUnchanged', false);
    const sent = [];
    for (let i = 1; i <= 15; i += 1) runBoardPing({ store, now: at(i), deliver: deliverTo(sent) });
    assert.equal(sent.length, 3);
  });

  it('рестарт не сбрасывает ритм и не дублирует пинг', () => {
    const sent = [];
    for (let i = 1; i <= 4; i += 1) runBoardPing({ store, now: at(i), deliver: deliverTo(sent) });
    const stateFile = boardPingStatePath(store);
    assert.equal(JSON.parse(fs.readFileSync(stateFile, 'utf8')).ticks, 4);
    store.close();
    store = openStore({ file: path.join(dir, 'orchestrator.db') });
    runBoardPing({ store, now: at(5), deliver: deliverTo(sent) });
    assert.equal(sent.length, 1);
    // После рестарта ритм продолжается: 6..10 без изменений и heartbeat - молчание.
    for (let i = 6; i <= 10; i += 1) runBoardPing({ store, now: at(i), deliver: deliverTo(sent) });
    assert.equal(sent.length, 1);
    assert.equal(fs.existsSync(path.join(dir, BOARD_PING_STATE_FILE)), true);
  });

  it('порт вернул false - пинг не отмечен доставленным и повторяется', () => {
    const sent = [];
    for (let i = 1; i <= 5; i += 1) runBoardPing({ store, now: at(i), deliver: () => false });
    for (let i = 6; i <= 10; i += 1) runBoardPing({ store, now: at(i), deliver: deliverTo(sent) });
    assert.equal(sent.length, 1);
  });

  it('ошибка followup не роняет тик: tick_error с шагом board_ping', () => {
    const run = (min) => tick({
      store, now: at(min),
      config: { boardPing: { deliver: () => { throw new Error('followup упал'); } } },
    });
    for (let i = 1; i <= 4; i += 1) assert.deepEqual(run(i), []);
    const events = run(5);
    const error = events.find((event) => event.kind === TICK_KINDS.tickError);
    assert.ok(error);
    assert.equal(error.payload.step, 'board_ping');
    assert.match(error.payload.message, /followup упал/);
  });

  it('тик доставляет пинг тем же портом', () => {
    const sent = [];
    const deliver = deliverTo(sent);
    for (let i = 1; i <= 5; i += 1) tick({ store, now: at(i), config: { boardPing: { deliver } } });
    assert.equal(sent.length, 1);
  });
});