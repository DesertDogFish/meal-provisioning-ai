/// <reference types="vitest/globals" />
import { describe, expect, it } from 'vitest';

import { mentionedFiles, modeOfCard } from './lib/flow-mode.mjs';

const card = (over) => ({ id: 'k1', title: '', note: '', label: '', ...over });

describe('flow-mode: micro-режим (k2159)', () => {
  it('micro проходит: 1-2 файла без миграций', () => {
    const c = card({ title: 'правка', note: 'меняем src/utils/a.ts и scripts/b.mjs' });
    expect(mentionedFiles(c.note)).toHaveLength(2);
    // 8a255b9d: micro стал opt-in - обычная карточка с 1-2 файлами остаётся full,
    // micro только с явной пометкой в карточке.
    expect(modeOfCard(c)).toBe('full');
    expect(modeOfCard(card({ title: 'правка [micro]', note: 'src/utils/a.ts scripts/b.mjs' }))).toBe('micro');
  });

  it('отказ: 3 файла - full', () => {
    expect(modeOfCard(card({ title: 'правка', note: 'src/a.ts src/b.ts src/c.ts' }))).toBe('full');
  });

  it('отказ: миграция - full', () => {
    expect(modeOfCard(card({ title: 'правка', note: 'меняем src/a.ts, нужна миграция V63__x.sql' }))).toBe('full');
  });

  it('баг остаётся quick, косметика - lite', () => {
    expect(modeOfCard(card({ title: 'баг: теряется отметка', note: 'src/a.ts', label: 'bug' }))).toBe('quick');
    expect(modeOfCard(card({ title: 'отступ у кнопки', note: 'src/a.ts' }))).toBe('lite');
  });

  it('без файлов micro не включается', () => {
    expect(modeOfCard(card({ title: 'что-то сделать' }))).toBe('full');
  });
});
