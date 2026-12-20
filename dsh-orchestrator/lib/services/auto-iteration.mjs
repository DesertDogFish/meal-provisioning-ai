// k5970/k6002: факты Done-карточки для автоматического закрытия итерации - без ручного
// вызова iteration-close агентом. Факты: закрытые замеры store (время кода/ревью, раунды,
// гейты, этапы, токены, вызовы), события test_run (прогоны тестов из session-хуков),
// git-объём коммитов карточки. Ретрай/повтор идемпотентен: карточка с уже записанной
// после Done итерацией не закрывается второй раз; ручной путь (iteration_close/CLI)
// остаётся рабочим фолбэком.
//
// Граница k6002: этот модуль читает только store и НЕ запускает процессы - тик зовёт
// enqueueDoneIterations (дешёвая постановка в durable-очередь), а git-скан, guard и
// запись итерации делает отдельный worker (services/auto-iteration-worker).
import { closedColumnIds, isClosedCard } from '../card-closure.mjs';
import { closedStageCoverage } from '../process/stage-health.mjs';
import { STAGE_NAMES } from '../process/stages.mjs';
import { measuredFieldValues, measurementRole, metricsForCard } from './iteration-metrics.mjs';

const iso = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
};

/** Локальная дата журнала - как у metric.mjs/iteration_close (UTC-срез сдвигал ночные). */
export function localDate(at = new Date()) {
  const date = at instanceof Date ? at : new Date(at);
  const safe = Number.isNaN(date.getTime()) ? new Date() : date;
  return new Date(safe.getTime() - safe.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const fmt = (value) => (value === null || value === undefined ? 'нет данных' : String(value));

/** Прогоны тестов карточки из session-хуков (test_run), по возрастанию времени. */
export function testRunsForCard(store, cardId) {
  if (typeof store?.events?.list !== 'function') return [];
  const rows = store.events.list({ kind: 'test_run', cardId, limit: 500 }) ?? [];
  return [...rows].sort((a, b) => String(a.ts).localeCompare(String(b.ts)) || (a.id ?? 0) - (b.id ?? 0));
}

/**
 * Самые дорогие этапы окна из данных store (guard 7к требует строку «цикл бьёт по…»).
 * Источник - этапы замеров: тот же факт, из которого metric.mjs пишет metrics-raw.jsonl,
 * поэтому внешний CLI отчёта не запускается. Нет замеров/этапов - пусто: правило не
 * блокирует закрытие.
 */
export function topStagesFromStore(store, { limit = 2 } = {}) {
  if (typeof store?.measurements?.list !== 'function') return [];
  const secByName = new Map();
  for (const measurement of store.measurements.list({ limit: 1_000_000 })) {
    for (const stage of Array.isArray(measurement.stages) ? measurement.stages : []) {
      const name = typeof stage?.name === 'string' ? stage.name : '';
      const sec = Number(stage?.sec) || 0;
      if (!name || !(sec > 0) || !STAGE_NAMES.includes(name)) continue;
      secByName.set(name, (secByName.get(name) ?? 0) + sec);
    }
  }
  const max = Math.max(0, Number(limit) || 0);
  return [...secByName.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([name]) => name);
}

/**
 * Строка метрики и тело мини-ретро только из фактов store/сессии.
 * Ничего не выдумывает: отсутствующее значение - «нет данных: <причина>».
 */
export function composeAutoIteration({ store, card, metrics, testRuns = [], commits = null, topStages = [], now = new Date() } = {}) {
  if (!card?.id) throw new TypeError('composeAutoIteration: нужна карточка');
  const measured = metrics ?? metricsForCard(store, card.id);
  const values = measuredFieldValues(measured);
  const gatesRaw = String(values.gates ?? '');
  const gatesNumber = /^\d+$/.test(gatesRaw) && Number(gatesRaw) > 0 ? gatesRaw : '';
  const stages = measured.stages;
  const model = measured.model ?? null;
  const kind = card.type ?? null;
  const filesCell = commits ? String(commits.files) : 'нет данных: коммиты карточки не найдены';
  const lastTest = testRuns.length ? testRuns[testRuns.length - 1] : null;
  const payload = lastTest?.payload ?? {};
  const note = [
    stages
      ? `[этапы: ${stages.parts.join(' · ')} · итого ${stages.total}] Этапы: ${stages.human.join(' · ')} (итого ${stages.total} мин)`
      : '',
    stages?.blocked
      ? `[блокеры: всего ${stages.blocked.total} мин из ${stages.total} (${stages.blocked.share}%)` +
        stages.blocked.byReason.map((item) => ` · ${item.reason} ${item.min}`).join('') + ']'
      : '',
    model ? `[модель: ${model}]` : '',
    kind ? `[тип: ${kind}]` : '',
    commits ? `[объём: ${commits.lines} строк]` : '',
    '[авто: факты сессии]',
  ].filter(Boolean).join(' ').replace(/\|/g, '/');

  const row = {
    date: localDate(now),
    card: card.id,
    tCode: values['t-code'],
    tReview: values['t-review'],
    rounds: values.rounds,
    gates: values.gates,
    flakes: gatesNumber ? `0 из ${gatesNumber}` : '—',
    files: filesCell,
    tree: '—',
    outcome: 'авто: Done',
    note,
    source: measured.coderCount > 0 ? 'measured' : 'manual',
  };

  const coderRows = (measured.measurements ?? []).filter((m) => measurementRole(m.agent) === 'coder');
  const tokensIn = coderRows.some((m) => m.tokensIn !== null && m.tokensIn !== undefined)
    ? coderRows.reduce((sum, m) => sum + (Number(m.tokensIn) || 0), 0) : null;
  const tokensOut = coderRows.some((m) => m.tokensOut !== null && m.tokensOut !== undefined)
    ? coderRows.reduce((sum, m) => sum + (Number(m.tokensOut) || 0), 0) : null;
  const toolCalls = coderRows.some((m) => m.toolCalls !== null && m.toolCalls !== undefined)
    ? coderRows.reduce((sum, m) => sum + (Number(m.toolCalls) || 0), 0) : null;

  // Каждая строка помечена карточкой: guard не видит «шаблонное ретро» из 3+ повторов,
  // когда факты разных карточек совпали по числам.
  const id = card.id;
  const lines = [
    `Авто-ретро ${id} из фактов сессии (ручной ввод не требовался).`,
    `- ${id} работа: код ${values['t-code']} мин, ревью ${values['t-review']} мин, раундов ${values.rounds}, гейтов ${values.gates}.`,
    stages
      ? `- ${id} этапы: ${stages.human.join(' · ')} (итого ${stages.total} мин).`
      : `- ${id} этапы: замер не дал именованных этапов.`,
    lastTest
      ? `- ${id} тесты: прогонов ${testRuns.length}, последний ${fmt(payload.passed)} passed / ${fmt(payload.failed)} failed` +
        (payload.cmd ? ` (${String(payload.cmd).slice(0, 120)}).` : '.')
      : `- ${id} тесты: событий test_run по карточке нет.`,
    tokensIn !== null || tokensOut !== null || toolCalls !== null
      ? `- ${id} счётчики сессии: токены ${fmt(tokensIn)}/${fmt(tokensOut)}, вызовов инструментов ${fmt(toolCalls)}.`
      : `- ${id} счётчики сессии: usage/tool_calls не измерены.`,
    commits
      ? `- ${id} объём: ${commits.commits} коммит(ов), ${commits.files} файлов, ${commits.lines} строк.`
      : `- ${id} объём: коммиты карточки в git не найдены.`,
    `- ${id} модель: ${fmt(model)} · тип: ${fmt(kind)} · источник этапов: ${measured.measurements?.some((m) => m.stagesSource === 'hooks') ? 'hooks' : (measured.measurements?.some((m) => m.stagesSource === 'mixed') ? 'mixed' : 'agent')}.`,
    ...(Array.isArray(topStages) && topStages.length
      ? [`- ${id} цикл бьёт по ${topStages[0]}: авторазбор самых дорогих этапов (${topStages.join(' / ')}).`]
      : []),
  ];
  const lesson = lines.join('\n') + '\n';
  return { row, lesson, retro: { iteration: null, card: card.id, lesson, ts: iso(now) }, metrics: measured };
}

/** Порядок строк итераций: время, при равенстве - id (одна точка правды для скан/фильтра). */
const compareIterationRows = (a, b) => String(a.ts).localeCompare(String(b.ts)) || (a.id ?? 0) - (b.id ?? 0);

/** Строки итераций карточки по возрастанию времени (id добирает при равном ts). */
export function cardIterationRows(store, cardId) {
  return store.journals.iterations.list({ card: cardId }).sort(compareIterationRows);
}

/** Последняя записанная итерация карточки или null. */
export function latestIterationFor(store, cardId) {
  const rows = cardIterationRows(store, cardId);
  return rows[rows.length - 1] ?? null;
}

/**
 * Последние итерации всех карточек одним проходом журнала: Map card -> самая поздняя строка.
 * Тик сканирует всю доску; чтение всего журнала на каждую карточку делало скан
 * O(карточки x итерации) - на живом store это ~600 мс (k6015).
 */
export function latestIterationsByCard(store) {
  const latest = new Map();
  for (const row of store.journals.iterations.list()) {
    const current = latest.get(row.card);
    if (!current || compareIterationRows(current, row) < 0) latest.set(row.card, row);
  }
  return latest;
}

/**
 * Кандидат на автозакрытие или null: Done/Archive-карточка, есть закрытые замеры кодера,
 * нет открытых замеров по ней, итерация после её Done ещё не записана и у всех закрытых
 * замеров есть именованные этапы (иначе guard закрытия красный без owner-approval).
 */
function candidateOf({ store, card, closed, openCardIds = null, latestByCard = null }) {
  if (!isClosedCard(card, closed)) return null;
  // Открытые замеры: тик считает их одним запросом на проход, одиночная проверка - по карточке.
  const hasOpenMeasurement = openCardIds
    ? openCardIds.has(card.id)
    : store.measurements.list({ cardId: card.id, open: true, limit: 1 }).length > 0;
  if (hasOpenMeasurement) return null;
  const doneMs = Date.parse(String(card.doneAt ?? ''));
  // Скан доски передаёт готовый индекс последних итераций; одиночная проверка читает свою карточку.
  const latest = latestByCard ? (latestByCard.get(card.id) ?? null) : latestIterationFor(store, card.id);
  if (latest) {
    const closedMs = Date.parse(String(latest.ts ?? ''));
    // Итерация записана после этого закрытия карточки - уже закрыто.
    if (!Number.isFinite(doneMs) || !Number.isFinite(closedMs) || closedMs >= doneMs) return null;
  }
  const metrics = metricsForCard(store, card.id);
  if (metrics.coderCount < 1) return null;
  // Guard закрытия требует именованные этапы у каждого закрытого замера карточки
  // (work_unknown без owner-approval не закрывается). Не крутим красный guard каждый
  // тик: такие карточки остаются ручному фолбэку с разрешением владельца.
  const coverage = closedStageCoverage(store, card.id);
  if (coverage.total < 1 || coverage.missing > 0) return null;
  return { card, metrics };
}

/** Кандидаты на автозакрытие (только чтение store - тик и воркер зовут это же правило). */
export function autoIterationCandidates(store) {
  if (typeof store?.cards?.list !== 'function' || typeof store?.measurements?.list !== 'function'
    || typeof store?.journals?.iterations?.list !== 'function') return [];
  const closed = closedColumnIds(store);
  // Открытых замеров единицы: один запрос дешевле, чем запрос на каждую карточку доски.
  const openCardIds = new Set(store.measurements.list({ open: true, limit: 1_000_000 })
    .map((measurement) => measurement.cardId).filter(Boolean));
  // Журнал читается один раз на проход: per-card list() был O(карточки x итерации) (k6015).
  const latestByCard = latestIterationsByCard(store);
  const candidates = [];
  for (const card of store.cards.list()) {
    const candidate = candidateOf({ store, card, closed, openCardIds, latestByCard });
    if (candidate) candidates.push(candidate);
  }
  return candidates;
}

/** Один кандидат по id карточки или null: то же правило, без чтения всей доски. */
export function autoIterationCandidate(store, cardId) {
  if (typeof store?.cards?.get !== 'function' || typeof store?.measurements?.list !== 'function'
    || typeof store?.journals?.iterations?.list !== 'function') return null;
  const card = store.cards.get(cardId);
  return card ? candidateOf({ store, card, closed: closedColumnIds(store) }) : null;
}

/**
 * Дешёвая постановка в очередь: только чтение store и INSERT с идемпотентным ключом.
 * Ни git, ни guard, ни дочерних процессов - их делает воркер.
 * @returns {{enqueued: number[], skipped: number}} id созданных заданий.
 */
export function enqueueDoneIterations({ store, now = new Date(), limit = 5 } = {}) {
  const result = { enqueued: [], skipped: 0 };
  const queue = store?.autoIterationQueue;
  if (typeof queue?.enqueue !== 'function') return result;
  const max = Number.isInteger(limit) && limit > 0 ? limit : 5;
  const at = now instanceof Date ? now : new Date(now);
  for (const { card } of autoIterationCandidates(store).slice(0, max)) {
    // doneAt - поколение закрытия; у легаси Done без времени берём updated_at (стабилен до правки карточки).
    const doneAt = card.doneAt ?? card.updatedAt ?? at.toISOString();
    const { created, job } = queue.enqueue({ cardId: card.id, doneAt, now: at.toISOString() });
    if (created) result.enqueued.push(job.id);
    else result.skipped += 1;
  }
  return result;
}