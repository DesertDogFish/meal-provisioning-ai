// k2159/k6000: режим карточки - пресет её типа, без текста label/note.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { mentionedFiles, modeOfCard } from './flow-mode.mjs';

const card = (over) => ({ id: 'k1', title: '', note: '', type: null, ...over });

describe('flow-mode: режим = пресет типа карточки (k6000)', () => {
  it('тип выбирает режим: bug - quick, docs - lite, feat - full, process - standard', () => {
    assert.equal(modeOfCard(card({ type: 'bug' })), 'quick');
    assert.equal(modeOfCard(card({ type: 'docs' })), 'lite');
    assert.equal(modeOfCard(card({ type: 'feat' })), 'full');
    assert.equal(modeOfCard(card({ type: 'process' })), 'standard');
  });

  it('текст title/note и label не участвуют: type=bug без слова «баг» остаётся quick', () => {
    assert.equal(modeOfCard(card({ type: 'bug', title: 'кнопка не отвечает', note: 'src/a.ts' })), 'quick');
    assert.equal(modeOfCard(card({ type: 'docs', title: 'баг: не работает', label: 'bug' })), 'lite');
  });

  it('неизвестный или отсутствующий тип - standard (пресет по умолчанию)', () => {
    assert.equal(modeOfCard(card({ type: 'nope' })), 'standard');
    assert.equal(modeOfCard(card({})), 'standard');
    assert.equal(modeOfCard(null), 'standard');
  });

  it('mentionedFiles остаётся помощником для текста карточки', () => {
    assert.equal(mentionedFiles('src/a.ts scripts/b.mjs').length, 2);
  });
});
