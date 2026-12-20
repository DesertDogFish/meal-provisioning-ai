// k5895: бюджет инжекта - формат, score, жадный отбор, paused/swap, ядро вне бюджета.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { openStore } from './store/index.mjs';
import {
  applyInjectPlan,
  archiveStaleInjects,
  injectRuleScore,
  planInjectSelection,
  renderInjectRule,
} from './inject-rules.mjs';
import { injectBudgetStatus } from './services/inject-source.mjs';

const rule = (id, extra = {}) => ({
  id, text: 'правило ' + id, condition: { role: 'coder' }, status: 'active',
  evidence: 'k1: 1 тест', score: 1, createdAt: '2026-12-18T10:00:00.000Z', ...extra,
});

function withStore(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-inject-budget-'));
  const store = openStore({ file: path.join(dir, 'orchestrator.db') });
  try { return fn(store, dir); } finally {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('k5895: формат строки - id, до 3 строк правила, условие, дата, доказательство', () => {
  const rendered = renderInjectRule({
    id: 'r1', text: 'строка 1\nстрока 2\nстрока 3\nстрока 4',
    condition: { role: 'coder', tags: ['ui'] }, evidence: 'n=12, CI не пересекает 0',
    score: 5, createdAt: '2026-12-19T10:00:00.000Z',
  });
  assert.match(rendered, /^\[r1\] строка 1\n  строка 2\n  строка 3 …\n  условие: role=coder; tags=ui; дата: 2026-12-19; доказательство: n=12, CI не пересекает 0; score: 5$/);
  assert.equal(rendered.split('\n').filter((line) => line.startsWith('  строка')).length, 2);
  assert.ok(rendered.split('\n').filter((line) => line.startsWith('['))[0].startsWith('[r1] '));
  // Минимальный объект без меты рендерится как раньше (обратная совместимость k5902).
  assert.equal(renderInjectRule({ id: 'r1', text: 'первая\nвторая' }), '[r1] первая\n  вторая');
});

test('k5895: score = эффект × уверенность × релевантность × свежесть', () => {
  const now = Date.parse('2026-12-19T12:00:00.000Z');
  const base = injectRuleScore(rule('a', { score: 2, condition: { role: 'coder' } }), { role: 'coder' }, { now });
  const confident = injectRuleScore(rule('a', { score: 2, condition: { role: 'coder' }, confidence: 0.5 }), { role: 'coder' }, { now });
  assert.ok(confident < base);
  const old = injectRuleScore(rule('a', { score: 2, createdAt: '2026-01-01T00:00:00.000Z' }), { role: 'coder' }, { now });
  assert.ok(old < base);
  const specific = injectRuleScore(rule('a', { score: 2, condition: { role: 'coder', tags: ['ui'] } }), { role: 'coder' }, { now });
  assert.ok(specific > base);
});

test('k5895: не влезает - исключена слабейшая; ядро вне бюджета; paused не удалена и возвращается', () => withStore((store) => {
  store.injects.add(rule('core', { core: true, score: 0.1, text: 'ядро роли и безопасности' }));
  store.injects.add(rule('strong', { score: 10, text: 'сильное правило' }));
  store.injects.add(rule('weak', { score: 1, text: 'слабое правило' }));
  store.injects.add(rule('other-role', { condition: { role: 'reviewer' }, score: 100 }));
  store.injects.add(rule('archived', { status: 'archived', score: 100 }));
  store.settings.set('brief.injectBlocks', 1);
  const rules = store.injects.list();
  const context = { role: 'coder', tags: [], files: [] };
  const plan = planInjectSelection(rules, context, { limitBlocks: 1, limitKb: 8, now: new Date('2026-12-19T12:00:00Z') });
  assert.deepEqual(plan.included.map((r) => r.id), ['strong']);
  assert.deepEqual(plan.core.map((r) => r.id), ['core']);
  assert.equal(plan.blocks, 1);
  assert.equal(plan.excluded.length, 1);
  assert.equal(plan.excluded[0].id, 'weak');
  assert.ok(plan.blocks <= plan.limitBlocks);
  assert.ok(plan.bytes <= plan.limitBytes);

  const applied = applyInjectPlan(store, plan, { cardId: '', now: new Date('2026-12-19T12:00:01Z') });
  assert.equal(applied.changed, true);
  assert.equal(store.injects.get('strong').status, 'active');
  assert.equal(store.injects.get('core').status, 'active');
  assert.equal(store.injects.get('other-role').status, 'active');
  assert.equal(store.injects.get('archived').status, 'archived');
  const weak = store.injects.get('weak');
  assert.equal(weak.status, 'paused');
  assert.match(weak.reason, /inject_over_budget/);
  assert.equal(weak.text, 'слабое правило');
  const over = store.events.list({ kind: 'inject_over_budget', limit: 10 });
  assert.equal(over.length, 1);
  assert.deepEqual(over[0].payload.excluded.map((item) => item.id), ['weak']);
  assert.ok(over[0].payload.excluded[0].score > 0);
  assert.ok(over[0].payload.excluded[0].score < plan.included[0].score);
  // Повтор того же состояния не плодит события.
  const again = applyInjectPlan(store, planInjectSelection(store.injects.list(), context, { limitBlocks: 1, limitKb: 8, now: new Date('2026-12-19T12:00:02Z') }), { now: new Date('2026-12-19T12:00:02Z') });
  assert.equal(again.events.length, 0);
  assert.equal(store.events.list({ kind: 'inject_over_budget', limit: 10 }).length, 1);

  // Сильный кандидат (улучшился замер) возвращает paused и вытесняет слабейшую включённую.
  store.injects.update('weak', { score: 20 });
  const plan2 = planInjectSelection(store.injects.list(), context, { limitBlocks: 1, limitKb: 8, now: new Date('2026-12-19T12:00:03Z') });
  assert.deepEqual(plan2.included.map((r) => r.id), ['weak']);
  assert.deepEqual(plan2.entered.map((r) => r.id), ['weak']);
  assert.deepEqual(plan2.exited.map((r) => r.id), ['strong']);
  const applied2 = applyInjectPlan(store, plan2, { now: new Date('2026-12-19T12:00:03Z') });
  assert.equal(applied2.changed, true);
  assert.equal(store.injects.get('weak').status, 'active');
  assert.equal(store.injects.get('strong').status, 'paused');
  const swap = store.events.list({ kind: 'inject_swapped', limit: 10 });
  assert.equal(swap.length, 1);
  assert.equal(swap[0].payload.entered, 'weak');
  assert.equal(swap[0].payload.exited, 'strong');
  assert.equal(typeof swap[0].payload.bytesBefore, 'number');
  assert.equal(typeof swap[0].payload.bytesAfter, 'number');
  assert.ok(swap[0].payload.score > swap[0].payload.exitedScore);
  assert.ok(swap[0].payload.score > 20);
  assert.ok(swap[0].payload.bytesAfter <= plan2.limitBytes);

  // Бюджет вырос: вытесненное (paused) возвращается, ничего не удалено.
  const plan3 = planInjectSelection(store.injects.list(), context, { limitBlocks: 2, limitKb: 8, now: new Date('2026-12-19T12:00:04Z') });
  assert.deepEqual(plan3.included.map((r) => r.id).sort(), ['strong', 'weak']);
  applyInjectPlan(store, plan3, { now: new Date('2026-12-19T12:00:04Z') });
  assert.equal(store.injects.get('strong').status, 'active');
  assert.equal(store.injects.get('weak').status, 'active');
  assert.equal(store.injects.list().length, 5);
}));

test('k5895: байтовый лимит соблюдён всегда; статус показывает занято/лимит/%/warn', () => withStore((store) => {
  store.injects.add(rule('big', { text: 'я'.repeat(2000), score: 5 }));
  store.injects.add(rule('small', { text: 'мал', score: 1 }));
  store.settings.set('brief.injectKb', 0.2);
  store.settings.set('brief.injectBlocks', 32);
  const plan = planInjectSelection(store.injects.list(), { role: 'coder' }, { limitKb: 0.2, limitBlocks: 32 });
  assert.deepEqual(plan.included.map((r) => r.id), ['small']);
  assert.ok(plan.bytes <= plan.limitBytes);
  assert.equal(plan.excluded[0].id, 'big');
  applyInjectPlan(store, plan, { now: new Date('2026-12-19T12:10:00Z') });
  const status = injectBudgetStatus({ store, now: new Date('2026-12-19T12:10:00Z') });
  assert.equal(status.limitKb, 0.2);
  assert.equal(status.limitBlocks, 32);
  assert.ok(status.activeCount >= 1);
  assert.ok(status.excluded.some((item) => item.id === 'big'));
  assert.equal(status.pausedCount, 1);
  // >80% по блокам/байтам выставляет warn.
  store.settings.set('brief.injectBlocks', 1);
  const warnStatus = injectBudgetStatus({ store, now: new Date('2026-12-19T12:10:00Z') });
  assert.ok(warnStatus.pct > 80);
  assert.equal(warnStatus.warn, true);
}));

test('k5895: нет эффекта за окно - правило уходит в архив, бюджет освобождается', () => withStore((store) => {
  store.injects.add(rule('stale', { includedAt: '2026-11-01T00:00:00.000Z' }));
  store.injects.add(rule('fresh', { includedAt: '2026-11-01T00:00:00.000Z', effectAt: '2026-11-10T00:00:00.000Z' }));
  const res = archiveStaleInjects(store, { now: new Date('2026-12-19T00:00:00.000Z'), windowDays: 14 });
  assert.deepEqual(res.archived, ['stale']);
  assert.equal(store.injects.get('stale').status, 'archived');
  assert.match(store.injects.get('stale').reason, /no_effect_window/);
  assert.equal(store.injects.get('fresh').status, 'active');
}));
