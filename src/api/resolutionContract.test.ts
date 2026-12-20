/// <reference types="vitest/globals" />
/**
 * CONTRACT-RESOLUTION: экран «Разобрать» mock ↔ real (k4216). Эталон формы — JSON-схема
 * resolutionContract.schema.json, а НЕ исходники бэкенда (совет #15): схема держит DTO,
 * клиентские расширения и таблицу null/''. Мок-сид содержит пару почти-дублей (совет #12).
 * Запуск: npm run test:contract или npx vitest run src/api/resolutionContract.test.ts.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { beforeEach, describe, expect, it } from 'vitest';

import { RESOLUTION_STATUSES } from '../types/resolution';
import { countResolution, isActionable, itemsForTab, outcomeForExactMatch } from '../utils/resolutionView';

import {
  AUTO_LINK_THRESHOLD,
  applyMockDecision,
  buildResolutionReport,
  classifyResolutionStatus,
  mockDecisions,
  resetMockResolution,
  tryResolutionRoutes,
} from './mockResolution';
import { products } from './mockState';

const ROOT = process.cwd();
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');
const TYPES_SRC = read('src/types/resolution.ts');
const SCHEMA = JSON.parse(read('src/api/resolutionContract.schema.json')) as ContractSchema;

beforeEach(() => resetMockResolution());

type JsonType = 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';

interface JsonSchemaNode {
  $ref?: string;
  type?: JsonType | JsonType[];
  enum?: unknown[];
  minimum?: number;
  maximum?: number;
  required?: string[];
  properties?: Record<string, JsonSchemaNode>;
  items?: JsonSchemaNode;
  additionalProperties?: boolean;
}

interface NullSemanticsRow {
  field: string;
  null: string;
  empty: string;
  absent: string;
}

interface ContractSchema extends JsonSchemaNode {
  'x-autoLinkThreshold': number;
  'x-clientExtensions': { statuses: string[]; fields: Record<string, string[]> };
  'x-nullSemantics': NullSemanticsRow[];
  $defs: Record<string, JsonSchemaNode>;
}

/** Тело объявления с балансировкой скобок (JSDoc-скобки в файле сбалансированы). */
function blockBody(src: string, marker: string): string {
  const start = src.indexOf(marker);
  if (start < 0) throw new Error(`не найдено: ${marker}`);
  const open = src.indexOf('{', start + marker.length - 1);
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(open + 1, i);
    }
  }
  throw new Error(`не закрыто: ${marker}`);
}

/** Поля TS-интерфейса: имя, необязательность, текст типа (комментарии вырезаны). */
function tsInterfaceFields(src: string, name: string): Array<{ name: string; optional: boolean; type: string }> {
  const body = blockBody(src, `export interface ${name} {`)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
  const fields: Array<{ name: string; optional: boolean; type: string }> = [];
  for (const line of body.split('\n')) {
    const m = line.match(/^\s*(\w+)(\??):\s*(.+?);?\s*$/);
    if (m) fields.push({ name: m[1], optional: m[2] === '?', type: m[3] });
  }
  return fields;
}

function matchesType(value: unknown, type: JsonType): boolean {
  switch (type) {
    case 'null': return value === null;
    case 'array': return Array.isArray(value);
    case 'object': return value !== null && typeof value === 'object' && !Array.isArray(value);
    case 'integer': return typeof value === 'number' && Number.isInteger(value);
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'boolean': return typeof value === 'boolean';
    case 'string': return typeof value === 'string';
  }
}

function describeValue(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function typeErrors(value: unknown, node: JsonSchemaNode, path: string): string[] {
  const errors: string[] = [];
  if (node.type) {
    const types = Array.isArray(node.type) ? node.type : [node.type];
    if (!types.some((t) => matchesType(value, t))) errors.push(`${path}: ожидался ${types.join('|')}, получено ${describeValue(value)}`);
  }
  if (node.enum && !node.enum.some((v) => v === value)) errors.push(`${path}: значение ${JSON.stringify(value)} вне enum`);
  if (typeof value === 'number') {
    if (node.minimum != null && value < node.minimum) errors.push(`${path}: ${value} < ${node.minimum}`);
    if (node.maximum != null && value > node.maximum) errors.push(`${path}: ${value} > ${node.maximum}`);
  }
  return errors;
}

function objectErrors(value: unknown, node: JsonSchemaNode, schema: ContractSchema, path: string): string[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return [];
  const obj = value as Record<string, unknown>;
  const errors: string[] = [];
  for (const key of node.required ?? []) if (!(key in obj)) errors.push(`${path}: нет обязательного поля ${key}`);
  for (const [key, child] of Object.entries(obj)) {
    const prop = node.properties?.[key];
    if (prop) errors.push(...schemaErrors(child, prop, schema, `${path}.${key}`));
    else if (node.additionalProperties === false) errors.push(`${path}: лишнее поле ${key}`);
  }
  return errors;
}

function arrayErrors(value: unknown, node: JsonSchemaNode, schema: ContractSchema, path: string): string[] {
  if (!Array.isArray(value) || !node.items) return [];
  const items = node.items;
  return value.flatMap((child, index) => schemaErrors(child, items, schema, `${path}[${index}]`));
}

/** Поддерживаемое подмножество: $ref, type, enum, required, properties, items, additionalProperties, min/max. */
function schemaErrors(value: unknown, node: JsonSchemaNode, schema: ContractSchema, path = '$'): string[] {
  if (node.$ref) {
    const target = schema.$defs[node.$ref.replace('#/$defs/', '')];
    return target ? schemaErrors(value, target, schema, path) : [`${path}: неизвестная ссылка ${node.$ref}`];
  }
  return [...typeErrors(value, node, path), ...objectErrors(value, node, schema, path), ...arrayErrors(value, node, schema, path)];
}
const DEF_BY_TS: Record<string, string> = {
  ResolutionItem: 'item',
  ResolutionSummary: 'summary',
  ResolutionOccurrence: 'occurrence',
  ResolutionCandidate: 'candidate',
  ResolutionDecisionDto: 'decision',
};
const TS_BY_DEF: Record<string, string> = Object.fromEntries(Object.entries(DEF_BY_TS).map(([ts, def]) => [def, ts]));
const REQUEST_CONTEXTS = ['ApplyRequest', 'DecisionRequest'];

function splitField(field: string): [string, string] {
  const dot = field.indexOf('.');
  return [field.slice(0, dot), field.slice(dot + 1)];
}

/** Ячейка «запрещено: …» значит, что значение недопустимо; остальное — разрешено с этим смыслом. */
const isForbidden = (cell: string): boolean => cell.startsWith('запрещено');

function fieldOf(obj: object, field: string): { present: boolean; value: unknown } {
  const rec = obj as Record<string, unknown>;
  return { present: field in rec, value: rec[field] };
}

const isTsRow = (row: NullSemanticsRow): boolean => splitField(row.field)[0] in DEF_BY_TS;

describe('CONTRACT-RESOLUTION: форма DTO из JSON-схемы', () => {
  it('TS-типы и схема перечисляют одни и те же поля, клиентские расширения помечены', () => {
    for (const [tsName, defName] of Object.entries(DEF_BY_TS)) {
      const tsFields = tsInterfaceFields(TYPES_SRC, tsName).map((f) => f.name).sort();
      const schemaFields = Object.keys(SCHEMA.$defs[defName].properties ?? {}).sort();
      expect(tsFields, tsName).toEqual(schemaFields);
    }
    for (const [tsName, fields] of Object.entries(SCHEMA['x-clientExtensions'].fields)) {
      const props = Object.keys(SCHEMA.$defs[DEF_BY_TS[tsName]].properties ?? {});
      const tsFields = tsInterfaceFields(TYPES_SRC, tsName).map((f) => f.name);
      for (const field of fields) {
        expect(props, `${tsName}.${field}`).toContain(field);
        expect(tsFields, `${tsName}.${field}`).toContain(field);
      }
    }
  });

  it('статусы: TS-константа = enum схемы, DEFERRED помечен клиентским', () => {
    const schemaStatuses = SCHEMA.$defs.status.enum as string[];
    expect([...RESOLUTION_STATUSES].sort()).toEqual([...schemaStatuses].sort());
    expect(SCHEMA['x-clientExtensions'].statuses).toEqual(['DEFERRED']);
    const server = schemaStatuses.filter((s) => !SCHEMA['x-clientExtensions'].statuses.includes(s));
    expect(server.sort()).toEqual(['AUTO_LINKED', 'REJECTED', 'RESOLVED', 'SUGGESTED', 'UNRESOLVED']);
  });

  it('мок-отчёт и мок-решения валидны по JSON-схеме DTO', () => {
    const report = buildResolutionReport();
    expect(report.items.length).toBeGreaterThan(0);
    expect(schemaErrors(report, SCHEMA, SCHEMA)).toEqual([]);
    applyMockDecision('мука пшеничная', 'Мука пшеничная', 'REJECTED');
    const rows = mockDecisions();
    expect(rows.length).toBe(1);
    expect(schemaErrors(rows[0], SCHEMA.$defs.decision, SCHEMA, '$.decisions[0]')).toEqual([]);
  });

  it('порог автосвязывания мока совпадает с контрактным (0.95)', () => {
    expect(AUTO_LINK_THRESHOLD).toBe(SCHEMA['x-autoLinkThreshold']);
  });

  it('лестница статусов: границы 0.75 и 0.95, точное — RESOLVED', () => {
    expect(classifyResolutionStatus(true, 0)).toBe('RESOLVED');
    expect(classifyResolutionStatus(false, 1)).toBe('AUTO_LINKED');
    expect(classifyResolutionStatus(false, AUTO_LINK_THRESHOLD)).toBe('AUTO_LINKED');
    expect(classifyResolutionStatus(false, 0.94)).toBe('SUGGESTED');
    expect(classifyResolutionStatus(false, 0.75)).toBe('SUGGESTED');
    expect(classifyResolutionStatus(false, 0.74)).toBe('UNRESOLVED');
  });

  it('сводка мока сходится с категориями и total', () => {
    const { summary, items } = buildResolutionReport();
    expect(summary.resolved + summary.suggested + summary.unresolved + (summary.rejected ?? 0)).toBe(summary.total);
    expect(summary.percentResolved).toBe(Math.round((summary.resolved * 100) / Math.max(1, summary.total)));
    expect(summary.autoLinked).toBe(items.filter((i) => i.status === 'AUTO_LINKED').length);
    expect(summary.autoLinked).toBeLessThanOrEqual(summary.suggested);
    expect(summary.resolved).toBe(items.filter((i) => i.status === 'RESOLVED').length);
  });

  it('порядок карточек как на бэкенде: UNRESOLVED → SUGGESTED → AUTO_LINKED → RESOLVED', () => {
    const rank = (s: string) => (s === 'UNRESOLVED' ? 0 : s === 'SUGGESTED' ? 1 : s === 'AUTO_LINKED' ? 2 : 3);
    const ranks = buildResolutionReport().items.map((i) => rank(i.status));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });
});

describe('CONTRACT-RESOLUTION: мок-сид даёт AUTO_LINKED (совет #12)', () => {
  it('пара почти-дублей: AUTO_LINKED-карточка, её вкладка и счётчик не пустые', () => {
    const report = buildResolutionReport();
    const auto = report.items.filter((i) => i.status === 'AUTO_LINKED');
    expect(auto.length).toBeGreaterThanOrEqual(1);
    const item = auto[0];
    expect(item.confidence).toBeGreaterThanOrEqual(AUTO_LINK_THRESHOLD);
    expect(item.confidence).toBeLessThan(1);
    expect(item.suggestedIngredientId).not.toBeNull();
    expect(item.similar?.some((c) => String(c.id) === String(item.suggestedIngredientId))).toBe(true);
    expect(countResolution(report).auto).toBe(auto.length);
    expect(itemsForTab(report, 'match').filter((i) => i.status === 'AUTO_LINKED')).toEqual(auto);
    expect(report.summary.autoLinked).toBe(auto.length);
  });

  it('AUTO_LINKED НЕ применяется молча: карточка остаётся ручной работой', () => {
    const item = buildResolutionReport().items.find((i) => i.status === 'AUTO_LINKED');
    expect(item).toBeTruthy();
    expect(item && isActionable(item)).toBe(true);
    expect(item && outcomeForExactMatch(item).action).toBe('VIEW');
  });
});

describe('CONTRACT-RESOLUTION: таблица null/"" (совет #33)', () => {
  const rows = SCHEMA['x-nullSemantics'];

  it('таблица покрывает каждое nullable/необязательное поле схемы', () => {
    const covered = new Set(rows.map((r) => r.field));
    for (const [defName, def] of Object.entries(SCHEMA.$defs)) {
      if (!TS_BY_DEF[defName]) continue;
      const required = new Set(def.required ?? []);
      for (const [prop, node] of Object.entries(def.properties ?? {})) {
        const types = node.type ? (Array.isArray(node.type) ? node.type : [node.type]) : [];
        const needsRow = types.includes('null') || !required.has(prop);
        expect(covered.has(`${TS_BY_DEF[defName]}.${prop}`) || !needsRow, `${TS_BY_DEF[defName]}.${prop}`).toBe(true);
      }
    }
    for (const row of rows) {
      const [context, field] = splitField(row.field);
      if (context in DEF_BY_TS) expect(Object.keys(SCHEMA.$defs[DEF_BY_TS[context]].properties ?? {}), row.field).toContain(field);
      else expect(REQUEST_CONTEXTS, row.field).toContain(context);
    }
  });

  it('TS-типы: null и отсутствие разрешены ровно там, где разрешает таблица', () => {
    for (const row of rows.filter(isTsRow)) {
      const [context, field] = splitField(row.field);
      const info = tsInterfaceFields(TYPES_SRC, context).find((f) => f.name === field);
      expect(info, row.field).toBeTruthy();
      expect(info?.type.includes('null'), `${row.field}: null`).toBe(!isForbidden(row.null));
      expect(info?.optional, `${row.field}: absent`).toBe(!isForbidden(row.absent));
    }
  });

  it('мок: ни одно значение отчёта не нарушает таблицу', () => {
    const report = buildResolutionReport();
    const targets: Array<{ context: string; row: object }> = [];
    for (const item of report.items) {
      targets.push({ context: 'ResolutionItem', row: item });
      for (const occurrence of item.occurrences) targets.push({ context: 'ResolutionOccurrence', row: occurrence });
      for (const candidate of item.similar ?? []) targets.push({ context: 'ResolutionCandidate', row: candidate });
    }
    targets.push({ context: 'ResolutionSummary', row: report.summary });
    for (const target of targets) {
      for (const row of rows.filter((r) => splitField(r.field)[0] === target.context)) {
        const { present, value } = fieldOf(target.row, splitField(row.field)[1]);
        if (!present) { expect(isForbidden(row.absent), `${row.field}: отсутствие`).toBe(false); continue; }
        if (value === null) expect(isForbidden(row.null), `${row.field}: null`).toBe(false);
        if (value === '') expect(isForbidden(row.empty), `${row.field}: пустая строка`).toBe(false);
      }
    }
  });

  it('запросы: null/""/отсутствие в теле дают тот же исход, что у серверного DTO', () => {
    const variants: Array<['null' | 'empty' | 'absent', unknown]> = [['null', null], ['empty', ''], ['absent', undefined]];
    const body = (base: Record<string, unknown>, field: string, value: unknown): Record<string, unknown> => {
      const next = { ...base };
      if (value === undefined) delete next[field];
      else next[field] = value;
      return next;
    };
    const errorStatusOf = (fn: () => unknown): number | undefined => {
      try { fn(); return undefined; } catch (error) { return (error as { status?: number }).status; }
    };
    const call = (context: string, field: string, value: unknown): { nameNorm?: string } => {
      const isApply = context === 'ApplyRequest';
      const res = tryResolutionRoutes(
        isApply ? 'POST' : 'PUT',
        isApply ? '/admin/resolution/apply' : '/admin/resolution/decisions',
        body(isApply
          ? { externalName: 'Мука пшеничная', nameNorm: 'мука пшеничная', ingredientId: products[0].id }
          : { externalName: 'Мука пшеничная', nameNorm: 'мука пшеничная', decision: 'REJECTED' },
        field, value),
      );
      if (!res.hit) throw new Error(`маршрут ${context} не найден`);
      return res.result as { nameNorm?: string };
    };
    for (const row of rows.filter((r) => REQUEST_CONTEXTS.includes(splitField(r.field)[0]))) {
      const [context, field] = splitField(row.field);
      for (const [variant, value] of variants) {
        if (isForbidden(row[variant])) expect(errorStatusOf(() => call(context, field, value)), `${row.field} ${variant}`).toBe(400);
        else expect(call(context, field, value).nameNorm, `${row.field} ${variant}`).toBe('мука пшеничная');
      }
    }
  });

  it('контракт читается из схемы, а не из Java-исходников', () => {
    expect(read('src/api/resolutionContract.test.ts')).not.toMatch(/backend\/src/);
  });
});
