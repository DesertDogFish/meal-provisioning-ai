/**
 * k3879: тик-отчёт оркестратора — чистая сборка markdown-блока из данных источников.
 * Файловое чтение и запуск next-card.mjs живут в scripts/tick-report.mjs.
 */
import { ago, formatDateTime } from './dashboard-time.mjs';
import { shortTitle } from './dashboard-sections.mjs';
import { injectBudgetStatus } from './services/inject-source.mjs';

const MISSING = (reason) => 'нет данных: ' + reason;

function round1(n) {
  return Math.round(n * 10) / 10;
}

function sign(n) {
  return (n > 0 ? '+' : '') + n;
}

function cell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function names(items, empty = 'нет') {
  if (!Array.isArray(items)) return MISSING('список не передан');
  if (!items.length) return empty;
  return items.map((item) => (typeof item === 'string' ? item : [item.id, item.text ? '— ' + item.text : ''].filter(Boolean).join(' '))).join(', ');
}

function estimateText(card) {
  const noData = card.complexity == null && card.calibratedMin == null && card.baseMin == null;
  if (noData) return MISSING(card.estimateReason ?? 'оценка не указана');
  const parts = [];
  if (card.complexity != null) parts.push('C' + card.complexity);
  if (card.calibratedMin != null) {
    const group = card.k != null ? ' (k=' + card.k + ', n=' + (card.n ?? 0) + ')' : '';
    parts.push('прогноз ' + card.calibratedMin + ' мин' + group);
  } else {
    parts.push('прогноз ' + MISSING(card.calibrationReason ?? 'калибровка пуста'));
  }
  if (card.baseMin != null) parts.push('база ' + card.baseMin + ' мин');
  return parts.join(' · ');
}

function elapsedText(card, now) {
  if (!card.startedAt) return MISSING(card.startReason ?? 'нет старта в metrics-raw');
  const started = Date.parse(card.startedAt);
  if (!Number.isFinite(started)) return MISSING('время старта не разобрано');
  const minutes = Math.max(0, Math.round((new Date(now).getTime() - started) / 60000));
  return minutes + ' мин (с ' + formatDateTime(card.startedAt) + ')';
}

function sectionInProgress(progress, now) {
  const lines = ['### 1. Задачи в работе'];
  if (!progress || progress.error) {
    lines.push('- ' + MISSING(progress?.error ?? 'нет данных о карточках в работе'));
    return lines.join('\n');
  }
  const cards = progress.cards ?? [];
  if (!cards.length) {
    lines.push('- в работе 0 карточек');
    return lines.join('\n');
  }
  lines.push('', '| карточка | заголовок | агент | модель | этап | оценка | идёт |', '|---|---|---|---|---|---|---|');
  for (const c of cards) {
    lines.push('| ' + [
      c.id,
      cell(shortTitle(c.title ?? '', 60)),
      c.agent || MISSING(c.agentReason ?? 'замер не открыт'),
      c.model || MISSING('модель не записана'),
      c.stage || 'этап не заявлен',
      estimateText(c),
      elapsedText(c, now),
    ].map(cell).join(' | ') + ' |');
  }
  return lines.join('\n');
}

function factVsEstimate(iter) {
  if (iter.estimateMin == null || iter.factMin == null) {
    return MISSING(iter.factReason ?? 'нет finish-замера с оценкой');
  }
  const delta = iter.deltaMin ?? round1(iter.factMin - iter.estimateMin);
  const pct = iter.errorPct ?? (iter.estimateMin ? round1((delta / iter.estimateMin) * 100) : null);
  return iter.factMin + ' мин против ' + iter.estimateMin + ' мин (Δ ' + sign(delta) + ' мин' +
    (pct != null ? ', ' + sign(pct) + '%' : '') + ')';
}

function sectionLastIteration(iter, now) {
  const lines = ['### 2. Последняя итерация'];
  if (!iter || iter.error) {
    lines.push('- ' + MISSING(iter?.error ?? 'нет записи в tasks/retro-log.md'));
    return lines.join('\n');
  }
  const when = iter.closedAt
    ? formatDateTime(iter.closedAt) + ' (' + ago(now, iter.closedAt) + ')'
    : MISSING(iter.closedReason ?? 'нет строки «Снято»');
  lines.push('- итерация ' + (iter.number ?? '?') + ' · ' + (iter.card ?? 'карточка не указана') + ' · ' + when);
  lines.push('- результат: ' + (iter.result ?? MISSING(iter.resultReason ?? 'результат не определён')));
  lines.push('- факт против оценки: ' + factVsEstimate(iter));
  return lines.join('\n');
}

function sectionRetro(iter) {
  const lines = ['### 3. Ретро'];
  if (!iter || iter.error) {
    lines.push('- урок: ' + MISSING(iter?.error ?? 'ретро-журнал пуст'));
  } else if (!iter.lesson) {
    lines.push('- урок: ' + MISSING(iter.lessonReason ?? 'в последней записи ретро нет строки «Урок:»'));
  } else {
    lines.push('- урок: ' + iter.lesson);
  }
  return lines.join('\n');
}

function sectionPractices(practices) {
  const lines = ['### 4. Практики'];
  if (!practices || practices.error) {
    lines.push('- ' + MISSING(practices?.error ?? 'docs/practices.md не прочитан'));
    return lines.join('\n');
  }
  lines.push('- активных: ' + practices.activeCount + ' · кандидатов: ' + practices.candidateCount);
  if (practices.promoted == null) {
    lines.push('- поднято за последнюю итерацию: ' + MISSING(practices.promotedReason ?? 'нет данных об итерации'));
  } else if (!practices.promoted.length) {
    lines.push('- поднято за последнюю итерацию: нет записей' + (practices.card ? ' (в docs/practices.md нет активных с ' + practices.card + ')' : ''));
  } else {
    lines.push('- поднято за последнюю итерацию: ' + practices.promoted.map((p) => cell(shortTitle(p, 140))).join('; '));
  }
  return lines.join('\n');
}

function sectionCalibration(cal) {
  const lines = ['### 5. Коэффициент сложности (k)'];
  if (!cal || cal.error) {
    lines.push('- ' + MISSING(cal?.error ?? 'калибровка не рассчитана'));
    return lines.join('\n');
  }
  if (cal.global == null) {
    lines.push('- ' + MISSING(cal.reason ?? 'в metrics-raw.jsonl нет пар оценка→факт с C'));
    return lines.join('\n');
  }
  lines.push('- глобальный k: ' + cal.global + ' (окно ' + cal.n + ' пар' + (cal.window ? ' из ' + cal.window : '') + ')');
  if (cal.previousGlobal == null) {
    lines.push('- с предыдущей итерации: ' + MISSING(cal.previousReason ?? 'до итерации не было пар с C'));
  } else {
    const delta = round1(cal.global - cal.previousGlobal);
    lines.push('- с предыдущей итерации: было ' + cal.previousGlobal + ' → стало ' + cal.global + ' (Δ ' + sign(delta) + ')');
  }
  const levels = [1, 2, 3, 4, 5].map((level) => {
    const value = cal.levels?.[level]?.coefficient;
    return 'C' + level + ' ' + (value ?? '—');
  });
  lines.push('- по сложности: ' + levels.join(' · '));
  return lines.join('\n');
}

function sectionRemovedWorktrees(removed) {
  const lines = ['### 6. Worktree, удалённые за последнюю итерацию'];
  if (!removed || removed.error) {
    lines.push('- ' + MISSING(removed?.error ?? 'журнал сносов не прочитан'));
    return lines.join('\n');
  }
  const items = removed.items ?? [];
  if (!items.length) {
    lines.push('- снятых worktree за итерацию нет' + (removed.journal ? ' (журнал: ' + removed.journal + ')' : ''));
    return lines.join('\n');
  }
  for (const item of items) {
    lines.push('- ' + (item.worktree || item.path || '?') + ' (ветка ' + (item.branch || '—') + ', снят ' +
      (item.at ? formatDateTime(item.at) : '—') + ')');
  }
  return lines.join('\n');
}

function idsOf(items) {
  if (!Array.isArray(items)) return null;
  return items.map((item) => (typeof item === 'string' ? item : item.id));
}

function sectionHypotheses(h) {
  const lines = ['### 7. Гипотезы'];
  if (!h || h.error) {
    lines.push('- ' + MISSING(h?.error ?? 'реестр гипотез не прочитан'));
    return lines.join('\n');
  }
  if (h.openCount != null || h.confirmedCount != null) {
    lines.push('- в реестре: открыто ' + (h.openCount ?? '?') + ' · подтверждено ' + (h.confirmedCount ?? '?'));
  }
  const freshLabel = h.dateLabel ? ' (дата итерации ' + h.dateLabel + ')' : '';
  lines.push('- новые' + freshLabel + ': ' + names(idsOf(h.new), 'нет новых за итерацию'));
  lines.push('- подтверждены: ' + names(idsOf(h.confirmed), 'нет подтверждённых за итерацию'));
  const routes = h.routes ?? {};
  lines.push('- ушли в правила: ' + names(routes.rules, 'нет') + ' · в практики: ' + names(routes.practices, 'нет') +
    ' · в инжект: ' + names(routes.inject, 'нет'));
  return lines.join('\n');
}

function sectionNextCard(next) {
  const lines = ['### 8. Следующая задача в работу'];
  if (!next || next.error) {
    lines.push('- ' + MISSING(next?.error ?? 'next-card.mjs не дал ответа'));
    return lines.join('\n');
  }
  lines.push('- ' + next.id + ' · ' + (next.title ? cell(next.title) + ' · ' : '') + 'почему: ' + (next.reason ?? '—'));
  return lines.join('\n');
}

function sectionPool(pool) {
  const lines = ['### 9. Пул'];
  if (!pool || pool.error) {
    lines.push('- ' + MISSING(pool?.error ?? 'пул не прочитан'));
    return lines.join('\n');
  }
  const models = pool.models ?? [];
  if (!models.length) {
    lines.push('- ' + MISSING(pool.reason ?? 'в store → pool.models нет моделей'));
    return lines.join('\n');
  }
  lines.push('- слотов занято: ' + (pool.occupiedSlots ?? '?') + ' из ' + (pool.totalSlots ?? '?'));
  for (const m of models) {
    lines.push('- ' + m.model + ' ×' + m.count + ': занято ' + (m.occupied ?? '?') + ', свободно ' + (m.free ?? '?') +
      (m.supportsImages ? ' · картинки' : ''));
  }
  if (Array.isArray(pool.extra) && pool.extra.length) lines.push('- вне пула: ' + pool.extra.join(', '));
  return lines.join('\n');
}

function sectionInjectBudget(status) {
  const lines = ['### 10. Инжект-бюджет (k5895)'];
  if (!status) {
    lines.push('- ' + MISSING('store.injects недоступен'));
    return lines.join('\n');
  }
  if (status.error) {
    lines.push('- ' + MISSING(status.error));
    return lines.join('\n');
  }
  const usedKb = Math.round((Number(status.bytes ?? 0) / 1024) * 100) / 100;
  const warn = status.warn ? ' · ВНИМАНИЕ: >80%' : '';
  lines.push('- занято: ' + usedKb + '/' + status.limitKb + ' КБ · ' + (status.blocks ?? 0) + '/' + status.limitBlocks +
    ' блоков · ' + (status.pct ?? 0) + '%' + warn);
  lines.push('- активно: ' + names((status.active ?? []).map((item) => (typeof item === 'string' ? item : item.id)), 'нет') +
    ' · исключено: ' + ((status.excluded ?? []).length
      ? status.excluded.map((item) => item.id + '(' + item.score + ')').join(', ')
      : 'нет'));
  lines.push('- кандидаты на замену: ' + names(status.candidates ?? [], 'нет') +
    ' · paused: ' + (status.pausedCount ?? 0) + ' · архив: ' + (status.archivedCount ?? 0));
  return lines.join('\n');
}

export function renderTickReport(data = {}) {
  const now = data.now ? new Date(data.now) : new Date();
  const blocks = [
    '## Тик-отчёт оркестратора · ' + formatDateTime(now) + ' (МСК)',
    sectionInProgress(data.inProgress, now),
    sectionLastIteration(data.lastIteration, now),
    sectionRetro(data.lastIteration),
    sectionPractices(data.practices),
    sectionCalibration(data.calibration),
    sectionRemovedWorktrees(data.removedWorktrees),
    sectionHypotheses(data.hypotheses),
    sectionNextCard(data.nextCard),
    sectionPool(data.pool),
    sectionInjectBudget(data.injectBudget),
  ];
  return blocks.join('\n\n');
}

// --- сбор из хранилища -----------------------------------------------------

/** Страховка выборки: репозиторий отдаёт страницу, а отчёту нужен весь журнал. */
const SCAN_LIMIT = 1_000_000;

/** Окно калибровки, если настройка не задана: как DEFAULT_WINDOW в scripts/lib/estimate-calibration.mjs. */
const DEFAULT_CALIBRATION_WINDOW = 20;

/** Медиана чисел: пустая выборка - null, чётная длина - среднее двух средних. */
function median(values) {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor((sorted.length - 1) / 2);
  return sorted.length % 2 ? sorted[mid] : round1((sorted[mid] + sorted[mid + 1]) / 2);
}

/** Положительное число или null: null, '', мусор - это «не замерено», а не ноль. */
function positiveOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Минуты замера от старта до финиша; null - время не разобрано. */
function measurementMinutes(measurement) {
  const start = Date.parse(String(measurement?.startTs ?? ''));
  const finish = Date.parse(String(measurement?.finishTs ?? ''));
  return Number.isFinite(start) && Number.isFinite(finish) && finish >= start
    ? round1((finish - start) / 60000)
    : null;
}

/** Колонка доски по заголовку (канон доски - английские названия), без учёта регистра. */
function columnByTitle(store, title) {
  const wanted = title.toLowerCase();
  return store.columns.list().find((column) => String(column.title).toLowerCase() === wanted) ?? null;
}

const openMeasurements = (store) => store.measurements.list({ open: true, limit: SCAN_LIMIT });
const closedMeasurements = (store) => store.measurements.list({ open: false, limit: SCAN_LIMIT });

/**
 * Пары «оценка → факт» из закрытых замеров: unit - минуты на единицу сложности C.
 * Без оценки, времени или C пара не считается: «не замерено» - не ноль.
 */
function calibrationPairs(measurements) {
  const pairs = [];
  for (const measurement of measurements) {
    const fact = measurementMinutes(measurement);
    const estimate = positiveOrNull(measurement.estimateMin);
    const complexity = measurement.complexity;
    if (fact === null || estimate === null) continue;
    if (!Number.isInteger(complexity) || complexity < 1 || complexity > 5) continue;
    pairs.push({ complexity, unit: fact / complexity, startTs: measurement.startTs });
  }
  return pairs;
}

/**
 * k по замерам: медиана «минут на единицу C» в окне последних пар.
 * Уровень без своих пар берёт глобальный k - честный ответ вместо выдуманного нуля.
 * previousGlobal - k по парам до закрытия последней итерации (было → стало).
 */
function calibrationFromStore(store, { closedBefore = null, window: size = DEFAULT_CALIBRATION_WINDOW } = {}) {
  const all = calibrationPairs(closedMeasurements(store));
  const pairs = Number.isFinite(size) && size > 0 ? all.slice(-size) : all;
  const global = median(pairs.map((pair) => pair.unit));
  if (global === null) {
    return { global: null, n: 0, error: null, reason: 'в замерах нет пар оценка→факт с C' };
  }
  const levels = {};
  for (let level = 1; level <= 5; level += 1) {
    const own = pairs.filter((pair) => pair.complexity === level);
    levels[level] = {
      coefficient: own.length ? round1(median(own.map((pair) => pair.unit))) : round1(global),
      n: own.length,
    };
  }
  let previousGlobal = null;
  let previousReason;
  const cutoff = Date.parse(String(closedBefore ?? ''));
  if (!Number.isFinite(cutoff)) {
    previousReason = 'нет времени последней итерации';
  } else {
    const before = all.filter((pair) => Number.isFinite(Date.parse(pair.startTs)) && Date.parse(pair.startTs) < cutoff);
    const windowed = Number.isFinite(size) && size > 0 ? before.slice(-size) : before;
    const prev = median(windowed.map((pair) => pair.unit));
    previousGlobal = prev === null ? null : round1(prev);
    previousReason = prev === null ? 'до итерации не было пар оценка→факт с C' : undefined;
  }
  return {
    global: round1(global), n: pairs.length, window: size, levels, previousGlobal, previousReason,
  };
}

/** Окно калибровки из настроек store (experiments.calibrationWindow). */
function calibrationWindowOf(store) {
  const value = Number(store.settings.get('experiments.calibrationWindow', DEFAULT_CALIBRATION_WINDOW));
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_CALIBRATION_WINDOW;
}

/** Последний открытый замер на карточку: свежая строка побеждает. */
function openByCard(measurements) {
  const byCard = new Map();
  for (const measurement of measurements) {
    if (!measurement.cardId) continue;
    const prev = byCard.get(measurement.cardId);
    if (!prev || String(measurement.startTs) > String(prev.startTs)) byCard.set(measurement.cardId, measurement);
  }
  return byCard;
}

/** Раздел 1: карточки колонки In Progress и их открытые замеры; прогноз - C × глобальный k. */
function inProgressFromStore(store, calibration) {
  const column = columnByTitle(store, 'In Progress');
  if (!column) return { error: 'на доске нет колонки In Progress' };
  const byCard = openByCard(openMeasurements(store));
  return {
    cards: store.cards.listByColumn(column.id).map((card) => {
      const measurement = byCard.get(card.id) ?? null;
      const complexity = card.complexity ?? measurement?.complexity ?? null;
      const baseMin = card.estimateMin ?? measurement?.estimateMin ?? null;
      const prediction = complexity !== null && calibration?.global != null
        ? { k: calibration.global, n: calibration.n, minutes: Math.round(complexity * calibration.global) }
        : null;
      const noEstimate = complexity === null && baseMin === null;
      return {
        id: card.id,
        title: card.title ?? '',
        agent: measurement?.agent ?? null,
        agentReason: measurement ? undefined : 'нет открытого замера',
        model: measurement?.model || null,
        stage: measurement?.stages?.length ? measurement.stages[measurement.stages.length - 1].name : '',
        startedAt: measurement?.startTs ?? null,
        startReason: measurement ? undefined : 'нет открытого замера',
        complexity,
        baseMin,
        calibratedMin: prediction?.minutes ?? null,
        k: prediction?.k ?? null,
        n: prediction?.n ?? null,
        calibrationReason: prediction ? 'глобальный k' : (complexity === null ? 'нет сложности C' : 'нет калибровки'),
        estimateReason: noEstimate ? 'у карточки и её замера нет оценки' : undefined,
      };
    }),
  };
}

/** Раздел 2: последняя закрытая итерация из события iteration_closed. */
function lastIterationFromStore(store) {
  const [event] = store.events.list({ kind: 'iteration_closed', limit: 1 });
  if (!event) return { error: 'в журнале событий нет iteration_closed' };
  const payload = event.payload ?? {};
  const estimateMin = positiveOrNull(payload.estimateMin);
  const factMin = payload.totalMin === null || payload.totalMin === undefined ? null : Number(payload.totalMin);
  const knownFact = Number.isFinite(factMin) ? factMin : null;
  const deltaMin = estimateMin !== null && knownFact !== null ? round1(knownFact - estimateMin) : null;
  const errorPct = payload.errorPct !== null && payload.errorPct !== undefined && Number.isFinite(Number(payload.errorPct))
    ? Number(payload.errorPct)
    : (deltaMin !== null && estimateMin ? round1((deltaMin / estimateMin) * 100) : null);
  return {
    number: Number.isInteger(payload.iteration) ? payload.iteration : null,
    card: payload.card ?? '',
    closedAt: event.ts,
    result: 'закрыта',
    estimateMin,
    factMin: knownFact,
    deltaMin,
    errorPct,
    factReason: estimateMin === null || knownFact === null ? 'в событии iteration_closed нет пары оценка→факт' : undefined,
    lesson: null,
    lessonReason: 'урок ретро хранилище не ведёт - передай lastIteration.lesson',
  };
}

/** Явно переданные поля итерации сильнее вычисленных: урок ретро живёт не в store. */
function mergeIteration(fromStore, override) {
  if (!override) return fromStore;
  if (!fromStore || fromStore.error) return override;
  const merged = { ...fromStore, ...override };
  if (override.lesson) delete merged.lessonReason;
  return merged;
}

/** Раздел 8: первая карточка Todo - та же очередь, что у next-card.mjs, без его ранжирования. */
function nextCardFromStore(store) {
  const todo = columnByTitle(store, 'Todo');
  if (!todo) return { error: 'на доске нет колонки Todo' };
  const [card] = store.cards.listByColumn(todo.id);
  if (!card) return { error: 'в Todo нет карточек' };
  return {
    id: card.id,
    title: card.title ?? '',
    reason: 'первая в Todo по порядку доски' + (card.priority ? '; приоритет ' + card.priority : ''),
  };
}

/** Раздел 9: состав пула из настроек и занятость по открытым замерам. */
function poolFromStore(store) {
  const entries = store.settings.get('pool.models', []);
  if (!Array.isArray(entries) || !entries.length) return { error: 'в настройках store нет pool.models' };
  const busy = new Map();
  for (const measurement of openMeasurements(store)) {
    if (!measurement.model) continue;
    busy.set(measurement.model, (busy.get(measurement.model) ?? 0) + 1);
  }
  const models = entries.map((entry) => {
    const maxWorkers = Number.isInteger(entry.maxWorkers) ? entry.maxWorkers : entry.count;
    const occupied = busy.get(entry.model) ?? 0;
    return {
      model: entry.model,
      count: entry.count,
      supportsImages: entry.supportsImages === true,
      occupied: Math.min(entry.count, occupied),
      free: Math.max(0, maxWorkers - occupied),
    };
  });
  const inPool = new Set(entries.map((entry) => entry.model));
  return {
    models,
    totalSlots: models.reduce((sum, model) => sum + model.count, 0),
    occupiedSlots: models.reduce((sum, model) => sum + model.occupied, 0),
    extra: [...busy.entries()].filter(([model]) => !inPool.has(model)).map(([model, n]) => model + ' ×' + n),
  };
}

/** Репозитории, без которых отчёт не собрать: ошибка называет недостающие, а не падает на первом. */
const REQUIRED_REPOS = [['columns', 'list'], ['cards', 'listByColumn'], ['events', 'list'], ['measurements', 'list'], ['settings', 'get']];

/**
 * Тик-отчёт из хранилища оркестратора.
 *
 * Разделы 1, 2, 5, 8, 9 собираются из store: доска даёт карточки в работе и следующую,
 * журнал событий - последнюю итерацию, замеры - калибровку и занятость пула.
 * Остальные источники (урок ретро, практики, гипотезы, сносы worktree) store не ведёт:
 * их передаёт вызывающий, и явно переданное сильнее вычисленного.
 *
 * @param {object} params
 * @param {object} params.store - открытый store (columns, cards, events, measurements, settings);
 * @param {Date|string} [params.now] - момент отчёта, по умолчанию сейчас;
 * @param {object} [params.inProgress] - переопределение раздела 1;
 * @param {object} [params.lastIteration] - поля раздела 2/3: сливаются с вычисленными (lesson);
 * @param {object} [params.practices] - раздел 4 (store практик не ведёт);
 * @param {object} [params.calibration] - переопределение раздела 5;
 * @param {object} [params.removedWorktrees] - раздел 6 (журнала сносов в store нет);
 * @param {object} [params.hypotheses] - раздел 7 (реестр гипотез не в store);
 * @param {object} [params.nextCard] - переопределение раздела 8;
 * @param {object} [params.pool] - переопределение раздела 9.
 * @returns {string} markdown-блок с теми же 9 разделами, что у renderTickReport
 */
export function buildTickReport({ store, now = new Date(), ...sources } = {}) {
  const missing = REQUIRED_REPOS
    .filter(([repo, method]) => typeof store?.[repo]?.[method] !== 'function')
    .map(([repo]) => repo);
  if (missing.length) throw new TypeError('buildTickReport.store: нужен открытый store, нет ' + missing.join(', '));
  const at = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(at.getTime())) throw new TypeError('buildTickReport.now: не разбирается как дата');
  const lastIteration = mergeIteration(lastIterationFromStore(store), sources.lastIteration);
  const calibration = sources.calibration ?? calibrationFromStore(store, {
    closedBefore: lastIteration?.error ? null : lastIteration?.closedAt ?? null,
    window: calibrationWindowOf(store),
  });
  return renderTickReport({
    now: at,
    inProgress: sources.inProgress ?? inProgressFromStore(store, calibration),
    lastIteration,
    practices: sources.practices,
    calibration,
    removedWorktrees: sources.removedWorktrees,
    hypotheses: sources.hypotheses,
    nextCard: sources.nextCard ?? nextCardFromStore(store),
    pool: sources.pool ?? poolFromStore(store),
    injectBudget: sources.injectBudget ?? (typeof store.injects?.list === 'function' ? injectBudgetStatus({ store, now: at }) : null),
  });
}
