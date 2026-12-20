// k5890: живой субагент сессии DSH не считается мёртвым стартом в drift/guard.
// Снимок .dsh/agents-live.json пишет плагин; для агентов вне снимка остаётся порог давности.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { expect } from '../../testlib/expect.mjs';
import {
  LIVE_AGENTS_MAX_AGE_MIN,
  readLiveAgentsSnapshot,
  writeLiveAgentsSnapshot,
} from '../../lib/live-agents-snapshot.mjs';
import { openTimerSummary } from '../../lib/guard/rules/timer-journal.mjs';
import { buildDriftReport } from '../../lib/guard/lib/drift.mjs';
import { withProjectRoot } from '../../lib/guard/context.mjs';
import { openStore } from '../../lib/store/index.mjs';

let dir = null;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drift-live-')); });
afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = null; });

const NOW = Date.parse('2026-12-19T12:20:00Z');
const ago = (min) => new Date(NOW - min * 60000).toISOString();

describe('k5890 снимок живых субагентов сессии', () => {
  it('читает только running из свежего снимка; битый/устаревший снимок живость не доказывает', () => {
    writeLiveAgentsSnapshot({
      root: dir,
      now: NOW,
      rows: [
        { name: 'coder-1s', status: 'running' },
        { name: 'coder-2s', status: 'inactive' },
      ],
    });
    const live = readLiveAgentsSnapshot({ root: dir, now: NOW });
    expect([...live]).toEqual(['coder-1s']);
    expect(readLiveAgentsSnapshot({ root: dir, now: NOW + (LIVE_AGENTS_MAX_AGE_MIN + 1) * 60000 }).size).toBe(0);

    fs.writeFileSync(path.join(dir, '.dsh', 'agents-live.json'), '{bad', 'utf8');
    expect(readLiveAgentsSnapshot({ root: dir, now: NOW }).size).toBe(0);
  });

  it('старт живого агента не stale, отсутствующий в снимке и без движения - stale', () => {
    const records = [
      { kind: 'start', agent: 'coder-1s', card: 'k1', ts: ago(40) },
      { kind: 'start', agent: 'coder-2s', card: 'k2', ts: ago(40) },
      { kind: 'start', card: 'k3', ts: ago(1) },
    ];
    const live = new Set(['coder-1s']);

    const dead = openTimerSummary(records, { staleMin: 15, now: NOW, activeAgents: live });
    expect(dead.live).toBe(1);
    expect(dead.stale).toBe(2);
    expect(dead.liveByCard).toEqual({ k1: 1 });
    expect(dead.staleByCard).toEqual({ k2: 1, k3: 1 });
  });

  it('drift учитывает running-субагента из снимка и не красит его старт мёртвым', () => {
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '', 'utf8');
    const raw = [
      { kind: 'start', agent: 'coder-1s', card: 'k1', ts: ago(40) },
      { kind: 'start', agent: 'coder-gone', card: 'k2', ts: ago(40) },
      { kind: 'start', card: 'k3', ts: ago(1) },
    ];
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), raw.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
    writeLiveAgentsSnapshot({
      root: dir,
      rows: [{ name: 'coder-1s', status: 'running' }, { name: 'coder-gone', status: 'inactive' }],
    });

    const report = withProjectRoot(dir, () => buildDriftReport({ boardFile: path.join(dir, '.dsh-kanban.json') }));
    expect(report.metrics.openLive).toBe(1);
    expect(report.metrics.openStale).toBe(2);
    expect(report.metrics.liveByCard).toEqual({ k1: 1 });
    expect(report.metrics.staleByCard).toEqual({ k2: 1, k3: 1 });
  });

  it('k5930: замер на паузе в store - не мёртвый старт в drift', () => {
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '', 'utf8');
    const raw = [{ kind: 'start', agent: 'coder-p', card: 'k9', ts: ago(40) }];
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), raw.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
    fs.mkdirSync(path.join(dir, '.dsh'), { recursive: true });
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      const measurement = store.measurements.add({ cardId: null, agent: 'coder-p', startTs: ago(40) });
      store.measurements.closeSegment(measurement.id, ago(20));
    } finally {
      store.close();
    }
    const report = withProjectRoot(dir, () => buildDriftReport({ boardFile: path.join(dir, '.dsh-kanban.json') }));
    expect(report.metrics.openPaused).toBe(1);
    expect(report.metrics.openStale).toBe(0);
    expect(report.metrics.pausedByCard).toEqual({ k9: 1 });
  });
});
