// k5969: ролевое ремесло бандла - у каждой роли свой блок, проектные скилы доступны.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CRAFT_ROLES, PROJECT_SKILLS_LINE, ROLE_CRAFT, craftRoleOf, renderRoleCraftBlock,
  renderRoleCraftLines, roleCraft, roleCraftProblems,
} from './role-craft.mjs';
import { processStepsInBrief } from './coder-brief.mjs';

describe('craftRoleOf', () => {
  it('точные роли и префиксы агентов: coder-2s, review-1, test-3', () => {
    assert.equal(craftRoleOf('coder'), 'coder');
    assert.equal(craftRoleOf('coder-2s'), 'coder');
    assert.equal(craftRoleOf('reviewer'), 'reviewer');
    assert.equal(craftRoleOf('review-1'), 'reviewer');
    assert.equal(craftRoleOf('tester'), 'tester');
    assert.equal(craftRoleOf('test-3'), 'tester');
    assert.equal(craftRoleOf(' Coder '), 'coder');
  });

  it('незнакомое и пустое - без ремесла, а не чужой блок', () => {
    for (const value of ['', null, undefined, 'probe', 'subagent', 'orchestrator']) {
      assert.equal(craftRoleOf(value), '', String(value));
    }
  });
});

describe('ролевые блоки', () => {
  it('у каждой роли свой заголовок и свой текст', () => {
    const blocks = CRAFT_ROLES.map((role) => renderRoleCraftBlock(role));
    assert.equal(new Set(blocks).size, CRAFT_ROLES.length);
    for (const role of CRAFT_ROLES) {
      const text = renderRoleCraftBlock(role);
      assert.match(text, new RegExp('^## Ремесло: ' + ROLE_CRAFT[role].title + '$', 'm'));
      assert.ok(text.includes(PROJECT_SKILLS_LINE), role);
      assert.ok(ROLE_CRAFT[role].lines.length >= 4 && ROLE_CRAFT[role].lines.length <= 8, role + ': компактный блок');
    }
  });

  it('ремесло не несёт процессной обвязки (коммит/мерж/guard/журналы/доска)', () => {
    for (const role of CRAFT_ROLES) {
      assert.deepEqual(processStepsInBrief(renderRoleCraftBlock(role)), [], role);
    }
  });

  it('домен остаётся у проекта: блок ссылается на проектные скилы, а не пересказывает их', () => {
    for (const role of CRAFT_ROLES) {
      const text = renderRoleCraftBlock(role);
      assert.match(text, /проектные скилы skills\/\*\.md/i, role);
      // бандл не изобретает доменные правила продукта за проект
      assert.doesNotMatch(text, /\b(?:поход|каталог|ингредиент|цен\w*)/i, role);
    }
  });

  it('незнакомая роль - пустые строки, а не общий блок', () => {
    assert.deepEqual(renderRoleCraftLines('probe'), []);
    assert.equal(renderRoleCraftBlock('probe'), '');
    assert.equal(roleCraft('probe'), null);
    assert.equal(roleCraft('tester').title, 'тестер');
  });
});

describe('roleCraftProblems', () => {
  it('полный блок роли проходит', () => {
    assert.deepEqual(roleCraftProblems('coder', renderRoleCraftBlock('coder')), []);
  });

  it('перечисляет отсутствие блока и ссылки на проектные скилы', () => {
    const problems = roleCraftProblems('reviewer', '## Задание\nпросто текст');
    assert.ok(problems.some((p) => /Ремесло: ревьюер/.test(p)));
    assert.ok(problems.some((p) => /проектные скилы/.test(p)));
  });

  it('чужой ролевой блок не засчитывается', () => {
    const problems = roleCraftProblems('tester', renderRoleCraftBlock('coder'));
    assert.ok(problems.some((p) => /Ремесло: тестер/.test(p)));
  });

  it('неизвестная роль - честная проблема, а не молчание', () => {
    const problems = roleCraftProblems('probe', '');
    assert.equal(problems.length, 1);
    assert.match(problems[0], /нет ролевого блока/);
  });
});
