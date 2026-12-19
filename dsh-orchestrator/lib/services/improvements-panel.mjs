// k5897: read-model экрана улучшений - сигналы, кандидаты, активный инжект, архив.
//
// Роуты панели только читают store: сигналы окна считает сервис сигналов по событиям
// store, кандидаты и их путь - improvement_candidates, активный инжект - inject_rules
// плюс бюджет k5895, архив - improvement_candidates в статусе archived и архивные
// inject_rules. Ничего не пишем и не выдумываем: пустой store даёт пустые списки.
import { injectBudgetStatus } from './inject-source.mjs';
import { listSignals } from './signals.mjs';
import { IMPROVEMENT_PATHS, IMPROVEMENT_STATUSES } from '../store/improvements.mjs';
import { createImprovementTools } from '../tools/improvements.mjs';

/** Предел строк экрана: панель показывает страницу, а не весь журнал. */
export const PANEL_IMPROVEMENT_LIMIT = 100;

/** Лимит инструмента improvement_list держим в тех же границах, что панель. */
const MAX_LIMIT = 500;

const asDate = (now) => {
  const at = now instanceof Date ? now : new Date(now ?? Date.now());
  if (Number.isNaN(at.getTime())) throw new TypeError('improvementsPanel.now: не разбирается как дата');
  return at;
};

const requireStore = (store) => {
  if (!store?.signals || !store?.improvements || !store?.injects) {
    throw new TypeError('improvementsPanel.store: нужен открытый store с signals, improvements и injects');
  }
  return store;
};

/**
 * Сигналы окна с числами: computeSignals по событиям store, открытые сигнал-кандидаты
 * и последние сохранённые наблюдения. suggested - сигналы, перешагнувшие порог.
 */
export function improvementsSignalsView({ store, now = new Date() } = {}) {
  requireStore(store);
  const at = asDate(now);
  const listing = listSignals({ store, now: at });
  const candidates = typeof store.signals.listCandidates === 'function'
    ? store.signals.listCandidates({ status: 'open', limit: PANEL_IMPROVEMENT_LIMIT })
    : [];
  const observations = typeof store.signals.latestObservations === 'function'
    ? store.signals.latestObservations()
    : [];
  return {
    at: at.toISOString(),
    window: listing.window,
    signals: listing.signals,
    suggested: listing.suggested,
    candidates,
    observations,
  };
}

/**
 * Кандидаты улучшения с фильтрами статуса/пути и числами по статусам.
 * Идёт тем же инструментом improvement_list, что и вызов из чата (паритет §16.4).
 */
export function improvementsCandidatesView({ store, status, path: pathValue, limit } = {}) {
  requireStore(store);
  const args = {};
  if (status !== undefined && status !== null && status !== '') args.status = status;
  if (pathValue !== undefined && pathValue !== null && pathValue !== '') args.path = pathValue;
  if (limit !== undefined && limit !== null) {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      throw new TypeError('improvementsCandidates.limit: целое от 1 до ' + MAX_LIMIT);
    }
    args.limit = limit;
  }
  const result = createImprovementTools({ store, actor: 'user' }).improvementList(args);
  return {
    ...result,
    paths: [...IMPROVEMENT_PATHS],
    statuses: [...IMPROVEMENT_STATUSES],
  };
}

/**
 * Активный инжект и его эффект: правила inject_rules, бюджет k5895 и кандидаты
 * с путём inject (какой путь работает и что показал замер эффекта).
 */
export function improvementsInjectView({ store, now = new Date() } = {}) {
  requireStore(store);
  const at = asDate(now);
  const rules = typeof store.injects.list === 'function' ? store.injects.list() : [];
  const injections = store.improvements.list({ path: 'inject', limit: PANEL_IMPROVEMENT_LIMIT });
  return {
    at: at.toISOString(),
    budget: injectBudgetStatus({ store, now: at }),
    rules,
    injections,
    counts: store.improvements.counts(),
  };
}

/**
 * Архив улучшений: кандидаты в статусе archived с эпитафией и эффектом плюс
 * архивные правила инжекта. История не удаляется - экран показывает её как есть.
 */
export function improvementsArchiveView({ store } = {}) {
  requireStore(store);
  const improvements = store.improvements.list({ status: 'archived', limit: PANEL_IMPROVEMENT_LIMIT });
  const rules = typeof store.injects.list === 'function' ? store.injects.list() : [];
  return {
    improvements,
    injectRules: rules.filter((rule) => rule.status === 'archived'),
    counts: store.improvements.counts(),
  };
}
