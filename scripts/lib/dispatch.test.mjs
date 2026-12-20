import { test } from 'vitest';
import assert from 'node:assert/strict';

import { composeMessage, dispatchDecision, leaseArgs, timerStartArgs, timerStartNeeded } from '../../dsh-orchestrator/lib/process/dispatch.mjs';

test('красный: spawn-guard не пропустил - отправка запрещена', () => {
  const d = dispatchDecision({ guardCode: 1, guardOut: '✗ нет брифа', card: 'k1', agent: 'coder-x' });
  assert.equal(d.allowed, false);
  assert.match(d.reason, /не отправлено/);
  assert.match(d.reason, /coder-x/);
});

test('зелёный: spawn-guard пропустил - можно', () => {
  assert.deepEqual(dispatchDecision({ guardCode: 0, card: 'k1', agent: 'coder-x' }), { allowed: true, reason: '' });
});

test('сообщение = инжект + задание', () => {
  assert.equal(composeMessage({ inject: 'Гипотеза цикла: H1', task: 'Сделай X' }), 'Гипотеза цикла: H1\n\nСделай X');
});

test('пустые части не оставляют лишних строк', () => {
  assert.equal(composeMessage({ inject: '', task: 'Сделай X' }), 'Сделай X');
});

test('k4553: lease берёт сам dispatch, карточка передаётся и для lite', () => {
  assert.deepEqual(
    leaseArgs({ worktree: 'D:/wt/x', agent: 'coder-3', card: 'k4553' }),
    ['scripts/worktree-lease.mjs', 'acquire', '--worktree', 'D:/wt/x', '--owner', 'coder-3', '--card', 'k4553'],
  );
  assert.equal(leaseArgs({ worktree: '', agent: 'coder-3', card: 'k4553' }), null);
  assert.deepEqual(
    leaseArgs({ worktree: 'D:/wt/x', agent: 'coder-3', forceReason: 'владелец разрешил' }).slice(-2),
    ['--force-reason', 'владелец разрешил'],
  );
});

const start = (agent, card) => ({ kind: 'start', ts: new Date().toISOString(), agent, card });

test('k4579: замер нужен, если у агента нет открытого старта', () => {
  assert.equal(timerStartNeeded({ records: [], agent: 'coder-x', card: 'k1' }), true);
});

test('k4579: открытый замер по той же карточке - старт не нужен', () => {
  assert.equal(timerStartNeeded({ records: [start('coder-x', 'k1')], agent: 'coder-x', card: 'k1' }), false);
});

test('k4579: открытый замер по другой карточке - старт нужен', () => {
  assert.equal(timerStartNeeded({ records: [start('coder-x', 'k0')], agent: 'coder-x', card: 'k1' }), true);
});

test('k4579: без агента или карточки авто-старт не применяется', () => {
  assert.equal(timerStartNeeded({ records: [], agent: '', card: 'k1' }), false);
  assert.equal(timerStartNeeded({ records: [], agent: 'coder-x', card: '' }), false);
});

test('k4579: аргументы старта несут агента, карточку, модель и бриф', () => {
  assert.deepEqual(
    timerStartArgs({ agent: 'coder-x', card: 'k1', model: 'm/1', brief: 'tmp/brief-coder-x.md', role: 'coder', worktree: 'D:/wt/x', branch: 'coder-2' }),
    ['scripts/agent-timer.mjs', 'start', '--agent', 'coder-x', '--card', 'k1', '--role', 'coder', '--model', 'm/1', '--brief', 'tmp/brief-coder-x.md', '--worktree', 'D:/wt/x', '--branch', 'coder-2'],
  );
});
