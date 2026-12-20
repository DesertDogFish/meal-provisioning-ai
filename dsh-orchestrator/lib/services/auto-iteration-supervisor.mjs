// k6002: supervisor автозакрытия итераций в главном процессе DSH - только дешёвые шаги.
//
// Один проход (run) делает ровно три вещи без синхронной тяжёлой работы:
//  1) ставит Done-карточки в durable-очередь (enqueueDoneIterations - чтение store + INSERT),
//  2) если воркер уже активен - ничего больше не запускает (concurrency = 1 по lease),
//  3) иначе атомарно захватывает одно задание (lease) и асинхронно запускает worker-процесс;
//     таймер по timeoutSec убивает процесс вместе с деревом и помечает попытку failed/blocked.
//
// Никаких execSync/guard/metrics здесь нет: они живут в дочернем worker-процессе
// (lib/cli/auto-iteration-worker.mjs -> services/auto-iteration-worker.mjs). Падение/
// рестарт DSH не теряет задание: lease истекает, следующий захват возвращает его в очередь.
import { spawn as nodeSpawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { bundleModule } from '../runtime-paths.mjs';
import { DEFAULT_BACKOFF_SEC, DEFAULT_MAX_ATTEMPTS, nextAttemptAt } from '../store/auto-iteration-queue.mjs';
import { enqueueDoneIterations } from './auto-iteration.mjs';
import { bounded, emitAutoIterationFailure } from './auto-iteration-events.mjs';

/** Дефолты настроек autoIteration.* (реестр O.6): выключатель, лимит постановки, таймаут, попытки, backoff. */
export const AUTO_ITERATION_DEFAULTS = Object.freeze({
  enabled: false,
  limit: 5,
  timeoutSec: 60,
  maxAttempts: DEFAULT_MAX_ATTEMPTS,
  backoffSec: DEFAULT_BACKOFF_SEC,
});

/** Запас lease сверх таймаута: пока воркер жив, задание не может быть захвачено снова. */
export const LEASE_MARGIN_MS = 30000;

const positiveInt = (value, fallback) => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
};

/**
 * Настройки из store: невалидное значение откатывается к дефолту (битая настройка не
 * должна ломать обслуживание), отсутствующий ключ - тоже дефолт.
 */
export function readAutoIterationSettings(store) {
  const get = (key, fallback) => {
    try {
      const value = store?.settings?.get?.(key, fallback);
      return value === undefined || value === null ? fallback : value;
    } catch {
      return fallback;
    }
  };
  const backoff = (value) => {
    const list = Array.isArray(value)
      ? value.map((item) => Number(item)).filter((item) => Number.isFinite(item) && item > 0)
      : [];
    return list.length ? list : DEFAULT_BACKOFF_SEC;
  };
  return {
    enabled: get('autoIteration.enabled', AUTO_ITERATION_DEFAULTS.enabled) === true,
    limit: Math.min(50, positiveInt(get('autoIteration.limit', AUTO_ITERATION_DEFAULTS.limit), AUTO_ITERATION_DEFAULTS.limit)),
    timeoutSec: Math.min(600, positiveInt(get('autoIteration.timeoutSec', AUTO_ITERATION_DEFAULTS.timeoutSec), AUTO_ITERATION_DEFAULTS.timeoutSec)),
    maxAttempts: Math.min(20, positiveInt(get('autoIteration.maxAttempts', AUTO_ITERATION_DEFAULTS.maxAttempts), AUTO_ITERATION_DEFAULTS.maxAttempts)),
    backoffSec: backoff(get('autoIteration.backoffSec', AUTO_ITERATION_DEFAULTS.backoffSec)),
  };
}

/** Корень проекта: явный параметр, иначе каталог store (<root>/.dsh/orchestrator.db). */
export function projectRootOf({ store, root } = {}) {
  if (typeof root === 'string' && root.trim()) return path.resolve(root);
  const file = typeof store?.file === 'string' ? store.file : '';
  if (file && file !== ':memory:') return path.dirname(path.dirname(path.resolve(file)));
  return process.cwd();
}

/**
 * Убить процесс вместе с дочерними. Windows - дерево через taskkill /T (асинхронно, без
 * блокировки главного потока); POSIX - группа процессов (воркер запущен detached).
 * Ошибка убийства не бросается: задание всё равно будет помечено, а lease истечёт.
 * @returns {boolean} удалось ли отправить команду.
 */
export function killProcessTree(pid, { platform = process.platform, spawn = nodeSpawn, kill = process.kill } = {}) {
  const target = Number(pid);
  if (!Number.isInteger(target) || target <= 0) return false;
  if (platform === 'win32') {
    try {
      const killer = spawn('taskkill', ['/pid', String(target), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      killer?.on?.('error', () => {});
      return true;
    } catch {
      return false;
    }
  }
  try {
    kill(-target, 'SIGKILL');
    return true;
  } catch {
    try {
      kill(target, 'SIGKILL');
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Supervisor: одно активное задание на процесс, состояние живёт между тиками.
 *
 * Порты (spawn/killTree/setTimer/clearTimer/idFactory) - для тестов: боевые значения
 * по умолчанию. run() синхронный и быстрый: он не ждёт воркер, а вешает обработчики.
 */
export function createAutoIterationSupervisor({
  spawn = nodeSpawn,
  killTree = killProcessTree,
  workerEntry = bundleModule('cli/auto-iteration-worker'),
  execPath = process.execPath,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  idFactory = () => randomUUID(),
  platform = process.platform,
  clock = () => new Date(),
} = {}) {
  /** @type {{jobId: number, workerId: string, child: object, timer: any, settled: boolean}|null} */
  let active = null;

  const workerArgs = ({ store, root, job, workerId, settings }) => [
    workerEntry,
    '--store', String(store.file),
    '--root', root,
    '--job', String(job.id),
    '--worker-id', workerId,
    '--max-attempts', String(settings.maxAttempts),
    '--backoff', settings.backoffSec.join(','),
    // Тот же срок, что у захвата: fencing перед записью продлевает lease на него (k6016).
    '--lease-ms', String(settings.timeoutSec * 1000 + LEASE_MARGIN_MS),
    '--log', path.join(root, 'tmp', 'auto-iteration-worker.log'),
  ];

  /** Исход упавшего/убитого воркера: попытка уже учтена захватом, дальше backoff или блок. */
  const settleFailure = ({ store, job, workerId, settings, message, now }) => {
    const current = store.autoIterationQueue.get(job.id);
    if (!current || current.status !== 'running' || current.workerId !== workerId) return current;
    if (current.attempts >= settings.maxAttempts) {
      store.autoIterationQueue.block(job.id, {
        workerId, error: message + ' · попыток ' + current.attempts + ' - нужен ручной requeue', now,
      });
    } else {
      const next = nextAttemptAt({ now, attempts: current.attempts, backoffSec: settings.backoffSec });
      store.autoIterationQueue.fail(job.id, { workerId, error: message, nextAttemptAt: next, now });
    }
    emitAutoIterationFailure(store, { cardId: job.cardId, message, blocked: current.attempts >= settings.maxAttempts, now });
    return store.autoIterationQueue.get(job.id);
  };

  const run = ({ store, root = null, now = clock() } = {}) => {
    const settings = readAutoIterationSettings(store);
    if (!settings.enabled) return { enabled: false, spawned: false, enqueued: 0 };
    const projectRoot = projectRootOf({ store, root });
    const queued = enqueueDoneIterations({ store, now, limit: settings.limit });
    if (active) return { enabled: true, spawned: false, activeJobId: active.jobId, enqueued: queued.enqueued.length };
    const workerId = 'auto-' + idFactory();
    const job = store.autoIterationQueue.claim({
      workerId, leaseMs: settings.timeoutSec * 1000 + LEASE_MARGIN_MS, now,
    });
    if (!job) return { enabled: true, spawned: false, enqueued: queued.enqueued.length };
    let child;
    try {
      child = spawn(execPath, workerArgs({ store, root: projectRoot, job, workerId, settings }), {
        stdio: 'ignore', windowsHide: true, detached: platform !== 'win32',
      });
    } catch (error) {
      store.autoIterationQueue.release(job.id, { workerId, error: bounded(error?.message ?? error), now });
      return { enabled: true, spawned: false, enqueued: queued.enqueued.length, error: String(error?.message ?? error) };
    }
    const state = { jobId: job.id, workerId, child, timer: null, settled: false };
    active = state;
    const settle = () => {
      if (state.settled) return;
      state.settled = true;
      if (state.timer !== null) clearTimer(state.timer);
      if (active === state) active = null;
    };
    state.timer = setTimer(() => {
      if (state.settled) return;
      const at = clock();
      killTree(child?.pid);
      settleFailure({
        store, job, workerId, settings, now: at,
        message: 'воркер задания ' + job.id + ' превысил таймаут ' + settings.timeoutSec + ' с - процесс с деревом убит',
      });
      settle();
    }, settings.timeoutSec * 1000);
    state.timer?.unref?.();
    child.on('exit', (code, signal) => {
      if (state.settled) return;
      settleFailure({
        store, job, workerId, settings, now: clock(),
        message: 'воркер задания ' + job.id + ' завершился без исхода (code=' + String(code)
          + (signal ? ', signal=' + signal : '') + ')',
      });
      settle();
    });
    child.on('error', (error) => {
      if (state.settled) return;
      // k6022: процесс не запустился - это сбой попытки, а не «spawn не дошёл»:
      // backoff и лимит попыток, иначе постоянная ошибка ретраится каждый тик вечно.
      settleFailure({
        store, job, workerId, settings, now: clock(),
        message: 'воркер задания ' + job.id + ' не запустился: ' + bounded(error?.message ?? error),
      });
      settle();
    });
    return { enabled: true, spawned: true, jobId: job.id, enqueued: queued.enqueued.length };
  };

  /** Выгрузка плагина: таймер снимается, живой воркер убивается (lease истечёт сам). */
  const dispose = () => {
    const state = active;
    if (!state) return;
    active = null;
    state.settled = true;
    if (state.timer !== null) clearTimer(state.timer);
    killTree(state.child?.pid);
  };

  return {
    run,
    dispose,
    get activeJobId() {
      return active?.jobId ?? null;
    },
  };
}