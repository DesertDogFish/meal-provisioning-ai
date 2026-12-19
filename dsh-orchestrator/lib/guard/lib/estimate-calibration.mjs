/**
 * k2503/k3530/k4595: калибровка оценок по факту.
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
 *   - окно резало ДО фильтра по C: в «последние 10» попадали замеры без C;
 *   - finish-дубли одной карточки считались разными парами;
 *   - коэффициент был один на C, без модели, типа задачи, усадки и LOO.
 *
 * k4595: признаки и честное ожидание.
 *   - пара несёт модель, тип, роль (coder/reviewer) и lite; дедуп - на карточку И роль:
 *     ревью - отдельная работа, а не второй finish той же работы;
 *   - факт калибровки - РАБОТА: при записанных stage-минутах берётся их сумма без blocked,
 *     чистый замер - total, а замер без stage-минут с разгоном/blocked помечается
 *     «включает разгон/blocked» и в k не входит: ожидание не смешивается с работой;
 *   - прогноз спускается по уровням группа → модель × тип → модель → C → глобальный k
 *     и говорит, какой уровень доверия сработал.
 */

import { readEstimate } from '../../estimate.mjs';
import { isEmptyMeasure } from './measure-empty.mjs';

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

/** Минимум пар в подгруппе, чтобы ей доверять (иначе - следующий уровень). */
export const MIN_TRUST = 3;
/** Сила усадки: сколько «весит» коэффициент родителя рядом с медианой подгруппы. */
export const SHRINK = 2;

/** Окно по умолчанию - как scripts/process-budget.json → calibrationWindow (30). */
export const DEFAULT_WINDOW = 20;

/** Уровни доверия прогноза от узкого к широкому: печатаются в отчёте и брифе. */
export const TRUST = {
  group: 'C×модель×тип×роль×lite',
  modelKind: 'C×модель×тип',
  model: 'C×модель',
  level: 'C',
  global: 'глобальный',
};

/** Роль работы: старый журнал роли не писал - это кодер, а не «неизвестно». */
function roleOf(record) {
  return record.role === 'reviewer' ? 'reviewer' : 'coder';
}

/** Трёхзначный признак: true/false/null - bool или «не указано». */
function boolOrNull(value) {
  if (value === true) return true;
  if (value === false) return false;
  return null;
}

/** lite-поток (k4400): true только по явному признаку; null - «не указано», а не «полный». */
function liteOf(record) {
  if (record.lite === true || record.mode === 'lite') return true;
  if (record.lite === false) return false;
  if (Array.isArray(record.modes) && record.modes.includes('lite')) return true;
  return null;
}

function liteLabel(lite) {
  if (lite === true) return 'lite';
  if (lite === false) return 'полный';
  return 'не указано';
}

/** Сумма stage-минут работы: blocked - ожидание, а не работа. null - этапов не записано. */
function stageWorkMinutes(record) {
  const entries = record.stage_min && typeof record.stage_min === 'object' ? Object.entries(record.stage_min) : [];
  if (!entries.length) return null;
  const work = entries.filter(([name, value]) => name !== 'blocked' && Number.isFinite(Number(value)));
  return round1(work.reduce((sum, [, value]) => sum + Number(value), 0));
}

/** Ожидание вне stage: разгон до первой правки, blocked, паузы. */
function waitingMinutes(record) {
  return round1((Number(record.start_lag_min) || 0) + (Number(record.blocked_min) || 0) + (Number(record.paused_min) || 0));
}

/** Откуда взялся факт калибровки: работа по stage, чистый total или total с ожиданием. */
const BASIS = {
  work: 'работа по stage',
  clean: 'чистый замер',
  wait: 'включает разгон/blocked',
};

/**
 * Одна строка на карточку И роль: последний finish.
 * Повторный finish - тот же замер, а не второй факт. Ревьюер закрывает свою работу
 * отдельным замером, поэтому у карточки может быть два факта: кодинг и ревью.
 *
 * C, модель, тип и lite - свойства карточки/роли, а не конкретной попытки: если последний
 * finish их не записал (старый замер до k3530), они добираются из более ранних записей.
 *
 * k4982: пустой замер (меньше минуты без содержательной работы) фактом не считается -
 * это перенос потока; если раньше был содержательный finish, фактом остаётся он.
 * includeEmpty: true возвращает журнал как есть (для счётчика исключённых).
 */
export function lastFinishByCardAndRole(records = [], { includeEmpty = false } = {}) {
  const last = new Map();
  const facts = new Map();
  const remember = (key, fact) => {
    const prev = facts.get(key) ?? {};
    facts.set(key, {
      complexity: fact.complexity ?? prev.complexity ?? null,
      model: fact.model || prev.model || '',
      task_kind: fact.task_kind || prev.task_kind || '',
      lite: fact.lite ?? prev.lite ?? null,
    });
  };
  for (const record of records ?? []) {
    if (!record.card) continue;
    const key = record.card + '|' + roleOf(record);
    remember(key, record);
    if (record.kind === 'finish' && (includeEmpty || !isEmptyMeasure(record))) last.set(key, record);
  }
  return [...last.entries()].map(([key, record]) => {
    const extra = facts.get(key) ?? {};
    return {
      ...record,
      role: roleOf(record),
      complexity: record.complexity ?? extra.complexity ?? null,
      model: record.model || extra.model || '',
      task_kind: record.task_kind || extra.task_kind || '',
      lite: record.lite ?? extra.lite ?? null,
    };
  });
}

/** Последний finish кодера на карточку (тик-отчёт): ревью - отдельная работа. */
export function lastFinishByCard(records = []) {
  return lastFinishByCardAndRole(records).filter((record) => roleOf(record) === 'coder');
}

/** Сколько последних finish-фактов (карточка и роль) отброшено как пустые. */
function emptyFinishCount(records = []) {
  return lastFinishByCardAndRole(records, { includeEmpty: true }).filter((record) => isEmptyMeasure(record)).length;
}

/**
 * Пары «оценка → факт» из finish-записей (дедуп по карточке и роли).
 * unit = факт / C - минуты на единицу сложности; ratio = факт / оценка.
 * Факт калибровки - работа: при stage-минутах их сумма без blocked, чистый замер - total;
 * замер с разгоном/blocked помечается и в k не входит (unit = null).
 * Ошибка = факт − оценка в минутах и процентах; within30 - попал ли факт в ±30% оценки.
 * Записи без оценки/факта пропускаются: «не замерено» ≠ 0.
 */
export function estimatePairs(records = []) {
  const pairs = [];
  for (const record of lastFinishByCardAndRole(records)) {
    const estimate = num(record.estimate_min);
    const total = factMinutes(record.total_min);
    if (estimate === null || total === null) continue;
    const complexity = complexityOf(record.complexity);
    const work = stageWorkMinutes(record);
    const waiting = waitingMinutes(record);
    const basis = work !== null ? (work > 0 ? 'work' : 'wait') : waiting > 0 ? 'wait' : 'clean';
    const fact = basis === 'work' ? work : total;
    const lite = liteOf(record);
    const errorMin = round1(fact - estimate);
    pairs.push({
      card: record.card ?? '',
      agent: record.agent ?? '',
      role: roleOf(record),
      model: record.model || MODEL_UNKNOWN,
      kind: record.task_kind || KIND_UNKNOWN,
      lite,
      mode: liteLabel(lite),
      complexity,
      estimate,
      fact,
      total,
      workMin: work,
      waitMin: basis === 'wait' ? waiting : round1(Math.max(0, total - fact)),
      basis,
      basisLabel: BASIS[basis],
      includesWait: basis === 'wait',
      unit: complexity === null || basis === 'wait' ? null : fact / complexity,
      ratio: basis === 'wait' ? null : fact / estimate,
      errorMin,
      errorPct: round1((errorMin / estimate) * 100),
      within30: Math.abs(fact - estimate) <= estimate * 0.3,
      ts: record.ts ?? '',
    });
  }
  const timeOf = (pair) => {
    const t = Date.parse(pair.ts);
    return Number.isFinite(t) ? t : 0;
  };
  return pairs.sort((a, b) => timeOf(a) - timeOf(b));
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

/** Пары, пригодные для k: C есть и нет примеси ожидания. Сначала признак, потом окно. */
export function calibrationWindow(records = [], { window: size = DEFAULT_WINDOW } = {}) {
  return windowOf(estimatePairs(records).filter((p) => p.complexity !== null && p.unit !== null), size);
}

/**
 * Ключ полной группы: модель × тип × роль × lite × C. Один формат для расчёта и показа.
 * Роль по умолчанию (coder) и неизвестный lite в ключ не пишутся: старые k читаются
 * прежним ключом «модель × тип × C», а новые признаки лишь уточняют его.
 */
export function groupKey({ model, kind, task_kind: taskKind, role, lite, complexity } = {}) {
  const parts = [model || MODEL_UNKNOWN, kind || taskKind || KIND_UNKNOWN];
  if (role === 'reviewer') parts.push('reviewer');
  if (boolOrNull(lite) === true) parts.push('lite');
  parts.push('C' + (complexity ?? '?'));
  return parts.join(' × ');
}

const KEY_OF = {
  level: (p) => 'C' + p.complexity,
  model: (p) => [p.model || MODEL_UNKNOWN, 'C' + p.complexity].join(' × '),
  modelKind: (p) => [p.model || MODEL_UNKNOWN, p.kind || KIND_UNKNOWN, 'C' + p.complexity].join(' × '),
  group: (p) => groupKey(p),
};

/** Уровни прогноза от узкого к широкому: полная группа → модель × тип → модель → C. */
const LEVELS = [
  { id: 'level', label: TRUST.level },
  { id: 'model', label: TRUST.model },
  { id: 'modelKind', label: TRUST.modelKind },
  { id: 'group', label: TRUST.group },
];

/**
 * Иерархия коэффициентов от глобального k к полной группе (k4595).
 * k корзины = медиана unit её пар, усаженная к ГЛОБАЛЬНОМУ k (не к родителю:
 * родитель состоит из тех же пар и не регуляризует). При n < minTrust корзина
 * не доверенная и в прогноз не берётся - predictFor спускается к следующему уровню.
 */
function hierarchyOf(pairs, { minTrust = MIN_TRUST, shrink = SHRINK } = {}) {
  const globalMedian = median(pairs.map((p) => p.unit));
  const global = globalMedian === null ? null : round1(globalMedian);
  const index = {};
  for (const level of LEVELS) {
    const buckets = new Map();
    for (const pair of pairs) {
      const key = KEY_OF[level.id](pair);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(pair);
    }
    const entries = {};
    for (const [key, list] of buckets) {
      const first = list[0];
      const n = list.length;
      const medianUnit = median(list.map((p) => p.unit));
      const trusted = n >= minTrust && medianUnit !== null && global !== null;
      entries[key] = {
        key,
        level: level.id,
        label: level.label,
        n,
        medianUnit: medianUnit === null ? null : round1(medianUnit),
        medianFact: median(list.map((p) => p.fact)),
        kRaw: medianUnit === null ? null : round1(medianUnit),
        k: trusted ? round1((n * medianUnit + shrink * global) / (n + shrink)) : global,
        trusted,
        trust: trusted ? level.label : TRUST.global,
        model: first.model,
        kind: first.kind,
        role: first.role,
        mode: first.mode,
        complexity: first.complexity,
      };
    }
    index[level.id] = entries;
  }
  return { global, index };
}

/** Коэффициенты C1-C5 для брифа и guard: уровень доверенный - свой, иначе глобальный. */
function levelsOf(index, global) {
  const levels = {};
  for (let level = 1; level <= 5; level += 1) {
    const bucket = index.level?.['C' + level];
    if (!bucket) {
      levels[level] = global === null
        ? { coefficient: null, n: 0, medianFact: null, group: null, trust: null, source: 'нет данных' }
        : { coefficient: global, n: 0, medianFact: null, group: null, trust: TRUST.global, source: 'глобальный k' };
    } else if (bucket.trusted) {
      levels[level] = {
        coefficient: bucket.k, n: bucket.n, medianFact: bucket.medianFact, group: bucket.key,
        trust: TRUST.level, source: 'уровень C' + level + ' (n=' + bucket.n + ')',
      };
    } else {
      levels[level] = {
        coefficient: bucket.k, n: bucket.n, medianFact: bucket.medianFact, group: bucket.key,
        trust: TRUST.global, source: 'глобальный k (мало данных C' + level + ': n=' + bucket.n + ')',
      };
    }
  }
  return levels;
}

/** Измерения, по которым отчёт отвечает «какой k у модели / типа / роли / lite» (k4595). */
const FEATURE_DIMS = [
  { dim: 'model', label: 'модель' },
  { dim: 'kind', label: 'тип' },
  { dim: 'role', label: 'роль' },
  { dim: 'lite', label: 'режим' },
];

function featureValue(pair, dim) {
  if (dim === 'model') return pair.model;
  if (dim === 'kind') return pair.kind;
  if (dim === 'role') return pair.role;
  if (dim === 'lite') return pair.mode;
  return String(pair[dim] ?? '?');
}

/** k по каждому значению признака отдельно (модель, тип, роль, lite) с усадкой к глобальному. */
function featuresOf(pairs, global, { minTrust = MIN_TRUST, shrink = SHRINK } = {}) {
  const out = [];
  for (const { dim, label } of FEATURE_DIMS) {
    const buckets = new Map();
    for (const pair of pairs) {
      const value = featureValue(pair, dim);
      if (!buckets.has(value)) buckets.set(value, []);
      buckets.get(value).push(pair);
    }
    for (const [value, list] of buckets) {
      const n = list.length;
      const medianUnit = median(list.map((p) => p.unit));
      const trusted = n >= minTrust && medianUnit !== null && global !== null;
      out.push({
        dim, label, value, n,
        kRaw: medianUnit === null ? null : round1(medianUnit),
        k: trusted ? round1((n * medianUnit + shrink * global) / (n + shrink)) : global,
        trust: trusted ? 'признак' : TRUST.global,
      });
    }
  }
  return out.sort((a, b) => a.dim.localeCompare(b.dim) || b.n - a.n || String(a.value).localeCompare(String(b.value)));
}

/** Калибровка по готовому окну пар: иерархия, уровни C1-C5, группы и k по признакам. */
function calibrateFromPairs(pairs, opts = {}) {
  const { minTrust = MIN_TRUST } = opts;
  const { global, index } = hierarchyOf(pairs, opts);
  const groups = Object.values(index.group ?? {})
    .map((g) => ({
      key: g.key, model: g.model, kind: g.kind, role: g.role, mode: g.mode, complexity: g.complexity,
      n: g.n, medianFact: g.medianFact, medianUnit: g.medianUnit, kRaw: g.kRaw, k: g.k,
      trust: g.trust,
      source: g.trusted ? 'группа ' + g.key : g.trust + ' k (n=' + g.n + ' < ' + minTrust + ')',
    }))
    .sort((a, b) => a.complexity - b.complexity || b.n - a.n || a.key.localeCompare(b.key));
  return {
    n: pairs.length,
    window: pairs.length,
    global,
    groups,
    measured: groups,
    levels: levelsOf(index, global),
    features: featuresOf(pairs, global, opts),
    index,
    pairs,
    period: periodLabel(pairs),
  };
}

/**
 * Коэффициенты «минут на единицу сложности» из факта (k4595): иерархия
 * группа → модель × тип → модель → C → глобальный k с усадкой на каждом уровне.
 * Окно - последние N чистых пар с C (свежий факт важнее старого); замеры
 * «включает разгон/blocked» в k не идут и видны числом excludedWait, пустые
 * замеры (<1 мин без содержательной работы) - числом excludedEmpty.
 */
export function calibrateCoefficients(records = [], { window: size = DEFAULT_WINDOW, minTrust = MIN_TRUST, shrink = SHRINK } = {}) {
  const all = estimatePairs(records);
  const withC = all.filter((p) => p.complexity !== null);
  const usable = withC.filter((p) => p.unit !== null);
  const pairs = windowOf(usable, size);
  return {
    ...calibrateFromPairs(pairs, { minTrust, shrink }),
    total: all.length,
    withC: withC.length,
    withoutC: all.length - withC.length,
    excludedWait: withC.length - usable.length,
    excludedEmpty: emptyFinishCount(records),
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
 * Прогноз для карточки по иерархии признаков (k4595): полная группа → модель × тип →
 * модель → C → глобальный k. Возвращает использованный уровень доверия и n, а не только
 * число: «глобальный» при пустой истории - честный ответ, а не выдуманное k.
 */
export function predictFor(complexity, { model, kind, task_kind: taskKind, role, lite } = {}, calibration = null) {
  const level = complexityOf(complexity);
  if (level === null || !calibration) {
    return { k: null, n: 0, group: null, trust: null, minutes: null, source: 'нет данных' };
  }
  const features = {
    model: model || MODEL_UNKNOWN,
    kind: kind || taskKind || KIND_UNKNOWN,
    role: role === 'reviewer' ? 'reviewer' : 'coder',
    lite: boolOrNull(lite),
    complexity: level,
  };
  let finest = null;
  for (const lvl of [...LEVELS].reverse()) {
    const bucket = calibration.index?.[lvl.id]?.[KEY_OF[lvl.id](features)];
    if (bucket && !finest) finest = bucket;
    if (bucket && bucket.trusted) {
      return {
        k: bucket.k, n: bucket.n, group: bucket.key, trust: bucket.label,
        minutes: Math.round(level * bucket.k), source: bucket.label + ' (n=' + bucket.n + ')',
      };
    }
  }
  if (calibration.global !== null && calibration.global !== undefined) {
    return {
      k: calibration.global, n: finest?.n ?? 0, group: finest?.key ?? 'глобальный k', trust: TRUST.global,
      minutes: Math.round(level * calibration.global), source: 'глобальный k (мало данных)',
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
  const rows = pairs.map((pair, idx) => {
    const rest = pairs.filter((_, i) => i !== idx);
    const without = calibrateFromPairs(rest, { minTrust, shrink });
    const pred = predictFor(pair.complexity, pair, without);
    const errorMin = pred.minutes === null ? null : round1(pair.fact - pred.minutes);
    const errorPct = pred.minutes ? round1((errorMin / pred.minutes) * 100) : null;
    return {
      card: pair.card, complexity: pair.complexity, role: pair.role, group: pred.group, k: pred.k,
      n: pred.n, trust: pred.trust, forecast: pred.minutes, errorMin, errorPct,
      within30: pred.minutes ? Math.abs(pair.fact - pred.minutes) <= pred.minutes * 0.3 : null,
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

/**
 * Оценка карточки: структурные поля complexity/estimateMinutes (или estimateMin) сильнее
 * note-конвенции, note - фолбэк для старых карточек. Принимает карточку или строку note.
 * Нет оценки или мусор - null.
 */
export function parseCardEstimate(cardOrNote) {
  const estimate = readEstimate(typeof cardOrNote === 'string' || cardOrNote == null ? { note: cardOrNote } : cardOrNote);
  return estimate ? { complexity: estimate.complexity, min: estimate.minutes } : null;
}
