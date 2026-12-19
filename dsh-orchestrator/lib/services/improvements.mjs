// k5894: сервис жизненного цикла улучшения (§15.6) - сигнал -> кандидат -> ровно один путь
// -> эффект -> архив/подтверждение.
//
// Кандидата открывает не человек, а сигнал: collect_signals пишет наблюдение и кандидата,
// openImprovements превращает открытый сигнал-кандидат в улучшение с пре-регистрированной
// метрикой (id сигнала) и базой (окно наблюдения). Дальше оркестратор/владелец выбирает
// РОВНО один путь (inject | card | practice) с конкретной ссылкой на артефакт, и включается
// окно замера. После окна эффект считается кластерным bootstrap'ом «до/после» по
// наблюдениям сигнала (§15.4, тот же код, что у A/B):
//   confirmed - CI не пересекает 0 в пользу -> улучшение остаётся живым;
//   reverted  - CI пересекает 0/против -> откат и архив с эпитафией;
//   expired   - окно истекло без данных -> архив с эпитафией.
// sweepImprovements делает это автоматически в тике: без пути/эффекта/даты никто не висит.
//
// Решение пишется событием settings_change с маркером improvementEvent (как эксперименты
// в tools/experiments.mjs): нового вида события не заводим, O.2 не обходим.
import { effectBootstrap } from '../experiments/evaluate.mjs';
import {
  DEFAULT_EFFECT_WINDOW_DAYS, DEFAULT_GRACE_HOURS, DEFAULT_INJECT_LIMIT, DEFAULT_MIN_SAMPLES,
  DEFAULT_OPEN_WINDOW_HOURS, effectDecision, sweepPlan, windowElapsed,
} from '../process/improvements.mjs';

/** Префикс ключа настройки в событии жизненного цикла: improvements.<id>. */
export const IMPROVEMENT_SETTING_PREFIX = 'improvements.';
/** Маркер события жизненного цикла (как experimentEvent у экспериментов). */
export const IMPROVEMENT_EVENT_MARKER = 'improvementEvent';

const DAY_MS = 86400000;

const nowDate = (now) => {
  const at = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(at.getTime())) throw new TypeError('improvements.now: не разбирается как дата');
  return at;
};

const settingNumber = (store, key, fallback, min, max) => {
  const raw = store?.settings?.get?.(key, fallback);
  const n = Number(raw);
  return Number.isFinite(n) && n >= min && n <= max ? Math.trunc(n) : fallback;
};

function requireStore(store) {
  if (!store || typeof store.improvements?.list !== 'function') {
    throw new TypeError('improvements.store: нужен открытый store с репозиторием improvements');
  }
  return store;
}

/** Событие жизненного цикла: settings_change с маркером, своего вида события не вводим. */
function appendImprovementEvent({ store, row, action, actor, at, previous = null }) {
  if (typeof store?.events?.append !== 'function') return null;
  return store.events.append({
    kind: 'settings_change',
    ts: at,
    actor,
    payload: {
      key: IMPROVEMENT_SETTING_PREFIX + row.id,
      old: previous ? { path: previous.path, status: previous.status, ref: previous.pathRef } : null,
      new: { path: row.path, status: row.status, ref: row.pathRef, effect: row.effect?.decision ?? null },
      [IMPROVEMENT_EVENT_MARKER]: action,
    },
  });
}

/** Сигнал-кандидат, из которого выросло улучшение, закрывается вместе с ним. */
function closeSignalCandidate(store, row, at) {
  if (!Number.isInteger(row?.signalCandidateId) || typeof store?.signals?.setCandidateStatus !== 'function') return null;
  return store.signals.setCandidateStatus(row.signalCandidateId, 'closed', at);
}

/** Значения наблюдений окна как выборка bootstrap: кластер - bucket наблюдения. */
function samplesIn(observations, from, to, inclusiveEnd) {
  const fromMs = Date.parse(String(from ?? ''));
  const toMs = Date.parse(String(to ?? ''));
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return [];
  const samples = [];
  for (const observation of observations) {
    const ms = Date.parse(String(observation?.createdAt ?? ''));
    if (!Number.isFinite(ms) || ms < fromMs || ms > toMs) continue;
    if (!inclusiveEnd && ms <= fromMs) continue;
    if (!Number.isFinite(observation.value)) continue;
    samples.push({ cardId: observation.bucket, value: observation.value });
  }
  return samples;
}

/**
 * Открыть улучшения из открытых сигнал-кандидатов: один живой кандидат на сигнал,
 * источник помечается acknowledged. Повтор идемпотентен.
 * @returns {{opened: object[]}}
 */
export function openImprovements({ store, now = new Date(), limit = 100 } = {}) {
  requireStore(store);
  if (typeof store.signals?.listCandidates !== 'function') throw new TypeError('openImprovements.store: нужен store.signals.listCandidates');
  const at = nowDate(now).toISOString();
  const opened = [];
  for (const candidate of store.signals.listCandidates({ status: 'open', limit })) {
    if (store.improvements.liveBySignal(candidate.signal)) continue;
    const observation = typeof store.signals.getObservation === 'function'
      ? store.signals.getObservation(candidate.observationId)
      : null;
    const run = () => {
      const saved = store.improvements.open({
        signal: candidate.signal,
        signalCandidateId: candidate.id,
        title: candidate.title,
        metric: candidate.signal,
        direction: 'down',
        unit: observation?.unit ?? '',
        baselineFrom: observation?.windowFrom ?? candidate.createdAt,
        baselineTo: observation?.windowTo ?? candidate.createdAt,
        evidence: candidate.evidence,
        createdAt: at,
      });
      if (saved.created && typeof store.signals.setCandidateStatus === 'function') {
        store.signals.setCandidateStatus(candidate.id, 'acknowledged', at);
      }
      return saved;
    };
    const saved = typeof store.transaction === 'function' ? store.transaction(run) : run();
    if (saved.created) opened.push(saved.row);
  }
  return { opened };
}

/** Ссылка пути должна существовать: inject - активное правило store, card - карточка доски. */
function pathRefProblem(store, path, ref) {
  if (path === 'inject') {
    const rule = store.injects?.get?.(ref);
    if (!rule) return 'инжект-правило «' + ref + '» не найдено в store - сначала заведи строку инжекта';
    if (rule.status !== 'active') return 'инжект-правило «' + ref + '» не active (' + rule.status + ') - путь не доставит правило в бриф';
  }
  if (path === 'card') {
    const card = store.cards?.get?.(ref);
    if (!card) return 'карточка «' + ref + '» не найдена на доске';
  }
  return null;
}

/**
 * Выбрать ровно один путь и включить окно замера (пре-регистрация метрики и окна).
 * Бюджет инжекта §15.6 проверяется до записи: сверх лимита вытесняют старый, а не добавляют.
 * @returns {{ok: true, candidate: object, eventId: number|null}}
 */
export function chooseImprovementPath({
  store, id, path: pathValue, ref, metric, windowFrom, windowTo, now = new Date(), actor = 'lead',
} = {}) {
  requireStore(store);
  if (actor !== 'user' && actor !== 'lead') {
    throw new Error('chooseImprovementPath: путь выбирает оркестратор или владелец, агент потока - нет');
  }
  const row = store.improvements.get(id);
  if (!row) throw new Error('chooseImprovementPath: улучшения #' + id + ' нет');
  if (row.status !== 'open') throw new Error('chooseImprovementPath: улучшение #' + id + ' уже не open (status=' + row.status + ')');
  const injectLimit = settingNumber(store, 'improvements.injectLimit', DEFAULT_INJECT_LIMIT, 1, 50);
  if (pathValue === 'inject' && store.improvements.countWorkingPath('inject') >= injectLimit) {
    throw new Error('chooseImprovementPath: лимит инжекта §15.6 (' + injectLimit + ') занят - вытесни слабое правило (inject_rules -> paused) с записью причины');
  }
  const refProblem = pathRefProblem(store, pathValue, ref);
  if (refProblem) throw new Error('chooseImprovementPath: ' + refProblem);
  const at = nowDate(now);
  const atIso = at.toISOString();
  const windowDays = settingNumber(store, 'improvements.effectWindowDays', DEFAULT_EFFECT_WINDOW_DAYS, 1, 90);
  const from = windowFrom ?? atIso;
  const fromMs = Date.parse(from);
  if (!Number.isFinite(fromMs)) throw new TypeError('chooseImprovementPath.windowFrom: дата ISO-8601 обязательна');
  const to = windowTo ?? new Date(fromMs + windowDays * DAY_MS).toISOString();
  const updated = store.improvements.choosePath(id, {
    path: pathValue, pathRef: ref, metric, windowFrom: from, windowTo: to, activatedAt: atIso,
  });
  const event = appendImprovementEvent({ store, row: updated, action: 'improvement_path_chosen', actor, at: atIso, previous: row });
  return { ok: true, candidate: updated, eventId: event?.id ?? null };
}

/** Эпитафия решения: что не сработало, с какими числами и что откатить. */
function epitaphFor(decision, row, stats, minSamples = DEFAULT_MIN_SAMPLES) {
  const where = row.path ? row.path + ' ' + (row.pathRef ?? '?') : 'путь не выбран';
  if (decision === 'expired') {
    return 'окно истекло без данных: наблюдений до/после ' + stats.nA + '/' + stats.nB
      + ' (нужно ' + minSamples + ') - снять ' + where;
  }
  const pct = stats.relativePct === null ? 'н/д' : (Math.round(stats.relativePct * 10) / 10) + '%';
  const ci = Array.isArray(stats.ci) ? '[' + stats.ci.map((v) => (v === null ? 'н/д' : Math.round(v * 1000) / 1000)).join(', ') + ']' : 'н/д';
  return 'эффект не подтверждён: ' + pct + ' CI ' + ci + ' - откатить ' + where;
}

/**
 * Оценить эффект включённого улучшения и записать решение.
 * Подтверждённое остаётся живым, неэффективное/просроченное архивируется с эпитафией.
 * Повтор по уже решённому кандидату идемпотентен: ничего не переписывает.
 * @returns {{candidate: object, decision: string, stats: object|null, changed: boolean, eventId?: number|null}}
 */
export function evaluateImprovement({
  store, id, now = new Date(), actor = 'system', reps = 1000, seed = 1,
} = {}) {
  requireStore(store);
  const at = nowDate(now);
  const row = store.improvements.get(id);
  if (!row) throw new Error('evaluateImprovement: улучшения #' + id + ' нет');
  if (row.status !== 'active') return { candidate: row, decision: row.effect?.decision ?? row.status, stats: null, changed: false };
  const observations = typeof store.signals?.listObservations === 'function'
    ? store.signals.listObservations({ signal: row.metric, limit: 100000 })
    : [];
  const baseline = samplesIn(observations, row.baselineFrom, row.baselineTo, true);
  const after = samplesIn(observations, row.windowFrom, row.windowTo, false);
  const stats = effectBootstrap(baseline, after, { direction: row.direction, reps, seed });
  const minSamples = settingNumber(store, 'improvements.minSamples', DEFAULT_MIN_SAMPLES, 2, 100);
  const decision = effectDecision({
    effect: stats.effect, ci: stats.ci, nA: stats.nA, nB: stats.nB, minSamples, windowOver: windowElapsed(row, at.getTime()),
  });
  if (decision === 'extend') return { candidate: row, decision, stats, changed: false };
  const archive = decision !== 'confirmed';
  const updated = store.improvements.recordEffect(id, {
    decision,
    effect: stats.effect,
    ci: stats.ci,
    relativePct: stats.relativePct,
    pPositive: stats.pPositive,
    nA: stats.nA,
    nB: stats.nB,
    reason: archive ? epitaphFor(decision, row, stats, minSamples) : 'CI не пересекает 0 в пользу',
    decidedAt: at.toISOString(),
    archive,
    epitaph: archive ? epitaphFor(decision, row, stats, minSamples) : null,
  });
  if (archive) closeSignalCandidate(store, row, at.toISOString());
  const event = appendImprovementEvent({
    store, row: updated, action: 'improvement_' + decision, actor, at: at.toISOString(), previous: row,
  });
  return { candidate: updated, decision, stats, changed: true, eventId: event?.id ?? null };
}

/**
 * Закрыть улучшение: с эпитафией - ручной архив, без неё - оценка эффекта.
 * Уже архивное возвращается как есть (идемпотентность повтора).
 */
export function closeImprovement({
  store, id, epitaph = null, now = new Date(), actor = 'lead', reps = 1000, seed = 1,
} = {}) {
  requireStore(store);
  const row = store.improvements.get(id);
  if (!row) throw new Error('closeImprovement: улучшения #' + id + ' нет');
  if (row.status === 'archived') return { candidate: row, decision: row.effect?.decision ?? 'archived', changed: false };
  if (epitaph === null || epitaph === undefined) {
    return evaluateImprovement({ store, id, now, actor, reps, seed });
  }
  if (actor !== 'user' && actor !== 'lead' && actor !== 'system') {
    throw new Error('closeImprovement: архивирует оркестратор, владелец или sweep, агент потока - нет');
  }
  const at = nowDate(now).toISOString();
  const updated = store.improvements.archive(id, { epitaph, archivedAt: at });
  closeSignalCandidate(store, row, at);
  const event = appendImprovementEvent({ store, row: updated, action: 'improvement_archived', actor, at, previous: row });
  return { candidate: updated, decision: 'archived', changed: true, eventId: event?.id ?? null };
}

/**
 * Проход тика: открыть новых из сигналов, оценить просроченные окна, архивировать мёртвое.
 * Идемпотентен по состоянию: после первого прохода plan пуст.
 * @returns {{opened: object[], evaluated: object[], archived: object[]}}
 */
export function sweepImprovements({ store, now = new Date(), actor = 'system' } = {}) {
  requireStore(store);
  const at = nowDate(now);
  const atIso = at.toISOString();
  const opened = openImprovements({ store, now: at }).opened;
  const openWindowHours = settingNumber(store, 'improvements.openWindowHours', DEFAULT_OPEN_WINDOW_HOURS, 1, 720);
  const rows = [
    ...store.improvements.list({ status: ['open', 'active'], limit: 1000 }),
    ...store.improvements.list({ status: 'reverted', limit: 1000 }),
  ];
  const evaluated = [];
  const archived = [];
  for (const item of sweepPlan(rows, { now: at.getTime(), openWindowHours, graceHours: DEFAULT_GRACE_HOURS })) {
    if (item.action === 'evaluate') {
      const result = evaluateImprovement({ store, id: item.row.id, now: at, actor });
      if (result.changed) evaluated.push(result);
      continue;
    }
    const epitaph = item.reason === 'path_timeout'
      ? 'путь не выбран за ' + openWindowHours + ' ч - кандидат устарел без решения'
      : 'откачено без эффекта (' + (item.row.effect?.decision ?? 'решение записано') + ') - ' + (item.row.epitaph ?? 'закрыто sweep');
    const updated = store.improvements.archive(item.row.id, { epitaph, archivedAt: atIso });
    closeSignalCandidate(store, item.row, atIso);
    appendImprovementEvent({ store, row: updated, action: 'improvement_archived', actor, at: atIso, previous: item.row });
    archived.push(updated);
  }
  return { opened, evaluated, archived };
}

/** Чтение для панели/guard: только список, ничего не пишет. */
export function listImprovements({ store, status, path, limit } = {}) {
  requireStore(store);
  return store.improvements.list({ status, path, limit });
}
