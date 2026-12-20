// k5902: единый источник инжект-правил для брифа и spawn-guard.
// k5895: бюджет инжекта - лимит КБ/блоков из store.settings (brief.injectKb/injectBlocks,
// injectKb/injectBlocks) и process-budget.json (injectKb/injectBlocks), отбор по score,
// paused вместо удаления, события inject_over_budget/inject_swapped.
// Рантайм - записи store.injects, отобранные по условию (роль, тип карточки, теги,
// файлы, категория ошибки). scripts/inject-template.md - только fallback, пока в store
// нет ни одной записи (старые БД/фикстуры); при наличии записей файл на бриф не влияет.
import fs from 'node:fs';
import { resolveDbPath } from '../store/db.mjs';
import { productFile } from '../runtime-paths.mjs';
import { openStore } from '../store/index.mjs';
import { parseAllowedFiles } from '../process/staged-scope.mjs';
import { workMinutes } from '../measurement-segments.mjs';
import { loadProcessBudget } from '../guard/lib/process-budget.mjs';
import {
  applyInjectPlan,
  INJECT_BLOCKS_SETTING_KEYS,
  INJECT_BUDGET_SETTING_KEYS,
  isBudgetPaused,
  legacyInjectLines,
  legacyInjectMarkers,
  normalizeInjectBudget,
  planInjectSelection,
  renderInjectRules,
} from '../inject-rules.mjs';

/** Legacy-шаблон инжекта из product.scriptsDir или null в изоляции (store - основной источник). */
export function legacyInjectTemplateFile() {
  return productFile('inject-template.md');
}

/** Контекст карточки/роли для отбора правил: files - из «файлы:» задачи. */
export function buildInjectContext({ role = '', card = null, taskText = '', note = '' } = {}) {
  const tags = Array.isArray(card?.tags) ? card.tags : (card?.label ? [card.label] : []);
  const error = card?.error ?? card?.errorCategory ?? '';
  return {
    role,
    type: card?.type ?? '',
    tags,
    files: parseAllowedFiles(String(taskText ?? '') + '\n' + String(note ?? '')),
    error,
  };
}

function finiteSetting(store, keys) {
  for (const key of keys) {
    try {
      if (!store?.settings?.has?.(key)) continue;
      const value = store.settings.get(key, undefined);
      if (typeof value === 'number' && Number.isFinite(value)) return value;
    } catch { /* недоступная настройка - следующий источник */ }
  }
  return undefined;
}

/** Пределы бюджета инжекта: store.settings приоритетнее process-budget.json и дефолтов. */
export function resolveInjectBudget(store, { processBudget } = {}) {
  let fileBudget = processBudget;
  if (fileBudget === undefined) {
    try { fileBudget = loadProcessBudget(); } catch { fileBudget = {}; }
  }
  const kb = finiteSetting(store, INJECT_BUDGET_SETTING_KEYS)
    ?? (Number.isFinite(Number(fileBudget?.injectKb)) ? Number(fileBudget.injectKb) : undefined);
  const blocks = finiteSetting(store, INJECT_BLOCKS_SETTING_KEYS)
    ?? (Number.isFinite(Number(fileBudget?.injectBlocks)) ? Number(fileBudget.injectBlocks) : undefined);
  return normalizeInjectBudget({
    limitKb: kb,
    limitBlocks: Number.isInteger(blocks) ? blocks : undefined,
  });
}

/** Наблюдения именно этой карточки из сигналов/замеров store (k5895, п.2). */
export function collectCardObservations(store, cardId) {
  if (!store || !cardId) return [];
  const lines = [];
  try {
    const measurements = store.measurements?.list?.({ cardId, limit: 50 }) ?? [];
    if (measurements.length) {
      const closed = measurements.filter((m) => m.finishTs !== null);
      const minutes = closed.reduce((sum, m) => {
        const start = Date.parse(String(m.startTs));
        const finish = Date.parse(String(m.finishTs));
        return sum + (Number.isFinite(start) && Number.isFinite(finish) && finish >= start ? workMinutes(m, m.finishTs) : 0);
      }, 0);
      const total = closed.length ? ' · ' + (Math.round(minutes * 10) / 10) + ' мин' : '';
      lines.push('- замеры карточки: ' + measurements.length + ' (закрыто ' + closed.length + ')' + total);
    }
  } catch { /* замеры не прочитаны - наблюдений нет */ }
  try {
    const events = store.events?.list?.({ cardId, limit: 200 }) ?? [];
    if (events.length) {
      const returns = events.filter((e) => e.kind === 'review_return').length;
      const guardHits = events.filter((e) => e.kind === 'guard_hit').length;
      const testFails = events.filter((e) => e.kind === 'test_run' && Number(e.payload?.failed) > 0).length;
      const fails = events.filter((e) => e.kind === 'agent_fail').length;
      const parts = [];
      if (returns) parts.push('возвратов ревью ' + returns);
      if (guardHits) parts.push('guard_hit ' + guardHits);
      if (testFails) parts.push('провалов тестов ' + testFails);
      if (fails) parts.push('agent_fail ' + fails);
      if (parts.length) lines.push('- сигналы карточки: ' + parts.join(' · '));
    }
  } catch { /* журнал не прочитан - наблюдений нет */ }
  return lines;
}

/** Краткая сводка плана для возврата loadInjectSource. */
export function injectPlanSummary(plan = {}) {
  return {
    bytes: plan.bytes ?? 0,
    blocks: plan.blocks ?? 0,
    renderedBytes: plan.renderedBytes ?? 0,
    limitKb: plan.limitKb,
    limitBytes: plan.limitBytes,
    limitBlocks: plan.limitBlocks,
    bytesPct: plan.bytesPct ?? 0,
    blocksPct: plan.blocksPct ?? 0,
    pct: plan.pct ?? 0,
    warn: plan.warn === true,
    core: (plan.core ?? []).map((rule) => rule.id),
    active: (plan.included ?? []).map((rule) => rule.id),
    excluded: (plan.excluded ?? []).map((item) => ({ id: item.id, score: item.score, bytes: item.bytes, reason: item.reason, replaceCandidate: item.replaceCandidate === true })),
    candidates: (plan.excluded ?? []).filter((item) => item.replaceCandidate === true).map((item) => item.id),
  };
}

/**
 * Инжект-правила для контекста: { source: 'store'|'legacy', rules, text, markers, budget,
 * observations, plan, applied }.
 * rules - отобранные записи (store), text - готовая секция без заголовка, markers - id
 * для сверки полноты брифа в spawn-guard. Ошибка чтения store не роняет бриф - fallback.
 */
export function loadInjectSource({
  role = '', cardId = '', card = null, taskText = '', note = '', file = '',
  apply = true, now = new Date(), processBudget,
} = {}) {
  const dbFile = resolveDbPath(file ? { file } : {});
  let storeRules = [];
  let storeCard = null;
  let storeReadable = false;
  let plan = null;
  let applied = { changed: false, changes: [], events: [] };
  let observations = [];
  let limits = normalizeInjectBudget({});
  let store;
  if (fs.existsSync(dbFile)) {
    try {
      store = openStore({ file: dbFile });
      storeRules = store.injects?.list?.() ?? [];
      storeCard = cardId && store.cards?.get ? store.cards.get(cardId) : null;
      storeReadable = true;
      if (storeRules.length > 0) {
        const context = buildInjectContext({ role, card: storeCard ?? card, taskText, note });
        limits = resolveInjectBudget(store, { processBudget });
        plan = planInjectSelection(storeRules, context, { now, ...limits });
        if (apply) applied = applyInjectPlan(store, plan, { cardId, now });
        observations = collectCardObservations(store, cardId);
      }
    } catch (e) {
      console.error(`инжект-правила store не прочитаны (${dbFile}): ${e?.message ?? e}`);
      plan = null;
    } finally {
      store?.close();
    }
  }
  if (storeReadable && storeRules.length > 0 && plan) {
    return {
      source: 'store',
      rules: plan.selected,
      text: renderInjectRules(plan.selected),
      markers: plan.selected.map((rule) => rule.id),
      plan,
      budget: injectPlanSummary(plan),
      observations,
      applied,
    };
  }
  const templateFile = legacyInjectTemplateFile();
  const template = templateFile && fs.existsSync(templateFile) ? fs.readFileSync(templateFile, 'utf8') : '';
  return {
    source: 'legacy',
    rules: [],
    text: legacyInjectLines(template).join('\n'),
    markers: legacyInjectMarkers(template),
    plan: null,
    budget: null,
    observations: storeReadable ? observations : [],
    applied,
  };
}

/**
 * Инжект-правила прямо из открытого store (k5904): тот же отбор по условию и бюджету,
 * что у loadInjectSource, но без чтения файлов/открытия второй БД. Нужен сервису запуска
 * потока и тестам на store в памяти. Пустой store.injects -> пустая секция (source: 'empty').
 */
export function storeInjectSource({
  store = null, role = '', card = null, cardId = '', taskText = '', note = '',
  now = new Date(), processBudget, apply = false,
} = {}) {
  const rules = store?.injects?.list?.() ?? [];
  const id = cardId || card?.id || '';
  const observations = collectCardObservations(store, id);
  if (!rules.length) {
    return {
      source: 'empty', rules: [], text: '', markers: [], plan: null, budget: null,
      observations, applied: { changed: false, changes: [], events: [] },
    };
  }
  const context = buildInjectContext({ role, card, taskText, note });
  const limits = resolveInjectBudget(store, { processBudget });
  const plan = planInjectSelection(rules, context, { now, ...limits });
  const applied = apply
    ? applyInjectPlan(store, plan, { cardId: id, now })
    : { changed: false, changes: [], events: [] };
  return {
    source: 'store',
    rules: plan.selected,
    text: renderInjectRules(plan.selected),
    markers: plan.selected.map((rule) => rule.id),
    plan,
    budget: injectPlanSummary(plan),
    observations,
    applied,
  };
}

/**
 * Статус бюджета инжекта для guard/тик/панели (k5895): занято/лимит КБ и блоков,
 * % использования, warn при >80%, активные/исключённые/кандидаты на замену.
 */
export function injectBudgetStatus({ store, now = new Date(), limits, processBudget } = {}) {
  if (!store?.injects?.list) return null;
  const rules = store.injects.list();
  const resolved = limits ? normalizeInjectBudget(limits) : resolveInjectBudget(store, { processBudget });
  const plan = planInjectSelection(rules, {}, { now, ...resolved, matchAll: true });
  const paused = rules.filter((rule) => rule.status === 'paused' || isBudgetPaused(rule));
  return {
    at: now instanceof Date ? now.toISOString() : String(now),
    limitKb: plan.limitKb,
    limitBytes: plan.limitBytes,
    limitBlocks: plan.limitBlocks,
    bytes: plan.bytes,
    usedBytes: plan.bytes,
    blocks: plan.blocks,
    usedBlocks: plan.blocks,
    usedKb: Math.round((plan.bytes / 1024) * 100) / 100,
    renderedBytes: plan.renderedBytes,
    bytesPct: plan.bytesPct,
    blocksPct: plan.blocksPct,
    pct: plan.pct,
    warn: plan.warn,
    activeCount: plan.included.length + plan.core.length,
    excludedCount: plan.excluded.length,
    pausedCount: paused.length,
    archivedCount: rules.filter((rule) => rule.status === 'archived').length,
    active: [...plan.core, ...plan.included].map((rule) => ({ id: rule.id, score: Math.round(rule.score * 1000) / 1000 })),
    excluded: plan.excluded.map((item) => ({ ...item })),
    candidates: plan.excluded.filter((item) => item.replaceCandidate === true).map((item) => item.id),
    paused: paused.map((rule) => ({ id: rule.id, reason: rule.reason ?? '' })),
  };
}

/** Markdown-строка статуса бюджета для guard/тик-отчёта. */
export function formatInjectBudgetLine(status) {
  if (!status) return 'инжект: store.injects недоступен';
  const warn = status.warn ? ' · ВНИМАНИЕ: использование >80%' : '';
  const excluded = status.excluded.length ? status.excluded.map((e) => e.id + '(' + e.score + ')').join(', ') : 'нет';
  const candidates = status.candidates.length ? status.candidates.join(', ') : 'нет';
  return `инжект-бюджет: ${status.usedKb}/${status.limitKb} КБ · ${status.blocks}/${status.limitBlocks} блоков · ${status.pct}% · активно ${status.activeCount} · исключено ${status.excludedCount} [${excluded}] · кандидаты на замену: ${candidates} · paused ${status.pausedCount} · архив ${status.archivedCount}${warn}`;
}

export { applyInjectPlan } from '../inject-rules.mjs';
