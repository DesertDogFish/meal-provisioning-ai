// Закрытие итерации: одной командой пишет метрику и мини-ретро, и НЕ ДАЁТ забыть.
//
//   node scripts/iteration-close.mjs --card k1651 --t-code 22 --t-review 14 \
//     --retro "шаг 5 сдан; study 4 мин, потому что карта файлов была в брифе"
//
// Что делает:
//   0) k2498/k4537: --no-hypothesis требует прямого разрешения владельца (--owner-ok "цитата",
//      запись tmp/owner-approvals.json {card, at, quote} или scripts/process-config.json
//      → ownerApprovals) - иначе exit 4 до записей;
//   1) пишет строку метрики в store и рендерит её в tasks/metrics-log.md (k5887);
//   2) пишет запись ретро в store и рендерит её в tasks/retro-log.md;
//   3) каждые 5 итераций (по числу записей метрик) требует --big-retro и пишет
//      сводку в tasks/improvement-cycle.md;
//   4) ПРОВЕРЯЕТ, что последняя запись store свежее последнего коммита кода: если нет — exit 1
//      с перечнем того, что забыто (markdown-файлы больше не источник, k5887);
//   0б) ПРОВЕРЯЕТ гейт фидбека агентов ДО записей (k3532): совет без исхода старше окна
//      или открытых больше порога → exit 7 с командами триажа.
//
// Зачем: двадцать итераций подряд я забывал вести журналы, и «улучшение процессов»
// превращалось в пересказ по памяти. Проверка свежести делает память ненужной.

import fs from 'node:fs';
import { execFileSync, execSync } from 'node:child_process';

import { guardFailureExcerpt, runIterationTail } from '../guard/lib/iteration-tail.mjs';
import { duplicateOf, isOpen, loadRegistry } from '../guard/lib/hypothesis-registry.mjs';
import { describeOwnerApproval, findOwnerApproval as findOwnerApprovalIn } from '../process/owner-approval.mjs';

import { scanCommits } from '../guard/lib/git-scan.mjs';
import { metricFields } from '../process/slice-cycle.mjs';
import { JOURNAL_FILES, journalCommitMessage, journalCommitPlan } from '../process/stages.mjs';
import { REQUIRED_FIELDS, describeProblem, naValue, parseNaSpecs, validateMetricFields } from '../process/metrics-fields.mjs';
import { parseRawRecords, reviewerMinutesForCard, stagesForCard } from '../guard/lib/metrics-raw.mjs';
import { parseReviewLog, reviewAutoForCard } from '../process/reviews-log.mjs';
import { openStore, renderRetroEntry } from '../store/index.mjs';
import { onlyIterationDebt } from '../process/guard-verdict.mjs';
import { freshnessProblems } from '../process/iteration-freshness.mjs';
import { analyzeTimerJournal } from '../guard/rules/timer-journal.mjs';
import { confirmedHypothesisIds, missingFromInject, readRuleIds } from '../guard/rules/inject-sync.mjs';
import { OPEN_HYPOTHESES_MAX, VERDICT_N } from '../guard/lib/hypothesis-machine.mjs';
import { hypothesisStatus } from '../guard/lib/hypothesis-status.mjs';
import { loadProcessBudget, processSettings } from '../guard/lib/process-budget.mjs';
import { appliedInIterations, cardIterations, gateProblems, parseFeedback, readRegistry } from '../guard/lib/feedback-registry.mjs';
import { guardOutcome, journalFiles, nextIterationNumber, recordRetro, rollbackIteration, snapshotJournals, workspaceJournalPaths } from '../services/iteration.mjs';
import { poolBranch } from '../session-settings.mjs';
import { readJournalTexts } from '../services/iteration-journal.mjs';
import {
  MEASURED_VALUE_FIELDS, gateStageCount, gatesRetroLine, gatesValue, manualFieldError, measuredFieldValues, metricsForCard,
} from '../services/iteration-metrics.mjs';
import { bundleArgs, bundleCommand, productFile } from '../runtime-paths.mjs';


const args = process.argv.slice(2);
const get = (k, def = '') => {
  const i = args.indexOf('--' + k);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def;
};
const flag = (k) => args.includes('--' + k);
// Повторяемые флаги (--na): один флаг - несколько значений.
const getAll = (k) => args.reduce((acc, a, i) => (a === '--' + k && args[i + 1] && !args[i + 1].startsWith('--') ? [...acc, args[i + 1]] : acc), []);

const JOURNALS = workspaceJournalPaths();
const FILES = { metrics: JOURNALS.metrics, retro: JOURNALS.retro, cycle: JOURNALS.cycle };
const card = get('card');
const retro = get('retro');
const bigRetro = get('big-retro');
if (!card || !retro) {
  console.error('нужны --card <id> и --retro "<что узнали>"');
  process.exit(2);
}
// k5891: t-code/t-review/rounds/gates считаются из закрытых замеров store,
// ручной ввод этих обязательных полей не принимается.
// k6021: --gates 0 проверяется после чтения замера: без замера это законный ноль.
for (const key of MEASURED_VALUE_FIELDS) {
  if (key === 'gates') continue;
  if (get(key).trim()) {
    console.error(manualFieldError(key));
    process.exit(4);
  }
}

// nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- dev-скрипт: команды - node scripts/*.mjs из констант
const run = (cmd) => execSync(cmd, { stdio: 'pipe', encoding: 'utf8' });
const dry = flag('dry-run');
// Снимок журналов ДО записей: если финальный guard не чист, всё откатывается. Иначе совет
// «повтори» после провала создаёт дубль итерации (случилось на итерации 61, 12.12.2026).
// Инжект-шаблон - файл продукта: в изоляции его нет, снимок и правка ревизии пропускаются.
const injectFile = productFile('inject-template.md');
const snapshot = dry ? new Map() : snapshotJournals(journalFiles(JOURNALS, injectFile ? [injectFile] : []));
// Номер итерации: единый источник - сервис итерации в пакете (суффиксы 13b/14b
// и запрет двух раундов с одним номером).
const iteration = nextIterationNumber({ paths: JOURNALS });

/**
 * Выбор гипотезы для этого раунда: та же логика, что в brief.mjs — каждый раунд НОВАЯ гипотеза.
 * Приоритет: кто дольше не проверялся → у кого меньше наблюдений. Так одна гипотеза не
 * набирает концентрию наблюдений, пока остальные стоят (случай H18 против H20–H25).
 */
// Состояние H - из того же модуля, что у guard (scripts/lib/hypothesis-status.mjs):
// одна лексика статусов, одно правило «буксует/дедлайн», без подпроцесса.
const readText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };

// k4586: авто-H - отказ содержит готовую строку для копирования, а не только требование.
// Источник: --report, иначе reportFile из флоу карточки, иначе само ретро.
function reportSource() {
  const explicit = get('report');
  if (explicit) return { file: explicit, text: readText(explicit) };
  try {
    const flow = JSON.parse(readText(`tmp/flow/${card}.json`));
    if (flow && flow.reportFile) return { file: flow.reportFile, text: readText(flow.reportFile) };
  } catch { /* флоу не начат или кэш битый */ }
  return { file: '', text: '' };
}

/** Числа замера из текста: они становятся метрикой предсказания. */
function measuredNumbers(text) {
  const found = String(text ?? '').match(/\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?\s*(?:passed|failed|тест\w*|файл\w*|строк\w*|мин\w*|%|гейт\w*)/gi) || [];
  return [...new Set(found.map((s) => s.trim()))].slice(0, 5);
}

/**
 * Готовая H из отчёта: что проверялось -> гипотеза, числа замера -> предсказание и метрика.
 * limitReached - открытых H уже максимум: новую предлагать нельзя, только наблюдение.
 */
function hSuggestion({ report = '', retro = '', open = [] } = {}) {
  if (open.length >= OPEN_HYPOTHESES_MAX) return { limitReached: true, openIds: open.map((r) => r.id) };
  const text = String(report || retro || '');
  const lines = text.split(/\r?\n/)
    .map((l) => l.replace(/^[#>*\-\s]+/, '').replace(/[*_`]/g, '').trim())
    .filter(Boolean);
  const what = (lines.find((l) => l.length >= 20 && /\d/.test(l)) || lines.find((l) => l.length >= 20) || '')
    .slice(0, 140);
  const numbers = measuredNumbers(text);
  const h = (what ? `Срез ${card}: ${what}` : `Срез ${card} проходит заявленные проверки без регрессий`).replace(/"/g, "'");
  const prediction = numbers.length
    ? `повторный прогон тех же проверок не хуже: ${numbers.join(' · ')}`
    : 'guard --strict чист и тесты среза зелёные';
  return { limitReached: false, h, prediction, source: report ? 'отчёт' : 'ретро', numbers };
}
const hypothesisStatusNow = () => hypothesisStatus({
  registry: loadRegistry().rows,
  cycleText: readText('tasks/improvement-cycle.md'),
  retroText: readJournalTexts({ root: process.cwd() }).retroText,
  closingIteration: iteration,
});

function pickHypothesis(exclude) {
  try {
    const status = hypothesisStatusNow();
    const NEED = VERDICT_N;
    const open = status.open.filter((o) => o.id !== exclude);
    const incomplete = open.filter((o) => (o.n || 0) < NEED);
    const pool = incomplete.length ? incomplete : open;
    const pick = pool
      .map((o) => ({ ...o, last: o.lastObs ?? -1 }))
      .sort((a, b) => a.last - b.last || (a.n || 0) - (b.n || 0) || String(a.id).localeCompare(String(b.id)))[0];
    return pick ? { id: pick.id, lastObs: pick.lastObs ?? null, n: pick.n || 0 } : null;
  } catch {
    return null;
  }
}

// Проверка кратности ДО любых записей: иначе метрика и ретро успевают записаться,
// а команда падает из-за отсутствующего большого ретро (проверено на итерации 15).
const needBig = iteration % processSettings(loadProcessBudget()).reviewPeriod === 0;
if (needBig && !bigRetro) {
  console.error(`итерация ${iteration} кратна периоду ретро → нужно большое ретро: --big-retro "<рекурсивный разбор процессов>"`);
  process.exit(1);
}

// k5891 (§15): правило «каждая итерация даёт новую гипотезу/наблюдение» снято;
// гипотезы/теории - архив, а не действующая сущность.
const hypothesisExempt = true;
const exemptReason = 'правило гипотезы на итерацию снято (k5891)';
if (hypothesisExempt) console.log('H не требуется: ' + exemptReason);

const noHypothesis = get('no-hypothesis');
if (flag('no-hypothesis') && !noHypothesis) {
  console.error('--no-hypothesis требует причину: --no-hypothesis "почему проверять нечего" (причина попадёт в ретро)');
  process.exit(4);
}
if (noHypothesis && (get('new-hypothesis') || get('observation'))) {
  console.error('--no-hypothesis не сочетается с --new-hypothesis/--observation: это режим «проверять нечего»');
  process.exit(4);
}
const ownerOk = get('owner-ok').trim();
// k4537: разрешение читается одним владельцем (lib/owner-approval.mjs): --owner-ok >
// запись tmp/owner-approvals.json по карточке > scripts/process-config.json → ownerApprovals.
// k4541: нулевой/docs-срез (hypothesisExempt) не требует ни H, ни разрешения владельца.
const findOwnerApproval = () => findOwnerApprovalIn({ card, cliQuote: ownerOk });
const ownerApproval = noHypothesis && !hypothesisExempt ? findOwnerApproval() : null;
// k4599: мастер-выключатель ownerApprovals.enabled=false гасит и --owner-ok, и tmp-записи.
if (ownerApproval?.ok === false) {
  console.error('  ' + ownerApproval.reason + ': включи ownerApprovals.enabled в store;');
  console.error('  пока выключатель выключен, не действуют ни --owner-ok, ни tmp-записи owner-approve.');
}
if (noHypothesis && !hypothesisExempt && !ownerApproval?.ok) {
  console.error('--no-hypothesis без прямого разрешения владельца запрещён: сначала спроси владельца.');
  console.error('  передай цитату: --owner-ok "<цитата разрешения>"');
  console.error(`  или запиши: node scripts/owner-approve.mjs add --card ${card} --quote "<цитата>" [--hours N]`);
  console.error('  или включи глобальную настройку: store → ownerApprovals');
  process.exit(4);
}
const ownerQuote = ownerApproval?.ok ? ownerApproval.quote.replace(/\s+/g, ' ').trim() : '';
if (!get('new-hypothesis') && !get('observation') && !noHypothesis && !hypothesisExempt) {
  console.error('ИТЕРАЦИЯ НЕ ЗАКРЫТА: нужна новая гипотеза или наблюдение (правило владельца 12.12.2026).');
  const source = reportSource();
  let openRows = [];
  try { openRows = loadRegistry().rows.filter((r) => isOpen(r.status)); } catch { /* реестра нет - лимита нет */ }
  const suggestion = hSuggestion({ report: source.text, retro, open: openRows });
  if (suggestion.limitReached) {
    console.error(`  открытых H уже ${openRows.length}/${OPEN_HYPOTHESES_MAX} (лимит): новую не завести - проверь открытую наблюдением:`);
    console.error(`  --hypothesis ${openRows[0]?.id || 'H…'} --observation "<что увидел: число/где>"`);
  } else {
    console.error('  готовая H для копирования (' + suggestion.source + '):');
    console.error(`  --new-hypothesis "${suggestion.h}" --prediction "${suggestion.prediction}"`);
  }
  console.error('  проверка открытой: --observation "…"   (гипотеза выберется сама - та, что давно не проверялась)');
  console.error('  нечего проверять: --no-hypothesis "причина" (пул исчерпан - причина уйдёт в ретро)');
  console.error('  посмотреть, что открыто: node scripts/hypotheses.mjs');
  process.exit(6);
}
if (get('new-hypothesis') && !get('prediction')) {
  console.error('--new-hypothesis требует --prediction "<что предсказываем и по какой метрике>"');
  process.exit(4);
}
if (!get('new-hypothesis') && get('observation')) {
  const forced = get('hypothesis');
  const picked = forced ? { id: forced } : pickHypothesis(null);
  if (!picked?.id) {
    console.error('наблюдение не засчитано: открытых гипотез для проверки нет - заведи новую (--new-hypothesis) или закрой итерацию явно: --no-hypothesis "<причина>"');
    process.exit(6);
  }
  let n = null;
  let known = null;
  try {
    const found = hypothesisStatusNow().open.find((o) => o.id === picked.id);
    n = found?.n ?? null;
    known = Boolean(found);
  } catch { /* нет прибора - не блокируем */ }
  if (forced && known === false) {
    console.error(`наблюдение не засчитано: ${forced} нет среди открытых гипотез - формальная запись не проверяет ничего`);
    process.exit(6);
  }
  if (n !== null && n >= VERDICT_N) {
    console.error(`ИТЕРАЦИЯ НЕ ЗАКРЫТА: у ${picked.id} n=${n} - пора вердикт, а не 5-е наблюдение.`);
    console.error(`  дай вердикт: node scripts/hypotheses.mjs verdict ${picked.id} --status подтверждена|опровергнута|снята --evidence "…"`);
    process.exit(5);
  }
}

// 0б) ФИДБЕК АГЕНТОВ НЕ КОПИТСЯ (k3532): совет без исхода не переживает итерацию.
// Проверяем ДО записей: отказ после метрики и ретро ничего бы не значил.
const feedbackRows = fs.existsSync('tasks/agent-feedback.md') ? parseFeedback(readRegistry()) : [];
const feedbackCardMap = (() => {
  const map = new Map();
  try { for (const [k, v] of cardIterations(readJournalTexts({ root: process.cwd() }).retroText)) map.set(k, v); } catch { map.clear(); }
  map.set(card, iteration);
  return map;
})();
if (feedbackRows.length) {
  const fbSettings = processSettings(loadProcessBudget());
  const { problems } = gateProblems(feedbackRows, {
    current: iteration, window: fbSettings.feedbackWindow, openMax: fbSettings.feedbackOpenMax, cardMap: feedbackCardMap,
  });
  const blocking = problems.filter((p) => p.blocking);
  let stale = [];
  try {
    stale = JSON.parse(run(bundleCommand('cli/feedback-verify', ['--json']))).stale || [];
  } catch { /* верификатор недоступен - не блокируем */ }
  if (blocking.length || stale.length) {
    console.error('ИТЕРАЦИЯ НЕ ЗАКРЫТА: советы агентов без исхода (k3532) — новый совет не переживает итерацию.');
    for (const p of blocking) console.error(`  • ${p.text} → ${p.fix}`);
    if (stale.length) console.error(`  • код уже исправлен, а совет открыт: ${stale.map((s) => '#' + s.n).join(', ')} → node scripts/feedback-verify.mjs --apply`);
    console.error('  авторазбор: node scripts/feedback.mjs gate --fix (восстановит возраст, закроет устаревшие), потом триаж по списку');
    process.exit(7);
  }
}

// 1) метрика
// k2501/k4156: обязательный минимум полей проверяется ДО записей, а значения по умолчанию
// берутся из журналов (metrics-raw, reviews, git среза): руками вводятся только исключения.
const stagesNaReason = get('stages-na').trim();
if (args.includes('--stages-na') && !stagesNaReason) {
  console.error('--stages-na требует причину: --stages-na "<почему этапов нет>" (причина уйдёт в ретро и заметку)');
  process.exit(4);
}
const na = new Map();
const naParsed = parseNaSpecs(getAll('na'));
for (const p of naParsed.problems) console.error(describeProblem(p));
if (naParsed.problems.length) process.exit(4);
for (const [field, reason] of naParsed.specs) na.set(field, reason);
const reviewNa = get('review-na').trim();
if (args.includes('--review-na') && !reviewNa) {
  console.error('--review-na требует причину: --review-na "<почему ревью не замерено>"');
  process.exit(4);
}
if (reviewNa) {
  if (na.has('t-review')) {
    console.error('t-review: причина задана дважды (--na и --review-na) - оставь одну');
    process.exit(4);
  }
  na.set('t-review', reviewNa);
}
// k6021: гейты причиной не заменяются - 0 пишет правило «гейтов не было», а не --na.
if (na.has('gates')) {
  console.error(describeProblem({ field: 'gates', code: 'gates-na-forbidden' }));
  process.exit(4);
}

let rawRecords = [];
try { rawRecords = parseRawRecords(fs.readFileSync('tasks/metrics-raw.jsonl', 'utf8')); } catch { /* журнала нет - авто пустое */ }
let reviewRecords = [];
try { reviewRecords = parseReviewLog(fs.readFileSync('tasks/reviews.jsonl', 'utf8')); } catch { /* журнала нет - авто пустое */ }
// k5891: обязательные поля и этапы - из закрытых замеров store. Ручной self-report
// в metrics-raw остаётся только легаси-фолбэком для старых карточек без замера.
let measuredStore;
try {
  measuredStore = openStore();
} catch (e) {
  console.error('store: метрика не записана: ' + (e?.message || e));
  process.exit(5);
}
let measured;
let measuredValues;
const measuredNa = [];
try {
  measured = metricsForCard(measuredStore, card);
  measuredValues = measuredFieldValues(measured, na, naValue);
  for (const key of MEASURED_VALUE_FIELDS) {
    if (na.has(key) && String(na.get(key)).trim()) measuredNa.push([key, na.get(key)]);
    na.delete(key);
  }
} finally {
  measuredStore?.close();
}
const stagesOfCard = stagesForCard(rawRecords, card);
const hasMeasuredStages = measured.stageEntries.length > 0;
// k6021: гейты - из замера; карточка без замера и без stage-записей gates получает 0
// («гейтов не было»), а пометка уходит в ретро. Ручной --gates 0 допустим только тут.
const gates = gatesValue(measured, { rawGateStages: gateStageCount(stagesOfCard) });
const manualGates = get('gates').trim();
if (manualGates && !(manualGates === '0' && gates.source === 'no-measurement')) {
  console.error(manualFieldError('gates'));
  process.exit(4);
}
let stagesApproval = null;
// k6010: явный --stages-na - тоже повод проверить разрешение владельца: у legacy-замеров
// этапы могут быть частично, а guard всё равно считает их work_unknown.
if (args.includes('--stages-na') || (!stagesOfCard.length && !hasMeasuredStages)) {
  stagesApproval = findOwnerApproval();
  if (!stagesApproval?.ok) {
    if (stagesApproval?.ok === false) console.error('  ' + stagesApproval.reason + ': включи ownerApprovals.enabled в store (настройки процесса).');
    console.error(`ЭТАПЫ НЕ СНЯТЫ по ${card}: нет этапов в замере store и stage-записей в tasks/metrics-raw.jsonl - запиши этапы или --stages-na "<причина>" --owner-ok "<цитата>"`);

    process.exit(1);
  }
  console.warn('этапы не сняты по разрешению владельца: ' + describeOwnerApproval(stagesApproval));
}

// Автоисточники: те же правила, что у slice.mjs (metricFields), - одна логика на два входа.
// Только замеры кодера: finish/start ревьюера иначе подменяют t-code и model.
const finish = rawRecords.filter((r) => r && r.kind === 'finish' && r.card === card && (r.role || 'coder') === 'coder').at(-1) ?? null;
const coderStart = rawRecords.filter((r) => r && r.kind === 'start' && r.card === card && (r.role || 'coder') === 'coder').at(-1) ?? null;
const metricAuto = metricFields({
  finish,
  stages: stagesOfCard,
  review: reviewAutoForCard(reviewRecords, card),
  start: coderStart,
}).values;
if (!metricAuto['t-review']) {
  const reviewMin = reviewerMinutesForCard(rawRecords, card);
  if (reviewMin != null) metricAuto['t-review'] = String(reviewMin);
}
// files/lines добираются из коммитов среза: при явном --auto-scan или когда поля ещё пусты.
const filesGiven = Boolean(get('files') || na.has('files'));
const linesGiven = Boolean(get('lines') || na.has('lines'));
if (args.includes('--auto-scan') || (!metricAuto.files && !filesGiven) || (!metricAuto.lines && !linesGiven)) {
  const scanned = scanCommits(run, card);
  if (args.includes('--auto-scan') || scanned.commits) console.error(`[auto-scan] коммитов ${scanned.commits}: файлов ${scanned.files}, строк ${scanned.lines}`);
  // 0 коммитов - это не «0 файлов»: ничего не просканировано, поле остаётся незаполненным.
  if (scanned.commits) {
    if (!metricAuto.files) metricAuto.files = String(scanned.files);
    if (!metricAuto.lines) metricAuto.lines = String(scanned.lines);
  }
}
function quarantineCount() {
  try {
    const data = JSON.parse(fs.readFileSync('e2e/flakes.json', 'utf8'));
    const list = Array.isArray(data?.quarantine) ? data.quarantine : [];
    return list.length ? String(list.length) : '';
  } catch { return ''; }
}
const flakesAuto = quarantineCount();

// Явный флаг сильнее автоисточника; --na - явный отказ от значения, поэтому сильнее авто
// (значение и причина одного поля вместе - ошибка, её ловит validateMetricFields).
const explicit = {
  files: get('files'), lines: get('lines'), model: get('model'), kind: get('kind'),
};
const resolved = {};
for (const { key } of REQUIRED_FIELDS) {
  if (MEASURED_VALUE_FIELDS.includes(key)) resolved[key] = measuredValues[key];
  else if (explicit[key]) resolved[key] = explicit[key];
  else if (na.has(key)) resolved[key] = '';
  else resolved[key] = metricAuto[key] || '';
}
const autoFilled = REQUIRED_FIELDS.filter(({ key }) => !MEASURED_VALUE_FIELDS.includes(key) && !explicit[key] && !na.has(key) && metricAuto[key]);
if (autoFilled.length) console.error('[авто] ' + autoFilled.map(({ key }) => `${key}=${metricAuto[key]}`).join(' · '));
const measuredRaw = { 't-code': measured.tCode, 't-review': measured.tReview, rounds: measured.rounds, gates: measured.gates };
const measuredFilled = MEASURED_VALUE_FIELDS.filter((key) => measuredRaw[key] !== null && measuredRaw[key] !== undefined);
if (measuredFilled.length) console.error('[замер] ' + measuredFilled.map((key) => `${key}=${resolved[key]}`).join(' · '));
const metricProblems = validateMetricFields(resolved, { na });
if (metricProblems.length) {
  const missing = metricProblems.filter((p) => p.code === 'missing').map((p) => p.field);
  if (missing.length) {
    const gatesHint = missing.includes('gates') ? ' (гейты: --gates N или stage gates)' : '';
    console.error(`МЕТРИКА НЕПОЛНАЯ: нет ${missing.join(', ')} - дай замер или --na "<поле>: причина"${gatesHint}`);
  }
  for (const p of metricProblems.filter((x) => x.code !== 'missing')) console.error('  • ' + describeProblem(p));
  process.exit(missing.length ? 1 : 4);
}

// k5842: номер итерации уходит в store вместе со строкой метрики (metric.mjs пишет iterations).
const metricArgv = ['--card', card, '--iteration', String(iteration)];
for (const { key } of REQUIRED_FIELDS) {
  if (MEASURED_VALUE_FIELDS.includes(key)) continue;
  if (resolved[key]) metricArgv.push('--' + key, resolved[key]);
}
for (const [field, reason] of na) metricArgv.push('--na', `${field}: ${reason}`);
// Причина отсутствия замера (--na) доходит до metric.mjs и не превращается в число.
for (const [field, reason] of measuredNa) metricArgv.push('--na', `${field}: ${reason}`);
for (const k of ['tree', 'outcome', 'note']) if (get(k)) metricArgv.push('--' + k, get(k));
const flakes = get('flakes') || flakesAuto;
if (flakes) metricArgv.push('--flakes', flakes);
if (stagesNaReason) metricArgv.push('--stages-na', stagesNaReason);
const quote = (s) => (/^[\w./:@,-]+$/.test(s) ? s : '"' + String(s).replace(/"/g, '\\"') + '"');
if (dry) console.log(`[dry-run] ${bundleCommand('cli/metric', metricArgv)}`);
// execFile, а не строка в shell: причина может содержать $, кавычки и обратные слэши.
else execFileSync('node', bundleArgs('cli/metric', metricArgv), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

// 2) мини-ретро
// k2498: без разрешения владельца итерация без гипотезы не закрывается - цитата идёт рядом с причиной.
const noHypothesisLines = noHypothesis
  ? `\n- Без гипотезы: ${noHypothesis.trim()}\n` + (ownerApproval ? `- Владелец разрешил: ${ownerQuote}\n` : `- H не требуется: ${exemptReason}\n`)
  : '';
const stagesNaLines = stagesNaReason
  ? `\n- Этапы не сняты: ${stagesNaReason}${stagesApproval ? ` (разрешение владельца: ${stagesApproval.quote})` : ''}\n`
  : '';
const appliedNow = appliedInIterations(feedbackRows, { iterations: [iteration], cardMap: feedbackCardMap });
const feedbackLine = `\n- Фидбек: применено за итерацию ${iteration}: ${appliedNow.length}${appliedNow.length ? ` (${appliedNow.map((r) => `#${r.n} → ${r.card}`).join(', ')})` : ''}\n`;
// k5842: тело ретро пишется в store (retros), а tasks/retro-log.md получает его рендер.
const gatesLine = gatesRetroLine(gates.source);
const retroBody = `${retro.trim()}\n` + stagesNaLines + noHypothesisLines + feedbackLine + (gatesLine ? gatesLine + '\n' : '');
const retroEntry = { iteration: String(iteration), card, lesson: retroBody, ts: new Date().toISOString() };
if (dry) console.log(`[dry-run] дописал бы в ${FILES.retro}:\n${renderRetroEntry(retroEntry)}`);
else {
  let store;
  try {
    store = openStore();
    recordRetro({ store, entry: retroEntry, paths: FILES });
  } catch (e) {
    console.error('store: ретро не записано: ' + (e?.message || e));
    process.exit(5);
  } finally {
    store?.close();
  }
}

const newHypothesis = get('new-hypothesis');
const prediction = get('prediction');
const observation = get('observation');
const forceHypothesis = get('hypothesis');
let addedH = null;

if (newHypothesis) {
  if (!prediction) {
    console.error('--new-hypothesis требует --prediction "<что предсказываем и по какой метрике>"');
    process.exitCode = 4;
  } else if (loadRegistry().rows.filter((r) => isOpen(r.status)).length >= OPEN_HYPOTHESES_MAX) {
    console.error(`открытых гипотез уже ${OPEN_HYPOTHESES_MAX} (лимит): опиши наблюдение по открытой (--hypothesis H… --observation "…") или дай вердикт: node scripts/hypotheses.mjs verdict …`);
    process.exitCode = 4;
  } else {
    const cycleText = fs.readFileSync(FILES.cycle, 'utf8');
    const dup = duplicateOf(loadRegistry().rows, newHypothesis);
    if (dup) {
      console.error(`гипотеза дословно дублирует ${dup} — дай вердикт или наблюдение по ней: node scripts/hypotheses.mjs verdict ${dup} --status <...> --evidence "…"`);
      process.exitCode = 4;
    } else {
      const ids = [...cycleText.matchAll(/^\|\s*H(\d+)\s*\|/gm)].map((m) => Number(m[1]));
      const next = String(Math.max(0, ...ids) + 1);
      const today = new Date().toISOString().slice(5, 10).split('-').reverse().join('.');
      const rd = `| H${next} | ${today} | ${newHypothesis.trim()} | ${prediction.trim()} | проверяется |`;
      const lines = cycleText.split('\n');
      let lastRow = -1;
      for (let i = 0; i < lines.length; i++) if (/^\|\s*H\d+\s*\|/.test(lines[i])) lastRow = i;
      if (lastRow < 0) {
        console.error('не нашёл реестр гипотез (строки «| Hn |») в ' + FILES.cycle);
        process.exitCode = 4;
      } else {
        lines.splice(lastRow + 1, 0, rd);
        if (dry) console.log(`[dry-run] дописал бы в реестр: ${rd}`);
        else fs.writeFileSync(FILES.cycle, lines.join('\n'), 'utf8');
        addedH = `H${next}`;
        console.log(`новая гипотеза H${next} добавлена в реестр`);
      }
    }
  }
}

// Наблюдение: по явной гипотезе, либо по автоматически выбранной НОВОЙ (не проверявшейся
// в этой итерации). Если новая гипотеза добавлена — наблюдение по ней же имеет смысл только
// в следующем раунде, поэтому выбор идёт среди остальных открытых.
let hypothesis = null;
let hypothesisSource = '';
if (observation) {
  if (forceHypothesis) {
    if (addedH && forceHypothesis === addedH) {
      console.warn(`внимание: наблюдение по только что созданной ${addedH} в той же итерации — это не проверка`);
    }
    hypothesis = forceHypothesis;
    hypothesisSource = 'явно (--hypothesis)';
  } else {
    const picked = pickHypothesis(addedH);
    hypothesis = picked?.id || '';
    hypothesisSource = picked ? `выбрана автоматически (новой в этом раунде не было: последнее наблюдение ${picked.lastObs ?? '—'})` : '';
  }
}
if (observation && hypothesis) {
  const block = `\n- Наблюдение по ${hypothesis} (итерация ${iteration}): ${observation.trim()}\n`;
  if (dry) console.log(`[dry-run] дописал бы в ${FILES.cycle}:${block}`);
  else fs.appendFileSync(FILES.cycle, block);
  console.log(`наблюдение записано по ${hypothesis} — ${hypothesisSource}`);
}

// Главное правило уже проверено в шаге 0 (до записей); здесь только финальное напоминание.
// k2230: наблюдение без записанной гипотезы - формальное, оно НЕ засчитывает итерацию.
if (!addedH && !(observation && hypothesis) && !noHypothesis && !hypothesisExempt) {
  console.error('ИТЕРАЦИЯ НЕ ЗАКРЫТА: нужна новая гипотеза или наблюдение (правило владельца 12.12.2026).');
  process.exitCode = 6;
}
if (observation && !hypothesis && !addedH) {
  console.error('наблюдение не засчитано: открытых гипотез для проверки нет - заведи новую (--new-hypothesis) или закрой итерацию явно: --no-hypothesis "<причина>"');
  process.exitCode = 6;
}
if (noHypothesis) {
  console.warn('итерация закрывается без гипотезы, причина записана в ретро: ' + noHypothesis.trim() + (ownerApproval ? ` (разрешение: ${describeOwnerApproval(ownerApproval)})` : ` (H не требуется: ${exemptReason})`));
}
if (needBig) {
  const block = `\n### Большое ретро после итерации ${iteration} (${new Date().toISOString().slice(0, 10)})\n\n${bigRetro.trim()}\n`;
  if (dry) console.log(`[dry-run] дописал бы в ${FILES.cycle}:\n${block}`);
  else fs.appendFileSync(FILES.cycle, block);
  if (injectFile) {
    try {
      const injectText = fs.readFileSync(injectFile, 'utf8');
      let archiveText = '';
      try {
        archiveText = fs.readFileSync('tasks/archive/improvement-cycle-history.md', 'utf8');
      } catch { /* архива может не быть */ }
      const confirmed = confirmedHypothesisIds({ rows: loadRegistry().rows, archiveText });
      const missing = missingFromInject(confirmed, injectText, readRuleIds());
      if (missing.length) {
        console.warn(`ревизия инжекта не обновлена: подтверждённые H не перенесены: ${missing.join(', ')}`);
      } else {
        const next = injectText.replace(/Ревизия инжекта после итерации:\s*\d+/, `Ревизия инжекта после итерации: ${iteration}`);
        if (next !== injectText) {
          if (dry) console.log(`[dry-run] обновил бы ревизию инжекта: ${iteration}`);
          else {
            fs.writeFileSync(injectFile, next, 'utf8');
            console.log(`ревизия инжекта обновлена: ${iteration}`);
          }
        }
      }
    } catch { /* инжекта нет - не критично */ }
  }
}



// 4) проверка свежести. k2230: свежесть подтверждается записью итерации (k-id коммита есть в
// журнале метрик), а не mtime против коммита: коммит закрытия не должен блокировать сам себя.
function lastCodeCommit() {
  try {
    return {
      ms: Number(run('git log -1 --format=%ct -- src backend scripts').trim()) * 1000,
      message: run('git log -1 --format=%s -- src backend scripts').trim(),
    };
  } catch {
    return { ms: 0, message: '' };
  }
}
const lastCommit = lastCodeCommit();
const filesForFreshness = {};
const journalsNow = readJournalTexts({ root: process.cwd() });
if (journalsNow.available) {
  const lastTs = (rows) => rows.reduce((max, row) => Math.max(max, Date.parse(row.ts ?? '') || 0), 0);
  filesForFreshness[FILES.metrics] = lastTs(journalsNow.metrics);
  filesForFreshness[FILES.retro] = lastTs(journalsNow.retros);
}
const stale = freshnessProblems({
  metricsText: journalsNow.metricsText,
  lastCommitMessage: lastCommit.message,
  lastCommitMs: lastCommit.ms,
  files: filesForFreshness,
});
if (stale.length) {
  console.error('ЗАБЫТО:\n  ' + stale.join('\n  '));
  process.exit(1);
}
// Висящий старт таймера по этой карточке: закрываем только ЗАСТРЯВШИЕ (нет движения
// start/stage/heartbeat дольше staleMin из process-budget.json — тот же порог, что у guard).
// Живой замер (свежий старт или недавний stage/heartbeat) и старты других карточек не трогаем.
const STALE_MIN = processSettings(loadProcessBudget()).staleMin;
try {
  const raw = 'tasks/metrics-raw.jsonl';
  const lines = fs.readFileSync(raw, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const journal = analyzeTimerJournal(lines);
  const now = Date.now();
  const wouldClose = [];
  const keep = [];
  for (const st of journal.openStarts || []) {
    if (!st.agent || st.card !== card) continue;
    const startMs = Date.parse(st.ts);
    if (!Number.isFinite(startMs)) {
      keep.push(`${st.agent} (? мин)`);
      continue;
    }
    const nextStartMs = lines
      .filter((r) => r.kind === 'start' && r.agent === st.agent && Date.parse(r.ts) > startMs)
      .map((r) => Date.parse(r.ts))
      .sort((a, b) => a - b)[0] ?? Infinity;
    const stagesForStart = [];
    let lastMoveMs = startMs;
    for (const r of lines) {
      if (r.agent !== st.agent || (r.kind !== 'stage' && r.kind !== 'heartbeat')) continue;
      const t = Date.parse(r.ts);
      if (!Number.isFinite(t) || t < startMs || t >= nextStartMs || t > now) continue;
      lastMoveMs = Math.max(lastMoveMs, t);
      if (r.kind === 'stage') stagesForStart.push(r);
    }
    const idleMin = (now - lastMoveMs) / 60000;
    if (!Number.isFinite(idleMin) || idleMin <= STALE_MIN) {
      keep.push(`${st.agent} (${Number.isFinite(idleMin) ? Math.round(idleMin) : '?'} мин без движения)`);
      continue;
    }
    const ageMin = (now - startMs) / 60000;
    const stageSec = {};
    for (const r of stagesForStart) {
      stageSec[r.name] = (stageSec[r.name] || 0) + (Number(r.sec) || 0);
    }
    const stageMin = Object.fromEntries(Object.entries(stageSec).map(([k, v]) => [k, Math.round(v / 6) / 10]));
    lines.push({
      kind: 'finish', ts: new Date(now).toISOString(), start_ts: st.ts, card: st.card, role: st.role,
      agent: st.agent, start_lag_min: null, work_min: null, total_min: Math.round(ageMin * 10) / 10,
      stage_min: stageMin, closed_by: 'iteration', outcome: 'закрыто итерацией (просроченный замер)',
    });
    wouldClose.push(`${st.agent} (${Math.round(ageMin)} мин)`);
  }
  if (dry) {
    if (wouldClose.length) console.log(`[dry-run] закрыл бы просроченные замеры: ${wouldClose.join(', ')}`);
    if (keep.length) console.log(`[dry-run] оставил бы свежие замеры: ${keep.join(', ')}`);
  } else if (wouldClose.length) {
    fs.writeFileSync(raw, lines.map((r) => JSON.stringify(r)).join('\n') + '\n');
    console.log(`закрыты просроченные замеры: ${wouldClose.join(', ')}`);
  }
  if (!dry && keep.length) console.warn(`свежие замеры (< ${STALE_MIN} мин) не закрываю - возможно, агент ещё работает: ${keep.join(', ')}`);
} catch { /* журнал таймеров необязателен */ }
/**
 * k4612 (#17): журналы итерации коммитятся сразу после записей.
 * Иначе worktree читает устаревшую копию журналов и получает ложный красный guard.
 * В основной ветке коммит делает оркестратор (правило «не коммить в main»), а не этот скрипт.
 */
function commitJournals() {
  try {
    const journals = [...JOURNAL_FILES, ...(injectFile ? [injectFile] : [])];
    const files = journals.filter((f) => fs.existsSync(f));
    const changed = execFileSync('git', ['status', '--porcelain', '--', ...files], { encoding: 'utf8' })
      .split(/\r?\n/).filter(Boolean).map((l) => l.slice(3).trim());
    let branch = '';
    try { branch = execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim(); } catch { branch = ''; }
    let pool = '';
    try { pool = poolBranch(); } catch { pool = ''; }
    const plan = journalCommitPlan({ changed, branch, poolBranch: pool, journalFiles: journals });
    if (!plan.commit) {
      console.log('журналы: ' + plan.reason);
      return;
    }
    execFileSync('git', ['add', '--', ...plan.files], { encoding: 'utf8' });
    execFileSync('git', ['commit', '-m', journalCommitMessage({ card, iteration })], { encoding: 'utf8' });
    console.log(`журналы закоммичены (${branch}): ${plan.files.join(', ')}`);
  } catch (e) {
    console.warn('журналы не закоммичены: ' + String(e?.stderr || e?.message || e).trim().split(/\r?\n/).slice(-3).join(' '));
  }
}

/** Откат незакрытой итерации: файлы из снимка и строки этой итерации из store (иначе повтор даст дубль). */
function rollbackWrites() {
  if (dry) return;
  let store = null;
  try {
    store = openStore();
    rollbackIteration({ snapshot, store, iteration });
  } catch (e) {
    console.warn('store: записи итерации не откатились: ' + (e?.message || e));
    rollbackIteration({ snapshot, iteration });
  } finally {
    store?.close();
  }
}

/** Финальный guard: чисто - коммитим журналы, долг итераций - сохраняем записи, иначе откат. */
const runGuard = () => {
  let output = '';
  let failed = false;
  try {
    const guardArgs = ['--strict', '--closing-card', card, '--closing-iteration', iteration];
    // k6010: владелец разрешил закрытие legacy-замеров без именованных этапов.
    if (stagesApproval?.ok) guardArgs.push('--stages-na-approved');
    output = execSync(bundleCommand('guard/cli', guardArgs), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    failed = true;
    output = String((e && e.stdout) || '') + String((e && e.stderr) || '');
  }
  const outcome = guardOutcome({ ok: !failed, output, isDebtOnly: onlyIterationDebt });
  if (outcome.status === 'red') {
    rollbackWrites();
    console.error('guard НЕ чист — итерация НЕ закрыта' + (dry ? '' : ': записи откатаны, повтор безопасен') + '. Разберись с замечаниями:\n' + guardFailureExcerpt(outcome.excerpt));
    process.exit(1);
  }
  if (outcome.status === 'iteration-debt') {
    console.warn(`итерация ${iteration}: метрика и ретро записаны; guard красный ТОЛЬКО по долгу итераций (записи сохранены, не откачены)`);
    commitJournals();
    return;
  }
  const first = String(output || '').trim().split('\n')[0];
  console.log(`итерация ${iteration}: метрика и ретро записаны${needBig ? ', большое ретро тоже' : ''} — журналы свежее кода; guard --strict чист${first ? ' (' + first + ')' : ''}`);
  commitJournals();
};
runIterationTail({
  rebuildDashboard: () => {
    try {
      execSync(bundleCommand('cli/dashboard', ['--write']), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      console.warn('дашборд не пересобрался: ' + String((e && e.message) || e).slice(0, 300));
    }
  },
  runGuard,
});
