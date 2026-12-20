// k6002: CLI worker-процесса - разбор аргументов, ручные команды (--status/--requeue),
// ограниченный лог и запуск одного задания.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { createCappedLog, main, parseArgs } from './auto-iteration-worker.mjs';

let dir;
let file;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-iter-cli-'));
  file = path.join(dir, 'orchestrator.db');
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
  file = null;
});

const output = () => {
  const chunks = [];
  return { chunks, stream: { write: (text) => chunks.push(String(text)) }, text: () => chunks.join('') };
};

describe('k6002: parseArgs', () => {
  it('дефолты и явные значения', () => {
    const defaults = parseArgs([]);
    assert.equal(defaults.job, null);
    assert.equal(defaults.next, false);
    assert.equal(defaults.maxAttempts, 5);
    assert.deepEqual(defaults.backoffSec, [60, 300, 1800, 3600]);
    const parsed = parseArgs(['--store', 'db.sqlite', '--root', 'r', '--job', '7', '--worker-id', 'w', '--backoff', '10,20']);
    assert.equal(parsed.store, 'db.sqlite');
    assert.equal(parsed.root, 'r');
    assert.equal(parsed.job, 7);
    assert.equal(parsed.workerId, 'w');
    assert.deepEqual(parsed.backoffSec, [10, 20]);
  });

  it('мусорные аргументы - ошибка, а не молчаливый дефолт', () => {
    assert.throws(() => parseArgs(['--nope']), /неизвестный аргумент/);
    assert.throws(() => parseArgs(['--job', 'x']), /целый id/);
    assert.throws(() => parseArgs(['--store']), /нужно значение/);
    assert.throws(() => parseArgs(['--backoff', 'x']), /список секунд/);
  });
});

describe('k6002: main', () => {

  it('--status печатает очередь, --requeue возвращает blocked в pending', () => {
    let store = openStore({ file });
    store.autoIterationQueue.enqueue({ cardId: 'k1', doneAt: '2026-12-20T12:00:00.000Z' });
    const job = store.autoIterationQueue.claim({ workerId: 'w1', leaseMs: 60000 });
    store.autoIterationQueue.block(job.id, { workerId: 'w1', error: 'красный guard' });
    store.close();

    const status = output();
    assert.equal(main(['--store', file, '--status'], { stdout: status.stream, stderr: output().stream }), 0);
    assert.match(status.text(), new RegExp('status'));

    const requeue = output();
    assert.equal(main(['--store', file, '--requeue', 'k1'], { stdout: requeue.stream, stderr: output().stream }), 0);
    assert.match(requeue.text(), new RegExp('pending'));
    store = openStore({ file });
    assert.equal(store.autoIterationQueue.get(job.id).status, 'pending');
    store.close();
  });

  it('без --store или действия - код 2 и подсказка', () => {
    const errors = output();
    assert.equal(main([], { stdout: output().stream, stderr: errors.stream }), 2);
    assert.match(errors.text(), /--store/);
    const noAction = output();
    assert.equal(main(['--store', file], { stdout: output().stream, stderr: noAction.stream }), 2);
    assert.match(noAction.text(), /--job/);
  });

  it('--next на пустой очереди - idle, код 0', () => {
    const store = openStore({ file });
    store.close();
    const out = output();
    assert.equal(main(['--store', file, '--next'], { stdout: out.stream, stderr: output().stream }), 0);
    assert.match(out.text(), /idle/);
  });
});

describe('k6002: ограниченный лог', () => {
  it('не растёт бесконечно: при переполнении остаётся хвост', () => {
    const logFile = path.join(dir, 'worker.log');
    const log = createCappedLog(logFile, { maxBytes: 400 });
    for (let i = 0; i < 50; i += 1) log('строка ' + i + ' ' + 'x'.repeat(30));
    const size = fs.statSync(logFile).size;
    assert.ok(size <= 500, 'размер ' + size);
    assert.match(fs.readFileSync(logFile, 'utf8'), /строка 49/);
  });
});