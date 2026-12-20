// k5866: guard принимает хуки, поставленные плагином (hook_install), и не красит их как чужие.
// k5984: легаси-генератор хуков scripts/install-hooks.mjs удалён - источник хуков только плагин.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { HOOK_NAMES, hookBody as pluginHookBody } from '../../tools/hooks.mjs';
import { hookBodyProblem } from './hooks.mjs';
import { needsProductChecks } from './push-scope.mjs';

describe('hookBodyProblem: хук от hook_install', () => {
  it('тело от hook_install плагина проходит для каждого хука', () => {
    for (const name of HOOK_NAMES) {
      assert.equal(hookBodyProblem(name, pluginHookBody(name)), null, name);
    }
  });

  it('чужое тело без маркера плагина - проблема', () => {
    const bodies = ['', '#!/bin/sh\necho hi\n', null, '#!/bin/sh\nnode scripts/guard.mjs --strict --pre-commit\n'];
    for (const body of bodies) {
      assert.match(hookBodyProblem('pre-commit', body), /не от плагина/);
    }
  });

  it('хук плагина, зовущий не тот хук, - проблема', () => {
    assert.match(hookBodyProblem('pre-commit', pluginHookBody('commit-msg')), /не зовёт CLI/);
  });
});

describe('k5905: процессные пути не требуют продуктовых проверок', () => {
  // k5980: продуктовые префиксы - настройка проекта; в тесте они заданы явно, без store.
  const SOURCE_PREFIXES = ['src/', 'backend/', 'e2e/'];

  it('бандл, доска, доки, скиллы и скрипты - процесс', () => {
    const paths = ['dsh-orchestrator/lib/x.mjs', 'tasks/a.md', 'docs/b.md', 'skills/c.md', 'scripts/d.mjs'];
    assert.equal(needsProductChecks(paths, { sourcePrefixes: SOURCE_PREFIXES }), false);
  });

  it('продуктовые пути - проверки нужны', () => {
    for (const file of ['src/app.ts', 'backend/App.java', 'e2e/spec.ts']) {
      assert.equal(needsProductChecks([file], { sourcePrefixes: SOURCE_PREFIXES }), true, file);
    }
  });

  it('пустой список префиксов - продуктовых путей нет: проверки не нужны', () => {
    assert.equal(needsProductChecks(['src/app.ts', 'backend/App.java'], { sourcePrefixes: [] }), false);
  });

  it('диапазон не определился - проверки как раньше', () => {
    assert.equal(needsProductChecks([], { known: false, sourcePrefixes: SOURCE_PREFIXES }), true);
  });
});
