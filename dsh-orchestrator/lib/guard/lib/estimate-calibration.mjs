/**
 * k2503/k3530/k4595/k5929: калибровка оценок по факту и методика k5926.
 *
 * Оценка - это обещание «сколько займёт», а не ощущение. Здесь она сверяется с фактом:
 * работа агента (не календарь), сложность C1-C5, коэффициенты k по иерархии
 * C×модель×тип×роль×режим → ... → роль×C → C → глобальный, усадка к ближайшему
 * надёжному родителю, эмпирические P50/P80/[P10;P90], честные метрики качества
 * (MedAPE, ±30%, bias, покрытие) и rolling-origin бэктест.
 *
 * Модуль чистый: никакого fs и process - вход это записи tasks/metrics-raw.jsonl или
 * формы finish из store (calibrationRecordsFromStore). Константа 3.7 не используется:
 * без истории прогноз честно null с пометкой «нет истории».
 *
 * k5929 (методика k5926, references/estimation.md):
 *   - один модуль и одно окно для guard/брифа/тика/панели/таймера: DEFAULT_WINDOW=180,
 *     настройка окна - store → experiments.calibrationWindow (calibrationWindowOf);
 *   - MIN_TRUST=5, SHRINK=4, роль в каждом уровне иерархии; ROLE_UNKNOWN не смешивается
 *     с coder/reviewer (старый журнал без роли - кодер, это зафиксировано отдельно);
 *   - факт = работа по именованным этапам без blocked/bootstrap/other; авто-other без
 *     разбивки - work_unknown (в k не входит), ожидание - отдельно, счётчики
 *     excludedEmpty/excludedWait/excludedUnknownWork/excludedDuplicate;
 *   - predictFor отдаёт { minutes (P50), p80, p10, p90, group, trust, n, k, source,
 *     lowData }; квантили эмпирические по корзине, q80/q10/q90 усаживаются при n<8;
 *   - APE/±30% считаются от факта, bias% = median((forecast-fact)/fact*100) (>0 -
 *     прогноз завышает), покрытие [P10;P90] и P80, rolling-origin по ts (LOO - диагностика).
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

function positiveNumbers(values) {
  return values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
}

/** Квантиль по выборке (линейная интерполяция R-7, как numpy/Excel PERCENTILE.INC). */
export function quantile(values = [], q = 0.5) {
  const sorted = positiveNumbers(values);
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * Math.min(1, Math.max(0, q));
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

/** Медиана числовых значений; пустая выборка - null (а не 0). */
export function median(values = []) {
  const q = quantile(values, 0.5);
  return q === null ? null : round1(q);
}

/** Подписи для незаполненных признаков: это группа «не указано», а не потеря записи. */
export const MODEL_UNKNOWN = 'модель не указана';
export const KIND_UNKNOWN = 'тип не указан';
export const ROLE_UNKNOWN = 'роль не указана';
export const MODE_UNKNOWN = 'режим не указан';

/** Минимум пар в корзине, чтобы ей доверять (k5929: 5, у всех потребителей одно число). */
export const MIN_TRUST = 5;
/** Сила усадки: сколько «весит» коэффициент родителя рядом с медианой корзины. */
export const SHRINK = 4;
/** Окно калибровки по умолчанию: последние N валидных пар; 0 - вся история (k5924); настройка - store. */
export const DEFAULT_WINDOW = 180;
/** Ключ настройки окна в store → settings. */
export const CALIBRATION_WINDOW_SETTING = 'experiments.calibrationWindow';
/** Порог двустороннего предупреждения guard: оценка > 1.5×P80 или < P10/1.5. */
export const CALIBRATION_WARN_FACTOR = 1.5;

/** Уровни доверия прогноза от узкого к широкому: печатаются в отчёте и брифе. */
export const TRUST = {
  group: 'группа',
  modelKind: 'модель×тип×роль×C',
  model: 'модель×роль×C',
  role: 'роль×C',
  level: 'C',
  global: 'глобальный k',
  none: 'нет данных',
};

/** Старое имя уровня C для совместимости отображения. */
const TRUST_LEVEL = TRUST.level;

/**
 * Окно калибровки из store (единственный источник настройки). store недоступен -
 * DEFAULT_WINDOW; значение проверяется как целое >= 0, где 0 - вся история (k5924).
 */
export function calibrationWindowOf(store, fallback = DEFAULT_WINDOW) {
  try {
    const value = Number(store?.settings?.get?.(CALIBRATION_WINDOW_SETTING, fallback));
    return Number.isInteger(value) && value >= 0 ? value : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Роль записи: старый журнал роли не писал - это кодер (исторический формат).
 * Явно не coder/reviewer (например 'unknown') - ROLE_UNKNOWN, не смешивается молча.
 */
function roleOf(record) {
  if (record?.role === 'reviewer') return 'reviewer';
  if (record?.role === 'coder') return 'coder';
  if (record?.role === undefined || record?.role === null || record?.role === '') return 'coder';
  return ROLE_UNKNOWN;
}

/** Роль для прогноза: отсутствие/неизвестность - ROLE_UNKNOWN, а не молчаливый coder. */
function roleForPrediction(role) {
  if (role === 'reviewer') return 'reviewer';
  if (role === 'coder') return 'coder';
  return ROLE_UNKNOWN;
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

function modeLabel(lite) {
  if (lite === true) return 'lite';
  if (lite === false) return 'полный';
  return MODE_UNKNOWN;
}

/** Журнальная подпись режима (старые значения сохраняем для отображения). */
function liteLabel(lite) {
  if (lite === true) return 'lite';
  if (lite === false) return 'полный';
  return 'не указано';
}

/** Этапы, которые не являются работой среза: ожидание и подъём окружения. */
const NON_WORK_STAGES = new Set(['blocked', 'bootstrap', 'other']);

/**
 * Разбор stage_min: работа - сумма именованных рабочих этапов (без blocked,
 * bootstrap, other); other отдельно; blocked отдельно.
 */
function stageBreakdown(record) {
  const source = record?.stage_min && typeof record.stage_min === 'object' ? record.stage_min : null;
  if (!source) return null;
  const entries = Object.entries(source).filter(([, value]) => Number.isFinite(Number(value)) && Number(value) > 0);
  if (!entries.length) return null;
  let work = 0;
  let other = 0;
  let blocked = 0;
  let bootstrap = 0;
  for (const [name, value] of entries) {
    const min = Number(value);
    if (name === 'blocked') blocked += min;
    else if (name === 'bootstrap') bootstrap += min;
    else if (name === 'other') other += min;
    else if (!NON_WORK_STAGES.has(name)) work += min;
  }
  return { work: round1(work), other: round1(other), blocked: round1(blocked), bootstrap: round1(bootstrap) };
}

/** Ожидание вне stage: разгон до первой правки, blocked, паузы. */
function waitingMinutes(record) {
  return round1((Number(record.start_lag_min) || 0) + (Number(record.blocked_min) || 0) + (Number(record.paused_min) || 0));
}

/** Откуда взялся факт калибровки: работа по stage, чистый total, ожидание или авто-other. */
const BASIS = {
  work: 'работа по stage',
  clean: 'чистый замер',
  wait: 'включает разгон/blocked',
  unknown: 'работа не разделена (авто-other)',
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

/** Сколько finish-записей схлопнуто дедупом «карточка × роль». */
function duplicateFinishCount(records = []) {
  const finishes = (records ?? []).filter((record) => record?.kind === 'finish' && record.card);
  return Math.max(0, finishes.length - lastFinishByCardAndRole(records, { includeEmpty: true }).length);
}

/**
 * Пары «оценка → факт» из finish-записей (дедуп по карточке и роли).
 * Единое определение факта (k5929): работа - сумма именованных рабочих этапов без
 * blocked/bootstrap/other; авто-other без разбивки - basis='unknown' (work_unknown,
 * в k не входит); ожидание (start_lag/blocked/paused) - отдельно; старый чистый замер
 * без stage-минут - total. unit = факт / C; ошибка = факт − оценка; APE/±30% - от факта.
 */
export function estimatePairs(records = []) {
  const pairs = [];
  for (const record of lastFinishByCardAndRole(records)) {
    const estimate = num(record.estimate_min);
    const total = factMinutes(record.total_min);
    if (estimate === null || total === null) continue;
    const complexity = complexityOf(record.complexity);
    const breakdown = stageBreakdown(record);
    const waiting = waitingMinutes(record);
    let basis;
    let fact;
    let workMin;
    let waitMin;
    if (breakdown) {
      if (breakdown.work > 0) {
        basis = 'work';
        fact = breakdown.work;
        workMin = breakdown.work;
        waitMin = round1(Math.max(0, total - fact));
      } else if (breakdown.other > 0) {
        // k5926 §4.1: авто-этап other на всё время - календарь, а не работа.
        basis = 'unknown';
        fact = total;
        workMin = 0;
        waitMin = round1(Math.max(0, total - fact));
      } else {
        basis = 'wait';
        fact = total;
        workMin = 0;
        waitMin = waiting > 0 ? waiting : round1(breakdown.blocked + breakdown.bootstrap);
      }
    } else if (waiting > 0) {
      basis = 'wait';
      fact = total;
      workMin = 0;
      waitMin = waiting;
    } else {
      basis = 'clean';
      fact = total;
      workMin = total;
      waitMin = 0;
    }
    const lite = liteOf(record);
    const usableWork = (basis === 'work' || basis === 'clean') && fact > 0;
    const errorMin = round1(fact - estimate);
    const errorPct = fact > 0 ? round1(((fact - estimate) / fact) * 100) : null;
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
      workMin,
      waitMin,
      basis,
      basisLabel: BASIS[basis],
      includesWait: basis === 'wait',
      workUnknown: basis === 'unknown',
      unit: complexity === null || !usableWork ? null : fact / complexity,
      ratio: usableWork && estimate > 0 ? fact / estimate : null,
      errorMin,
      errorPct,
      within30: fact > 0 ? Math.abs(fact - estimate) <= fact * 0.3 : false,
      ts: record.ts ?? '',
    });
  }
  const timeOf = (pair) => {
    const t = Date.parse(pair.ts);
    return Number.isFinite(t) ? t : 0;
  };
  return pairs.sort((a, b) => timeOf(a) - timeOf(b));
}

/** Окно: последние N элементов; N = 0 или не задано - вся выборка (k5924). */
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

/** Пары, пригодные для k: C есть, факт - работа > 0, ожидание/other не входят. */
function usablePairs(records = []) {
  return estimatePairs(records).filter((p) => p.complexity !== null && p.unit !== null && p.fact > 0);
}

/**
 * Сводка точности «база estimate_min против факта» (без калибровки) на окне:
 * n, медиана |ошибки| в минутах, MedAPE (от факта), ±30% от факта, bias% (медиана и
 * среднее). Знаменатель процентов - факт (k5926 §6.1).
 */
export function estimateStats(records = [], { window: size = DEFAULT_WINDOW } = {}) {
  const all = estimatePairs(records);
  const pairs = windowOf(all, size);
  const rows = pairs.filter((p) => p.fact > 0 && p.estimate !== null && p.estimate !== undefined).map((p) => ({
    card: p.card, complexity: p.complexity, role: p.role, model: p.model,
    estimate: p.estimate, fact: p.fact, forecast: p.estimate,
    errorMin: round1(p.fact - p.estimate),
  }));
  const summary = summaryOfRows(rows);
  return {
    n: summary.n,
    total: all.length,
    medianAbsError: median(rows.map((r) => Math.abs(r.errorMin))),
    medianErrorPct: summary.biasMedian,
    within30: summary.within30,
    shareWithin30: summary.shareWithin30,
    medApe: summary.medApe,
    biasMedian: summary.biasMedian,
    biasMean: summary.biasMean,
    pairs: pairs,
    rows: summary.rows,
    period: pairs.length ? periodLabel(pairs) : 'нет замеров',
  };
}

/**
 * Пары окна калибровки: сначала признак C и работа, потом окно (в этом был корень k3530).
 */
export function calibrationWindow(records = [], { window: size = DEFAULT_WINDOW } = {}) {
  return windowOf(usablePairs(records), size);
}

/**
 * Ключи уровней иерархии. Роль входит в КАЖДЫЙ уровень; режим - в полную группу.
 * C×модель×тип×роль×режим → C×модель×тип×роль → C×модель×роль → C×роль → C.
 */
export function groupKey({ model, kind, task_kind: taskKind, role, lite, complexity } = {}) {
  const parts = [
    model || MODEL_UNKNOWN,
    kind || taskKind || KIND_UNKNOWN,
    roleForPrediction(role),
    modeLabel(boolOrNull(lite)),
    'C' + (complexity ?? '?'),
  ];
  return parts.join(' × ');
}

const LEVELS = [
  { id: 'group', label: TRUST.group, key: (p) => groupKey(p) },
  {
    id: 'modelKind',
    label: TRUST.modelKind,
    key: (p) => [
      p.model || MODEL_UNKNOWN,
      p.kind || KIND_UNKNOWN,
      roleForPrediction(p.role),
      'C' + p.complexity,
    ].join(' × '),
  },
  {
    id: 'model',
    label: TRUST.model,
    key: (p) => [p.model || MODEL_UNKNOWN, roleForPrediction(p.role), 'C' + p.complexity].join(' × '),
  },
  {
    id: 'role',
    label: TRUST.role,
    key: (p) => [roleForPrediction(p.role), 'C' + p.complexity].join(' × '),
  },
  { id: 'level', label: TRUST.level, key: (p) => 'C' + p.complexity },
];

/** Квантили выборки unit: p10/p50/p80/p90. */
function rawQuantiles(units) {
  const sorted = positiveNumbers(units);
  if (!sorted.length) return { q10: null, q50: null, q80: null, q90: null };
  const q = (p) => {
    const position = (sorted.length - 1) * p;
    const lower = Math.floor(position);
    const upper = Math.ceil(position);
    return lower === upper ? sorted[lower] : sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
  };
  return { q10: q(0.1), q50: q(0.5), q80: q(0.8), q90: q(0.9) };
}

function shrinkValue(n, value, parent, shrink) {
  if (value === null) return parent;
  if (parent === null) return value;
  return (n * value + shrink * parent) / (n + shrink);
}

/** Вес пары: по умолчанию равный 1; при дрейфе/явных весах - свежесть. */
const weightOf = (pair) => (Number.isFinite(Number(pair?.weight)) && Number(pair.weight) > 0 ? Number(pair.weight) : 1);
const allEqualWeights = (pairs) => pairs.every((p) => weightOf(p) === 1);

/** Эффективный размер выборки n_eff = (Σw)^2 / Σw^2 (k5926 §4.2). */
function effectiveN(weights = []) {
  let sum = 0;
  let sq = 0;
  for (const w of weights) {
    if (!(Number.isFinite(w) && w > 0)) continue;
    sum += w;
    sq += w * w;
  }
  return sq > 0 ? (sum * sum) / sq : 0;
}

/** Взвешенные квантили (кумулятивная доля веса); при равных весах путь не используется. */
function weightedQuantiles(entries = []) {
  const list = entries
    .map((e) => ({ value: Number(e.value), weight: Number(e.weight) }))
    .filter((e) => Number.isFinite(e.value) && Number.isFinite(e.weight) && e.weight > 0)
    .sort((a, b) => a.value - b.value);
  if (!list.length) return { q10: null, q50: null, q80: null, q90: null };
  const total = list.reduce((s, e) => s + e.weight, 0);
  const at = (p) => {
    const target = total * p;
    let cum = 0;
    for (const e of list) {
      cum += e.weight;
      if (cum >= target) return e.value;
    }
    return list[list.length - 1].value;
  };
  return { q10: at(0.1), q50: at(0.5), q80: at(0.8), q90: at(0.9) };
}

function medianOf(entries, weighted) {
  if (!weighted) return medianRaw(entries.map((e) => e.value));
  return weightedQuantiles(entries).q50;
}

function quantilesOf(entries, weighted) {
  return weighted ? weightedQuantiles(entries) : rawQuantiles(entries.map((e) => e.value));
}

/** Вес по свежести w = 0.5^(возраст_дней / 60) относительно now (k5926 §4.2). */
export function recencyWeights(pairs = [], { now = Date.now() } = {}) {
  const nowMs = typeof now === 'number' ? now : Date.parse(String(now));
  const ref = Number.isFinite(nowMs) ? nowMs : Date.now();
  return pairs.map((pair) => {
    const t = Date.parse(pair.ts ?? '');
    const ageDays = Number.isFinite(t) ? Math.max(0, (ref - t) / 86400000) : 0;
    return 0.5 ** (ageDays / 60);
  });
}

/** Дрейф по rolling-origin: последние 30 против предыдущих (bias >15 п.п. или MedAPE >10 п.п.). */
function driftOf(records, opts) {
  const bt = backtestStats(records, { ...opts, weights: 'none' });
  if (bt.rows.length < 20) return { drift: false, reason: 'мало строк бэктеста' };
  const last = bt.rows.slice(-30);
  const prev = bt.rows.slice(0, Math.max(0, bt.rows.length - 30));
  if (!prev.length) return { drift: false, reason: 'нет предыдущих строк' };
  const a = summarize(last.map(rowMetrics).filter(Boolean));
  const b = summarize(prev.map(rowMetrics).filter(Boolean));
  const biasDiff = a.biasMedian === null || b.biasMedian === null ? 0 : Math.abs(a.biasMedian - b.biasMedian);
  const apeDiff = a.medApe === null || b.medApe === null ? 0 : Math.abs(a.medApe - b.medApe);
  return {
    drift: biasDiff > 15 || apeDiff > 10,
    biasDiff: round1(biasDiff), apeDiff: round1(apeDiff),
    last: { n: a.n, biasMedian: a.biasMedian, medApe: a.medApe },
    prev: { n: b.n, biasMedian: b.biasMedian, medApe: b.medApe },
  };
}

/**
 * Веса калибровки: равные по умолчанию; при парах старше 60 дней и дрейфе
 * (или явно weights: 'recency'/массив) - 0.5^(возраст/60). Возвращает {weights, info}.
 */
function resolveWeights(pairs, records, opts = {}) {
  const option = opts.weights;
  if (option === false || option === 'none') return { weights: null, info: { mode: 'equal' } };
  if (Array.isArray(option)) {
    if (option.length !== pairs.length) return { weights: null, info: { mode: 'equal', reason: 'длина weights ≠ числу пар' } };
    const weights = option.map((w) => (Number.isFinite(Number(w)) && Number(w) > 0 ? Number(w) : 1));
    return { weights, info: { mode: 'explicit', nEff: round1(effectiveN(weights)) } };
  }
  const nowMs = opts.now !== undefined ? (typeof opts.now === 'number' ? opts.now : Date.parse(String(opts.now))) : Date.now();
  const stamps = pairs.map((p) => Date.parse(p.ts ?? '')).filter(Number.isFinite);
  if (!stamps.length) return { weights: null, info: { mode: 'equal' } };
  const maxAgeDays = Math.max(...stamps.map((t) => (nowMs - t) / 86400000));
  if (!(maxAgeDays > 60)) return { weights: null, info: { mode: 'equal', maxAgeDays: round1(Math.max(0, maxAgeDays)) } };
  let drift = null;
  if (option !== 'recency' && option !== true) {
    drift = driftOf(records, { window: opts.window, minTrust: opts.minTrust, shrink: opts.shrink });
    if (!drift.drift) return { weights: null, info: { mode: 'equal', maxAgeDays: round1(maxAgeDays), drift } };
  }
  const raw = pairs.map((pair) => {
    const t = Date.parse(pair.ts ?? '');
    const ageDays = Number.isFinite(t) ? Math.max(0, (nowMs - t) / 86400000) : 0;
    return 0.5 ** (ageDays / 60);
  });
  return {
    weights: raw,
    info: { mode: 'recency', maxAgeDays: round1(maxAgeDays), nEff: round1(effectiveN(raw)), ...(drift ? { drift } : {}) },
  };
}

/**
 * Иерархия коэффициентов и квантилей (k5926 §4.3/5.1): от широкого уровня к узкому,
 * чтобы у каждой корзины уже были родитель k и квантили.
 * k = (n×median(unit) + SHRINK×k_parent)/(n+SHRINK), k_parent - ближайший надёжный
 * уровень выше, иначе глобальный k. q10/q80/q90 усаживаются к родительским при n<8.
 */
function hierarchyOf(pairs, { minTrust = MIN_TRUST, shrink = SHRINK } = {}) {
  const weighted = !allEqualWeights(pairs);
  const entries = pairs.map((pair) => ({ value: pair.unit, weight: weightOf(pair), fact: pair.fact }));
  const globalMedian = medianOf(entries, weighted);
  const globalQuantiles = quantilesOf(entries, weighted);
  const globalK = globalMedian;
  const globalN = effectiveN(pairs.map(weightOf));
  const index = {};
  const bucketsByLevel = {};
  const keysOfPair = new Map();
  for (const pair of pairs) keysOfPair.set(pair, LEVELS.map((level) => level.key(pair)));

  // Строим все корзины по уровням.
  for (const level of LEVELS) {
    const map = new Map();
    for (const pair of pairs) {
      const key = level.key(pair);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(pair);
    }
    bucketsByLevel[level.id] = map;
    index[level.id] = {};
  }

  for (let li = LEVELS.length - 1; li >= 0; li -= 1) {
    const level = LEVELS[li];
    for (const [key, list] of bucketsByLevel[level.id]) {
      const listEntries = list.map((p) => ({ value: p.unit, weight: weightOf(p), fact: p.fact }));
      const n = list.length;
      const nEff = effectiveN(list.map(weightOf));
      const medianUnit = medianOf(listEntries, weighted);
      const rawQ = quantilesOf(listEntries, weighted);
      const first = list[0];
      const chain = keysOfPair.get(first);
      // k_parent: ближайший надёжный родитель (n_eff >= minTrust), иначе глобальный k.
      let parentK = globalK;
      let parentQ = globalQuantiles;
      for (let pj = li + 1; pj < LEVELS.length; pj += 1) {
        const bucket = index[LEVELS[pj].id]?.[chain[pj]];
        if (!bucket) continue;
        if (parentQ === globalQuantiles) parentQ = { q10: bucket.q10, q50: bucket.q50, q80: bucket.q80, q90: bucket.q90 };
        if (bucket.trusted) {
          parentK = bucket.k;
          break;
        }
      }
      const trusted = nEff >= minTrust && medianUnit !== null && globalK !== null;
      const k = trusted
        ? (nEff * medianUnit + shrink * parentK) / (nEff + shrink)
        : globalK;
      const shrinkQuants = nEff < 8 && parentQ;
      const q10 = shrinkQuants ? shrinkValue(nEff, rawQ.q10, parentQ.q10, shrink) : rawQ.q10;
      const q50 = shrinkQuants ? shrinkValue(nEff, rawQ.q50, parentQ.q50, shrink) : rawQ.q50;
      const q80 = shrinkQuants ? shrinkValue(nEff, rawQ.q80, parentQ.q80, shrink) : rawQ.q80;
      const q90 = shrinkQuants ? shrinkValue(nEff, rawQ.q90, parentQ.q90, shrink) : rawQ.q90;
      index[level.id][key] = {
        key,
        level: level.id,
        label: level.label,
        n,
        nEff,
        medianUnit: medianUnit === null ? null : round1(medianUnit),
        medianFact: medianOf(listEntries.map((e) => ({ value: e.fact, weight: e.weight })), weighted),
        kRaw: medianUnit === null ? null : round1(medianUnit),
        k,
        kRounded: round1(k),
        trusted,
        trust: trusted ? level.label : TRUST.global,
        q10, q50, q80, q90,
        q10Rounded: q10 === null ? null : round1(q10),
        q80Rounded: q80 === null ? null : round1(q80),
        q90Rounded: q90 === null ? null : round1(q90),
        model: first.model || MODEL_UNKNOWN,
        kind: first.kind || KIND_UNKNOWN,
        role: roleForPrediction(first.role),
        mode: first.mode,
        complexity: first.complexity,
      };
    }
  }
  return { global: globalK, globalQuantiles, globalN, index };
}

/** Квантили глобальной выборки для C-уровня и фолбэка: P10/P50/P80/P90. */
function roundedQuantiles(q) {
  return {
    q10: q.q10 === null ? null : round1(q.q10),
    q50: q.q50 === null ? null : round1(q.q50),
    q80: q.q80 === null ? null : round1(q.q80),
    q90: q.q90 === null ? null : round1(q.q90),
  };
}

/** Медиана без округления для внутренних формул. */
function medianRaw(values = []) {
  const sorted = positiveNumbers(values);
  if (!sorted.length) return null;
  const mid = Math.floor((sorted.length - 1) / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid] + sorted[mid + 1]) / 2;
}

/** Коэффициенты C1-C5 для брифа и guard: корзина C доверенная - своя, иначе глобальный k. */
function levelsOf(index, global) {
  const levels = {};
  for (let level = 1; level <= 5; level += 1) {
    const bucket = index.level?.['C' + level];
    if (!bucket) {
      levels[level] = global === null
        ? { coefficient: null, n: 0, medianFact: null, group: null, trust: null, source: 'нет данных', q10: null, q80: null, q90: null }
        : { coefficient: round1(global), n: 0, medianFact: null, group: null, trust: TRUST.global, source: 'глобальный k', q10: null, q80: null, q90: null };
    } else if (bucket.trusted) {
      levels[level] = {
        coefficient: round1(bucket.k), n: bucket.n, medianFact: bucket.medianFact, group: bucket.key,
        trust: TRUST.level, source: 'уровень C' + level + ' (n=' + bucket.n + ')',
        q10: bucket.q10Rounded, q80: bucket.q80Rounded, q90: bucket.q90Rounded,
      };
    } else {
      levels[level] = {
        coefficient: global === null ? null : round1(global), n: bucket.n, medianFact: bucket.medianFact, group: bucket.key,
        trust: TRUST.global, source: 'глобальный k (мало данных C' + level + ': n=' + bucket.n + ')',
        q10: bucket.q10Rounded, q80: bucket.q80Rounded, q90: bucket.q90Rounded,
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
  if (dim === 'role') return roleForPrediction(pair.role);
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
      const weighted = !allEqualWeights(list);
      const entries = list.map((p) => ({ value: p.unit, weight: weightOf(p) }));
      const nEff = effectiveN(list.map(weightOf));
      const medianUnit = medianOf(entries, weighted);
      const trusted = nEff >= minTrust && medianUnit !== null && global !== null;
      out.push({
        dim, label, value, n, nEff: round1(nEff),
        kRaw: medianUnit === null ? null : round1(medianUnit),
        k: trusted ? round1((nEff * medianUnit + shrink * global) / (nEff + shrink)) : (global === null ? null : round1(global)),
        trust: trusted ? 'признак' : TRUST.global,
      });
    }
  }
  return out.sort((a, b) => a.dim.localeCompare(b.dim) || b.n - a.n || String(a.value).localeCompare(String(b.value)));
}

/** Калибровка по готовому окну пар: иерархия, уровни C1-C5, группы и k по признакам. */
function calibrateFromPairs(pairs, opts = {}) {
  const { minTrust = MIN_TRUST, shrink = SHRINK } = opts;
  const { global, globalQuantiles, globalN, index } = hierarchyOf(pairs, { minTrust, shrink });
  const globalRounded = global === null || global === undefined ? null : round1(global);
  const globalQ = roundedQuantiles(globalQuantiles);
  const nEff = effectiveN(pairs.map(weightOf));
  const groups = Object.values(index.group ?? {})
    .map((g) => ({
      key: g.key, model: g.model, kind: g.kind, role: g.role, mode: g.mode, complexity: g.complexity,
      n: g.n, nEff: round1(g.nEff ?? g.n), medianFact: g.medianFact, medianUnit: g.medianUnit, kRaw: g.kRaw,
      k: g.trusted ? g.kRounded : globalRounded,
      kValue: g.k,
      q10: g.q10Rounded, q80: g.q80Rounded, q90: g.q90Rounded,
      trust: g.trust,
      source: g.trusted ? 'группа ' + g.key : g.trust + ' k (n=' + g.n + ' < ' + minTrust + ')',
      trusted: g.trusted,
    }))
    .sort((a, b) => a.complexity - b.complexity || b.n - a.n || a.key.localeCompare(b.key));
  return {
    n: pairs.length,
    nEff,
    globalN,
    window: pairs.length,
    global: globalRounded,
    globalRaw: global,
    globalQuantiles: globalQ,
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
 * Коэффициенты «минут на единицу сложности» из факта (k4595/k5929): иерархия
 * C×модель×тип×роль×режим → C×модель×тип×роль → C×модель×роль → C×роль → C → глобальный k.
 * Окно - последние N валидных пар с C (по умолчанию 180; 0 - вся история); факт - работа, ожидание и
 * авто-other не входят и видны счётчиками excludedWait/excludedUnknownWork, пустые -
 * excludedEmpty, дубли - excludedDuplicate.
 */
export function calibrateCoefficients(records = [], { window: size = DEFAULT_WINDOW, minTrust = MIN_TRUST, shrink = SHRINK, ...opts } = {}) {
  const all = estimatePairs(records);
  const withC = all.filter((p) => p.complexity !== null);
  const usable = withC.filter((p) => p.unit !== null && p.fact > 0);
  const pairs = windowOf(usable, size);
  const resolved = resolveWeights(pairs, records, { ...opts, window: size, minTrust, shrink });
  const weightedPairs = resolved.weights
    ? pairs.map((pair, index) => ({ ...pair, weight: resolved.weights[index] }))
    : pairs;
  const excludedWait = withC.filter((p) => p.basis === 'wait').length;
  const excludedUnknownWork = withC.filter((p) => p.basis === 'unknown').length;
  const namedWork = withC.filter((p) => p.basis === 'work').length;
  const legacyClean = withC.filter((p) => p.basis === 'clean').length;
  // k5933: доля work_unknown среди пар с C - видна в guard/тике/панели/дашборде.
  const unknownShare = withC.length ? round1((excludedUnknownWork / withC.length) * 100) : null;
  return {
    ...calibrateFromPairs(weightedPairs, { minTrust, shrink }),
    weighting: resolved.info,
    total: all.length,
    withC: withC.length,
    withoutC: all.length - withC.length,
    excludedWait,
    excludedEmpty: emptyFinishCount(records),
    excludedUnknownWork,
    excludedDuplicate: duplicateFinishCount(records),
    namedWork,
    legacyClean,
    unknownShare,
    windowRequested: Number.isFinite(size) && size >= 0 ? size : null,
  };
}

/** Ожидаемые минуты по сложности из калибровки C-уровня; без данных - null. */
export function estimateMinutes(complexity, calibration) {
  const level = complexityOf(complexity);
  if (level === null || level === 5 || !calibration?.levels?.[level]) return null;
  const coefficient = calibration.levels[level].coefficient;
  return coefficient === null ? null : Math.max(1, Math.round(level * coefficient));
}

/**
 * Прогноз для карточки по иерархии признаков (k5929): P50 (minutes), P80, [P10;P90],
 * уровень доверия, группа, n, k. Без доверенного уровня (n >= MIN_TRUST) и глобального
 * k - честный null с lowData:true и source «нет истории», а не выдуманное число.
 * C5 не прогнозируется минутами среза (спайк + дочерние C1-C4).
 */
export function predictFor(complexity, { model, kind, task_kind: taskKind, role, lite } = {}, calibration = null) {
  const level = complexityOf(complexity);
  const empty = {
    k: null, n: 0, group: null, trust: TRUST.none, minutes: null, p50: null,
    p80: null, p10: null, p90: null, source: 'нет истории', lowData: true,
  };
  if (level === null || !calibration) return empty;
  if (level === 5) {
    return { ...empty, source: 'C5 не оценивается минутами среза (спайк и дочерние C1–C4)' };
  }
  const features = {
    model: model || MODEL_UNKNOWN,
    kind: kind || taskKind || KIND_UNKNOWN,
    role: roleForPrediction(role),
    lite: boolOrNull(lite),
    complexity: level,
  };
  let finest = null;
  // Уровни перечислены от узкого к широкому: первый доверенный и побеждает.
  for (const lvl of LEVELS) {
    const bucket = calibration.index?.[lvl.id]?.[lvl.key(features)];
    if (bucket && !finest) finest = bucket;
    if (bucket && bucket.trusted) {
      const k = bucket.k;
      const minutes = Math.max(1, Math.round(level * k));
      const p10 = Math.max(1, Math.round(level * bucket.q10));
      const p80 = Math.max(minutes, Math.max(1, Math.round(level * bucket.q80)));
      const p90 = Math.max(p80, Math.max(1, Math.round(level * bucket.q90)));
      return {
        k: round1(k), n: bucket.n, nEff: round1(bucket.nEff ?? bucket.n), group: bucket.key, trust: bucket.label,
        minutes, p50: minutes, p80, p10, p90,
        source: bucket.label + ' (n=' + bucket.n + ')', lowData: false,
        quantiles: { q10: bucket.q10Rounded, q50: bucket.medianUnit, q80: bucket.q80Rounded, q90: bucket.q90Rounded },
      };
    }
  }
  // Глобальный k - последний уровень иерархии; доверенный, только если всего пар >= MIN_TRUST.
  const globalRaw = calibration.globalRaw ?? (calibration.global === null || calibration.global === undefined ? null : calibration.global);
  const globalN = Number.isFinite(calibration.nEff) ? calibration.nEff : (Number.isInteger(calibration.n) ? calibration.n : 0);
  const gq = calibration.globalQuantiles ?? null;
  if (globalRaw !== null && globalRaw !== undefined && globalN >= MIN_TRUST) {
    const minutes = Math.max(1, Math.round(level * globalRaw));
    const q10Unit = gq?.q10;
    const q80Unit = gq?.q80;
    const q90Unit = gq?.q90;
    const p10 = q10Unit == null ? null : Math.max(1, Math.round(level * q10Unit));
    const p80 = q80Unit == null ? null : Math.max(minutes, Math.max(1, Math.round(level * q80Unit)));
    const p90 = q90Unit == null ? null : Math.max(p80 ?? minutes, Math.max(1, Math.round(level * q90Unit)));
    return {
      k: round1(globalRaw), n: calibration.n ?? globalN, nEff: round1(globalN), group: 'глобальный k', trust: TRUST.global,
      minutes, p50: minutes, p80, p10, p90,
      source: 'глобальный k (n=' + (calibration.n ?? globalN) + ')', lowData: false,
    };
  }
  return finest ? { ...empty, n: finest.n, group: finest.key, source: 'нет истории (мало данных: n=' + finest.n + ' < ' + MIN_TRUST + ')' } : empty;
}

/** Разбиение метрик по срезу: C, роль, модель. */
function sliceSummary(rows) {
  const by = (keyOf) => {
    const map = new Map();
    for (const row of rows) {
      const key = keyOf(row);
      if (key === null || key === undefined) continue;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(row);
    }
    const out = [];
    for (const [key, list] of map) {
      const summary = summarize(list);
      out.push({ key, n: summary.n, medApe: summary.medApe, shareWithin30: summary.shareWithin30, biasMedian: summary.biasMedian, coverage80: summary.coverage80, coverageP80: summary.coverageP80 });
    }
    return out;
  };
  return {
    byComplexity: by((row) => row.complexity),
    byRole: by((row) => row.role || '—'),
    byModel: by((row) => row.model || MODEL_UNKNOWN),
  };
}

/** Метрики строк прогноза: APE%/±30% от факта, bias%, покрытие интервала и P80. */
function rowMetrics(row) {
  const fact = Number(row.fact);
  const forecast = row.forecast === null || row.forecast === undefined ? null : Number(row.forecast);
  if (!Number.isFinite(fact) || fact <= 0 || !Number.isFinite(forecast)) return null;
  const errorMin = round1(fact - forecast);
  const apePct = round1((Math.abs(fact - forecast) / fact) * 100);
  const biasPct = round1(((forecast - fact) / fact) * 100);
  const within30 = Math.abs(fact - forecast) <= fact * 0.3;
  const hasInterval = Number.isFinite(row.p10) && Number.isFinite(row.p90);
  const hasP80 = Number.isFinite(row.p80);
  const inInterval = hasInterval ? fact >= row.p10 && fact <= row.p90 : null;
  const withinP80 = hasP80 ? fact <= row.p80 : null;
  const reason = [];
  if (hasP80 && fact > row.p80) reason.push('>P80');
  if (hasInterval && fact < row.p10) reason.push('<P10');
  if (hasInterval && fact > row.p90) reason.push('>P90');
  return {
    ...row,
    fact, forecast, errorMin, apePct, biasPct, within30,
    inInterval, withinP80, miss: reason.length > 0, missReasons: reason,
  };
}

function summarize(measuredRows) {
  if (!measuredRows.length) {
    return { n: 0, medApe: null, shareWithin30: null, within30: 0, biasMedian: null, biasMean: null, coverage80: null, coverageP80: null };
  }
  const aps = measuredRows.map((r) => r.apePct);
  const biases = measuredRows.map((r) => r.biasPct);
  const within30 = measuredRows.filter((r) => r.within30).length;
  const withInterval = measuredRows.filter((r) => r.inInterval !== null);
  const withP80 = measuredRows.filter((r) => r.withinP80 !== null);
  return {
    n: measuredRows.length,
    medApe: median(aps),
    shareWithin30: round1((within30 / measuredRows.length) * 100),
    within30,
    biasMedian: median(biases),
    biasMean: round1(biases.reduce((s, v) => s + v, 0) / biases.length),
    coverage80: withInterval.length ? round1((withInterval.filter((r) => r.inInterval).length / withInterval.length) * 100) : null,
    coverageP80: withP80.length ? round1((withP80.filter((r) => r.withinP80).length / withP80.length) * 100) : null,
  };
}

function summaryOfRows(rows) {
  const measured = rows.map(rowMetrics).filter(Boolean);
  const summary = summarize(measured);
  return {
    ...summary,
    rows: measured,
    misses: measured.filter((r) => r.miss).map((r) => ({
      card: r.card, complexity: r.complexity, role: r.role, model: r.model,
      forecast: r.forecast, p50: r.forecast, p80: r.p80 ?? null, p10: r.p10 ?? null, p90: r.p90 ?? null,
      fact: r.fact, errorMin: r.errorMin, apePct: r.apePct, biasPct: r.biasPct,
      reasons: r.missReasons,
    })),
    ...sliceSummary(measured),
    total: rows.length,
    skipped: rows.length - measured.length,
  };
}

/**
 * LOO-прогноз (диагностика): для каждой пары коэффициент считается БЕЗ неё самой.
 * Основная честная оценка - backtestStats (rolling-origin), LOO - быстрый контроль.
 */
export function looStats(records = [], { window: size = DEFAULT_WINDOW, minTrust = MIN_TRUST, shrink = SHRINK } = {}) {
  const pairs = calibrationWindow(records, { window: size });
  const rows = pairs.map((pair, idx) => {
    const rest = pairs.filter((_, i) => i !== idx);
    const without = calibrateFromPairs(rest, { minTrust, shrink });
    const pred = predictFor(pair.complexity, pair, without);
    return {
      card: pair.card, complexity: pair.complexity, role: pair.role, model: pair.model,
      group: pred.group, k: pred.k, n: pred.n, trust: pred.trust,
      forecast: pred.minutes, p10: pred.p10, p80: pred.p80, p90: pred.p90,
      estimate: pair.estimate, fact: pair.fact,
      errorMin: pred.minutes === null ? null : round1(pair.fact - pred.minutes),
      errorPct: pred.minutes === null || pair.fact <= 0 ? null : round1(((pred.minutes - pair.fact) / pair.fact) * 100),
      ts: pair.ts,
    };
  });
  const summary = summaryOfRows(rows);
  const errorsMin = summary.rows.map((r) => Math.abs(r.errorMin));
  return {
    ...summary,
    medianAbsErrorPct: summary.medApe,
    medianAbsErrorMin: median(errorsMin),
    period: pairs.length ? periodLabel(pairs) : 'нет замеров',
    total: pairs.length,
  };
}

/** Обучающая калибровка на подмножестве пар: без счётчиков и без рекурсии. */
function trainOn(pairs, { minTrust = MIN_TRUST, shrink = SHRINK } = {}) {
  return calibrateFromPairs(pairs, { minTrust, shrink });
}

/**
 * Rolling-origin бэктест (k5926 §6.2): пары сортируются по ts; для каждой пары начиная
 * с 11-й калибровка строится только по ПРЕДЫДУЩИМ парам с тем же окном, затем прогноз
 * и ошибка. Никакой утечки будущего. Плюс базовые линии: сырая база estimate и
 * C × глобальный k, посчитанный на том же прошлом.
 */
export function backtestStats(records = [], { window: size = DEFAULT_WINDOW, minTrust = MIN_TRUST, shrink = SHRINK } = {}) {
  const pairs = calibrationWindow(records, { window: size });
  const rows = [];
  for (let i = 10; i < pairs.length; i += 1) {
    const pair = pairs[i];
    const train = pairs.slice(0, i);
    const calibration = trainOn(train, { minTrust, shrink });
    const pred = predictFor(pair.complexity, pair, calibration);
    const globalK = calibration.globalRaw;
    rows.push({
      card: pair.card, complexity: pair.complexity, role: pair.role, model: pair.model,
      group: pred.group, k: pred.k, n: pred.n, trust: pred.trust,
      forecast: pred.minutes, p10: pred.p10, p80: pred.p80, p90: pred.p90,
      estimate: pair.estimate, fact: pair.fact, ts: pair.ts,
      baseForecast: pair.estimate,
      globalForecast: globalK === null || globalK === undefined ? null : Math.max(1, Math.round(pair.complexity * globalK)),
    });
  }
  const summary = summaryOfRows(rows);
  const baselineOf = (field) => {
    const baseRows = rows.map((row) => ({ ...row, forecast: row[field] }));
    return summarize(summaryOfRows(baseRows).rows);
  };
  return {
    ...summary,
    basis: 'rolling-origin',
    window: size,
    totalPairs: pairs.length,
    minTrain: 10,
    period: rows.length ? periodLabel(rows) : (pairs.length ? periodLabel(pairs) : 'нет замеров'),
    baselines: { base: baselineOf('baseForecast'), globalK: baselineOf('globalForecast') },
  };
}

/** Псевдоним: качество прогноза = честный rolling-origin бэктест. */
export function qualityStats(records = [], opts = {}) {
  return backtestStats(records, opts);
}

/**
 * Оценка карточки: только структурные поля complexity/estimateMinutes (или estimateMin).
 * Note не читается (k5928): строка «Оценка: …» в нём не делает карточку оценённой.
 * Нет полной пары полей или мусор - null.
 */
export function parseCardEstimate(card) {
  const estimate = readEstimate(card);
  return estimate ? { complexity: estimate.complexity, min: estimate.minutes } : null;
}
