// k5893: детекторы сигналов на фикстурах событий - сигнал есть/нет, порог, окно и тренд.
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import {
  ESTIMATE_ERROR_PCT, SIGNALS, computeSignals, formatSignal, improvementCandidates,
  previousWindowStart, signalWindow, trendOf,
} from './signals.mjs';

const T0 = '2026-12-19T10:00:00.000Z';
const at = (min) => new Date(Date.parse(T0) + min * 60000).toISOString();
/** Окно: час назад .. два часа вперёд; предыдущее окно - те же 3 часа до него. */
const WINDOW = Object.freeze({ since: at(-60), until: at(120), previousSince: at(-240) });

let seq = 0;
beforeEach(() => { seq = 0; });

/** Событие журнала в форме store (id растёт, payload - объект). */
const ev = (kind, ts, cardId = 'k1', payload = {}, extra = {}) => ({
  id: ++seq,
  ts,
  kind,
  cardId,
  agent: extra.agent ?? null,
  model: extra.model ?? null,
  actor: 'system',
  expId: null,
  arm: null,
  rulesVersion: '',
  payload,
});

const signalOf = (events, id, window = WINDOW) => computeSignals(events, window).find((signal) => signal.id === id);

describe('каталог сигналов', () => {
  it('в каталоге ровно сигналы карточки k5893, у каждого порог и minN', () => {
    assert.deepEqual(SIGNALS.map((signal) => signal.id), [
      'rework', 'respawn', 'test_failure', 'guard_hit', 'integrate_refusal',
      'provider_error', 'estimate_error', 'queue_stuck', 'spawn_idle', 'agent_silence',
    ]);
    for (const signal of SIGNALS) {
      assert.ok(signal.title, signal.id + ': заголовок');
      assert.ok(Number.isFinite(signal.threshold), signal.id + ': порог');
      assert.ok(Number.isInteger(signal.minN) && signal.minN >= 1, signal.id + ': minN');
      assert.ok(Array.isArray(signal.kinds) && signal.kinds.length, signal.id + ': виды событий');
    }
  });

  it('без событий - все сигналы с null, а не с выдуманным нулём', () => {
    const signals = computeSignals([], WINDOW);
    assert.equal(signals.length, SIGNALS.length);
    for (const signal of signals) {
      assert.equal(signal.value, null, signal.id);
      assert.equal(signal.n, 0, signal.id);
      assert.equal(signal.share, null, signal.id);
      assert.equal(signal.trend, null, signal.id);
      assert.equal(signal.repeatable, false, signal.id);
      assert.deepEqual(signal.evidence, [], signal.id);
    }
  });
});

describe('rework: возвраты с ревью', () => {
  it('3 возврата на 6 карточек ревью - доля 0.5, порог 0.2 перешагнут', () => {
    const events = [];
    for (let i = 1; i <= 6; i += 1) {
      events.push(ev('column_enter', at(-50), 'k' + i, { from: 'todo', to: 'review' }));
      events.push(ev('review_verdict', at(-40), 'k' + i, { verdict: i <= 3 ? 'reject' : 'approve', commitRef: 'c' + i }));
    }
    for (let i = 1; i <= 3; i += 1) events.push(ev('review_return', at(-30), 'k' + i, { verdict: 'reject', remarksCount: 1 }));
    const signal = signalOf(events, 'rework');
    assert.equal(signal.n, 6);
    assert.equal(signal.value, 0.5);
    assert.equal(signal.share, 0.5);
    assert.equal(signal.repeatable, true);
    assert.equal(signal.evidence.length, 3, 'evidence - id событий возврата');
  });

  it('возврат по переходу Review -> In Progress считается без события review_return', () => {
    const events = [
      ev('column_enter', at(-50), 'k1', { from: 'todo', to: 'review' }),
      ev('column_leave', at(-40), 'k1', { from: 'review', to: 'in_progress' }),
      ev('column_enter', at(-40), 'k1', { from: 'review', to: 'in_progress' }),
    ];
    const signal = signalOf(events, 'rework');
    assert.equal(signal.n, 1);
    assert.equal(signal.value, 1);
    assert.ok(signal.evidence.length >= 1);
  });

  it('одобрения без возвратов - доля 0 и не повторяется; нет знаменателя - null', () => {
    const approved = [1, 2, 3].map((i) => ev('review_verdict', at(-40), 'k' + i, { verdict: 'approve', commitRef: 'c' }));
    const ok = signalOf(approved, 'rework');
    assert.equal(ok.value, 0);
    assert.equal(ok.repeatable, false);
    const alone = signalOf([ev('review_return', at(-40), 'k1', { verdict: 'reject', remarksCount: 1 })], 'rework');
    assert.equal(alone.value, null, 'возврат без дошедших до ревью не даёт доли');
  });
});

describe('test_failure: провалы тестов и гейтов', () => {
  it('1 упавший прогон из 4 и упавший гейт - 0.4, повторяется', () => {
    const events = [];
    for (let i = 0; i < 4; i += 1) events.push(ev('test_run', at(-10 + i), 'k1', { passed: 10, failed: i === 0 ? 2 : 0, durationSec: 3 }));
    events.push(ev('gate_failed', at(-5), 'k1', { name: 'lint', ok: false, numbers: {} }));
    const signal = signalOf(events, 'test_failure');
    assert.equal(signal.n, 5);
    assert.equal(signal.value, 0.4);
    assert.equal(signal.repeatable, true);
    assert.deepEqual(signal.detail, { runs: 4, failedRuns: 1, gates: 1, failedVerdicts: 0 });
  });

  it('зелёные прогоны - 0 и не повторяется; окно отсекает чужие события', () => {
    const green = [0, 1, 2, 3].map((i) => ev('test_run', at(i), 'k1', { passed: 5, failed: 0, durationSec: 1 }));
    assert.equal(signalOf(green, 'test_failure').value, 0);
    const outside = [
      ev('test_run', at(-120), 'k1', { passed: 1, failed: 1, durationSec: 1 }),
      ev('test_run', at(200), 'k1', { passed: 1, failed: 1, durationSec: 1 }),
    ];
    assert.equal(signalOf(outside, 'test_failure').n, 0, 'события вне окна не считаются');
  });
});

describe('count-сигналы: guard_hit, respawn, provider_error, spawn_idle, agent_silence', () => {
  it('guard_hit копит правила в detail и перешагивает порог на пятом', () => {
    const hits = (n) => Array.from({ length: n }, (_, i) => ev('guard_hit', at(i), null, { rule: i % 2 ? 'commit-msg' : 'budget' }));
    const three = signalOf(hits(3), 'guard_hit');
    assert.equal(three.value, 3);
    assert.equal(three.repeatable, false);
    assert.deepEqual(three.detail.byRule, { budget: 2, 'commit-msg': 1 });
    const five = signalOf(hits(5), 'guard_hit');
    assert.equal(five.value, 5);
    assert.equal(five.repeatable, true);
  });

  it('respawn: три переспавна на карточку - кандидат, доля от спавнов', () => {
    const events = [ev('spawn_assigned', at(-50), 'k1', { agent: 'coder-1', model: 'm', role: 'coder', worktree: null, slot: 's1' })];
    for (let i = 0; i < 3; i += 1) events.push(ev('agent_respawn', at(i), 'k1', { oldAgent: 'coder-1', newAgent: 'coder-2', worktree: 'w' }));
    const signal = signalOf(events, 'respawn');
    assert.equal(signal.value, 3);
    assert.equal(signal.share, 1);
    assert.equal(signal.repeatable, true);
  });

  it('provider_error: три ошибки - кандидат, detail по классу и модели', () => {
    const events = [1, 2, 3].map((i) => ev('provider_error', at(i), 'k1', { cls: 'rate_limit', model: 'sub/m' }, { agent: 'coder-1', model: 'sub/m' }));
    const signal = signalOf(events, 'provider_error');
    assert.equal(signal.value, 3);
    assert.equal(signal.repeatable, true);
    assert.deepEqual(signal.detail.byClass, { rate_limit: 3 });
  });

  it('spawn_idle: причины простоя в detail, доля карточек не выдумывается без вселенной', () => {
    const events = [
      ev('spawn_idle', at(1), null, { reason: 'no_slots' }),
      ev('spawn_idle', at(2), null, { reason: 'no_slots' }),
      ev('spawn_idle', at(3), null, { reason: 'no_cards' }),
    ];
    const signal = signalOf(events, 'spawn_idle');
    assert.equal(signal.value, 3);
    assert.equal(signal.share, null);
    assert.deepEqual(signal.detail.byReason, { no_slots: 2, no_cards: 1 });
    assert.equal(signal.repeatable, false);
  });

  it('agent_silence: agent_fail и agent_ttl вместе, доля затронутых агентов', () => {
    const events = [
      ev('stage', at(-10), 'k1', { stage: 'implement' }, { agent: 'coder-1' }),
      ev('stage', at(-9), 'k2', { stage: 'implement' }, { agent: 'coder-3' }),
      ev('agent_fail', at(1), 'k1', { reason: 'crash', agent: 'coder-1' }, { agent: 'coder-1' }),
      ev('agent_ttl', at(2), null, { agent: 'coder-2', ageMin: 60, reason: 'time' }, { agent: 'coder-2' }),
    ];
    const signal = signalOf(events, 'agent_silence');
    assert.equal(signal.value, 2);
    assert.equal(signal.share, 0.67);
    assert.deepEqual(signal.detail.byKind, { agent_fail: 1, agent_ttl: 1 });
  });
});

describe('integrate_refusal и estimate_error', () => {
  it('1 отказ на 5 попыток интеграции - ровно порог 0.2, повторяется', () => {
    const events = [1, 2, 3, 4].map((i) => ev('integrate_attempt', at(i), 'k' + i, { branch: 'b', commitRef: 'c' }));
    events.push(ev('integrate_refusal', at(5), 'k1', { reason: 'dirty' }));
    const signal = signalOf(events, 'integrate_refusal');
    assert.equal(signal.n, 5);
    assert.equal(signal.value, 0.2);
    assert.equal(signal.repeatable, true);
    assert.deepEqual(signal.detail.byReason, { dirty: 1 });
  });

  it('ошибка факт vs оценка: медиана |errorPct|, доля выбросов и знак медианы', () => {
    const pcts = [10, 50, -40, 20, 35];
    const events = pcts.map((pct, i) => ev('iteration_closed', at(i), 'k' + (i + 1), { totalMin: 10, errorPct: pct }));
    events.push(ev('iteration_closed', at(9), 'k9', { totalMin: null }));
    const signal = signalOf(events, 'estimate_error');
    assert.equal(signal.n, 5, 'запись без errorPct не входит в выборку');
    assert.equal(signal.value, 35);
    assert.equal(signal.share, 0.6);
    assert.equal(signal.repeatable, true);
    assert.equal(signal.detail.overThreshold, 3);
    assert.equal(signal.detail.maxPct, 50);
    assert.equal(signal.detail.signedMedian, 20);
    assert.equal(signal.threshold, ESTIMATE_ERROR_PCT);
  });
});

describe('queue_stuck: время в колонке и на этапе', () => {
  it('закрытый визит - по паре enter/leave, открытый - до конца окна, blocked - из этапа', () => {
    const events = [
      ev('column_enter', at(0), 'k1', { from: 'in_progress', to: 'review' }),
      ev('column_leave', at(90), 'k1', { from: 'review', to: 'in_progress' }),
      ev('column_enter', at(100), 'k2', { from: 'review', to: 'testing' }),
      ev('stage', at(110), 'k3', { name: 'blocked', sec: 6000 }),
    ];
    const signal = computeSignals(events, WINDOW).find((row) => row.id === 'queue_stuck');
    assert.equal(signal.n, 3);
    assert.equal(signal.value, 90);
    assert.equal(signal.share, 0.67);
    assert.equal(signal.detail.stuckVisits, 2);
    assert.equal(signal.detail.maxMin, 100);
    assert.equal(signal.detail.openVisits, 1);
    assert.equal(signal.evidence.length, 3, 'evidence - только застрявшие визиты: пара колонки и этап');
    assert.equal(signal.repeatable, false, 'n=3 меньше minN=5');
  });

  it('колонка вне очереди (done) не считается ожиданием', () => {
    const events = [
      ev('column_enter', at(0), 'k1', { from: 'review', to: 'done' }),
      ev('column_leave', at(500), 'k1', { from: 'done', to: 'archive' }),
    ];
    assert.equal(signalOf(events, 'queue_stuck').n, 0);
  });
});

describe('окно и тренд', () => {
  it('события предыдущего окна не входят в числа, но дают тренд', () => {
    const events = [];
    // предыдущее окно: 5 карточек ревью, 1 возврат -> 0.2
    for (let i = 1; i <= 5; i += 1) events.push(ev('review_verdict', at(-200), 'p' + i, { verdict: 'approve', commitRef: 'c' }));
    events.push(ev('review_return', at(-190), 'p1', { verdict: 'reject', remarksCount: 1 }));
    // текущее окно: 6 карточек ревью, 3 возврата -> 0.5
    for (let i = 1; i <= 6; i += 1) events.push(ev('review_verdict', at(-40), 'k' + i, { verdict: 'approve', commitRef: 'c' }));
    for (let i = 1; i <= 3; i += 1) events.push(ev('review_return', at(-30), 'k' + i, { verdict: 'reject', remarksCount: 1 }));
    const signal = signalOf(events, 'rework');
    assert.equal(signal.n, 6, 'n - только текущее окно');
    assert.equal(signal.value, 0.5);
    assert.equal(signal.trend, 'up');
    assert.equal(signal.delta, 0.3);
  });

  it('тренд: относительное изменение меньше 10% - плоско, нет прошлого - null', () => {
    assert.equal(trendOf(0.5, 0.2), 'up');
    assert.equal(trendOf(0.2, 0.5), 'down');
    assert.equal(trendOf(0.51, 0.5), 'flat');
    assert.equal(trendOf(0, 0), 'flat');
    assert.equal(trendOf(3, null), null);
  });

  it('signalWindow: окно 30 дней и предыдущее той же длины', () => {
    const window = signalWindow({ now: '2026-12-19T12:00:00.000Z', days: 30 });
    assert.equal(window.until, '2026-12-19T12:00:00.000Z');
    assert.equal(window.since, '2026-11-19T12:00:00.000Z');
    assert.equal(window.previousSince, '2026-10-20T12:00:00.000Z');
    assert.equal(previousWindowStart(window.since, window.until), window.previousSince);
    assert.throws(() => signalWindow({ now: 'не дата' }), /ISO-8601/);
    assert.throws(() => signalWindow({ days: 0 }), /дней/);
  });

  it('сырые строки БД (card_id/payload_json) считаются как объекты store', () => {
    const rows = [{
      id: 7, ts: at(-10), kind: 'test_run', card_id: 'k1', payload_json: '{"passed":1,"failed":3,"durationSec":2}',
    }];
    const signal = signalOf(rows, 'test_failure');
    assert.equal(signal.n, 1);
    assert.equal(signal.value, 1);
    assert.deepEqual(signal.evidence, [7]);
  });
});

describe('кандидаты и форматирование', () => {
  it('improvementCandidates отдаёт только перешагнувшие порог', () => {
    const signals = computeSignals([
      ...Array.from({ length: 3 }, (_, i) => ev('provider_error', at(i), 'k1', { cls: 'x', model: 'm' })),
      ev('spawn_idle', at(4), null, { reason: 'no_slots' }),
    ], WINDOW);
    const candidates = improvementCandidates(signals);
    assert.deepEqual(candidates.map((candidate) => candidate.signal), ['provider_error']);
    assert.equal(candidates[0].value, 3);
    assert.equal(candidates[0].threshold, 3);
    assert.equal(candidates[0].evidence.length, 3);
  });

  it('formatSignal печатает число, n, долю и тренд', () => {
    const signal = computeSignals([ev('spawn_idle', at(4), null, { reason: 'no_slots' })], WINDOW)
      .find((row) => row.id === 'spawn_idle');
    assert.equal(formatSignal(signal), 'spawn_idle: 1 events (n=1)');
    assert.equal(formatSignal({ id: 'x', value: null, unit: 'ratio', n: 0 }), 'x: нет данных (n=0)');
  });

  it('неверные аргументы - ошибка, а не тихий пустой список', () => {
    assert.throws(() => computeSignals(null, WINDOW), /массив/);
    assert.throws(() => computeSignals([], { since: 'x', until: at(1) }), /ISO-8601/);
    assert.throws(() => computeSignals([], { since: at(10), until: at(1) }), /ISO-8601/);
    assert.throws(() => computeSignals([], { ...WINDOW, previousSince: at(1) }), /previousSince/);
  });
});
