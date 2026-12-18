// Единый владелец оценки: поле карточки в приоритете, note-конвенция - фолбэк на время
// перехода; card_change доносит complexity и estimateMinutes до store.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { formatEstimate, readEstimate } from './estimate.mjs';
import { openStore } from './store/index.mjs';
import { createCardTools } from './tools/cards.mjs';

const card = (over = {}) => ({ id: 'k1', note: '', complexity: null, estimateMinutes: null, ...over });

describe('readEstimate: поле сильнее note', () => {
  it('complexity и estimateMinutes из полей побеждают note', () => {
    assert.deepEqual(
      readEstimate(card({ complexity: 4, estimateMinutes: 30, note: 'Задача: tasks/x.md\nОценка: C2 · 10 мин' })),
      { complexity: 4, minutes: 30, source: 'field' },
    );
  });

  it('store-поле estimateMin - то же значение минут', () => {
    assert.deepEqual(
      readEstimate({ complexity: 3, estimateMin: 45, note: 'Оценка: C1 · 5 мин' }),
      { complexity: 3, minutes: 45, source: 'field' },
    );
  });

  it('полей нет - оценка из note', () => {
    assert.deepEqual(
      readEstimate(card({ note: 'Задача: tasks/x.md\nОценка: C2 · 7.5 мин' })),
      { complexity: 2, minutes: 7.5, source: 'note' },
    );
  });

  it('неполное или битое поле не блокирует note-фолбэк', () => {
    assert.deepEqual(readEstimate(card({ complexity: 5, note: 'Оценка: C2 · 10 мин' })), { complexity: 2, minutes: 10, source: 'note' });
    assert.deepEqual(readEstimate(card({ complexity: 9, estimateMinutes: 20, note: 'Оценка: C1 · 5 мин' })), { complexity: 1, minutes: 5, source: 'note' });
    assert.deepEqual(readEstimate(card({ complexity: 3, estimateMinutes: 0, note: 'Оценка: C2 · 10 мин' })), { complexity: 2, minutes: 10, source: 'note' });
  });

  it('оценки нет ни в полях, ни в note - null', () => {
    assert.equal(readEstimate(card({ note: 'Задача: tasks/x.md' })), null);
    assert.equal(readEstimate(card({ note: 'Оценка: C9 · 20 мин' })), null);
    assert.equal(readEstimate(null), null);
  });
});

describe('formatEstimate: каноническая note-строка', () => {
  it('собирает «Оценка: C# · N мин» и не теряет дробные минуты', () => {
    assert.equal(formatEstimate({ complexity: 3, minutes: 20 }), 'Оценка: C3 · 20 мин');
    assert.equal(formatEstimate({ complexity: 2, minutes: 7.5 }), 'Оценка: C2 · 7.5 мин');
  });

  it('мусор - null, а не строка с NaN', () => {
    assert.equal(formatEstimate({ complexity: 0, minutes: 20 }), null);
    assert.equal(formatEstimate({ complexity: 3, minutes: 0 }), null);
    assert.equal(formatEstimate(null), null);
  });
});

describe('card_change: complexity и estimateMinutes доезжают до store', () => {
  let dir;
  let store;
  let cardTools;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estimate-card-'));
    store = openStore({ file: path.join(dir, 'orchestrator.db') });
    store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
    cardTools = createCardTools({ store, actor: 'lead', rulesVersion: 'test-rules' });
    cardTools.create({ title: 'С оценкой' });
  });

  afterEach(() => {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('пишет оба поля и отдаёт их в карточке', () => {
    const changed = cardTools.update('k1', { complexity: 'C3', estimateMinutes: 45 });
    assert.equal(changed.complexity, 3);
    assert.equal(changed.estimateMinutes, 45);
    assert.equal(store.cards.get('k1').estimateMin, 45);
    assert.deepEqual(readEstimate(changed), { complexity: 3, minutes: 45, source: 'field' });
  });

  it('null очищает поле, мусор отклоняется', () => {
    cardTools.update('k1', { estimateMinutes: 30 });
    assert.equal(cardTools.update('k1', { estimateMinutes: null }).estimateMinutes, null);
    assert.throws(() => cardTools.update('k1', { estimateMinutes: 0 }), /estimateMinutes/);
    assert.throws(() => cardTools.update('k1', { estimateMinutes: 7.5 }), /estimateMinutes/);
    assert.equal(store.cards.get('k1').estimateMin, null);
  });
});
