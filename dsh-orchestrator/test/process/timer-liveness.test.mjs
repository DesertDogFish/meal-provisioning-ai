// k4086: замер работающего агента не мёртвый старт, даже без stage-записей.
// Дерево агентов скриптам недоступно, поэтому живость доказывается файлом dispatch-<агент>.json.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { expect } from '../../testlib/expect.mjs';
import { dispatchedAgents } from '../../lib/guard/lib/metrics-raw.mjs';
import { openTimerSummary } from '../../lib/guard/rules/timer-journal.mjs';

let tmp = null;
beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dispatch-')); });
afterEach(() => { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); tmp = null; });

const start = { kind: 'start', agent: 'coder-1', card: 'k1', ts: '2026-12-15T22:00:00Z' };
const now = Date.parse('2026-12-15T22:40:00Z');

function dispatch(agent, at, card = 'k1') {
  fs.writeFileSync(path.join(tmp, 'dispatch-' + agent + '.json'), JSON.stringify({ agent, card, at }));
}

describe('k4086 живость замеров', () => {
  it('без движения журнала замер мёртв', () => {
    const s = openTimerSummary([start], { staleMin: 15, now });
    expect(s.stale).toBe(1);
    expect(s.live).toBe(0);
  });

  it('dispatch без finish делает замер живым', () => {
    dispatch('coder-1', '2026-12-15T22:05:00Z');
    const records = [start];
    const active = dispatchedAgents(records, { tmpDir: tmp, now });
    expect([...active]).toEqual(['coder-1']);
    const s = openTimerSummary(records, { staleMin: 15, now, activeAgents: active });
    expect(s.live).toBe(1);
    expect(s.stale).toBe(0);
  });

  it('k5930: агент с замером на паузе - не мёртвый старт', () => {
    const s = openTimerSummary([start], { staleMin: 15, now, pausedAgents: new Set(['coder-1']) });
    expect(s.stale).toBe(0);
    expect(s.paused).toBe(1);
    expect(s.pausedByCard).toEqual({ k1: 1 });
    expect(s.staleByCard).toEqual({});
  });

  it('finish после dispatch снимает активность, а старый dispatch не считается', () => {
    dispatch('coder-1', '2026-12-15T22:05:00Z');
    const finished = [start, { kind: 'finish', agent: 'coder-1', card: 'k1', ts: '2026-12-15T22:10:00Z' }];
    expect(dispatchedAgents(finished, { tmpDir: tmp, now }).size).toBe(0);
    dispatch('coder-2', '2026-12-15T10:00:00Z');
    const active = dispatchedAgents([start], { tmpDir: tmp, now, maxAgeMin: 60 });
    expect([...active]).toEqual(['coder-1']); // coder-2 старше порога - живость не доказывает
  });
});
