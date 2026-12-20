// Тесты правила ревью (k4156): мелкий не-UI фикс без ревью, UI/гейты/деньги/миграции - ревью.
import { describe, expect, it } from 'vitest';

import { DEFAULT_REVIEW_MIN_LINES, reviewPolicy, riskyPaths } from '../dsh-orchestrator/lib/guard/lib/review-policy.mjs';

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
    expect(reviewPolicy({ changedLines: 2, files: ['src/utils/itogModel.ts'] }).required).toBe(true);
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

  it('riskyPaths: явный список владельцев правил, а не каталог целиком', () => {
    expect(riskyPaths(['scripts/lib/staged-scope.mjs'])).toEqual([]);
    expect(riskyPaths(['scripts/lib/cycle-guard.mjs'])).toEqual(['scripts/lib/cycle-guard.mjs']);
    expect(riskyPaths(['src/utils/itogModel.ts'])).toEqual(['src/utils/itogModel.ts']);
    const risky = riskyPaths([
      'scripts/guard.mjs',
      'scripts/lib/review-policy.mjs',
      'scripts/process-config.json',
      'src/utils/tripDerived.ts',
      'scripts/review/itog-money.mjs',
      'backend/src/main/resources/db/migration/V1__x.sql',
    ]);
    expect(risky).toHaveLength(6);
    expect(riskyPaths(['src/utils/text.ts', 'src/pages/TripPage.tsx'])).toEqual([]);
  });
});

describe('reviewPolicy: перенесено из cycle-guard (Done-карточки)', () => {
  const done = (id, extra = {}) => ({ id, columnId: 'c4', completedAt: '2026-12-16T09:00:00Z', priority: 'low', ...extra });

  it('UI-карточка и карточка high+ в Done без approve - ревью обязательно', () => {
    expect(reviewPolicy({ card: done('k1', { title: 'вёрстка экрана' }) }).required).toBe(true);
    const high = reviewPolicy({ card: done('k2', { priority: 'high' }) });
    expect(high.required).toBe(true);
    expect(high.reasons.join(' ')).toMatch(/критичность high/);
    expect(reviewPolicy({ card: done('k3', { priority: 'critical' }) }).required).toBe(true);
  });

  it('ниже порога критичности или UI выключен - не обязательно', () => {
    expect(reviewPolicy({ card: done('k1', { priority: 'medium' }) }).required).toBe(false);
    expect(reviewPolicy({ card: done('k1', { priority: 'low' }) }).required).toBe(false);
    expect(reviewPolicy({ card: done('k1', { title: 'вёрстка' }), settings: { reviewRequiredForUi: false } }).required).toBe(false);
  });

  // Фильтры «только Done» и наличие approve остаются у вызывающего (guard).

  it('закрытая до cutover политики карточка - legacy без ревью, после cutover - ревью', () => {
    const settings = { since: '2026-12-16T04:00:00Z', reviewMinLines: 10 };
    const legacy = reviewPolicy({ card: done('k1', { completedAt: '2026-12-16T03:54:30Z' }), changedLines: 12, files: ['scripts/guard.mjs'], settings });
    expect(legacy.required).toBe(false);
    expect(legacy.legacy).toBe(true);
    const fresh = reviewPolicy({ card: done('k2', { completedAt: '2026-12-16T09:00:00Z' }), changedLines: 12, files: ['scripts/guard.mjs'], settings });
    expect(fresh.required).toBe(true);
  });
});
