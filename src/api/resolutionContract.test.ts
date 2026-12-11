/**
 * CONTRACT-RESOLUTION: экран «Разобрать» mock ↔ real (карточка k1697, срез 1).
 *
 * Что закрепляем: элемент разбора отдаёт наружу `status` (включая AUTO_LINKED)
 * и реальный `confidence`, сводка — аддитивный `autoLinked`, а мок повторяет
 * ту же форму и ту же лестницу статусов, что сервер.
 *
 * Эталон формы — исходники бэкенда, а не пересказ в комментарии:
 *   • `IngredientMatcher.Status` — значения статусов;
 *   • `RecipeResolutionService.ResolutionItem/ResolutionSummary` — поля DTO;
 *   • `@Value(...auto-link-threshold:0.95)` — порог автосвязывания.
 * Поэтому тест падает, если серверный контракт меняется, а мок/типы — нет.
 *
 * Запуск: `npm run test:contract` или `npx vitest run src/api/resolutionContract.test.ts`.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, it, expect } from 'vitest';

import type { Ingredient } from '../types';
import { RESOLUTION_STATUSES } from '../types/resolution';
import { isActionable, outcomeForExactMatch } from '../utils/resolutionView';

import {
  AUTO_LINK_THRESHOLD,
  buildResolutionReport,
  classifyResolutionStatus,
} from './mockResolution';
import { products } from './mockState';

const ROOT = process.cwd();
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');

const MATCHER_SRC = read('backend/src/main/java/com/provision/service/ingredient/IngredientMatcher.java');
const SERVICE_SRC = read('backend/src/main/java/com/provision/service/ingredient/RecipeResolutionService.java');
const TYPES_SRC = read('src/types/resolution.ts');

/** Тело Java-объявления с балансировкой фигурных скобок (Javadoc-скобки сбалансированы). */
function javaBody(src: string, marker: string, openChar: '{' | '(', closeChar: '}' | ')'): string {
  const start = src.indexOf(marker);
  if (start < 0) throw new Error(`не найдено: ${marker}`);
  const open = src.indexOf(openChar, start + marker.length - 1);
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === openChar) depth += 1;
    else if (src[i] === closeChar) {
      depth -= 1;
      if (depth === 0) return src.slice(open + 1, i);
    }
  }
  throw new Error(`не закрыто: ${marker}`);
}

/** Константы Java-enum в порядке объявления (комментарии вырезаны). */
function javaEnumValues(src: string, name: string): string[] {
  const body = javaBody(src, `enum ${name}`, '{', '}')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
  return [...body.matchAll(/\b([A-Z][A-Z0-9_]+)\b/g)].map((m) => m[1]);
}

/** Компоненты Java-record по именам (типы и аннотации отбрасываются). */
function javaRecordComponents(src: string, name: string): string[] {
  const body = javaBody(src, `record ${name}(`, '(', ')')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
  const parts: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of body) {
    if ('(<[{'.includes(ch)) depth += 1;
    else if (')>]}'.includes(ch)) depth -= 1;
    if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  parts.push(cur);
  return parts
    .map((p) => p.replace(/@\w+(\([^)]*\))?/g, '').trim().match(/(\w+)\s*$/)?.[1])
    .filter((x): x is string => Boolean(x));
}

/** Поля TS-интерфейса (комментарии вырезаны). */
function tsInterfaceFields(src: string, name: string): string[] {
  const body = javaBody(src, `export interface ${name} {`, '{', '}')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
  return [...body.matchAll(/^\s*(\w+)(\??)\s*:/gm)].map((m) => m[1]);
}

const REAL_STATUSES = javaEnumValues(MATCHER_SRC, 'Status');
const REAL_ITEM_FIELDS = javaRecordComponents(SERVICE_SRC, 'ResolutionItem');
const REAL_SUMMARY_FIELDS = javaRecordComponents(SERVICE_SRC, 'ResolutionSummary');
const TS_ITEM_FIELDS = tsInterfaceFields(TYPES_SRC, 'ResolutionItem');
const TS_SUMMARY_FIELDS = tsInterfaceFields(TYPES_SRC, 'ResolutionSummary');
const TS_STATUSES: readonly string[] = RESOLUTION_STATUSES;

describe('CONTRACT-RESOLUTION: /admin/resolution mock ↔ real', () => {
  it('статусы: все серверные есть у клиента, DEFERRED — только клиентский', () => {
    expect(REAL_STATUSES.length).toBeGreaterThanOrEqual(4);
    expect(REAL_STATUSES.filter((s) => !TS_STATUSES.includes(s))).toEqual([]);
    expect(TS_STATUSES.filter((s) => !REAL_STATUSES.includes(s))).toEqual(['DEFERRED']);
  });

  it('ResolutionItem: клиентский тип покрывает все поля серверного DTO', () => {
    expect(REAL_ITEM_FIELDS).toEqual(expect.arrayContaining(['nameNorm', 'status', 'confidence']));
    expect(REAL_ITEM_FIELDS.filter((f) => !TS_ITEM_FIELDS.includes(f))).toEqual([]);
    // лишние поля клиента допустимы, но их список должен быть осознанным
    expect(TS_ITEM_FIELDS.filter((f) => !REAL_ITEM_FIELDS.includes(f)).sort())
      .toEqual(['toTaste', 'variants']);
  });

  it('ResolutionSummary: autoLinked сервера есть в типе; deferred — клиентское', () => {
    expect(REAL_SUMMARY_FIELDS).toContain('autoLinked');
    expect(REAL_SUMMARY_FIELDS.filter((f) => !TS_SUMMARY_FIELDS.includes(f))).toEqual([]);
    // rejected теперь есть и на сервере (k1697), клиентским остаётся только deferred
    expect(TS_SUMMARY_FIELDS.filter((f) => !REAL_SUMMARY_FIELDS.includes(f))).toEqual(['deferred']);
  });

  it('порог автосвязывания мока совпадает с @Value бэкенда (0.95)', () => {
    const m = MATCHER_SRC.match(/auto-link-threshold:([0-9.]+)/);
    expect(m).toBeTruthy();
    expect(AUTO_LINK_THRESHOLD).toBe(Number(m?.[1]));
  });

  it('лестница статусов: границы 0.75 и 0.95, точное — RESOLVED', () => {
    expect(classifyResolutionStatus(true, 0)).toBe('RESOLVED');
    expect(classifyResolutionStatus(false, 1)).toBe('AUTO_LINKED');
    expect(classifyResolutionStatus(false, AUTO_LINK_THRESHOLD)).toBe('AUTO_LINKED');
    expect(classifyResolutionStatus(false, 0.94)).toBe('SUGGESTED');
    expect(classifyResolutionStatus(false, 0.75)).toBe('SUGGESTED');
    expect(classifyResolutionStatus(false, 0.74)).toBe('UNRESOLVED');
  });

  it('мок-отчёт держит полную форму DTO и сумму категорий', () => {
    const report = buildResolutionReport();
    expect(report.items.length).toBeGreaterThan(0);
    for (const item of report.items) {
      for (const field of REAL_ITEM_FIELDS) expect(item).toHaveProperty(field);
      expect(TS_STATUSES).toContain(item.status);
      expect(typeof item.confidence).toBe('number');
      expect(item.confidence).toBeGreaterThanOrEqual(0);
      expect(item.confidence).toBeLessThanOrEqual(1);
    }
    for (const field of REAL_SUMMARY_FIELDS) expect(report.summary).toHaveProperty(field);
    expect(report.summary.resolved + report.summary.suggested + report.summary.unresolved)
      .toBe(report.summary.total);
    expect(report.summary.autoLinked).toBeGreaterThanOrEqual(0);
    expect(report.summary.autoLinked).toBeLessThanOrEqual(report.summary.suggested);
    expect(report.items.filter((i) => i.status === 'RESOLVED').length)
      .toBe(report.summary.resolved);
  });

  it('AUTO_LINKED доезжает из мока наружу с confidence и НЕ применяется молча', () => {
    // синтетический продукт каталога: одна буква отличается от демо-названия
    const near: Ingredient = { ...products[0], id: 'contract-near', name: 'Специи для плова узбекскиe' };
    const report = buildResolutionReport([...products, near]);
    const item = report.items.find((i) => i.nameNorm === 'специи для плова узбекские');
    expect(item).toBeTruthy();
    expect(item?.status).toBe('AUTO_LINKED');
    expect(item?.confidence).toBeGreaterThanOrEqual(AUTO_LINK_THRESHOLD);
    expect(item?.confidence).toBeLessThan(1);
    expect(item?.suggestedIngredientId).toBe('contract-near');
    // аддитивная сводка: AUTO_LINKED считается и в autoLinked, и в suggested
    expect(report.summary.autoLinked).toBeGreaterThanOrEqual(1);
    expect(report.summary.suggested).toBeGreaterThanOrEqual(report.summary.autoLinked ?? 0);
    // предложение, а не решение: карточка остаётся в работе, автоприменения нет
    expect(item?.status).not.toBe('RESOLVED');
    expect(item && isActionable(item)).toBe(true);
    expect(item && outcomeForExactMatch(item).action).toBe('VIEW');
  });

  it('порядок карточек как на бэкенде: UNRESOLVED → SUGGESTED → AUTO_LINKED → RESOLVED', () => {
    const near: Ingredient = { ...products[0], id: 'contract-near', name: 'Специи для плова узбекскиe' };
    const rank = (s: string) => (s === 'UNRESOLVED' ? 0 : s === 'SUGGESTED' ? 1 : s === 'AUTO_LINKED' ? 2 : 3);
    const ranks = buildResolutionReport([...products, near]).items.map((i) => rank(i.status));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });
});
