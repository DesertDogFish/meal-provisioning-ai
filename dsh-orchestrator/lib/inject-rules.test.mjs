// k5902: инжект-правила из store - условие, отбор в бриф, рендер и репозиторий.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { openStore } from './store/index.mjs';
import {
  legacyInjectLines,
  legacyInjectMarkers,
  matchesInjectRule,
  normalizeInjectCondition,
  parseInjectTemplate,
  renderInjectRule,
  renderInjectRules,
  selectInjectRules,
} from './inject-rules.mjs';

const rule = (id, condition = {}, extra = {}) => ({
  id, text: 'правило ' + id, condition, status: 'active', evidence: 'k1: тест', score: 0, ...extra,
});

test('condition: скаляр/массив, пустые значения отбрасываются, чужой ключ - ошибка', () => {
  assert.deepEqual(normalizeInjectCondition({}), {});
  assert.deepEqual(normalizeInjectCondition({ role: ' Coder ', tags: [' bug ', ''], files: null }), {
    role: ['Coder'],
    tags: ['bug'],
  });
  assert.throws(() => normalizeInjectCondition({ unknown: 'x' }), /неизвестное условие/);
  assert.throws(() => normalizeInjectCondition({ role: 42 }), /строка или массив строк/);
  assert.throws(() => normalizeInjectCondition([]), /объект условий/);
});

test('match: роль/тип/тег/ошибка - любое из значений, разные условия - AND', () => {
  const context = { role: 'coder', type: 'feat', tags: ['bug', 'ui'], error: '', files: ['src/App.ts'] };
  assert.equal(matchesInjectRule(rule('r1', { role: 'coder' }), context), true);
  assert.equal(matchesInjectRule(rule('r1', { role: ['reviewer', 'CODER'] }), context), true);
  assert.equal(matchesInjectRule(rule('r1', { role: 'reviewer' }), context), false);
  assert.equal(matchesInjectRule(rule('r1', { type: 'bug' }), context), false);
  assert.equal(matchesInjectRule(rule('r1', { tags: ['ui'] }), context), true);
  assert.equal(matchesInjectRule(rule('r1', { tags: ['docs'] }), context), false);
  assert.equal(matchesInjectRule(rule('r1', { role: 'coder', tags: ['docs'] }), context), false);
  assert.equal(matchesInjectRule(rule('r1', { error: 'ci-red' }), { ...context, error: 'ci-red' }), true);
  assert.equal(matchesInjectRule(rule('r1', { role: 'coder' }), { ...context, role: '' }), false);
  assert.equal(matchesInjectRule(rule('r1', {}), {}), true);
  assert.equal(matchesInjectRule(rule('r1', { role: 'constructor' }), context), false);
});

test('match: файлы - точное имя, префикс каталога и glob', () => {
  const context = { files: ['src/components/Button.tsx', 'scripts/run.mjs'] };
  assert.equal(matchesInjectRule(rule('r1', { files: 'src/components/Button.tsx' }), context), true);
  assert.equal(matchesInjectRule(rule('r1', { files: 'src/components/' }), context), true);
  assert.equal(matchesInjectRule(rule('r1', { files: 'src/*.css' }), context), false);
  assert.equal(matchesInjectRule(rule('r1', { files: 'src/components/*' }), context), true);
  assert.equal(matchesInjectRule(rule('r1', { files: 'src/components/' }), { files: [] }), false);
});

test('select: только active с доказательством, чужая роль/условие и paused/archived отсекаются', () => {
  const rules = [
    rule('weak', { role: 'coder' }, { score: 1 }),
    rule('strong', { role: 'coder' }, { score: 9 }),
    rule('same-a', { role: 'coder' }, { score: 5 }),
    rule('same-b', { role: 'coder' }, { score: 5 }),
    rule('reviewer-only', { role: 'reviewer' }, { score: 100 }),
    rule('other-tag', { tags: ['ui'] }, { score: 100 }),
    rule('paused', { role: 'coder' }, { status: 'paused', score: 100 }),
    rule('archived', { role: 'coder' }, { status: 'archived', score: 100 }),
    rule('no-evidence', { role: 'coder' }, { evidence: '   ', score: 100 }),
    { ...rule('bad-condition'), condition: { nope: 1 } },
  ];
  const selected = selectInjectRules(rules, { role: 'coder', tags: ['bug'] });
  assert.deepEqual(selected.map((r) => r.id), ['strong', 'same-a', 'same-b', 'weak']);
});

test('render и импорт старого шаблона: маркер [id] первой строкой, продолжение с отступом', () => {
  assert.equal(renderInjectRule({ id: 'r1', text: 'первая\nвторая' }), '[r1] первая\n  вторая');
  assert.equal(renderInjectRules([{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }]), '[a] A\n[b] B');

  const template = '# шаблон\n\n[один] **Правило один**\n[два] **Правило два**\nпросто текст\n';
  assert.deepEqual(legacyInjectLines(template), ['[один] **Правило один**', '[два] **Правило два**']);
  assert.deepEqual(legacyInjectMarkers(template), ['один', 'два']);
  const imported = parseInjectTemplate(template, { source: 'scripts/inject-template.md' });
  assert.deepEqual(imported.map((r) => [r.id, r.text, r.evidence]), [
    ['один', '**Правило один**', 'import:scripts/inject-template.md'],
    ['два', '**Правило два**', 'import:scripts/inject-template.md'],
  ]);
});

test('store.injects: добавление, список, активные, обновление статуса и валидация', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-injects-'));
  const store = openStore({ root: dir });
  try {
    const saved = store.injects.add({
      id: 'r-coder',
      text: ' Сначала тесты. ',
      condition: { role: 'coder', tags: ['bug'] },
      evidence: 'k5902: 1 тест',
      score: 2,
    });
    assert.equal(saved.text, 'Сначала тесты.');
    assert.deepEqual(saved.condition, { role: ['coder'], tags: ['bug'] });
    assert.equal(saved.status, 'active');
    assert.equal(store.injects.get('r-coder').score, 2);
    store.injects.add({ id: 'r-review', text: 'Ревью.', evidence: 'k5902' });
    assert.deepEqual(store.injects.list().map((r) => r.id), ['r-coder', 'r-review']);
    const updated = store.injects.update('r-review', { status: 'paused', evidence: 'вытеснена', score: 7 });
    assert.equal(updated.status, 'paused');
    assert.equal(updated.score, 7);
    assert.deepEqual(store.injects.active().map((r) => r.id), ['r-coder']);
    assert.throws(() => store.injects.add({ id: 'r-coder', text: 'дубль' }), /уже есть/);
    assert.throws(() => store.injects.add({ id: 'плохой id', text: 'x' }), /inject_rules\.id/);
    assert.throws(() => store.injects.add({ id: 'r-x', text: '' }), /inject_rules\.text/);
    assert.throws(() => store.injects.add({ id: 'r-x', text: 'x', condition: { nope: 1 } }), /неизвестное условие/);
    assert.throws(() => store.injects.add({ id: 'r-x', text: 'x', status: 'done' }), /inject_rules\.status/);
    assert.throws(() => store.injects.add({ id: 'r-x', text: 'x', score: 'high' }), /inject_rules\.score/);
    assert.throws(() => store.injects.update('r-coder', { unknown: 1 }), /неизвестное поле/);
    assert.throws(() => store.injects.update('r404', { status: 'paused' }), /не найдено/);
  } finally {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
