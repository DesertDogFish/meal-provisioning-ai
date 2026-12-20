import { describe, expect, it } from 'vitest';

import { pickReviewHint, reviewFirstIssue, reviewSettingsOf } from '../dsh-orchestrator/lib/guard/lib/review-first.mjs';

describe('reviewSettingsOf', () => {
  it('лимит 0 - валидный строгий режим, а не дефолт 2', () => {
    expect(reviewSettingsOf({ reviewWipLimit: 0 }).limit).toBe(0);
  });

  it('не задано или мусор - дефолт 2', () => {
    expect(reviewSettingsOf({}).limit).toBe(2);
    expect(reviewSettingsOf({ reviewWipLimit: 'x' }).limit).toBe(2);
    expect(reviewSettingsOf(null).limit).toBe(2);
  });

  it('reviewFirst: false выключает правило', () => {
    expect(reviewSettingsOf({ reviewFirst: false }).enabled).toBe(false);
    expect(reviewSettingsOf({ reviewFirst: true }).enabled).toBe(true);
    expect(reviewSettingsOf({}).enabled).toBe(true);
  });
});

describe('pickReviewHint', () => {
  it('пропускает карточку самого автора', () => {
    const cards = [
      { id: 'k1', createdBy: 'coder-a2', comments: [] },
      { id: 'k2', createdBy: 'lead', comments: [] },
    ];
    expect(pickReviewHint(cards, 'coder-a2')).toBe('k2');
  });

  it('если все свои - первая; пусто - null', () => {
    expect(pickReviewHint([{ id: 'k1', createdBy: 'coder-a2' }], 'coder-a2')).toBe('k1');
    expect(pickReviewHint([], 'coder-a2')).toBeNull();
  });
});

describe('reviewFirstIssue', () => {
  const base = { reviewCards: [{ id: 'k1' }, { id: 'k2' }, { id: 'k3' }], working: [{ id: 'k4' }], agent: 'coder-a2' };

  it('переполнен Review и есть работа - замечание с лимитом и подсказкой', () => {
    expect(reviewFirstIssue({ ...base, settings: { reviewWipLimit: 2 } })).toMatchObject({ limit: 2, working: ['k4'], hint: 'k1' });
  });

  it('лимит 0 - замечание уже на одной карточке Review', () => {
    const one = { ...base, reviewCards: [{ id: 'k1' }], settings: { reviewWipLimit: 0 } };
    expect(reviewFirstIssue(one)).toMatchObject({ limit: 0, hint: 'k1' });
  });

  it('reviewFirst:false - правила нет', () => {
    expect(reviewFirstIssue({ ...base, settings: { reviewWipLimit: 2, reviewFirst: false } })).toBeNull();
  });

  it('нет работы в WIP или Review в пределах лимита - null', () => {
    expect(reviewFirstIssue({ ...base, working: [], settings: { reviewWipLimit: 2 } })).toBeNull();
    expect(reviewFirstIssue({ ...base, reviewCards: [{ id: 'k1' }], settings: { reviewWipLimit: 2 } })).toBeNull();
  });

  it('k3952: repairOnly снимает замечание и помечает причину', () => {
    expect(reviewFirstIssue({ ...base, settings: { reviewWipLimit: 2 }, repairOnly: true })).toMatchObject({ limit: 2, working: ['k4'], bypassed: true });
    expect(reviewFirstIssue({ ...base, settings: { reviewWipLimit: 2 } }).bypassed).toBeUndefined();
  });
});
