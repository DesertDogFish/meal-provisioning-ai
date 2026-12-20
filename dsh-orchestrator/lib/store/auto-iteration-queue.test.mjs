// k6002: durable-очередь автозакрытия - идемпотентная постановка, lease, восстановление,
// backoff, блокировка и ручной requeue.
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { openStore } from './index.mjs';
import { backoffSeconds, nextAttemptAt } from './auto-iteration-queue.mjs';

const T0 = '2026-12-20T12:00:00.000Z';
const at = (min) => new Date(Date.parse(T0) + min * 60000);

let store;
beforeEach(() => {
  store = openStore({ file: ':memory:' });
});

const queue = () => store.autoIterationQueue;
const lease = { workerId: 'w1', leaseMs: 60000 };

describe('k6002: backoff', () => {
  it('растёт по ступеням и упирается в потолок', () => {
    assert.equal(backoffSeconds(1), 60);
    assert.equal(backoffSeconds(2), 300);
    assert.equal(backoffSeconds(3), 1800);
    assert.equal(backoffSeconds(4), 3600);
    assert.equal(backoffSeconds(9), 3600);
    assert.equal(backoffSeconds(1, [10, 20]), 10);
    assert.equal(backoffSeconds(5, [10, 20]), 20);
    assert.equal(backoffSeconds(1, []), 0);
  });

  it('nextAttemptAt = now + ступень', () => {
    assert.equal(nextAttemptAt({ now: at(0), attempts: 2 }), '2026-12-20T12:05:00.000Z');
  });
});

describe('k6002: постановка', () => {
  it('идемпотентна по cardId+doneAt: повтор не создаёт дубль, новое поколение - новая строка', () => {
    const first = queue().enqueue({ cardId: 'k1', doneAt: at(0), now: at(1) });
    assert.equal(first.created, true);
    assert.equal(first.job.status, 'pending');
    assert.equal(first.job.attempts, 0);
    const again = queue().enqueue({ cardId: 'k1', doneAt: at(0), now: at(2) });
    assert.equal(again.created, false);
    assert.equal(again.job.id, first.job.id);
    assert.equal(queue().list().length, 1);
    const nextGeneration = queue().enqueue({ cardId: 'k1', doneAt: at(5), now: at(6) });
    assert.equal(nextGeneration.created, true);
    assert.equal(queue().list().length, 2);
  });

  it('без cardId или doneAt отказывает', () => {
    assert.throws(() => queue().enqueue({ doneAt: at(0) }), /cardId/);
    assert.throws(() => queue().enqueue({ cardId: 'k1' }), /doneAt/);
  });
});

describe('k6002: lease и восстановление', () => {
  it('одно задание захватывает только один воркер, пока lease жив', () => {
    queue().enqueue({ cardId: 'k1', doneAt: at(0), now: at(1) });
    const first = queue().claim({ ...lease, now: at(2) });
    assert.equal(first.status, 'running');
    assert.equal(first.workerId, 'w1');
    assert.equal(first.attempts, 1);
    assert.equal(queue().claim({ workerId: 'w2', leaseMs: 60000, now: at(2) }), null, 'второй воркер ждёт lease');
  });

  it('просроченный lease возвращается в очередь и захватывается снова', () => {
    queue().enqueue({ cardId: 'k1', doneAt: at(0), now: at(1) });
    const first = queue().claim({ ...lease, now: at(2) });
    const second = queue().claim({ workerId: 'w2', leaseMs: 60000, now: at(4) });
    assert.equal(second.id, first.id, 'та же строка, без дубля');
    assert.equal(second.workerId, 'w2');
    assert.equal(second.attempts, 2);
    assert.equal(queue().list().length, 1);
  });

  it('recoverExpired не трогает живой lease', () => {
    queue().enqueue({ cardId: 'k1', doneAt: at(0), now: at(1) });
    queue().claim({ ...lease, now: at(2) });
    assert.equal(queue().recoverExpired({ now: at(2) }), 0);
    assert.equal(queue().recoverExpired({ now: at(10) }), 1);
    assert.equal(queue().list()[0].status, 'pending');
  });
});

describe('k6016: fencing lease', () => {
  it('renew продлевает только свой живой lease и не сокращает выданный', () => {
    queue().enqueue({ cardId: 'k1', doneAt: at(0), now: at(1) });
    const job = queue().claim({ ...lease, now: at(2) }); // lease до at(3)
    assert.equal(queue().renew(job.id, { workerId: 'w2', leaseMs: 60000, now: at(2) }), null, 'чужой worker');
    const renewed = queue().renew(job.id, { workerId: 'w1', leaseMs: 600000, now: at(2) });
    assert.equal(renewed.workerId, 'w1');
    assert.equal(Date.parse(renewed.leaseUntil), Date.parse(at(2)) + 600000);
    const short = queue().renew(job.id, { workerId: 'w1', leaseMs: 1000, now: at(4) });
    assert.equal(Date.parse(short.leaseUntil), Date.parse(at(2)) + 600000, 'короткий renew не сокращает lease');
    assert.equal(queue().renew(job.id, { workerId: 'w1', leaseMs: 60000, now: at(13) }), null, 'lease истёк');
  });

  it('renew после перехвата задания новым воркером отказывает старому', () => {
    queue().enqueue({ cardId: 'k1', doneAt: at(0), now: at(1) });
    const first = queue().claim({ ...lease, now: at(2) });
    const second = queue().claim({ workerId: 'w2', leaseMs: 60000, now: at(4) });
    assert.equal(second.id, first.id);
    assert.equal(queue().renew(first.id, { workerId: 'w1', leaseMs: 60000, now: at(4) }), null);
    assert.equal(queue().renew(first.id, { workerId: 'w2', leaseMs: 60000, now: at(4) }).workerId, 'w2');
  });
});

describe('k6002: исходы', () => {
  it('complete принимает только владельца lease', () => {
    queue().enqueue({ cardId: 'k1', doneAt: at(0), now: at(1) });
    const job = queue().claim({ ...lease, now: at(2) });
    const wrong = queue().complete(job.id, { workerId: 'w2', now: at(3) });
    assert.equal(wrong.status, 'running', 'чужой не меняет строку');
    const done = queue().complete(job.id, { workerId: 'w1', note: 'clean', now: at(4) });
    assert.equal(done.status, 'done');
    assert.equal(queue().claim({ ...lease, now: at(5) }), null, 'done не выдаётся');
  });

  it('fail пишет nextAttemptAt: до срока не выдаётся, после - новая попытка', () => {
    queue().enqueue({ cardId: 'k1', doneAt: at(0), now: at(1) });
    const job = queue().claim({ ...lease, now: at(2) });
    queue().fail(job.id, { workerId: 'w1', error: 'boom', nextAttemptAt: at(5), now: at(2) });
    assert.equal(queue().get(job.id).status, 'failed');
    assert.equal(queue().claim({ workerId: 'w2', leaseMs: 60000, now: at(4) }), null, 'backoff не истёк');
    const retry = queue().claim({ workerId: 'w2', leaseMs: 60000, now: at(6) });
    assert.equal(retry.id, job.id);
    assert.equal(retry.attempts, 2);
  });

  it('block держит до ручного requeue, requeue даёт свежий бюджет', () => {
    queue().enqueue({ cardId: 'k1', doneAt: at(0), now: at(1) });
    const job = queue().claim({ ...lease, now: at(2) });
    queue().block(job.id, { error: 'красный guard', now: at(3) });
    assert.equal(queue().get(job.id).status, 'blocked');
    assert.equal(queue().claim({ ...lease, now: at(100) }), null, 'blocked сам не повторяется');
    const requeued = queue().requeue({ cardId: 'k1', now: at(101) });
    assert.equal(requeued.status, 'pending');
    assert.equal(requeued.attempts, 0);
    assert.equal(requeued.lastError, '');
    const claimed = queue().claim({ ...lease, now: at(102) });
    assert.equal(claimed.id, job.id);
    assert.equal(claimed.attempts, 1);
  });

  it('release возвращает попытку: spawn не дошёл до воркера', () => {
    queue().enqueue({ cardId: 'k1', doneAt: at(0), now: at(1) });
    const job = queue().claim({ ...lease, now: at(2) });
    const released = queue().release(job.id, { workerId: 'w1', error: 'spawn', now: at(3) });
    assert.equal(released.status, 'pending');
    assert.equal(released.attempts, 0);
    assert.equal(queue().claim({ ...lease, now: at(4) }).attempts, 1);
  });
});