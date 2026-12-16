/// <reference types="vitest/globals" />
/**
 * Mock-паритет экрана «Разобрать» (api/mockResolution.ts).
 *
 * Что проверяем: демо-набор даёт осмысленный экран, ручное связывание убирает
 * название из очереди, а похожее само по себе не применяется — ровно те же
 * правила, что у бэкенда.
 */
import { describe, it, expect, beforeEach } from 'vitest';

import {
  applyMockDecision,
  applyMockResolution,
  buildResolutionReport,
  clearMockDecision,
  mockDecisions,
  resetMockResolution,
  tryResolutionRoutes,
} from './mockResolution';
import { products } from './mockState';

beforeEach(() => resetMockResolution());

describe('mockResolution — отчёт разбора', () => {
  it('отдаёт сводку, где суммы категорий сходятся с total', () => {
    const r = buildResolutionReport();
    expect(r.summary.total).toBe(r.items.length);
    expect(r.summary.resolved + r.summary.suggested + r.summary.unresolved + (r.summary.rejected ?? 0))
      .toBe(r.summary.total);
    expect(r.summary.percentResolved).toBe(
      Math.round((r.summary.resolved * 100) / Math.max(1, r.summary.total)),
    );
  });

  it('карточки отсортированы: сначала требующие человека', () => {
    const r = buildResolutionReport();
    const rank = (s: string) => (s === 'UNRESOLVED' ? 0 : s === 'SUGGESTED' ? 1 : 2);
    const ranks = r.items.map((i) => rank(i.status));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });

  it('демо-названия попадают в отчёт и у них есть примеры написаний', () => {
    const r = buildResolutionReport();
    const grechka = r.items.find((i) => i.nameNorm === 'крупа гречневая');
    expect(grechka).toBeTruthy();
    expect(grechka!.usageCount).toBeGreaterThan(1);
    expect((grechka!.variants ?? []).length).toBeGreaterThan(1);
  });

  it('у названия без кандидатов — только предложение «создать»', () => {
    const r = buildResolutionReport();
    const truffle = r.items.find((i) => i.nameNorm === 'трюфель черный');
    expect(truffle).toBeTruthy();
    expect(truffle!.similar?.every((c) => c.isNew)).toBe(true);
  });

  it('«приправа универсальная» — «по вкусу» = 0, продукт присутствует', () => {
    const r = buildResolutionReport();
    const season = r.items.find((i) => i.nameNorm === 'приправа универсальная');
    expect(season).toBeTruthy();
    expect(season!.vagueness).toBe('NONE');
    expect(season!.occurrences.every((o) => o.amount === 0)).toBe(true);
    expect(season!.status).not.toBe('REJECTED');
  });
});

describe('mockResolution — решения человека', () => {
  it('ручное связывание переводит название в RESOLVED', () => {
    const before = buildResolutionReport();
    const target = before.items.find((i) => i.status !== 'RESOLVED')!;
    const product = products[0];
    applyMockResolution(target.displayName, target.nameNorm, String(product.id));
    const after = buildResolutionReport();
    const updated = after.items.find((i) => i.nameNorm === target.nameNorm)!;
    expect(updated.status).toBe('RESOLVED');
    expect(String(updated.suggestedIngredientId)).toBe(String(product.id));
    expect(after.summary.resolved).toBe(before.summary.resolved + 1);
  });

  it('несуществующий продукт — 404, а не молчаливое «связано»', () => {
    expect(() => applyMockResolution('соль', 'соль', 'nope')).toThrow();
  });

  it('k1697: отклонённое название остаётся в отчёте без кандидатов, но возвращается', () => {
    const before = buildResolutionReport();
    const target = before.items.find((i) => i.status !== 'RESOLVED')!;
    applyMockDecision(target.nameNorm, target.displayName, 'REJECTED');
    const after = buildResolutionReport();
    const item = after.items.find((i) => i.nameNorm === target.nameNorm)!;
    expect(item.status).toBe('REJECTED');
    expect(item.similar).toEqual([]);
    expect(item.suggestedIngredientId).toBeNull();
    expect(after.summary.rejected).toBe(1);
    expect(mockDecisions().map((d) => d.decision)).toContain('REJECTED');

    clearMockDecision(target.nameNorm, 'REJECTED');
    const restored = buildResolutionReport().items.find((i) => i.nameNorm === target.nameNorm)!;
    expect(restored.status).not.toBe('REJECTED');
    expect(buildResolutionReport().summary.rejected).toBe(0);
  });

  it('decidedAt: ручная связь отдаёт время решения, а точное совпадение - без времени', () => {
    const before = buildResolutionReport();
    const exact = before.items.find((i) => i.status === 'RESOLVED' && !i.decidedAt);
    expect(exact, 'точное совпадение без записи решения').toBeTruthy();

    const target = before.items.find((i) => i.status !== 'RESOLVED')!;
    applyMockResolution(target.displayName, target.nameNorm, String(products[0].id));
    const after = buildResolutionReport().items.find((i) => i.nameNorm === target.nameNorm)!;
    expect(after.decidedAt).toBeTruthy();
    expect(Number.isNaN(Date.parse(after.decidedAt!))).toBe(false);
  });

  it('decidedAt: отклонение несёт время строки решения, снятие - снова пусто', () => {
    const target = buildResolutionReport().items.find((i) => i.status !== 'RESOLVED')!;
    const row = applyMockDecision(target.nameNorm, target.displayName, 'REJECTED');

    const rejected = buildResolutionReport().items.find((i) => i.nameNorm === target.nameNorm)!;
    expect(rejected.status).toBe('REJECTED');
    expect(rejected.decidedAt).toBe(new Date(row.updatedAt).toISOString());

    clearMockDecision(target.nameNorm, 'REJECTED');
    const restored = buildResolutionReport().items.find((i) => i.nameNorm === target.nameNorm)!;
    expect(restored.decidedAt ?? null).toBeNull();
  });

  it('маршруты: отчёт, apply и решения по названиям', () => {
    expect(tryResolutionRoutes('GET', '/admin/resolution').hit).toBe(true);
    expect(tryResolutionRoutes('POST', '/admin/resolution/run').hit).toBe(true);
    expect(tryResolutionRoutes('GET', '/admin/resolution/summary').hit).toBe(true);
    expect(tryResolutionRoutes('GET', '/admin/resolution/decisions').hit).toBe(true);
    expect(tryResolutionRoutes('PUT', '/admin/resolution/decisions', {
      nameNorm: 'соль', externalName: 'Соль', decision: 'REJECTED',
    }).hit).toBe(true);
    expect(tryResolutionRoutes(
      'DELETE', '/admin/resolution/decisions', undefined,
      '/admin/resolution/decisions?nameNorm=%D1%81%D0%BE%D0%BB%D1%8C&decision=REJECTED',
    ).hit).toBe(true);
    expect(tryResolutionRoutes('GET', '/admin/products').hit).toBe(false);
  });
});
