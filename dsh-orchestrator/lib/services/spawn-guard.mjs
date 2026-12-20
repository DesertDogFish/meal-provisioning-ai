// k5807: spawn-guard переехал в пакет; scripts/spawn-guard.mjs - тонкий реэкспорт.
// Пинок перед запуском сабагента: не даёт стартовать, если нарушен круг улучшения
// или в брифе нет гипотезы цикла и правил.
//
//   node scripts/spawn-guard.mjs --agent coder-x --card k1651 --brief tmp/brief-coder-x.md
//
// Проверяет:
//   1. карточка есть в доске и самодостаточна: полное описание в note (≥160 символов с
//      целью/декомпозицией/критерием) или ссылка на файл задачи (правило владельца 19.12:
//      файл задачи нужен только для архива/когда он реально указан в note);
//   2. в доске не больше пула карточек In Progress (2 кодера);
//   3. журналы метрик/ретро свежее последнего коммита кода (круг улучшения пройден);
//   4. бриф содержит обязательные блоки: «Правила:», «Проверки:», «Не коммить».
//   6. k5678: при отказе «модель занята сверх объявленного» разбирает занявшие замеры
//      (живые/мёртвые) и печатает finish --start-ts для мёртвых; --auto-close-dead закрывает их сам.
//
// Код выхода 1 = запускать нельзя.

import fs from 'node:fs';
import { execFileSync, execSync } from 'node:child_process';
import { boardPath, unchanged, warnPanelWriter, withBoard } from '../guard/lib/board.mjs';
import { readBoardSourceSafe } from '../guard/lib/board-source.mjs';
import { parsePool, poolImageModels, poolLine, poolModelLoad } from '../guard/lib/coder-pool.mjs';
import { loadProcessConfig, poolConfig, workerSettingsConfig } from '../session-settings.mjs';
import { freshnessProblems } from '../process/iteration-freshness.mjs';
import { readJournalTexts } from './iteration-journal.mjs'; 
import { DEFAULT_REVIEW_WIP_LIMIT, pickReviewHint, reviewSettingsOf } from '../guard/lib/review-first.mjs'; 
import { loadProcessBudget, processSettings } from '../guard/lib/process-budget.mjs';
import { cardCategory, categorySource, ciRepairContext, isCiGateRepairCard, isProcessCard, isUiCard, processWipIssue } from '../guard/lib/process-card.mjs';
import { ciReserveConfig, poolOverflow } from '../guard/lib/ci-reserve.mjs'; 
import { ciRedDecision } from '../process/ci-red.mjs';
import { readCiStatus } from '../process/ci-status.mjs'; 
import { LOCAL_QUEUE_FILE, readLocalQueue } from '../guard/lib/local-queue.mjs';
import { findOwnerApproval } from '../process/owner-approval.mjs';
import {
  CALIBRATION_WARN_FACTOR, DEFAULT_WINDOW, calibrateCoefficients, calibrationWindowOf, parseCardEstimate, predictFor,
} from '../guard/lib/estimate-calibration.mjs';
import { calibrationRecordsFromStore } from '../estimate.mjs';
import { closedStageCoverage } from '../process/stage-health.mjs';
import { countOpenFlakes, isFlakeFixCard } from '../guard/lib/flakes-counter.mjs';
import path from 'node:path';
import { findLiveLease, leaseFileIn, readLeases, releaseIfIdle } from '../worktree-lease.mjs';
import { readMetricsRawJournal } from '../guard/lib/metrics-raw.mjs';
import { scanCommits } from '../guard/lib/git-scan.mjs';
import { reviewPolicy, reviewSettings } from '../guard/lib/review-policy.mjs';
import { liveTimers } from '../guard/rules/timer-journal.mjs'; 
import { checkTaskPaths } from '../process/task-paths.mjs';
import { liteScopeProblems, parseAllowedFiles, parseBriefSlice } from '../process/staged-scope.mjs';
import { CODER_CONTRACT_MARKER } from '../process/coder-brief.mjs';
import { openStore } from '../store/index.mjs';
import { resolveDbPath } from '../store/db.mjs';
import { soulRoleOf } from '../role-soul.mjs';
import { roleOfAgentName } from '../guard/lib/measurement-pauses.mjs';
import { loadInjectSource } from './inject-source.mjs';
import { isCliEntry } from '../cli-entry.mjs';
import { bundleArgs } from '../runtime-paths.mjs';

let argv = [];
const arg = (n, d = '') => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};

/**
 * Правило владельца 19.12: карточка самодостаточна - полное описание в note заменяет файл задачи.
 * Условие то же, что у guard (lib/guard/run.mjs): ≥160 символов и есть цель/декомпозиция/критерий.
 */
function selfContainedNote(note) {
  const text = String(note ?? '');
  return text.length >= 160 && /(Цель|Декомпозиция|Шаги|Что сделать|Критери)/.test(text);
}

/** CLI spawn-guard: тот же порядок проверок, что у scripts/spawn-guard.mjs; argv - аргументы без имени процесса. */
export function main(cliArgs = process.argv.slice(2)) {
argv = cliArgs;

/**
 * k4400: проверки минимального lite-брифа - состав, объём, не-UI.
 * Бриф собирает brief.mjs --lite; здесь проверяется, что агент получил ровно минимум.
 */
function liteBriefProblems(brief, cfg = {}, { card = '' } = {}) {
  const problems = [];
  if (!brief.startsWith('сгенерировано brief.mjs')) problems.push('lite-бриф без маркера «сгенерировано brief.mjs» первой строкой');
  for (const [re, msg] of [
    [/^## Задание$/m, 'в lite-брифе нет блока ## Задание'],
    [/^## Правила кодинга$/m, 'в lite-брифе нет блока ## Правила кодинга'],
    [/Ничего не коммить/i, 'в lite-брифе нет строки «Ничего не коммить» (обвязка - оркестратор)'],
  ]) if (!re.test(brief)) problems.push(msg);
  if (/skills\//.test(brief)) problems.push('lite-бриф ссылается на skills/ - минимальный бриф без ссылок на доки');
  if (card) {
    const exact = new RegExp('\\b' + card.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b');
    if (exact.test(brief)) problems.push(`lite-бриф называет карточку ${card} - агент не должен знать про карточку`);
  } else if (/\bk\d{3,}\b/.test(brief)) problems.push('lite-бриф называет карточку k… - агент не должен знать про карточку');
  if (/Гипотеза цикла/.test(brief)) problems.push('lite-бриф несёт гипотезу цикла');
  const slice = parseBriefSlice(brief);
  if (slice.declared === null) {
    problems.push('в lite-брифе нет строки «Файлы среза: N · строк: M»');
    return problems;
  }
  const { declared, linesText, files: list } = slice;
  if (list.length !== declared) problems.push(`объявлено файлов ${declared}, а в списке ${list.length}`);
  const maxFiles = Number(cfg.maxFiles ?? 3);
  if (declared > maxFiles) problems.push(`файлов ${declared} > liteWork.maxFiles ${maxFiles}`);
  const maxLines = Number(cfg.maxLines ?? 40);
  if (linesText === 'не указано') problems.push('объём не измерен: «строк: не указано» - пересобери бриф с --lines');
  else if (!Number.isFinite(Number(linesText))) problems.push('строк: не число');
  else if (Number(linesText) > maxLines) problems.push(`строк ${Number(linesText)} > liteWork.maxLines ${maxLines}`);
  if (cfg.nonUiOnly !== false) {
    const uiExt = /\.(tsx|jsx|css|scss|sass|less|html|vue|svelte)$/i;
    const uiPath = /(^|[\\/])(src[\\/](components|pages|styles)|provisions)([\\/]|$)/i;
    const ui = list.filter((f) => uiExt.test(f) || uiPath.test(f));
    if (ui.length) problems.push(`lite только для не-UI, а в срезе UI: ${ui.join(', ')}`);
  }
  return problems;
}

/**
 * k5840: approve по карточке из журнала store (review_verdict) - tasks/reviews.jsonl
 * больше не читается. Store нет - approve не подтверждён (fail-closed, файл не открываем).
 */
function storeApproved(cardId) {
  const file = resolveDbPath({});
  if (!fs.existsSync(file)) return false;
  const store = openStore({ file });
  try { return store.reviews.approved(cardId); } finally { store.close(); }
}

/**
 * k5930: открытые замеры store по агентам (самый свежий на агента). Авто-замер спавна
 * живёт только в store - ручного agent-timer start больше нет, и гейт «замер до спавна»
 * обязан видеть его здесь, а не требовать вторую запись в журнале.
 */
function openStoreMeasurements() {
  const map = new Map();
  try {
    const file = resolveDbPath({});
    if (!fs.existsSync(file)) return map;
    const store = openStore({ file });
    try {
      for (const measurement of store.measurements.openAll()) {
        if (!measurement.agent) continue;
        const previous = map.get(measurement.agent);
        if (!previous || String(measurement.startTs) > String(previous.startTs)) map.set(measurement.agent, measurement);
      }
    } finally {
      store.close();
    }
  } catch { /* store недоступен - судим журналом */ }
  return map;
}

const agent = arg('agent');
const card = arg('card');
const briefFile = arg('brief');
// k4400: lite-поток - запуск без карточки по минимальному брифу (см. store → liteWork).
const lite = argv.includes('--lite');
const liteCfg = (() => {
  const raw = loadProcessConfig()?.liteWork;
  return raw && typeof raw === 'object' ? raw : null;
})();
const fails = [];
let processRepair = false;

const poolInfo = parsePool(poolConfig().text);
console.log('пул: ' + poolLine(poolInfo));
if (!poolInfo.declared) console.error('предупреждение: пул не объявлен (' + poolConfig().source + ') - дефолт ' + poolInfo.pool.size + ' кодера');
const guardSettings = processSettings(loadProcessBudget());
for (const p of poolInfo.problems) console.error('предупреждение: файл пула: ' + p);

// k5678: порог «мёртвого» замера - staleMin из process-budget.json: то же понятие «замер без
// движения», что у guard, и двух разных чисел для него быть не должно.
const DEAD_IDLE_MIN = guardSettings.staleMin;
// Предел возраста: старт, висящий много часов, - зомби даже со свежим этапом.
const DEAD_AGE_MIN = 240;

/** Строка замера для отказа: агент, модель, карточка, сколько идёт и сколько без движения. */
function measureLine(r) {
  const verdict = r.self
    ? 'этот запуск (не закрывается)'
    : r.dead
      ? 'МЁРТВЫЙ: ' + r.reasons.join('; ')
      : 'живой' + (r.hints.length ? ' (' + r.hints.join('; ') + ')' : '');
  return `${r.agent} · ${r.model} · ${r.card} · идёт ${r.runningMin} мин · без движения ${r.idleMin} мин · ${verdict}`;
}

/**
 * k5678: разбор замеров, занявших модель. busy у poolModelLoad считает только кодерские
 * замеры - здесь то же множество, чтобы «занята 3/2» сходилось со списком.
 * Мёртвый: без движения дольше DEAD_IDLE_MIN, карточка в Done или замер старше DEAD_AGE_MIN.
 * Свой замер мёртвым не бывает: карточка переедет в In Progress только после успешного старта.
 */
function busyMeasures({ model, started, lastMove, board, selfAgent, now = Date.now() }) {
  const cards = board?.cards || [];
  const doneColumn = board?.completedColumnId || '';
  const columnTitle = (id) => (board?.columns || []).find((c) => c.id === id)?.title || id || '?';
  const rows = [];
  for (const [name, st] of started) {
    if ((st.role || 'coder') !== 'coder') continue;
    if (String(st.model || '').trim() !== model) continue;
    const startMs = Date.parse(st.ts) || now;
    const movedMs = Date.parse(lastMove.get(name) || st.ts);
    const runningMin = Math.max(0, Math.round((now - startMs) / 60000));
    const idleMin = Number.isFinite(movedMs) ? Math.max(0, Math.round((now - movedMs) / 60000)) : runningMin;
    const cardRec = st.card ? cards.find((c) => c.id === st.card) : null;
    const self = name === selfAgent;
    const reasons = [];
    const hints = [];
    if (idleMin > DEAD_IDLE_MIN) reasons.push(`без движения ${idleMin} мин > ${DEAD_IDLE_MIN}`);
    if (cardRec && doneColumn && cardRec.columnId === doneColumn) reasons.push(`карточка ${st.card} в ${columnTitle(doneColumn)}`);
    if (runningMin > DEAD_AGE_MIN) reasons.push(`замер идёт ${runningMin} мин > ${DEAD_AGE_MIN}`);
    if (st.card && !cardRec) hints.push(`карточки ${st.card} нет в доске`);
    else if (cardRec && cardRec.columnId !== 'c2' && cardRec.columnId !== doneColumn) hints.push(`карточка ${st.card} в ${columnTitle(cardRec.columnId)}`);
    rows.push({ agent: name, card: st.card || '-', model: st.model || '-', startTs: st.ts, runningMin, idleMin, self, dead: !self && reasons.length > 0, reasons, hints });
  }
  rows.sort((a, b) => Number(a.self) - Number(b.self) || b.idleMin - a.idleMin);
  return { rows, live: rows.filter((r) => !r.dead), dead: rows.filter((r) => r.dead) };
}

/** Текст отказа: таблица замеров, счёт живых/мёртвых и готовая команда закрытия на каждого мёртвого. */
function busyRefusal({ model, busy, declared, agent, freeLine, breakdown }) {
  const lines = [
    `модель ${model} занята сверх объявленного: ${busy}/${declared} (агент ${agent}) — ${freeLine}`,
    `  замеры на модели (мёртвый: без движения > ${DEAD_IDLE_MIN} мин, старше ${DEAD_AGE_MIN} мин или карточка в Done):`,
    ...breakdown.rows.map((r) => '    ' + measureLine(r)),
    `  живых ${breakdown.live.length}, мёртвых ${breakdown.dead.length}`,
    ...breakdown.dead.map((r) => `  закрыть: node scripts/agent-timer.mjs finish --start-ts ${r.startTs} --outcome FAIL`),
  ];
  if (!breakdown.dead.length) lines.push('  все замеры живые: дождись окончания или подними пул с разрешения владельца');
  return lines.join('\n');
}

/**
 * k5678: --auto-close-dead - закрыть мёртвые замеры ТОЙ ЖЕ командой, что печатается в отказе,
 * а не своей записью в журнал: формат finish-записи остаётся у agent-timer (один писатель).
 */
function closeDeadMeasures(dead) {
  const closed = [];
  for (const r of dead) {
    const cmd = `node scripts/agent-timer.mjs finish --start-ts ${r.startTs} --outcome FAIL`;
    try {
      execFileSync(process.execPath, bundleArgs('services/agent-timer', ['finish', '--start-ts', r.startTs, '--outcome', 'FAIL']), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 });
      console.log(`  --auto-close-dead: закрыт ${r.agent} (${r.card}) · ${cmd}`);
      closed.push(r);
    } catch (e) {
      const why = String(e?.stderr || e?.message || e).trim().split('\n')[0];
      console.error(`  --auto-close-dead: не закрыт ${r.agent} (${r.card}): ${why} · вручную: ${cmd}`);
    }
  }
  return closed;
}

// 1) карточка: самодостаточное описание в note или ссылка на файл задачи
let board = null;
// k4400: lite без карточки стартует вне доски - её правила не применяются. k5809: с карточкой читаем.
if (!lite || card) {
  try {
    const parsed = readBoardSourceSafe();
    if (!parsed.board) throw new Error([parsed.storeError, ...parsed.problems].filter(Boolean).slice(0, 3).join('; '));
    board = parsed.board;
  } catch (e) {
    fails.push('доска не читается: ' + e.message);
  }
}
if (board) {
  const c = board.cards.find((x) => x.id === card);
  if (c) processRepair = isProcessCard(c);
  const repair = ciRepairContext(board.cards || [], { exceptId: card });
  const repairBypass = Boolean(c) && isCiGateRepairCard(c) && repair.repairOnly;
  const repairInWork = repair.ids.length ? repair.ids.join(', ') : 'продуктовых карточек в работе нет';
  // k3964: обход лимитов виден в выводе вместе с источником категории (явная разметка или legacy-эвристика).
  if (repairBypass) console.log(`обход лимитов: ${card} - починка CI/гейтов, категория: ${categorySource(c)}`);
  // P2: красный CI блокирует продуктовую карточку, но не починку контура и не ci-fix
  // (карточка бюджетных гейтов dep/lint/dup — категория ci-red: блокировать саму
  // починку красного гейта нельзя, кейс k3172 14.12.2026). Статус не от текущего
  // HEAD — мягкое решение (см. ci-red.mjs), причину видно в выводе ниже.
  const ciStatus = readCiStatus();
  let ciHeadSha = null;
  try { ciHeadSha = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim() || null; } catch { /* нет git — sha не сверяем */ }
  const ciFixCard = processRepair || (c ? cardCategory(c) === 'ci-red' : false);
  const ci = ciRedDecision({ status: ciStatus, processCard: ciFixCard, currentSha: ciHeadSha });
  if (ci.block) fails.push(ci.reason);
  else console.log('CI: ' + ci.reason);
  let localQueue = { active: false, reason: '', closedByCi: false };
  try {
    const qBranch = poolInfo.pool.branch || 'main';
    let qHeadSha = null;
    try { qHeadSha = execFileSync('git', ['rev-parse', '--verify', qBranch], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null; } catch { qHeadSha = null; }
    localQueue = readLocalQueue({ file: LOCAL_QUEUE_FILE, ciStatus, now: new Date(), headSha: qHeadSha });
  } catch { /* журнал локальной очереди недоступен — режим не активен */ }
  // P1-3: процессный долг не занимает весь пул — лимит по умолчанию 1.
  let workerSettings = null;
  try { workerSettings = JSON.parse(workerSettingsConfig().text ?? ''); } catch { /* нет настроек */ }
  const wipIssue = processWipIssue(board.cards || [], workerSettings, { exceptId: card });
  if (wipIssue && (processRepair || /process/i.test(String(arg('agent', ''))))) {
    if (repairBypass) {
      console.log(`процессный-WIP ${wipIssue.count} ≥ лимита ${wipIssue.limit} (${wipIssue.ids.join(', ')}): CI/гейт-карточка ${card}, лимит не применяется (в работе только починка CI/гейтов: ${repairInWork})`);
    } else {
      fails.push(`процессных карточек в работе ${wipIssue.count} ≥ лимита ${wipIssue.limit} (${wipIssue.ids.join(', ')}): сначала закрой контур или подними workers.processWipLimit в store (setting_change)`);
    }
  }
  const hasTaskFile = /tasks\/[A-Za-z0-9_.-]+\.md/.test(c?.note || '');
  if (!c) fails.push(`карточки ${card} нет в доске — сначала создай её (нет карточки = нет задачи)`);
  // Правило владельца 19.12: файл задачи нужен только если он указан; самодостаточная карточка
  // (полное описание в note) стартует без файла. Пустая/куцая note без ссылки — отказ.
  else if (!hasTaskFile && !selfContainedNote(c.note)) fails.push(`у карточки ${card} нет самодостаточного описания в note (≥160 символов с «Цель»/«Декомпозиция»/«Критерий») и нет ссылки на файл задачи tasks/<имя>.md`);
  // k5836: в лайт-потоке карточка самодостаточна (правило владельца 19.12) - задание берётся из note.
  else if (lite && c && !hasTaskFile) console.log(`предупреждение: карточка ${card} без tasks-файла - лайт-поток идёт по note карточки, сверка scope пропущена`);
  const cardEstimate = c ? parseCardEstimate(c) : null;
  if (c && !cardEstimate) {
    fails.push(`у карточки ${card} нет оценки (поля complexity и estimateMinutes) — заполни их card_change: без оценки нечего сверять с фактом и планировать слот`);
  } else if (cardEstimate && cardEstimate.complexity === 5) {
    fails.push(`карточка ${card} сложности C5 не запускается срезом: нужен спайк с таймбоксом и декомпозиция на дочерние C1–C4 (методика k5926)`);
  } else if (cardEstimate) {
    // k5929: двустороннее предупреждение по тому же расчёту, что guard/бриф/тик/панель.
    // Не блокирует старт, но сообщение идёт в вывод и в карточку.
    try {
      const file = resolveDbPath({});
      if (fs.existsSync(file)) {
        const store = openStore({ file });
        try {
          const calibration = calibrateCoefficients(calibrationRecordsFromStore(store), {
            window: calibrationWindowOf(store, DEFAULT_WINDOW),
          });
          const gap = closedStageCoverage(store, card);
          if (gap.missing > 0) {
            const stageWarning = `у закрытого замера ${card} нет именованных этапов (${gap.missing}/${gap.total}, только other/пусто) — новый замер обязан получить именованные этапы (hooks/stage_report), иначе work_unknown`;
            console.warn(`предупреждение этапов ${card}: ${stageWarning}`);
            try { store.cards.addComment({ cardId: c.id, author: 'spawn-guard', source: 'agent', text: 'Этапы замера: ' + stageWarning }); } catch { /* комментарий - не блокер */ }
          }
          const prediction = predictFor(cardEstimate.complexity, {
            model: c.currentModel || c.model || null,
            kind: c.type || null,
            role: /^review/i.test(agent) ? 'reviewer' : 'coder',
            lite: c.lite ?? (c.modes?.includes?.('lite') ? true : null),
          }, calibration);
          if (prediction.minutes !== null) {
            const factor = CALIBRATION_WARN_FACTOR;
            const interval = prediction.p10 != null && prediction.p90 != null ? `[${prediction.p10};${prediction.p90}]` : '[—]';
            const details = `P50 ${prediction.minutes} мин, P80 ${prediction.p80 ?? '—'} мин, ${interval} мин, доверие: ${prediction.trust}, n=${prediction.n}, группа: ${prediction.group ?? '—'}`;
            let warning = null;
            if (prediction.p80 != null && cardEstimate.min > factor * prediction.p80) {
              warning = `оценка ${cardEstimate.min} мин > ${factor}× P80 — завышено (${details}); пересмотри оценку/декомпозицию или объясни в карточке`;
            } else if (prediction.p10 != null && cardEstimate.min < prediction.p10 / factor) {
              warning = `оценка ${cardEstimate.min} мин < P10/${factor} — занижено (${details}); пересмотри оценку/декомпозицию или объясни в карточке`;
            }
            if (warning) {
              console.warn(`предупреждение калибровки ${card}: ${warning}`);
              try { store.cards.addComment({ cardId: c.id, author: 'spawn-guard', source: 'agent', text: 'Калибровка: ' + warning }); } catch { /* комментарий - не блокер */ }
            }
          }
        } finally {
          store.close();
        }
      }
    } catch { /* калибровка недоступна - старт не блокируем */ }
  }
  try {
    const openFlakes = countOpenFlakes(JSON.parse(fs.readFileSync('e2e/flakes.json', 'utf8')));
    if (openFlakes > guardSettings.flakesMax && c && !isFlakeFixCard(c)) {
      if (repairBypass) {
        console.log(`открытых флейков ${openFlakes} (>${guardSettings.flakesMax}): CI/гейт-карточка ${card}, флейк-гейт не применяется (в работе только починка CI/гейтов: ${repairInWork})`);
      } else {
        fails.push(`открытых флейков ${openFlakes} (>${guardSettings.flakesMax}): новая работа заблокирована, кроме починки флейков (карточка ${card} не про флейки)`);
      }
    }
  } catch { /* e2e/flakes.json недоступен — не блокируем */ }
  if (c) {
    const reviewCol = (board.columns || []).find((col) => /review/i.test(col.title || ''));
    const inReview = c.columnId === (reviewCol ? reviewCol.id : 'c3');
    if (inReview && !/^review/i.test(agent)) {
      let approved = false;
      try {
        approved = storeApproved(card);
      } catch (e) {
        fails.push('вердикты ревью не читаются из store (' + resolveDbPath({}) + '): ' + (e?.message ?? e));
      }
      if (!approved) {
        // Одна политика ревью (lib/review-policy.mjs): мелкий не-UI фикс без approve не блокирует,
        // но только когда объём среза измерен - без чисел освобождать нечего.
        // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- cmd собирает scanCommits (lib/git-scan.mjs) из литеральных git-команд и id карточки из доски (kNNNN)
        const scan = scanCommits((cmd) => execSync(cmd, { encoding: 'utf8' }), card);
        let changedFiles = [];
        // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- card - id карточки kNNNN
        try { changedFiles = execSync(`git log --name-only --format= --grep=${card} -- .`, { encoding: 'utf8' }).split('\n').map((s) => s.trim()).filter(Boolean); } catch { /* нет git */ }
        const policy = reviewPolicy({ card: c, changedLines: scan.commits ? scan.lines : null, files: changedFiles, settings: reviewSettings() });
        if (scan.commits && !policy.required) console.log(`ревью не обязательно по политике: ${policy.lines} строк < ${policy.minLines}, не UI/гейт - старт без approve разрешён`);
        else fails.push(`карточка ${card} в Review без approve-ревью - кодер не стартует: node scripts/review-record.mjs --card ${card} --reviewer <кто> --verdict approve --commit <sha>` + (policy.reasons.length ? ` (политика: ${policy.reasons.join('; ')})` : ''));
      }
    }
  }
  const reviewColumnId = ((board.columns || []).find((col) => /review/i.test(col.title || '')) || { id: 'c3' }).id;
  const reviewCards = board.cards.filter((x) => x.columnId === reviewColumnId);
  let settings = null;
  const workerCfg = workerSettingsConfig();
  if (workerCfg.text != null) {
    try { settings = JSON.parse(workerCfg.text); }
    catch { console.error('предупреждение: ' + workerCfg.source + ' не читается - дефолт reviewWipLimit ' + DEFAULT_REVIEW_WIP_LIMIT); }
  } else {
    console.error('предупреждение: нет ' + workerCfg.source + ' - дефолт reviewWipLimit ' + DEFAULT_REVIEW_WIP_LIMIT);
  }
  const { limit: reviewWipLimit, enabled: reviewFirst } = reviewSettingsOf(settings);
  const targetInReview = c?.columnId === reviewColumnId;
  if (localQueue.active) console.log(`локальная очередь: активна (${localQueue.reason}) — reviewWipLimit ${reviewWipLimit} не применяется`);
  else if (localQueue.closedByCi) console.log('локальная очередь погашена зелёным CI — закрой запись: node scripts/lib/local-queue.mjs close');
  // k3952: repairOnly снимает и review-first (владелец 15.12.2026: одновременный спавн кодеров и
  // ревьюеров на починке CI/гейтов). Это inline-копия правила, а НЕ reviewFirstIssue из lib:
  // здесь старт блокируется и при пустом c2 (k2277), а в lib правило требует работу в WIP - слияние
  // изменило бы поведение. Copy осознанная: две разные семантики одного лимита.
  if (reviewFirst && !localQueue.active && reviewCards.length > reviewWipLimit && !targetInReview && !/^review/i.test(agent)) {
    if (repairBypass) {
      console.log(`Review ${reviewCards.length} > лимита ${reviewWipLimit}: CI/гейт-карточка ${card}, review-first не применяется (в работе только починка CI/гейтов: ${repairInWork})`);
    } else {
      fails.push(`в Review ${reviewCards.length} карточки > лимита ${reviewWipLimit}: новый код не стартует - возьми ревью: ${pickReviewHint(reviewCards, agent)} (или подними workers.reviewWipLimit в store)`);
    }
  }

  const wip = board.cards.filter((x) => x.columnId === 'c2' && x.id !== card);
  // Ревьюер - третий слот (2 кодера + ревьюер), его запуск лимит кодеров не блокирует.
  if (wip.length >= poolInfo.pool.size && !/^review/i.test(agent)) {
    // k3964: тот же потолок, что у guard: сверх пула не больше pool.size (CI-резерв).
    // Карточка войдёт в c2 после старта, поэтому считаем wip.length + 1.
    const reserveConfig = ciReserveConfig(loadProcessConfig()?.pool?.ciReserve);
    const cap = poolOverflow({ inProgress: wip.length + 1, poolSize: poolInfo.pool.size, reserve: reserveConfig });
    if (repairBypass && !cap.over) {
      console.log(`в работе ${wip.length} карточка(и) (${wip.map((x) => x.id).join(', ')}): CI/гейт-карточка ${card}, лимит ${poolInfo.pool.size} кодера не применяется (в работе только починка CI/гейтов: ${repairInWork}), сверх пула ${cap.excess}/${cap.reserveMax} (CI-резерв)`);
    } else if (repairBypass) {
      fails.push(`в работе ${wip.length} карточка(и) (${wip.map((x) => x.id).join(', ')}): сверх пула ${cap.excess} > CI-резерва ${cap.reserveMax} - больше пула+резерва кодеров не поднять (журнал: ${reserveConfig.journal})`);
    } else {
      fails.push(`в работе уже ${wip.length} карточка(и): ${wip.map((x) => x.id).join(', ')} — лимит ${poolInfo.pool.size} кодера (пул)`);
    }
  }
}

// 1б) k4892: пути из «файлы:» файла задачи сверяются с диском до старта потока.
// Опечатка в списке (dsh-orchestrator/ вместо skills/dsh-orchestrator/) иначе всплывает у кодера.
// По умолчанию - предупреждение, с --strict - отказ запуска.
if (board) {
  const cardRec = board.cards.find((x) => x.id === card);
  const taskRel = String(cardRec?.note ?? '').match(/tasks\/[A-Za-z0-9_./-]+\.md/)?.[0];
  if (taskRel && fs.existsSync(taskRel)) {
    try {
      const { problems } = checkTaskPaths(fs.readFileSync(taskRel, 'utf8'));
      if (problems.length && argv.includes('--strict')) {
        for (const p of problems) {
          fails.push(`путь из «файлы:» не существует: ${p.path}${p.suggestion ? ` (похоже на ${p.suggestion})` : ''} (${taskRel}:${p.line}) - исправь список в файле задачи`);
        }
      } else if (problems.length) {
        console.error(`предупреждение: в «файлы:» ${problems.length} путь(ей) нет на диске (с --strict старт запрещён):`);
        for (const p of problems) {
          console.error(`  ${p.path}${p.suggestion ? ` — похоже на ${p.suggestion}` : ''} (${taskRel}:${p.line})`);
          if (p.fixedLine) console.error(`    исправленная строка: ${p.fixedLine}`);
        }
      }
    } catch (e) {
      console.error('предупреждение: сверка путей «файлы:» не выполнена: ' + (e?.message ?? e));
    }
  }
}

// 2) журналы свежее кода. k2230: свежесть подтверждается ЗАПИСЬЮ итерации (k-id коммита есть
//    в журнале метрик), а не mtime против коммита - иначе коммит закрытия блокирует сам себя.
//    k4400: у lite нет карточки и итерации - проверка к нему не применяется.
if (!lite) try {
  const lastCode = Number(execSync('git log -1 --format=%ct -- src backend e2e', { encoding: 'utf8' }).trim()) * 1000;
  const lastMsg = execSync('git log -1 --format=%s -- src backend e2e', { encoding: 'utf8' }).trim();
  // k5887: журналы - из store; их mtime больше ничего не доказывает, свежесть меряется
  // последней записью store против последнего коммита кода.
  const journals = readJournalTexts({ root: process.cwd() });
  const metricsText = journals.metricsText;
  const lastTs = (rows) => rows.reduce((max, row) => Math.max(max, Date.parse(row.ts ?? '') || 0), 0);
  const files = {};
  if (journals.available) {
    // Ноль = записей нет: это не «журнал старше коммита», а пустой журнал (свежесть решает запись итерации).
    const metricTs = lastTs(journals.metrics);
    const retroTs = lastTs(journals.retros);
    if (metricTs) files['tasks/metrics-log.md'] = metricTs;
    if (retroTs) files['tasks/retro-log.md'] = retroTs;
  }
  const fresh = freshnessProblems({ metricsText, lastCommitMessage: lastMsg, lastCommitMs: lastCode, files });
  if (processRepair && fresh.length) {
    console.log('обход: карточка чинит процессный контур — блокировка долгом итераций снята (журналы всё равно закрыть до финала)');
  } else {
    for (const p of fresh) fails.push(p);
  }
} catch { /* нет git */ }

// 4) бриф
if (!briefFile) {
  fails.push('не передан --brief: бриф сабагента должен быть записан в файл, иначе гипотезу и правила не проверить');
} else if (!fs.existsSync(briefFile)) {
  fails.push('файла брифа нет: ' + briefFile);
} else if (lite) {
  const brief = fs.readFileSync(briefFile, 'utf8');
  if (liteCfg?.enabled !== true) fails.push('liteWork выключен (store → liteWork.enabled) - lite-запуск запрещён');
  else {
    for (const p of liteBriefProblems(brief, liteCfg, { card })) fails.push('lite: ' + p);
    if (card && board) {
      const cardRec = board.cards.find((x) => x.id === card);
      const taskRel = String(cardRec?.note ?? '').match(/tasks\/[A-Za-z0-9_./-]+\.md/)?.[0] || '';
      const taskText = taskRel && fs.existsSync(taskRel) ? fs.readFileSync(taskRel, 'utf8') : '';
      const cardFiles = parseAllowedFiles(taskText);
      if (!cardFiles.length) console.error(`предупреждение: карточка ${card} не объявляет «файлы:» (${taskRel || 'нет файла задачи'}) - сверка scope с карточкой пропущена, лимиты liteWork действуют`);
      const slice = parseBriefSlice(brief);
      for (const p of liteScopeProblems({ cfg: liteCfg, brief: { files: slice.files, lines: slice.lines }, cardFiles })) fails.push('lite: ' + p);
    }
  }
} else {
  const brief = fs.readFileSync(briefFile, 'utf8');
  if (/tmp[\\/]brief-[^\\/]*\.md$/.test(briefFile) && !brief.startsWith('сгенерировано brief.mjs')) {
    fails.push('в брифе нет маркера «сгенерировано brief.mjs» первой строкой - собери бриф через scripts/brief.mjs, а не руками');
  }
  // k5902: маркеры - из того же store-источника, что собрал бриф (fallback на шаблон, пока записей нет)
  const cardRec = board?.cards.find((x) => x.id === card) ?? null;
  const taskRel = String(cardRec?.note ?? '').match(/tasks\/[A-Za-z0-9_./-]+\.md/)?.[0] || '';
  const taskText = taskRel && fs.existsSync(taskRel) ? fs.readFileSync(taskRel, 'utf8') : '';
  const injectSource = loadInjectSource({
    role: soulRoleOf(agent, arg('role')),
    cardId: card,
    card: cardRec,
    taskText,
    note: cardRec?.note ?? '',
  });
  const markers = [...new Set(injectSource.markers)];
  const sourceLabel = injectSource.source === 'store' ? 'store.injects' : 'scripts/inject-template.md';
  const required = markers.map((m) => [`[${m}]`, `в брифе нет пункта инжекта [${m}] (${sourceLabel})`]);

  for (const [needle, msg] of required) if (!brief.includes(needle)) fails.push(msg);
  if (fs.existsSync('docs/practices.md') && !brief.includes('docs/practices.md')) {
    fails.push('в брифе нет указателя на docs/practices.md (выборка практик) — пересобери бриф: node scripts/brief.mjs');
  }
  // k5896: гипотезы - не действующие сущности (экспорт-архив), в брифе их быть не должно.
  if (/Гипотеза цикла/.test(brief)) {
    fails.push('в брифе «Гипотеза цикла»: механизм выведен в экспорт-архив (k5896) — пересобери бриф: node scripts/brief.mjs');
  }
  // H16/H20: бриф обязан нести снимок фактов, снятый машиной при сборке (brief.mjs).
  // Иначе агент выясняет состояние стенда и размер файлов сам и теряет на этом прогон.
  // k5967: бриф кодера - «только код»: снимок, стенд и процессные блоки ему не нужны,
  // их ведёт оркестратор; контракт кодера опознаётся по CODER_CONTRACT_MARKER.
  const coderBrief = brief.includes(CODER_CONTRACT_MARKER);
  if (!coderBrief && !/## Снимок фактов на /.test(brief)) {
    fails.push('в брифе нет блока «## Снимок фактов на …» — собери бриф через scripts/brief.mjs, а не руками');
  }
}

if (agent && !/^review/i.test(agent)) {
  try {
    const briefText = briefFile && fs.existsSync(briefFile) ? fs.readFileSync(briefFile, 'utf8') : '';
    const wtArg = arg('worktree');
    const targetWt = (wtArg && wtArg !== 'true') ? wtArg : (briefText.match(/Изоляция:\s*worktree\s+(\S+)/i)?.[1] || '');
    if (targetWt) {
      const common = execSync('git rev-parse --git-common-dir', { encoding: 'utf8' }).trim();
      const leaseFile = leaseFileIn(path.resolve(common));
      // k5007: lease завершённого агента не блокирует respawn. Если у владельца нет открытого
      // замера, а карточка не In Progress - lease устарел, снимаем его сами. Живой замер или
      // карточка в работе lease защищают: один писатель на worktree остаётся правилом.
      const { started } = liveTimers(readMetricsRawJournal().records);
      const idle = releaseIfIdle({
        file: leaseFile,
        worktree: targetWt,
        // k5930: замер store тоже держит агента живым - без него lease «завершённого» агента снимался бы.
        activeAgents: [...new Set([...started.keys(), ...openStoreMeasurements().keys()])],
        cards: board?.cards || [],
      });
      if (idle.released) console.log(`lease устарел (${idle.lease.owner} не работает, карточка ${idle.lease.card || '-'} не In Progress) - снят с ${targetWt}`);
      const live = findLiveLease(readLeases(leaseFile), targetWt);
      if (live && live.owner !== agent) {
        const force = String(arg('lease-force', '')).trim();
        // k4537: то же чтение разрешения, что у iteration-close; для lease-force глобальная
        // настройка одна не годится - разрешение должно быть привязано к карточке.
        const approval = force ? findOwnerApproval({ card, allowGlobal: false }) : null;
        if (!force) fails.push(`worktree занят писателем ${live.owner} (карточка ${live.card || '-'}, heartbeat ${live.heartbeat}): сначала list_agents и release: node scripts/worktree-lease.mjs release --worktree "${targetWt}" --owner ${live.owner}; respawn в тот же worktree запрещён`);
        else if (!approval?.ok) {
          // k4599: при выключенном мастер-выключателе не действует и точечная запись.
          fails.push(approval?.ok === false
            ? `lease-force для ${card}: ${approval.reason} - включи ownerApprovals.enabled в store`
            : `lease-force для ${card} без одобрения владельца: node scripts/owner-approve.mjs add --card ${card} --quote "<цитата>"`);
        }
      }
    }
  } catch { /* lease недоступен — не блокируем живые проверки */ }
}

// 4б) изоляция кодеров (H25): в общем дереве чужие незакоммиченные правки дают ложный
// красный typecheck и сваливают диффы двух потоков (ретро 37, 40, 42, 43).
// Правило мягкое: блокирует только если в дереве есть незакоммиченный код и агент-кодер
// не объявил изоляцию (--worktree или строка «Изоляция: worktree» в брифе).
if (agent && !/^review/i.test(agent)) {
  try {
    const dirty = execSync('git status --porcelain=v1', { encoding: 'utf8' })
      .split('\n')
      .filter((l) => /^ ?[AMDRU?].*(src|backend|e2e|scripts)\//.test(l));
    const briefText = briefFile && fs.existsSync(briefFile) ? fs.readFileSync(briefFile, 'utf8') : '';
    const isolated = Boolean(arg('worktree')) || /Изоляция:\s*worktree/i.test(briefText);
    if (dirty.length && !isolated) {
      fails.push(
        `в дереве ${dirty.length} незакоммиченных файлов кода — правки смешаются с чужими. ` +
          'Закоммить принятое, или запусти агента в worktree (git worktree add ../wt-<агент> -b <агент>) и напиши в бриф «Изоляция: worktree»',
      );
    }
  } catch (e) {
    // Не молчим: если дерево проверить не удалось, оркестратор должен знать, что проверка не выполнена
    console.error(`предупреждение: проверка изоляции дерева не выполнена (${(e && e.code) || e.message}) — проверь сам: git status --porcelain`);
  }
}

// 4в) k2089 (владелец): worktreePolicy all-coders - изоляция нужна КАЖДОМУ кодеру, даже на чистом дереве.
if (agent && !/^review/i.test(agent) && poolInfo.pool.worktreePolicy === 'all-coders') {
  const briefText = briefFile && fs.existsSync(briefFile) ? fs.readFileSync(briefFile, 'utf8') : '';
  const isolated = argv.includes('--worktree') || Boolean(arg('worktree')) || /Изоляция:\s*worktree/i.test(briefText);
  if (!isolated) fails.push('пул: worktreePolicy all-coders - кодер запускается только в worktree (--worktree или «Изоляция: worktree» в брифе)');
}

// 5) замер запущен ДО спавна: иначе метрика теряет модель, бриф и время агента
if (agent) {
  try {
    const journal = readMetricsRawJournal();
    if (journal.mtime) {
      const raw = journal.records;
      const { started: journalOpen, lastMove, estimates } = liveTimers(raw);
      // k5930: store-замеры дополняют журнал: авто-замер спавна не пишет start в журнал.
      const open = new Map(journalOpen);
      for (const [name, stored] of openStoreMeasurements()) {
        const row = open.get(name);
        if (row) {
          if (!row.model && stored.model) row.model = stored.model;
          if (!row.estimate_min && stored.estimateMin) row.estimate_min = stored.estimateMin;
          if (!row.complexity && stored.complexity) row.complexity = stored.complexity;
          row.measurementId = stored.id;
          continue;
        }
        open.set(name, {
          ts: stored.startTs, card: stored.cardId, agent: name, model: stored.model || '',
          role: roleOfAgentName(name), estimate_min: stored.estimateMin, complexity: stored.complexity,
          brief: briefFile ? '(store)' : '', fromStore: true,
        });
      }
      if (board) {
        const inProg = board.cards.filter((c) => c.columnId === 'c2').map((c) => c.id);
        const without = inProg.filter((id) => ![...open.values()].some((r) => r.card === id));
        if (without.length) fails.push(`карточки In Progress без открытого замера: ${without.join(', ')} - сначала node scripts/agent-timer.mjs start`);
      }
      const mine = open.get(agent);
      if (lite && mine && card && mine.card !== card) {
        fails.push(`открытый замер ${agent} - по карточке ${mine.card}, а не ${card}: замер должен идти на карточку среза (node scripts/agent-timer.mjs start --card ${card} --agent ${agent} ...)`);
      }
      if (!mine) {
        fails.push(`нет открытого замера для ${agent}: сначала node scripts/agent-timer.mjs start --card ${card || '<id>'} --agent ${agent} --model <provider/model> --brief <бриф> --estimate <мин>`);
      } else {
        if (!mine.model) fails.push(`в замере ${agent} нет модели: перезапусти start с --model`);
        if (!/^review/i.test(agent) && (mine.role || 'coder') === 'coder' && mine.model) {
          const activeRecs = [...open.entries()].map(([name, r]) => ({ ...r, agent: name }));
          const modelLoad = poolModelLoad({ pool: poolInfo.pool, active: activeRecs });
          if (modelLoad.rows.length) {
            console.log('модели: ' + modelLoad.line.replace(/^смесь моделей: /, '') + ' · ' + modelLoad.freeLine);
            const myModel = String(mine.model).trim();
            const row = modelLoad.rows.find((r) => r.model === myModel);
            if (!row) {
              const declaredModels = modelLoad.rows.map((r) => r.model).join(', ');
              fails.push(`модель ${myModel} (агент ${agent}) не объявлена в пуле (объявлено: ${declaredModels}) — ${modelLoad.freeLine}`);
            } else if (row.busy > row.declared) {
              let busy = row.busy;
              let breakdown = busyMeasures({ model: myModel, started: open, lastMove, board, selfAgent: agent });
              if (argv.includes('--auto-close-dead') && breakdown.dead.length) {
                const closed = closeDeadMeasures(breakdown.dead);
                for (const dead of closed) open.delete(dead.agent);
                if (closed.length) {
                  const afterLoad = poolModelLoad({ pool: poolInfo.pool, active: [...open.entries()].map(([name, rec]) => ({ ...rec, agent: name })) });
                  busy = afterLoad.rows.find((r) => r.model === myModel)?.busy ?? busy - closed.length;
                  breakdown = busyMeasures({ model: myModel, started: open, lastMove, board, selfAgent: agent });
                }
              }
              if (busy > row.declared) fails.push(busyRefusal({ model: myModel, busy, declared: row.declared, agent, freeLine: modelLoad.freeLine, breakdown }));
              else console.log(`модель ${myModel}: после закрытия мёртвых занято ${busy}/${row.declared} - отказ снят`);
            }
          }
        }
        if (/^review/i.test(agent)) {
          // Каждая штука модели пула даёт одного ревьюера: больше объявленного не стартует.
          const otherReviewers = [...open.entries()].filter(([name, rec]) => name !== agent && rec.role === 'reviewer').length;
          if (otherReviewers >= poolInfo.pool.reviewer) {
            fails.push(`ревьюеров уже ${otherReviewers} из ${poolInfo.pool.reviewer} (пул моделей): дождись свободного ревьюера или подними пул с разрешения владельца`);
          }
          // Ревьюер не кодит: тот, у кого по этой карточке открыт кодерский замер, approve не даёт.
          const coded = [...open.entries()].some(([name, rec]) => name === agent && rec.card === card && (rec.role || 'coder') === 'coder');
          if (coded) fails.push(`${agent} сам кодил карточку ${card} - ревьюер не кодит: approve даёт другой поток`);
        }
        // UI-карточки (кодинг и ревью) - только моделям с картинками, если такие в пуле есть.
        if (poolInfo.pool.uiCardsOnlyForImageModels && board) {
          const cardRec = (board.cards || []).find((x) => x.id === card);
          const imageModels = poolImageModels(poolInfo.pool);
          const myModel = String(mine.model || '').trim();
          if (cardRec && isUiCard(cardRec) && imageModels.length && !imageModels.includes(myModel)) {
            fails.push(`UI-карточка ${card}: модель ${myModel || '?'} без поддержки картинок (в пуле с картинками: ${imageModels.join(', ')})`);
          }
        }
        if (!mine.brief) fails.push(`в замере ${agent} нет брифа: перезапусти start с --brief`);
        if (!mine.estimate_min && !estimates.get(agent)) fails.push(`в замере ${agent} нет оценки времени: agent-timer estimate --agent ${agent} --min <мин> --complexity <1-5>`);
      }
    }
  } catch { /* журнал недоступен - не блокируем */ }
}

if (fails.length) {
  console.error(`ЗАПУСК ${agent || ''} ЗАПРЕЩЁН — ${fails.length} нарушений:`);
  for (const f of fails) console.error('  ✗ ' + f);
  process.exit(1);
}
if (lite && !card) {
  console.log(`lite: запуск ${agent} разрешён без карточки (минимальный бриф, объём в лимитах liteWork)`);
} else {
  if (lite) console.log(`lite: запуск ${agent} разрешён по карточке ${card} (минимальный бриф, объём в лимитах liteWork)`);
  // разрешение запуска = взятие в работу: доску правим здесь, а не памятью оркестратора
  try {
    // Через scripts/lib/board.mjs: блокировка + атомарная запись + проверка схемы + копия.
    // Прямой fs.writeFileSync мог затереть доску, пока её писала панель или kanban.mjs.
    const moved = withBoard(
      (bd) => {
        const target = bd.cards.find((x) => x.id === card);
        if (!target || target.columnId === 'c2' || /^review/i.test(agent)) return unchanged(false);
        target.columnId = 'c2';
        return true;
      },
      { file: boardPath() },
    );
    if (moved) { warnPanelWriter(); console.log(`карточка ${card} переведена в In Progress`); }
  } catch (e) {
    console.error('не удалось перевести карточку в In Progress: ' + e.message);
  }
  if (!lite) console.log(`запуск ${agent} разрешён: карточка ${card} в порядке, итерация закрыта, бриф полный`);
}
}

if (isCliEntry(import.meta.url)) main();
