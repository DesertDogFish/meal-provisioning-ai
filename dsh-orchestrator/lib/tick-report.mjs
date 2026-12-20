/**
 * k3879: тик-отчёт оркестратора — чистая сборка markdown-блока из данных источников.
 * Файловое чтение и запуск next-card.mjs живут в scripts/tick-report.mjs.
 */
import { ago, formatDateTime } from './dashboard-time.mjs';
import { shortTitle } from './dashboard-sections.mjs';
import { injectBudgetStatus } from './services/inject-source.mjs';
import { DEFAULT_WINDOW, backtestStats, calibrateCoefficients, calibrationWindowOf, predictFor } from './guard/lib/estimate-calibration.mjs';
import { calibrationRecordsFromStore } from './estimate.mjs';
import { detectStalled, resolveLeaseFile } from './services/handover.mjs';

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

function estimateText(card, now) {
  const noData = card.complexity == null && card.calibratedMin == null && card.baseMin == null;
  if (noData) return MISSING(card.estimateReason ?? 'оценка не указана');
  const parts = [];
  if (card.complexity != null) parts.push('C' + card.complexity);
  if (card.calibratedMin != null) {
    const notes = [];
    if (card.k != null) notes.push('k=' + card.k);
    notes.push('n=' + (card.n ?? 0));
    if (card.trust) notes.push('доверие: ' + card.trust);
    if (card.group) notes.push('группа: ' + card.group);
    const interval = card.p10 != null && card.p90 != null ? ` · [${card.p10};${card.p90}]` : '';
    const p80 = card.p80 != null ? ` · P80 ${card.p80} мин` : '';
    parts.push(`P50 ${card.calibratedMin} мин${p80}${interval} (${notes.join(', ')})`);
    if (card.startedAt && Number.isFinite(Date.parse(card.startedAt)) && card.p80 != null) {
      const elapsed = Math.max(0, Math.round((new Date(now).getTime() - Date.parse(card.startedAt)) / 60000));
      const status = elapsed >= card.p80
        ? `у/за P80 (${elapsed} мин) — остановиться, переоценить остаток`
        : elapsed >= card.calibratedMin
          ? `между P50 и P80 (${elapsed} мин)`
          : `в пределах P50 (${elapsed} мин)`;
      parts.push('статус: ' + status);
    }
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
      estimateText(c, now),
      elapsedText(c, now) + (c.stalled ? ' · завис ' + (c.stallMinutes ?? '?') + ' мин' : ''),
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
  if (cal.excludedUnknownWork != null) {
    lines.push('- работа не разделена (other): ' + (cal.unknownShare ?? 0) + '% (' + cal.excludedUnknownWork + ' из ' + (cal.withC ?? 0) + ' пар с C) · именованных работ ' + (cal.namedWork ?? 0) + ' · legacy clean ' + (cal.legacyClean ?? 0) + ' · ожидание ' + (cal.excludedWait ?? 0) + ' · дублей ' + (cal.excludedDuplicate ?? 0));
  }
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
  const trust = [1, 2, 3, 4, 5].map((level) => {
    const item = cal.levels?.[level];
    return 'C' + level + ' ' + (item?.trust ?? '—') + ' (n=' + (item?.n ?? 0) + ')';
  });
  lines.push('- доверие уровней: ' + trust.join(' · '));
  if (Array.isArray(cal.groups) && cal.groups.length) {
    lines.push('- группы (k · P80 · n): ' + cal.groups.slice(0, 8).map((g) => `${g.key} k=${g.k} P80=${g.q80 ?? '—'} n=${g.n}`).join(' · '));
  }
  const q = cal.quality;
  if (q && q.n > 0) {
    lines.push(`- качество прогноза (${q.basis ?? 'rolling-origin'}, n=${q.n} из ${q.totalPairs ?? '—'}, период: ${q.period}): MedAPE ${q.medApe}% · ±30% ${q.shareWithin30}% (${q.within30}/${q.n}) · bias медиана ${q.biasMedian}% / среднее ${q.biasMean}% · покрытие [P10;P90] ${q.coverage80 ?? '—'}% · P80 ${q.coverageP80 ?? '—'}%`);
    if (q.baselines) {
      lines.push(`- базовые линии (MedAPE): сырая база ${q.baselines.base?.medApe ?? '—'}% · C×глобальный k ${q.baselines.globalK?.medApe ?? '—'}%`);
    }
  } else {
    lines.push('- качество прогноза: ' + MISSING('честный rolling-origin бэктест пуст — нужно ≥11 пар с C'));
  }
  if (Array.isArray(cal.misses) && cal.misses.length) {
    lines.push('- промахи (факт > P80 или вне [P10;P90]): ' + cal.misses.slice(0, 6).map((m) => `${m.card} C${m.complexity ?? '?'} факт ${m.fact} vs P50 ${m.forecast} P80 ${m.p80 ?? '—'} [${m.p10 ?? '—'};${m.p90 ?? '—'}] (${m.reasons?.join(',') ?? ''})`).join(' · '));
  } else {
    lines.push('- промахи: нет' + (q && q.n > 0 ? '' : ' (бэктеста нет)'));
  }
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

/** Положительное число или null: null, '', мусор - это «не замерено», а не ноль. */
function positiveOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Колонка доски по заголовку (канон доски - английские названия), без учёта регистра. */
function columnByTitle(store, title) {
  const wanted = title.toLowerCase();
  return store.columns.list().find((column) => String(column.title).toLowerCase() === wanted) ?? null;
}

const openMeasurements = (store) => store.measurements.list({ open: true, limit: SCAN_LIMIT });

/**
 * Калибровка из тех же store-замеров и тем же расчётом, что бриф, guard и панель
 * (calibrationRecordsFromStore → calibrateCoefficients): иерархия групп, а не
 * отдельная медиана тик-отчёта. previousGlobal - k по парам до закрытия итерации.
 */
function calibrationFromStore(store, { closedBefore = null, window: size = DEFAULT_WINDOW } = {}) {
  const records = calibrationRecordsFromStore(store);
  const calibration = calibrateCoefficients(records, { window: size });
  if (calibration.global === null) {
    return { global: null, n: 0, error: null, reason: 'в замерах нет пар оценка→факт с C' };
  }
  let previousGlobal = null;
  let previousReason;
  const cutoff = Date.parse(String(closedBefore ?? ''));
  if (!Number.isFinite(cutoff)) {
    previousReason = 'нет времени последней итерации';
  } else {
    const before = records.filter((record) => Number.isFinite(Date.parse(record.ts)) && Date.parse(record.ts) < cutoff);
    const prev = calibrateCoefficients(before, { window: size }).global;
    previousGlobal = prev;
    previousReason = prev === null ? 'до итерации не было пар оценка→факт с C' : undefined;
  }
  const quality = backtestStats(records, { window: size });
  return { ...calibration, window: size, previousGlobal, previousReason, quality, misses: quality.misses };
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

/**
 * Раздел 1: карточки колонки In Progress и их открытые замеры; прогноз - тот же
 * predictFor, что в брифе/guard/панели: группа → модель×тип → модель → C → глобальный k.
 */
function inProgressFromStore(store, calibration, stalls = []) {
  const column = columnByTitle(store, 'In Progress');
  if (!column) return { error: 'на доске нет колонки In Progress' };
  const byCard = openByCard(openMeasurements(store));
  const stallByCard = new Map((stalls ?? []).map((stall) => [stall.cardId, stall]));
  return {
    cards: store.cards.listByColumn(column.id).map((card) => {
      const measurement = byCard.get(card.id) ?? null;
      const stall = stallByCard.get(card.id) ?? null;
      const complexity = card.complexity ?? measurement?.complexity ?? null;
      const baseMin = card.estimateMin ?? measurement?.estimateMin ?? null;
      const agent = measurement?.agent ?? card.currentAgent ?? null;
      const features = {
        model: measurement?.model || card.currentModel || null,
        kind: card.type || null,
        role: /^review/i.test(String(agent ?? '')) ? 'reviewer' : 'coder',
      };
      const prediction = complexity !== null && calibration
        ? predictFor(complexity, features, calibration)
        : null;
      const hasPrediction = prediction?.minutes != null;
      const noEstimate = complexity === null && baseMin === null;
      return {
        id: card.id,
        title: card.title ?? '',
        agent: measurement?.agent ?? null,
        agentReason: measurement ? undefined : 'нет открытого замера',
        model: measurement?.model || card.currentModel || null,
        stage: measurement?.stages?.length ? measurement.stages[measurement.stages.length - 1].name : '',
        startedAt: measurement?.startTs ?? null,
        startReason: measurement ? undefined : 'нет открытого замера',
        complexity,
        baseMin,
        calibratedMin: hasPrediction ? prediction.minutes : null,
        p50: hasPrediction ? prediction.minutes : null,
        p80: hasPrediction ? prediction.p80 : null,
        p10: hasPrediction ? prediction.p10 : null,
        p90: hasPrediction ? prediction.p90 : null,
        k: hasPrediction ? prediction.k : null,
        n: hasPrediction ? prediction.n : null,
        trust: hasPrediction ? prediction.trust : null,
        group: hasPrediction ? prediction.group : null,
        source: prediction?.source ?? null,
        lowData: prediction?.lowData ?? null,
        calibrationReason: hasPrediction
          ? undefined
          : (complexity === null ? 'нет сложности C' : (prediction?.source === 'нет данных' ? 'нет калибровки' : prediction?.source ?? 'нет калибровки')),
        estimateReason: noEstimate ? 'у карточки и её замера нет оценки' : undefined,
        ...(stall ? { stalled: true, stallMinutes: stall.minutes, stallAgent: stall.agent } : {}),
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
    const enabled = entry.count > 0;
    return {
      model: entry.model,
      count: entry.count,
      supportsImages: entry.supportsImages === true,
      occupied: Math.min(entry.count, occupied),
      // k5947: выключенная модель (count 0) свободных мест не даёт.
      free: enabled ? Math.max(0, maxWorkers - occupied) : 0,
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
export function buildTickReport({ store, now = new Date(), root = null, ...sources } = {}) {
  const missing = REQUIRED_REPOS
    .filter(([repo, method]) => typeof store?.[repo]?.[method] !== 'function')
    .map(([repo]) => repo);
  if (missing.length) throw new TypeError('buildTickReport.store: нужен открытый store, нет ' + missing.join(', '));
  const at = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(at.getTime())) throw new TypeError('buildTickReport.now: не разбирается как дата');
  const lastIteration = mergeIteration(lastIterationFromStore(store), sources.lastIteration);
  const calibration = sources.calibration ?? calibrationFromStore(store, {
    closedBefore: lastIteration?.error ? null : lastIteration?.closedAt ?? null,
    window: calibrationWindowOf(store, DEFAULT_WINDOW),
  });
  let stalls = Array.isArray(sources.stalls) ? sources.stalls : null;
  if (stalls === null && typeof store.agents?.listActive === 'function') {
    try {
      stalls = detectStalled({ store, now: at, leaseFile: root ? resolveLeaseFile(root) : null });
    } catch { stalls = []; }
  }
  return renderTickReport({
    now: at,
    inProgress: sources.inProgress ?? inProgressFromStore(store, calibration, stalls ?? []),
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
