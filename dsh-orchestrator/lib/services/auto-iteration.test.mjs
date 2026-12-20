// k5970/k6002: автозакрытие итерации Done-карточки из фактов (замеры, test_run, git-объём)
// без ручного вызова агентом: compose, worker с guard-воротами и откатом, durable-очередь
// и дешёвый тик (медленный guard не выполняется в главном процессе).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { openStore } from '../store/index.mjs';
import { createCardTools } from '../tools/cards.mjs';
import {
  autoIterationCandidates, cardIterationRows, composeAutoIteration, enqueueDoneIterations,
  latestIterationFor, testRunsForCard, topStagesFromStore,
} from './auto-iteration.mjs';
import { runAutoIterationJob, scanCardCommits } from './auto-iteration-worker.mjs';
import { createAutoIterationSupervisor } from './auto-iteration-supervisor.mjs';
import { tick } from './tick.mjs';

const T0 = '2026-12-19T12:00:00.000Z';
const at = (min) => new Date(Date.parse(T0) + min * 60000).toISOString();

let dir;
let store;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-iter-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  store.columns.save({ id: 'in_progress', title: 'In Progress', position: 1 });
  store.columns.save({ id: 'done', title: 'Done', position: 2 });
});
afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

function doneCardWithMeasurement(id = 'k1') {
  store.cards.create({ id, columnId: 'todo', title: 'Автозакрытие ' + id, type: 'feat', complexity: 2, estimateMin: 10 });
  const measurement = store.measurements.add({
    cardId: id, agent: 'coder-1', model: 'sub/model', startTs: at(0), finishTs: at(10),
    estimateMin: 10, complexity: 2, rounds: 1, toolCalls: 4, tokensIn: 100, tokensOut: 20,
    stages: [{ name: 'study', sec: 120 }, { name: 'implement', sec: 420 }, { name: 'gates', sec: 60 }],
    stagesSource: 'hooks',
  });
  store.events.append({
    kind: 'test_run', ts: at(9), cardId: id, agent: 'coder-1', actor: 'system',
    payload: { passed: 12, failed: 0, durationSec: 3, cmd: 'node --test x.test.mjs' },
  });
  createCardTools({ store, actor: 'lead', rulesVersion: '1' }).move(id, 'done', 'сдано', { confirm: true });
  return measurement;
}

const okGuard = () => ({ problems: [] });
const claim = (workerId = 'w1', now = new Date()) => store.autoIterationQueue.claim({ workerId, leaseMs: 120000, now });
const runJob = (job, options = {}) => runAutoIterationJob({
  store, root: dir, jobId: job.id, workerId: job.workerId, now: new Date(),
  guard: okGuard, scan: () => ({ commits: 1, files: 2, lines: 40 }), ...options,
});

describe('k5970: composeAutoIteration', () => {
  it('строка метрики и ретро собираются только из фактов замера/test_run/коммитов', () => {
    doneCardWithMeasurement('k1');
    const card = store.cards.get('k1');
    const composed = composeAutoIteration({
      store, card, testRuns: testRunsForCard(store, 'k1'),
      commits: { commits: 1, files: 2, lines: 40 }, now: new Date(at(20)),
    });
    assert.equal(composed.row.card, 'k1');
    assert.equal(composed.row.tCode, '10');
    assert.equal(composed.row.rounds, '1');
    assert.equal(composed.row.gates, '1');
    assert.equal(composed.row.files, '2');
    assert.equal(composed.row.source, 'measured');
    assert.match(composed.row.note, /\[модель: sub\/model\]/);
    assert.match(composed.row.note, /\[тип: feat\]/);
    assert.match(composed.row.note, /\[авто: факты сессии\]/);
    assert.match(composed.lesson, /Авто-ретро k1/);
    assert.match(composed.lesson, /12 passed \/ 0 failed/);
    assert.match(composed.lesson, /токены 100\/20/);
    assert.match(composed.lesson, /2 файлов, 40 строк/);
  });

  it('без коммитов файлы - «нет данных», а не выдуманный ноль', () => {
    doneCardWithMeasurement('k2');
    const composed = composeAutoIteration({ store, card: store.cards.get('k2'), testRuns: [], commits: null, now: new Date(at(20)) });
    assert.equal(composed.row.files, 'нет данных: коммиты карточки не найдены');
    assert.doesNotMatch(composed.lesson, /0 файлов, 0 строк/);
  });

  it('дорогие этапы считаются из store, а не из внешнего CLI отчёта', () => {
    doneCardWithMeasurement('k3');
    assert.deepEqual(topStagesFromStore(store), ['implement', 'study']);
  });
});

describe('k6002: worker', () => {
  it('закрывает Done-карточку один раз: метрика/ретро в store и файлах, событие iteration_closed', () => {
    doneCardWithMeasurement('k1');
    enqueueDoneIterations({ store, now: new Date() });
    const job = claim();
    const first = runJob(job);
    assert.equal(first.status, 'done');
    assert.equal(store.autoIterationQueue.get(job.id).status, 'done');
    const iterations = store.journals.iterations.list();
    assert.equal(iterations.length, 1);
    assert.equal(iterations[0].card, 'k1');
    assert.equal(iterations[0].source, 'measured');
    assert.equal(iterations[0].files, '2');
    const retros = store.journals.retros.list();
    assert.equal(retros.length, 1);
    assert.match(retros[0].lesson, /Авто-ретро k1/);
    assert.match(fs.readFileSync(path.join(dir, 'tasks', 'metrics-log.md'), 'utf8'), /k1/);
    assert.match(fs.readFileSync(path.join(dir, 'tasks', 'retro-log.md'), 'utf8'), /Авто-ретро k1/);
    const closedEvents = store.events.list({ kind: 'iteration_closed', cardId: 'k1' });
    assert.equal(closedEvents.length, 1);
    assert.equal(closedEvents[0].payload.iteration, Number(iterations[0].iteration));
    // Повторный запуск по тому же заданию не проходит lease и ничего не пишет.
    assert.equal(runJob(job).status, 'skipped');
    assert.equal(store.journals.iterations.list().length, 1);
    // Следующий тик не ставит карточку снова: итерация после Done уже есть.
    assert.deepEqual(enqueueDoneIterations({ store, now: new Date() }).enqueued, []);
  });

  it('красный guard: blocked один раз с причинами, ручной requeue возвращает работу', () => {
    doneCardWithMeasurement('kf');
    enqueueDoneIterations({ store, now: new Date() });
    const job = claim();
    const red = runJob(job, { guard: () => ({ problems: [{ rule: 'доска', text: 'расхождение', fix: 'починить' }] }) });
    assert.equal(red.status, 'blocked');
    const blocked = store.autoIterationQueue.get(job.id);
    assert.equal(blocked.status, 'blocked');
    assert.equal(blocked.attempts, 1);
    assert.match(blocked.lastError, /расхождение/);
    const guardEvents = store.events.list({ kind: 'guard_hit', cardId: 'kf' });
    assert.equal(guardEvents.length, 1, 'одно событие, а не каждый тик');
    assert.equal(guardEvents[0].payload.rule, 'auto_iteration');
    assert.equal(guardEvents[0].payload.problems[0].rule, 'доска');
    // Пока blocked, ни тик, ни захват не запускают тяжёлую работу снова.
    assert.deepEqual(enqueueDoneIterations({ store, now: new Date() }).enqueued, []);
    assert.equal(claim('w2'), null);
    // Ручной requeue - свежий бюджет, следующий воркер закрывает.
    assert.equal(store.autoIterationQueue.requeue({ cardId: 'kf' }).status, 'pending');
    const retry = claim('w2');
    assert.equal(runJob(retry, { guard: okGuard }).status, 'done');
    assert.equal(store.journals.iterations.list().length, 1);
  });

  it('сбой: attempts растёт, nextAttemptAt держит до срока, backoff растёт 60 → 300', () => {
    doneCardWithMeasurement('kx');
    enqueueDoneIterations({ store, now: new Date() });
    const job = claim();
    const failed = runJob(job, { guard: () => { throw new Error('guard упал'); } });
    assert.equal(failed.status, 'failed');
    const row = store.autoIterationQueue.get(job.id);
    assert.equal(row.status, 'failed');
    assert.equal(row.attempts, 1);
    assert.ok(Date.parse(row.nextAttemptAt) - Date.now() >= 59000, 'backoff 1 мин');
    assert.equal(claim('w2'), null, 'раньше nextAttemptAt не выдаётся');
    const later = new Date(Date.parse(row.nextAttemptAt) + 1000);
    const second = claim('w2', later);
    assert.equal(second.attempts, 2);
    const failedAgain = runJob(second, { now: later, guard: () => { throw new Error('снова'); } });
    assert.equal(failedAgain.status, 'failed');
    assert.equal(Date.parse(store.autoIterationQueue.get(job.id).nextAttemptAt) - later.getTime(), 300000);
  });

  it('лимит попыток: последний сбой блокирует до ручного requeue', () => {
    doneCardWithMeasurement('kl');
    enqueueDoneIterations({ store, now: new Date() });
    const job = claim();
    const result = runJob(job, { maxAttempts: 1, guard: () => { throw new Error('сломалось'); } });
    assert.equal(result.status, 'blocked');
    assert.equal(store.autoIterationQueue.get(job.id).status, 'blocked');
  });

  it('ручное закрытие и воркер не конфликтуют: задание завершается already-closed без дубля', () => {
    doneCardWithMeasurement('km');
    enqueueDoneIterations({ store, now: new Date() });
    const job = claim();
    store.journals.iterations.add({
      iteration: '99', card: 'km', date: '2026-12-20', tCode: '5', tReview: '1', rounds: '1',
      gates: '1', flakes: '0 из 1', files: '1', tree: '0', outcome: 'done', note: 'ручное закрытие',
      ts: new Date(Date.now() + 60000).toISOString(),
    });
    const result = runJob(job);
    assert.equal(result.status, 'done');
    assert.equal(result.reason, 'already-closed');
    assert.equal(store.journals.iterations.list().length, 1);
    assert.equal(store.journals.retros.list().length, 0);
  });

  it('k6016: после перехвата lease осиротевший воркер не пишет итерацию - ровно одна строка и одна метрика', () => {
    doneCardWithMeasurement('kf');
    enqueueDoneIterations({ store, now: new Date() });
    const t0 = Date.now();
    const w1 = store.autoIterationQueue.claim({ workerId: 'w1', leaseMs: 60000, now: new Date(t0) });
    // Пока w1 висит (DSH упал и перезапустился), lease истёк и задание захватил w2.
    let w2 = null;
    const scanPort = () => {
      w2 = store.autoIterationQueue.claim({ workerId: 'w2', leaseMs: 60000, now: new Date(t0 + 120000) });
      assert.equal(w2.id, w1.id);
      return { commits: 1, files: 1, lines: 5 };
    };
    const stale = runJob(w1, { now: new Date(t0 + 120001), scan: scanPort });
    assert.equal(store.journals.iterations.list().length, 0, 'осиротевший воркер ничего не записал');
    assert.equal(store.journals.retros.list().length, 0);
    assert.equal(stale.status, 'skipped');
    assert.equal(stale.reason, 'lease-lost');
    // Владелец lease закрывает карточку один раз.
    const owner = runJob(w2, { now: new Date(t0 + 120002) });
    assert.equal(owner.status, 'done');
    assert.equal(store.journals.iterations.list().length, 1);
    assert.equal(store.journals.retros.list().length, 1);
    assert.equal(store.events.list({ kind: 'iteration_closed', cardId: 'kf' }).length, 1);
  });

  it('k6016: гонка двух воркеров - второй закрывает, первый не дописывает дубль', () => {
    doneCardWithMeasurement('kg');
    enqueueDoneIterations({ store, now: new Date() });
    const t0 = Date.now();
    const w1 = store.autoIterationQueue.claim({ workerId: 'w1', leaseMs: 60000, now: new Date(t0) });
    // Второй воркер успевает закрыть задание, пока первый ещё сканирует git (окно гонки):
    // оба уже посчитали один и тот же номер итерации, но писать должен только владелец lease.
    const scanPort = () => {
      const w2 = store.autoIterationQueue.claim({ workerId: 'w2', leaseMs: 60000, now: new Date(t0 + 120000) });
      assert.equal(w2.id, w1.id);
      const second = runJob(w2, { now: new Date(t0 + 120001), scan: () => ({ commits: 1, files: 1, lines: 5 }) });
      assert.equal(second.status, 'done');
      return { commits: 1, files: 1, lines: 5 };
    };
    const first = runJob(w1, { now: new Date(t0 + 120002), scan: scanPort });
    assert.equal(store.journals.iterations.list().length, 1, 'дубль итерации не записан');
    assert.equal(store.journals.retros.list().length, 1);
    assert.equal(first.status, 'skipped');
    assert.equal(first.reason, 'lease-lost');
  });

  it('карточка с открытым замером или без закрытого замера кодера не закрывается автоматически', () => {
    store.cards.create({ id: 'k-open', columnId: 'done', title: 'Открытый', status: 'done', doneAt: at(10) });
    store.measurements.add({ cardId: 'k-open', agent: 'coder-1', model: 'm', startTs: at(0) });
    store.cards.create({ id: 'k-empty', columnId: 'done', title: 'Без замера', status: 'done', doneAt: at(10) });
    store.cards.create({ id: 'k-other', columnId: 'done', title: 'Без этапов', status: 'done', doneAt: at(10) });
    store.measurements.add({
      cardId: 'k-other', agent: 'coder-1', model: 'm', startTs: at(0), finishTs: at(5),
      stages: [{ name: 'other', sec: 300 }], stagesSource: 'agent',
    });
    assert.deepEqual(autoIterationCandidates(store).map((candidate) => candidate.card.id), []);
  });
});

describe('k6002: тик', () => {
  it('не ждёт тяжёлый guard: быстрый тик, guard не вызван, карточка закрывается воркером', () => {
    doneCardWithMeasurement('kt');
    store.settings.set('autoIteration.enabled', true);
    let guardCalls = 0;
    const slowGuard = () => {
      guardCalls += 1;
      const until = Date.now() + 1000;
      while (Date.now() < until) { /* медленный guard */ }
      return { problems: [] };
    };
    const spawns = [];
    const timers = [];
    const supervisor = createAutoIterationSupervisor({
      spawn: (command, args) => { spawns.push({ command, args }); return { pid: 1234, on() {} }; },
      killTree: () => {},
      setTimer: (fn, ms) => { const timer = { fn, ms, unref() {} }; timers.push(timer); return timer; },
      clearTimer: () => {},
      idFactory: () => 'test',
    });
    const started = performance.now();
    tick({ store, now: new Date(), config: { root: dir, autoIteration: { supervisor } } });
    const elapsed = performance.now() - started;
    // Порог строгий, но с запасом на нагрузку: медленный guard идёт 1 с, тик ждать его не может.
    assert.ok(elapsed < 400, 'тик занял ' + elapsed.toFixed(1) + ' мс');
    assert.equal(guardCalls, 0, 'guard в главном процессе не вызывается');
    assert.equal(spawns.length, 1, 'воркер запущен один раз');
    assert.equal(timers.length, 1, 'таймаут воркера поставлен');
    assert.equal(store.journals.iterations.list().length, 0, 'тик сам ничего не закрывает');
    // Второй тик при активном воркере не плодит процессы.
    tick({ store, now: new Date(), config: { root: dir, autoIteration: { supervisor } } });
    assert.equal(spawns.length, 1);
    // «Затем» воркер (в тесте - вызов сервиса) закрывает карточку медленным guard.
    const row = store.autoIterationQueue.list({ status: 'running' })[0];
    const result = runAutoIterationJob({
      store, root: dir, jobId: row.id, workerId: row.workerId, now: new Date(),
      guard: slowGuard, scan: () => ({ commits: 1, files: 1, lines: 5 }),
    });
    assert.equal(result.status, 'done');
    assert.equal(guardCalls, 1, 'тяжёлый guard выполнился в воркере');
    assert.equal(store.journals.iterations.list().length, 1);
  });
});

describe('k6015: скан кандидатов на store живого размера', () => {
  // Критерий k6002: тик укладывается в 100 мс - скан не должен читать журнал на каждую карточку.
  const SCAN_THRESHOLD_MS = 100;
  const LARGE_BOARD = 420;

  /** Доска живого размера: Done-карточки с закрытым замером и итерацией после Done. */
  function seedLargeBoard() {
    const doneAt = at(10);
    store.transaction(() => {
      for (let i = 0; i < LARGE_BOARD; i += 1) {
        const id = 'kd' + i;
        store.cards.create({ id, columnId: 'done', title: 'Done ' + i, type: 'feat', status: 'done', doneAt });
        store.measurements.add({
          cardId: id, agent: 'coder-1', model: 'm', startTs: at(0), finishTs: at(5),
          stages: [{ name: 'implement', sec: 60 }], stagesSource: 'hooks',
        });
        // Каждая десятая без итерации после Done - настоящий кандидат на автозакрытие.
        if (i % 10 !== 0) store.journals.iterations.add({ iteration: String(i + 1), card: id, date: '2026-12-19', ts: at(20) });
      }
    });
  }

  it('один проход по журналу: 400+ Done-карточек сканируются быстрее порога', () => {
    seedLargeBoard();
    const candidates = autoIterationCandidates(store);
    assert.equal(candidates.length, LARGE_BOARD / 10, 'кандидаты - только карточки без итерации после Done');
    assert.ok(candidates.every((candidate) => /^kd\d+$/.test(candidate.card.id)));
    // Журнал читается один раз на проход: счётчик ловит возврат к чтению на каждую карточку.
    const readJournal = store.journals.iterations.list;
    let journalReads = 0;
    store.journals.iterations.list = (...args) => { journalReads += 1; return readJournal(...args); };
    const times = [];
    try {
      autoIterationCandidates(store); // прогрев JIT и кэша страниц SQLite
      assert.equal(journalReads, 1, 'один проход по журналу за скан');
      for (let run = 0; run < 3; run += 1) {
        const started = performance.now();
        autoIterationCandidates(store);
        times.push(performance.now() - started);
      }
    } finally {
      store.journals.iterations.list = readJournal;
    }
    const best = Math.min(...times);
    assert.ok(best < SCAN_THRESHOLD_MS, 'скан занял ' + best.toFixed(1) + ' мс при пороге ' + SCAN_THRESHOLD_MS + ' мс');
  });

  it('журнал карточки читается фильтром: чужие строки не возвращаются, последняя - по ts и id', () => {
    store.journals.iterations.add({ iteration: '1', card: 'ka', date: '2026-12-19', ts: at(5) });
    store.journals.iterations.add({ iteration: '2', card: 'kb', date: '2026-12-19', ts: at(6) });
    store.journals.iterations.add({ iteration: '3', card: 'ka', date: '2026-12-19', ts: at(7) });
    store.journals.iterations.add({ iteration: '4', card: 'ka', date: '2026-12-19', ts: at(7) });
    assert.deepEqual(cardIterationRows(store, 'ka').map((row) => row.iteration), ['1', '3', '4']);
    assert.equal(latestIterationFor(store, 'ka').iteration, '4', 'при равном ts последняя - с большим id');
    assert.equal(latestIterationFor(store, 'kb').iteration, '2');
    assert.deepEqual(cardIterationRows(store, 'нет-такой'), []);
  });
});

describe('k6002: git-скан воркера', () => {
  it('объём коммитов карточки из реального репозитория; чужая карточка - null', () => {
    const repo = path.join(dir, 'repo');
    fs.mkdirSync(repo);
    const git = (args) => execFileSync('git', args, { cwd: repo, stdio: 'ignore' });
    git(['init']);
    git(['config', 'user.email', 'a@b.c']);
    git(['config', 'user.name', 'test']);
    fs.writeFileSync(path.join(repo, 'a.txt'), 'one\n');
    git(['add', '.']);
    git(['commit', '-m', 'feat(k1): первая правка']);
    fs.writeFileSync(path.join(repo, 'a.txt'), 'one\ntwo\n');
    git(['add', '.']);
    git(['commit', '-m', 'fix(k1): вторая правка']);
    const scanned = scanCardCommits(repo, 'k1');
    assert.equal(scanned.commits, 2);
    assert.equal(scanned.files, 2);
    assert.equal(scanned.lines, 2);
    assert.equal(scanCardCommits(repo, 'k999'), null);
  });
});

describe('k6002: изоляция', () => {
  it('новый код автозакрытия не обращается к <project>/scripts/*', () => {
    const files = [
      './auto-iteration.mjs', './auto-iteration-events.mjs', './auto-iteration-worker.mjs',
      './auto-iteration-supervisor.mjs', '../store/auto-iteration-queue.mjs', '../cli/auto-iteration-worker.mjs',
    ];
    for (const relative of files) {
      const text = fs.readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
      assert.doesNotMatch(text, /scripts[\\/]/, relative);
    }
  });
});