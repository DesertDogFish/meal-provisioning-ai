import { test } from 'vitest';
import assert from 'node:assert/strict';

import { composeMessage, dispatchDecision, leaseArgs } from './dispatch.mjs';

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
