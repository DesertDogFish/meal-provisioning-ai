#!/usr/bin/env node
// Один прогон — все расхождения между источниками правды.
//
//   node scripts/drift.mjs              отчёт и вопрос по каждому классу, ничего не меняется
//   node scripts/drift.mjs --json       для guard
//   node scripts/drift.mjs --statuses   только доска ↔ Status файлов задач
//
// Четыре класса:
//   1. доска  ↔ «Status:» в tasks/*.md          (карточка говорит одно, файл — другое)
//   2. ретро  ↔ метрики                          (номер итерации без строки в журнале и наоборот)
//   3. реестр гипотез ↔ инжект                   (какие подтверждённые H не дошли до брифов)
//   4. метрики ↔ сырой журнал                    (строки «~» без замера)
//
// Принцип: скрипт НИЧЕГО не решает сам. Где выбор (колонка правильная или Status), он печатает
// вопрос и команды, а не берёт сторону. Единственное действие — --statuses печатает список
// к выравниванию; применять его — решение оркестратора.
//
// k2914: это ЕДИНСТВЕННАЯ точка отчёта о расхождениях. Сами правила живут в scripts/rules/*.mjs
// (их же используют guard, spawn-guard и iteration-close), а guard читает buildDriftReport()
// отсюда, а не перепроверяет доску/журналы своими копиями.

import { pathToFileURL } from 'node:url';

import { boardPath } from './board.mjs';
import { dispatchedAgents, readMetricsRawJournal } from './metrics-raw.mjs';
import { resolveProjectFile } from '../../session-files.mjs';
import { readLiveAgentsSnapshot } from '../../live-agents-snapshot.mjs';
import { injectDeadIds } from './inject-hygiene.mjs';
import { loadRegistry } from './hypothesis-registry.mjs';
import { readHypothesisRegistry } from '../../services/hypotheses.mjs';
import { analyzeIterations } from '../rules/iteration-log.mjs';
import { injectSyncReport, readRuleIds } from '../rules/inject-sync.mjs';
import { boardStatusDrift } from '../rules/task-status.mjs';
import { openTimerSummary } from '../rules/timer-journal.mjs';
import { loadProcessBudget, processSettings } from './process-budget.mjs';
import { productFile } from '../../runtime-paths.mjs';
import { mainProjectRoot, projectFs, projectRoot } from '../context.mjs';
import { readMeasurementStates } from './measurement-pauses.mjs';
import { isKnowledgeArchived } from '../../process/knowledge-archive.mjs';
import { readJournalTexts } from '../../services/iteration-journal.mjs';

let argv = process.argv.slice(2);
const has = (f) => argv.includes('--' + f);

const readIf = (p) => {
  try {
    return projectFs.readFileSync(p, 'utf8');
  } catch {
    return null;
  }
};

/** Файл задачи как он есть в проекте: в worktree незатронутые файлы - из главного checkout (k3949). */
const readTaskFile = (p) => readIf(resolveProjectFile(p));

/** Журналы итераций из store (k5887): markdown - рендер, не источник. */
const readJournals = () => readJournalTexts({ root: projectRoot() });

function driftBoard(boardFile = boardPath()) {
  const raw = readIf(boardFile);
  if (raw == null) return { error: 'файл доски не читается' };
  let board;
  try {
    board = JSON.parse(raw);
  } catch (e) {
    return { error: 'файл доски невалидный JSON: ' + e.message };
  }
  return boardStatusDrift(board, { readFile: readTaskFile });
}

function driftIterations() {
  const journals = readJournals();
  if (!journals.available) return { error: 'нет store журналов итераций' };
  const retro = journals.retroText;
  const a = analyzeIterations(retro);
  const metrics = journals.metricsText;
  const metricsRows = metrics.split(/\r?\n/).filter((l) => /^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(l)).length;
  return {
    entries: a.entriesCount,
    unique: a.unique,
    uniqueLabels: a.uniqueLabels,
    dups: a.dups,
    dupsLabels: a.dupsLabels,
    gaps: a.gaps,
    outOfOrder: a.outOfOrder,
    metricsRows,
    last: a.last,
  };
}

function driftInject() {
  // k5896: гипотезы/теории в экспорт-архиве - не действующие сущности, сверять инжект не с чем.
  if (isKnowledgeArchived({ fs: projectFs })) return { archived: true, confirmed: 0, missing: [], dead: [], rev: 0, listed: 0 };
  const injectFile = productFile('inject-template.md');
  const inject = injectFile ? readIf(injectFile) : null;
  if (inject == null) return { error: 'нет инжекта' };
  // k5887: реестр H - из store; Markdown - только пока store пуст (переходный фолбэк).
  // Store с H не требует файла: текст для разбора наблюдений строится из записей.
  let rows;
  let cycle;
  const stored = readHypothesisRegistry({ root: projectRoot() });
  if (stored) {
    rows = stored.rows;
    cycle = stored.mdText;
  } else {
    cycle = readIf('tasks/improvement-cycle.md');
    if (cycle == null) return { error: 'нет реестра или инжекта' };
    try {
      rows = loadRegistry().rows;
    } catch {
      rows = [];
    }
  }
  const archiveText = readIf('tasks/archive/improvement-cycle-history.md') || '';
  const ruleIds = readRuleIds();
  const sync = injectSyncReport({ rows, archiveText, injectText: inject, ruleIds });
  const observed = new Set([...cycle.matchAll(/Наблюдение по (H\d+)\s*\(итерация\s+\d+\)/g)].map((x) => x[1]));
  const currentIteration = analyzeIterations(readJournals().retroText).last;
  const dead = injectDeadIds({ injectText: inject, rows, observedIds: observed, currentIteration });
  return { confirmed: sync.confirmed, missing: sync.missing, dead, rev: sync.rev, listed: sync.listed };
}

function driftMetrics() {
  const metrics = readJournals().metricsText;
  const rows = metrics.split(/\r?\n/).filter((l) => /^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(l));
  const approximate = rows.filter((l) => /^\|[^|]*\|[^|]*\|\s*~/.test(l)).length;
  // Живость - тем же порогом, что у guard: один разбор журнала, а не второй цикл.
  const records = readMetricsRawJournal().records;
  // k5890: живой субагент сессии DSH (снимок плагина) - тоже признак live,
  // как и активный dispatch; для отсутствующих в сессии остаётся порог по давности.
  const sessionLiveAgents = readLiveAgentsSnapshot({ root: mainProjectRoot() });
  const activeAgents = new Set([...dispatchedAgents(records), ...sessionLiveAgents]);
  // k5930: замер на паузе (стоп агента без Done) - не мёртвый старт.
  const { pausedAgents } = readMeasurementStates();
  const journal = openTimerSummary(records, {
    staleMin: processSettings(loadProcessBudget()).staleMin,
    activeAgents,
    pausedAgents,
  });
  return {
    rows: rows.length,
    approximate,
    starts: journal.starts,
    finishes: journal.finishes,
    open: journal.open,
    openByCard: journal.openByCard,
    openLive: journal.live,
    openStale: journal.stale,
    openPaused: journal.paused,
    liveByCard: journal.liveByCard,
    staleByCard: journal.staleByCard,
    pausedByCard: journal.pausedByCard,
  };
}

/** Машиночитаемый отчёт: единственный вход для guard и других потребителей. */
export function buildDriftReport({ boardFile = boardPath() } = {}) {
  return {
    board: driftBoard(boardFile),
    iterations: driftIterations(),
    inject: driftInject(),
    metrics: driftMetrics(),
  };
}

function printReport(report) {
  let problems = 0;

  console.log('=== 1. доска ↔ Status: файлов задач');
  if (report.board.error) {
    console.log('  ✗ ' + report.board.error);
    problems++;
  } else if (!report.board.items.length) {
    console.log('  ✓ расхождений нет');
  } else {
    problems += report.board.items.length;
    console.log(`  ✗ ${report.board.items.length} расхождений из ${report.board.cards} карточек`);
    for (const d of report.board.items) {
      console.log(`      ${d.card}: доска=${d.columnName}, файл=${d.fileStatus} (${d.file})${d.cardAhead ? ' ← карточка впереди файла' : ''}`);
    }
    console.log('      вопрос: где правда — в колонке или в файле? (скрипт не решает)');
    console.log('      команды: node scripts/kanban.mjs move <id> cN   |   поправить Status в файле');
  }

  console.log('=== 2. ретро ↔ метрики');
  if (report.iterations.error) {
    console.log('  ✗ ' + report.iterations.error);
    problems++;
  } else {
    const i = report.iterations;
    if (i.dups.length) {
      problems += i.dups.length;
      for (const d of i.dups) console.log(`  ✗ дубль итерации ${d.number}: записи ${d.first} и ${d.second} → пометить вторую как «${d.number}b»`);
    } else {
      console.log(`  ✓ номера уникальны: ${i.unique} итераций, последняя ${i.last}`);
    }
    if (i.outOfOrder) {
      problems++;
      console.log('  ✗ номера итераций идут не по возрастанию в retro-log.md');
    }
    console.log(`  журнал метрик: строк ${i.metricsRows} (одна карточка может занимать несколько строк)`);
  }

  console.log('=== 3. реестр гипотез ↔ инжект');
  if (report.inject.error) {
    console.log('  ✗ ' + report.inject.error);
    problems++;
  } else {
    const j = report.inject;
    if (j.missing.length) {
      problems += j.missing.length;
      console.log(`  ✗ подтверждены, но не в инжекте: ${j.missing.join(', ')}`);
    } else {
      console.log(`  ✓ все ${j.confirmed} подтверждённых гипотез есть в инжекте`);
    }
    if (j.dead?.length) {
      problems += j.dead.length;
      console.log(`  ✗ мёртвые H без наблюдений в инжекте: ${j.dead.join(', ')} (node scripts/inject-clean.mjs --apply)`);
    }
    console.log(`  строка ревизии инжекта: ${j.rev}`);
  }

  console.log('=== 4. метрики ↔ сырой журнал');
  const m = report.metrics;
  if (m.approximate) console.log(`  ! строки с «~» (оценочные, не измеренные): ${m.approximate} из ${m.rows}`);
  if (m.open) console.log(`  ! открытые замеры: живых ${m.openLive}, на паузе ${m.openPaused ?? 0}, мёртвых стартов ${m.openStale}${m.openStale ? ' (агент отчитался?)' : ' - коммит не блокируют'}`);
  if (m.openPaused) console.log('    пауза = стоп агента без Done: это не мёртвый старт, замер жив до закрытия карточки');
  if (!m.approximate && !m.open) console.log(`  ✓ ${m.rows} строк, стартов ${m.starts}, закрыто ${m.finishes}`);

  console.log(problems ? `\nИТОГО проблем: ${problems}` : '\nрасхождений нет');
  return has('strict') && problems > 0 ? 1 : 0;
}

function isMainModule() {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(entry).href;
}

export function main(args = process.argv.slice(2)) {
  argv = args;
  const report = buildDriftReport();
  if (has('json')) {
    process.stdout.write(JSON.stringify(report) + '\n');
    process.exit(0);
  }
  process.exit(printReport(report));
}

if (isMainModule()) main();
