// k4711, k4808: фоновый тик - reconcile доски и замеров, TTL агентов от первого start-замера,
// хвост пуша, напоминания по cards.status, изоляция ошибок проверок и идемпотентность
// повторного тика на временной БД.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { rulesVersion } from './experiments/effective-settings.mjs';
import { openStore } from './store/index.mjs';
import { copyScriptsFixture } from './test-fixtures.mjs';
import { TICK_KINDS, tick } from './tick.mjs';

const NOW = new Date('2026-12-17T12:00:00.000Z');
const ago = (min) => new Date(NOW.getTime() - min * 60000).toISOString();
const later = (min) => new Date(NOW.getTime() + min * 60000);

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
    expect(run()).toEqual([]);
    expect(journal()).toEqual([]);
  });

  it('rules_version - колонка события, не payload', () => {
    cardIn('k1');
    const events = run({ rulesVersion: 'rules-7' });
    expect(events[0].rulesVersion).toBe('rules-7');
    expect(events[0].payload).not.toHaveProperty('rules_version');
    expect(store.events.list({ kind: TICK_KINDS.boardRollback })[0].rulesVersion).toBe('rules-7');
  });

  it('без настройки версия правил - хэш эффективных настроек', () => {
    cardIn('k1');
    expect(run()[0].rulesVersion).toBe(rulesVersion(store.settings.all()));
  });

  it('без хранилища и с неразборчивым now - TypeError', () => {
    expect(() => tick({})).toThrow(/store/);
    expect(() => tick({ store, now: 'не дата' })).toThrow(/now/);
  });
});

describe('tick: reconcile доски', () => {
  it('карточка в In Progress без открытого замера возвращается в Todo', () => {
    cardIn('k1');
    const events = run();
    expect(kinds(events)).toEqual([TICK_KINDS.boardRollback]);
    expect(store.cards.get('k1').columnId).toBe('c1');
    expect(events[0]).toMatchObject({ cardId: 'k1' });
    expect(events[0].payload).toMatchObject({ source: 'tick', from: 'c2', to: 'c1' });
    expect(events[0].payload.detail).toMatch(/нет открытого замера/);
  });

  it('открытый замер держит карточку в In Progress', () => {
    cardIn('k1');
    start('coder-1', 5, 'k1');
    expect(run()).toEqual([]);
    expect(store.cards.get('k1').columnId).toBe('c2');
  });

  it('закрытый замер не считается открытым', () => {
    cardIn('k1');
    store.measurements.add({ cardId: 'k1', agent: 'coder-1', startTs: ago(20), finishTs: ago(10) });
    expect(kinds(run())).toEqual([TICK_KINDS.boardRollback]);
  });

  it('открытый замер не теряется за лимитом закрытых', () => {
    cardIn('k1');
    start('coder-1', 5, 'k1');
    seedClosedMeasurements('k1', 1000);
    expect(run()).toEqual([]);
    expect(store.cards.get('k1').columnId).toBe('c2');
  });

  it('карточку в Todo не трогает', () => {
    cardIn('k1', 'c1');
    expect(run()).toEqual([]);
    expect(store.cards.get('k1').columnId).toBe('c1');
  });

  it('колонки ищутся и по id, если заголовки другие', () => {
    store.columns.save({ id: 'in_progress', title: 'Работа', position: 4 });
    cardIn('k1', 'in_progress');
    expect(kinds(run())).toEqual([TICK_KINDS.boardRollback]);
    expect(store.cards.get('k1').columnId).toBe('c1');
  });

  it('нема колонки Todo - tick_error, карточка остаётся на месте', () => {
    store.columns.remove('c1');
    cardIn('k1');
    const events = run();
    expect(kinds(events)).toEqual([TICK_KINDS.tickError]);
    expect(events[0].payload).toMatchObject({ step: 'reconcile_board' });
    expect(events[0].payload.message).toMatch(/Todo/);
    expect(store.cards.get('k1').columnId).toBe('c2');
  });
});

describe('tick: reconcile замеров', () => {
  it('открытый замер без карточки закрывается с событием', () => {
    const measurementId = legacyMeasurement('k404', 30);
    const events = run();
    expect(kinds(events)).toEqual([TICK_KINDS.boardRollback]);
    expect(store.measurements.get(measurementId).finishTs).toBe(NOW.toISOString());
    expect(events[0].payload).toMatchObject({ source: 'tick', measurementId, action: 'close' });
    expect(events[0].cardId).toBeNull();
    expect(events[0].payload.reason).toMatch(/k404/);
    expect(events[0].agent).toBe('coder-1');
  });

  it('замер без cardId тоже закрывается', () => {
    const measurement = store.measurements.add({ agent: 'coder-2', startTs: ago(10) });
    expect(kinds(run())).toEqual([TICK_KINDS.boardRollback]);
    expect(store.measurements.get(measurement.id).finishTs).toBe(NOW.toISOString());
    expect(run()).toEqual([]);
  });

  it('замер живой карточки не трогается', () => {
    cardIn('k1');
    const measurement = store.measurements.add({ cardId: 'k1', agent: 'coder-1', startTs: ago(5) });
    expect(run()).toEqual([]);
    expect(store.measurements.get(measurement.id).finishTs).toBeNull();
  });

  it('повторный тик не дублирует: замер уже закрыт', () => {
    legacyMeasurement('k404', 30);
    expect(kinds(run())).toEqual([TICK_KINDS.boardRollback]);
    expect(run()).toEqual([]);
  });
});

describe('tick: TTL агентов', () => {
  it('возраст - от первого start-замера, а не от регистрации', () => {
    cardIn('k1');
    store.agents.register({ name: 'coder-1', model: 'm1', createdAt: ago(5) });
    start('coder-1', 61, 'k1');
    start('coder-1', 10, 'k1');
    const events = run({ agents: { maxSessionMinutes: 60 } });
    expect(kinds(events)).toEqual([TICK_KINDS.agentTtl]);
    expect(events[0].agent).toBe('coder-1');
    expect(events[0].payload).toMatchObject({ agent: 'coder-1', ageMin: 61, maxMinutes: 60, reason: 'time' });
  });

  it('давняя регистрация не старит агента со свежим первым замером', () => {
    cardIn('k1');
    store.agents.register({ name: 'coder-1', createdAt: ago(120) });
    start('coder-1', 10, 'k1');
    expect(run({ agents: { maxSessionMinutes: 60 } })).toEqual([]);
  });

  it('нет start-замеров - возраст от регистрации', () => {
    store.agents.register({ name: 'coder-1', createdAt: ago(61) });
    contact('coder-1', 1);
    expect(kinds(run({ agents: { maxSessionMinutes: 60 } }))).toEqual([TICK_KINDS.agentTtl]);
  });

  it('молодой агент молчит', () => {
    store.agents.register({ name: 'coder-1', createdAt: ago(59) });
    expect(run({ agents: { maxSessionMinutes: 60 } })).toEqual([]);
  });

  it('без настройки порог 60 минут', () => {
    store.agents.register({ name: 'coder-1', createdAt: ago(61) });
    contact('coder-1', 1);
    expect(kinds(run())).toEqual([TICK_KINDS.agentTtl]);
  });

  it('свой порог из конфига', () => {
    cardIn('k1');
    store.agents.register({ name: 'coder-1' });
    start('coder-1', 31, 'k1');
    contact('coder-1', 1);
    expect(kinds(run({ agents: { maxSessionMinutes: 30 } }))).toEqual([TICK_KINDS.agentTtl]);
  });

  it('отставленный агент не считается', () => {
    store.agents.register({ name: 'coder-1', createdAt: ago(120) });
    store.agents.retire('coder-1', ago(1));
    expect(run()).toEqual([]);
  });

  it('идемпотентность по окну: повтор в окне молчит, после окна - снова напоминание', () => {
    cardIn('k1');
    store.agents.register({ name: 'coder-1' });
    start('coder-1', 61, 'k1');
    contact('coder-1', 1);
    const config = { agents: { maxSessionMinutes: 60 } };
    expect(kinds(run(config))).toEqual([TICK_KINDS.agentTtl]);
    expect(run(config)).toEqual([]);
    // К третьему прогону контакт уже старше TTL: без свежего агент был бы мёртв, а не TTL.
    contactAt('coder-1', later(60));
    expect(kinds(run(config, later(61)))).toEqual([TICK_KINDS.agentTtl]);
  });
});

describe('tick: live-status агентов', () => {
  const liveAgent = (name = 'coder-1m', createdAt = ago(5)) => store.agents.register({ name, baseName: name, model: 'm1', createdAt });

  it('живой: статус и последние контакты пишутся в store без событий', () => {
    liveAgent();
    contact('coder-1m', 2);
    const events = run({ liveStatus: { leases: [{ owner: 'coder-1m', worktree: 'D:/wt-coder-3', heartbeat: ago(1) }] } });
    expect(events).toEqual([]);
    expect(store.agents.get('coder-1m')).toMatchObject({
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
    expect(events).toEqual([]);
    expect(store.agents.get('coder-1m').status).toBe('stale');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ agent: 'coder-1m', minutes: 15 });
    expect(sent[0].message).toMatch(/^\[live-status\] coder-1m: нет действий 15 мин/);
    expect(store.events.list({ kind: 'agent_fail' })).toEqual([]);
  });

  it('мёртв: agent_fail возвращается, агент retired, повтор молчит', () => {
    liveAgent();
    const sessions = { 'coder-1m': { status: 'closed', lastSeenAt: ago(1) } };
    const events = run({ liveStatus: { sessions } });
    expect(kinds(events)).toEqual(['agent_fail']);
    expect(events[0]).toMatchObject({ agent: 'coder-1m' });
    expect(events[0].payload).toMatchObject({ reason: 'crashed', agent: 'coder-1m' });
    expect(store.agents.get('coder-1m')).toMatchObject({ status: 'retired' });
    expect(store.agents.get('coder-1m').retiredAt).toBeTruthy();
    expect(run({ liveStatus: { sessions } })).toEqual([]);
  });

  it('мёртв по TTL: agent_fail(timeout), а не agent_ttl', () => {
    store.agents.register({ name: 'coder-2m', createdAt: ago(90) });
    const events = run({ agents: { maxSessionMinutes: 60 } });
    expect(kinds(events)).toEqual(['agent_fail']);
    expect(events[0].payload.reason).toBe('timeout');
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
    expect(kinds(events)).toEqual([TICK_KINDS.tickError, TICK_KINDS.pushOverdue]);
    expect(events[0].payload).toMatchObject({ step: 'live_status' });
    expect(events[0].payload.message).toMatch(/recordLive/);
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
    expect(kinds(events)).toEqual([TICK_KINDS.pushOverdue]);
    expect(events[0].payload.branch).toBe('dev');
    expect(events[0].payload.problems[0].text).toMatch(/дольше 30 мин/);
    expect(events[0].payload.problems[0].fix).toMatch(/git push origin dev/);
  });

  it('свежие незапушенные коммиты не напоминают', () => {
    expect(run(gitAt(10))).toEqual([]);
  });

  it('незапушенный approve-коммит - push_overdue сразу', () => {
    const events = run(gitAt(5, { approveCommits: ['abc1234'] }));
    expect(kinds(events)).toEqual([TICK_KINDS.pushOverdue]);
    expect(events[0].payload.problems[0].text).toMatch(/approve/);
  });

  it('без снимка git проверка молчит', () => {
    expect(run({ gates: { unpushedMainMinutes: 30 } })).toEqual([]);
  });

  it('без pool.branch ветка - main', () => {
    const events = run({ gates: { unpushedMainMinutes: 30 }, git: { aheadCommits: [{ sha: 'a1', at: NOW.getTime() - 45 * 60000 }] } });
    expect(events[0].payload.branch).toBe('main');
  });

  it('идемпотентность по окну', () => {
    expect(kinds(run(gitAt(45)))).toEqual([TICK_KINDS.pushOverdue]);
    expect(run(gitAt(45))).toEqual([]);
    expect(kinds(run(gitAt(80), later(31)))).toEqual([TICK_KINDS.pushOverdue]);
  });
});

describe('tick: напоминания по cards.status', () => {
  it('manual дольше дефолта 120 - напоминание', () => {
    cardIn('k1', 'c3');
    suspend('k1', 'manual', 121);
    const events = run();
    expect(kinds(events)).toEqual([TICK_KINDS.statusChange]);
    expect(events[0].payload).toMatchObject({
      from: 'suspended', to: 'suspended', reason: 'manual', reminder: true, suspendedMin: 121, remindMin: 120,
    });
  });

  it('manual в пределах дефолта молчит', () => {
    cardIn('k1', 'c3');
    suspend('k1', 'manual', 119);
    expect(run()).toEqual([]);
  });

  it('release-block дольше дефолта 60 - напоминание', () => {
    cardIn('k1', 'c3');
    suspend('k1', 'release-block', 61);
    const events = run();
    expect(kinds(events)).toEqual([TICK_KINDS.statusChange]);
    expect(events[0].payload).toMatchObject({ reason: 'release_block', reminder: true, suspendedMin: 61, remindMin: 60 });
  });

  it('release-block в пределах дефолта молчит', () => {
    cardIn('k1', 'c3');
    suspend('k1', 'release-block', 59);
    expect(run()).toEqual([]);
  });

  it('свои пороги из конфига', () => {
    cardIn('k1', 'c3');
    cardIn('k2', 'c3');
    suspend('k1', 'manual', 20);
    suspend('k2', 'release-block', 20);
    const events = run({ suspended: { remindMin: 15 }, release: { blockRemindMin: 15 } });
    expect(kinds(events)).toEqual([TICK_KINDS.statusChange, TICK_KINDS.statusChange]);
    expect(events.map((event) => event.payload.remindMin)).toEqual([15, 15]);
  });

  it('статус - из карточки: последнее событие с другим статусом не напоминает', () => {
    cardIn('k1', 'c3');
    suspend('k1', 'manual', 200);
    store.cards.setStatus('k1', 'running', null);
    expect(run()).toEqual([]);
  });

  it('нет status_change - время от updated_at карточки', () => {
    cardIn('k1', 'c3');
    const card = store.cards.setStatus('k1', 'suspended', 'manual');
    const events = run({}, new Date(Date.parse(card.updatedAt) + 121 * 60000));
    expect(kinds(events)).toEqual([TICK_KINDS.statusChange]);
  });

  it('suspended(stop) и suspended(prev) не напоминают', () => {
    cardIn('k1', 'c3');
    cardIn('k2', 'c3');
    store.cards.setStatus('k1', 'suspended', 'stop');
    store.cards.setStatus('k2', 'suspended', 'prev');
    expect(run()).toEqual([]);
  });

  it('завершённая карточка не напоминает', () => {
    cardIn('k1', 'c3');
    store.cards.complete('k1', ago(1));
    suspend('k1', 'manual', 60);
    expect(run({ suspended: { remindMin: 15 } })).toEqual([]);
  });

  it('идемпотентность по окну', () => {
    cardIn('k1', 'c3');
    suspend('k1', 'manual', 20);
    const config = { suspended: { remindMin: 15 } };
    expect(kinds(run(config))).toEqual([TICK_KINDS.statusChange]);
    expect(run(config)).toEqual([]);
    expect(kinds(run(config, later(16)))).toEqual([TICK_KINDS.statusChange]);
  });
});

describe('tick: изоляция проверок', () => {
  it('ошибка доски становится tick_error, остальные проверки идут', () => {
    store.columns.remove('c1');
    cardIn('k1');
    store.agents.register({ name: 'coder-1', createdAt: ago(61) });
    contact('coder-1', 1);
    const events = run({ agents: { maxSessionMinutes: 60 } });
    expect(kinds(events)).toEqual([TICK_KINDS.tickError, TICK_KINDS.agentTtl]);
    expect(events[0].payload).toMatchObject({ step: 'reconcile_board' });
    expect(events[0].payload.message).toMatch(/Todo/);
  });

  it('tick_error по O.2: step/message и rules_version колонкой', () => {
    store.columns.remove('c1');
    cardIn('k1');
    run();
    const [saved] = store.events.list({ kind: TICK_KINDS.tickError });
    expect(saved.rulesVersion).toBe(rulesVersion(store.settings.all()));
    expect(saved.payload).toMatchObject({ step: 'reconcile_board' });
    expect(saved.payload.message).toMatch(/Todo/);
  });

  it('возвращённые события - ровно записанные', () => {
    cardIn('k1');
    store.agents.register({ name: 'coder-1', createdAt: ago(61) });
    const events = run();
    expect(journal().map((event) => event.id)).toEqual(events.map((event) => event.id));
  });
});

describe('tick: ротация журналов', () => {
  const RETRO = 'tasks/retro-log.md';
  const RAW = 'tasks/metrics-raw.jsonl';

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
    expect(state.calls).toEqual([{ file: RETRO, keep: 60 }]);
    expect(kinds(events)).toEqual([TICK_KINDS.pruneRun]);
    expect(events[0].payload).toMatchObject({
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
    expect(run(config)).toEqual([]);
    expect(state.calls).toEqual([]);
  });

  it('каждый журнал сверх бюджета ротируется отдельно', () => {
    const { state, config } = rotation({ sizes: { [RAW]: 500 } });
    run(config);
    expect(state.calls.map((call) => call.file)).toEqual([RETRO, RAW]);
  });

  it('окно - journalKeepIterations бюджета, без него 60', () => {
    const configured = rotation({ budget: { journalKb: { [RETRO]: 180 }, journalKeepIterations: 12 } });
    run(configured.config);
    expect(configured.state.calls[0].keep).toBe(12);
    const fallback = rotation({ budget: { journalKb: { [RETRO]: 180 } } });
    run(fallback.config);
    expect(fallback.state.calls[0].keep).toBe(60);
  });

  it('журнал без потолка в бюджете (metrics-log.md) не ротируется', () => {
    const { state, config } = rotation({ sizes: { 'tasks/metrics-log.md': 999 } });
    run(config);
    expect(state.calls.map((call) => call.file)).toEqual([RETRO]);
  });

  it('открытый замер - ротация откладывается с причиной, повтор не дублирует', () => {
    cardIn('k1');
    start('coder-1', 5, 'k1');
    const { state, config } = rotation();
    const events = run(config);
    expect(state.calls).toEqual([]);
    expect(kinds(events)).toEqual([TICK_KINDS.guardHit]);
    expect(events[0]).toMatchObject({ cardId: 'k1', agent: 'coder-1' });
    expect(events[0].payload).toMatchObject({ rule: 'journal_budget', reason: 'open_measurement' });
    expect(events[0].payload.files).toEqual([RETRO, RAW]);
    expect(run(config)).toEqual([]);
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
    expect(kinds(events)).toEqual([TICK_KINDS.tickError, TICK_KINDS.pruneRun]);
    expect(events[0].payload).toMatchObject({ step: 'rotate_journals', file: RETRO });
    expect(events[0].payload.message).toMatch(/архив не записался/);
    expect(events[1].payload.file).toBe(RAW);
  });

  it('ошибка размера журнала - tick_error, остальные журналы идут', () => {
    const { state, config } = rotation({ sizes: { [RAW]: 500 } });
    config.journalRotation.sizeKb = (file) => {
      if (file === RETRO) throw new Error('нет доступа');
      return state.sizes[file] ?? 0;
    };
    const events = run(config);
    expect(kinds(events)).toEqual([TICK_KINDS.tickError, TICK_KINDS.pruneRun]);
    expect(events[0].payload).toMatchObject({ step: 'rotate_journals', file: RETRO });
    expect(events[1].payload.file).toBe(RAW);
  });

  it('ротация без переноса (changed false) событие не пишет', () => {
    const { config } = rotation({ rotate: () => ({ changed: false, moved: { count: 0 } }) });
    expect(run(config)).toEqual([]);
  });

  it('реальная ротация: записи переносятся целиком, свежие остаются в живом файле', () => {
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    copyScriptsFixture(dir, ['rotate-journal.mjs']);
    const entries = Array.from({ length: 6 }, (_, i) => `## Итерация ${i + 1} · k${i + 1}\nтекст ${i + 1}`);
    fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), ['# Журнал', '', ...entries, ''].join('\n'), 'utf8');
    fs.writeFileSync(
      path.join(dir, 'scripts', 'process-budget.json'),
      JSON.stringify({ journalKb: { [RETRO]: 0.05 }, journalKeepIterations: 2 }),
      'utf8',
    );

    const events = run({ journalRotation: { root: dir } });

    expect(kinds(events)).toEqual([TICK_KINDS.pruneRun]);
    expect(events[0].payload).toMatchObject({ file: RETRO, keep: 2, removedRows: 4 });
    const live = fs.readFileSync(path.join(dir, 'tasks', 'retro-log.md'), 'utf8');
    expect(live).toContain('## Итерация 5');
    expect(live).toContain('## Итерация 6');
    expect(live).not.toContain('## Итерация 4');
    const archives = fs.readdirSync(path.join(dir, 'tasks', 'archive'), { recursive: true })
      .map(String).filter((file) => file.endsWith('.md'));
    expect(archives).toHaveLength(1);
    const archived = fs.readFileSync(path.join(dir, 'tasks', 'archive', archives[0]), 'utf8');
    for (let i = 1; i <= 4; i += 1) {
      expect(archived).toContain(`## Итерация ${i} · k${i}`);
      expect(archived).toContain(`текст ${i}`);
    }
    expect(archived).not.toContain('## Итерация 5');
  });
});
