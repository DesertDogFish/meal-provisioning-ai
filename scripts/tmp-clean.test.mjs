// k4670: гигиена tmp - TTL, живой dispatch/замер/lease, dry-run.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { TTL_HOURS, cleanTmp, liveAgents, tmpHygiene } from '../dsh-orchestrator/lib/guard/lib/tmp-clean.mjs';

const HOUR = 3600 * 1000;
let dir;

/** Файл с заданным возрастом (mtime) - TTL проверяется по mtime, а не по содержимому. */
function put(rel, { text = 'x', ageHours = 0 } = {}) {
  const p = path.join(dir, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
  const t = new Date(Date.now() - ageHours * HOUR);
  fs.utimesSync(p, t, t);
  return p;
}
const names = (list) => list.map((x) => path.basename(x.file)).sort();

const openStart = (agent, extra = {}) => ({
  kind: 'start', ts: new Date().toISOString(), agent, card: 'k1', model: 'm/a', brief: `tmp/brief-${agent}.md`, ...extra,
});

beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmp-clean-')); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe('tmp-clean: TTL и живое', () => {
  it('старое удаляется, свежее остаётся (включая вложенные каталоги)', () => {
    put('old.log', { ageHours: 30 });
    put('nested/deep/old.txt', { ageHours: 48 });
    put('fresh.md', { ageHours: 1 });
    const r = cleanTmp({ dir, hours: TTL_HOURS });
    expect(names(r.removed)).toEqual(['old.log', 'old.txt']);
    expect(fs.existsSync(path.join(dir, 'fresh.md'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'old.log'))).toBe(false);
    expect(r.kept.map((k) => k.file)).toContain('fresh.md');
  });

  it('живой замер, dispatch и зарезервированное не трогаются; мёртвый dispatch удаляется', () => {
    const records = [openStart('coder-1')];
    put('dispatch-coder-1.json', { ageHours: 30, text: JSON.stringify({ agent: 'coder-1', at: new Date().toISOString(), brief: 'tmp/brief-coder-1.md', task: 'tmp/task-coder-1.md' }) });
    put('brief-coder-1.md', { ageHours: 30 });
    put('task-coder-1.md', { ageHours: 30 });
    put('custom-brief.md', { ageHours: 30 });
    put('dispatch-coder-dead.json', { ageHours: 30, text: JSON.stringify({ agent: 'coder-dead', at: new Date(Date.now() - 5 * HOUR).toISOString() }) });
    put('stand-lock.json', { ageHours: 100 });
    put('flow/k1.json', { ageHours: 100 });
    put('junk.log', { ageHours: 30 });
    // ссылка из dispatch живого агента: файл защищён, даже если имя не по шаблону агента
    const dispatch = JSON.parse(fs.readFileSync(path.join(dir, 'dispatch-coder-1.json'), 'utf8'));
    dispatch.brief = 'tmp/custom-brief.md';
    fs.writeFileSync(path.join(dir, 'dispatch-coder-1.json'), JSON.stringify(dispatch));
    const r = cleanTmp({ dir, records });
    expect(names(r.removed)).toEqual(['dispatch-coder-dead.json', 'junk.log']);
    for (const kept of ['dispatch-coder-1.json', 'brief-coder-1.md', 'task-coder-1.md', 'custom-brief.md', 'stand-lock.json', path.join('flow', 'k1.json')]) {
      expect(fs.existsSync(path.join(dir, kept)), kept).toBe(true);
    }
  });

  it('dry-run ничего не удаляет, но показывает план', () => {
    put('old.log', { ageHours: 30 });
    const r = cleanTmp({ dir, dryRun: true });
    expect(names(r.removed)).toEqual(['old.log']);
    expect(fs.existsSync(path.join(dir, 'old.log'))).toBe(true);
  });

  it('--all игнорирует TTL, но живое всё равно оставляет', () => {
    const records = [openStart('coder-1')];
    put('fresh.md', { ageHours: 1 });
    put('dispatch-coder-1.json', { ageHours: 1, text: JSON.stringify({ agent: 'coder-1', at: new Date().toISOString() }) });
    const r = cleanTmp({ dir, all: true, records });
    expect(names(r.removed)).toEqual(['fresh.md']);
    expect(fs.existsSync(path.join(dir, 'dispatch-coder-1.json'))).toBe(true);
  });

  it('живой lease тоже защищает агента, протухший - нет', () => {
    const live = [{ owner: 'coder-2', worktree: 'D:/wt/coder-2', heartbeat: new Date().toISOString() }];
    const stale = [{ owner: 'coder-3', worktree: 'D:/wt/coder-3', heartbeat: new Date(Date.now() - 2 * HOUR).toISOString() }];
    expect([...liveAgents({ leases: live, dispatchDir: dir })]).toContain('coder-2');
    expect([...liveAgents({ leases: stale, dispatchDir: dir })]).not.toContain('coder-3');
  });

  it('tmpHygiene: молчит на чистом, предупреждает о старом и о размере сверх порога', () => {
    put('fresh.md', { ageHours: 1 });
    expect(tmpHygiene({ dir, maxMb: 100 }).note).toBeNull();
    put('old.log', { ageHours: 30 });
    expect(tmpHygiene({ dir, maxMb: 100 }).note).toMatch(/старше 24 ч/);
    put('big.bin', { text: 'x'.repeat(2 * 1024 * 1024), ageHours: 1 });
    expect(tmpHygiene({ dir, maxMb: 1 }).note).toMatch(/МБ >/);
  });
});
