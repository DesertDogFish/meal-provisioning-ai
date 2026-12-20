// k5970: автоматическое закрытие итерации Done-карточки из фактов (замеры, test_run,
// git-объём) - без ручного вызова агентом; guard-ворота и откат; повтор идемпотентен.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { createCardTools } from '../tools/cards.mjs';
import { autoCloseIterations, autoIterationCandidates, composeAutoIteration, testRunsForCard } from './auto-iteration.mjs';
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
  const m = store.measurements.add({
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
  return m;
}

const okGuard = () => ({ problems: [] });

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
    assert.match(composed.lesson, /прогонов тестов .* нет|событий test_run по карточке нет/);
    assert.doesNotMatch(composed.lesson, /0 файлов, 0 строк/);
  });
});

describe('k5970: autoCloseIterations', () => {
  it('закрывает Done-карточку один раз: метрика/ретро в store и файлах, событие iteration_closed', () => {
    doneCardWithMeasurement('k1');
    const run = () => autoCloseIterations({
      store, root: dir, now: new Date(), guard: okGuard,
      scan: () => ({ commits: 1, files: 2, lines: 40 }),
    });
    const first = run();
    assert.deepEqual(first.closed, ['k1']);
    assert.deepEqual(first.failed, []);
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

    // Повтор тика/сервиса ничего не закрывает и не плодит строки.
    const second = run();
    assert.deepEqual(second.closed, []);
    assert.equal(store.journals.iterations.list().length, 1);
    assert.equal(autoIterationCandidates(store).length, 0);
  });

  it('красный guard не по долгу итераций откатывает записи; карточка остаётся кандидатом', () => {
    doneCardWithMeasurement('kf');
    const red = autoCloseIterations({
      store, root: dir, now: new Date(),
      guard: () => ({ problems: [{ rule: 'доска', text: 'расхождение', fix: 'починить' }] }),
      scan: () => null,
    });
    assert.deepEqual(red.closed, []);
    assert.deepEqual(red.failed, ['kf']);
    assert.equal(store.journals.iterations.list().length, 0);
    assert.equal(store.journals.retros.list().length, 0);
    assert.equal(fs.existsSync(path.join(dir, 'tasks', 'metrics-log.md')), false, 'файл откачен');
    assert.equal(autoIterationCandidates(store).length, 1);
    // После починки guard-состояния следующий проход закрывает.
    const green = autoCloseIterations({
      store, root: dir, now: new Date(), guard: okGuard, scan: () => null,
    });
    assert.deepEqual(green.closed, ['kf']);
  });

  it('карточка с открытым замером или без закрытого замера кодера не закрывается автоматически', () => {
    store.cards.create({ id: 'k-open', columnId: 'done', title: 'Открытый', status: 'done', doneAt: at(10) });
    store.measurements.add({ cardId: 'k-open', agent: 'coder-1', model: 'm', startTs: at(0) });
    store.cards.create({ id: 'k-empty', columnId: 'done', title: 'Без замера', status: 'done', doneAt: at(10) });
    // work_unknown (закрытый замер без именованных этапов) - не автозакрытие, ручной фолбэк.
    store.cards.create({ id: 'k-other', columnId: 'done', title: 'Без этапов', status: 'done', doneAt: at(10) });
    store.measurements.add({
      cardId: 'k-other', agent: 'coder-1', model: 'm', startTs: at(0), finishTs: at(5),
      stages: [{ name: 'other', sec: 300 }], stagesSource: 'agent',
    });
    assert.deepEqual(autoIterationCandidates(store).map((c) => c.card.id), []);
  });

  it('тик запускает автозакрытие итерации Done-карточки (шаг auto_close_iterations)', () => {
    doneCardWithMeasurement('kt');
    tick({
      store, now: new Date(),
      config: {
        autoIteration: {
          enabled: true,
          root: dir, guard: okGuard, scan: () => ({ commits: 1, files: 1, lines: 12 }),
        },
      },
    });
    const iterations = store.journals.iterations.list();
    assert.equal(iterations.length, 1);
    assert.equal(iterations[0].card, 'kt');
  });
});
