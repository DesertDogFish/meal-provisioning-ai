// k6002: supervisor автозакрытия - главный процесс только ставит в очередь и запускает
// worker; timeout убивает дерево, backoff растёт, повторный тик не плодит процессы.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { createCardTools } from '../tools/cards.mjs';
import { createAutoIterationSupervisor, killProcessTree, readAutoIterationSettings } from './auto-iteration-supervisor.mjs';

const T0 = '2026-12-20T12:00:00.000Z';
const at = (min) => new Date(Date.parse(T0) + min * 60000);

let dir;
let store;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-iter-sup-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  store.columns.save({ id: 'done', title: 'Done', position: 1 });
  store.settings.set('autoIteration.enabled', true);
});
afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

function doneCard(id = 'k1') {
  store.cards.create({ id, columnId: 'todo', title: 'Done ' + id, type: 'feat', complexity: 2, estimateMin: 10 });
  store.measurements.add({
    cardId: id, agent: 'coder-1', model: 'm', startTs: T0, finishTs: '2026-12-20T12:10:00.000Z',
    estimateMin: 10, complexity: 2, rounds: 1,
    stages: [{ name: 'implement', sec: 600 }], stagesSource: 'hooks',
  });
  createCardTools({ store, actor: 'lead', rulesVersion: '1' }).move(id, 'done', 'сдано', { confirm: true });
}

/** Фейковый дочерний процесс: тест сам решает, когда он «завершился». */
function fakeChild(pid = 4242) {
  const handlers = new Map();
  return {
    pid,
    on(event, handler) { handlers.set(event, handler); return this; },
    emit(event, ...args) { handlers.get(event)?.(...args); },
  };
}

/** Ручные таймеры: тест вызывает fn(), не дожидаясь реального времени. */
function timerControl() {
  const timers = [];
  return {
    timers,
    setTimer: (fn, ms) => { const timer = { fn, ms, cleared: false, unref() {} }; timers.push(timer); return timer; },
    clearTimer: (timer) => { timer.cleared = true; },
    fire: (index = timers.length - 1) => timers[index].fn(),
  };
}

function makeSupervisor({ spawn, killed = [], timers = timerControl(), clock = () => new Date() } = {}) {
  const supervisor = createAutoIterationSupervisor({
    spawn,
    killTree: (pid) => killed.push(pid),
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    idFactory: () => 'test',
    clock,
  });
  return { supervisor, timers, killed };
}

describe('k6002: killProcessTree', () => {
  it('Windows - taskkill дерева, POSIX - группа процессов с фолбэком', () => {
    const spawned = [];
    const spawnSpy = (command, args) => { spawned.push([command, args]); return { on() {} }; };
    assert.equal(killProcessTree(4321, { platform: 'win32', spawn: spawnSpy }), true);
    assert.deepEqual(spawned[0], ['taskkill', ['/pid', '4321', '/T', '/F']]);

    const killed = [];
    assert.equal(killProcessTree(4321, { platform: 'linux', kill: (pid, signal) => killed.push([pid, signal]) }), true);
    assert.deepEqual(killed, [[-4321, 'SIGKILL']]);

    const fallback = [];
    const kill = (pid, signal) => { fallback.push([pid, signal]); if (pid < 0) throw new Error('нет группы'); };
    assert.equal(killProcessTree(4321, { platform: 'linux', kill }), true);
    assert.deepEqual(fallback, [[-4321, 'SIGKILL'], [4321, 'SIGKILL']]);
    assert.equal(killProcessTree(0, { platform: 'linux', kill: () => {} }), false);
  });
});

describe('k6002: supervisor', () => {
  it('один проход: постановка + один процесс; пока он активен, второй не запускается', () => {
    doneCard('k1');
    const spawns = [];
    const { supervisor } = makeSupervisor({ spawn: (command, args) => { spawns.push({ command, args }); return fakeChild(); } });
    const first = supervisor.run({ store, root: dir, now: at(1) });
    assert.equal(first.spawned, true);
    assert.equal(first.enqueued, 1);
    assert.equal(spawns.length, 1);
    const job = store.autoIterationQueue.get(first.jobId);
    assert.equal(job.status, 'running');
    assert.match(spawns[0].args.join(' '), /--job \d+/);
    assert.match(spawns[0].args.join(' '), /--worker-id auto-test/);
    const second = supervisor.run({ store, root: dir, now: at(2) });
    assert.equal(second.spawned, false);
    assert.equal(second.activeJobId, first.jobId);
    assert.equal(spawns.length, 1, 'второй процесс не плодится');
    assert.equal(store.autoIterationQueue.list().length, 1, 'постановка идемпотентна');
  });

  it('выключенный флаг ничего не делает', () => {
    doneCard('k0');
    store.settings.set('autoIteration.enabled', false);
    const spawns = [];
    const { supervisor } = makeSupervisor({ spawn: () => { spawns.push(1); return fakeChild(); } });
    assert.deepEqual(supervisor.run({ store, root: dir, now: at(1) }), { enabled: false, spawned: false, enqueued: 0 });
    assert.equal(spawns.length, 0);
    assert.equal(store.autoIterationQueue.list().length, 0);
  });

  it('таймаут: дерево убито, попытка failed, nextAttemptAt = now + 60 с, событие одно', () => {
    doneCard('kt');
    const child = fakeChild(777);
    let clockNow = at(1);
    const { supervisor, timers, killed } = makeSupervisor({ spawn: () => child, clock: () => clockNow });
    const result = supervisor.run({ store, root: dir });
    assert.equal(result.spawned, true);
    timers.fire(0);
    assert.deepEqual(killed, [777], 'убит процесс воркера');
    const row = store.autoIterationQueue.get(result.jobId);
    assert.equal(row.status, 'failed');
    assert.equal(row.attempts, 1);
    assert.equal(Date.parse(row.nextAttemptAt) - clockNow.getTime(), 60000);
    const errors = store.events.list({ kind: 'tick_error' });
    assert.equal(errors.length, 1);
    assert.match(errors[0].payload.message, /таймаут/);
    assert.equal(supervisor.activeJobId, null);
    // Поздний exit убитого процесса не считает попытку второй раз.
    child.emit('exit', null, 'SIGKILL');
    assert.equal(store.autoIterationQueue.get(result.jobId).attempts, 1);
    assert.equal(store.events.list({ kind: 'tick_error' }).length, 1);
  });

  it('повторный таймаут после backoff даёт следующую ступень (60 → 300 с)', () => {
    doneCard('kb');
    const timers = timerControl();
    const killed = [];
    let child = fakeChild(1);
    let clockNow = at(1);
    const { supervisor } = makeSupervisor({ spawn: () => child, killed, timers, clock: () => clockNow });
    const first = supervisor.run({ store, root: dir });
    timers.fire(0);
    const row = store.autoIterationQueue.get(first.jobId);
    const retryAt = new Date(Date.parse(row.nextAttemptAt) + 1000);
    clockNow = retryAt;
    child = fakeChild(2);
    const second = supervisor.run({ store, root: dir });
    assert.equal(second.spawned, true);
    assert.equal(store.autoIterationQueue.get(first.jobId).attempts, 2);
    timers.fire(timers.timers.length - 1);
    const after = store.autoIterationQueue.get(first.jobId);
    assert.equal(Date.parse(after.nextAttemptAt) - retryAt.getTime(), 300000);
    assert.deepEqual(killed, [1, 2]);
  });

  it('падение воркера без исхода: failed и восстановление после backoff без дубля', () => {
    doneCard('kc');
    const timers = timerControl();
    const child = fakeChild(50);
    let clockNow = at(1);
    const { supervisor } = makeSupervisor({ spawn: () => child, timers, clock: () => clockNow });
    const first = supervisor.run({ store, root: dir });
    child.emit('exit', 1, null);
    assert.equal(supervisor.activeJobId, null);
    const row = store.autoIterationQueue.get(first.jobId);
    assert.equal(row.status, 'failed');
    assert.equal(row.attempts, 1);
    assert.equal(supervisor.run({ store, root: dir }).spawned, false, 'backoff не истёк');
    const retryAt = new Date(Date.parse(row.nextAttemptAt) + 1000);
    clockNow = retryAt;
    const second = supervisor.run({ store, root: dir });
    assert.equal(second.spawned, true);
    assert.equal(second.jobId, first.jobId, 'та же задача, без дубля');
    assert.equal(store.autoIterationQueue.list().length, 1);
  });

  it('ошибка запуска воркера: backoff и лимит попыток, а не ретрай каждый тик', () => {
    doneCard('ke');
    store.settings.set('autoIteration.maxAttempts', 2);
    const timers = timerControl();
    let child = fakeChild(11);
    let clockNow = at(1);
    const { supervisor } = makeSupervisor({ spawn: () => child, timers, clock: () => clockNow });
    const first = supervisor.run({ store, root: dir });
    assert.equal(first.spawned, true);
    child.emit('error', new Error('spawn ENOENT'));
    const failed = store.autoIterationQueue.get(first.jobId);
    assert.equal(failed.status, 'failed');
    assert.equal(failed.attempts, 1);
    assert.equal(failed.workerId, null);
    assert.equal(Date.parse(failed.nextAttemptAt) - clockNow.getTime(), 60000);
    assert.equal(timers.timers[0].cleared, true, 'таймер снят');
    assert.equal(supervisor.run({ store, root: dir }).spawned, false, 'до backoff повтора нет');

    clockNow = new Date(Date.parse(failed.nextAttemptAt) + 1000);
    child = fakeChild(12);
    const second = supervisor.run({ store, root: dir });
    assert.equal(second.spawned, true);
    assert.equal(second.jobId, first.jobId);
    child.emit('error', new Error('spawn ENOENT'));
    const blocked = store.autoIterationQueue.get(first.jobId);
    assert.equal(blocked.status, 'blocked', 'лимит попыток исчерпан');
    assert.equal(blocked.attempts, 2);
    assert.match(blocked.lastError, /не запустился/);
    clockNow = new Date(Date.parse(blocked.updatedAt) + 3600000);
    assert.equal(supervisor.run({ store, root: dir }).spawned, false, 'blocked сам не повторяется');
  });

  it('dispose: таймер снят, живой воркер убит', () => {
    doneCard('kd');
    const { supervisor, timers, killed } = makeSupervisor({ spawn: () => fakeChild(99) });
    supervisor.run({ store, root: dir, now: at(1) });
    supervisor.dispose();
    assert.equal(timers.timers[0].cleared, true);
    assert.deepEqual(killed, [99]);
    assert.equal(supervisor.activeJobId, null);
  });

  it('настройки: дефолты и значения store', () => {
    assert.deepEqual(readAutoIterationSettings({}), {
      enabled: false, limit: 5, timeoutSec: 60, maxAttempts: 5, backoffSec: [60, 300, 1800, 3600],
    });
    store.settings.set('autoIteration.limit', 3);
    store.settings.set('autoIteration.timeoutSec', 120);
    store.settings.set('autoIteration.backoffSec', [10, 20]);
    const settings = readAutoIterationSettings(store);
    assert.equal(settings.enabled, true);
    assert.equal(settings.limit, 3);
    assert.equal(settings.timeoutSec, 120);
    assert.deepEqual(settings.backoffSec, [10, 20]);
  });
});