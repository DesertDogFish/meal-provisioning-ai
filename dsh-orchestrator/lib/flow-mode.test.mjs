// k2159: режим карточки - micro только явным маркером, миграция и крупное - full.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { mentionedFiles, modeOfCard } from './flow-mode.mjs';

const card = (over) => ({ id: 'k1', title: '', note: '', label: '', ...over });

describe('flow-mode: micro-режим (k2159)', () => {
  it('micro проходит: 1-2 файла без миграций', () => {
    const c = card({ title: 'правка', note: 'меняем src/utils/a.ts и scripts/b.mjs' });
    assert.equal(mentionedFiles(c.note).length, 2);
    assert.equal(modeOfCard(c), 'full');
    assert.equal(modeOfCard(card({ title: 'правка [micro]', note: 'src/utils/a.ts scripts/b.mjs' })), 'micro');
  });

  it('отказ: 3 файла - full', () => {
    assert.equal(modeOfCard(card({ title: 'правка', note: 'src/a.ts src/b.ts src/c.ts' })), 'full');
  });

  it('отказ: миграция - full', () => {
    assert.equal(modeOfCard(card({ title: 'правка', note: 'меняем src/a.ts, нужна миграция V63__x.sql' })), 'full');
  });

  it('баг остаётся quick, косметика - lite', () => {
    assert.equal(modeOfCard(card({ title: 'баг: теряется отметка', note: 'src/a.ts', label: 'bug' })), 'quick');
    assert.equal(modeOfCard(card({ title: 'отступ у кнопки', note: 'src/a.ts' })), 'lite');
  });

  it('без файлов micro не включается', () => {
    assert.equal(modeOfCard(card({ title: 'что-то сделать' })), 'full');
  });
});
