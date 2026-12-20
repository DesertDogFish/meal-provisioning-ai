// k6002: worker автозакрытия Done-итераций - вся тяжёлая работа вне главного потока DSH.
//
// Тик только ставит задание в durable-очередь (store.autoIterationQueue) и запускает этот
// процесс. Здесь - git-скан коммитов карточки, полный guard закрытия и запись итерации
// (closeIteration): синхронные вызовы допустимы только в дочернем процессе, не в тике.
// Один запуск обрабатывает одну карточку; исход фиксируется в очереди:
//   done    - итерация записана (или закрывать нечего: уже закрыта вручную/карточки нет),
//   blocked - красный guard по существу или исчерпан лимит попыток: ждёт ручного requeue,
//   failed  - сбой/таймаут: повтор по backoff (next_attempt_at), не раньше.
import { execSync } from 'node:child_process';

import { runGuard } from '../guard/index.mjs';
import { scanCommits } from '../guard/lib/git-scan.mjs';
import { sectionForRule } from '../guard/sections.mjs';
import { DEFAULT_BACKOFF_SEC, DEFAULT_LEASE_MS, DEFAULT_MAX_ATTEMPTS, nextAttemptAt } from '../store/auto-iteration-queue.mjs';
import {
  autoIterationCandidate, composeAutoIteration, latestIterationFor, testRunsForCard, topStagesFromStore,
} from './auto-iteration.mjs';
import { bounded, emitAutoIterationFailure, emitAutoIterationGuardRed } from './auto-iteration-events.mjs';
import { closeIteration, debtOnlyProblems, nextIterationNumber, workspaceJournalPaths } from './iteration.mjs';

/** Объём правок карточки из git (коммиты с k-id в сообщении); вне git - null. */
export function scanCardCommits(root, cardId) {
  if (!root) return null;
  try {
    const scanned = scanCommits((cmd) => execSync(cmd, {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }), cardId);
    return scanned.commits > 0 ? scanned : null;
  } catch {
    return null;
  }
}

const problemLine = (problem = {}) => {
  const section = problem.section ?? sectionForRule(problem.rule);
  const fix = typeof problem.fix === 'string' && problem.fix.trim() ? ' → ' + problem.fix.trim() : '';
  return '[' + section + '] ' + problem.rule + ': ' + (problem.text ?? problem.message ?? '') + fix;
};

/**
 * Обработать ОДНО захваченное задание очереди.
 *
 * Задание обязано быть running и принадлежать workerId (lease): чужое/просроченное
 * не трогается - его вернёт в очередь следующий захват. Повторная итерация карточки
 * невозможна: кандидат пересчитывается здесь же, а уже записанная после Done итерация
 * завершает задание как already-closed.
 *
 * @param {{store: object, root: string, jobId: number, workerId: string, now?: Date|string,
 *   guard?: Function, scan?: Function, topStages?: Function|string[], paths?: object|null,
 *   maxAttempts?: number, backoffSec?: number[], leaseMs?: number, actor?: string, log?: Function}} options
 * @returns {{status: 'done'|'blocked'|'failed'|'skipped', jobId: number, cardId?: string,
 *   iteration?: number, reason?: string, nextAttemptAt?: string, problems?: object[]}}
 */
export function runAutoIterationJob({
  store, root, jobId, workerId, now = new Date(),
  guard = runGuard, scan = scanCardCommits, topStages = topStagesFromStore,
  paths = null, maxAttempts = DEFAULT_MAX_ATTEMPTS, backoffSec = DEFAULT_BACKOFF_SEC,
  leaseMs = DEFAULT_LEASE_MS, actor = 'system', log = () => {},
} = {}) {
  const queue = store?.autoIterationQueue;
  if (typeof queue?.get !== 'function') throw new TypeError('runAutoIterationJob.store: нужен store с autoIterationQueue');
  if (typeof root !== 'string' || !root.trim()) throw new TypeError('runAutoIterationJob.root: корень проекта обязателен');
  const at = now instanceof Date ? now : new Date(now);
  const job = queue.get(Number(jobId));
  if (!job) return { status: 'skipped', jobId: Number(jobId), reason: 'job-not-found' };
  if (job.status !== 'running' || job.workerId !== workerId) {
    return { status: 'skipped', jobId: job.id, cardId: job.cardId, reason: 'lease-not-owned' };
  }
  log(`job ${job.id} card ${job.cardId}: попытка ${job.attempts}`);

  const failOrBlock = (error) => {
    const message = bounded(error instanceof Error ? error.message : error);
    if (job.attempts >= maxAttempts) {
      queue.block(job.id, { workerId, error: message + ' · попыток ' + job.attempts + ' - нужен ручной requeue', now: at });
      emitAutoIterationFailure(store, { cardId: job.cardId, message, blocked: true, now: at });
      log('blocked: ' + message);
      return { status: 'blocked', jobId: job.id, cardId: job.cardId, reason: message };
    }
    const next = nextAttemptAt({ now: at, attempts: job.attempts, backoffSec });
    queue.fail(job.id, { workerId, error: message, nextAttemptAt: next, now: at });
    emitAutoIterationFailure(store, { cardId: job.cardId, message, blocked: false, now: at });
    log(`failed (попытка ${job.attempts}), следующая не раньше ${next}: ${message}`);
    return { status: 'failed', jobId: job.id, cardId: job.cardId, reason: message, nextAttemptAt: next };
  };

  try {
    const candidate = autoIterationCandidate(store, job.cardId);
    if (!candidate) {
      const latest = latestIterationFor(store, job.cardId);
      const closedAfter = Boolean(latest)
        && Date.parse(String(latest.ts ?? '')) >= Date.parse(String(job.doneAt));
      if (closedAfter || !store.cards.get(job.cardId)) {
        const reason = closedAfter ? 'already-closed' : 'card-missing';
        queue.complete(job.id, { workerId, note: reason, now: at });
        log('done: ' + reason);
        return { status: 'done', jobId: job.id, cardId: job.cardId, reason };
      }
      return failOrBlock('карточка не готова к автозакрытию: ещё открыт замер, нет закрытого замера кодера или нет именованных этапов');
    }
    const { card, metrics } = candidate;
    const iteration = nextIterationNumber({ root, store });
    const commits = typeof scan === 'function' ? scan(root, card.id) : null;
    const testRuns = testRunsForCard(store, card.id);
    const expensive = typeof topStages === 'function' ? topStages(store) : topStages;
    const composed = composeAutoIteration({ store, card, metrics, testRuns, commits, topStages: expensive, now: at });
    const retro = { ...composed.retro, iteration: String(iteration) };
    let problems = [];
    const verify = () => {
      const verdict = guard({
        root, strict: true, closingCard: card.id, closingIteration: Number(iteration), write: () => {},
      });
      problems = verdict?.problems ?? [];
      return { ok: problems.length === 0, output: problems.map(problemLine).join('\n') };
    };
    // k6016: fencing перед записью. Пока воркер висел (главный процесс DSH упал), lease мог
    // истечь и задание - перехватить новый воркер: чужой/просроченный lease не пишет итерацию.
    if (!queue.renew(job.id, { workerId, leaseMs, now: at })) {
      log('job ' + job.id + ' card ' + job.cardId + ': lease потерян - итерация не пишется');
      return { status: 'skipped', jobId: job.id, cardId: job.cardId, reason: 'lease-lost' };
    }
    const outcome = closeIteration({
      store, root, paths: paths ?? workspaceJournalPaths({ root }), card: card.id, iteration,
      metric: { row: composed.row, model: metrics.model ?? null, kind: card.type ?? null },
      retro, guard: verify, isDebtOnly: () => debtOnlyProblems(problems), actor,
    });
    if (outcome.status === 'red') {
      const message = problems.map(problemLine).join('\n') || outcome.excerpt || 'красный guard закрытия';
      queue.block(job.id, { workerId, error: message, now: at });
      emitAutoIterationGuardRed(store, {
        cardId: card.id, message, now: at,
        problems: problems.map((problem) => ({ ...problem, section: problem.section ?? sectionForRule(problem.rule) })),
      });
      log('blocked guard: ' + message);
      return { status: 'blocked', jobId: job.id, cardId: card.id, iteration, problems, reason: message };
    }
    queue.complete(job.id, { workerId, note: outcome.status, now: at });
    log(`closed ${card.id} iteration ${iteration} (${outcome.status})`);
    return { status: 'done', jobId: job.id, cardId: card.id, iteration, outcome: outcome.status };
  } catch (error) {
    return failOrBlock(error);
  }
}

/**
 * Взять из очереди одно готовое задание и обработать (ручной запуск/CLI):
 * lease не даёт двум воркерам взять одно задание. Нет готового - {status:'idle'}.
 */
export function processNextAutoIterationJob({
  store, root, workerId, leaseMs = DEFAULT_LEASE_MS, now = new Date(), ...options
} = {}) {
  const job = store?.autoIterationQueue?.claim({ workerId, leaseMs, now });
  if (!job) return { status: 'idle' };
  return runAutoIterationJob({ store, root, jobId: job.id, workerId, now, leaseMs, ...options });
}