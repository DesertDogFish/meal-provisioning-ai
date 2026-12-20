// k5894: сервис жизненного цикла улучшения на фикстуре store:
// сигнал -> кандидат -> путь -> эффект -> архив/подтверждение, sweep и guard-числа.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { improvementProblems } from '../process/improvements.mjs';
import { openStore } from '../store/index.mjs';
import { collectSignals } from './signals.mjs';
import {
  chooseImprovementPath, closeImprovement, evaluateImprovement, listImprovements,
  openImprovements, sweepImprovements,
} from './improvements.mjs';

const NOW = new Date('2026-12-19T12:00:00.000Z');
const NOW_MS = NOW.getTime();
const T0 = '2026-12-19T10:00:00.000Z';
const at = (min) => new Date(Date.parse(T0) + min * 60000).toISOString();
const later = (hours) => new Date(NOW_MS + hours * 3600000);
const iso = (date) => date.toISOString();

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'improvements-service-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  store.columns.save({ id: 'review', title: 'Review', position: 1 });
  store.columns.save({ id: 'in_progress', title: 'In Progress', position: 2 });
  for (let i = 1; i <= 6; i += 1) store.cards.create({ id: 'k' + i, columnId: 'todo', title: 'Карточка ' + i });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

/** Фикстура сигнала: 6 карточек прошли ревью, 3 вернулись - rework 0.5 при пороге 0.2. */
function seedRework() {
  for (let i = 1; i <= 6; i += 1) {
    store.events.append({ kind: 'column_enter', ts: at(i), cardId: 'k' + i, payload: { from: 'todo', to: 'review' } });
    store.events.append({ kind: 'review_verdict', ts: at(i + 10), cardId: 'k' + i, payload: { verdict: 'approve', commitRef: 'c' + i } });
    store.events.append({ kind: 'column_leave', ts: at(i + 11), cardId: 'k' + i, payload: { from: 'review', to: 'in_progress' } });
  }
  for (let i = 1; i <= 3; i += 1) {
    store.events.append({ kind: 'review_return', ts: at(20 + i), cardId: 'k' + i, payload: { verdict: 'reject', remarksCount: 1 } });
  }
}

/** Наблюдения сигнала rework: значения окна пишутся сервисом сигналов, здесь - вручную для чисел. */
function observe(bucket, value, createdAt) {
  store.signals.addObservation({
    signal: 'rework', bucket, windowFrom: at(-60), windowTo: createdAt, n: 6, value, share: value,
    unit: 'ratio', evidence: [], createdAt,
  });
}

/** База «до»: 3 наблюдения по 0.5 (окно кандидата уже включает одно от collectSignals). */
function seedBaseline() {
  observe('2026-12-19T08', 0.5, iso(later(-4)));
  observe('2026-12-19T09', 0.5, iso(later(-3)));
  observe('2026-12-19T10', 0.5, iso(later(-2)));
}

/** Окно «после»: 3 наблюдения с заданным значением внутри пре-регистрированного окна. */
function seedAfter(value) {
  for (let i = 1; i <= 3; i += 1) observe('2026-12-19T' + String(12 + i).padStart(2, '0'), value, iso(later(i)));
}

const signalCandidate = () => store.signals.listCandidates({ status: 'open' })[0];

describe('openImprovements: сигнал -> кандидат', () => {
  it('открывает улучшение из сигнала с метрикой и базой наблюдения, сигнал помечается acknowledged', () => {
    seedRework();
    collectSignals({ store, now: NOW });
    const candidate = signalCandidate();
    assert.equal(candidate.signal, 'rework');
    const { opened } = openImprovements({ store, now: NOW });
    assert.equal(opened.length, 1);
    assert.equal(opened[0].signal, 'rework');
    assert.equal(opened[0].metric, 'rework');
    assert.equal(opened[0].direction, 'down');
    assert.equal(opened[0].status, 'open');
    assert.equal(opened[0].signalCandidateId, candidate.id);
    assert.equal(opened[0].baselineTo, NOW.toISOString());
    assert.equal(opened[0].evidence.length, 3);
    assert.equal(store.signals.listCandidates({ status: 'open' }).length, 0);
    assert.equal(store.signals.listCandidates({ status: 'acknowledged' }).length, 1);
    // повтор ничего не открывает: живой кандидат на сигнал один
    assert.equal(openImprovements({ store, now: NOW }).opened.length, 0);
  });
});

describe('путь -> эффект -> подтверждение', () => {
  it('инжект подтверждается: путь остаётся, эффект записан, событие в журнале', () => {
    seedRework();
    collectSignals({ store, now: NOW });
    seedBaseline();
    const { opened } = openImprovements({ store, now: NOW });
    store.injects.add({ id: 'inj-rework', text: 'Правило: ревью без возвратов', status: 'active' });
    const chosen = chooseImprovementPath({
      store, id: opened[0].id, path: 'inject', ref: 'inj-rework', now: NOW, actor: 'lead',
    });
    assert.equal(chosen.candidate.status, 'active');
    assert.equal(chosen.candidate.path, 'inject');
    assert.equal(chosen.candidate.pathRef, 'inj-rework');
    assert.equal(chosen.candidate.windowFrom, NOW.toISOString());
    assert.equal(chosen.candidate.windowTo, iso(later(24 * 7)));
    seedAfter(0.1);
    const result = evaluateImprovement({ store, id: opened[0].id, now: later(24 * 8) });
    assert.equal(result.decision, 'confirmed');
    assert.equal(result.candidate.status, 'confirmed');
    assert.equal(result.candidate.epitaph, null);
    assert.equal(result.stats.nA, 4);
    assert.equal(result.stats.nB, 3);
    assert.ok(result.stats.ci[0] > 0);
    const marked = store.events.list({ kind: 'settings_change', limit: 100 })
      .filter((event) => event.payload?.improvementEvent);
    assert.deepEqual(marked.map((event) => event.payload.improvementEvent).sort(),
      ['improvement_confirmed', 'improvement_path_chosen']);
    // подтверждённый путь живой: guard чист
    assert.deepEqual(improvementProblems(store.improvements.list(), { now: later(24 * 8).getTime() }).problems, []);
  });

  it('ухудшение откатывает и архивирует с эпитафией', () => {
    seedRework();
    collectSignals({ store, now: NOW });
    seedBaseline();
    const { opened } = openImprovements({ store, now: NOW });
    chooseImprovementPath({ store, id: opened[0].id, path: 'card', ref: 'k1', now: NOW, actor: 'lead' });
    seedAfter(0.9);
    const result = evaluateImprovement({ store, id: opened[0].id, now: later(24 * 8) });
    assert.equal(result.decision, 'reverted');
    assert.equal(result.candidate.status, 'archived');
    assert.match(result.candidate.epitaph, /эффект не подтверждён/);
    assert.match(result.candidate.epitaph, /откатить card k1/);
    assert.equal(result.candidate.effect.decision, 'reverted');
    assert.ok(store.events.list({ kind: 'settings_change', limit: 100 })
      .some((event) => event.payload?.improvementEvent === 'improvement_reverted'));
  });

  it('окно истекло без наблюдений - архив expired, а не вечное «в работе»', () => {
    seedRework();
    collectSignals({ store, now: NOW });
    const { opened } = openImprovements({ store, now: NOW });
    chooseImprovementPath({ store, id: opened[0].id, path: 'practice', ref: 'practices:rework', now: NOW, actor: 'lead' });
    const result = evaluateImprovement({ store, id: opened[0].id, now: later(24 * 8) });
    assert.equal(result.decision, 'expired');
    assert.equal(result.candidate.status, 'archived');
    assert.match(result.candidate.epitaph, /окно истекло без данных/);
  });

  it('окно ещё идёт и данных мало - extend, ничего не пишется', () => {
    seedRework();
    collectSignals({ store, now: NOW });
    const { opened } = openImprovements({ store, now: NOW });
    chooseImprovementPath({ store, id: opened[0].id, path: 'practice', ref: 'practices:rework', now: NOW, actor: 'lead' });
    const result = evaluateImprovement({ store, id: opened[0].id, now: later(1) });
    assert.equal(result.decision, 'extend');
    assert.equal(result.changed, false);
    assert.equal(result.candidate.status, 'active');
  });
});

describe('ровно один путь и бюджет инжекта', () => {
  it('путь проверяется по артефакту: нет карточки / неактивное правило - отказ, второй путь - отказ', () => {
    seedRework();
    collectSignals({ store, now: NOW });
    const { opened } = openImprovements({ store, now: NOW });
    assert.throws(() => chooseImprovementPath({ store, id: opened[0].id, path: 'card', ref: 'k999', now: NOW }), /не найдена/);
    store.injects.add({ id: 'inj-paused', text: 'x', status: 'paused' });
    assert.throws(() => chooseImprovementPath({ store, id: opened[0].id, path: 'inject', ref: 'inj-paused', now: NOW }), /не active/);
    chooseImprovementPath({ store, id: opened[0].id, path: 'practice', ref: 'practices:rework', now: NOW });
    assert.throws(() => chooseImprovementPath({ store, id: opened[0].id, path: 'card', ref: 'k1', now: NOW }), /уже не open/);
  });

  it('11-й живой инжект не добавляется: лимит §15.6', () => {
    for (let i = 0; i < 10; i += 1) {
      const { row } = store.improvements.open({ signal: 's' + i, title: 's' + i, metric: 's' + i, createdAt: NOW.toISOString() });
      store.improvements.choosePath(row.id, {
        path: 'inject', pathRef: 'inj-' + i, windowFrom: NOW.toISOString(), windowTo: iso(later(24 * 7)), activatedAt: NOW.toISOString(),
      });
    }
    const { row } = store.improvements.open({ signal: 'new', title: 'new', metric: 'new', createdAt: NOW.toISOString() });
    store.injects.add({ id: 'inj-new', text: 'x', status: 'active' });
    assert.throws(() => chooseImprovementPath({ store, id: row.id, path: 'inject', ref: 'inj-new', now: NOW }), /лимит инжекта §15.6 \(10\) занят/);
    // другой путь доступен: бюджет ограничивает только инжект
    const chosen = chooseImprovementPath({ store, id: row.id, path: 'practice', ref: 'practices:new', now: NOW });
    assert.equal(chosen.candidate.path, 'practice');
  });
});

describe('sweep: мёртвое уходит в архив автоматически', () => {
  it('кандидат без пути по окну архивируется с эпитафией, guard после sweep чист', () => {
    const { row } = store.improvements.open({
      signal: 'rework', title: 'Возвраты', metric: 'rework', createdAt: NOW.toISOString(),
    });
    const result = sweepImprovements({ store, now: later(49) });
    assert.equal(result.archived.length, 1);
    const archived = store.improvements.get(row.id);
    assert.equal(archived.status, 'archived');
    assert.match(archived.epitaph, /путь не выбран за 48 ч/);
    assert.ok(archived.archivedAt);
    const guard = improvementProblems(store.improvements.list(), { now: later(49).getTime() });
    assert.deepEqual(guard.problems, []);
    assert.match(guard.okLine, /0 в работе/);
    assert.match(guard.okLine, /1 в архиве/);
  });

  it('включённое улучшение после окна оценивает сам, повторный sweep ничего не делает', () => {
    seedRework();
    collectSignals({ store, now: NOW });
    seedBaseline();
    const { opened } = openImprovements({ store, now: NOW });
    chooseImprovementPath({ store, id: opened[0].id, path: 'practice', ref: 'practices:rework', now: NOW });
    seedAfter(0.1);
    const first = sweepImprovements({ store, now: later(24 * 8) });
    assert.equal(first.evaluated.length, 1);
    assert.equal(first.evaluated[0].candidate.status, 'confirmed');
    const second = sweepImprovements({ store, now: later(24 * 9) });
    assert.deepEqual([second.opened.length, second.evaluated.length, second.archived.length], [0, 0, 0]);
  });
});

describe('closeImprovement и чтение', () => {
  it('ручной архив с эпитафией идемпотентен, list фильтрует по статусу и пути', () => {
    const { row } = store.improvements.open({ signal: 'rework', title: 'x', metric: 'rework', createdAt: NOW.toISOString() });
    const closed = closeImprovement({ store, id: row.id, epitaph: 'не нужно: дубль', now: NOW, actor: 'lead' });
    assert.equal(closed.candidate.status, 'archived');
    assert.equal(closed.candidate.epitaph, 'не нужно: дубль');
    assert.equal(closeImprovement({ store, id: row.id, now: NOW }).changed, false);
    assert.deepEqual(listImprovements({ store, status: 'archived' }).map((item) => item.id), [row.id]);
    assert.deepEqual(listImprovements({ store, status: 'open' }), []);
  });
});
