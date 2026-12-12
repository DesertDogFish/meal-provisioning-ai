import { describe, expect, it } from 'vitest';

import { addDays, planWeeklyMenu } from './weeklyMenu';

const RECIPES = [
  { id: 'b1', mealType: 'BREAKFAST' as const },
  { id: 'b2', mealType: 'BREAKFAST' as const },
  { id: 'l1', mealType: 'LUNCH' as const },
  { id: 'd1', mealType: 'DINNER' as const },
];

describe('planWeeklyMenu', () => {
  it('неделя = 7 дней × 4 приёма', () => {
    expect(planWeeklyMenu({ start: '2026-12-28', recipes: RECIPES })).toHaveLength(28);
  });

  it('даты идут подряд через границу месяца и года', () => {
    const slots = planWeeklyMenu({ start: '2026-12-31', days: 2, mealTypes: ['BREAKFAST'], recipes: RECIPES });
    expect(slots.map((s) => s.date)).toEqual(['2026-12-31', '2027-01-01']);
  });

  it('сначала блюдо своего приёма, повтор - только после круга', () => {
    const slots = planWeeklyMenu({ start: '2026-12-12', days: 5, mealTypes: ['BREAKFAST'], recipes: RECIPES });
    expect(slots.map((s) => s.recipeId)).toEqual(['b1', 'b2', 'l1', 'd1', 'b1']);
  });

  it('avoidRepeats=false - просто по кругу', () => {
    const slots = planWeeklyMenu({ start: '2026-12-12', days: 3, mealTypes: ['BREAKFAST'], recipes: [RECIPES[0]], avoidRepeats: false });
    expect(slots.map((s) => s.recipeId)).toEqual(['b1', 'b1', 'b1']);
  });

  it('пустой каталог - слоты без блюда, а не падение', () => {
    expect(planWeeklyMenu({ start: '2026-12-12', days: 1, mealTypes: ['LUNCH'], recipes: [] }))
      .toEqual([{ date: '2026-12-12', mealType: 'LUNCH', recipeId: null }]);
  });

  it('неверная дата - пустой результат', () => {
    expect(planWeeklyMenu({ start: '12.12.2026', recipes: RECIPES })).toEqual([]);
  });
});

describe('addDays', () => {
  it('через месяц и год', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });
});
