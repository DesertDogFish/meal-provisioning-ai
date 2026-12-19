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
import { renderMetricRow, renderRetroEntry } from '../store/index.mjs';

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
