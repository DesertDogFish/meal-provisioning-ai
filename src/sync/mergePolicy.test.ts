import { describe, expect, it } from 'vitest';

import type { CompositionItem, CompositionSubstitution } from '../api/client';

import {
  decide,
  mergeActual,
  mergeBought,
  mergeComposition,
  mergeMealPatch,
  sameAmount,
  sameCompositionItem,
} from './mergePolicy';

/**
 * Чистое ядро автосолва (tasks/offline-sync-autosolve.md): офлайн-правка
 * побеждает по СВОИМ ключам и не откатывает чужие. Без Dexie, HTTP и часов.
 */

type V = { amount?: number | null };
const item = (ingredientId: string, amount: number, state = 'EXTRA'): CompositionItem => ({
  ingredientId,
  name: `n-${ingredientId}`,
  unit: 'KG',
  effectiveAmount: amount,
  state: state as CompositionItem['state'],
  ratio: state === 'SCALED' ? amount : null,
  kcalTotal: 0,
});
const side = (items: CompositionItem[], substitutions: CompositionSubstitution[] = []) => ({
  items,
  substitutions,
});

describe('decide — канон слияния по ключам', () => {
  it('разные ключи: локальная правка A и серверная правка B — живы обе', () => {
    const base = new Map<string, V>([
      ['A', { amount: 1 }],
      ['B', { amount: 1 }],
    ]);
    const local = new Map<string, V>([
      ['A', { amount: 2 }],
      ['B', { amount: 1 }],
    ]);
    const server = new Map<string, V>([
      ['A', { amount: 1 }],
      ['B', { amount: 3 }],
    ]);
    const d = decide(base, local, server, sameAmount);
    expect(d.get('A')).toBe('local');
    expect(d.get('B')).toBe('server');
  });

  it('один ключ: local wins, даже если сервер тоже менял', () => {
    const base = new Map<string, V>([['A', { amount: 1 }]]);
    const local = new Map<string, V>([['A', { amount: 2 }]]);
    const server = new Map<string, V>([['A', { amount: 3 }]]);
    expect(decide(base, local, server, sameAmount).get('A')).toBe('local');
  });

  it('локальное удаление: ключ убирается, даже если сервер его менял', () => {
    const base = new Map<string, V>([['A', { amount: 1 }]]);
    const local = new Map<string, V>();
    const server = new Map<string, V>([['A', { amount: 5 }]]);
    expect(decide(base, local, server, sameAmount).get('A')).toBe('local');
  });

  it('серверное удаление при нетронутом локально ключе: остаётся удалённым', () => {
    const base = new Map<string, V>([['A', { amount: 1 }]]);
    const local = new Map<string, V>([['A', { amount: 1 }]]);
    const server = new Map<string, V>();
    expect(decide(base, local, server, sameAmount).get('A')).toBe('server');
  });

  it('сервер добавил ключ, локально не трогали — сохраняется', () => {
    const base = new Map<string, V>();
    const local = new Map<string, V>();
    const server = new Map<string, V>([['C', { amount: 9 }]]);
    expect(decide(base, local, server, sameAmount).get('C')).toBe('server');
  });

  it('нет базы: всё локальное считается изменённым (применяем как есть)', () => {
    const base = new Map<string, V>();
    const local = new Map<string, V>([['A', { amount: 2 }]]);
    const server = new Map<string, V>([['A', { amount: 1 }]]);
    expect(decide(base, local, server, sameAmount).get('A')).toBe('local');
  });

  it('float: 0.30000000004 и 0.3 — «не менял»', () => {
    const base = new Map<string, V>([['A', { amount: 0.3 }]]);
    const local = new Map<string, V>([['A', { amount: 0.30000000004 }]]);
    const server = new Map<string, V>([['A', { amount: 0.7 }]]);
    expect(decide(base, local, server, sameAmount).get('A')).toBe('server');
  });
});

describe('mergeComposition — тело PUT и счётчики решений', () => {
  const baseItems = [item('salt', 10), item('oil', 100), item('rice', 200)];
  const localItems = [item('salt', 10), item('oil', 80), item('rice', 200)];
  const serverItems = [item('oil', 100), item('rice', 200), item('pepper', 5)];

  it('берёт локальное масло, серверный перец, серверное удаление соли', () => {
    const res = mergeComposition(side(baseItems), side(localItems), side(serverItems));
    const ids = res.body.items.map((it) => String(it.ingredientId));
    expect(ids).not.toContain('salt'); // сервер удалил, локально не меняли
    expect(ids).toContain('pepper'); // сервер добавил
    const oil = res.body.items.find((it) => String(it.ingredientId) === 'oil');
    expect(oil?.state).toBe('EXTRA');
    expect(oil?.amount).toBeCloseTo(80, 6);
    expect(res.decisions).toMatchObject({ keptServer: 2, tookLocal: 1, removedLocal: 0 });
    expect(res.decisions.tookLocalKeys).toEqual(['oil']);
    // Сервер масло не менял (100 = база) — это не конфликт, а просто моя правка.
    expect(res.decisions.conflictKeys).toEqual([]);
  });

  it('оба устройства меняли один ключ — он попадает в conflictKeys', () => {
    const res = mergeComposition(
      side([item('oil', 100)]),
      side([item('oil', 80)]),
      side([item('oil', 70)]),
    );
    expect(res.decisions.tookLocalKeys).toEqual(['oil']);
    expect(res.decisions.conflictKeys).toEqual(['oil']);
  });

  it('RECIPE/SCALED/EXTRA/EXCLUDED и замены переживают round-trip', () => {
    const base: CompositionItem[] = [
      item('a', 0, 'RECIPE'),
      item('b', 2, 'SCALED'),
      item('c', 30, 'EXTRA'),
      item('d', 5, 'EXCLUDED'),
    ];
    const local: CompositionItem[] = base.map((r) => ({ ...r }));
    const subs: CompositionSubstitution[] = [
      { id: 's1', fromIngredientId: 'a', fromName: 'A', toIngredientId: 'b', toName: 'B', ratio: 2 },
    ];
    const res = mergeComposition(side(base), side(local), side(base, subs));
    expect(res.body.items.map((it) => it.state)).toEqual(['RECIPE', 'SCALED', 'EXTRA', 'EXCLUDED']);
    expect(res.body.items.find((it) => String(it.ingredientId) === 'b')?.ratio).toBeCloseTo(2, 6);
    expect(res.body.items.find((it) => String(it.ingredientId) === 'c')?.amount).toBeCloseTo(30, 6);
    expect(res.body.substitutions).toHaveLength(1);
    expect(res.body.substitutions[0].fromIngredientId).toBe('a');
    expect(res.body.substitutions[0].toIngredientId).toBe('b');
  });

  it('локальная замена побеждает по своему from-ключу, серверная чужая остаётся', () => {
    const baseSubs: CompositionSubstitution[] = [
      { id: 's1', fromIngredientId: 'a', fromName: 'A', toIngredientId: 'b', toName: 'B', ratio: 1 },
      { id: 's2', fromIngredientId: 'c', fromName: 'C', toIngredientId: 'd', toName: 'D', ratio: 1 },
    ];
    const localSubs: CompositionSubstitution[] = [
      { id: 's1', fromIngredientId: 'a', fromName: 'A', toIngredientId: 'z', toName: 'Z', ratio: 1 },
      { id: 's2', fromIngredientId: 'c', fromName: 'C', toIngredientId: 'd', toName: 'D', ratio: 1 },
    ];
    const serverSubs: CompositionSubstitution[] = [
      { id: 's1', fromIngredientId: 'a', fromName: 'A', toIngredientId: 'b', toName: 'B', ratio: 1 },
      { id: 's2', fromIngredientId: 'c', fromName: 'C', toIngredientId: 'q', toName: 'Q', ratio: 1 },
    ];
    const res = mergeComposition(side([], baseSubs), side([], localSubs), side([], serverSubs));
    const byFrom = new Map(res.body.substitutions.map((s) => [String(s.fromIngredientId), s]));
    expect(byFrom.get('a')?.toIngredientId).toBe('z'); // local wins
    expect(byFrom.get('c')?.toIngredientId).toBe('q'); // server wins
  });

  it('конфликт помечается только там, где обе стороны меняли ключ', () => {
    // масло: я поменял, сервер не трогал → не конфликт;
    // соль: я не трогал, сервер удалил → серверная сторона;
    // перец: добавил только сервер → серверная сторона.
    const res = mergeComposition(
      side([item('oil', 100), item('salt', 10)]),
      side([item('oil', 80), item('salt', 10)]),
      side([item('oil', 100)]),
    );
    expect(res.decisions.conflictKeys).toEqual([]);
  });

  it('повторный merge того же входа даёт то же тело (идемпотентность)', () => {
    const first = mergeComposition(side(baseItems), side(localItems), side(serverItems)).body;
    const second = mergeComposition(side(baseItems), side(localItems), side(serverItems)).body;
    expect(second).toEqual(first);
  });
});

describe('sameCompositionItem — таблица из autosolve', () => {
  it('RECIPE/EXCLUDED сравниваются только по state', () => {
    expect(sameCompositionItem(item('a', 1, 'RECIPE'), { ...item('a', 99, 'RECIPE') })).toBe(true);
    expect(sameCompositionItem(item('a', 0, 'EXCLUDED'), item('a', 0, 'RECIPE'))).toBe(false);
  });
  it('EXTRA — amount с точностью 1e-6', () => {
    expect(sameCompositionItem(item('a', 0.3), item('a', 0.30000000004))).toBe(true);
    expect(sameCompositionItem(item('a', 0.3), item('a', 0.31))).toBe(false);
  });
  it('SCALED — ratio; у одного null — по effectiveAmount', () => {
    const a = { ...item('a', 2, 'SCALED'), ratio: 2 };
    const b = { ...item('a', 2, 'SCALED'), ratio: 2 };
    expect(sameCompositionItem(a, b)).toBe(true);
    const noRatio = { ...item('a', 2, 'SCALED'), ratio: null as number | null };
    expect(sameCompositionItem(noRatio, { ...item('a', 2.0000001, 'SCALED'), ratio: null })).toBe(true);
    expect(sameCompositionItem(a, { ...item('a', 3, 'SCALED'), ratio: 3 })).toBe(false);
  });
});

describe('mergeBought / mergeActual', () => {
  it('«взято»: локально нетронутую серверную галочку не воскрешаем при серверном удалении', () => {
    // base = [a, b]; локально снят a (правка), b не трогали; сервер удалил b и добавил c.
    const out = mergeBought(['a', 'b'], ['b'], ['a', 'c']);
    expect(out.sort()).toEqual(['c']);
  });

  it('«взято»: серверную галочку, которую локально не трогали, оставляем', () => {
    expect(mergeBought([], ['a'], ['a', 'b']).sort()).toEqual(['a', 'b']);
  });

  it('факт: серверный ключ без локальной правки не теряется, локальная сумма сохраняется', () => {
    const base = new Map([['oil', { amount: 100, unit: 'KG' }]]);
    const local = new Map([['oil', { amount: 80, unit: 'KG' }]]);
    const server = new Map([
      ['oil', { amount: 100, unit: 'KG' }],
      ['salt', { amount: 10, unit: 'KG' }],
    ]);
    const out = mergeActual(base, local, server);
    expect(out.get('oil')?.amount).toBe(80);
    expect(out.get('salt')?.amount).toBe(10);
  });
});

describe('mergeMealPatch', () => {
  it('берёт серверные поля + реально изменённые патчем', () => {
    const base = { mealType: 'BREAKFAST', recipeId: 'r1', sortOrder: 1 };
    const patch = { mealType: 'LUNCH', recipeId: 'r1', sortOrder: 1 };
    const server = { mealType: 'BREAKFAST', recipeId: 'r2', sortOrder: 3 };
    const out = mergeMealPatch(base, patch, server);
    expect(out.mealType).toBe('LUNCH'); // трогал я
    expect(out.recipeId).toBe('r2'); // не трогал — сервер
    expect(out.sortOrder).toBe(3);
  });
});
