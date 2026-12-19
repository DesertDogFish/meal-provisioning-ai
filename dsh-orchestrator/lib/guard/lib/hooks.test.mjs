// k5866: guard принимает хуки, поставленные плагином (hook_install), и не красит их как чужие.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { HOOK_NAMES, hookBody as pluginHookBody } from '../../tools/hooks.mjs';
import { commitMsgHookBody, hookBody, hookBodyProblem, prePushHookBody } from './hooks.mjs';

describe('hookBodyProblem: хук от генератора', () => {
  it('тело от hook_install плагина проходит для каждого хука', () => {
    for (const name of HOOK_NAMES) {
      assert.equal(hookBodyProblem(name, pluginHookBody(name)), null, name);
    }
  });

  it('старые хуки от install-hooks.mjs пока принимаются', () => {
    assert.equal(hookBodyProblem('pre-commit', hookBody()), null);
    assert.equal(hookBodyProblem('commit-msg', commitMsgHookBody()), null);
    assert.equal(hookBodyProblem('pre-push', prePushHookBody()), null);
  });

  it('чужое тело без маркеров - по-прежнему проблема', () => {
    for (const body of ['', '#!/bin/sh\necho hi\n', null]) {
      assert.match(hookBodyProblem('pre-commit', body), /не установлен или не от генератора/);
    }
  });

  it('старый pre-commit без --pre-commit - проблема (k4612)', () => {
    const body = hookBody().replace('--strict --pre-commit', '--strict');
    assert.match(hookBodyProblem('pre-commit', body), /--pre-commit/);
  });

  it('хук плагина, зовущий не тот хук, - проблема', () => {
    assert.match(hookBodyProblem('pre-commit', pluginHookBody('commit-msg')), /не зовёт CLI/);
  });
});
