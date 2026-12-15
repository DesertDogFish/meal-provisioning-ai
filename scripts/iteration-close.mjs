// Закрытие итерации: одной командой пишет метрику и мини-ретро, и НЕ ДАЁТ забыть.
//
//   node scripts/iteration-close.mjs --card k1651 --t-code 22 --t-review 14 \
//     --retro "шаг 5 сдан; study 4 мин, потому что карта файлов была в брифе"
//
// Что делает:
//   0) k2498: --no-hypothesis требует прямого разрешения владельца (--owner-ok "цитата"
//      или запись tmp/owner-approvals.json {card, at, quote}) - иначе exit 4 до записей;
//   1) дописывает строку в tasks/metrics-log.md (через scripts/metric.mjs);
//   2) дописывает запись в tasks/retro-log.md;
//   3) каждые 5 итераций (по числу записей метрик) требует --big-retro и пишет
//      сводку в tasks/improvement-cycle.md;
//   4) ПРОВЕРЯЕТ, что оба файла свежее последнего коммита кода: если нет — exit 1
//      с перечнем того, что забыто;
//   0б) ПРОВЕРЯЕТ гейт фидбека агентов ДО записей (k3532): совет без исхода старше окна
//      или открытых больше порога → exit 7 с командами триажа.
//
// Зачем: двадцать итераций подряд я забывал вести журналы, и «улучшение процессов»
// превращалось в пересказ по памяти. Проверка свежести делает память ненужной.

import fs from 'node:fs';
import { execFileSync, execSync } from 'node:child_process';

import { guardFailureExcerpt, runIterationTail } from './lib/iteration-tail.mjs';
import { duplicateOf, loadRegistry } from './lib/hypothesis-registry.mjs';

import { scanCommits } from './lib/git-scan.mjs';
import { REQUIRED_FIELDS, describeProblem, parseNaSpecs, validateMetricFields } from './lib/metrics-fields.mjs';
import { lastStartForCard, parseRawRecords, reviewerMinutesForCard, stagesForCard } from './lib/metrics-raw.mjs';
import { parseReviewLog, reviewAutoForCard } from './lib/reviews-log.mjs';
import { onlyIterationDebt } from './lib/guard-verdict.mjs';
import { freshnessProblems } from './lib/iteration-freshness.mjs';
// k2914: правила вынесены в scripts/rules - iteration-close больше не держит свои копии.
import { analyzeIterations } from './rules/iteration-log.mjs';
import { analyzeTimerJournal } from './rules/timer-journal.mjs';
import { confirmedHypothesisIds, missingFromInject, readRuleIds } from './rules/inject-sync.mjs';
import { VERDICT_N } from './lib/hypothesis-machine.mjs';
import { loadProcessBudget, processSettings } from './process-budget.mjs';
import { appliedInIterations, cardIterations, gateProblems, parseFeedback, readRegistry } from './lib/feedback-registry.mjs';

const args = process.argv.slice(2);
const get = (k, def = '') => {
  const i = args.indexOf('--' + k);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def;
};
const flag = (k) => args.includes('--' + k);
// Повторяемые флаги (--na): один флаг - несколько значений.
const getAll = (k) => args.reduce((acc, a, i) => (a === '--' + k && args[i + 1] && !args[i + 1].startsWith('--') ? [...acc, args[i + 1]] : acc), []);

const FILES = {
  metrics: 'tasks/metrics-log.md',
  retro: 'tasks/retro-log.md',
  cycle: 'tasks/improvement-cycle.md',
};
const card = get('card');
const retro = get('retro');
const bigRetro = get('big-retro');
if (!card || !retro) {
  console.error('нужны --card <id> и --retro "<что узнали>"');
  process.exit(2);
}

// nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- dev-скрипт: команды - node scripts/*.mjs из констант
const run = (cmd) => execSync(cmd, { stdio: 'pipe', encoding: 'utf8' });
const dry = flag('dry-run');
// Снимок журналов ДО записей: если финальный guard не чист, всё откатывается. Иначе совет
// «повтори» после провала создаёт дубль итерации (случилось на итерации 61, 12.12.2026).
const snapshot = new Map();
if (!dry) {
  for (const f of [...Object.values(FILES), 'tasks/metrics-raw.jsonl', 'scripts/inject-template.md']) {
    try {
      snapshot.set(f, fs.readFileSync(f));
    } catch {
      snapshot.set(f, null);
    }
  }
}
const countMetrics = () => fs.readFileSync(FILES.metrics, 'utf8').split('\n').filter((l) => /^\|\s*\d{4}-\d{2}-\d{2}\s*\|\s*k\d+/.test(l)).length;
const countRetro = () => (fs.readFileSync(FILES.retro, 'utf8').match(/^## Итерация \d+/gm) || []).length;
// Номер итерации: единый источник — scripts/iterations.mjs (он умеет суффиксы 13b/14b и
// не даёт двум раундам получить один номер). Фолбэк — старый подсчёт, если скрипта нет.
function nextIteration() {
  try {
    // k2914: тот же разбор номеров, что у iterations.mjs/drift/guard (scripts/rules/iteration-log.mjs).
    const it = analyzeIterations(fs.readFileSync(FILES.retro, 'utf8'));
    // last — максимальное ЧИСЛО в заголовках; следующий раунд всегда last+1,
    // а не count: при вставленных задним числом записях count может быть меньше last.
    if (Number.isFinite(it.last) && it.last > 0) return it.last + 1;
  } catch {
    /* нет ретро — падаем на счётчики */
  }
  return Math.max(countMetrics(), countRetro()) + 1;
}
const iteration = nextIteration();

/**
 * Выбор гипотезы для этого раунда: та же логика, что в brief.mjs — каждый раунд НОВАЯ гипотеза.
 * Приоритет: кто дольше не проверялся → у кого меньше наблюдений. Так одна гипотеза не
 * набирает концентрию наблюдений, пока остальные стоят (случай H18 против H20–H25).
 */
function pickHypothesis(exclude) {
  try {
    const h = JSON.parse(run('node scripts/hypotheses.mjs --json'));
    const NEED = VERDICT_N;
    // «Новой в раунде» считается та, что дольше всех не проверялась; только что созданную
    // в этом же раунде исключаем — наблюдение по ней в ту же итерацию проверкой не является.
    const open = (h.open || []).filter(
      (o) => ['движется', 'буксует', 'нет данных', 'новая'].includes(o.state) && o.id !== exclude,
    );
    const incomplete = open.filter((o) => (o.n || 0) < NEED);
    const pool = incomplete.length ? incomplete : open;
    const pick = pool
      .map((o) => ({ ...o, last: o.lastObs ?? -1 }))
      .sort((a, b) => a.last - b.last || (a.n || 0) - (b.n || 0) || String(a.id).localeCompare(String(b.id)))[0];
    // Возвращаем объект: вызывающему нужен lastObs для понятного сообщения.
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

// 0) ПРАВИЛО ВЛАДЕЛЬЦА (12.12.2026): каждая итерация приносит либо НОВУЮ гипотезу,
// либо проверку (наблюдение) по гипотезе, которая в этом раунде ещё не проверялась.
// k2230: если проверять нечего (пул исчерпан) - явный режим --no-hypothesis с причиной,
// а не формальное наблюдение, надувающее n.
// Проверяем ДО любых записей: иначе метрика и ретро уже дописаны, и «отказ» ничего не значит.
const noHypothesis = get('no-hypothesis');
if (flag('no-hypothesis') && !noHypothesis) {
  console.error('--no-hypothesis требует причину: --no-hypothesis "почему проверять нечего" (причина попадёт в ретро)');
  process.exit(4);
}
if (noHypothesis && (get('new-hypothesis') || get('observation'))) {
  console.error('--no-hypothesis не сочетается с --new-hypothesis/--observation: это режим «проверять нечего»');
  process.exit(4);
}
// k2498: режим «проверять нечего» открывается только по прямой просьбе владельца.
// Разрешение - цитата в --owner-ok или запись tmp/owner-approvals.json {card, at, quote}.
// Проверяем ДО записей: иначе отказ ничего не значит - метрика и ретро уже дописаны.
const ownerOk = get('owner-ok').trim();
function findOwnerApproval() {
  if (ownerOk) return { quote: ownerOk, source: '--owner-ok' };
  try {
    const raw = JSON.parse(fs.readFileSync('tmp/owner-approvals.json', 'utf8'));
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.approvals) ? raw.approvals : raw?.card ? [raw] : [];
    const mine = list
      .filter((r) => r && r.card === card && typeof r.quote === 'string' && r.quote.trim())
      .sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
    return mine.length ? { quote: mine[0].quote.trim(), source: 'tmp/owner-approvals.json' } : null;
  } catch {
    return null;
  }
}
const ownerApproval = noHypothesis ? findOwnerApproval() : null;
if (noHypothesis && !ownerApproval) {
  console.error('--no-hypothesis без прямого разрешения владельца запрещён: сначала спроси владельца.');
  console.error('  передай цитату: --owner-ok "<цитата разрешения>"');
  console.error('  или запись: tmp/owner-approvals.json [{"card":"k…","at":"…","quote":"…"}]');
  process.exit(4);
}
const ownerQuote = ownerApproval ? ownerApproval.quote.replace(/\s+/g, ' ').trim() : '';
if (!get('new-hypothesis') && !get('observation') && !noHypothesis) {
  console.error('ИТЕРАЦИЯ НЕ ЗАКРЫТА: нужна новая гипотеза или наблюдение (правило владельца 12.12.2026).');
  console.error('  new H:    --new-hypothesis "…" --prediction "…"');
  console.error('  проверка: --observation "…"   (гипотеза выберется сама — та, что давно не проверялась)');
  console.error('  нечего проверять: --no-hypothesis "причина" (пул исчерпан - причина уйдёт в ретро)');
  console.error('  посмотреть, что открыто: node scripts/hypotheses.mjs');
  process.exit(6);
}
if (get('new-hypothesis') && !get('prediction')) {
  console.error('--new-hypothesis требует --prediction "<что предсказываем и по какой метрике>"');
  process.exit(4);
}
// k2042: n=4 - пора вердикт, а не 5-е наблюдение. Проверяем ДО записей: иначе
// метрика и ретро уже дописаны, а отказ ничего не значит.
if (!get('new-hypothesis') && get('observation')) {
  const forced = get('hypothesis');
  const picked = forced ? { id: forced } : pickHypothesis(null);
  // k2230: наблюдение засчитывается, только если гипотеза реально открыта.
  if (!picked?.id) {
    console.error('наблюдение не засчитано: открытых гипотез для проверки нет - заведи новую (--new-hypothesis) или закрой итерацию явно: --no-hypothesis "<причина>"');
    process.exit(6);
  }
  let n = null;
  let known = null;
  try {
    const h = JSON.parse(run('node scripts/hypotheses.mjs --json'));
    const found = (h.open || []).find((o) => o.id === picked.id);
    n = found?.n ?? null;
    known = Boolean(found);
  } catch { /* нет прибора - не блокируем */ }
  if (forced && known === false) {
    console.error(`наблюдение не засчитано: ${forced} нет среди открытых гипотез - формальная запись не проверяет ничего`);
    process.exit(6);
  }
  if (n !== null && n >= 4) {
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
  try { for (const [k, v] of cardIterations(fs.readFileSync(FILES.retro, 'utf8'))) map.set(k, v); } catch { /* ретро ещё нет */ }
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
    if (fs.existsSync('scripts/feedback-verify.mjs')) stale = JSON.parse(run('node scripts/feedback-verify.mjs --json')).stale || [];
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
// k2501: обязательный минимум полей - проверяется ДО записей. Отказ после записи
// ничего не значит: журналы уже изменены. Все недостающие поля перечисляются сразу.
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

// k2157: --auto-scan - файлы и строки из git по коммитам с k-id карточки, ручных чисел не нужно.
const auto = args.includes('--auto-scan') ? scanCommits(run, card) : null;
if (auto) console.error(`[auto-scan] коммитов ${auto.commits}: файлов ${auto.files}, строк ${auto.lines}`);
// k2501: автосбор из журналов - только реально записанные там числа, без догадок.
// metrics-raw.jsonl даёт гейты (stage gates) и модель (последний start), reviews.jsonl -
// минуты ревью и раунды, e2e/flakes.json - известные флейки в карантине.
let rawRecords = [];
try { rawRecords = parseRawRecords(fs.readFileSync('tasks/metrics-raw.jsonl', 'utf8')); } catch { /* журнала нет - авто пустое */ }
let reviewRecords = [];
try { reviewRecords = parseReviewLog(fs.readFileSync('tasks/reviews.jsonl', 'utf8')); } catch { /* журнала нет - авто пустое */ }
const reviewAuto = reviewAutoForCard(reviewRecords, card);
const stagesOfCard = stagesForCard(rawRecords, card);
// process-14.12: этапы обязательны. Нет stage-записей по карточке — «не применимо»
// принимается только с прямым разрешением владельца (--owner-ok), а не с отговоркой.
let stagesApproval = null;
if (!stagesOfCard.length) {
  const approval = findOwnerApproval();
  stagesApproval = approval;
  if (!approval) {
    console.error('ЭТАПЫ НЕ СНЯТЫ: по карточке ' + card + ' нет stage-записей в tasks/metrics-raw.jsonl.');
    console.error('  запиши этапы: node scripts/agent-timer.mjs start … (если ещё нет) и stage --agent <имя> --name <этап> --mode <режим> --sec <сек>');
    console.error('  либо с разрешения владельца: --stages-na "<причина>" --owner-ok "<цитата>"');
    process.exit(4);
  }
  console.warn('этапы не сняты по разрешению владельца: ' + approval.quote);
}
const gatesAuto = stagesOfCard.filter((s) => s.name === 'gates').length;
const modelAuto = lastStartForCard(rawRecords, card)?.model || '';
function quarantineCount() {
  try {
    const data = JSON.parse(fs.readFileSync('e2e/flakes.json', 'utf8'));
    const list = Array.isArray(data?.quarantine) ? data.quarantine : [];
    return list.length ? String(list.length) : '';
  } catch { return ''; }
}
const flakesAuto = quarantineCount();

// Явный флаг сильнее авто; явная причина сильнее авто, но не явного значения
// (значение и причина одного поля вместе - ошибка, её ловит validateMetricFields).
const explicit = {
  't-code': get('t-code'), 't-review': get('t-review'), files: get('files'), lines: get('lines'),
  rounds: get('rounds'), gates: get('gates'), model: get('model'), kind: get('kind'),
};
const autoValues = {
  't-review': reviewAuto.tReview || (reviewerMinutesForCard(rawRecords, card) != null ? String(reviewerMinutesForCard(rawRecords, card)) : ''),
  // 0 коммитов - это не «0 файлов»: ничего не просканировано, поле остаётся незаполненным.
  files: auto && auto.commits ? String(auto.files) : '',
  lines: auto && auto.commits ? String(auto.lines) : '',
  rounds: reviewAuto.rounds || '',
  gates: gatesAuto ? String(gatesAuto) : '',
  model: modelAuto,
};
const resolved = {};
for (const { key } of REQUIRED_FIELDS) resolved[key] = na.has(key) ? explicit[key] : explicit[key] || autoValues[key] || '';
const autoFilled = REQUIRED_FIELDS.filter(({ key }) => !explicit[key] && !na.has(key) && autoValues[key]);
if (autoFilled.length) console.error('[авто] ' + autoFilled.map(({ key }) => `${key}=${autoValues[key]}`).join(' · '));
const metricProblems = validateMetricFields(resolved, { na });
if (metricProblems.length) {
  console.error('МЕТРИКА НЕПОЛНАЯ: итерация не закрыта, журналы не тронуты.');
  for (const p of metricProblems) console.error('  • ' + describeProblem(p));
  console.error('  автоисточники: files/lines - --auto-scan; t-review/rounds - tasks/reviews.jsonl; gates - stage gates; model - start; flakes - e2e/flakes.json');
  process.exit(4);
}

const metricArgv = ['--card', card];
for (const { key } of REQUIRED_FIELDS) if (resolved[key]) metricArgv.push('--' + key, resolved[key]);
for (const [field, reason] of na) metricArgv.push('--na', `${field}: ${reason}`);
for (const k of ['tree', 'outcome', 'note']) if (get(k)) metricArgv.push('--' + k, get(k));
const flakes = get('flakes') || flakesAuto;
if (flakes) metricArgv.push('--flakes', flakes);
if (stagesNaReason) metricArgv.push('--stages-na', stagesNaReason);
const quote = (s) => (/^[\w./:@,-]+$/.test(s) ? s : '"' + String(s).replace(/"/g, '\\"') + '"');
if (dry) console.log(`[dry-run] node scripts/metric.mjs ${metricArgv.map(quote).join(' ')}`);
// execFile, а не строка в shell: причина может содержать $, кавычки и обратные слэши.
else execFileSync('node', ['scripts/metric.mjs', ...metricArgv], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

// 2) мини-ретро
// k2498: без разрешения владельца итерация без гипотезы не закрывается - цитата идёт рядом с причиной.
const noHypothesisLines = noHypothesis
  ? `\n- Без гипотезы: ${noHypothesis.trim()}\n- Владелец разрешил: ${ownerQuote}\n`
  : '';
// k2501: «этапов нет» - с причиной, и причина остаётся в ретро, а не только в заметке метрики.
const stagesNaLines = stagesNaReason
  ? `\n- Этапы не сняты: ${stagesNaReason}${stagesApproval ? ` (разрешение владельца: ${stagesApproval.quote})` : ''}\n`
  : '';
// k3532: метрика применения фидбека - в журнале итерации, а не только в дашборде.
const appliedNow = appliedInIterations(feedbackRows, { iterations: [iteration], cardMap: feedbackCardMap });
const feedbackLine = `\n- Фидбек: применено за итерацию ${iteration}: ${appliedNow.length}${appliedNow.length ? ` (${appliedNow.map((r) => `#${r.n} → ${r.card}`).join(', ')})` : ''}\n`;
const retroBlock = `\n## Итерация ${iteration} · ${card}\nСнято: ${new Date().toISOString()}\n\n${retro.trim()}\n` + stagesNaLines + noHypothesisLines + feedbackLine;
if (dry) console.log(`[dry-run] дописал бы в ${FILES.retro}:\n${retroBlock}`);
else fs.appendFileSync(FILES.retro, retroBlock);

// 3) ГИПОТЕЗА КАЖДУЮ ИТЕРАЦИЮ (требование владельца 12.12.2026):
// итерация не закрывается, если в ней нет НИ новой гипотезы, НИ наблюдения по
// ещё непроверявшейся гипотезе. Раньше и то и другое было необязательным, и получалось
// «новая проверка раз в год»: H18 копила наблюдения, а H20–H25 стояли без проверки.
const newHypothesis = get('new-hypothesis');
const prediction = get('prediction');
const observation = get('observation');
const forceHypothesis = get('hypothesis');
let addedH = null;

if (newHypothesis) {
  if (!prediction) {
    console.error('--new-hypothesis требует --prediction "<что предсказываем и по какой метрике>"');
    process.exitCode = 4;
  } else {
    const cycleText = fs.readFileSync(FILES.cycle, 'utf8');
    // process-14.12 (P1-2): дубли по тексту не создаём — вместо третьей копии той же гипотезы
    // даём вердикт по уже существующей (номер выдаёт машина, но содержимое не дублируем).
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
if (!addedH && !(observation && hypothesis) && !noHypothesis) {
  console.error('ИТЕРАЦИЯ НЕ ЗАКРЫТА: нужна новая гипотеза или наблюдение (правило владельца 12.12.2026).');
  process.exitCode = 6;
}
if (observation && !hypothesis && !addedH) {
  console.error('наблюдение не засчитано: открытых гипотез для проверки нет - заведи новую (--new-hypothesis) или закрой итерацию явно: --no-hypothesis "<причина>"');
  process.exitCode = 6;
}
if (noHypothesis) {
  console.warn('итерация закрывается без гипотезы, причина записана в ретро: ' + noHypothesis.trim() + ` (разрешение: ${ownerApproval.source})`);
}
if (needBig) {
  const block = `\n### Большое ретро после итерации ${iteration} (${new Date().toISOString().slice(0, 10)})\n\n${bigRetro.trim()}\n`;
  if (dry) console.log(`[dry-run] дописал бы в ${FILES.cycle}:\n${block}`);
  else fs.appendFileSync(FILES.cycle, block);
  // k2042: ревизия инжекта - не церемония. Номер обновляем сами, но только когда все
  // подтверждённые H (живой реестр + архив) реально упомянуты в инжекте.
  try {
    const injectPath = 'scripts/inject-template.md';
    const injectText = fs.readFileSync(injectPath, 'utf8');
    // k2573/k2914: живой реестр и архив разбирает одно правило с guard и drift
    // (scripts/rules/inject-sync.mjs); «подтверждена» ищем в статусе, а не в доказательстве.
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
          fs.writeFileSync(injectPath, next, 'utf8');
          console.log(`ревизия инжекта обновлена: ${iteration}`);
        }
      }
    }
  } catch { /* инжекта нет - не критично */ }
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
for (const [name, file] of Object.entries(FILES)) {
  if (name === 'cycle' && !needBig) continue;
  try { filesForFreshness[file] = fs.statSync(file).mtimeMs; } catch { /* файла нет - другой шаг скажет */ }
}
const stale = freshnessProblems({
  metricsText: fs.readFileSync(FILES.metrics, 'utf8'),
  lastCommitMessage: lastCommit.message,
  lastCommitMs: lastCommit.ms,
  files: filesForFreshness,
});
if (stale.length) {
  console.error('ЗАБЫТО:\n  ' + stale.join('\n  '));
  process.exit(1);
}
// Висящий старт таймера по этой карточке: закрываем только ЗАСТРЯВШИЕ (старше staleMin
// из process-budget.json — тот же порог, что у guard). Свежий старт может быть живым
// агентом на этой же карточке: молчаливое закрытие обнуляло его минуты и прятало работу.
const STALE_MIN = processSettings(loadProcessBudget()).staleMin;
try {
  const raw = 'tasks/metrics-raw.jsonl';
  const lines = fs.readFileSync(raw, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  // k2914: открытые замеры - одним правилом с guard/drift/spawn-guard (scripts/rules/timer-journal.mjs).
  const journal = analyzeTimerJournal(lines);
  const now = Date.now();
  const wouldClose = [];
  const keep = [];
  for (const [, starts] of journal.openByAgent) {
    const st = starts[starts.length - 1]; // LIFO: finish закрывает последний start агента
    if (st.card !== card) continue;
    const ageMin = (now - Date.parse(st.ts)) / 60000;
    if (!Number.isFinite(ageMin) || ageMin <= STALE_MIN) {
      keep.push(`${st.agent} (${Number.isFinite(ageMin) ? Math.round(ageMin) : '?'} мин)`);
      continue;
    }
    const stageSec = {};
    for (const r of lines) {
      if (r.kind !== 'stage' || r.agent !== st.agent || Date.parse(r.ts) < Date.parse(st.ts)) continue;
      stageSec[r.name] = (stageSec[r.name] || 0) + (Number(r.sec) || 0);
    }
    const stageMin = Object.fromEntries(Object.entries(stageSec).map(([k, v]) => [k, Math.round(v / 6) / 10]));
    lines.push({ kind: 'finish', ts: new Date().toISOString(), card: st.card, role: st.role, agent: st.agent, start_lag_min: null, work_min: null, total_min: Math.round(ageMin * 10) / 10, stage_min: stageMin, outcome: 'закрыто итерацией (просроченный замер)' });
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
// k2244: хвост закрытия вынесен в функции под тест (scripts/lib/iteration-tail.test.mjs):
// порядок «дашборд → guard» и условие галочки дашборда.
const runGuard = () => {
// Жёсткое правило владельца (11.12.2026): итерация не считается закрытой, пока guard не чист.
// Причина правила: guard гонялся «периодически» и на последних итерациях его забывали -
// теперь забыть нельзя, потому что закрытие без него падает.
try {
  // --closing-card: guard проверит, что у закрываемой итерации есть этапы (k1893).
  let g = '';
  let debtOnly = false;
  try {
    g = execSync(`node scripts/guard.mjs --strict --closing-card ${card}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    const out = String((e && e.stdout) || '') + String((e && e.stderr) || '');
    // k2230: долг итераций погашается самим закрытием - игнорируем ТОЛЬКО класс «итерации».
    // k2294: решение об откате принимается ЗДЕСЬ. Раньше ошибка проглатывалась, а внешний catch
    // откатывал журналы и печатал «guard чист» с exit 0 - записи терялись молча.
    if (!onlyIterationDebt(out)) {
      for (const [f, buf] of snapshot) {
        try {
          if (buf === null) fs.unlinkSync(f);
          else fs.writeFileSync(f, buf);
        } catch { /* откат не должен скрывать исходную причину */ }
      }
      console.error('guard НЕ чист — итерация НЕ закрыта' + (dry ? '' : ': записи откатаны, повтор безопасен') + '. Разберись с замечаниями:\n' + guardFailureExcerpt(out));
      process.exit(1);
    }
    debtOnly = true;
    g = out.split('\n').filter((l) => /итерации/.test(l)).join('\n');
  }
  if (debtOnly) {
    console.warn(`итерация ${iteration}: метрика и ретро записаны; guard красный ТОЛЬКО по долгу итераций (записи сохранены, не откачены)`);
    return;
  }
  const first = String(g || '').trim().split('\n')[0];
  console.log(`итерация ${iteration}: метрика и ретро записаны${needBig ? ', большое ретро тоже' : ''} — журналы свежее кода; guard --strict чист${first ? ' (' + first + ')' : ''}`);
} catch (e) {
  const out = String((e && e.stdout) || '') + String((e && e.stderr) || '');
  for (const [f, buf] of snapshot) {
    try {
      if (buf === null) fs.unlinkSync(f);
      else fs.writeFileSync(f, buf);
    } catch { /* откат не должен скрывать исходную причину */ }
  }
  console.error('guard НЕ чист — итерация НЕ закрыта' + (dry ? '' : ': записи откатаны, повтор безопасен') + '. Разберись с замечаниями:\n' + guardFailureExcerpt(out));
  process.exit(1);
}
};
runIterationTail({
  rebuildDashboard: () => {
    try {
      execSync('node scripts/dashboard.mjs --write', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      console.warn('дашборд не пересобрался: ' + String((e && e.message) || e).slice(0, 300));
    }
  },
  runGuard,
});
