/**
 * Номера итераций в tasks/retro-log.md - один разбор для четырёх потребителей.
 *
 * До модуля было три копии: iterations.mjs (единственная точка правды о номерах),
 * drift.mjs (класс 2) и guard (4д через подпроцесс iterations.mjs). Хуже копий -
 * расхождение: drift считал уникальными только записи без суффикса, а iterations.mjs -
 * все метки («13» и «13b» - разные). Здесь оба счёта возвращаются явно, чтобы никто
 * не выбирал молча:
 *   - unique      - уникальные ЧИСЛА без суффиксов (контракт отчёта drift);
 *   - uniqueLabels - уникальные метки, включая «13b/14b» (контракт iterations.mjs).
 *
 * Семантика записи: «## Итерация 13b · …» - запись, вставленная задним числом рядом
 * с 13, а НЕ второй дубль 13. Дубль - только повтор той же метки.
 */

/** Все заголовки «## Итерация N[суффикс] …» в порядке файла. */
export function parseIterationEntries(text) {
  if (!text) return [];
  const lines = String(text).split(/\r?\n/);
  const entries = [];
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^## Итерация (\d+)([a-zа-я]?)\s*(.*)$/i);
    if (m) {
      const suffix = (m[2] || '').toLowerCase();
      entries.push({ line: i, offset, number: Number(m[1]), suffix, label: m[1] + suffix, tail: m[3].trim() });
    }
    offset += lines[i].length + 1;
  }
  return entries;
}

/**
 * Полный разбор номеров.
 * dups - дубли по числу без суффиксов ({number, first, second}) - прежний контракт drift.
 * dupsLabels - дубли по полной метке ({number: '13b', positions}) - контракт iterations.mjs.
 */
export function analyzeIterations(text) {
  const entries = parseIterationEntries(text);
  const seenLabels = new Map();
  const seenBase = new Map();
  const dupsLabels = [];
  const dups = [];
  entries.forEach((e, i) => {
    if (seenLabels.has(e.label)) dupsLabels.push({ number: e.label, positions: [seenLabels.get(e.label), i] });
    else seenLabels.set(e.label, i);
    if (e.suffix) return; // суффиксная запись - спутник, не отдельный номер
    if (seenBase.has(e.number)) dups.push({ number: e.number, first: seenBase.get(e.number) + 1, second: i + 1 });
    else seenBase.set(e.number, i);
  });
  const base = [...new Set(entries.filter((e) => !e.suffix).map((e) => e.number))].sort((a, b) => a - b);
  const gaps = [];
  if (base.length) for (let n = base[0]; n <= base[base.length - 1]; n++) if (!base.includes(n)) gaps.push(n);
  const rank = (e) => e.number * 10 + (e.suffix ? e.suffix.charCodeAt(0) - 96 : 0);
  const chain = entries.filter((e) => !e.suffix);
  const outOfOrder = chain.some((e, i) => i > 0 && rank(e) < rank(chain[i - 1]));
  return {
    entries,
    entriesCount: entries.length,
    unique: seenBase.size,
    uniqueLabels: seenLabels.size,
    dups,
    dupsLabels,
    gaps,
    last: base.length ? base[base.length - 1] : 0,
    outOfOrder,
  };
}
