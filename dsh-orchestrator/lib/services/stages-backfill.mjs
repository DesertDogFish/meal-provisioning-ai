// k6010: backfill этапов старых замеров из сохранённых сессий DSH.
//
// Замеры до k5970 писали только auto-other или пусто: lifecycle тогда ещё не сливал
// этапы из session-событий. Сессии DSH остались на диске ($DSH_HOME/sessions и архивы),
// поэтому этапы восстанавливаются ТЕМ ЖЕ проектором (projectSessionTrace) и пишутся
// в замер через store API. Правила честности:
//   - минуты только из реальных событий: нет событий - нет этапов, не выдумываем;
//   - окно замера обрезает сессию: чужая работа в замер не попадает;
//   - замер с этапами не перезаписывается: backfill идемпотентен;
//   - привязка session -> замер доказуема: точная запись session_telemetry, каталог
//     субагентов родительской сессии (имя агента + время создания) или явно
//     названная сессия (--session).
import { workMinutes } from '../measurement-segments.mjs';
import { closedMeasurementsForCard } from './iteration-metrics.mjs';
import { projectSessionTrace, SHELL_TOOL_NAMES } from './measurement-lifecycle.mjs';
import { STAGE_NAMES } from '../process/stages.mjs';
import {
  listSessionFiles, normalizeSessionId, readSessionCatalog, readSessionHeader, sessionRoots, streamSessionLines,
} from './dsh-sessions.mjs';

/** Допуск привязки «сессия создана на старте замера»: часы хоста и store могут разойтись на секунды. */
export const MATCH_TOLERANCE_MS = 5 * 60 * 1000;

/** Типы событий, которые читает projectSessionTrace для этапов. */
const TRACE_EVENT_TYPES = new Set([
  'tool/ptc-dispatch-start', 'tool/ptc-dispatch', 'tool/call', 'tool/result', 'step/start', 'step/end',
]);
/** Дешёвый отсев строк до JSON.parse: журнал DSH пишет компактный JSON. */
const TRACE_LINE_MARKER = /"type":"(?:tool|step)\//;
const SHELL = new Set(SHELL_TOOL_NAMES);

/** Окно замера в epoch ms или null (нет валидных старта/финиша). */
export function measurementWindow(measurement) {
  const from = Date.parse(measurement?.startTs ?? '');
  const to = Date.parse(measurement?.finishTs ?? '');
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return null;
  return { from, to };
}

const pick = (source, keys) => {
  const result = {};
  for (const key of keys) if (source?.[key] !== undefined) result[key] = source[key];
  return result;
};

/** Аргументы инструмента нужны проектору только у shell (команда решает tests/gates/study). */
const toolData = (data, keys) => ({
  ...pick(data, keys),
  ...(SHELL.has(String(data?.name ?? '').toLowerCase()) ? { arguments: data.arguments } : {}),
});

/** Событие сессии, ужатое до нужного projectSessionTrace: тела ответов инструментов не держим в памяти. */
function compactTraceEvent(event) {
  const data = event.data ?? {};
  switch (event.type) {
    case 'tool/ptc-dispatch-start':
    case 'tool/ptc-dispatch':
      return { type: event.type, seq: event.seq, time: event.time, data: toolData(data, ['subCallId', 'callId', 'name', 'turn', 'step']) };
    case 'tool/call':
      return { type: event.type, seq: event.seq, time: event.time, data: toolData(data, ['callId', 'id', 'name', 'turn', 'step']) };
    case 'tool/result':
      return {
        type: event.type, seq: event.seq, time: event.time,
        data: { ...pick(data, ['toolCallId', 'callId', 'turn', 'step']), message: { toolCallId: data.message?.toolCallId } },
      };
    case 'step/start':
    case 'step/end':
      return { type: event.type, seq: event.seq, time: event.time, data: pick(data, ['turn', 'step']) };
    default:
      return null;
  }
}

/** События одной сессии для проекции этапов (только нужные типы, без тел инструментов). */
export async function readTraceEvents(file) {
  const events = [];
  await streamSessionLines(file, (line) => {
    if (!TRACE_LINE_MARKER.test(line)) return;
    let event;
    try { event = JSON.parse(line); } catch { return; }
    if (!TRACE_EVENT_TYPES.has(event?.type)) return;
    const compact = compactTraceEvent(event);
    if (compact) events.push(compact);
  });
  return events;
}

/** Этапы по именам в порядке STAGE_NAMES: [{name, sec}] - та же форма, что у замера. */
export function mergeStagesByName(stages = []) {
  const secByName = new Map();
  for (const stage of stages) {
    const name = String(stage?.name ?? '');
    const sec = Number(stage?.sec);
    if (!STAGE_NAMES.includes(name) || !(sec > 0)) continue;
    secByName.set(name, (secByName.get(name) ?? 0) + sec);
  }
  return STAGE_NAMES.filter((name) => secByName.has(name)).map((name) => ({ name, sec: Math.round(secByName.get(name)) }));
}

const minutes = (sec) => Math.round((sec / 60) * 10) / 10;

/** Длительность замера минутами (по сегментам работы - как t-code в метриках) или null. */
const durationMin = (measurement) => (measurementWindow(measurement)
  ? minutes(workMinutes(measurement, measurement.finishTs))
  : null);

/**
 * План backfill по карточке: что восстановимо, что уже есть и что честно не восстановить.
 * Только чтение store и файлов сессий; запись - applyStagesBackfill.
 * @param {{store: object, card: string, roots?: string[], sessions?: string[], dryRun?: boolean}} params
 * @returns {Promise<{card: string, dryRun: boolean, roots: string[], entries: object[], counts: object}>}
 */
export async function planStagesBackfill({ store, card, roots = sessionRoots(), sessions = [], dryRun = false } = {}) {
  if (!store?.measurements?.list) throw new TypeError('planStagesBackfill: нужен store.measurements');
  if (!String(card ?? '').trim()) throw new TypeError('planStagesBackfill: нужна карточка');
  const measurements = closedMeasurementsForCard(store, card);
  const files = listSessionFiles({ roots });
  const fileById = new Map(files.map((item) => [item.sessionId, item.file]));
  const wantedSessions = [...new Set((sessions ?? []).map(normalizeSessionId).filter(Boolean))];
  const missingExplicit = wantedSessions.filter((id) => !fileById.has(id));
  if (missingExplicit.length) throw new Error('сессий нет в хранилище ' + roots.join(', ') + ': ' + missingExplicit.join(', '));

  // k5970: точная привязка session -> замер уже записана в session_telemetry - она важнее каталога.
  const telemetryByMeasurement = new Map();
  try {
    for (const row of store.sessionTelemetry?.list?.({ limit: 1_000_000 }) ?? []) {
      if (row.measurementId !== null && row.measurementId !== undefined && row.sessionId) telemetryByMeasurement.set(row.measurementId, row.sessionId);
    }
  } catch { /* журнал телеметрии недоступен - остаётся каталог */ }

  const headers = new Map();
  const headerOf = async (sessionId) => {
    if (!headers.has(sessionId)) headers.set(sessionId, await readSessionHeader(fileById.get(sessionId)));
    return headers.get(sessionId);
  };
  const catalogs = new Map();
  const catalogOf = async (parentId) => {
    if (!parentId) return new Map();
    if (!catalogs.has(parentId)) {
      const file = fileById.get(parentId);
      catalogs.set(parentId, file ? await readSessionCatalog(file) : new Map());
    }
    return catalogs.get(parentId);
  };
  const traces = new Map();
  const traceOf = async (sessionId) => {
    if (!traces.has(sessionId)) traces.set(sessionId, await readTraceEvents(fileById.get(sessionId)));
    return traces.get(sessionId);
  };

  // Дочерние сессии читаются один раз: заголовок даёт время создания и родителя для каталога.
  const childSessions = [];
  if (!wantedSessions.length) {
    for (const { sessionId } of files) {
      const header = await headerOf(sessionId);
      if (!header || header.origin !== 'subagent') continue;
      const createdAt = Number(header.createdAt);
      if (!Number.isFinite(createdAt)) continue;
      childSessions.push({ sessionId, createdAt, parentId: normalizeSessionId(header.parentSession) });
    }
  }

  const entries = [];
  for (const measurement of measurements) {
    const entry = {
      measurementId: measurement.id,
      agent: measurement.agent,
      startTs: measurement.startTs,
      finishTs: measurement.finishTs,
      durationMin: durationMin(measurement),
      status: 'no-session',
      sessions: [],
      stages: [],
      totalSec: 0,
      totalMin: 0,
      coverage: null,
    };
    if (Array.isArray(measurement.stages) && measurement.stages.length) {
      entry.status = 'has-stages';
      entries.push(entry);
      continue;
    }
    const window = measurementWindow(measurement);
    if (!window) {
      entry.status = 'no-window';
      entries.push(entry);
      continue;
    }
    const matched = [];
    const exactSession = telemetryByMeasurement.get(measurement.id);
    if (wantedSessions.length) {
      for (const sessionId of wantedSessions) matched.push({ sessionId, source: 'явно' });
    } else if (exactSession && fileById.has(exactSession)) {
      matched.push({ sessionId: exactSession, source: 'телеметрия' });
    } else {
      for (const session of childSessions) {
        if (session.createdAt < window.from - MATCH_TOLERANCE_MS || session.createdAt > window.to + MATCH_TOLERANCE_MS) continue;
        const named = (await catalogOf(session.parentId)).get(session.sessionId);
        if (named?.name !== measurement.agent) continue;
        matched.push({ sessionId: session.sessionId, source: 'каталог', deltaSec: Math.round((session.createdAt - window.from) / 1000) });
      }
      matched.sort((a, b) => Math.abs(a.deltaSec ?? 0) - Math.abs(b.deltaSec ?? 0));
    }
    for (const candidate of matched) {
      const events = await traceOf(candidate.sessionId);
      const trace = projectSessionTrace(events, window);
      const stages = mergeStagesByName(trace.stages);
      const sec = stages.reduce((sum, stage) => sum + stage.sec, 0);
      entry.sessions.push({
        sessionId: candidate.sessionId, source: candidate.source, deltaSec: candidate.deltaSec ?? null,
        eventCount: trace.eventCount, stages, totalSec: sec,
      });
      entry.stages = mergeStagesByName([...entry.stages, ...stages]);
      entry.totalSec += sec;
    }
    entry.totalMin = minutes(entry.totalSec);
    if (entry.totalSec > 0) entry.status = 'filled';
    else if (entry.sessions.length) entry.status = 'no-stages';
    entry.coverage = entry.durationMin ? Math.round((entry.totalMin / entry.durationMin) * 100) : null;
    entries.push(entry);
  }

  const counts = { measurements: entries.length, filled: 0, hasStages: 0, noStages: 0, noSession: 0, noWindow: 0 };
  for (const entry of entries) {
    if (entry.status === 'filled') counts.filled += 1;
    else if (entry.status === 'has-stages') counts.hasStages += 1;
    else if (entry.status === 'no-stages') counts.noStages += 1;
    else if (entry.status === 'no-window') counts.noWindow += 1;
    else counts.noSession += 1;
  }
  return { card, dryRun: Boolean(dryRun), roots: [...roots], entries, counts };
}

/**
 * Запись плана в store: только восстановленные этапы и только в замер без этапов.
 * Проверка «уже есть» повторяется под запись - повторный backfill не задвоит этапы.
 * @returns {number[]} id замеров, куда этапы записаны
 */
export function applyStagesBackfill({ store, plan } = {}) {
  if (!store?.measurements?.mergeSession) throw new TypeError('applyStagesBackfill: нужен store.measurements');
  const applied = [];
  for (const entry of plan?.entries ?? []) {
    if (entry.status !== 'filled' || !entry.stages.length) continue;
    const current = store.measurements.get(entry.measurementId);
    if (!current || current.stages.length) continue;
    store.measurements.mergeSession(entry.measurementId, { stages: entry.stages, stagesSource: 'hooks' });
    applied.push(entry.measurementId);
  }
  return applied;
}

/** Человеческий отчёт по плану: по каждому замеру минуты, этапы и источник. */
export function formatBackfillReport(plan, { applied = [] } = {}) {
  const counts = plan.counts ?? {};
  const lines = [
    'backfill ' + plan.card + (plan.dryRun ? ' (dry-run: store не изменён)' : '')
      + ': замеров ' + (counts.measurements ?? 0) + ', заполнено ' + (counts.filled ?? 0)
      + ', уже с этапами ' + (counts.hasStages ?? 0) + ', без событий ' + (counts.noStages ?? 0)
      + ', без сессии ' + (counts.noSession ?? 0) + (counts.noWindow ? ', без окна ' + counts.noWindow : ''),
  ];
  const written = new Set(applied);
  for (const entry of plan.entries ?? []) {
    const label = '#' + entry.measurementId + ' ' + (entry.agent ?? '?') + ' ' + (entry.durationMin ?? '?') + ' мин';
    if (entry.status === 'has-stages') { lines.push('  ' + label + ' - уже с этапами, не перезаписываю'); continue; }
    if (entry.status === 'no-window') { lines.push('  ' + label + ' - нет валидного окна замера'); continue; }
    if (entry.status === 'no-session') { lines.push('  ' + label + ' - не восстановлено: сессия не найдена'); continue; }
    if (entry.status === 'no-stages') { lines.push('  ' + label + ' - не восстановлено: в сессии нет событий в окне'); continue; }
    const stages = entry.stages.map((stage) => stage.name + ' ' + minutes(stage.sec)).join(' · ');
    const sources = entry.sessions
      .map((session) => session.sessionId + ' (' + session.source + ', ' + session.eventCount + ' соб.)')
      .join(', ');
    const mark = plan.dryRun ? 'будет записано' : (written.has(entry.measurementId) ? 'записано' : 'не записано');
    lines.push('  ' + label + ' - ' + stages + ' (итого ' + entry.totalMin + ' мин, покрытие ' + (entry.coverage ?? '?') + '%) [' + sources + '] ' + mark);
  }
  return lines.join('\n') + '\n';
}