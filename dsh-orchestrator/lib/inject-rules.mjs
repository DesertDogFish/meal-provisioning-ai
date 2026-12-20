// Инжект-правила брифа из store (k5902, бюджет k5895).
//
// Запись store.injects: { id, text, condition, status, evidence, score, createdAt, updatedAt,
//   reason, core, includedAt, effectAt }.
// condition: { role?, type?, tags?, files?, error? } - скаляр или массив строк; пустое поле -
// без ограничения, значения внутри одного поля - «любое из» (OR), поля между собой - AND.
// В бриф попадают только active-записи с непустым доказательством; paused - кандидаты на
// возврат (исключены бюджетом), archived - мертвы и не включаются никогда.
// renderInjectRule даёт строку-маркер [id], по которой spawn-guard сверяет полноту брифа.
// scripts/inject-template.md - только fallback/импорт.
//
// Бюджет (k5895): единица учёта - фактический отрендеренный текст инжект-секции в байтах
// UTF-8 плюс число блоков. Ядро (core/роль/безопасность) вне бюджета и не вытесняется.
// score = ожидаемый эффект × уверенность × релевантность карточке × свежесть; отбор жадно
// по score сверху вниз, не влезшее - paused с причиной и событием inject_over_budget,
// сильный кандидат вытесняет слабейшую включённую с событием inject_swapped.

import { matchAllowed } from './process/staged-scope.mjs';

export const INJECT_STATUSES = Object.freeze(['active', 'paused', 'archived']);
export const INJECT_CONDITION_KEYS = Object.freeze(['role', 'type', 'tags', 'files', 'error']);
export const LEGACY_INJECT_MARKER = /^\[([a-zа-яё0-9_-]+)\]/i;
export const LEGACY_INJECT_LINE = /^\[[a-zа-я-]+\]/;

/** k5895: дефолты бюджета инжекта (прод-значения - store.settings / process-budget.json). */
export const DEFAULT_INJECT_KB = 8;
export const DEFAULT_INJECT_BLOCKS = 32;
export const INJECT_WARN_PCT = 80;
export const INJECT_MAX_RULE_LINES = 3;
export const INJECT_PAUSE_REASON_PREFIX = 'inject_';
export const INJECT_BUDGET_SETTING_KEYS = Object.freeze(['brief.injectKb', 'injectKb']);
export const INJECT_BLOCKS_SETTING_KEYS = Object.freeze(['brief.injectBlocks', 'injectBlocks']);

/** Скаляр или массив строк -> массив строк; пустое значение -> пустой массив. */
function stringList(value, name) {
  if (value === null || value === undefined) return [];
  const items = Array.isArray(value) ? value : [value];
  return items.map((item) => {
    if (typeof item !== 'string') throw new TypeError(name + ': строка или массив строк обязательны');
    return item.trim();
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

const finiteNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/** Уверенность: явная или из n/CI/доказательства (k5895). */
export function injectConfidence(rule = {}) {
  if (finiteNumber(rule.confidence)) return rule.confidence;
  if (Array.isArray(rule.ci) && rule.ci.length === 2 && rule.ci.every(finiteNumber)) {
    const [lo, hi] = rule.ci;
    return lo > 0 || hi < 0 ? 1 : 0.5;
  }
  const n = finiteNumber(rule.n) ? rule.n : (() => {
    const m = /\bn\s*=\s*(\d+)/i.exec(String(rule.evidence ?? ''));
    return m ? Number(m[1]) : null;
  })();
  if (finiteNumber(n) && n > 0) return Math.min(1, n / (n + 5));
  return 1;
}

/** Релевантность карточке: явная или по точности совпавшего условия (k5895). */
export function injectRelevance(rule = {}) {
  if (finiteNumber(rule.relevance)) return rule.relevance;
  let condition = {};
  try { condition = normalizeInjectCondition(rule.condition ?? {}); } catch { return 1; }
  const keys = Object.keys(condition).length;
  return 1 + keys * 0.1;
}

/** Свежесть: явная или спад по возрасту (полураспад ~30 дней, k5895). */
export function injectFreshness(rule = {}, now = Date.now()) {
  if (finiteNumber(rule.freshness)) return rule.freshness;
  const ms = Date.parse(String(rule.createdAt ?? rule.updatedAt ?? ''));
  if (!Number.isFinite(ms)) return 1;
  const ageDays = Math.max(0, (now - ms) / 86400000);
  return 1 / (1 + ageDays / 30);
}

/** score = эффект × уверенность × релевантность × свежесть. */
export function injectRuleScore(rule = {}, context = {}, { now = Date.now() } = {}) {
  const when = now instanceof Date ? now.getTime() : Number(now);
  const effect = finiteNumber(rule.effect) ? rule.effect : (finiteNumber(Number(rule.score)) ? Number(rule.score) : 0);
  return effect * injectConfidence(rule) * injectRelevance(rule) * injectFreshness(rule, Number.isFinite(when) ? when : Date.now());
}

/** Активные подходящие записи в порядке score ↓, затем id: вход для сборки инжекта. */
export function selectInjectRules(rules = [], context = {}, options = {}) {
  return (Array.isArray(rules) ? rules : [])
    .filter((rule) => rule && rule.status === 'active'
      && typeof rule.evidence === 'string' && Boolean(rule.evidence.trim())
      && matchesInjectRule(rule, context))
    .slice()
    .sort((a, b) => injectRuleScore(b, context, options) - injectRuleScore(a, context, options)
      || String(a.id).localeCompare(String(b.id)));
}

function formatCondition(condition) {
  let normalized;
  try { normalized = normalizeInjectCondition(condition ?? {}); } catch { return '?'; }
  const parts = [];
  for (const key of INJECT_CONDITION_KEYS) {
    const list = normalized[key];
    if (list?.length) parts.push(key + '=' + list.join(','));
  }
  return parts.length ? parts.join('; ') : 'любое';
}

/** Мета-строка правила: условие, дата, доказательство/метрика (k5895). */
function injectRuleMeta(rule) {
  const hasCondition = (() => {
    try { return Object.keys(normalizeInjectCondition(rule.condition ?? {})).length > 0; } catch { return false; }
  })();
  const dateRaw = rule.createdAt ?? rule.updatedAt ?? '';
  const date = typeof dateRaw === 'string' && dateRaw.trim() ? dateRaw.trim().slice(0, 10) : '';
  const evidence = typeof rule.evidence === 'string' ? rule.evidence.trim() : '';
  const score = finiteNumber(Number(rule.score)) ? Number(rule.score) : 0;
  if (!hasCondition && !date && !evidence && score === 0) return '';
  const parts = ['условие: ' + formatCondition(rule.condition ?? {})];
  if (date) parts.push('дата: ' + date);
  if (evidence) parts.push('доказательство: ' + evidence);
  if (score !== 0) parts.push('score: ' + (Math.round(score * 100) / 100));
  return parts.join('; ');
}

/** Одна запись -> строки брифа: маркер [id], 1-3 строки правила, мета (если есть). */
export function renderInjectRule(rule) {
  const rawLines = String(rule?.text ?? '').trim().split(/\r?\n/);
  const lines = rawLines.slice(0, INJECT_MAX_RULE_LINES);
  if (rawLines.length > INJECT_MAX_RULE_LINES) {
    lines[lines.length - 1] = lines[lines.length - 1].replace(/\s*$/, '') + ' …';
  }
  const out = ['[' + rule.id + '] ' + (lines[0] ?? ''), ...lines.slice(1).map((line) => '  ' + line)];
  const meta = injectRuleMeta(rule ?? {});
  if (meta) out.push('  ' + meta);
  return out.join('\n');
}

/** Набор правил -> текст инжект-секции (без заголовка «## Правила»). */
export function renderInjectRules(rules = []) {
  return (Array.isArray(rules) ? rules : []).map(renderInjectRule).join('\n');
}

/** Фактический размер отрендеренного блока правила в байтах UTF-8. */
export function injectRuleBytes(rule) {
  return Buffer.byteLength(renderInjectRule(rule), 'utf8');
}

/** Пределы бюджета инжекта: { limitKb, limitBytes, limitBlocks }. */
export function normalizeInjectBudget(limits = {}) {
  const kbRaw = limits.limitKb ?? limits.injectKb;
  const blocksRaw = limits.limitBlocks ?? limits.injectBlocks;
  const limitKb = finiteNumber(kbRaw) && kbRaw >= 0 ? kbRaw : DEFAULT_INJECT_KB;
  const limitBlocks = Number.isInteger(blocksRaw) && blocksRaw >= 0 ? blocksRaw : DEFAULT_INJECT_BLOCKS;
  return { limitKb, limitBytes: Math.floor(limitKb * 1024), limitBlocks };
}

const pauseReasonOf = (rule) => String(rule?.reason ?? '');

/** Возврат из paused возможен только для записей, исключённых бюджетом (k5895). */
export function isBudgetPaused(rule) {
  return rule?.status === 'paused' && pauseReasonOf(rule).startsWith(INJECT_PAUSE_REASON_PREFIX);
}

/** Суммарные байты и блоки списка правил (как они склеятся через \n). */
export function measureInjectRules(rules = []) {
  const list = Array.isArray(rules) ? rules : [];
  const text = renderInjectRules(list);
  return { blocks: list.length, bytes: text ? Buffer.byteLength(text, 'utf8') : 0 };
}

/**
 * План инжекта под бюджет (чистая функция, k5895):
 * активные + бюджетно-paused подходящие записи сортируются по score, жадно включаются
 * пока влезают; не влезшее идёт в excluded. core идёт вне бюджета и не вытесняется.
 * entered/exited - разница с текущими active (для inject_swapped при применении).
 */
export function planInjectSelection(rules = [], context = {}, options = {}) {
  const all = Array.isArray(rules) ? rules : [];
  const now = options.now instanceof Date ? options.now.getTime() : (options.now ?? Date.now());
  const limits = normalizeInjectBudget(options);
  const applies = (rule) => options.matchAll === true || matchesInjectRule(rule, context);
  const eligible = all.filter((rule) => rule && typeof rule === 'object'
    && (rule.status === 'active' || isBudgetPaused(rule))
    && typeof rule.evidence === 'string' && Boolean(rule.evidence.trim())
    && applies(rule));
  const core = eligible.filter((rule) => rule.core === true || rule.core === 1)
    .slice()
    .sort((a, b) => injectRuleScore(b, context, { now }) - injectRuleScore(a, context, { now })
      || String(a.id).localeCompare(String(b.id)));
  const candidates = eligible.filter((rule) => !(rule.core === true || rule.core === 1))
    .map((rule) => ({ rule, score: injectRuleScore(rule, context, { now }), bytes: injectRuleBytes(rule) }))
    .sort((a, b) => b.score - a.score || String(a.rule.id).localeCompare(String(b.rule.id)));

  const included = [];
  const excluded = [];
  let bytes = 0;
  for (const candidate of candidates) {
    const extra = candidate.bytes + (included.length ? 1 : 0);
    if (included.length + 1 <= limits.limitBlocks && bytes + extra <= limits.limitBytes) {
      included.push(candidate.rule);
      bytes += extra;
    } else {
      const reason = included.length + 1 > limits.limitBlocks ? 'inject_blocks' : 'inject_bytes';
      excluded.push({ id: candidate.rule.id, score: candidate.score, bytes: candidate.bytes, reason });
    }
  }

  const weakestScore = included.length
    ? injectRuleScore(included[included.length - 1], context, { now })
    : null;
  for (const item of excluded) {
    item.replaceCandidate = weakestScore === null ? true : item.score > weakestScore;
  }

  const previousActive = all.filter((rule) => rule && typeof rule === 'object'
    && !rule.core && rule.status === 'active'
    && typeof rule.evidence === 'string' && Boolean(rule.evidence.trim())
    && applies(rule));
  const includedIds = new Set(included.map((rule) => rule.id));
  const previousIds = new Set(previousActive.map((rule) => rule.id));
  const entered = included.filter((rule) => !previousIds.has(rule.id));
  const exited = previousActive.filter((rule) => !includedIds.has(rule.id));

  const selected = [...core, ...included];
  const renderedBytes = selected.length ? Buffer.byteLength(renderInjectRules(selected), 'utf8') : 0;
  const bytesPct = limits.limitBytes > 0 ? Math.round((bytes / limits.limitBytes) * 1000) / 10 : (bytes > 0 ? 100 : 0);
  const blocksPct = limits.limitBlocks > 0 ? Math.round((included.length / limits.limitBlocks) * 1000) / 10 : (included.length > 0 ? 100 : 0);
  const pct = Math.max(bytesPct, blocksPct);

  return {
    selected,
    included,
    core,
    excluded,
    entered,
    exited,
    bytes,
    blocks: included.length,
    renderedBytes,
    limitKb: limits.limitKb,
    limitBytes: limits.limitBytes,
    limitBlocks: limits.limitBlocks,
    bytesPct,
    blocksPct,
    pct,
    warn: pct > INJECT_WARN_PCT,
  };
}

const roundScore = (value) => Math.round(Number(value) * 1000) / 1000;

/** Событийная запись в store: kind + payload, card_id только если карточка есть. */
function appendInjectEvent(store, { kind, cardId, payload, ts }) {
  if (!store?.events?.append) return null;
  const card = cardId && store.cards?.get ? (store.cards.get(cardId) ? cardId : null) : null;
  return store.events.append({ kind, ts, cardId: card, agent: null, actor: 'system', rulesVersion: '', payload });
}

/**
 * Применить план к store (k5895): ничего не удаляется, только status/reason и события.
 * Вошедшие активируются, вытесненные/не влезшие получают paused с причиной (эпитафией),
 * inject_swapped - кто вошёл/вышел, байты до/после, score; inject_over_budget - список
 * исключённых с их score. Идемпотентно: повтор того же плана не пишет событий.
 */
export function applyInjectPlan(store, plan, { cardId = '', now = new Date() } = {}) {
  if (!store?.injects || !plan) return { changed: false, events: [] };
  const at = now instanceof Date ? now : new Date(now);
  const ts = Number.isNaN(at.getTime()) ? new Date().toISOString() : at.toISOString();
  const changed = [];
  const events = [];
  const run = () => {
    const includedIds = new Set((plan.included ?? []).map((rule) => rule.id));
    // Кто кого вытесняет: вошедший кандидат сильнее выбывшей включённой записи.
    const enteredSorted = [...(plan.entered ?? [])].sort((a, b) => String(a.id).localeCompare(String(b.id)));
    const exitedSorted = [...(plan.exited ?? [])].slice();
    const swapTargets = new Map();
    if (enteredSorted.length && exitedSorted.length) {
      for (const enteredRule of enteredSorted) {
        const target = exitedSorted
          .filter((rule) => !swapTargets.has(rule.id))
          .sort((a, b) => injectRuleScore(a, {}, { now: at.getTime() }) - injectRuleScore(b, {}, { now: at.getTime() })
            || String(a.id).localeCompare(String(b.id)))[0];
        if (!target) continue;
        const enteredScore = injectRuleScore(enteredRule, {}, { now: at.getTime() });
        const exitedScore = injectRuleScore(target, {}, { now: at.getTime() });
        if (enteredScore < exitedScore) continue;
        swapTargets.set(target.id, { entered: enteredRule.id, enteredScore, exitedScore });
      }
    }

    for (const rule of plan.selected ?? []) {
      const current = store.injects.get(rule.id);
      if (!current) continue;
      if (current.status !== 'active') {
        store.injects.update(current.id, { status: 'active', reason: '', includedAt: ts });
        changed.push({ type: 'activated', id: current.id });
      } else if (!current.includedAt && includedIds.has(current.id)) {
        store.injects.update(current.id, { includedAt: ts });
      }
    }
    for (const item of plan.excluded ?? []) {
      const current = store.injects.get(item.id);
      if (!current || current.status === 'archived') continue;
      const swap = swapTargets.get(item.id);
      const reason = swap
        ? 'inject_swapped: вытеснено ' + swap.entered + ' (score ' + roundScore(swap.enteredScore) + ' > ' + roundScore(swap.exitedScore) + ')'
        : 'inject_over_budget: ' + item.reason + ' (score ' + roundScore(item.score) + ', ' + item.bytes + ' Б)';
      if (current.status !== 'paused' || current.reason !== reason) {
        store.injects.update(current.id, { status: 'paused', reason });
        changed.push({ type: 'paused', id: current.id, reason });
      }
    }
    for (const rule of plan.core ?? []) {
      const current = store.injects.get(rule.id);
      if (current && current.status !== 'active') {
        store.injects.update(current.id, { status: 'active', reason: '' });
        changed.push({ type: 'activated', id: current.id });
      }
    }

    // Событие замены: кто вошёл/вышел, байты до/после, score.
    if (swapTargets.size) {
      const enteredIds = new Set(enteredSorted.map((r) => r.id));
      const beforeRules = [
        ...(plan.included ?? []).filter((r) => !enteredIds.has(r.id)),
        ...exitedSorted.filter((rule) => swapTargets.has(rule.id)),
      ];
      const bytesBefore = measureInjectRules(beforeRules).bytes;
      const bytesAfter = plan.bytes;
      for (const [exitedId, swap] of swapTargets.entries()) {
        const payload = {
          entered: swap.entered,
          exited: exitedId,
          enteredId: swap.entered,
          exitedId,
          bytesBefore,
          bytesAfter,
          score: roundScore(swap.enteredScore),
          exitedScore: roundScore(swap.exitedScore),
          reason: 'inject_swapped',
        };
        const event = appendInjectEvent(store, { kind: 'inject_swapped', cardId, payload, ts });
        if (event) events.push(event);
      }
    }
    // Список исключённых с их score: при любом новом исключении (active -> paused).
    const newlyExcluded = changed.some((c) => c.type === 'paused');
    if ((plan.excluded ?? []).length && newlyExcluded) {
      const payload = {
        excluded: plan.excluded.map((item) => ({
          id: item.id,
          score: roundScore(item.score),
          bytes: item.bytes,
          reason: item.reason,
          replaceCandidate: item.replaceCandidate === true,
        })),
        excludedIds: plan.excluded.map((item) => item.id),
        bytes: plan.bytes,
        blocks: plan.blocks,
        limitBytes: plan.limitBytes,
        limitBlocks: plan.limitBlocks,
        limitKb: plan.limitKb,
      };
      const event = appendInjectEvent(store, { kind: 'inject_over_budget', cardId, payload, ts });
      if (event) events.push(event);
    }
  };
  if (typeof store.transaction === 'function') store.transaction(run);
  else run();
  return { changed: changed.length > 0, changes: changed, events };
}

/** Отметить замер эффекта включённого правила (k5895): замер продолжается у активных. */
export function markInjectEffect(store, id, { now = new Date() } = {}) {
  if (!store?.injects?.get) return null;
  const current = store.injects.get(id);
  if (!current) return null;
  const at = now instanceof Date ? now : new Date(now);
  const ts = Number.isNaN(at.getTime()) ? new Date().toISOString() : at.toISOString();
  return store.injects.update(id, { effectAt: ts });
}

/**
 * Нет эффекта за окно -> правило в архив, бюджет освобождается (k5895).
 * Смотрит только записи с includedAt (включённые бюджетным механизмом), не core.
 */
export function archiveStaleInjects(store, { now = new Date(), windowDays = 14 } = {}) {
  if (!store?.injects?.list) return { archived: [] };
  const at = now instanceof Date ? now : new Date(now);
  const nowMs = at.getTime();
  if (!Number.isFinite(nowMs)) return { archived: [] };
  const maxAgeMs = Math.max(0, Number(windowDays) || 0) * 86400000;
  const archived = [];
  const run = () => {
    for (const rule of store.injects.list()) {
      if (!rule || rule.core || rule.status === 'archived' || !rule.includedAt) continue;
      const includedMs = Date.parse(String(rule.includedAt));
      if (!Number.isFinite(includedMs) || nowMs - includedMs <= maxAgeMs) continue;
      const effectMs = Date.parse(String(rule.effectAt ?? ''));
      if (Number.isFinite(effectMs) && effectMs >= includedMs) continue;
      const ageDays = Math.round((nowMs - includedMs) / 86400000 * 10) / 10;
      store.injects.update(rule.id, {
        status: 'archived',
        reason: 'no_effect_window: ' + ageDays + ' д > ' + windowDays + ' д',
      });
      archived.push(rule.id);
    }
  };
  if (typeof store.transaction === 'function') store.transaction(run);
  else run();
  return { archived };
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