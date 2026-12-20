// k5807: CLI таймера агента переехал в пакет; scripts/agent-timer.mjs - тонкий реэкспорт.
// Таймер этапов работы агента: не «карточка заняла N минут», а из чего эти минуты состоят.
//
//   node scripts/agent-timer.mjs start  --card k1693 --role coder --agent coder-manual
//     (повтор идемпотентен: замер уже открыт - продолжение того же, второго не создаётся;
//      обычно start не нужен: замер открывает spawn_request/spawn_assigned)
//   node scripts/agent-timer.mjs stage  --agent coder-manual --name bootstrap --sec 120
//   node scripts/agent-timer.mjs stage  --agent coder-manual --name gates --sec 240 --note "m-trip-menu ×2"
//   node scripts/agent-timer.mjs stage  --agent coder-manual --name implement --sec 600 --mode code,tests
//   node scripts/agent-timer.mjs stage  --agent coder-manual --name implement --start
//     (старт этапа: секунды посчитает завершение по таймстемпам, --sec самооценкой не нужен)
//   node scripts/agent-timer.mjs stage  --agent coder-manual --name blocked --reason docker --sec 300 --note "pg не поднялся"
//   node scripts/agent-timer.mjs finish --agent coder-manual --outcome PASS
//     (ПАУЗА: сегмент работы закрыт, замер остаётся открытым до Done карточки)
//   node scripts/agent-timer.mjs finish --agent coder-manual --stages-from tmp/report-k4612.md
//     (без --stages-from берётся tmp/report-<card>.md, иначе один этап other: этапы появятся у замера всегда)
//   node scripts/agent-timer.mjs collapse [--card k1693] [--dry-run]
//     (свести дубли открытых замеров: одна работа = один замер на карточку+агента)
//   node scripts/agent-timer.mjs import [--file tasks/metrics-raw.jsonl]
//     (штатный идемпотентный перенос хвоста журнала в store; повтор ничего не создаёт)
//   node scripts/agent-timer.mjs report [--last 20] [--card k1693]
//
// Этапы (единые для кодера и ревьюера, чтобы можно было сравнивать):
//   bootstrap   — поднять/проверить окружение (бэкенд, зависимости, preflight)
//   study       — чтение задачи, макета, кода, разбор причины
//   data        — подготовка данных и состояния (полигон, фикстуры, воспроизведение бага)
//   implement   — правки кода/стилей/миграций
//   tests       — typecheck, unit, build
//   gates       — прогоны гейтов паритета (включая повторы и флейки)
//   interactive — живые проверки (браузер, API, скриншоты)
//   report      — файл задачи, отчёт, числа
//   blocked     — вынужденные простои: служба не поднимается, ждал освобождения файлов, повторял флейки
//                 причина обязательна: --reason <категория> (см. scripts/blocked-reasons.mjs)
//   other       — всё прочее (уточнить в note)
//
// Данные: store.measurements - источник правды; tasks/metrics-raw.jsonl (append-only, в git) -
// его рендер/экспорт: рантайм журнал не читает, хвост переносится командой import.

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { BLOCKED_REASONS, blockedReasonsHelp, isValidBlockedReason } from '../process/blocked-reasons.mjs';
import { PROVIDER_ERROR_TYPES, failoverModelsEnabled, kickMessage, openProviderError, providerErrorRecord, providerRecoveredRecord, summarizeProviderEvents } from '../process/provider-errors.mjs';
import { recordProviderFailure } from '../process/model-availability.mjs';
import { declaredModes } from '../guard/lib/mode-guard.mjs';
import { BRIEF_MODES } from '../process/brief-env.mjs';
import { STAGE_NAMES, hasNamedWorkStages, parseStageBreakdown, stageRecords, validateStageSec } from '../process/stages.mjs';
import { leaseFileIn, touchLeases } from '../worktree-lease.mjs';
import { mainCheckoutRoot } from '../session-files.mjs';
import { readBoardCard } from '../guard/lib/board-source.mjs';
import { loadProcessConfig } from '../session-settings.mjs';

/** process-14.12: живой агент пишется этапами — продлеваем lease его ворктри. */
function touchMyLeases(agent) {
  if (!agent) return;
  try {
    const common = execSync('git rev-parse --git-common-dir', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    touchLeases({ file: leaseFileIn(path.resolve(common)), owner: agent });
  } catch { return; }
}

/** k2529: замеры пишутся в журнал ОСНОВНОГО checkout, даже если агент работает в worktree. */
const RAW = path.join(mainCheckoutRoot(process.cwd()), 'tasks', 'metrics-raw.jsonl');
const STAGES = STAGE_NAMES;

/** Карточка доски из store: после cutover архивный .dsh-kanban.json не источник правды. */
function boardCard(cardId) {
  if (!cardId) return null;
  try {
    return readBoardCard(cardId).card;
  } catch (error) {
    console.warn(`  доска недоступна: ${error?.message ?? error} - оценка карточки не прочитана`);
    return null;
  }
}

/** Оценка карточки: только поля complexity/estimateMinutes; доска - источник правды. */
function cardEstimate(cardId) {
  const card = boardCard(cardId);
  return card ? parseCardEstimate(card) : null;
}

/** Тип карточки - тот же task_kind, что у записей калибровки из store: прогноз и факт в одной группе. */
function cardType(cardId) {
  return boardCard(cardId)?.type || '';
}

/** C из флага: только целое 1..5; мусор - null (вызывающий решает, это ошибка или нет). */
function complexityArg(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

/**
 * Объём правок из своего дерева: изменённые файлы/строки (git diff HEAD) плюс новые
 * (untracked). Вне git или без правок - null: «не замерено» ≠ 0.
 */
function diffVolume() {
  try {
    let files = 0;
    let lines = 0;
    for (const row of execSync('git diff --numstat HEAD', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean)) {
      const [add, del] = row.split('\t');
      files += 1;
      lines += (Number(add) || 0) + (Number(del) || 0);
    }
    for (const f of execSync('git ls-files --others --exclude-standard', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean)) {
      if (!fs.existsSync(f) || !fs.statSync(f).isFile()) continue;
      files += 1;
      lines += fs.readFileSync(f, 'utf8').split('\n').length;
    }
    return files ? { files, lines } : { files: 0, lines: 0 };
  } catch {
    return { files: null, lines: null };
  }
}

import { DEFAULT_IDLE_MIN, idleSince, pausedMinutes } from '../process/timer-idle.mjs';
import { DEFAULT_WINDOW, calibrateCoefficients, calibrationWindowOf, estimatePairs, parseCardEstimate, predictFor } from '../guard/lib/estimate-calibration.mjs';
import { isEmptyMeasure } from '../guard/lib/measure-empty.mjs';
import { openStore } from '../store/index.mjs';
import { resolveDbPath } from '../store/db.mjs';
import { calibrationRecordsFromStore } from '../estimate.mjs';
import { resolveSessionFile } from '../session-files.mjs';
import { analyzeTimerJournal } from '../guard/rules/timer-journal.mjs';
import { resumeMeasurement } from './measurement-lifecycle.mjs';
import { isCliEntry } from '../cli-entry.mjs';

let args = [];
const get = (k) => {
  const i = args.indexOf('--' + k);
  return i >= 0 ? args[i + 1] : '';
};
const now = () => new Date();
/** Полный текст прогноза: P50/P80/[P10;P90], доверие, n, группа, k. */
function forecastLine(prediction) {
  if (prediction.minutes === null) return `  прогноз: нет истории (${prediction.source ?? 'мало данных'}) — интервала нет`;
  return `  прогноз: P50 ${prediction.minutes} мин · P80 ${prediction.p80} мин · 80%-й интервал [${prediction.p10}; ${prediction.p90}] мин · k=${prediction.k} · доверие: ${prediction.trust} · n=${prediction.n} · группа: ${prediction.group ?? '—'}`;
}

const minutes = (a, b) => Math.round(((b - a) / 60000) * 10) / 10;

const append = (rec) => fs.appendFileSync(RAW, JSON.stringify(rec) + '\n');

/**
 * Store оркестратора, если БД уже есть: тестовый проект без .dsh не обзаводится базой
 * от таймера, а ошибка store не отменяет запись журнала - он остаётся источником.
 */
function withStore(fn) {
  const file = resolveDbPath();
  if (!fs.existsSync(file)) return null;
  let store;
  try {
    store = openStore({ file });
  } catch (error) {
    console.warn(`  store недоступен (${file}): ${error?.message ?? error} - источник журнал`);
    return null;
  }
  try {
    return fn(store);
  } finally {
    store.close();
  }
}

/** Сложность store - INTEGER 1..5 или null: журнал мог записать мусор. */
const storeComplexity = (value) => (Number.isInteger(value) && value >= 1 && value <= 5 ? value : null);

/** Оценка в минутах: положительное число или null (0 и пусто - «не мерили»). */
const positiveMinutes = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Этапы finish-записи в форму store: в журнале stage_min в минутах, store хранит секунды. */
function stageEntries(stageMin) {
  return Object.entries(stageMin ?? {})
    .map(([name, min]) => ({ name, sec: Math.round(Number(min) * 60) }))
    .filter((s) => s.name && s.sec > 0);
}

/** Карточка есть в store - можно ставить card_id: чужой id ломает внешний ключ. */
const cardRef = (store, card) => (card && store.cards.get(card) ? card : null);

/**
 * Легаси-запись журнала в store по ключу (agent, start_ts): finish без paused
 * закрывает замер - так переносится старая история, у которой не было сегментов.
 */
function writeMeasurement(store, rec) {
  const started = rec.kind === 'start';
  const startTs = started ? rec.ts : (rec.start_ts || rec.ts);
  if (!startTs) return null;

  return store.measurements.upsert({
    cardId: cardRef(store, rec.card),
    agent: rec.agent || null,
    model: rec.model || null,
    startTs,
    finishTs: started ? null : (rec.ts || null),

    estimateMin: positiveMinutes(rec.estimate_min),
    complexity: storeComplexity(rec.complexity),
    stages: stageEntries(rec.stage_min),
  });
}

/**
 * Запись журнала в store (k5930):
 *   start  - открыть/продолжить замер пары карточка+агент: второй не создаётся,
 *            на паузе открывается сегмент, оценка/сложность дозаполняются;
 *   finish - ПАУЗА (paused): сегмент закрывается, замер живёт до Done карточки;
 *   finish без paused - легаси: закрыть замер по start_ts (перенос истории).
 */
function applyJournalRecord(store, rec, { replay = false } = {}) {
  if (rec.kind === 'start') {
    const cardId = cardRef(store, rec.card);
    if (!cardId || !rec.agent) return { measurement: null, created: false, closed: false };
    const measurement = resumeMeasurement({
      store, cardId, agent: rec.agent, at: rec.ts,
      model: rec.model || null,
      estimateMin: positiveMinutes(rec.estimate_min),
      complexity: storeComplexity(rec.complexity),
    });
    return { measurement, created: false, closed: false };
  }
  if (rec.paused) {
    const cardId = rec.card ? cardRef(store, rec.card) : null;
    let target = null;
    if (cardId && rec.agent) {
      const rows = store.measurements.openFor(cardId, rec.agent);
      target = rows.find((row) => row.collapsedInto === null) ?? rows[0] ?? null;
    }
    // k5887: повтор/импорт опознаётся по ключу (agent, start_ts) - активный замер мог смениться.
    const startTs = rec.start_ts || rec.ts;
    if (!target && rec.agent) {
      target = typeof store.measurements.findByStart === 'function'
        ? store.measurements.findByStart(startTs, rec.agent)
        : null;
    }
    // Импорт не трогает чужой живой замер агента: только точный ключ (agent, start_ts).
    if (!target && rec.agent && !replay) target = store.measurements.activeFor(rec.agent);
    if (!target) {
      // finish без старта: восстанавливаем замер из записи журнала, повтор ничего не создаёт.
      const startMs = Date.parse(startTs ?? '');
      const recordMs = Date.parse(rec.ts ?? '');
      if (!rec.agent || !Number.isFinite(startMs) || !Number.isFinite(recordMs) || recordMs < startMs) {
        return { measurement: null, created: false, closed: false, paused: true, skipped: true };
      }
      const created = store.measurements.add({
        cardId, agent: rec.agent, model: rec.model || null, startTs,
        estimateMin: positiveMinutes(rec.estimate_min), complexity: storeComplexity(rec.complexity),
      });
      return { measurement: store.measurements.closeSegment(created.id, rec.ts), created: true, closed: false, paused: true };
    }
    // Идемпотентность повтора: finish в T закрывает только сегмент, открытый ДО T.
    // Иначе перенос хвоста журнала при каждом чтении калибровки закрывал бы новый сегмент.
    const openIndex = target.segments.findIndex((segment) => segment.endTs === null);
    const openStart = openIndex >= 0 ? Date.parse(target.segments[openIndex].startTs) : NaN;
    const recordMs = Date.parse(rec.ts);
    if (openIndex < 0 || (Number.isFinite(recordMs) && openStart > recordMs)) {
      return { measurement: target, created: false, closed: false, paused: true, skipped: true };
    }
    // Этапы при повторе не переносятся: они уже в замере от живого finish.
    // k5933: именованные этапы уже в store (hooks/stage_report/agent-timer stage CLI) -
    // агрегат finish-записи не добавляем второй раз; иначе он нужен для старого журнала.
    const stages = replay ? [] : stageEntries(rec.stage_min);
    if (stages.length && !hasNamedWorkStages(target.stages) && typeof store.measurements.mergeSession === 'function') {
      store.measurements.mergeSession(target.id, { stages });
    }
    // Карточка уже завершена (Done/Archive) - работа кончилась, замер закрывается.
    const card = cardId ? store.cards.get(cardId) : null;
    const columnTitle = card ? String(store.columns?.get?.(card.columnId)?.title ?? '').trim().toLowerCase() : '';
    if (card && (['done', 'archive'].includes(card.columnId) || ['done', 'archive'].includes(columnTitle))) {
      return { measurement: store.measurements.finish(target.id, { finishTs: rec.ts }), created: false, closed: true };
    }
    const measurement = typeof store.measurements.closeSegment === 'function'
      ? store.measurements.closeSegment(target.id, rec.ts)
      : target;
    return { measurement, created: false, closed: false, paused: true };
  }
  return writeMeasurement(store, rec);
}

/** Живой start/finish в store: журнал пишется всегда, store - когда развёрнут. */
function syncMeasurement(rec) {
  if (!rec || (rec.kind !== 'start' && rec.kind !== 'finish')) return null;
  return withStore((store) => applyJournalRecord(store, rec));
}

/**
 * Продолжение уже открытого старта (повторный start): в журнал новая start-запись
 * не пишется, в store открывается сегмент того же замера и дозаполняется оценка.
 */
function applyJournalRecordForStart(started, { estimate = null, complexity = null } = {}) {
  return withStore((store) => {
    const cardId = cardRef(store, started.card);
    if (!cardId || !started.agent) return null;
    return resumeMeasurement({
      store, cardId, agent: started.agent, at: now().toISOString(),
      model: started.model || null, estimateMin: estimate, complexity,
    });
  });
}

/**
 * Хвост журнала в store (идемпотентно): finish-записи переносятся по тем же правилам,
 * что живые (старые закрывают замер, новые paused - только сегмент). Окно калибровки
 * в store после этого покрывает тот же участок истории, что файл.
 */
function syncJournalTail(store, records) {
  const counts = { finishes: 0, created: 0, closed: 0, paused: 0, skipped: 0 };
  for (const rec of records) {
    if (rec?.kind !== 'finish') continue;
    counts.finishes += 1;
    const result = applyJournalRecord(store, rec, { replay: true });
    if (result.created) counts.created += 1;
    if (result.closed) counts.closed += 1;
    if (result.paused) counts.paused += 1;
    if (result.skipped) counts.skipped += 1;
  }
  return counts;
}

/**
 * Записи и окно калибровки: store - единственный рантайм-источник (k5887), журнал
 * metrics-raw.jsonl - рендер/экспорт и переносится в store командой `import`.
 * Порядок хронологический: дедуп «последний finish» идёт по порядку записей.
 */
function calibrationInput() {
  const fromStore = withStore((store) => ({
    records: calibrationRecordsFromStore(store),
    window: calibrationWindowOf(store, DEFAULT_WINDOW),
  }));
  return fromStore ?? { records: [], window: DEFAULT_WINDOW };
}

/**
 * Секунды этапа: по таймстемпам (start_ts → ts), если они есть, иначе — записанный --sec.
 * Старые записи без start_ts читаются как раньше.
 */
export function stageSeconds(rec) {
  const s = Date.parse(rec?.start_ts ?? '');
  const e = Date.parse(rec?.ts ?? '');
  if (Number.isFinite(s) && Number.isFinite(e) && e >= s) return Math.round((e - s) / 1000);
  return Number(rec?.sec) || 0;
}

/** Незакрытый stage-start того же агента и этапа: последний маркер после последнего завершения. */
function openStageStart(all, agent, name) {
  const last = (kind) => [...all].reverse().find((r) => r.kind === kind && (r.agent || '') === agent && r.name === name);
  const started = last('stage-start');
  if (!started) return null;
  const done = last('stage');
  return done && Date.parse(done.ts) > Date.parse(started.ts) ? null : started;
}

function readAll(file = RAW) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function firstEditAfter(sinceIso) {
  const since = new Date(sinceIso).getTime();
  let status;
  try {
    status = execSync('git status --porcelain=v1', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
  const files = status
    .split('\n')
    .filter(Boolean)
    .map((l) => l.slice(3).trim())
    .filter((f) => f && fs.existsSync(f));
  let best = null;
  for (const f of files) {
    const m = fs.statSync(f).mtimeMs;
    if (m >= since && (best === null || m < best)) best = m;
  }
  return best;
}

function openStartsSorted(journal) {
  return [...(journal.openStarts || [])].sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
}

/**
 * k5219: словарь mode для stage-записей. Основной набор - режимы брифа (plan, parity,
 * review, docs ... объявляются строкой «Режим среза:»), плюс легаси-токены из задачи,
 * которые режимами брифа не являются, но могли попасть в журнал.
 */
const STAGE_MODE_TOKENS = new Set([...Object.keys(BRIEF_MODES), 'study', 'report', 'other']);

/**
 * k5219: откуда взять режимы брифа для сверки stage --mode ДО записи.
 * Сначала tmp/brief-<agent>.md (в linked worktree файл лежит в главном checkout),
 * затем modes последнего старта замера: бриф мог быть передан другим путём.
 */
function briefModeSource(agent) {
  if (!agent) return { modes: [], source: '', briefFound: false };
  const rel = `tmp/brief-${agent}.md`;
  const brief = resolveSessionFile(rel);
  if (fs.existsSync(brief.path)) {
    return { modes: declaredModes(fs.readFileSync(brief.path, 'utf8')), source: rel, briefFound: true };
  }
  const started = [...readAll()].reverse().find((r) => r.kind === 'start' && r.agent === agent);
  return { modes: Array.isArray(started?.modes) ? started.modes : [], source: started?.brief || '', briefFound: false };
}

/** Сборка finish-записи для конкретного старта: общий путь для finish, автозакрытия дубля и осиротевших. */
function buildFinishRecord(all, started, { outcome = '', closedBy = 'agent' } = {}) {
  const startedAgent = started.agent || '';
  const startMs = Date.parse(started.ts);
  const nextStart = all
    .filter((r) => r.kind === 'start' && r.agent === startedAgent && Date.parse(r.ts) > startMs)
    .map((r) => Date.parse(r.ts))
    .sort((a, b) => a - b)[0];
  const closedAt = now();
  const end = nextStart !== undefined && nextStart < closedAt.getTime() ? new Date(nextStart) : closedAt;
  const endMs = end.getTime();
  const within = (ts) => {
    const t = Date.parse(ts);
    return Number.isFinite(t) && t >= startMs && t <= endMs;
  };
  const first = firstEditAfter(started.ts);
  const stages = all.filter((r) => r.kind === 'stage' && r.agent === startedAgent && within(r.ts));
  const estimatesAfter = all.filter((r) => r.kind === 'estimate' && r.agent === started.agent && within(r.ts));
  const estimateRec = estimatesAfter.filter((r) => r.card === started.card).at(-1)
    ?? estimatesAfter.filter((r) => !r.card).at(-1) ?? null;
  const estimate = started.estimate_min ?? estimateRec?.min ?? null;
  // Сложность — только из старта этой карточки: estimate агента может быть про другую.
  const complexity = started.complexity ?? null;
  const volume = started.role === 'reviewer' ? { files: null, lines: null } : diffVolume();
  const attempts = all.filter((r) => r.kind === 'start' && r.card === started.card && Date.parse(r.ts) <= startMs).length;
  const restart = all.some((r) => r.kind === 'finish' && r.card === started.card && Date.parse(r.ts) < startMs);
  // #19 (k4645): секунды этапов - из таймстемпов start_ts/ts, --sec только для старых записей.
  const blockedMin = Math.round((stages.filter((s) => s.name === 'blocked').reduce((a, s) => a + stageSeconds(s), 0) / 60) * 10) / 10;
  const beats = all.filter((r) => r.kind === 'heartbeat' && r.agent === startedAgent && within(r.ts));
  const pausedMin = pausedMinutes([started.ts, ...stages.map((s) => s.ts), ...beats.map((b) => b.ts), end.toISOString()]);
  const rawTotal = minutes(new Date(started.ts), end);
  const record = {
    kind: 'finish',
    ts: closedAt.toISOString(),
    start_ts: started.ts,
    card: started.card,
    role: started.role,
    branch: started.branch || '',
    worktree: started.worktree || '',
    agent: started.agent,
    start_lag_min: first ? minutes(new Date(started.ts), new Date(first)) : null,
    work_min: first ? minutes(new Date(first), end) : null,
    total_min: Math.round((rawTotal - pausedMin) * 10) / 10,
    paused_min: pausedMin,
    stage_min: Object.fromEntries(stages.map((s) => [s.name, Math.round((stageSeconds(s) / 60) * 10) / 10])),
    stages: [...new Set(stages.map((s) => s.name))],
    stage_count: stages.length,
    blocked_min: blockedMin,
    attempts,
    restart,
    files: volume.files,
    lines: volume.lines,
    model: started.model || '',
    task_kind: get('kind') || started.task_kind || estimateRec?.task_kind || (started.card ? cardType(started.card) : ''),
    brief: started.brief || '',
    estimate_min: estimate,
    complexity,
    delta_min: estimate === null ? null : Math.round((rawTotal - pausedMin - estimate) * 10) / 10,
    error_pct: estimate === null ? null : Math.round((((rawTotal - pausedMin) - estimate) / estimate) * 1000) / 10,
    within30: estimate === null ? null : Math.abs((rawTotal - pausedMin) - estimate) <= estimate * 0.3,
    closed_by: closedBy,
    outcome,
  };
  // k4982: пустой замер (меньше минуты без содержательной работы) помечается в журнале,
  // чтобы перенос потока было видно, а калибровка его не считала.
  if (isEmptyMeasure(record)) record.empty = true;
  return record;
}

/**
 * k4612 (#12): stage-записи до закрытия замера.
 * Источники по порядку: --stages-from <отчёт>, tmp/report-<card>.md, иначе один этап other
 * на весь замер. Этапы, уже записанные после старта, не дублируются.
 */
function ensureStages(all, started) {
  const startMs = Date.parse(started.ts);
  const already = all.filter((r) => r.kind === 'stage' && r.agent === started.agent && Date.parse(r.ts) >= startMs);
  if (already.length) return [];
  const explicit = get('stages-from');
  if (explicit && !fs.existsSync(explicit)) {
    console.error(`--stages-from: файла нет: ${explicit}`);
    process.exit(2);
  }
  const autoFile = started.card ? `tmp/report-${started.card}.md` : '';
  const source = explicit || (autoFile && fs.existsSync(autoFile) ? autoFile : '');
  let parsed = { stages: [], problems: [] };
  if (source) {
    parsed = parseStageBreakdown(fs.readFileSync(source, 'utf8'));
    for (const p of parsed.problems) console.warn('  этапы из отчёта: ' + p);
  }
  if (!parsed.stages.length) {
    // k5933: если у открытого замера в store уже есть именованные этапы (hooks сессии
    // или stage_report), авто-other не пишем - иначе он засорит разбивку и work_unknown.
    const storeHasNamed = Boolean(withStore((store) => {
      const target = store.measurements.activeFor?.(started.agent)
        ?? (started.card ? store.measurements.openFor?.(started.card, started.agent)?.[0] : null);
      return target ? hasNamedWorkStages(target.stages) : false;
    }));
    if (storeHasNamed) {
      console.log('  этапов в журнале нет, но у замера в store уже есть именованные этапы - авто-other не пишу');
      return [];
    }
    const sec = Math.max(1, Math.round((Date.now() - startMs) / 1000));
    parsed = { stages: [{ name: 'other', sec }], problems: [] };
    console.log(`  этапы не отмечались и разбивки нет - пишу other ${Math.round((sec / 60) * 10) / 10} мин`);
  }
  const mode = Array.isArray(started.modes) ? started.modes : [];
  const note = source ? `из отчёта ${source}` : 'авто: этапы не отмечались';
  const records = stageRecords({ stages: parsed.stages, agent: started.agent, mode, note });
  for (const r of records) append(r);
  all.push(...records);
  console.log('  этапы записаны: ' + parsed.stages.map((s) => `${s.name} ${Math.round((s.sec / 60) * 10) / 10} мин`).join(' · '));
  return records;
}

/** CLI таймера: тот же порядок, что у scripts/agent-timer.mjs; args - аргументы без имени процесса. */
export async function main(cliArgs = process.argv.slice(2)) {
args = cliArgs;
const cmd = args[0];
if (cmd === 'start') {
  // Модель и бриф обязательны: без них метрика не отвечает на вопрос «кто и с какими инструкциями работал».
  const brief = get('brief');
  let briefLines = 0;
  let briefBytes = 0;
  let briefModes = [];
  if (brief && fs.existsSync(brief)) {
    const text = fs.readFileSync(brief, 'utf8');
    briefLines = text.split('\n').length;
    briefBytes = Buffer.byteLength(text, 'utf8');
    briefModes = declaredModes(text);
  }
  if (get('complexity') && complexityArg(get('complexity')) === null) {
    console.error('--complexity: нужно целое 1-5');
    process.exit(2);
  }
  const card = get('card');
  if (!card) {
    console.error('нужно --card');
    process.exit(2);
  }
  // Ревьюер не кодит (reviewer-readonly): агент с именем review* регистрируется только
  // ревьюером. Иначе reviewer-10 стартовал кодером на k3740 и правил срез - роль в имени
  // ничего механически не запрещала.
  const startAgent = get('agent') || '';
  const startRole = get('role') || 'coder';
  if (/^review/i.test(startAgent) && startRole !== 'reviewer') {
    console.error(`ревьюер ${startAgent} не кодит: нужен --role reviewer (получено ${startRole})`);
    process.exit(2);
  }
  const noted = cardEstimate(card);
  const complexity = complexityArg(get('complexity')) ?? noted?.complexity ?? null;
  if (complexity === null) {
    console.error('нужно --complexity <1-5> или поля complexity/estimateMinutes карточки на доске');
    process.exit(2);
  }
  // k5930: один замер на пару агент+карточка. Повторный start - ПРОДОЛЖЕНИЕ того же
  // замера: второй start-записи в журнале нет, в store открывается сегмент, оценка
  // и сложность дозаполняются. Новый старт пишется только если открытого нет.
  const previousAll = readAll();
  const previousJournal = analyzeTimerJournal(previousAll);
  const alreadyOpen = openStartsSorted(previousJournal)
    .filter((r) => r.agent === startAgent && r.card === card);
  if (alreadyOpen.length) {
    const first = alreadyOpen.find((r) => !previousAll.some((f) => f.kind === 'finish' && f.start_ts === r.ts)) ?? alreadyOpen[0];
    const estimate = Number(get('estimate') || 0) || noted?.min || null;
    if (estimate !== null) {
      append({
        kind: 'estimate', ts: now().toISOString(), agent: startAgent, card,
        model: get('model') || first.model || '', task_kind: get('kind') || '',
        min: estimate, complexity, note: 'продолжение открытого замера',
      });
    }
    applyJournalRecordForStart(first, { estimate, complexity });
    console.log(`старт: ${startRole} ${startAgent} на ${card} уже открыт (${first.ts}) - продолжение того же замера`);
  } else {
  const rec = {
    kind: 'start', ts: now().toISOString(), card, role: startRole,
    agent: startAgent, model: get('model') || '', brief: brief || '',
    brief_lines: briefLines, brief_bytes: briefBytes,
    estimate_min: Number(get('estimate') || 0) || noted?.min || null,
    complexity,
    task_kind: get('kind') || cardType(card),
    ...(briefModes.length ? { modes: briefModes } : {}),
    note: get('note') || '',
    branch: get('branch') || '',
    worktree: get('worktree') || '',
  };
  // k5887: store - источник правды, журнал - его рендер: сначала замер, потом строка.
  syncMeasurement(rec);
  append(rec);
  console.log(`старт: ${rec.role} ${rec.agent} на ${rec.card}`);
  if (rec.complexity !== null) {
    const input = calibrationInput();
    const calibration = calibrateCoefficients(input.records, { window: input.window });
    const prediction = predictFor(rec.complexity, {
      model: rec.model, kind: rec.task_kind, role: rec.role, lite: rec.lite ?? (rec.modes?.includes('lite') ? true : null),
    }, calibration);
    console.log(forecastLine(prediction));
  }
  }
} else if (cmd === 'stage') {
  const name = get('name');
  // #19 (k4645): --start открывает этап, завершение считает секунды по таймстемпам, а не по --sec.
  const isStart = args.includes('--start');
  const secRaw = get('sec');
  const secArg = Number(secRaw || 0);
  const reason = (get('reason') || '').trim();
  if (!STAGES.includes(name)) {
    console.error('неизвестный этап. допустимые: ' + STAGES.join(', '));
    process.exit(2);
  }
  if (isStart && secArg) {
    console.error('--start открывает этап: секунды не нужны, их посчитает завершение по таймстемпам');
    process.exit(2);
  }
  // k4650 (#22): отрицательные, нулевые и сверхсуточные секунды - отказ до записи: замер с sec <= 0 врёт.
  if (secRaw !== '') {
    const secCheck = validateStageSec(secRaw);
    if (!secCheck.ok) {
      console.error(secCheck.error);
      process.exit(2);
    }
  }
  // blocked без причины бесполезен: метрика не ответит, ЧТО блокировало и сколько.
  if (name === 'blocked') {
    if (!reason) {
      console.error('для этапа blocked нужна причина: --reason <категория>. допустимые: ' + blockedReasonsHelp());
      process.exit(2);
    }
    if (!isValidBlockedReason(reason)) {
      console.error(`неизвестная причина блокировки «${reason}». допустимые: ` + blockedReasonsHelp());
      process.exit(2);
    }
  } else if (reason) {
    console.error(`--reason имеет смысл только для этапа blocked (получено: ${name} / ${reason})`);
    process.exit(2);
  }
  const mode = (get('mode') || '').split(',').map((m) => m.trim()).filter(Boolean);
  const stageAgent = get('agent') || '';
  // k5219: режим сверяется с брифом ДО записи - append-only журнал потом не исправить (k4971).
  const unknownModes = mode.filter((m) => !STAGE_MODE_TOKENS.has(m));
  if (unknownModes.length) {
    console.error(`--mode: неизвестный режим ${unknownModes.join(', ')}. допустимые: ${[...STAGE_MODE_TOKENS].join(', ')}`);
    process.exit(2);
  }
  const modeSource = briefModeSource(stageAgent);
  if (mode.length && modeSource.modes.length) {
    const foreign = mode.filter((m) => !modeSource.modes.includes(m));
    if (foreign.length) {
      console.error(`этап «${name}»: режим ${foreign.join(', ')} не из брифа${modeSource.source ? ' ' + modeSource.source : ''} - из брифа: ${modeSource.modes.join(', ')}`);
      process.exit(2);
    }
  }
  if (!isStart && !mode.length && name !== 'blocked' && modeSource.modes.length) {
    console.error(`этап «${name}» без --mode, а бриф${modeSource.source ? ' ' + modeSource.source : ''} объявил режимы среза (${modeSource.modes.join(', ')}): без режима итерацию не закрыть.`);
    console.error(`  повтори: node scripts/agent-timer.mjs stage --agent ${stageAgent} --name ${name} --mode ${modeSource.modes.join(',')} --sec ${secArg}`);
    process.exit(2);
  }
  if (!modeSource.briefFound && !modeSource.modes.length && stageAgent && name !== 'blocked') {
    console.warn(`  бриф tmp/brief-${stageAgent}.md не найден: режим этапа не с чем сверить - записываю как есть`);
  }
  if (isStart) {
    const rec = { kind: 'stage-start', ts: now().toISOString(), agent: stageAgent, name, ...(mode.length ? { mode } : {}) };
    if (name === 'blocked') rec.reason = reason;
    if (get('note')) rec.note = get('note');
    const prev = openStageStart(readAll(), stageAgent, name);
    append(rec);
    touchMyLeases(stageAgent);
    console.log(`этап ${name}: старт ${rec.ts}${prev ? ' (предыдущий незакрытый старт перекрыт)' : ''} - заверши этап без --sec`);
  } else {
    const open = openStageStart(readAll(), stageAgent, name);
    if (!open && !secArg) {
      console.error('нужно --sec <секунды> или --start: без таймстемпов секунды брать не откуда');
      process.exit(2);
    }
    const sec = open ? Math.max(1, Math.round((Date.now() - Date.parse(open.ts)) / 1000)) : secArg;
    if (open && secArg) console.log(`  --sec ${secArg} игнорирован: этап открыт --start ${open.ts}, секунды из таймстемпов`);
    const rec = { kind: 'stage', ts: now().toISOString(), agent: stageAgent, name, sec, note: get('note') || '', ...(mode.length ? { mode } : {}), ...(open ? { start_ts: open.ts } : {}) };
    if (name === 'blocked') rec.reason = reason;
    append(rec);
    // k5933: этап сразу попадает в открытый замер store - имя этапа видно и в hooks-потоке,
    // не дожидаясь finish (старый поток finish перенесёт только то, что не попало раньше).
    withStore((store) => {
      const target = store.measurements.activeFor?.(stageAgent);
      if (!target || typeof store.measurements.appendStage !== 'function') return null;
      return store.measurements.appendStage(target.id, {
        name, sec, ts: rec.ts,
        ...(reason ? { reason } : {}),
        ...(mode.length ? { mode } : {}),
        ...(get('note') ? { summary: get('note') } : {}),
        ...(open ? { startedAt: open.ts } : {}),
      });
    });
    touchMyLeases(stageAgent);
    console.log(`этап ${name}: ${Math.round((sec / 60) * 10) / 10} мин${open ? ' (по таймстемпам)' : ''}${reason ? ' · причина ' + reason : ''}${get('note') ? ' — ' + get('note') : ''}`);
  }
} else if (cmd === 'estimate') {
  // Оценка до старта и сверка с фактом после: без этого «сколько займёт» остаётся ощущением.
  // k2099: прогноз по истории режимов вместо ручной оценки.
  if (args.includes('--from-history')) {
    const { estimateModes, readModeEntries } = await import('../process/mode-stats.mjs');
    const wanted = (get('modes') || '').split(',').map((m) => m.trim()).filter(Boolean);
    const est = estimateModes(readModeEntries(), wanted);
    console.log(`прогноз по истории: ${est.totalMedian} мин (p25-p75 ${est.p25}-${est.p75}, n=${est.n} карточек)`);
    console.log('  по режимам: ' + est.perMode.map((m) => `${m.mode} ${m.median} (n=${m.n})`).join(' · '));
    if (est.lowData.length) console.log(`  мало данных (<3): ${est.lowData.join(', ')}`);
    process.exit(0);
  }
  if (get('complexity') && complexityArg(get('complexity')) === null) {
    console.error('--complexity: нужно целое 1-5');
    process.exit(2);
  }
  const cardId = get('card');
  const noted = cardEstimate(cardId);
  const complexity = complexityArg(get('complexity')) ?? noted?.complexity ?? null;
  if (complexity === null) {
    console.error('нужна сложность: --complexity 1-5 или поля complexity/estimateMinutes карточки (--card <id>)');
    process.exit(2);
  }
  const explicitMin = Number(get('min') || 0) || noted?.min || null;
  const input = calibrationInput();
  const calibration = calibrateCoefficients(input.records, { window: input.window });
  const model = get('model') || '';
  const taskKind = get('kind') || (cardId ? cardType(cardId) : '');
  const prediction = predictFor(complexity, { model, kind: taskKind, role: get('role') || 'coder' }, calibration);
  const calibrated = prediction.minutes;
  const min = explicitMin ?? calibrated;
  if (!min) {
    console.error(`нет истории для C${complexity}: калибровать не из чего (нужно n≥5 валидных пар; ${prediction.source}). Укажи --min <минуты>`);
    process.exit(2);
  }
  append({ kind: 'estimate', ts: now().toISOString(), agent: get('agent') || '', card: cardId || '', model, task_kind: taskKind, min, complexity, note: get('note') || '' });
  console.log(`оценка ${min} мин (сложность C${complexity}) для ${get('agent') || 'агента'}`);
  console.log(forecastLine(prediction));
  if (explicitMin && calibrated !== null) {
    const diff = Math.round((explicitMin - calibrated) * 10) / 10;
    console.log(`  калибровка: C${complexity} · P50 ${calibrated} мин (n=${prediction.n}, ${prediction.source}); ручная оценка ${diff === 0 ? 'совпала' : (diff > 0 ? 'выше' : 'ниже') + ' на ' + Math.abs(diff) + ' мин'}`);
  } else if (calibrated !== null) {
    console.log(`  из факта: C${complexity} · P50 ${calibrated} мин · P80 ${prediction.p80} · [${prediction.p10};${prediction.p90}] (n=${prediction.n}, ${prediction.source}, окно ${calibration.window})`);
  }
  console.log('  в карточку (card_change): complexity=' + complexity + ', estimateMinutes=' + min);
} else if (cmd === 'heartbeat') {
  const hbAgent = get('agent');
  if (!hbAgent) {
    console.error('нужно --agent <имя>');
    process.exit(2);
  }
  append({ kind: 'heartbeat', ts: now().toISOString(), agent: hbAgent });
  touchMyLeases(hbAgent);
  console.log('heartbeat ' + hbAgent + ' в ' + now().toISOString());
} else if (cmd === 'provider-error') {
  // k4657: сбой провайдера - событие журнала, а не закрытие замера и не красная проблема guard.
  const peAgent = get('agent');
  if (!peAgent) {
    console.error('нужно --agent <имя>');
    process.exit(2);
  }
  const attempt = Number(get('attempt') || 1);
  if (!Number.isInteger(attempt) || attempt < 1) {
    console.error('--attempt: целое >= 1 (номер упавшей попытки)');
    process.exit(2);
  }
  const type = get('type');
  const status = get('status');
  const errorText = get('error');
  if (type && !PROVIDER_ERROR_TYPES.includes(type)) {
    console.error(`--type: одно из ${PROVIDER_ERROR_TYPES.join('|')}`);
    process.exit(2);
  }
  if (!type && !status && !errorText) {
    console.error('нужно --status <код>, --error "<текст>" или --type <' + PROVIDER_ERROR_TYPES.join('|') + '>');
    process.exit(2);
  }
  const err = status || errorText ? { ...(status ? { status } : {}), message: errorText || '' } : null;
  const failoverModels = args.includes('--failover-models') || failoverModelsEnabled(loadProcessConfig());
  const rec = providerErrorRecord({ agent: peAgent, card: get('card'), model: get('model'), err, type: type || null, attempt, failoverModels });
  append(rec);
  // k5935: сбой провайдера обновляет доступность модели пула в store (если БД проекта есть).
  if (rec.model) {
    try {
      withStore((store) => {
        const detErr = { ...(err ?? {}) };
        if (rec.error_type === 'rate_limit' && detErr.status === undefined) detErr.status = 429;
        if (!detErr.message && errorText) detErr.message = errorText;
        recordProviderFailure({
          store, model: rec.model, error: detErr, now: new Date(rec.ts), source: 'auto',
          evidence: { agent: peAgent, card: rec.card || null, attempt: rec.attempt, source: 'agent-timer' },
        });
      });
    } catch (error) {
      console.warn('  доступность модели не обновлена: ' + (error?.message ?? error));
    }
  }
  if (args.includes('--json')) {
    console.log(JSON.stringify(rec));
  } else {
    console.log(`сбой провайдера: ${rec.error_type} (попытка ${rec.attempt}/${rec.max_attempts}) → ${rec.action}${rec.delay_sec != null ? ' через ' + rec.delay_sec + ' с' : ''}`);
    console.log('  ' + rec.message);
    console.log('  пинок агенту: ' + kickMessage({ card: rec.card, worktree: get('worktree'), errorType: rec.error_type }));
    console.log('  замер НЕ закрыт: событие в журнале, guard не краснеет');
  }
} else if (cmd === 'provider-recovered') {
  // k4657: всплеск сбоя закрыт движением - время восстановления уходит в метрику.
  const prAgent = get('agent');
  if (!prAgent) {
    console.error('нужно --agent <имя>');
    process.exit(2);
  }
  const pending = openProviderError(readAll(), prAgent);
  if (!pending) {
    console.log(`у ${prAgent} нет открытого сбоя провайдера - записывать нечего`);
    process.exit(0);
  }
  const rec = providerRecoveredRecord({ errorRecord: pending });
  append(rec);
  console.log(`восстановление: ${prAgent} после ${pending.error_type} через ${rec.recovery_min ?? '?'} мин`);
} else if (cmd === 'finish') {
  if (args.includes('--help')) {
    console.log('finish: закрыть замер. --agent <имя> | --card <k…> | --start-ts <ts> [--outcome PASS]');
    console.log('  #12: --stages-from <отчёт> пишет stage-записи из разбивки до закрытия;');
    console.log('       без флага читается tmp/report-<card>.md, иначе один этап other на весь замер.');
    process.exit(0);
  }
  const all = readAll();
  const agent = get('agent');
  const card = get('card');
  const startTs = get('start-ts');
  const journal = analyzeTimerJournal(all);
  const openStarts = openStartsSorted(journal);
  const alreadyClosed = (st) => all.find((r) => r.kind === 'finish' && r.start_ts === st.ts);
  const reportAlready = (st, already) => {
    console.log(`${st.card} ${st.role}: замер уже закрыт (finish ${already.ts}) - повторный finish пропущен`);
    process.exit(0);
  };
  let started = null;
  if (startTs) {
    const start = all.find((r) => r.kind === 'start' && r.ts === startTs);
    if (!start) {
      console.error(`не найден старт с ts ${startTs}`);
      process.exit(2);
    }
    if (card && start.card !== card) {
      console.error(`старт ${startTs} относится к карточке ${start.card}, а не ${card}`);
      process.exit(2);
    }
    if (agent && start.agent !== agent) {
      console.error(`старт ${startTs} принадлежит агенту ${start.agent || '(без агента)'}, а не ${agent}`);
      process.exit(2);
    }
    const already = alreadyClosed(start);
    if (already) reportAlready(start, already);
    if (!openStarts.some((r) => r.ts === start.ts)) {
      console.error(`старт ${startTs} не открыт (закрыт или не найден в открытых)`);
      process.exit(2);
    }
    started = start;
  } else if (card) {
    const candidates = openStarts.filter((r) => r.card === card && (!agent || r.agent === agent));
    if (candidates.length) {
      started = candidates[candidates.length - 1];
    } else {
      const anyStart = all.filter((r) => r.kind === 'start' && r.card === card && (!agent || r.agent === agent)).at(-1);
      const already = anyStart ? alreadyClosed(anyStart) : null;
      if (anyStart && already) reportAlready(anyStart, already);
      console.error(`не найден открытый старт по карточке ${card}${agent ? ' для ' + agent : ''}`);
      process.exit(2);
    }
  } else {
    const candidates = openStarts.filter((r) => !agent || r.agent === agent);
    if (candidates.length) {
      started = candidates[candidates.length - 1];
    } else {
      const anyStart = all.filter((r) => r.kind === 'start' && (!agent || r.agent === agent)).at(-1);
      if (!anyStart) {
        console.error('не найден старт (--agent?)');
        process.exit(2);
      }
      const already = alreadyClosed(anyStart);
      if (already) reportAlready(anyStart, already);
      console.error('не найден открытый старт (--agent?)');
      process.exit(2);
    }
  }
  // k4612 (#12): этапы до закрытия - finish не отдаёт замер без stage-записей.
  ensureStages(all, started);
  const orphanSet = new Set(journal.orphanedStarts);
  const isOrphan = orphanSet.has(started);
  const rec = buildFinishRecord(all, started, {
    outcome: get('outcome') || '',
    closedBy: isOrphan ? 'orphan' : 'agent',
  });
  // k5929: тот же прогноз, что у guard/брифа/тика: работа vs ожидание и overrun
  // (работа > P80 или вне [P10;P90]) помечаются в finish-записи.
  const finishInput = calibrationInput(all);
  const finishCalibration = calibrateCoefficients(finishInput.records, { window: finishInput.window });
  const pair = estimatePairs([...all, rec]).find((p) => p.card === rec.card && p.role === rec.role && p.ts === rec.ts) ?? null;
  if (pair) {
    rec.work_fact_min = pair.unit !== null || pair.basis === 'clean' ? pair.fact : null;
    rec.wait_fact_min = pair.waitMin;
    if (pair.complexity !== null) {
      const prediction = predictFor(pair.complexity, {
        model: rec.model, kind: rec.task_kind, role: rec.role, lite: rec.lite ?? (rec.modes?.includes('lite') ? true : null),
      }, finishCalibration);
      if (prediction.minutes !== null) {
        rec.forecast_p50 = prediction.minutes;
        rec.forecast_p80 = prediction.p80;
        rec.forecast_p10 = prediction.p10;
        rec.forecast_p90 = prediction.p90;
        const reasons = [];
        if (pair.unit !== null && prediction.p80 != null && pair.fact > prediction.p80) reasons.push('>P80');
        if (pair.unit !== null && prediction.p10 != null && pair.fact < prediction.p10) reasons.push('<P10');
        if (pair.unit !== null && prediction.p90 != null && pair.fact > prediction.p90) reasons.push('>P90');
        rec.overrun = reasons.length > 0;
        rec.overrun_reasons = reasons;
      } else {
        rec.overrun = null;
      }
    }
  }
  // k5930: finish агента - ПАУЗА, а не закрытие замера (замер закрывается по Done).
  // Осиротевший старт - дубль журнала: его закрытие не трогает текущий замер.
  if (!isOrphan) rec.paused = true;

  // k5887: store - источник правды, журнал - его рендер: сначала замер, потом строка.
  if (!isOrphan) syncMeasurement(rec);
  append(rec);
  if (!rec.stage_count) {
    console.log('  WARNING: этапы не сняты (stage_min пуст) — iteration-close потребует stage-записи; добери задним числом из отчёта');
  }
  const parts = Object.entries(rec.stage_min)
    .map(([k, v]) => `${k} ${v} мин`)
    .join(' · ');
  const estimateText = rec.estimate_min === null ? '' : ` | оценка ${rec.estimate_min} → факт ${rec.total_min} (${rec.delta_min >= 0 ? '+' : ''}${rec.delta_min})`;
  const workText = pair ? ` | работа ${pair.unit !== null || pair.basis === 'clean' ? pair.fact : 'не разделена (' + pair.basis + ')'} · ожидание ${pair.waitMin}` : '';
  const overrunText = rec.overrun === true
    ? ` | overrun: ${rec.overrun_reasons.join(',')} (P50 ${rec.forecast_p50} / P80 ${rec.forecast_p80} / [${rec.forecast_p10};${rec.forecast_p90}])`
    : (rec.overrun === false ? ' | overrun: нет (внутри P80 и интервала)' : '');
  console.log(`${rec.card} ${rec.role}: всего ${rec.total_min} мин (разгон ${rec.start_lag_min ?? '~'})${parts ? ' | ' + parts : ''}${workText}${estimateText}${overrunText}${rec.branch ? ' | ветка ' + rec.branch : ''}${rec.worktree ? ' | worktree ' + rec.worktree : ''}${rec.empty ? ' | пустой замер: в калибровку не войдёт' : ''}`);

} else if (cmd === 'import') {
  // k5887: штатный идемпотентный перенос хвоста журнала в store. Рантайм файл не читает:
  // калибровка и замеры живут в store.measurements, а эта команда - путь миграции.
  const file = get('file') ? path.resolve(get('file')) : RAW;
  if (!fs.existsSync(file)) {
    console.error('журнала нет: ' + file);
    process.exit(2);
  }
  const result = withStore((store) => syncJournalTail(store, readAll(file)));
  if (!result) {
    console.error('store недоступен: импортировать некуда (' + resolveDbPath() + ')');
    process.exit(2);
  }
  console.log(`импорт ${file}: finish-записей ${result.finishes} · создано замеров ${result.created} · закрыто ${result.closed} · пауз ${result.paused} · пропущено ${result.skipped}`);
} else if (cmd === 'collapse') {
  // k5930: дубли открытых замеров сводятся штатно, без прямого SQL: один замер на пару
  // карточка+агент, из остальных сливаются оценка/сложность/этапы/сегменты,
  // лишние закрываются с collapsed_into (калибровка их не считает).
  const dryRun = args.includes('--dry-run');
  const card = get('card') || null;
  const result = withStore((store) => store.measurements.collapseOpenDuplicates({ dryRun, cardId: card }));
  if (!result) {
    console.error('store недоступен: дубли не свести');
    process.exit(2);
  }
  for (const group of result.groups) {
    console.log(`${dryRun ? 'свёл бы' : 'сведено'}: ${group.cardId} ${group.agent} - оставить ${group.keepId}, ${dryRun ? 'закрыл бы' : 'закрыто'} ${group.mergedIds.join(', ')} (сегментов ${group.segments}, оценка ${group.estimateMin ?? '—'}, C${group.complexity ?? '~'}, модель ${group.model ?? '—'})`);
  }
  console.log(`пар с дублями: ${result.merged} · ${dryRun ? 'закрыл бы' : 'закрыто'} строк: ${result.closed}`);

} else if (cmd === 'report') {
  const all = readAll();
  const reportInput = calibrationInput(all);
  const calibrationSource = reportInput.records;
  // Одна строка на карточку и роль: повторный finish не удваивает счёт в отчёте.
  const finishesByCard = new Map();
  for (const r of all) {
    if (r.kind === 'finish') finishesByCard.set((r.card || r.ts) + '|' + (r.role || ''), r);
  }
  const rows = [...finishesByCard.values()];
  const cardFilter = get('card');
  const shown = (cardFilter ? rows.filter((r) => r.card === cardFilter) : rows).slice(-Number(get('last') || 20));
  if (!shown.length) {
    console.log('замеров пока нет');
    process.exit(0);
  }
  const med = (xs) => {
    const v = xs.filter((x) => typeof x === 'number').sort((a, b) => a - b);
    if (!v.length) return null;
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : Math.round(((v[m - 1] + v[m]) / 2) * 10) / 10;
  };

  console.log('по этапам (все замеры):');
  // этапы агрегируем по событиям stage, а не только по finish: так данные не теряются,
  // если замер дописывали позже или карточка ещё в работе
  const stageEvents = all.filter((r) => r.kind === 'stage');
  const agentCard = Object.fromEntries(
    all.filter((r) => r.kind === 'start').map((r) => [r.agent, r.card]),
  );
  const relevantStages = cardFilter
    ? stageEvents.filter((r) => agentCard[r.agent] === cardFilter)
    : stageEvents;
  const totals = {};
  for (const r of relevantStages) (totals[r.name] ||= []).push(Math.round(((r.sec || 0) / 60) * 10) / 10);
  const grand = Object.values(totals).flat().reduce((a, b) => a + b, 0);
  for (const name of STAGES) {
    const xs = totals[name] || [];
    if (!xs.length) continue;
    const sum = xs.reduce((a, b) => a + b, 0);
    const share = grand ? Math.round((sum / grand) * 100) : 0;
    console.log(`  ${name.padEnd(11)} n=${xs.length} · сумма ${Math.round(sum)} мин · медиана ${med(xs)} мин · доля ${share}%`);
  }
  if (!grand) console.log('  (этапы агенты ещё не отмечали — см. бриф: каждый этап через agent-timer stage)');
  console.log('\nпо ролям:');
  const byRole = {};
  for (const r of shown) (byRole[r.role] ||= []).push(r);
  for (const [role, list] of Object.entries(byRole)) {
    console.log(`  ${role}: n=${list.length} · разгон ${med(list.map((r) => r.start_lag_min))} · всего ${med(list.map((r) => r.total_min))}`);
  }
  console.log('\nпо моделям:');
  const byModel = {};
  for (const r of shown) (byModel[r.model || 'не указана'] ||= []).push(r);
  for (const [model, list] of Object.entries(byModel)) {
    console.log(`  ${model}: n=${list.length} · всего ${med(list.map((r) => r.total_min))} мин`);
  }
  const pairs = estimatePairs(calibrationSource)
    .filter((p) => !cardFilter || p.card === cardFilter)
    .slice(-Number(get('last') || 20));
  if (pairs.length) {
    const abs = pairs.map((p) => Math.abs(p.errorMin));
    const within = pairs.filter((p) => p.within30).length;
    console.log(`\nоценка: n=${pairs.length} · медиана |ошибки| ${med(abs)} мин · в пределах ±30% ${within}/${pairs.length} (${Math.round((within / pairs.length) * 100)}%) · дедуп: последний finish на карточку`);
    console.log('  карточка   C   оценка   факт   ошибка       %');
    for (const p of pairs) {
      const mark = p.within30 ? ' ✓' : '';
      const sign = (n) => (n > 0 ? '+' : '') + n;
      console.log(`  ${String(p.card).padEnd(9)} ${(p.complexity === null ? ' ~' : 'C' + p.complexity).padEnd(3)} ${String(p.estimate).padStart(7)} ${String(p.fact).padStart(6)} ${sign(p.errorMin).padStart(7)} ${sign(p.errorPct).padStart(6)}%${mark}`);
    }
  }
  const calibration = calibrateCoefficients(calibrationSource, { window: Number(get('last') || 0) || reportInput.window });
  if (calibration.n) {
    console.log(`\nкалибровка (окно ${calibration.window} пар с C, период: ${calibration.period}, k = медиана факта/C с усадкой, исключено пустых: ${calibration.excludedEmpty}):`);
    for (const g of calibration.groups) {
      console.log(`  ${g.key}: k=${g.k} (сырой ${g.kRaw}) · n=${g.n} · доверие: ${g.trust}`);
    }
    for (const level of [1, 2, 3, 4, 5]) {
      const l = calibration.levels[level];
      console.log(`  C${level}: ${l.coefficient ?? 'нет данных'} мин/ед · n=${l.n} (${l.source})`);
    }
    console.log('  оценка = C × коэффициент; константа 3.7 не используется');
  }
  // k4657: сбои провайдера - из журнала событий, а не из памяти: типы, модели, время восстановления.
  const providerRecords = cardFilter
    ? all.filter((r) => (r.kind === 'provider-error' || r.kind === 'provider-recovered') && (!r.card || r.card === cardFilter))
    : all;
  const provider = summarizeProviderEvents(providerRecords);
  if (provider.total) {
    const fmtMap = (m) => Object.entries(m).map(([k, v]) => `${k} ${v}`).join(' · ');
    console.log(`\nсбои провайдера: n=${provider.total} · по типам ${fmtMap(provider.byType)} · по моделям ${fmtMap(provider.byModel)}`);
    console.log(`  решения: ${fmtMap(provider.byAction)} · восстановлено ${provider.recovered}, среднее ${provider.avgRecoveryMin ?? '?'} мин · без восстановления ${provider.unrecovered}`);
  }
} else if (cmd === 'diagnose') {
  // Почему замер «висит»: guard видит факт (>15 мин без движения), а решение принимает оркестратор.
  // Здесь — факты для решения по каждому открытому старту; ничего не закрывает и не решает сам.
  const only = get('agent');
  const all = readAll();
  const journal = analyzeTimerJournal(all);
  const orphanSet = new Set(journal.orphanedStarts);
  const open = openStartsSorted(journal).filter((st) => st.agent && (!only || st.agent === only));
  if (!open.length) {
    console.log('активных замеров нет — диагностировать нечего');
  }
  for (const st of open) {
    const startMs = Date.parse(st.ts);
    const nextStartMs = all
      .filter((r) => r.kind === 'start' && r.agent === st.agent && Date.parse(r.ts) > startMs)
      .map((r) => Date.parse(r.ts))
      .sort((a, b) => a - b)[0] ?? Infinity;
    const list = all
      .filter((r) => r.agent === st.agent
        && (r.kind === 'stage' || r.kind === 'heartbeat')
        && Date.parse(r.ts) >= startMs && Date.parse(r.ts) < nextStartMs)
      .sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
    if (orphanSet.has(st)) {
      console.log(`\n${st.agent} · карточка ${st.card} · ОСИРОТЕВШИЙ СТАРТ (перекрыт более поздним стартом, коммит не блокирует)`);
      console.log(`  закрыть: node scripts/agent-timer.mjs finish --start-ts ${st.ts} --outcome FAIL`);
      continue;
    }
    const last = list.length ? list[list.length - 1] : st;
    const idle = Math.round((Date.now() - new Date(last.ts).getTime()) / 60000);
    const stages = list.filter((r) => r.kind === 'stage').map((r) => r.name);
    console.log(`\n${st.agent} · карточка ${st.card} · модель ${st.model || '—'}`);
    console.log(`  идёт ${Math.round((Date.now() - startMs) / 60000)} мин, без движения ${idle} мин`);
    const pause = idleSince(last.ts, new Date().toISOString(), DEFAULT_IDLE_MIN);
    if (pause.paused) console.log(`  ПАУЗА ${pause.idleMin} мин: нет шагов дольше ${DEFAULT_IDLE_MIN} мин — замер не должен расти (heartbeat или finish)`);
    console.log(`  оценка при старте: ${st.estimate_min || '—'} мин · этапов записано: ${stages.length}${stages.length ? ' (' + stages.join(', ') + ')' : ''}`);
    const bottleneck = stages.length === 0
      ? 'не записано НИ ОДНОГО этапа — либо работает без отчётов, либо не начал'
      : `последний этап «${stages[stages.length - 1]}»`;
    console.log(`  узкое место: ${bottleneck}`);
    if (idle > 15) {
      console.log('  вердикт: превышен порог 15 мин. Варианты:');
      console.log('    1) агент молча работает длинным прогоном (e2e/coverage) — пингни за промежуточным отчётом');
      console.log('    2) ждёт апрува (flow approve) — проверь node scripts/flow.mjs status ' + st.card);
      console.log(`    3) умер — закрой замер: node scripts/agent-timer.mjs finish --start-ts ${st.ts} --outcome FAIL`);
    }
  }
} else {
  console.log('использование: start | stage | finish --agent <имя> | finish --card <k…> | finish --start-ts <ts> | import [--file <журнал>] | collapse | report | diagnose');
  console.log('provider-error --agent <имя> [--card k…] [--model m] [--status 429|--error "текст"] [--attempt N] [--failover-models] · provider-recovered --agent <имя>');
  console.log('этапы: ' + STAGES.join(', '));
  console.log('blocked: stage --name blocked --reason <категория> --sec <секунды> --note "<что именно>"');
  console.log('категории блокировки: ' + BLOCKED_REASONS.join(', '));
}
}

if (isCliEntry(import.meta.url)) await main();
