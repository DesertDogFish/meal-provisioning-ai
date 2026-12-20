// k6024: процесс-участник гонки claim для теста auto-iteration-queue.race.test.mjs.
//
// Порядок шагов фиксируется файловыми маркерами, а не временем:
//   <worker>.ready   - store открыт, процесс готов;
//   go               - общий старт (пишет тест; в гонке за lease - держа write-lock БД);
//   <worker>.attempt - процесс входит в claim;
//   <worker>.result  - исход ({job} или {error}), пишется перед выходом.
// Так оба процесса входят в claim детерминированно, до коммита держателя блокировки.
import fs from 'node:fs';
import path from 'node:path';

import { openStore } from '../lib/store/index.mjs';

const [dir, dbFile, workerId, nowIso, leaseMsRaw] = process.argv.slice(2);
const leaseMs = Number(leaseMsRaw);
const marker = (kind) => path.join(dir, workerId + '.' + kind);
const writeJson = (file, value) => fs.writeFileSync(file, JSON.stringify(value), 'utf8');
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function waitForFile(file, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (!fs.existsSync(file)) {
    if (Date.now() > deadline) throw new Error('таймаут ожидания маркера ' + path.basename(file));
    sleep(2);
  }
}

const store = openStore({ file: dbFile });
try {
  writeJson(marker('ready'), { workerId, pid: process.pid });
  waitForFile(path.join(dir, 'go'));
  writeJson(marker('attempt'), { workerId, pid: process.pid });
  const job = store.autoIterationQueue.claim({ workerId, leaseMs, now: new Date(nowIso) });
  writeJson(marker('result'), { workerId, pid: process.pid, job });
} catch (error) {
  writeJson(marker('result'), { workerId, pid: process.pid, error: String(error?.stack ?? error) });
  process.exitCode = 1;
} finally {
  store.close();
}
