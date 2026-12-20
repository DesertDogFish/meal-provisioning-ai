/// <reference types="vitest/globals" />
import { describe, expect, it } from 'vitest';

import { mentionedFiles, modeOfCard } from '../dsh-orchestrator/lib/flow-mode.mjs';

const card = (over) => ({ id: 'k1', title: '', note: '', type: null, ...over });

describe('flow-mode: режим = пресет типа карточки (k6000)', () => {
  it('тип выбирает режим: bug - quick, docs - lite, feat - full, process - standard', () => {
    expect(modeOfCard(card({ type: 'bug' }))).toBe('quick');
    expect(modeOfCard(card({ type: 'docs' }))).toBe('lite');
    expect(modeOfCard(card({ type: 'feat' }))).toBe('full');
    expect(modeOfCard(card({ type: 'process' }))).toBe('standard');
  });

  it('текст title/note и label не участвуют', () => {
    expect(modeOfCard(card({ type: 'bug', title: 'кнопка не отвечает' }))).toBe('quick');
    expect(modeOfCard(card({ type: 'docs', title: 'баг: не работает', label: 'bug' }))).toBe('lite');
  });

  it('неизвестный или отсутствующий тип - standard', () => {
    expect(modeOfCard(card({ type: 'nope' }))).toBe('standard');
    expect(modeOfCard(card({}))).toBe('standard');
    expect(modeOfCard(null)).toBe('standard');
  });

  it('mentionedFiles остаётся помощником для текста карточки', () => {
    expect(mentionedFiles('src/a.ts scripts/b.mjs')).toHaveLength(2);
  });
});
