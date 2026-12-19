/** k2217: тренд качества из существующих источников (файлы, any, TODO, покрытие, дубли). */

export const BIG_FILE = 500;

/** Счётчики по исходникам: entries = [{ path, lines, text }]. */
export function fileStats(entries = []) {
  const big = entries.filter((e) => Number(e.lines) > BIG_FILE);
  const anyCount = entries.reduce((n, e) => n + (String(e.text).match(/(:\s*any\b|<any>|as any)/g) || []).length, 0);
  const todoCount = entries.reduce((n, e) => n + (String(e.text).match(/TODO/g) || []).length, 0);
  return { files: entries.length, bigFiles: big.length, any: anyCount, todo: todoCount };
}

/** Топ худших файлов по длине. */
export function worstFiles(entries = [], n = 5) {
  return [...entries]
    .sort((a, b) => Number(b.lines) - Number(a.lines))
    .slice(0, n)
    .map((e) => ({ path: e.path, lines: Number(e.lines) }));
}

/** Дельта между снимками качества (тренд между карточками). */
export function trend(prev, cur) {
  if (!prev) return null;
  const keys = ['bigFiles', 'any', 'todo'];
  return Object.fromEntries(keys.map((k) => [k, Number(cur?.[k] ?? 0) - Number(prev?.[k] ?? 0)]));
}

/** Готовая секция отчёта «quality». */
export function formatSection({ stats, worst = [], delta = null, coverage = null, duplicates = 'нет jscpd' }) {
  const sign = (n) => (n > 0 ? '+' + n : String(n));
  const trendText = delta ? `тренд: файлы>500 ${sign(delta.bigFiles)} · any ${sign(delta.any)} · TODO ${sign(delta.todo)}` : 'тренд: первая запись';
  const cov = coverage ? `покрытие: ${Object.entries(coverage).filter(([, v]) => v != null).map(([k, v]) => k + ' ' + v + '%').join(' · ') || 'не замерено'}` : 'покрытие: нет';
  return [
    `quality: файлов ${stats.files} · >500 строк ${stats.bigFiles} · any ${stats.any} · TODO ${stats.todo} · дубли: ${duplicates}`,
    cov,
    trendText,
    ...(worst.length ? ['худшие файлы:', ...worst.map((w) => `  ${w.lines} строк · ${w.path}`)] : []),
  ];
}
