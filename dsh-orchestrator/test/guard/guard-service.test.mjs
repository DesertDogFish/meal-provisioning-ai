import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createGuardService, guardFingerprint, verdictDigest } from '../../lib/services/guard.mjs';

let dir = null;
afterEach(() => {
  if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

function project() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-service-'));
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), 'one\n');
  return dir;
}

describe('guard-сервис тика', () => {
  it('два тика на неизменном дереве - одно gate_run; изменение файла - новое', () => {
    const root = project();
    const events = [];
    const emit = (event) => events.push(event);
    const run = ({ root: r }) => {
      const rule = fs.readFileSync(path.join(r, 'tasks', 'retro-log.md'), 'utf8').trim();
      return { problems: rule === 'one' ? [{ rule: 'доска' }] : [{ rule: 'итерации' }], ok: [], counts: { byRule: { [rule]: 1 } } };
    };
    const service = createGuardService({ run, maxAgeMs: 60000 });
    service.check({ root, emit });
    service.check({ root, emit });
    assert.equal(events.length, 1);
    assert.equal(events[0].kind, 'gate_run');
    assert.equal(events[0].payload.name, 'guard');
    assert.equal(events[0].payload.ok, false);

    const file = path.join(root, 'tasks', 'retro-log.md');
    fs.writeFileSync(file, 'two\n');
    const future = new Date(Date.now() + 5000);
    fs.utimesSync(file, future, future);
    service.check({ root, emit });
    assert.equal(events.length, 2);
    assert.deepEqual(events[1].payload.numbers.byRule, { two: 1 });
  });

  it('тот же вердикт после изменения - пересчёт без второго события', () => {
    const root = project();
    const events = [];
    const service = createGuardService({ run: () => ({ problems: [{ rule: 'доска' }], ok: [], counts: { byRule: { доска: 1 } } }), maxAgeMs: 60000 });
    service.check({ root, emit: (e) => events.push(e) });
    const file = path.join(root, 'tasks', 'retro-log.md');
    const future = new Date(Date.now() + 5000);
    fs.utimesSync(file, future, future);
    service.check({ root, emit: (e) => events.push(e) });
    assert.equal(events.length, 1);
  });

  it('отпечаток зависит от содержимого каталога и HEAD', () => {
    const root = project();
    const first = guardFingerprint(root, { head: () => 'abc' });
    const second = guardFingerprint(root, { head: () => 'abc' });
    assert.equal(first, second);
    assert.notEqual(first, guardFingerprint(root, { head: () => 'def' }));
    fs.writeFileSync(path.join(root, 'tasks', 'metrics-log.md'), 'x');
    assert.notEqual(first, guardFingerprint(root, { head: () => 'abc' }));
  });

  it('digest не зависит от порядка проблем', () => {
    assert.equal(verdictDigest([{ rule: 'a' }, { rule: 'b' }]), verdictDigest([{ rule: 'b' }, { rule: 'a' }]));
  });
});
