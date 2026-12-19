/**
 * k5887 (срез 4): реестр гипотез - store, tasks/improvement-cycle.md - его рендер.
 *
 * Писатель реестра один (store.hypotheses, k5841), Markdown пишут hypotheses.mjs import/render.
 * Рантайм (guard, drift, дашборд) читает store; файл остаётся человеческим видом и
 * фолбэком ТОЛЬКО пока store пуст (первый запуск на дереве без базы). Как только в store
 * есть H, файл не читается даже при расхождении - иначе правка рендера решала бы за store.
 */
import fs from 'node:fs';

import { openStore } from '../store/index.mjs';
import { runtimeDbPath } from '../store/db.mjs';

const two = (n) => String(n).padStart(2, '0');
/** дд.мм из createdAt: формат колонки «дата» реестра. */
const registryDate = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : two(d.getDate()) + '.' + two(d.getMonth() + 1);
};

/** Строка реестра из записи store: поля, которые читают guard/hypotheses/dashboard. */
export function registryRowOf(entry) {
  return {
    id: entry.id,
    date: registryDate(entry.createdAt),
    text: entry.text,
    prediction: entry.prediction,
    metric: entry.metric,
    status: entry.status,
    evidence: entry.evidence,
    deadlineCell: '',
  };
}

/**
 * Текст реестра из store: таблица H-строк и наблюдения одной строкой на запись -
 * ровно то, что разбирают регэкспы наблюдений/упоминаний. Проза файла сюда не входит.
 */
export function renderRegistryText(entries = []) {
  const lines = [
    '| # | дата | гипотеза | предсказание | метрика | статус | доказательство |',
    '|---|---|---|---|---|---|---|',
  ];
  for (const entry of entries) {
    lines.push('| ' + [
      entry.id, registryDate(entry.createdAt), entry.text, entry.prediction, entry.metric,
      entry.status, entry.evidence,
    ].map((cell) => String(cell ?? '').replace(/\|/g, '/').replace(/\r?\n/g, ' ')).join(' | ') + ' |');
  }
  const observations = entries.flatMap((entry) => entry.observations.map((o) => ({ ...o, hypothesisId: entry.id })));
  if (observations.length) {
    lines.push('', '### Наблюдения', '');
    for (const o of observations) lines.push('- Наблюдение по ' + o.hypothesisId + ' (итерация ' + o.iteration + '): ' + o.text);
  }
  return lines.join('\n') + '\n';
}

/**
 * Реестр H из store: строки, текст и записи. null - store недоступен или пуст
 * (тогда вызывающий решает, читать ли Markdown как переходный фолбэк).
 */
export function readHypothesisRegistry({ root, file } = {}) {
  const dbFile = file ? file : runtimeDbPath({ root });
  if (!fs.existsSync(dbFile)) return null;
  let store;
  try {
    store = openStore({ file: dbFile });
    const entries = store.hypotheses.list();
    if (!entries.length) return null;
    return { source: 'store', entries, rows: entries.map(registryRowOf), mdText: renderRegistryText(entries) };
  } catch {
    return null;
  } finally {
    store?.close();
  }
}
