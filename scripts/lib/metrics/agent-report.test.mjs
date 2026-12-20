// k5073: отчёт по агенту - активность из events/measurements на временной БД и CLI.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

import { openDatabase } from '../../../dsh-orchestrator/lib/store/db.mjs';
import { agentActivity } from '../../../dsh-orchestrator/lib/process/metrics/queries.mjs';

const AGENT = 'coder-2at';
const OTHER = 'coder-9';
const SINCE = '2026-12-01T00:00:00.000Z';
const UNTIL = '2026-12-31T23:59:59.999Z';
const NOW = '2026-12-18T12:00:00.000Z';
const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../dsh-orchestrator/lib/cli/agent-report.mjs');

const dirs = [];
const dbs = [];

/** Временная БД боевой схемой: функция принимает сырое соединение, поэтому тест кормит его сам. */
function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-report-'));
  dirs.push(dir);
  const file = path.join(dir, '.dsh', 'orchestrator.db');
  const db = openDatabase({ file });
  dbs.push(db);
  return { db, dir, file };
}

const addEvent = (db, { ts = NOW, kind = 'stage', agent = AGENT, actor = 'agent', arm = null } = {}) =>
  db.prepare(`INSERT INTO events (ts, kind, card_id, agent, model, actor, exp_id, arm, rules_version, payload_json)
    VALUES (?, ?, NULL, ?, NULL, ?, NULL, ?, 'rv-test', 'null')`).run(ts, kind, agent, actor, arm);

const addMeasure = (db, { agent = AGENT, startTs = NOW, finishTs = null } = {}) =>
  db.prepare('INSERT INTO measurements (card_id, agent, start_ts, finish_ts, stages_json) VALUES (NULL, ?, ?, ?, ?)')
    .run(agent, startTs, finishTs, '[]');

const window = (extra = {}) => ({ agentId: AGENT, since: SINCE, until: UNTIL, ...extra });

afterEach(() => {
  while (dbs.length) dbs.pop().close();
  while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true });
});

describe('agentActivity: активность одного агента', () => {
  it('события разных агентов не смешиваются: agent, иначе actor', () => {
    const { db } = makeDb();
    addEvent(db, { ts: '2026-12-18T10:00:00.000Z' });
    addEvent(db, { ts: '2026-12-18T11:00:00.000Z' });
    addEvent(db, { kind: 'ready_for_accept' });
    addEvent(db, { agent: OTHER });
    addEvent(db, { agent: null, actor: 'lead', kind: 'manual_move' });
    addEvent(db, { agent: null, actor: 'system', kind: 'ci_red' });

    const mine = agentActivity(db, window());
    expect(mine.events).toEqual([{ type: 'stage', count: 2 }, { type: 'ready_for_accept', count: 1 }]);
    expect(mine.errors).toEqual([]);
    expect(mine.lastAt).toBe(NOW);

    expect(agentActivity(db, window({ agentId: OTHER })).events).toEqual([{ type: 'stage', count: 1 }]);
    expect(agentActivity(db, window({ agentId: 'lead' })).events).toEqual([{ type: 'manual_move', count: 1 }]);
    const system = agentActivity(db, window({ agentId: 'system' }));
    expect(system.events).toEqual([{ type: 'ci_red', count: 1 }]);
    expect(system.errors).toEqual([{ type: 'ci_red', count: 1 }]);
  });

  it('arm учитывается: фильтр по руке события; у замеров колонки arm нет', () => {
    const { db } = makeDb();
    addEvent(db, { arm: 0 });
    addEvent(db, { arm: 0, ts: '2026-12-18T11:00:00.000Z' });
    addEvent(db, { arm: 1 });
    addEvent(db, { arm: null });
    addMeasure(db);

    expect(agentActivity(db, window()).events).toEqual([{ type: 'stage', count: 4 }]);
    expect(agentActivity(db, window({ arm: 0 })).events).toEqual([{ type: 'stage', count: 2 }]);
    const arm1 = agentActivity(db, window({ arm: 1 }));
    expect(arm1.events).toEqual([{ type: 'stage', count: 1 }]);
    expect(arm1.measures.count).toBe(1);
    expect(() => agentActivity(db, window({ arm: 2 }))).toThrow(RangeError);
  });

  it('период режет события, замеры и последнюю активность', () => {
    const { db } = makeDb();
    addEvent(db, { ts: '2026-12-01T10:00:00.000Z' });
    addEvent(db, { ts: '2026-12-10T10:00:00.000Z' });
    addEvent(db, { ts: '2026-12-18T10:00:00.000Z' });
    addMeasure(db, { startTs: '2026-12-01T09:00:00.000Z', finishTs: '2026-12-01T09:30:00.000Z' });
    addMeasure(db, { startTs: '2026-12-10T09:00:00.000Z', finishTs: '2026-12-10T09:20:00.000Z' });
    addMeasure(db, { startTs: '2026-12-18T09:00:00.000Z' });

    const result = agentActivity(db, {
      agentId: AGENT, since: '2026-12-05T00:00:00.000Z', until: '2026-12-15T00:00:00.000Z',
    });
    expect(result.events).toEqual([{ type: 'stage', count: 1 }]);
    expect(result.measures).toEqual({ count: 1, totalMin: 20 });
    expect(result.lastAt).toBe('2026-12-10T10:00:00.000Z');
  });

  it('открытый замер считается, но минут не даёт: финиш не известен', () => {
    const { db } = makeDb();
    addMeasure(db, { startTs: '2026-12-18T09:00:00.000Z', finishTs: null });
    const result = agentActivity(db, window());
    expect(result.measures).toEqual({ count: 1, totalMin: 0 });
    expect(result.lastAt).toBe('2026-12-18T09:00:00.000Z');
  });

  it('ошибки - виды-сбои из реестра, с числом по типу', () => {
    const { db } = makeDb();
    addEvent(db, { kind: 'provider_error' });
    addEvent(db, { kind: 'agent_fail' });
    addEvent(db, { kind: 'agent_fail', ts: '2026-12-18T11:00:00.000Z' });
    addEvent(db, { kind: 'stage' });
    const result = agentActivity(db, window());
    expect(result.errors).toEqual([{ type: 'agent_fail', count: 2 }, { type: 'provider_error', count: 1 }]);
    expect(result.events).toHaveLength(3);
  });

  it('пустой агент - честные нули и null; мусор на входе - ошибка', () => {
    const { db } = makeDb();
    expect(agentActivity(db, window({ agentId: 'nobody' }))).toEqual({
      events: [], measures: { count: 0, totalMin: 0 }, errors: [], lastAt: null,
    });
    expect(() => agentActivity(db, { agentId: '' })).toThrow(TypeError);
    expect(() => agentActivity(db, {})).toThrow(TypeError);
  });
});

describe('agent-report CLI', () => {
  const run = (args, cwd) => execFileSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });
  const runFail = (args, cwd) => {
    try {
      run(args, cwd);
      return null;
    } catch (error) {
      return { status: error.status, stderr: String(error.stderr) };
    }
  };
  const now = Date.now();
  const ago = (minutes) => new Date(now - minutes * 60000).toISOString();

  it('--json отдаёт активность машинночитаемо, --arm сужает события', () => {
    const { db, dir } = makeDb();
    addEvent(db, { ts: ago(120), arm: 0 });
    addEvent(db, { ts: ago(60), arm: 1 });
    addMeasure(db, { startTs: ago(180), finishTs: ago(150) });

    const all = JSON.parse(run(['--agent', AGENT, '--json'], dir));
    expect(all.agent).toBe(AGENT);
    expect(all.events).toEqual([{ type: 'stage', count: 2 }]);
    expect(all.measures).toEqual({ count: 1, totalMin: 30 });
    expect(all.lastAt).toBe(ago(60));

    const arm1 = JSON.parse(run(['--agent', AGENT, '--arm', '1', '--json'], dir));
    expect(arm1.events).toEqual([{ type: 'stage', count: 1 }]);
  });

  it('таблица по агенту и разбивка по типам', () => {
    const { db, dir } = makeDb();
    addEvent(db, { kind: 'ready_for_accept', ts: ago(10) });
    addEvent(db, { kind: 'provider_error', ts: ago(5) });
    const out = run(['--agent', AGENT, '--days', '7'], dir);
    expect(out).toContain('агент');
    expect(out).toContain('последняя активность');
    expect(out).toContain('разбивка по типам:');
    expect(out).toContain('ошибки:');
    expect(out).toContain('provider_error');
  });

  it('пусто - «нет данных», а не нулевая строка', () => {
    const { dir } = makeDb();
    expect(run(['--agent', 'nobody', '--days', '7'], dir)).toContain('нет данных');
  });

  it('нет БД - тоже честное «нет данных»', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-report-empty-'));
    dirs.push(dir);
    const out = run(['--agent', AGENT], dir);
    expect(out).toContain('нет данных');
    expect(out).toContain('не найдена');
  });

  it('неверные аргументы - exit 2 с подсказкой', () => {
    const { dir } = makeDb();
    const noAgent = runFail(['--days', '7'], dir);
    expect(noAgent?.status).toBe(2);
    expect(noAgent?.stderr).toContain('--agent');
    const badDays = runFail(['--agent', AGENT, '--days', '0'], dir);
    expect(badDays?.status).toBe(2);
    expect(badDays?.stderr).toContain('--days');
  });
});
