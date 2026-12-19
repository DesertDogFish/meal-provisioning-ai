// Инжект-правила брифа из store (k5902, интерфейс под k5895).
//
// Запись store.injects: { id, text, condition, status, evidence, score, createdAt, updatedAt }.
// condition: { role?, type?, tags?, files?, error? } - скаляр или массив строк; пустое поле -
// без ограничения, значения внутри одного поля - «любое из» (OR), поля между собой - AND.
// В бриф попадают только active-записи с непустым доказательством; paused/archived/без
// доказательства не включаются. renderInjectRule даёт строку-маркер [id], по которой
// spawn-guard сверяет полноту брифа. scripts/inject-template.md - только fallback/импорт.

import { matchAllowed } from './process/staged-scope.mjs';

export const INJECT_STATUSES = Object.freeze(['active', 'paused', 'archived']);
export const INJECT_CONDITION_KEYS = Object.freeze(['role', 'type', 'tags', 'files', 'error']);
export const LEGACY_INJECT_MARKER = /^\[([a-zа-яё0-9_-]+)\]/i;
export const LEGACY_INJECT_LINE = /^\[[a-zа-я-]+\]/;

/** Скаляр или массив строк -> массив непустых строк; пустое значение -> пустой массив. */
function stringList(value, name) {
  if (value === null || value === undefined) return [];
  const items = Array.isArray(value) ? value : [value];
  return items.map((item) => {
    if (typeof item !== 'string') throw new TypeError(name + ': строка или массив строк обязательны');
    const trimmed = item.trim();
    return trimmed;
  }).filter(Boolean);
}

/** Ключи условия -> нормализованный объект; незнакомый ключ - ошибка, а не тихое «без условия». */
export function normalizeInjectCondition(condition = {}) {
  if (condition === null || condition === undefined) return {};
  if (typeof condition !== 'object' || Array.isArray(condition)) {
    throw new TypeError('inject.condition: объект условий обязателен');
  }
  const out = {};
  for (const [key, value] of Object.entries(condition)) {
    if (!INJECT_CONDITION_KEYS.includes(key)) {
      throw new TypeError('inject.condition: неизвестное условие «' + key + '» (допустимы ' + INJECT_CONDITION_KEYS.join('|') + ')');
    }
    const list = stringList(value, 'inject.condition.' + key);
    if (list.length) out[key] = list;
  }
  return out;
}

/** Контекст брифа -> нормализованные множества значений для сверки с условием. */
function normalizeInjectContext(context = {}) {
  const list = (value) => stringList(value, 'inject.context').map((item) => item.toLowerCase());
  return {
    role: new Set(list(context.role)),
    type: new Set(list(context.type)),
    tags: new Set(list(context.tags)),
    files: stringList(context.files, 'inject.context.files'),
    error: new Set(list(context.error ?? context.errors)),
  };
}

/** Правило подходит контексту: все указанные условия совпали (внутри условия - любое из). */
export function matchesInjectRule(rule, context = {}) {
  if (!rule || typeof rule !== 'object') return false;
  let condition;
  try {
    condition = normalizeInjectCondition(rule.condition ?? {});
  } catch {
    return false;
  }
  const actual = normalizeInjectContext(context);
  for (const [key, expected] of Object.entries(condition)) {
    if (key === 'files') {
      if (!actual.files.length) return false;
      if (!expected.some((pattern) => actual.files.some((file) => matchAllowed(pattern, file)))) return false;
      continue;
    }
    const have = actual[key];
    if (!have.size) return false;
    if (!expected.some((item) => have.has(item.toLowerCase()))) return false;
  }
  return true;
}

/** Активные подходящие записи в порядке score ↓, затем id: вход для сборки инжекта. */
export function selectInjectRules(rules = [], context = {}) {
  return (Array.isArray(rules) ? rules : [])
    .filter((rule) => rule && rule.status === 'active'
      && typeof rule.evidence === 'string' && rule.evidence.trim()
      && matchesInjectRule(rule, context))
    .slice()
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0)
      || String(a.id).localeCompare(String(b.id)));
}

/** Одна запись -> строки брифа: маркер [id] с первой строкой правила, продолжение с отступом. */
export function renderInjectRule(rule) {
  const lines = String(rule?.text ?? '').trim().split(/\r?\n/);
  const [first = '', ...rest] = lines;
  return ['[' + rule.id + '] ' + first, ...rest.map((line) => '  ' + line)].join('\n');
}

/** Набор правил -> текст инжект-секции (без заголовка «## Правила»). */
export function renderInjectRules(rules = []) {
  return (Array.isArray(rules) ? rules : []).map(renderInjectRule).join('\n');
}

/** Строки-маркеры старого шаблона scripts/inject-template.md (fallback, не рантайм-истина). */
export function legacyInjectLines(templateText = '') {
  return String(templateText ?? '').split(/\r?\n/)
    .filter((line) => LEGACY_INJECT_LINE.test(line))
    .map((line) => line.trim());
}

/** Импорт старого шаблона в записи store.injects: id из маркера, текст - остаток строки. */
export function parseInjectTemplate(templateText = '', { source = 'scripts/inject-template.md' } = {}) {
  const rules = [];
  for (const line of String(templateText ?? '').split(/\r?\n/)) {
    const match = LEGACY_INJECT_MARKER.exec(line.trim());
    if (!match) continue;
    const text = line.trim().slice(match[0].length).trim();
    if (!text) continue;
    rules.push({
      id: match[1],
      text,
      condition: {},
      status: 'active',
      evidence: 'import:' + source,
      score: 0,
    });
  }
  return rules;
}

/** Id маркеров из строк старого шаблона: полнота брифа для fallback-режима. */
export function legacyInjectMarkers(templateText = '') {
  return legacyInjectLines(templateText)
    .map((line) => LEGACY_INJECT_MARKER.exec(line)?.[1])
    .filter(Boolean);
}
