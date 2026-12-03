import type { Ingredient, Recipe } from '../types';

import { mockError } from './mockCatalog';
import { recipes, products } from './mockState';

/**
 * Задача recipe-ingredient-resolution (tasks/recipe-ingredient-resolution.md), подзадача 8.
 *
 * Mock-паритет экрана «Разобрать». Логика повторяет бэкенд по смыслу, но проще:
 * раз строки рецепта в моке уже привязаны к продуктам, «нерешённых» из них не
 * получится — поэтому парсера здесь нет, а статус выводится из совпадения имени.
 *
 * Зачем это нужно: без mock-паритета экран в демо-режиме был бы пустым, и e2e
 * не смогли бы проверить четыре действия карточки.
 */

export type ResolutionStatus = 'RESOLVED' | 'SUGGESTED' | 'UNRESOLVED';

export interface ResolutionOccurrence {
  recipeId: string;
  recipeName: string;
  raw: string;
  amount: number;
}

export interface ResolutionItem {
  nameNorm: string;
  displayName: string;
  occurrences: ResolutionOccurrence[];
  usageCount: number;
  status: ResolutionStatus;
  suggestedIngredientId: string | null;
  suggestedIngredientName: string | null;
  suggestedUnit: string | null;
  suggestedAmount: number | null;
  confidence: number;
  vagueness: string;
}

export interface ResolutionSummary {
  total: number;
  resolved: number;
  suggested: number;
  unresolved: number;
  percentResolved: number;
}

export interface ResolutionReport {
  summary: ResolutionSummary;
  items: ResolutionItem[];
}

const norm = (s: string): string =>
  s.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9\s-]/gi, ' ').replace(/\s+/g, ' ').trim();

/** Кэш ручных решений в памяти мока: нормализованное имя → id продукта. */
const manualMapping = new Map<string, string>();

export function resetMockResolution(): void {
  manualMapping.clear();
}

/**
 * Прогон разбора по всем рецептам мока.
 * Точное совпадение имени продукта → RESOLVED, иначе → UNRESOLVED.
 */
export function buildResolutionReport(): ResolutionReport {
  const byName = new Map<string, ResolutionOccurrence[]>();

  for (const r of recipes as Recipe[]) {
    for (const ri of r.ingredients ?? []) {
      const ing = products.find((p: Ingredient) => String(p.id) === String(ri.ingredientId));
      const rawName = ing?.name ?? `#${ri.ingredientId}`;
      const key = norm(rawName);
      if (!key) continue;
      const list = byName.get(key) ?? [];
      list.push({
        recipeId: String(r.id),
        recipeName: r.name,
        raw: rawName,
        amount: Number(ri.amount) || 0,
      });
      byName.set(key, list);
    }
  }

  const items: ResolutionItem[] = [];
  let resolved = 0;
  let suggested = 0;
  let unresolved = 0;

  for (const [key, occ] of byName) {
    const manual = manualMapping.get(key);
    const product = manual
      ? products.find((p: Ingredient) => String(p.id) === manual)
      : products.find((p: Ingredient) => norm(p.name) === key);

    let status: ResolutionStatus;
    if (product) {
      status = 'RESOLVED';
      resolved++;
    } else if (manual) {
      status = 'UNRESOLVED';
      unresolved++;
    } else {
      status = 'UNRESOLVED';
      unresolved++;
    }

    items.push({
      nameNorm: key,
      displayName: occ[0].raw,
      occurrences: occ,
      usageCount: occ.length,
      status,
      suggestedIngredientId: product ? String(product.id) : null,
      suggestedIngredientName: product ? product.name : null,
      suggestedUnit: product ? String(product.unit) : null,
      suggestedAmount: product ? occ[0].amount : null,
      confidence: product ? 1 : 0,
      vagueness: 'NONE',
    });
  }

  // как на бэкенде: сначала требующие человека, внутри — по частоте
  items.sort((a, b) => {
    const rank = (s: ResolutionStatus) => (s === 'UNRESOLVED' ? 0 : s === 'SUGGESTED' ? 1 : 2);
    const d = rank(a.status) - rank(b.status);
    if (d !== 0) return d;
    if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
    return a.displayName.localeCompare(b.displayName);
  });

  const total = items.length;
  return {
    summary: {
      total,
      resolved,
      suggested,
      unresolved,
      percentResolved: total === 0 ? 100 : Math.round((resolved * 100) / total),
    },
    items,
  };
}

/** Ручное связывание имени с продуктом (действие «выбрать продукт»). */
export function applyMockResolution(externalName: string, nameNorm: string, ingredientId: string) {
  const product = products.find((p: Ingredient) => String(p.id) === String(ingredientId));
  if (!product) {
    throw mockError({
      status: 404,
      title: 'Not found',
      message: 'Not found',
      detail: `Ingredient ${ingredientId} not found`,
    });
  }
  const key = nameNorm && nameNorm.trim() ? nameNorm : norm(externalName);
  manualMapping.set(key, String(product.id));
  return { nameNorm: key, ingredientId: String(product.id), ingredientName: product.name };
}

/** Обработчик маршрутов /admin/resolution. Возвращает undefined, если не его. */
export function tryResolutionRoutes(
  method: string,
  pathname: string,
): { hit: true; result: unknown } | { hit: false } {
  if (!pathname.startsWith('/admin/resolution')) return { hit: false };

  if (method === 'POST' && pathname === '/admin/resolution/run') {
    return { hit: true, result: buildResolutionReport() };
  }
  if (method === 'GET' && pathname === '/admin/resolution') {
    return { hit: true, result: buildResolutionReport() };
  }
  if (method === 'GET' && pathname === '/admin/resolution/summary') {
    return { hit: true, result: buildResolutionReport().summary };
  }
  return { hit: false };
}
