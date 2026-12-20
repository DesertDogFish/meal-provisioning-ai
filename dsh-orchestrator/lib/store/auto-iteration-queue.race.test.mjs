// k6024: атомарность claim проверяется реальными процессами, а не только последовательными
// вызовами: два node-процесса одновременно клеймят одно задание - lease получает ровно один,
// второй получает пустой ответ; просроченный lease восстанавливается и перехватывается.
// Время в claim передаётся явно (фиксированные ISO-метки), поэтому тест детерминирован.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { openStore } from './index.mjs';

const WORKER = fileURLToPath(new URL('../../testlib/auto-iteration-queue-worker.mjs', import.meta.url));
const T0 = '2026-12-20T12:00:00.000Z';
const T1 = '2026-12-20T12:01:00.000Z';
const LEASE_MS = 60000;

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Ждать файл-маркер синхронно: дочерние процессы живут отдельно, циклу событий ждать нечего. */
function waitForFile(file, label, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (!fs.existsSync(file)) {
    if (Date.now() > deadline) throw new Error('таймаут ожидания маркера ' + label);
    sleep(2);
  }
}

/**
 * Стенд гонки: store на файле во временном каталоге и node-процессы-участники.
 * Протокол маркеров в каталоге: ready -> go -> attempt -> result (см. worker).
 */
function createRaceStand() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-iteration-race-'));
  const file = path.join(dir, 'orchestrator.db');
  const store = openStore({ file });
  const children = [];

  /** Запустить процесс-участник: claim пойдёт после общего go. */
  const start = (workerId, now) => {
    const marker = (kind) => path.join(dir, workerId + '.' + kind);
    const child = spawn(process.execPath, [WORKER, dir, file, workerId, now, String(LEASE_MS)], {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    });
    children.push(child);
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    const done = new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code, signal) => {
        if (code !== 0) {
          reject(new Error(workerId + ': процесс завершился (' + (signal ?? code) + ')\n' + stderr));
          return;
        }
        resolve(JSON.parse(fs.readFileSync(marker('result'), 'utf8')));
      });
    });
    return { workerId, ready: marker('ready'), attempt: marker('attempt'), done };
  };

  return {
    dir,
    store,
    start,
    openGate: () => fs.writeFileSync(path.join(dir, 'go'), ''),
    dispose() {
      for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill();
      store.close();
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    },
  };
}

describe('k6024: claim держит гонку между процессами', () => {
  it('два node-процесса одновременно клеймят одно задание: lease получает ровно один', async () => {
    const stand = createRaceStand();
    try {
      const enqueued = stand.store.autoIterationQueue.enqueue({ cardId: 'k1', doneAt: T0, now: T0 });
      const workers = ['w1', 'w2'].map((workerId) => stand.start(workerId, T1));
      for (const worker of workers) waitForFile(worker.ready, worker.workerId + '.ready');

      // Держим write-lock (BEGIN IMMEDIATE), пока оба процесса входят в claim: их BEGIN IMMEDIATE
      // ждёт коммита, поэтому перекрытие транзакций задаёт протокол маркеров, а не скорость машины.
      stand.store.transaction(() => {
        stand.openGate();
        for (const worker of workers) waitForFile(worker.attempt, worker.workerId + '.attempt');
        sleep(100); // окно: оба процесса доходят до BEGIN IMMEDIATE и встают в ожидание блокировки
      });

      const results = await Promise.all(workers.map((worker) => worker.done));
      const winners = results.filter((result) => result.job);
      const losers = results.filter((result) => !result.job);
      assert.equal(winners.length, 1, 'ровно один процесс получил lease: ' + JSON.stringify(results));
      assert.equal(losers.length, 1, 'второй процесс получил пустой ответ');
      assert.equal(losers[0].job, null, 'проигравший получает null, а не ошибку');

      const rows = stand.store.autoIterationQueue.list();
      assert.equal(rows.length, 1, 'гонка не создала дубль задания');
      assert.equal(rows[0].id, enqueued.job.id);
      assert.equal(rows[0].status, 'running');
      assert.equal(rows[0].workerId, winners[0].workerId, 'lease у победителя');
      assert.equal(rows[0].attempts, 1, 'одно задание - одна выдача');
    } finally {
      stand.dispose();
    }
  });

  it('два задания и два процесса: активный lease остаётся один', async () => {
    const stand = createRaceStand();
    try {
      stand.store.autoIterationQueue.enqueue({ cardId: 'k1', doneAt: T0, now: T0 });
      stand.store.autoIterationQueue.enqueue({ cardId: 'k2', doneAt: T0, now: T0 });
      const workers = ['w1', 'w2'].map((workerId) => stand.start(workerId, T1));
      for (const worker of workers) waitForFile(worker.ready, worker.workerId + '.ready');

      stand.store.transaction(() => {
        stand.openGate();
        for (const worker of workers) waitForFile(worker.attempt, worker.workerId + '.attempt');
        sleep(100);
      });

      const results = await Promise.all(workers.map((worker) => worker.done));
      assert.equal(results.filter((result) => result.job).length, 1, 'второй процесс не получает второй lease');
      assert.equal(stand.store.autoIterationQueue.list({ status: 'running' }).length, 1, 'один активный воркер на очередь');
      assert.equal(stand.store.autoIterationQueue.list({ status: 'pending' }).length, 1, 'второе задание ждёт');
    } finally {
      stand.dispose();
    }
  });

  it('просроченный lease восстанавливается и перехватывается другим процессом', async () => {
    const stand = createRaceStand();
    try {
      stand.store.autoIterationQueue.enqueue({ cardId: 'k1', doneAt: T0, now: T0 });
      const first = stand.start('w1', T1);
      waitForFile(first.ready, 'w1.ready');
      stand.openGate();
      const claimed = (await first.done).job;
      assert.equal(claimed.status, 'running');
      assert.equal(claimed.workerId, 'w1');

      const afterExpiry = new Date(Date.parse(T1) + LEASE_MS + 1000).toISOString();
      const second = stand.start('w2', afterExpiry);
      waitForFile(second.ready, 'w2.ready'); // go уже открыт - второй процесс стартует сразу
      const recovered = (await second.done).job;
      assert.equal(recovered.id, claimed.id, 'та же строка, без дубля');
      assert.equal(recovered.workerId, 'w2', 'просроченный lease перехвачен');
      assert.equal(recovered.attempts, 2);

      const rows = stand.store.autoIterationQueue.list();
      assert.equal(rows.length, 1);
      assert.equal(rows[0].status, 'running');
      assert.equal(rows[0].workerId, 'w2');
    } finally {
      stand.dispose();
    }
  });
});
