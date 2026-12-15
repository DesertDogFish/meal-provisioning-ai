/**
 * k2503/k3530: калибровка оценок по факту.
 *
 * Оценка - это обещание «сколько займёт», а не ощущение. Здесь она сверяется с фактом:
 * ошибка в минутах и процентах, медиана |ошибки|, доля попаданий в ±30% и коэффициенты
 * «минут на единицу сложности» (C1-C5), посчитанные из фактических замеров.
 *
 * Модуль чистый: никакого fs и process - вход это записи tasks/metrics-raw.jsonl.
 * Константа 3.7 здесь НЕ используется: уровень без истории честно помечается
 * «нет данных» и берёт глобальный коэффициент (с пометкой источника).
 *
 * k3530: почему прогноз был пустым.
 *   - окно резало ДО фильтра по C: в «последние 10» попадали замеры без C, и калибровать
 *     было не из чего. Теперь окно = последние N пар, у которых C есть;
 *   - finish-дубли одной карточки считались разными парами. Теперь одна строка на карточку -
 *     последний finish кодера (reviewer - отдельная работа и отдельный замер);
 *   - коэффициент был один на C, без модели и типа задачи. Теперь группа
 *     (модель × тип × C), усадка к общему k при малом n и минимум n для доверия группе;
 *   - LOO-прогноз (коэффициент без самой пары) живёт здесь же, чтобы дашборд и отчёт
 *     не считали его каждый по-своему.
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

/** Сложность C: целое 1..5 или null. */
function complexityOf(value) {
  const n = num(value);
  return n !== null && Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

/** Медиана числовых значений; пустая выборка - null (а не 0). */
export function median(values = []) {
  const sorted = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor((sorted.length - 1) / 2);
  return sorted.length % 2 ? sorted[mid] : round1((sorted[mid] + sorted[mid + 1]) / 2);
}

/** Подписи для незаполненных признаков: это группа «не указано», а не потеря записи. */
export const MODEL_UNKNOWN = 'модель не указана';
export const KIND_UNKNOWN = 'тип не указан';

/** Минимум пар в группе, чтобы ей доверять (иначе - глобальный k). */
export const MIN_TRUST = 3;
/** Сила усадки: сколько «весит» глобальный k рядом с медианой группы. */
export const SHRINK = 2;

/** Окно по умолчанию - то же, что scripts/process-budget.json → calibrationWindow. */
export const DEFAULT_WINDOW = 20;

/**
 * Одна строка на карточку: последний finish кодера.
 * Повторный finish (агент закрыл замер дважды) - это тот же замер, а не второй факт.
 * Ревьюер закрывает свою работу отдельным замером, поэтому его строки сюда не входят:
 * иначе последний finish карточки был бы ревью, и факт кодинга терялся бы.
 *
 * C, модель и тип - свойства карточки, а не конкретной попытки: если последний finish их
 * не записал (старый замер до k3530), они добираются из более ранних записей той же карточки.
 * Иначе «дедуп» терял бы уже измеренный C вместе с дублем. Finish ревьюера источником не бывает:
 * его C - про ревью, а не про кодинг.
 */
export function lastFinishByCard(records = []) {
  const last = new Map();
  const cardFacts = new Map();
  const remember = (card, fact) => {
    const prev = cardFacts.get(card) ?? {};
    cardFacts.set(card, {
      complexity: fact.complexity ?? prev.complexity ?? null,
      model: fact.model || prev.model || '',
      task_kind: fact.task_kind || prev.task_kind || '',
    });
  };
  for (const r of records ?? []) {
    if (!r.card) continue;
    const reviewer = r.role === 'reviewer';
    if (!reviewer) remember(r.card, r);
    if (r.kind !== 'finish' || reviewer) continue;
    last.set(r.card, r);
  }
  return [...last.entries()].map(([card, r]) => {
    const extra = cardFacts.get(card) ?? {};
    return {
      ...r,
      complexity: r.complexity ?? extra.complexity ?? null,
      model: r.model || extra.model || '',
      task_kind: r.task_kind || extra.task_kind || '',
    };
  });
}

/**
 * Пары «оценка → факт» из finish-записей журнала (дедуп по карточке).
 * unit = факт / C - минуты на единицу сложности; ratio = факт / база.
 * Ошибка = факт − оценка (в минутах), в процентах от оценки; within30 - попал ли факт
 * в ±30% оценки. Записи без оценки/факта пропускаются: «не замерено» ≠ 0.
 */
export function estimatePairs(records = []) {
  const pairs = [];
  for (const r of lastFinishByCard(records)) {
    const estimate = num(r.estimate_min);
    const fact = factMinutes(r.total_min);
    if (estimate === null || fact === null) continue;
    const complexity = complexityOf(r.complexity);
    const errorMin = round1(fact - estimate);
    pairs.push({
      card: r.card ?? '',
      agent: r.agent ?? '',
      model: r.model || MODEL_UNKNOWN,
      kind: r.task_kind || KIND_UNKNOWN,
      complexity,
      estimate,
      fact,
      unit: complexity === null ? null : fact / complexity,
      ratio: fact / estimate,
      errorMin,
      errorPct: round1((errorMin / estimate) * 100),
      within30: Math.abs(fact - estimate) <= estimate * 0.3,
      ts: r.ts ?? '',
    });
  }
  return pairs;
}

/** Окно: последние N элементов; N не задано - вся выборка. */
function windowOf(list, size) {
  return Number.isFinite(size) && size > 0 ? list.slice(-size) : list;
}

/** Период фактического окна по временам записей: «2026-12-14 → 2026-12-15». */
export function periodLabel(pairs = []) {
  const stamps = pairs.map((p) => String(p.ts || '').slice(0, 10)).filter(Boolean);
  if (!stamps.length) return 'даты не записаны';
  const from = stamps[0];
  const to = stamps[stamps.length - 1];
  return from === to ? from : from + ' → ' + to;
}

/**
 * Сводка точности по последним N парам (N - окно, как у report --last):
 * n, медиана |ошибки| в минутах, медиана ошибки со знаком (завышаю/занижаю),
 * попаданий в ±30% и их доля. Окно - по парам с оценкой и фактом, период - фактический.
 */
export function estimateStats(records = [], { window: size = DEFAULT_WINDOW } = {}) {
  const all = estimatePairs(records);
  const pairs = windowOf(all, size);
  if (!pairs.length) {
    return { n: 0, total: all.length, medianAbsError: null, medianErrorPct: null, within30: 0, shareWithin30: null, pairs: [], period: 'нет замеров' };
  }
  const abs = pairs.map((p) => Math.abs(p.errorMin));
  const pct = pairs.map((p) => p.errorPct);
  const within30 = pairs.filter((p) => p.within30).length;
  return {
    n: pairs.length,
    total: all.length,
    medianAbsError: median(abs),
    medianErrorPct: median(pct),
    within30,
    shareWithin30: Math.round((within30 / pairs.length) * 100),
    pairs,
    period: periodLabel(pairs),
  };
}

/** Пары с C в окне: сначала признак, потом окно (а не наоборот - в этом была ошибка k3530). */
export function calibrationWindow(records = [], { window: size = DEFAULT_WINDOW } = {}) {
  return windowOf(estimatePairs(records).filter((p) => p.complexity !== null), size);
}

/** Ключ группы: модель × тип задачи × C. Один формат для расчёта и для показа. */
export function groupKey({ model, kind, task_kind: taskKind, complexity } = {}) {
  return [model || MODEL_UNKNOWN, kind || taskKind || KIND_UNKNOWN, 'C' + (complexity ?? '?')].join(' × ');
}

/** Группы пар: медиана «минут на единицу» и усадка к общему k при малом n. */
function groupsOf(pairs, { minTrust = MIN_TRUST, shrink = SHRINK } = {}) {
  const global = median(pairs.map((p) => p.unit).filter((v) => v !== null));
  const byKey = new Map();
  for (const p of pairs) {
    const key = groupKey(p);
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(p);
  }
  const groups = [...byKey.entries()].map(([key, list]) => {
    const n = list.length;
    const medianUnit = median(list.map((p) => p.unit));
    const trusted = n >= minTrust && medianUnit !== null && global !== null;
    // Усадка: n наблюдений группы против shrink «виртуальных» наблюдений общего среднего.
    const k = round1(trusted ? (n * medianUnit + shrink * global) / (n + shrink) : global);
    return {
      key,
      model: list[0].model,
      kind: list[0].kind,
      complexity: list[0].complexity,
      n,
      medianFact: median(list.map((p) => p.fact)),
      medianUnit,
      kRaw: medianUnit === null ? null : round1(medianUnit),
      k,
      trust: trusted ? 'группа' : 'глобальный',
      source: trusted ? 'группа ' + key : 'глобальный k (n=' + n + ' < ' + minTrust + ')',
    };
  }).sort((a, b) => a.complexity - b.complexity || b.n - a.n || a.key.localeCompare(b.key));
  return { global: global === null ? null : round1(global), groups };
}

/** Калибровка по готовому окну пар: группы, уровни C1-C5 и глобальный k. */
function calibrateFromPairs(pairs, opts = {}) {
  const { global, groups } = groupsOf(pairs, opts);
  const levels = {};
  for (let level = 1; level <= 5; level += 1) {
    const own = groups.filter((g) => g.complexity === level).sort((a, b) => b.n - a.n)[0];
    if (own) {
      levels[level] = {
        coefficient: own.k, n: own.n, medianFact: own.medianFact, group: own.key, trust: own.trust,
        source: own.trust === 'группа' ? 'группа ' + own.key : 'глобальный k (мало данных)',
      };
    } else if (global !== null) {
      levels[level] = { coefficient: global, n: 0, medianFact: null, group: null, trust: 'глобальный', source: 'глобальный k' };
    } else {
      levels[level] = { coefficient: null, n: 0, medianFact: null, group: null, trust: null, source: 'нет данных' };
    }
  }
  return { n: pairs.length, window: pairs.length, global, groups, measured: groups, levels, pairs, period: periodLabel(pairs) };
}

/**
 * Коэффициенты «минут на единицу сложности» из факта: для каждой группы
 * (модель × тип × C) - медиана unit = факт/C, с усадкой к общему k.
 * Окно - последние N пар С C (свежий факт важнее старого). Группа с n < minTrust
 * не заслуживает доверия и берёт глобальный k; уровень C без своей группы - тоже.
 */
export function calibrateCoefficients(records = [], { window: size = DEFAULT_WINDOW, minTrust = MIN_TRUST, shrink = SHRINK } = {}) {
  const all = estimatePairs(records);
  const withC = all.filter((p) => p.complexity !== null);
  const pairs = windowOf(withC, size);
  return {
    ...calibrateFromPairs(pairs, { minTrust, shrink }),
    total: all.length,
    withoutC: all.length - withC.length,
    windowRequested: Number.isFinite(size) && size > 0 ? size : null,
  };
}

/** Ожидаемые минуты по сложности из калибровки; без данных - null (а не константа). */
export function estimateMinutes(complexity, calibration) {
  const level = complexityOf(complexity);
  if (level === null || !calibration?.levels?.[level]) return null;
  const coefficient = calibration.levels[level].coefficient;
  return coefficient === null ? null : Math.round(level * coefficient);
}

/**
 * Прогноз для конкретной карточки: группа ищется по модели, типу и C.
 * Нет такой группы - честный глобальный k; нет и его - null, а не выдуманное число.
 */
export function predictFor(complexity, { model, kind, task_kind: taskKind } = {}, calibration = null) {
  const level = complexityOf(complexity);
  if (level === null || !calibration) {
    return { k: null, n: 0, group: null, trust: null, minutes: null, source: 'нет данных' };
  }
  const key = groupKey({ model, kind: kind ?? taskKind, complexity: level });
  const group = (calibration.groups ?? []).find((g) => g.key === key);
  if (group) {
    return {
      k: group.k, n: group.n, group: group.key, trust: group.trust,
      minutes: group.k === null ? null : Math.round(level * group.k),
      source: group.trust === 'группа' ? 'группа' : 'глобальный k (мало данных группы)',
    };
  }
  if (calibration.global !== null && calibration.global !== undefined) {
    return {
      k: calibration.global, n: 0, group: 'глобальный k', trust: 'глобальный',
      minutes: Math.round(level * calibration.global), source: 'глобальный k (группы нет)',
    };
  }
  return { k: null, n: 0, group: null, trust: null, minutes: null, source: 'нет данных' };
}

/**
 * LOO-прогноз: для каждой пары коэффициент считается БЕЗ неё самой, иначе прогноз
 * подгоняется фактом той же итерации и ошибка выглядит нулевой.
 * Возвращает по строкам прогноз и ошибку, плюс сводку: медиана |ошибки| в % и минутах.
 */
export function looStats(records = [], { window: size = DEFAULT_WINDOW, minTrust = MIN_TRUST, shrink = SHRINK } = {}) {
  const calibration = calibrateCoefficients(records, { window: size, minTrust, shrink });
  const pairs = calibration.pairs;
  const rows = pairs.map((p, idx) => {
    const rest = pairs.filter((_, i) => i !== idx);
    const without = calibrateFromPairs(rest, { minTrust, shrink });
    const pred = predictFor(p.complexity, p, without);
    const errorMin = pred.minutes === null ? null : round1(p.fact - pred.minutes);
    const errorPct = pred.minutes ? round1((errorMin / pred.minutes) * 100) : null;
    return {
      card: p.card, complexity: p.complexity, group: pred.group, k: pred.k,
      n: pred.n, trust: pred.trust, forecast: pred.minutes, errorMin, errorPct,
      within30: pred.minutes ? Math.abs(p.fact - pred.minutes) <= pred.minutes * 0.3 : null,
    };
  });
  const measured = rows.filter((r) => r.errorPct !== null);
  const within30 = measured.filter((r) => r.within30).length;
  return {
    n: measured.length,
    total: pairs.length,
    rows,
    medianAbsErrorPct: median(measured.map((r) => Math.abs(r.errorPct))),
    medianAbsErrorMin: median(measured.map((r) => Math.abs(r.errorMin))),
    within30,
    shareWithin30: measured.length ? Math.round((within30 / measured.length) * 100) : null,
    period: calibration.period,
  };
}

/** Строка note-конвенции карточки: «Оценка: C4 · 20 мин». */
export function formatCardEstimate(complexity, minutes) {
  const level = complexityOf(complexity);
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
