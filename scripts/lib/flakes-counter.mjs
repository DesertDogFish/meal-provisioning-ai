/**
 * process-14.12 (P2): счётчик итераций с флейками.
 * Ячейка flakes в metrics-log бывает двух форматов:
 *  - «4» — размер карантина на момент закрытия (автосбор из e2e/flakes.json);
 *  - «1 из 4» — реально нечистые прогоны.
 * Итерацией с флейками считаем любую, где ведущее число > 0 в любом формате;
 * «нечистые прогоны» суммируем только из явного формата «X из N».
 */
export function flakeCell(cell) {
  const text = String(cell ?? '').trim();
  if (!text || text === '—' || /^нет данных/i.test(text)) return { present: false, bad: null, explicitBad: null, quarantine: null };
  const explicit = text.match(/^(\d+)\s*(?:из|\/)\s*(\d+)/);
  if (explicit) {
    const bad = Number(explicit[1]);
    return { present: bad > 0, bad, explicitBad: bad, quarantine: null };
  }
  const plain = text.match(/^(\d+)/);
  if (!plain) return { present: false, bad: null, explicitBad: null, quarantine: null };
  const n = Number(plain[1]);
  // Голый 0 — явный ноль, а не запись карантина; положительное голое число — размер карантина.
  if (n === 0) return { present: false, bad: 0, explicitBad: 0, quarantine: null };
  return { present: true, bad: null, explicitBad: null, quarantine: n };
}

/** Дефолты окна/лимита флейков; прод-конфиг — process-budget.json (flakes.*). */
export const FLAKE_WINDOW = 20;
export const FLAKE_MAX = 5;

export function countFlakeyIterations(cells = [], { window = FLAKE_WINDOW } = {}) {
  const list = (cells ?? []).slice(-window);
  let flakey = 0;
  let explicitBad = 0;
  let explicitRows = 0;
  let quarantine = 0;
  let quarantineRows = 0;
  for (const cell of list) {
    const f = flakeCell(cell);
    if (f.present) flakey += 1;
    if (f.explicitBad != null) { explicitRows += 1; explicitBad += f.explicitBad; }
    // Карантин — отдельная величина: не прибавляется к нечистым прогонам.
    if (f.quarantine != null) { quarantineRows += 1; quarantine += f.quarantine; }
  }
  return { rows: list.length, flakey, explicitBad, explicitRows, quarantine, quarantineRows };
}

/**
 * Открытые флейки: записи карантина e2e/flakes.json.
 * Починил флейк и снял запись - счётчик сразу падает (в отличие от окна итераций).
 */
export function countOpenFlakes(flakes) {
  const list = Array.isArray(flakes?.quarantine) ? flakes.quarantine : [];
  return list.filter((e) => e && typeof e.test === 'string' && e.test.trim()).length;
}

export function isFlakeFixCard(card) {
  return /флейк|flake|quarantine|карантин/i.test([card?.title, card?.note].filter(Boolean).join(' '));
}
