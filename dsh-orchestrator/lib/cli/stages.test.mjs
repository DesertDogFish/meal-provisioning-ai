// k6010: CLI stages backfill - разбор аргументов и коды выхода.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import { tempDir } from '../../testlib/temp.mjs';
import { openStore } from '../store/index.mjs';
import { main, parseArgs } from './stages.mjs';

const CARD = 'k7001';
const T0 = '2026-12-20T01:02:00.000Z';
const T0MS = Date.parse(T0);
const at = (sec) => new Date(T0MS + sec * 1000).toISOString();
const line = (value) => JSON.stringify(value);

/** Временный store с карточкой и одним закрытым замером без этапов. */
function makeStoreFile() {
  const file = path.join(tempDir('stages-cli-store-'), 'orchestrator.db');
  const store = openStore({ file });
  store.columns.save({ id: 'in_progress', title: 'In Progress', position: 1 });
  store.cards.create({ id: CARD, columnId: 'in_progress', title: 'Backfill', complexity: 2, estimateMin: 10 });
  store.measurements.add({ cardId: CARD, agent: 'coder-a', startTs: T0, finishTs: at(120), estimateMin: 10, complexity: 2 });
  store.close();
  return file;
}

/** Корень сессий: родитель с каталогом child-a -> coder-a и дочерняя сессия с событиями. */
function makeSessions() {
  const root = tempDir('stages-cli-sessions-');
  const parentDir = path.join(root, '--workspace--', 'parent');
  fs.mkdirSync(parentDir, { recursive: true });
  fs.writeFileSync(path.join(parentDir, 'session.v4.jsonl'), [
    line({ type: 'session', version: 4, id: 'parent', createdAt: T0MS }),
    line({ type: 'subagent/catalog', seq: 1, time: T0MS, data: { version: 3, childId: 'child-a', childCreatedAt: T0MS, mode: 'continuable', label: 'x', name: 'coder-a' } }),
  ].join('\n') + '\n', 'utf8');
  const childDir = path.join(root, '--workspace--', 'child-a');
  fs.mkdirSync(childDir, { recursive: true });
  fs.writeFileSync(path.join(childDir, 'session.v4.jsonl'), [
    line({ type: 'session', version: 4, id: 'child-a', createdAt: T0MS, origin: 'subagent', parentSession: 'session-parent' }),
    line({ type: 'step/start', seq: 1, time: T0MS, data: { turn: 1, step: 1 } }),
    line({ type: 'tool/ptc-dispatch-start', seq: 2, time: T0MS + 10000, data: { subCallId: 'c1', name: 'read', arguments: {} } }),
    line({ type: 'tool/ptc-dispatch', seq: 3, time: T0MS + 70000, data: { subCallId: 'c1', name: 'read', arguments: {}, content: [] } }),
    line({ type: 'step/end', seq: 4, time: T0MS + 70000, data: { turn: 1, step: 1 } }),
  ].join('\n') + '\n', 'utf8');
  return root;
}

const capture = () => {
  const out = { text: '', write(chunk) { this.text += String(chunk); } };
  return { out, stdout: out, stderr: out };
};

describe('stages CLI', () => {
  it('parseArgs: значения, повторы корней и сессий, ошибки', () => {
    const options = parseArgs(['backfill', '--card', 'k1', '--dry-run', '--sessions-root', 'a', '--sessions-root', 'b', '--session', 's1', '--json']);
    assert.equal(options.card, 'k1');
    assert.equal(options.dryRun, true);
    assert.equal(options.json, true);
    assert.deepEqual(options.sessionsRoots, ['a', 'b']);
    assert.deepEqual(options.sessions, ['s1']);
    assert.throws(() => parseArgs(['backfill', '--card']), /нужно значение/);
    assert.throws(() => parseArgs(['backfill', '--card', 'not-a-card']), /k6010/);
    assert.throws(() => parseArgs(['backfill', '--nope']), /неизвестный аргумент/);
    assert.equal(parseArgs(['--help']).help, true, 'stages --help без подкоманды - справка, а не ошибка');
  });

  it('bin CLI направляет stages в модуль команды', () => {
    const bin = path.resolve(import.meta.dirname, '..', '..', 'bin', 'cli.mjs');
    const result = spawnSync(process.execPath, [bin, 'stages', '--help'], { encoding: 'utf8' });
    assert.equal(result.status, 0);
    assert.match(result.stdout, /stages backfill/);
  });

  it('backfill пишет этапы и печатает отчёт', async () => {
    const file = makeStoreFile();
    const root = makeSessions();
    const io = capture();
    const code = await main(['backfill', '--card', CARD, '--store', file, '--sessions-root', root], io);
    assert.equal(code, 0);
    assert.match(io.out.text, /study 1\.2/);
    assert.match(io.out.text, /записано/);
    const store = openStore({ file });
    try {
      assert.deepEqual(store.measurements.list({ cardId: CARD })[0].stages, [{ name: 'study', sec: 70 }]);
    } finally { store.close(); }
  });

  it('dry-run не пишет store', async () => {
    const file = makeStoreFile();
    const root = makeSessions();
    const io = capture();
    const code = await main(['backfill', '--card', CARD, '--store', file, '--sessions-root', root, '--dry-run'], io);
    assert.equal(code, 0);
    assert.match(io.out.text, /dry-run/);
    const store = openStore({ file });
    try {
      assert.deepEqual(store.measurements.list({ cardId: CARD })[0].stages, []);
    } finally { store.close(); }
  });

  it('нет store - код 1; нет карточки - код 2', async () => {
    const io = capture();
    assert.equal(await main(['backfill', '--card', CARD, '--store', path.join(tempDir('stages-cli-missing-'), 'none.db')], io), 1);
    assert.match(io.out.text, /store не найден/);
    const io2 = capture();
    assert.equal(await main(['backfill'], io2), 2);
    assert.match(io2.out.text, /--card/);
  });
});