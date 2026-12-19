// Порт scripts/lib/tick.test.mjs на node:test: reconcile доски и замеров, TTL агентов
// от первого start-замера, хвост пуша, напоминания по cards.status, live-status,
// ротация журналов и изоляция ошибок проверок на временной БД.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { rulesVersion } from '../experiments/effective-settings.mjs';
import { openStore } from '../store/index.mjs';
import { createPoolTools } from '../tools/pool.mjs';
import { errorBudget } from './spawn.mjs';
import { TICK_KINDS, tick } from './tick.mjs';

const NOW = new Date('2026-12-17T12:00:00.000Z');
const ago = (min) => new Date(NOW.getTime() - min * 60000).toISOString();
const later = (min) => new Date(NOW.getTime() + min * 60000);

/** Подмножество как toMatchObject: сравниваются только поля ожидания. */
function match(actual, expected) {
  if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), 'ожидался массив');
    assert.equal(actual.length, expected.length);
    expected.forEach((value, index) => match(actual[index], value));
    return;
  }
  if (expected && typeof expected === 'object') {
    assert.ok(actual && typeof actual === 'object', 'ожидался объект');
    for (const key of Object.keys(expected)) match(actual[key], expected[key]);
    return;
  }
  assert.deepEqual(actual, expected);
}

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tick-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.columns.save({ id: 'c1', title: 'Todo', position: 1 });
  store.columns.save({ id: 'c2', title: 'In Progress', position: 2 });
  store.columns.save({ id: 'c3', title: 'Review', position: 3 });
});

afterEach(() => {
  store?.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
  store = null;
});

const run = (config = {}, now = NOW) => tick({ store, now, config });
const kinds = (events) => events.map((event) => event.kind);
const journal = () => store.events.list({ limit: 1000 }).reverse();
const cardIn = (id, columnId = 'c2') => store.cards.create({ id, columnId, title: 'Карточка ' + id });
const start = (agent, min, cardId) => store.measurements.add({ cardId, agent, startTs: ago(min) });
// Контакт агента: свежее событие держит его живым для live-status. Без контакта агент
// старше TTL считается мёртвым и уходит в retired ещё до проверки TTL.
const contact = (agent, min, payload = { stage: 'implement' }) => store.events.append({ kind: 'stage', agent, ts: ago(min), payload });
const contactAt = (agent, at, payload = { stage: 'implement' }) => store.events.append({ kind: 'stage', agent, ts: new Date(at).toISOString(), payload });
// Статус карточки - в колонке cards.status, журнал лишь хранит момент входа в него.
const suspend = (cardId, reason, min) => {
  const statusReason = reason === 'release-block' ? 'release_block' : reason;
  store.cards.setStatus(cardId, 'suspended', statusReason);
  return store.events.append({
    kind: TICK_KINDS.statusChange,
    ts: ago(min),
    cardId,
    payload: { from: 'running', to: 'suspended', reason: statusReason },
  });
};
// Легаси-строка без карточки: FK на measurements.card_id не даёт создать её через store -
// такие строки остаются от БД до миграции, поэтому фикстура пишет их сырым соединением.
const legacyMeasurement = (cardId, min) => {
  // FK выключен: легаси-строки существовали до включения FK, проверяем их разбор тиком.
  const raw = new DatabaseSync(path.join(dir, 'orchestrator.db'), { enableForeignKeyConstraints: false });
  try {
    const result = raw.prepare('INSERT INTO measurements (card_id, agent, start_ts) VALUES (?, ?, ?)')
      .run(cardId, 'coder-1', ago(min));
    return Number(result.lastInsertRowid);
  } finally {
    raw.close();
  }
};
// Пачка закрытых замеров новее открытого: старый лимит до JS-фильтра прятал открытую строку.
const seedClosedMeasurements = (cardId, count) => {
  const raw = new DatabaseSync(path.join(dir, 'orchestrator.db'));
  try {
    raw.prepare(
      `WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < ?)
       INSERT INTO measurements (card_id, agent, model, start_ts, finish_ts)
       SELECT ?, 'coder-1', 'm1',
              strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '+' || n || ' seconds'),
              strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
       FROM seq`,
    ).run(count, cardId);
  } finally {
    raw.close();
  }
};

describe('tick: пустой тик и правила', () => {
  it('на пустом хранилище не пишет ничего', () => {
    assert.deepEqual(run(), []);
    assert.deepEqual(journal(), []);
  });

  it('rules_version - колонка события, не payload', () => {
    cardIn('k1');
    const events = run({ rulesVersion: 'rules-7' });
    assert.equal(events[0].rulesVersion, 'rules-7');
    assert.ok(!Object.hasOwn(events[0].payload, 'rules_version'));
    assert.equal(store.events.list({ kind: TICK_KINDS.boardRollback })[0].rulesVersion, 'rules-7');
  });

  it('без настройки версия правил - хэш эффективных настроек', () => {
    cardIn('k1');
    assert.equal(run()[0].rulesVersion, rulesVersion(store.settings.all()));
  });

  it('без хранилища и с неразборчивым now - TypeError', () => {
    assert.throws(() => tick({}), /store/);
    assert.throws(() => tick({ store, now: 'не дата' }), /now/);
  });
});

describe('tick: reconcile доски', () => {
  it('карточка в In Progress без открытого замера возвращается в Todo', () => {
    cardIn('k1');
    const events = run();
    assert.deepEqual(kinds(events), [TICK_KINDS.boardRollback]);
    assert.equal(store.cards.get('k1').columnId, 'c1');
    match(events[0], { cardId: 'k1' });
    match(events[0].payload, { source: 'tick', from: 'c2', to: 'c1' });
    assert.match(events[0].payload.detail, /нет открытого замера/);
  });

  it('открытый замер держит карточку в In Progress', () => {
    cardIn('k1');
    start('coder-1', 5, 'k1');
    assert.deepEqual(run(), []);
    assert.equal(store.cards.get('k1').columnId, 'c2');
  });

  it('закрытый замер не считается открытым', () => {
    cardIn('k1');
    store.measurements.add({ cardId: 'k1', agent: 'coder-1', startTs: ago(20), finishTs: ago(10) });
    assert.deepEqual(kinds(run()), [TICK_KINDS.boardRollback]);
  });

  it('открытый замер не теряется за лимитом закрытых', () => {
    cardIn('k1');
    start('coder-1', 5, 'k1');
    seedClosedMeasurements('k1', 1000);
    assert.deepEqual(run(), []);
    assert.equal(store.cards.get('k1').columnId, 'c2');
  });

  it('карточку в Todo не трогает', () => {
    cardIn('k1', 'c1');
    assert.deepEqual(run(), []);
    assert.equal(store.cards.get('k1').columnId, 'c1');
  });

  it('колонки ищутся и по id, если заголовки другие', () => {
    store.columns.save({ id: 'in_progress', title: 'Работа', position: 4 });
    cardIn('k1', 'in_progress');
    assert.deepEqual(kinds(run()), [TICK_KINDS.boardRollback]);
    assert.equal(store.cards.get('k1').columnId, 'c1');
  });

  it('нема колонки Todo - tick_error, карточка остаётся на месте', () => {
    store.columns.remove('c1');
    cardIn('k1');
    const events = run();
    assert.deepEqual(kinds(events), [TICK_KINDS.tickError]);
    match(events[0].payload, { step: 'reconcile_board' });
    assert.match(events[0].payload.message, /Todo/);
    assert.equal(store.cards.get('k1').columnId, 'c2');
  });
});

describe('tick: reconcile замеров', () => {
  it('открытый замер без карточки закрывается с событием', () => {
    const measurementId = legacyMeasurement('k404', 30);
    const events = run();
    assert.deepEqual(kinds(events), [TICK_KINDS.boardRollback]);
    assert.equal(store.measurements.get(measurementId).finishTs, NOW.toISOString());
    match(events[0].payload, { source: 'tick', measurementId, action: 'close' });
    assert.equal(events[0].cardId, null);
    assert.match(events[0].payload.reason, /k404/);
    assert.equal(events[0].agent, 'coder-1');
  });

  it('замер без cardId тоже закрывается', () => {
    const measurement = store.measurements.add({ agent: 'coder-2', startTs: ago(10) });
    assert.deepEqual(kinds(run()), [TICK_KINDS.boardRollback]);
    assert.equal(store.measurements.get(measurement.id).finishTs, NOW.toISOString());
    assert.deepEqual(run(), []);
  });

  it('замер живой карточки не трогается', () => {
    cardIn('k1');
    const measurement = store.measurements.add({ cardId: 'k1', agent: 'coder-1', startTs: ago(5) });
    assert.deepEqual(run(), []);
    assert.equal(store.measurements.get(measurement.id).finishTs, null);
  });

  it('повторный тик не дублирует: замер уже закрыт', () => {
    legacyMeasurement('k404', 30);
    assert.deepEqual(kinds(run()), [TICK_KINDS.boardRollback]);
    assert.deepEqual(run(), []);
  });
});

describe('tick: TTL агентов', () => {
  it('возраст - от первого start-замера, а не от регистрации', () => {
    cardIn('k1');
    store.agents.register({ name: 'coder-1', model: 'm1', createdAt: ago(5) });
    start('coder-1', 61, 'k1');
    start('coder-1', 10, 'k1');
    const events = run({ agents: { maxSessionMinutes: 60 } });
    assert.deepEqual(kinds(events), [TICK_KINDS.agentTtl]);
    assert.equal(events[0].agent, 'coder-1');
    match(events[0].payload, { agent: 'coder-1', ageMin: 61, maxMinutes: 60, reason: 'time' });
  });

  it('давняя регистрация не старит агента со свежим первым замером', () => {
    cardIn('k1');
    store.agents.register({ name: 'coder-1', createdAt: ago(120) });
    start('coder-1', 10, 'k1');
    assert.deepEqual(run({ agents: { maxSessionMinutes: 60 } }), []);
  });

  it('закрытый замер не держит TTL: агент без открытой работы молчит (k5946)', () => {
    cardIn('k1', 'c1');
    store.agents.register({ name: 'coder-1', createdAt: ago(120) });
    const measurement = start('coder-1', 90, 'k1');
    store.measurements.finish(measurement.id, { finishTs: ago(30) });
    contact('coder-1', 1);
    assert.deepEqual(run({ agents: { maxSessionMinutes: 60 } }), []);
  });

  it('молодой агент молчит', () => {
    store.agents.register({ name: 'coder-1', createdAt: ago(59) });
    assert.deepEqual(run({ agents: { maxSessionMinutes: 60 } }), []);
  });

  it('без настройки порог 60 минут', () => {
    cardIn('k1');
    store.agents.register({ name: 'coder-1' });
    start('coder-1', 61, 'k1');
    contact('coder-1', 1);
    assert.deepEqual(kinds(run()), [TICK_KINDS.agentTtl]);
  });

  it('свой порог из конфига', () => {
    cardIn('k1');
    store.agents.register({ name: 'coder-1' });
    start('coder-1', 31, 'k1');
    contact('coder-1', 1);
    assert.deepEqual(kinds(run({ agents: { maxSessionMinutes: 30 } })), [TICK_KINDS.agentTtl]);
  });

  it('отставленный агент не считается', () => {
    cardIn('k1', 'c1');
    store.agents.register({ name: 'coder-1', createdAt: ago(120) });
    start('coder-1', 90, 'k1');
    store.agents.retire('coder-1', ago(1));
    assert.ok(!kinds(run()).includes(TICK_KINDS.agentTtl));
  });

  it('идемпотентность по окну: повтор в окне молчит, после окна - снова напоминание', () => {
    cardIn('k1');
    store.agents.register({ name: 'coder-1' });
    start('coder-1', 61, 'k1');
    contact('coder-1', 1);
    const config = { agents: { maxSessionMinutes: 60 } };
    assert.deepEqual(kinds(run(config)), [TICK_KINDS.agentTtl]);
    assert.deepEqual(run(config), []);
    // К третьему прогону контакт уже старше TTL: без свежего агент был бы мёртв, а не TTL.
    contactAt('coder-1', later(60));
    assert.deepEqual(kinds(run(config, later(61))), [TICK_KINDS.agentTtl]);
  });
});

describe('tick: live-status агентов', () => {
  const liveAgent = (name = 'coder-1m', createdAt = ago(5)) => store.agents.register({ name, baseName: name, model: 'm1', createdAt });

  it('живой: статус и последние контакты пишутся в store без событий', () => {
    liveAgent();
    contact('coder-1m', 2);
    const events = run({ liveStatus: { leases: [{ owner: 'coder-1m', worktree: 'D:/wt-coder-3', heartbeat: ago(1) }] } });
    assert.deepEqual(events, []);
    match(store.agents.get('coder-1m'), {
      status: 'running', lastSeenAt: ago(1), lastActionAt: ago(2), lastActionLabel: 'stage:implement',
    });
  });

  it('завис: шаблонный пинг без модели, статус stale, agent_fail нет', () => {
    liveAgent();
    contact('coder-1m', 15, { stage: 'tests' });
    const sent = [];
    const events = run({
      liveStatus: { leases: [{ owner: 'coder-1m', heartbeat: ago(1) }], sendPing: (ping) => sent.push(ping) },
    });
    assert.deepEqual(events, []);
    assert.equal(store.agents.get('coder-1m').status, 'stale');
    assert.equal(sent.length, 1);
    match(sent[0], { agent: 'coder-1m', minutes: 15 });
    assert.match(sent[0].message, /^\[live-status\] coder-1m: нет действий 15 мин/);
    assert.deepEqual(store.events.list({ kind: 'agent_fail' }), []);
  });

  it('мёртв без работы: тихий retired, agent_fail нет (k5946)', () => {
    liveAgent();
    const sessions = { 'coder-1m': { status: 'closed', lastSeenAt: ago(1) } };
    assert.deepEqual(run({ liveStatus: { sessions } }), []);
    match(store.agents.get('coder-1m'), { status: 'retired' });
    assert.ok(store.agents.get('coder-1m').retiredAt);
    assert.deepEqual(store.events.list({ kind: 'agent_fail' }), []);
  });

  it('мёртв с открытым замером на живой карточке: agent_fail и retired', () => {
    cardIn('k1');
    liveAgent();
    store.measurements.add({ cardId: 'k1', agent: 'coder-1m', startTs: ago(5) });
    const sessions = { 'coder-1m': { status: 'closed', lastSeenAt: ago(1) } };
    const events = run({ liveStatus: { sessions } });
    assert.deepEqual(kinds(events), ['agent_fail']);
    match(events[0], { agent: 'coder-1m', cardId: 'k1' });
    match(events[0].payload, { reason: 'crashed', agent: 'coder-1m' });
    match(store.agents.get('coder-1m'), { status: 'retired' });
    assert.deepEqual(run({ liveStatus: { sessions } }), []);
  });

  it('мёртв по TTL без работы: ни agent_fail, ни agent_ttl', () => {
    store.agents.register({ name: 'coder-2m', createdAt: ago(90) });
    assert.deepEqual(run({ agents: { maxSessionMinutes: 60 } }), []);
    assert.ok(store.agents.get('coder-2m').retiredAt);
  });

  it('мёртв по TTL с открытым замером: agent_fail(timeout), а не agent_ttl', () => {
    cardIn('k1');
    store.agents.register({ name: 'coder-2m', createdAt: ago(90) });
    store.measurements.add({ cardId: 'k1', agent: 'coder-2m', startTs: ago(80) });
    const events = run({ agents: { maxSessionMinutes: 60 } });
    assert.equal(events[0].kind, 'agent_fail');
    assert.equal(events[0].payload.reason, 'timeout');
    assert.ok(!kinds(events).includes(TICK_KINDS.agentTtl));
  });

  it('k5950: resumable inactive-сессия не хоронится: ни agent_fail, ни retire, ни закрытия замера', () => {
    cardIn('k1');
    liveAgent('coder-r', ago(120));
    const measurement = store.measurements.add({ cardId: 'k1', agent: 'coder-r', startTs: ago(90) });
    const events = run({
      agents: { maxSessionMinutes: 60 },
      recovery: { resumable: ['coder-r'] },
    });
    assert.deepEqual(kinds(events), []);
    assert.equal(store.agents.get('coder-r').retiredAt, null);
    assert.equal(store.measurements.get(measurement.id).finishTs, null);
    assert.deepEqual(store.events.list({ kind: 'agent_fail' }), []);
    assert.deepEqual(store.events.list({ kind: TICK_KINDS.agentTtl }), []);
  });

  it('ошибка порта recordLive: tick_error, остальные проверки продолжаются', () => {
    liveAgent();
    const withoutPort = { ...store, agents: { ...store.agents, recordLive: undefined } };
    const events = tick({
      store: withoutPort,
      now: NOW,
      config: {
        gates: { unpushedMainMinutes: 30 },
        git: { aheadCommits: [{ sha: 'a1', at: NOW.getTime() - 45 * 60000 }] },
      },
    });
    assert.deepEqual(kinds(events), [TICK_KINDS.tickError, TICK_KINDS.pushOverdue]);
    match(events[0].payload, { step: 'live_status' });
    assert.match(events[0].payload.message, /recordLive/);
  });
});


describe('tick: рестарт хоста (k5946)', () => {
  it('исторические агенты закрытых карточек не дают agent_fail/agent_ttl и не портят бюджет', () => {
    store.columns.save({ id: 'c4', title: 'Done', position: 4 });
    // Закрытая карточка: done_at два часа назад, агент без контакта, замер давно закрыт.
    store.cards.create({ id: 'k-old', columnId: 'c4', title: 'старая', currentAgent: 'coder-old', doneAt: ago(120) });
    store.agents.register({ name: 'coder-old', baseName: 'coder-old', model: 'm1', createdAt: ago(300) });
    const closed = store.measurements.add({ cardId: 'k-old', agent: 'coder-old', startTs: ago(280) });
    store.measurements.finish(closed.id, { finishTs: ago(150) });
    // Открытый замер остался на закрытой карточке - это тоже не провал, а тихий уход.
    store.measurements.add({ cardId: 'k-old', agent: 'coder-old', startTs: ago(140) });
    // Агент, которого давно нет: ни карточки, ни замеров.
    store.agents.register({ name: 'coder-ghost', baseName: 'coder-ghost', model: 'm1', createdAt: ago(240) });

    const events = run({ agents: { maxSessionMinutes: 60 } });
    assert.deepEqual(
      kinds(events).filter((kind) => kind === 'agent_fail' || kind === TICK_KINDS.agentTtl),
      [],
      'после рестарта хоста исторические агенты не хороним',
    );
    assert.ok(store.agents.get('coder-old').retiredAt);
    assert.ok(store.agents.get('coder-ghost').retiredAt);
    assert.equal(store.measurements.list({ agent: 'coder-old', open: true }).length, 0, 'замер закрытой карточки закрыт');
    const budget = errorBudget(store, { windowCards: 20 });
    assert.equal(budget.redEvents, 0);
    assert.equal(budget.redPct, 0);
  });
});

describe('tick: автозакрытие зависших замеров', () => {
  const MODEL = 'test/model-a';
  const pool = () => createPoolTools({ store }).poolShow();
  const closeEvents = () => store.events.list({ kind: TICK_KINDS.boardRollback, limit: 1000 })
    .filter((event) => event.payload?.action === 'close');

  it('мёртвый агент: замер закрыт временем последней активности, слот пула свободен', () => {
    store.settings.set('pool.models', [{ model: MODEL, count: 1 }]);
    cardIn('k1', 'c1');
    store.agents.register({ name: 'coder-dead', model: MODEL, createdAt: ago(30) });
    const measurement = store.measurements.add({ cardId: 'k1', agent: 'coder-dead', model: MODEL, startTs: ago(25) });
    contact('coder-dead', 20);
    assert.deepEqual(pool().map((entry) => [entry.busy, entry.free]), [[1, 0]]);

    const events = run({ liveStatus: { sessions: { 'coder-dead': { status: 'closed', lastSeenAt: ago(2) } } } });

    assert.deepEqual(kinds(events), ['agent_fail', TICK_KINDS.boardRollback]);
    assert.equal(store.measurements.get(measurement.id).finishTs, ago(20));
    match(events[1], { agent: 'coder-dead' });
    match(events[1].payload, {
      source: 'tick',
      action: 'close',
      measurementId: measurement.id,
      startTs: ago(25),
      finishTs: ago(20),
      reason: 'auto:agent-gone',
    });
    assert.deepEqual(pool().map((entry) => [entry.busy, entry.free]), [[0, 1]]);
  });

  it('живой агент: замер не закрывается', () => {
    store.settings.set('pool.models', [{ model: MODEL, count: 1 }]);
    cardIn('k1', 'c1');
    store.agents.register({ name: 'coder-live', model: MODEL, createdAt: ago(15) });
    const measurement = store.measurements.add({ cardId: 'k1', agent: 'coder-live', model: MODEL, startTs: ago(15) });
    contact('coder-live', 2);
    assert.deepEqual(run({ liveStatus: { leases: [{ owner: 'coder-live', heartbeat: ago(1) }] } }), []);
    assert.equal(store.measurements.get(measurement.id).finishTs, null);
    assert.equal(pool()[0].busy, 1);
  });

  it('повторный тик не пишет второе событие', () => {
    cardIn('k1', 'c1');
    store.agents.register({ name: 'coder-dead', createdAt: ago(30) });
    store.measurements.add({ cardId: 'k1', agent: 'coder-dead', startTs: ago(25) });
    contact('coder-dead', 20);
    const config = { liveStatus: { sessions: { 'coder-dead': { status: 'closed', lastSeenAt: ago(2) } } } };
    assert.deepEqual(kinds(run(config)), ['agent_fail', TICK_KINDS.boardRollback]);
    assert.deepEqual(run(config), []);
    assert.equal(closeEvents().length, 1);
  });

  it('TTL: замер без продления закрывается auto:ttl', () => {
    cardIn('k1', 'c1');
    store.agents.register({ name: 'coder-idle', createdAt: ago(100) });
    const measurement = store.measurements.add({ cardId: 'k1', agent: 'coder-idle', startTs: ago(90) });
    contact('coder-idle', 70);
    const events = run({
      agents: { maxSessionMinutes: 60 },
      liveStatus: { leases: [{ owner: 'coder-idle', heartbeat: ago(1) }] },
    });
    // k5946: замер закрыт - agent_ttl уже не пишется, TTL живёт только у открытых замеров.
    assert.deepEqual(kinds(events), [TICK_KINDS.boardRollback]);
    match(events[0].payload, { action: 'close', measurementId: measurement.id, finishTs: ago(70), reason: 'auto:ttl' });
    assert.equal(store.measurements.get(measurement.id).finishTs, ago(70));
  });

  it('TTL с продлением: свежая активность держит замер открытым', () => {
    cardIn('k1', 'c1');
    store.agents.register({ name: 'coder-busy', createdAt: ago(100) });
    const measurement = store.measurements.add({ cardId: 'k1', agent: 'coder-busy', startTs: ago(90) });
    contact('coder-busy', 2);
    run({ agents: { maxSessionMinutes: 60 }, liveStatus: { leases: [{ owner: 'coder-busy', heartbeat: ago(1) }] } });
    assert.equal(store.measurements.get(measurement.id).finishTs, null);
    assert.equal(closeEvents().length, 0);
  });
});

describe('tick: хвост пуша', () => {
  const gitAt = (min, extra = {}) => ({
    gates: { unpushedMainMinutes: 30 },
    pool: { branch: 'dev' },
    // at - в миллисекундах: формат push-gate, снимок git отдаёт его как есть.
    git: { aheadCommits: [{ sha: 'abc1234', at: NOW.getTime() - min * 60000 }], ...extra },
  });

  it('ветка впереди origin дольше порога - push_overdue', () => {
    const events = run(gitAt(45));
    assert.deepEqual(kinds(events), [TICK_KINDS.pushOverdue]);
    assert.equal(events[0].payload.branch, 'dev');
    assert.match(events[0].payload.problems[0].text, /дольше 30 мин/);
    assert.match(events[0].payload.problems[0].fix, /git push origin dev/);
  });

  it('свежие незапушенные коммиты не напоминают', () => {
    assert.deepEqual(run(gitAt(10)), []);
  });

  it('незапушенный approve-коммит - push_overdue сразу', () => {
    const events = run(gitAt(5, { approveCommits: ['abc1234'] }));
    assert.deepEqual(kinds(events), [TICK_KINDS.pushOverdue]);
    assert.match(events[0].payload.problems[0].text, /approve/);
  });

  it('без снимка git проверка молчит', () => {
    assert.deepEqual(run({ gates: { unpushedMainMinutes: 30 } }), []);
  });

  it('без pool.branch ветка - main', () => {
    const events = run({ gates: { unpushedMainMinutes: 30 }, git: { aheadCommits: [{ sha: 'a1', at: NOW.getTime() - 45 * 60000 }] } });
    assert.equal(events[0].payload.branch, 'main');
  });

  it('идемпотентность по окну', () => {
    assert.deepEqual(kinds(run(gitAt(45))), [TICK_KINDS.pushOverdue]);
    assert.deepEqual(run(gitAt(45)), []);
    assert.deepEqual(kinds(run(gitAt(80), later(31))), [TICK_KINDS.pushOverdue]);
  });
});

describe('tick: напоминания по cards.status', () => {
  it('manual дольше дефолта 120 - напоминание', () => {
    cardIn('k1', 'c3');
    suspend('k1', 'manual', 121);
    const events = run();
    assert.deepEqual(kinds(events), [TICK_KINDS.statusChange]);
    match(events[0].payload, {
      from: 'suspended', to: 'suspended', reason: 'manual', reminder: true, suspendedMin: 121, remindMin: 120,
    });
  });

  it('manual в пределах дефолта молчит', () => {
    cardIn('k1', 'c3');
    suspend('k1', 'manual', 119);
    assert.deepEqual(run(), []);
  });

  it('release-block дольше дефолта 60 - напоминание', () => {
    cardIn('k1', 'c3');
    suspend('k1', 'release-block', 61);
    const events = run();
    assert.deepEqual(kinds(events), [TICK_KINDS.statusChange]);
    match(events[0].payload, { reason: 'release_block', reminder: true, suspendedMin: 61, remindMin: 60 });
  });

  it('release-block в пределах дефолта молчит', () => {
    cardIn('k1', 'c3');
    suspend('k1', 'release-block', 59);
    assert.deepEqual(run(), []);
  });

  it('свои пороги из конфига', () => {
    cardIn('k1', 'c3');
    cardIn('k2', 'c3');
    suspend('k1', 'manual', 20);
    suspend('k2', 'release-block', 20);
    const events = run({ suspended: { remindMin: 15 }, release: { blockRemindMin: 15 } });
    assert.deepEqual(kinds(events), [TICK_KINDS.statusChange, TICK_KINDS.statusChange]);
    assert.deepEqual(events.map((event) => event.payload.remindMin), [15, 15]);
  });

  it('статус - из карточки: последнее событие с другим статусом не напоминает', () => {
    cardIn('k1', 'c3');
    suspend('k1', 'manual', 200);
    store.cards.setStatus('k1', 'running', null);
    assert.deepEqual(run(), []);
  });

  it('нет status_change - время от updated_at карточки', () => {
    cardIn('k1', 'c3');
    const card = store.cards.setStatus('k1', 'suspended', 'manual');
    const events = run({}, new Date(Date.parse(card.updatedAt) + 121 * 60000));
    assert.deepEqual(kinds(events), [TICK_KINDS.statusChange]);
  });

  it('suspended(stop) и suspended(prev) не напоминают', () => {
    cardIn('k1', 'c3');
    cardIn('k2', 'c3');
    store.cards.setStatus('k1', 'suspended', 'stop');
    store.cards.setStatus('k2', 'suspended', 'prev');
    assert.deepEqual(run(), []);
  });

  it('завершённая карточка не напоминает', () => {
    cardIn('k1', 'c3');
    store.cards.complete('k1', ago(1));
    suspend('k1', 'manual', 60);
    assert.deepEqual(run({ suspended: { remindMin: 15 } }), []);
  });

  it('идемпотентность по окну', () => {
    cardIn('k1', 'c3');
    suspend('k1', 'manual', 20);
    const config = { suspended: { remindMin: 15 } };
    assert.deepEqual(kinds(run(config)), [TICK_KINDS.statusChange]);
    assert.deepEqual(run(config), []);
    assert.deepEqual(kinds(run(config, later(16))), [TICK_KINDS.statusChange]);
  });
});

describe('tick: изоляция проверок', () => {
  it('ошибка доски становится tick_error, остальные проверки идут', () => {
    store.columns.remove('c1');
    cardIn('k1');
    cardIn('k-без-замера');
    store.agents.register({ name: 'coder-1', createdAt: ago(61) });
    start('coder-1', 61, 'k1');
    contact('coder-1', 1);
    const events = run({ agents: { maxSessionMinutes: 60 } });
    assert.deepEqual(kinds(events), [TICK_KINDS.tickError, TICK_KINDS.agentTtl]);
    match(events[0].payload, { step: 'reconcile_board' });
    assert.match(events[0].payload.message, /Todo/);
  });

  it('tick_error по O.2: step/message и rules_version колонкой', () => {
    store.columns.remove('c1');
    cardIn('k1');
    run();
    const [saved] = store.events.list({ kind: TICK_KINDS.tickError });
    assert.equal(saved.rulesVersion, rulesVersion(store.settings.all()));
    match(saved.payload, { step: 'reconcile_board' });
    assert.match(saved.payload.message, /Todo/);
  });

  it('возвращённые события - ровно записанные', () => {
    cardIn('k1');
    store.agents.register({ name: 'coder-1', createdAt: ago(61) });
    const events = run();
    assert.deepEqual(journal().map((event) => event.id), events.map((event) => event.id));
  });
});

describe('tick: ротация журналов', () => {
  const RETRO = 'tasks/retro-log.md';
  const RAW = 'tasks/metrics-raw.jsonl';
  // Настоящий rotate-journal.mjs живёт в репозитории проекта, а не в пакете: вне
  // репозитория кейс реальной ротации пропускается.
  const REPO_ROTATE = fileURLToPath(new URL('../../../scripts/rotate-journal.mjs', import.meta.url));

  // Ротация с подставными портами: реальные журналы тест не трогает. Потолки - как
  // в process-budget.json (только значения задаются тестом), окно - journalKeepIterations.
  const rotation = ({
    sizes = {},
    rotate,
    budget = { journalKb: { [RETRO]: 180, [RAW]: 120 }, journalKeepIterations: 60 },
  } = {}) => {
    const state = { sizes: { [RETRO]: 200, [RAW]: 50, ...sizes }, calls: [] };
    state.rotate = rotate ?? ((file, keep) => {
      state.calls.push({ file, keep });
      const ext = path.extname(file);
      return {
        changed: true,
        moved: { count: 3, first: '1', last: '3' },
        archive: 'tasks/archive/2026-12/' + path.basename(file, ext) + '-rotated-1-3' + ext,
        liveBytes: 1000,
      };
    });
    return {
      state,
      config: {
        journalRotation: {
          root: dir,
          budget,
          sizeKb: (file) => state.sizes[file] ?? 0,
          rotate: state.rotate,
        },
      },
    };
  };

  it('журнал сверх бюджета ротируется штатной ротацией с keep из бюджета', () => {
    const { state, config } = rotation();
    const events = run(config);
    assert.deepEqual(state.calls, [{ file: RETRO, keep: 60 }]);
    assert.deepEqual(kinds(events), [TICK_KINDS.pruneRun]);
    match(events[0].payload, {
      file: RETRO,
      keep: 60,
      removedRows: 3,
      path: 'tasks/archive/2026-12/retro-log-rotated-1-3.md',
      sizeBytesBefore: 200 * 1024,
      sizeBytesAfter: 1000,
    });
  });

  it('журнал ровно в бюджете не ротируется: триггер - строго больше потолка', () => {
    const { state, config } = rotation({ sizes: { [RETRO]: 180, [RAW]: 120 } });
    assert.deepEqual(run(config), []);
    assert.deepEqual(state.calls, []);
  });

  it('каждый журнал сверх бюджета ротируется отдельно', () => {
    const { state, config } = rotation({ sizes: { [RAW]: 500 } });
    run(config);
    assert.deepEqual(state.calls.map((call) => call.file), [RETRO, RAW]);
  });

  it('окно - journalKeepIterations бюджета, без него 60', () => {
    const configured = rotation({ budget: { journalKb: { [RETRO]: 180 }, journalKeepIterations: 12 } });
    run(configured.config);
    assert.equal(configured.state.calls[0].keep, 12);
    const fallback = rotation({ budget: { journalKb: { [RETRO]: 180 } } });
    run(fallback.config);
    assert.equal(fallback.state.calls[0].keep, 60);
  });

  it('журнал без потолка в бюджете (metrics-log.md) не ротируется', () => {
    const { state, config } = rotation({ sizes: { 'tasks/metrics-log.md': 999 } });
    run(config);
    assert.deepEqual(state.calls.map((call) => call.file), [RETRO]);
  });

  it('открытый замер - ротация откладывается с причиной, повтор не дублирует', () => {
    cardIn('k1');
    start('coder-1', 5, 'k1');
    const { state, config } = rotation();
    const events = run(config);
    assert.deepEqual(state.calls, []);
    assert.deepEqual(kinds(events), [TICK_KINDS.guardHit]);
    match(events[0], { cardId: 'k1', agent: 'coder-1' });
    match(events[0].payload, { rule: 'journal_budget', reason: 'open_measurement' });
    assert.deepEqual(events[0].payload.files, [RETRO, RAW]);
    assert.deepEqual(run(config), []);
  });

  it('ошибка ротации - tick_error с файлом, следующий журнал ротируется', () => {
    const { state, config } = rotation({
      sizes: { [RAW]: 500 },
      rotate: (file, keep) => {
        if (file === RETRO) throw new Error('архив не записался');
        state.calls.push({ file, keep });
        return { changed: true, moved: { count: 1 }, archive: 'tasks/archive/a.jsonl', liveBytes: 10 };
      },
    });
    const events = run(config);
    assert.deepEqual(kinds(events), [TICK_KINDS.tickError, TICK_KINDS.pruneRun]);
    match(events[0].payload, { step: 'rotate_journals', file: RETRO });
    assert.match(events[0].payload.message, /архив не записался/);
    assert.equal(events[1].payload.file, RAW);
  });

  it('ошибка размера журнала - tick_error, остальные журналы идут', () => {
    const { state, config } = rotation({ sizes: { [RAW]: 500 } });
    config.journalRotation.sizeKb = (file) => {
      if (file === RETRO) throw new Error('нет доступа');
      return state.sizes[file] ?? 0;
    };
    const events = run(config);
    assert.deepEqual(kinds(events), [TICK_KINDS.tickError, TICK_KINDS.pruneRun]);
    match(events[0].payload, { step: 'rotate_journals', file: RETRO });
    assert.equal(events[1].payload.file, RAW);
  });

  it('ротация без переноса (changed false) событие не пишет', () => {
    const { config } = rotation({ rotate: () => ({ changed: false, moved: { count: 0 } }) });
    assert.deepEqual(run(config), []);
  });

  it('реальная ротация: записи переносятся целиком, свежие остаются в живом файле', { skip: !fs.existsSync(REPO_ROTATE) && 'scripts/rotate-journal.mjs нет вне репозитория' }, () => {
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    // Шим в temp-каталоге: дефолтный порт тика запускает <root>/scripts/rotate-journal.mjs,
    // а он импортирует настоящий инструмент проекта (пути импортов резолвятся от него).
    fs.writeFileSync(
      path.join(dir, 'scripts', 'rotate-journal.mjs'),
      'import ' + JSON.stringify(pathToFileURL(REPO_ROTATE).href) + ';\n',
      'utf8',
    );
    const entries = Array.from({ length: 6 }, (_, i) => `## Итерация ${i + 1} · k${i + 1}\nтекст ${i + 1}`);
    fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), ['# Журнал', '', ...entries, ''].join('\n'), 'utf8');
    fs.writeFileSync(
      path.join(dir, 'scripts', 'process-budget.json'),
      JSON.stringify({ journalKb: { [RETRO]: 0.05 }, journalKeepIterations: 2 }),
      'utf8',
    );

    const events = run({ journalRotation: { root: dir } });

    assert.deepEqual(kinds(events), [TICK_KINDS.pruneRun]);
    match(events[0].payload, { file: RETRO, keep: 2, removedRows: 4 });
    const live = fs.readFileSync(path.join(dir, 'tasks', 'retro-log.md'), 'utf8');
    assert.ok(live.includes('## Итерация 5'));
    assert.ok(live.includes('## Итерация 6'));
    assert.ok(!live.includes('## Итерация 4'));
    const archives = fs.readdirSync(path.join(dir, 'tasks', 'archive'), { recursive: true })
      .map(String).filter((file) => file.endsWith('.md'));
    assert.equal(archives.length, 1);
    const archived = fs.readFileSync(path.join(dir, 'tasks', 'archive', archives[0]), 'utf8');
    for (let i = 1; i <= 4; i += 1) {
      assert.ok(archived.includes(`## Итерация ${i} · k${i}`));
      assert.ok(archived.includes(`текст ${i}`));
    }
    assert.ok(!archived.includes('## Итерация 5'));
  });
});
