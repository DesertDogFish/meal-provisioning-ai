/**
 * k2503: калибровка оценок по факту.
 *
 * Оценка - это обещание «сколько займёт», а не ощущение. Здесь она сверяется с фактом:
 * ошибка в минутах и процентах, медиана |ошибки|, доля попаданий в ±30% и коэффициенты
 * «минут на единицу сложности» (C1-C5), посчитанные из фактических замеров.
 *
 * Модуль чистый: никакого fs и process - вход это записи tasks/metrics-raw.jsonl.
 * Константа 3.7 здесь НЕ используется: уровень без истории честно помечается
 * «нет данных» и берёт ближайший известный коэффициент (с пометкой источника).
 */

const round1 = (n) => Math.round(n * 10) / 10;

/** Положительное число или null: 0, '', '—' - это «не замерено», а не ноль. */
function num(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Факт в минутах: 0 - валидный факт («быстрее полминуты»), а не «не замерено». */
function factMinutes(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Медиана числовых значений; пустая выборка - null (а не 0). */
export function median(values = []) {
  const sorted = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor((sorted.length - 1) / 2);
  return sorted.length % 2 ? sorted[mid] : round1((sorted[mid] + sorted[mid + 1]) / 2);
}

/**
 * Пары «оценка → факт» из finish-записей журнала.
 * Ошибка = факт − оценка (в минутах), в процентах от оценки; within30 - попал ли факт
 * в ±30% оценки. Записи без оценки/факта пропускаются: «не замерено» ≠ 0.
 */
export function estimatePairs(records = []) {
  const pairs = [];
  for (const r of records) {
    if (r?.kind !== 'finish') continue;
    const estimate = num(r.estimate_min);
    const fact = factMinutes(r.total_min);
    if (estimate === null || fact === null) continue;
    const errorMin = round1(fact - estimate);
    pairs.push({
      card: r.card ?? '',
      agent: r.agent ?? '',
      complexity: num(r.complexity),
      estimate,
      fact,
      errorMin,
      errorPct: round1((errorMin / estimate) * 100),
      within30: Math.abs(fact - estimate) <= estimate * 0.3,
      ts: r.ts ?? '',
    });
  }
  return pairs;
}

/**
 * Сводка точности по последним N парам (N - окно, как у report --last):
 * n, медиана |ошибки| в минутах, медиана ошибки со знаком (завышаю/занижаю),
 * попаданий в ±30% и их доля.
 */
export function estimateStats(records = [], { window: size = 20 } = {}) {
  const all = estimatePairs(records);
  const pairs = Number.isFinite(size) && size > 0 ? all.slice(-size) : all;
  if (!pairs.length) {
    return { n: 0, medianAbsError: null, medianErrorPct: null, within30: 0, shareWithin30: null, pairs: [] };
  }
  const abs = pairs.map((p) => Math.abs(p.errorMin));
  const pct = pairs.map((p) => p.errorPct);
  const within30 = pairs.filter((p) => p.within30).length;
  return {
    n: pairs.length,
    medianAbsError: median(abs),
    medianErrorPct: median(pct),
    within30,
    shareWithin30: Math.round((within30 / pairs.length) * 100),
    pairs,
  };
}

/**
 * Коэффициенты «минут на единицу сложности» из факта: для каждого C - медиана
 * фактических минут, делённая на C. Окно - последние N замеров (свежий факт важнее
 * старого). Уровень без данных берёт ближайший известный C (пометка source), а если
 * истории нет вообще - coefficient null, и оценку из калибровки не посчитать.
 */
export function calibrateCoefficients(records = [], { window: size = 20 } = {}) {
  const all = estimatePairs(records).filter((p) => p.complexity !== null);
  const pairs = Number.isFinite(size) && size > 0 ? all.slice(-size) : all;
  const byLevel = new Map();
  for (const p of pairs) {
    if (!byLevel.has(p.complexity)) byLevel.set(p.complexity, []);
    byLevel.get(p.complexity).push(p.fact);
  }
  const measured = [...byLevel.entries()]
    .map(([level, facts]) => ({ level, n: facts.length, medianFact: median(facts), coefficient: round1(median(facts) / level) }))
    .sort((a, b) => a.level - b.level);
  const global = measured.length ? round1(median(measured.map((m) => m.coefficient))) : null;
  const levels = {};
  for (let level = 1; level <= 5; level += 1) {
    const own = measured.find((m) => m.level === level);
    if (own) {
      levels[level] = { coefficient: own.coefficient, n: own.n, medianFact: own.medianFact, source: 'факт C' + level };
      continue;
    }
    const nearest = [...measured].sort((a, b) => Math.abs(a.level - level) - Math.abs(b.level - level) || b.n - a.n)[0];
    if (nearest) {
      levels[level] = { coefficient: nearest.coefficient, n: nearest.n, medianFact: nearest.medianFact, source: 'ближайший C' + nearest.level };
    } else {
      levels[level] = { coefficient: null, n: 0, medianFact: null, source: 'нет данных' };
    }
  }
  return { n: pairs.length, window: pairs.length, global, measured, levels };
}

/** Ожидаемые минуты по сложности из калибровки; без данных - null (а не константа). */
export function estimateMinutes(complexity, calibration) {
  const level = num(complexity);
  if (level === null || !calibration?.levels?.[level]) return null;
  const coefficient = calibration.levels[level].coefficient;
  return coefficient === null ? null : Math.round(level * coefficient);
}

/** Строка note-конвенции карточки: «Оценка: C4 · 20 мин». */
export function formatCardEstimate(complexity, minutes) {
  const level = num(complexity);
  const min = num(minutes);
  if (level === null || min === null) return null;
  return 'Оценка: C' + level + ' · ' + min + ' мин';
}

/** Разбор note-конвенции карточки; нет строки или мусор - null. */
export function parseCardEstimate(note) {
  const m = String(note ?? '').match(/Оценка:\s*C(\d)\s*·\s*(\d+(?:[.,]\d+)?)\s*мин/i);
  if (!m) return null;
  const complexity = Number(m[1]);
  const min = Number(m[2].replace(',', '.'));
  if (!(complexity >= 1 && complexity <= 5) || !(min > 0)) return null;
  return { complexity, min };
}
