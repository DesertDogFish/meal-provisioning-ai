// k5894: чистые правила жизненного цикла улучшения - решение по эффекту, план sweep, guard.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  DEFAULT_INJECT_LIMIT, DEFAULT_MIN_SAMPLES, DEFAULT_OPEN_WINDOW_HOURS, ageHours, effectDecision,
  formatImprovement, improvementProblems, sweepPlan, windowElapsed, workingInjections,
} from './improvements.mjs';

const NOW = Date.parse('2026-12-19T12:00:00.000Z');
const iso = (ms) => new Date(ms).toISOString();
const row = (patch = {}) => ({
  id: 1,
  signal: 'rework',
  title: 'Возвраты с ревью',
  metric: 'rework',
  direction: 'down',
  unit: 'ratio',
  baselineFrom: iso(NOW - 30 * 86400000),
  baselineTo: iso(NOW),
  windowFrom: iso(NOW),
  windowTo: iso(NOW + 7 * 86400000),
  path: 'inject',
  pathRef: 'inj-rework',
  status: 'active',
  activatedAt: iso(NOW),
  decidedAt: null,
  evidence: [],
  effect: {},
  epitaph: null,
  archivedAt: null,
  createdAt: iso(NOW - 3600000),
  updatedAt: iso(NOW - 3600000),
  ...patch,
});

describe('effectDecision', () => {
  it('подтверждает только CI, не пересекающий 0 в пользу', () => {
    assert.equal(effectDecision({ effect: 0.3, ci: [0.1, 0.5], nA: 5, nB: 5, windowOver: false }), 'confirmed');
  });

  it('хуже - откат сразу, пересекает 0 - тянем до конца окна', () => {
    assert.equal(effectDecision({ effect: -0.3, ci: [-0.5, -0.1], nA: 5, nB: 5 }), 'reverted');
    assert.equal(effectDecision({ effect: 0.1, ci: [-0.1, 0.3], nA: 5, nB: 5, windowOver: false }), 'extend');
    assert.equal(effectDecision({ effect: 0.1, ci: [-0.1, 0.3], nA: 5, nB: 5, windowOver: true }), 'reverted');
  });

  it('мало наблюдений - не эффект: тянем, а после окна - expired', () => {
    assert.equal(effectDecision({ effect: 0.3, ci: [0.1, 0.5], nA: DEFAULT_MIN_SAMPLES - 1, nB: 5 }), 'extend');
    assert.equal(effectDecision({ effect: 0.3, ci: [0.1, 0.5], nA: 1, nB: 5, windowOver: true }), 'expired');
    assert.equal(effectDecision({ effect: null, ci: [null, null], nA: 0, nB: 0, windowOver: true }), 'expired');
  });
});

describe('окна и возраст', () => {
  it('окно истекло только с запасом, возраст - от создания', () => {
    assert.equal(windowElapsed(row(), NOW + 7 * 86400000 - 1000), false);
    assert.equal(windowElapsed(row(), NOW + 7 * 86400000 + 3600000 + 1), true);
    assert.equal(ageHours(row({ createdAt: iso(NOW - 5 * 3600000) }), NOW), 5);
    assert.equal(ageHours(row({ createdAt: 'нет даты' }), NOW), null);
  });
});

describe('improvementProblems (guard)', () => {
  it('чистый набор - без проблем, строка отчёта с числами', () => {
    const result = improvementProblems([row()], { now: NOW });
    assert.deepEqual(result.problems, []);
    assert.match(result.okLine, /1 в работе \(0 без пути, 1 с путём\)/);
    assert.match(result.okLine, /инжект 1\/10/);
  });

  it('подтверждённое без пути - красный', () => {
    const result = improvementProblems([row({ status: 'confirmed', path: null, pathRef: null })], { now: NOW });
    assert.equal(result.problems.length, 1);
    assert.match(result.problems[0].text, /подтверждённое улучшение #1 .* без пути/);
  });

  it('включённое без даты и пути-ярлыка - красный', () => {
    const result = improvementProblems([row({ activatedAt: null, pathRef: null })], { now: NOW });
    assert.deepEqual(result.problems.map((p) => p.rule), ['улучшения', 'улучшения']);
    assert.ok(result.problems.some((p) => /без даты включения/.test(p.text)));
    assert.ok(result.problems.some((p) => /путь-ярлык/.test(p.text)));
  });

  it('кандидат без пути дольше окна, истекшее окно без решения, откаченное не в архиве - красные', () => {
    const rows = [
      row({ id: 1, status: 'open', path: null, pathRef: null, activatedAt: null, createdAt: iso(NOW - (DEFAULT_OPEN_WINDOW_HOURS + 1) * 3600000) }),
      row({ id: 2, windowTo: iso(NOW - 2 * 3600000), decidedAt: null }),
      row({ id: 3, status: 'reverted', archivedAt: null }),
    ];
    const result = improvementProblems(rows, { now: NOW });
    assert.equal(result.problems.length, 3);
    assert.ok(result.problems.some((p) => /висит без пути/.test(p.text)));
    assert.ok(result.problems.some((p) => /окно истекло/.test(p.text)));
    assert.ok(result.problems.some((p) => /не в архиве/.test(p.text)));
  });

  it('архив без эпитафии - красный', () => {
    const result = improvementProblems([row({ status: 'archived', epitaph: null })], { now: NOW });
    assert.equal(result.problems.length, 1);
    assert.match(result.problems[0].text, /в архиве без эпитафии/);
  });

  it('живых инжектов больше лимита §15.6 - красный', () => {
    const rows = Array.from({ length: DEFAULT_INJECT_LIMIT + 1 }, (_, i) => row({ id: i + 1, signal: 's' + i }));
    assert.equal(workingInjections(rows).length, 11);
    const result = improvementProblems(rows, { now: NOW });
    assert.equal(result.problems.length, 1);
    assert.match(result.problems[0].text, /живых инжектов 11 > лимита §15.6 10/);
  });
});

describe('sweepPlan', () => {
  it('архив без пути по окну, оценка после окна, архив откаченного', () => {
    const rows = [
      row({ id: 1, status: 'open', path: null, pathRef: null, activatedAt: null, createdAt: iso(NOW - 49 * 3600000) }),
      row({ id: 2, windowTo: iso(NOW - 2 * 3600000) }),
      row({ id: 3, status: 'reverted' }),
      row({ id: 4, createdAt: iso(NOW - 3600000) }),
    ];
    assert.deepEqual(sweepPlan(rows, { now: NOW }).map((item) => [item.row.id, item.action, item.reason]),
      [[1, 'archive', 'path_timeout'], [2, 'evaluate', 'window_elapsed'], [3, 'archive', 'reverted']]);
  });
});

describe('formatImprovement', () => {
  it('строка для отчёта: id, сигнал, путь, статус, окно, эффект', () => {
    const line = formatImprovement(row({ effect: { decision: 'confirmed' } }));
    assert.match(line, /^#1 · rework · inject:inj-rework · active · окно до .* · эффект confirmed$/);
  });
});
