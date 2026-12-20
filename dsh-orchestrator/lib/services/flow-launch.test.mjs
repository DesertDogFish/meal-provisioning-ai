// k5904: сервис запуска потока - бриф из store (Соул/вставки/инжект), worktree+lease, снос при Done.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { createWorktreeTools } from '../tools/worktree.mjs';
import { tempDir } from '../../testlib/temp.mjs';
import { copyBaseRepo, commitRepo } from '../../testlib/repo-fixture.mjs';
import { resolveLeaseFile } from './handover.mjs';
import { normalizeWorktree, readLeases } from '../worktree-lease.mjs';
import { buildFlowLaunch, cleanupCardWorktrees, modelAgentOptions } from './flow-launch.mjs';
import { briefSize, cardBriefDigest, coderBriefProblems, processStepsInBrief } from '../process/coder-brief.mjs';
import { roleCraftProblems } from '../process/role-craft.mjs';

const CARD = 'k6904';
const MODEL = 'test/subq';
const COLUMNS = ['todo', 'in_progress', 'review', 'done'].map((id, position) => ({ id, title: id, position }));

let store;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  for (const column of COLUMNS) store.columns.save(column);
  store.cards.create({
    id: CARD, columnId: 'todo', type: 'feat', title: 'Запуск потока k6904',
    note: 'Задача: tasks/k6904.md\nСделай шаг запуска потока: STORE-NOTE-MARKER',
    tags: ['process'], complexity: 3, estimateMin: 120,
  });
  store.settings.set('role.soul.coder', 'СОУЛ-МАРКЕР k6904: работай по карточке.');
  store.settings.set('role.insertions.coder', [
    { author: 'lead', text: 'ВСТАВКА-МАРКЕР k6904', ts: '2026-12-19T10:00:00.000Z' },
  ]);
  store.injects.add({
    id: 'inj-6904', text: 'ИНЖЕКТ-МАРКЕР k6904: проверь срез.',
    condition: { role: 'coder', type: 'feat' }, status: 'active', evidence: 'n=5', score: 2,
  });
  store.injects.add({
    id: 'inj-foreign', text: 'ЧУЖОЙ-МАРКЕР: только ревьюеру.',
    condition: { role: 'reviewer' }, status: 'active', evidence: 'n=5', score: 2,
  });
});

afterEach(() => {
  store?.close();
  store = null;
});

function makeRepo(tag) {
  const base = tempDir(tag + '-');
  const repo = path.join(base, 'repo');
  copyBaseRepo(repo, 'flow-launch-base', (tpl) => {
    fs.writeFileSync(path.join(tpl, 'app.js'), 'export const a = 1;\n', 'utf8');
  });
  commitRepo(repo, 'base');
  return { base, repo };
}

describe('buildFlowLaunch', () => {
  it('бриф содержит note, Соул, вставки и активный инжект по условию; чужое не попадает', () => {
    const launch = buildFlowLaunch({
      store, cardId: CARD, role: 'coder', agent: 'coder-1s', model: MODEL,
      worktree: 'D:/wt/coder-1s', pendingAck: ['c-pending'], now: new Date('2026-12-19T10:00:00.000Z'),
    });

    assert.match(launch.brief, /Запуск потока k6904/);
    assert.match(launch.brief, /STORE-NOTE-MARKER/);
    assert.match(launch.brief, /СОУЛ-МАРКЕР k6904/);
    assert.match(launch.brief, /ВСТАВКА-МАРКЕР k6904/);
    assert.match(launch.brief, /\[inj-6904\] ИНЖЕКТ-МАРКЕР k6904/);
    assert.doesNotMatch(launch.brief, /ЧУЖОЙ-МАРКЕР/);
    assert.deepEqual(launch.markers, ['inj-6904']);
    assert.match(launch.brief, /Изоляция: worktree D:\/wt\/coder-1s/);
    assert.doesNotMatch(launch.brief, /- роль:|- ветка:|- замеры карточки/);
    assert.match(launch.brief, /c-pending/);
    assert.equal(launch.cwd, 'D:/wt/coder-1s');
    assert.equal(launch.prompt, launch.brief);
    assert.deepEqual(launch.subagent.agentOptions, { provider: 'test', model: 'subq' });
    assert.equal(launch.subagent.cwd, 'D:/wt/coder-1s');
    assert.equal(launch.subagent.name, 'coder-1s');

    const saved = store.briefs.current(CARD);
    assert.ok(saved);
    assert.equal(saved.id, launch.briefId);
    assert.equal(saved.version, 1);
    assert.equal(saved.agent, 'coder-1s');
    assert.equal(saved.text, launch.brief);
  });

  it('роль reviewer берёт свой Соул и не видит coder-правила', () => {
    store.settings.set('role.soul.reviewer', 'СОУЛ-РЕВЬЮЕРА k6904');
    const launch = buildFlowLaunch({
      store, cardId: CARD, role: 'reviewer', agent: 'review-1s', model: MODEL,
      worktree: 'D:/wt/review-1s',
    });
    assert.match(launch.brief, /СОУЛ-РЕВЬЮЕРА k6904/);
    assert.match(launch.brief, /ЧУЖОЙ-МАРКЕР|inj-foreign/);
    assert.doesNotMatch(launch.brief, /ИНЖЕКТ-МАРКЕР k6904/);
  });

  it('k5966: бриф кодера - только код: границы, тесты среза, отчёт и никакой обвязки', () => {
    const launch = buildFlowLaunch({
      store, cardId: CARD, role: 'coder', agent: 'coder-1s', model: MODEL,
      worktree: 'D:/wt/coder-1s', testCommands: 'npm run test -- lib/process/coder-brief.test.mjs',
    });

    assert.match(launch.brief, /чужие файлы не трогай/);
    assert.match(launch.brief, /тесты среза: npm run test -- lib\/process\/coder-brief\.test\.mjs/);
    assert.match(launch.brief, /ничего не коммить/);
    assert.match(launch.brief, /отчёт:/);
    assert.doesNotMatch(launch.brief, /срез коммить в свою ветку/);
    assert.deepEqual(coderBriefProblems(launch.brief), []);
    assert.deepEqual(processStepsInBrief(launch.brief), []);
  });

  it('k5967: карточка в брифе - сжатая выжимка: критерий и ограничения целиком, контекст и план - ссылкой', () => {
    const note = [
      'Цель: починить срез и не раздувать бриф.',
      '',
      'Факты: ' + 'длинный контекст решения, который кодеру не нужен. '.repeat(20),
      '',
      'Задачи: 1) найти владельца правила; 2) минимальный фикс; 3) тест на регрессию.',
      '',
      'Критерий: тесты зелёные, срез принят без ручной обвязки.',
      '',
      'Ограничения: не трогать чужие файлы; не менять схему store.',
      '',
      'файлы: dsh-orchestrator/lib/services/flow-launch.mjs',
    ].join('\n');
    store.cards.create({ id: 'k6905', columnId: 'todo', type: 'feat', title: 'Длинная карточка', note });

    const launch = buildFlowLaunch({
      store, cardId: 'k6905', role: 'coder', agent: 'coder-1s', worktree: 'D:/wt/coder-1s',
      testCommands: 'npm test -- lib/services/flow-launch.test.mjs',
    });

    assert.match(launch.brief, /Критерий: тесты зелёные, срез принят без ручной обвязки\./);
    assert.match(launch.brief, /Ограничения: не трогать чужие файлы; не менять схему store\./);
    assert.doesNotMatch(launch.brief, /длинный контекст решения/);
    assert.doesNotMatch(launch.brief, /Задачи:/);
    assert.match(launch.brief, /Полное описание - в карточке k6905 \(card_show\)/);
    assert.match(launch.brief, /- файлы из карточки: dsh-orchestrator\/lib\/services\/flow-launch\.mjs/);
    assert.deepEqual(processStepsInBrief(launch.brief), []);
    assert.deepEqual(coderBriefProblems(launch.brief), []);
  });

  it('k5967: задание кодера - выжимка карточки (вдвое короче полного дубля), весь бриф в бюджете токенов', () => {
    const note = [
      'Цель: починить срез и не раздувать бриф.',
      'Факты: ' + 'повторяющийся процессный шум карточки. '.repeat(30),
      'Задачи: 1) разобрать; 2) починить; 3) проверить.',
      'Критерий: тесты зелёные, срез принят.',
    ].join('\n');
    store.cards.create({ id: 'k6906', columnId: 'todo', type: 'feat', title: 'Карточка с шумом', note });
    const launch = buildFlowLaunch({ store, cardId: 'k6906', role: 'coder', agent: 'coder-1s', worktree: 'D:/wt/coder-1s' });

    // Полное задание без выжимки: title + note целиком - с ним сравнивается задание брифа.
    const digest = cardBriefDigest({ card: store.cards.get('k6906'), id: 'k6906', note });
    const fullTask = '## Задание (k6906)\nКарточка с шумом\n\n' + note;

    assert.ok(digest.text.length * 2 <= fullTask.length, `задание ${digest.text.length} не вдвое короче ${fullTask.length}`);
    // k5969: весь бриф несёт ещё и ролевое ремесло - бюджет поднят с 400 до 600 токенов осознанно.
    assert.ok(briefSize(launch.brief).approxTokens <= 600, JSON.stringify(briefSize(launch.brief)));
  });

  it('k5966: бриф кодера без команды в карточке не выдумывает прогон', () => {
    const launch = buildFlowLaunch({ store, cardId: CARD, role: 'coder', agent: 'coder-2s', worktree: 'D:/wt/coder-2s' });
    assert.match(launch.brief, /тесты среза: не заданы в карточке/);
  });

  it('k5969: бриф каждой роли содержит своё ремесло и ссылку на проектные скилы', () => {
    const roles = [
      { role: 'coder', agent: 'coder-1s', title: 'кодер' },
      { role: 'reviewer', agent: 'review-1s', title: 'ревьюер' },
      { role: 'tester', agent: 'test-1s', title: 'тестер' },
    ];
    for (const item of roles) {
      const launch = buildFlowLaunch({
        store, cardId: CARD, role: item.role, agent: item.agent, model: MODEL, worktree: 'D:/wt/' + item.agent,
      });
      assert.match(launch.brief, new RegExp('## Ремесло: ' + item.title), item.role);
      assert.match(launch.brief, /Проектные скилы - домен/i, item.role);
      assert.doesNotMatch(launch.brief, /skills\//i, item.role);
      assert.deepEqual(roleCraftProblems(item.role, launch.brief), [], item.role);
      const others = roles.filter((other) => other.role !== item.role);
      for (const other of others) assert.doesNotMatch(launch.brief, new RegExp('## Ремесло: ' + other.title), item.role + ' не получает ' + other.role);
    }
  });

  it('k5969: ремесло кодера не добавляет процессных шагов в бриф', () => {
    const launch = buildFlowLaunch({ store, cardId: CARD, role: 'coder', agent: 'coder-1s', worktree: 'D:/wt/coder-1s' });
    assert.match(launch.brief, /## Ремесло: кодер/);
    assert.deepEqual(processStepsInBrief(launch.brief), []);
    assert.deepEqual(coderBriefProblems(launch.brief), []);
  });

  it('k5966: ревьюер не получает контракт кодера', () => {
    const launch = buildFlowLaunch({ store, cardId: CARD, role: 'reviewer', agent: 'review-1s', worktree: 'D:/wt/review-1s' });
    assert.doesNotMatch(launch.brief, /ничего не коммить/);
    assert.doesNotMatch(launch.brief, /тесты среза:/);
    assert.match(launch.brief, /срез коммить в свою ветку/);
  });

  it('modelAgentOptions режет provider/model по первому слэшу', () => {
    assert.deepEqual(modelAgentOptions('tokenrouter/deepseek/deepseek-v4.1-flash'), {
      provider: 'tokenrouter', model: 'deepseek/deepseek-v4.1-flash',
    });
    assert.equal(modelAgentOptions('без-слэша'), undefined);
  });
});

describe('cleanupCardWorktrees', () => {
  it('Done-очистка снимает worktree, lease и ветку карточки', () => {
    const { base, repo } = makeRepo('flow-launch-clean');
    try {
      const tools = createWorktreeTools({ root: repo, store, actor: 'lead' });
      const added = tools.worktreeAdd({ agent: 'coder-1s', card: CARD });
      assert.ok(fs.existsSync(added.path));
      const leaseFile = resolveLeaseFile(repo);
      assert.ok(readLeases(leaseFile).some((lease) => normalizeWorktree(lease.worktree) === normalizeWorktree(added.path) && lease.card === CARD));

      const result = cleanupCardWorktrees({ store, root: repo, cardId: CARD, now: new Date('2026-12-19T12:00:00.000Z') });

      assert.equal(result.ok, true);
      assert.equal(result.removed.length, 1);
      assert.equal(normalizeWorktree(result.removed[0].worktree), normalizeWorktree(added.path));
      assert.equal(result.removed[0].branch, 'coder-1s');
      assert.equal(result.warnings.length, 0);
      assert.equal(fs.existsSync(added.path), false);
      assert.equal(readLeases(leaseFile).some((lease) => normalizeWorktree(lease.worktree) === normalizeWorktree(added.path)), false);
    } finally {
      try { fs.rmSync(base, { recursive: true, force: true }); } catch { /* temp tracker */ }
    }
  });

  it('грязный worktree не удаляется молча: событие worktree_cleanup_failed', () => {
    const { base, repo } = makeRepo('flow-launch-dirty');
    try {
      const tools = createWorktreeTools({ root: repo, store, actor: 'lead' });
      const added = tools.worktreeAdd({ agent: 'coder-2s', card: CARD });
      fs.writeFileSync(path.join(added.path, 'dirty.js'), 'export const dirty = 1;\n', 'utf8');

      const result = cleanupCardWorktrees({ store, root: repo, cardId: CARD, now: new Date('2026-12-19T12:00:00.000Z') });

      assert.equal(result.ok, false);
      assert.equal(result.removed.length, 0);
      assert.equal(result.warnings.length, 1);
      assert.equal(result.warnings[0].code, 'WORKTREE_DIRTY');
      assert.equal(fs.existsSync(added.path), true);
      const failed = store.events.list({ cardId: CARD, kind: 'worktree_cleanup_failed' });
      assert.equal(failed.length, 1);
      assert.equal(normalizeWorktree(failed[0].payload.worktree), normalizeWorktree(added.path));
    } finally {
      try { fs.rmSync(base, { recursive: true, force: true }); } catch { /* temp tracker */ }
    }
  });
});
