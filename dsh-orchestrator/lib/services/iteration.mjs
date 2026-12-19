/**
 * k5808: журналы итерации - один владелец записи.
 *
 * Метрика и ретро пишутся в store (источник правды, k5842) и рендерятся в файлы журналов;
 * незакрытая итерация откатывается снимком файлов и удалением строк store. Пути журналов -
 * проектное соглашение: workspace-конфиг (lib/config, секция journals) может их переопределить.
 */
import fs from 'node:fs';
import path from 'node:path';

import { loadProjectConfig } from '../config/index.mjs';
import { openStore, renderMetricRow, renderRetroEntry } from '../store/index.mjs';
import { runtimeDbPath } from '../store/db.mjs';
import { metricsForCard } from './iteration-metrics.mjs';

/** Пути журналов по умолчанию: те же файлы, что читают guard и spawn-guard. */
export const DEFAULT_JOURNAL_PATHS = Object.freeze({
  metrics: 'tasks/metrics-log.md',
  retro: 'tasks/retro-log.md',
  cycle: 'tasks/improvement-cycle.md',
  raw: 'tasks/metrics-raw.jsonl',
  reviews: 'tasks/reviews.jsonl',
  archive: 'tasks/archive',
});

/** Шапка tasks/metrics-log.md: пишется один раз при создании файла. */
export const METRICS_HEADER = `# Метрики итераций (append-only)

Одна строка на итерацию. Заполняется при закрытии карточки: \`node scripts/metric.mjs --card …\`.
**Как читать:** «нет данных: <причина>» значит «не замерено, и вот почему»; «0» - это
ноль, а не «не замерено». Старые строки с «—» читаются так же, но причины в них нет.
Минуты — рабочие минуты этапа, «итого» — их сумма. Этапы перечислены словами в заметке.
«[блокеры: …]» — сколько минут агент тупил (blocked), из-за чего и доля от времени этапов.
Машинные данные лежат в \`tasks/metrics-raw.jsonl\` — его читают скрипты, человеку он не нужен.
Анализ итераций — \`tasks/improvement-cycle.md\`.

| дата | карточка | минут кода | минут ревью | раунды | гейтов | флейки | файлов | дерево | итог | заметка |
|---|---|---|---|---|---|---|---|---|---|---|
`;

/**
 * Пути журналов из конфигурации режима. Незнакомые ключи config сохраняются
 * (lib/config не теряет данные), поэтому секция journals работает без правки схемы.
 * @param {object} [config] - резолвленная конфигурация (loadProjectConfig().config).
 */
export function journalPaths(config = {}) {
  const declared = config?.journals && typeof config.journals === 'object' ? config.journals : {};
  const paths = {};
  for (const [key, fallback] of Object.entries(DEFAULT_JOURNAL_PATHS)) {
    const value = declared[key];
    paths[key] = typeof value === 'string' && value.trim() ? value.trim().replace(/\\/g, '/') : fallback;
  }
  return paths;
}

/** Журналы конкретного workspace: проектный конфиг читается из root. */
export function workspaceJournalPaths({ root = process.cwd() } = {}) {
  return journalPaths(loadProjectConfig({ root }).config);
}

/** Файлы, которые трогает закрытие итерации: один список для снимка, отката и коммита. */
export function journalFiles(paths = workspaceJournalPaths(), extra = []) {
  return [...new Set([paths.metrics, paths.retro, paths.cycle, paths.raw, ...extra])];
}

/** Дописать строку журнала, создав каталог: журнал может жить в нестандартном месте конфига. */
function appendJournal(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, text);
}

/**
 * Записать строку метрики: store -> рендер -> файл (шапка при создании).
 * @param {{store: object, row: object, paths?: object, iteration?: string|number|null,
 *   model?: string|null, kind?: string|null}} params
 * @returns {{entry: object, line: string}} записанная строка store и её рендер.
 */
export function recordMetric({ store, row, paths = workspaceJournalPaths(), iteration = null, model = null, kind = null } = {}) {
  if (!store?.journals?.iterations?.add) throw new TypeError('recordMetric.store: нужен открытый store');
  const entry = store.journals.iterations.add({
    iteration: iteration == null || iteration === '' ? null : String(iteration),
    card: row.card, date: row.date, tCode: row.tCode, tReview: row.tReview, rounds: row.rounds,
    gates: row.gates, flakes: row.flakes, files: row.files, tree: row.tree, outcome: row.outcome,
    note: row.note, model: model || null, kind: kind || null,
    source: ['measured', 'manual', 'unreliable'].includes(row.source) ? row.source : 'manual',
  });
  const line = renderMetricRow(entry) + '\n';
  if (fs.existsSync(paths.metrics)) appendJournal(paths.metrics, line);
  else {
    fs.mkdirSync(path.dirname(paths.metrics), { recursive: true });
    fs.writeFileSync(paths.metrics, METRICS_HEADER + line);
  }
  return { entry, line };
}

/**
 * Записать мини-ретро итерации: store -> рендер -> файл.
 * @param {{store: object, entry: object, paths?: object}} params
 * @returns {{entry: object, block: string}} запись store и её рендер.
 */
export function recordRetro({ store, entry, paths = workspaceJournalPaths() } = {}) {
  if (!store?.journals?.retros?.add) throw new TypeError('recordRetro.store: нужен открытый store');
  const stored = store.journals.retros.add(entry);
  const block = renderRetroEntry(stored);
  appendJournal(paths.retro, block);
  return { entry: stored, block };
}

/** Снимок журналов до записей: Buffer или null («файла не было»). */
export function snapshotJournals(files = []) {
  const snapshot = new Map();
  for (const file of files) {
    try { snapshot.set(file, fs.readFileSync(file)); } catch { snapshot.set(file, null); }
  }
  return snapshot;
}

/** Вернуть файлы к снимку: null значит «файла не было» - удалить. */
export function restoreJournals(snapshot = new Map()) {
  for (const [file, content] of snapshot) {
    try {
      if (content === null) fs.unlinkSync(file);
      else fs.writeFileSync(file, content);
    } catch { /* файл занят - остальные всё равно восстанавливаем */ }
  }
}

/**
 * Откат незакрытой итерации: файлы из снимка и строки этой итерации из store
 * (иначе повтор даст дубль).
 * @returns {{removed: number}} сколько строк store удалено.
 */
export function rollbackIteration({ snapshot = new Map(), store = null, iteration = null } = {}) {
  restoreJournals(snapshot);
  if (!store || iteration == null) return { removed: 0 };
  const removed = store.journals.iterations.removeByIteration(String(iteration))
    + store.journals.retros.removeByIteration(String(iteration));
  return { removed };
}

/**
 * Исход финального guard: clean - чисто; iteration-debt - красный только по долгу итераций
 * (записи сохраняются); red - всё остальное (записи откатываются). Классификация долга -
 * у вызывающего: только он знает формат вывода guard.
 * @param {{ok?: boolean, output?: string, isDebtOnly?: (text: string) => boolean}} params
 */
export function guardOutcome({ ok = true, output = '', isDebtOnly = () => false } = {}) {
  if (ok) return { status: 'clean', excerpt: '' };
  const text = String(output ?? '');
  if (isDebtOnly(text)) {
    return { status: 'iteration-debt', excerpt: text.split('\n').filter((line) => /итерации/.test(line)).join('\n') };
  }
  return { status: 'red', excerpt: text };
}

/**
 * Следующий номер итерации: единый источник - store.journals (суффиксы 13b/14b
 * не дают двум раундам один номер). Без записей - счётчики store, а не файла:
 * tasks/retro-log.md и tasks/metrics-log.md - рендер (k5887).
 * @param {{root?: string, store?: object}} [params] корень проекта или уже открытый store.
 * @returns {number} номер для закрываемой итерации.
 */
export function nextIterationNumber({ root = process.cwd(), store = null } = {}) {
  let opened = store;
  let owned = false;
  if (!opened) {
    const file = runtimeDbPath({ root });
    if (fs.existsSync(file)) {
      opened = openStore({ file });
      owned = true;
    }
  }
  try {
    if (!opened?.journals?.retros?.list) return 1;
    const retros = opened.journals.retros.list();
    const numbers = retros
      .map((entry) => Number(String(entry.iteration ?? '').match(/^\d+/)?.[0] ?? 0))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (numbers.length) return Math.max(...numbers) + 1;
    const metrics = opened.journals.iterations.list();
    return Math.max(retros.length, metrics.length) + 1;
  } finally {
    if (owned) opened.close();
  }
}

/**
 * Красный guard только по долгу итераций: каждое правило всех проблем - «итерации».
 * Структурный близнец текстового onlyIterationDebt проекта: вердикт guard не парсится.
 * @param {object[]} [problems] проблемы из runGuard (rule или rules).
 */
export function debtOnlyProblems(problems = []) {
  return Array.isArray(problems) && problems.length > 0
    && problems.every((problem) => {
      const rules = Array.isArray(problem?.rules) && problem.rules.length ? problem.rules : [problem?.rule];
      return rules.every((rule) => rule === 'итерации');
    });
}

/**
 * Закрытие итерации одной транзакцией: снимок журналов → строка метрики → запись ретро →
 * вердикт guard. clean - журналы фиксируются (commit), iteration-debt - записи сохранены
 * (guard красный только по долгу итераций), red - файлы и строки store откатываются, чтобы
 * повтор не дал дубль.
 *
 * @param {{store: object, root?: string, paths?: object, card: string, iteration: string|number,
 *   metric: {row: object, model?: string|null, kind?: string|null}, retro: object,
 *   guard?: () => {ok: boolean, output?: string}, isDebtOnly?: (text: string) => boolean,
 *   commit?: () => void, extraFiles?: string[]}} params
 *   store - открытый store; paths - пути журналов; guard - прогон финального guard;
 *   isDebtOnly - классификация долга по тексту; commit - фиксация журналов; extraFiles - ещё файлы в снимок.
 * @returns {{status: 'clean'|'iteration-debt'|'red', excerpt: string, removed: number,
 *   metric: object, retro: object, committed: boolean}}
 */
export function closeIteration({
  store,
  root = process.cwd(),
  paths = workspaceJournalPaths({ root }),
  card,
  iteration,
  metric,
  retro,
  guard = () => ({ ok: true, output: '' }),
  isDebtOnly = () => false,
  commit = () => {},
  extraFiles = [],
  actor = 'lead',
} = {}) {
  if (!store?.journals?.iterations?.add || !store?.journals?.retros?.add) {
    throw new TypeError('closeIteration.store: нужен открытый store с журналами итераций');
  }
  if (!card || iteration == null || iteration === '') throw new TypeError('closeIteration: нужны card и iteration');
  if (!metric?.row) throw new TypeError('closeIteration.metric.row: строка метрики обязательна');
  if (!retro) throw new TypeError('closeIteration.retro: запись ретро обязательна');

  // Пути журналов из конфига относительны корню проекта: файловые операции - от root, не от cwd.
  const filePaths = Object.fromEntries(Object.entries(paths).map(([key, value]) => [key, path.resolve(root, value)]));
  const snapshot = snapshotJournals(journalFiles(filePaths, extraFiles.map((file) => path.resolve(root, file))));
  let metricResult;
  let retroResult;
  try {
    metricResult = recordMetric({ store, row: metric.row, paths: filePaths, iteration, model: metric.model ?? null, kind: metric.kind ?? null });
    retroResult = recordRetro({ store, entry: retro, paths: filePaths });
  } catch (error) {
    rollbackIteration({ snapshot, store, iteration });
    throw error;
  }
  let verdict;
  try {
    verdict = guard() ?? { ok: true, output: '' };
  } catch (error) {
    // Сбой guard - не «чисто»: записи незакрытой итерации откатываются, повтор безопасен.
    rollbackIteration({ snapshot, store, iteration });
    throw error;
  }
  const outcome = guardOutcome({ ok: verdict.ok !== false, output: verdict.output ?? '', isDebtOnly });
  if (outcome.status === 'red') {
    const rollback = rollbackIteration({ snapshot, store, iteration });
    return { status: 'red', excerpt: outcome.excerpt, removed: rollback.removed, metric: metricResult, retro: retroResult, committed: false };
  }
  // k5891 (§14.1, O.2): iteration_closed пишет сервис итерации из замеров store:
  // totalMin - реальное время замера, estimateMin/errorPct - только если известны.
  if (typeof store.events?.append === 'function' && typeof store.measurements?.list === 'function') {
    try {
      const measured = metricsForCard(store, card);
      const cardExists = Boolean(store.cards?.get?.(card));
      store.events.append({
        kind: 'iteration_closed',
        cardId: cardExists ? card : null,
        actor,
        rulesVersion: '',
        payload: {
          iteration: Number(iteration),
          card,
          totalMin: measured.totalMin,
          ...(measured.estimateMin !== null ? { estimateMin: measured.estimateMin } : {}),
          ...(measured.errorPct !== null ? { errorPct: measured.errorPct } : {}),
        },
      });
    } catch { /* журнал событий недоступен - строки метрики уже записаны */ }
  }
  if (outcome.status === 'clean') commit();
  return { status: outcome.status, excerpt: outcome.excerpt, removed: 0, metric: metricResult, retro: retroResult, committed: outcome.status === 'clean' };
}
