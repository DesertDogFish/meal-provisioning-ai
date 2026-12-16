// Тесты правила ревью (k4156): мелкий не-UI фикс без ревью, UI/гейты/деньги/миграции - ревью.
import { describe, expect, it } from 'vitest';

import { DEFAULT_REVIEW_MIN_LINES, reviewPolicy, riskyPaths } from './lib/review-policy.mjs';

const card = (extra = {}) => ({ id: 'k1', title: 'обычная задача', note: 'Задача: tasks/x.md', label: null, priority: 'low', ...extra });
const uiCard = card({ title: 'поправить вёрстку экрана' });

describe('reviewPolicy: политика ревью', () => {
  it('9 строк не-UI → без ревью', () => {
    const p = reviewPolicy({ card: card(), changedLines: 9, files: ['src/utils/text.ts'] });
    expect(p.required).toBe(false);
    expect(p.minLines).toBe(DEFAULT_REVIEW_MIN_LINES);
  });

  it('10 строк → ревью', () => {
    expect(reviewPolicy({ card: card(), changedLines: 10 }).required).toBe(true);
  });

  it('UI 3 строки → ревью', () => {
    expect(reviewPolicy({ card: uiCard, changedLines: 3 }).required).toBe(true);
  });

  it('guard.mjs 1 строка → ревью', () => {
    const p = reviewPolicy({ card: card(), changedLines: 1, files: ['scripts/guard.mjs'] });
    expect(p.required).toBe(true);
    expect(p.reasons.join(' ')).toMatch(/гейты/);
  });

  it('деньги и миграции → ревью', () => {
    expect(reviewPolicy({ changedLines: 2, files: ['src/utils/money.ts'] }).required).toBe(true);
    expect(reviewPolicy({ changedLines: 2, files: ['backend/src/main/resources/db/migration/V1__x.sql'] }).required).toBe(true);
  });

  it('reviewMinLines из настроек меняет порог', () => {
    expect(reviewPolicy({ changedLines: 4, settings: { reviewMinLines: 5 } }).required).toBe(false);
    expect(reviewPolicy({ changedLines: 5, settings: { reviewMinLines: 5 } }).required).toBe(true);
  });

  it('высокая критичность требует ревью даже на 3 строках', () => {
    const p = reviewPolicy({ card: card({ priority: 'high' }), changedLines: 3 });
    expect(p.required).toBe(true);
    expect(p.reasons.join(' ')).toMatch(/критичность/);
  });

  it('riskyPaths находит гейт, деньги, миграцию и не трогает обычный файл', () => {
    expect(riskyPaths(['scripts/flow.mjs', 'src/utils/money.ts', 'db/migration/V2.sql', 'src/utils/text.ts'])).toHaveLength(3);
  });
});
