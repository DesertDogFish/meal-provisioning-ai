#!/usr/bin/env node
/**
 * Реестр теорий «на проверку» из отчётов агентов: стандартный блок → tasks/theories.jsonl.
 *
 *   node scripts/theories.mjs add --card k3647 --agent coder-1m --report tmp/report.md
 *   node scripts/theories.mjs add --card k3647 --agent coder-1m --report -   # блок из stdin
 *   node scripts/theories.mjs list [--status "ждёт проверки"] [--path inject] [--json]
 *   node scripts/theories.mjs check --id T-0001 --status проверяется
 *   node scripts/theories.mjs check --id T-0001 --status подтверждена --evidence "5 из 5 прогонов"
 *   node scripts/theories.mjs route --id T-0001 --path card --card k3650 --reason "снимает боль"
 *   node scripts/theories.mjs route --id T-0001 --path inject --line "правило" --reason "3 повтора" --owner lead --until 2027-01-01
 *   node scripts/theories.mjs route --id T-0001 --path practices --tag process --reason "крутится в практиках"
 *   node scripts/theories.mjs gate
 *
 * Ретро-шаг: ждёт проверки → проверяется → подтверждена | опровергнута (с числами).
 * Подтверждённая получает ровно один путь: карточка | инжект (+бюджет) | практики.
 * Формат блока - scripts/lib/theories.mjs (renderTheoryTemplate): его же печатает бриф.
 * --registry <файл> - другой реестр (тесты, полигон); по умолчанию tasks/theories.jsonl.
 */
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  THEORY_REGISTRY, addTheory, checkTheory, latestTheories, parseTheoryLog, pathIdOf, pathLabel,
  planInjectRoute, planPracticesRoute, routeTheory, summarizeTheories, theoryGateProblems, theoryPath,
} from './lib/theories.mjs';
import { WAIVERS_FILE } from './lib/waivers.mjs';
import { addWaiver, parseWaivers, renewWaiver, serializeWaivers } from './lib/waivers-edit.mjs';

export function parseArgs(argv = []) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { out._.push(argv[i]); continue; }
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next != null && !next.startsWith('--')) { out[key] = next; i++; } else out[key] = true;
  }
  return out;
}

const INJECT = 'scripts/inject-template.md';
const BUDGET = 'scripts/process-budget.json';
const PRACTICES = 'docs/practices.md';

const readText = (file) => {
  try { return readFileSync(file, 'utf8'); } catch { return ''; }
};

const registryFile = (args) => (typeof args.registry === 'string' ? args.registry : THEORY_REGISTRY);

const failLines = (errors = []) => {
  console.error('✗ не записано:');
  for (const e of errors) console.error('  - ' + e);
};

/** Запись через temp-файл рядом с целевым: половина файла хуже старой версии. */
const writeAtomic = (file, text) => {
  const dir = dirname(file);
  mkdirSync(dir, { recursive: true });
  const tmp = dir + '/.' + file.split('/').at(-1) + '-' + process.pid + '-' + Date.now() + '.tmp';
  writeFileSync(tmp, text, 'utf8');
  renameSync(tmp, file);
};

const appendRegistry = (file, line) => {
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, line + '\n', 'utf8');
};

function reportText(args) {
  if (typeof args.text === 'string') return args.text;
  if (args.report === true) return '';
  if (typeof args.report === 'string') {
    if (args.report === '-') return readFileSync(0, 'utf8');
    return readText(args.report);
  }
  return '';
}

function cmdAdd(args) {
  const text = reportText(args);
  if (!text.trim()) {
    console.error('✗ нечего разбирать: передай --report <файл>, --report - (stdin) или --text "<отчёт>"');
    return 1;
  }
  const file = typeof args.registry === 'string' ? args.registry : THEORY_REGISTRY;
  const res = addTheory({
    registryText: readText(file),
    card: typeof args.card === 'string' ? args.card : '',
    agent: typeof args.agent === 'string' ? args.agent : '',
    reportText: text,
  });
  if (res.errors?.length) {
    console.error('✗ теория не записана:');
    for (const e of res.errors) console.error('  - ' + e);
    return 1;
  }
  if (res.empty) {
    console.log('= теория не записана: ' + res.reason);
    return 0;
  }
  if (!res.written) {
    console.log('= ' + res.reason + ': ' + (res.entry?.id ?? ''));
    return 0;
  }
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, res.line + '\n', 'utf8');
  console.log('✓ теория ' + res.entry.id + ' записана: ' + res.entry.card + ' от ' + res.entry.agent + ' → ' + file);
  return 0;
}

function cmdList(args) {
  const file = registryFile(args);
  const records = parseTheoryLog(readText(file));
  const theories = latestTheories(records);
  const status = typeof args.status === 'string' ? args.status.toLowerCase() : null;
  const path = pathIdOf(args.path);
  const shown = theories.filter((r) => (!status || String(r.status ?? '').toLowerCase().startsWith(status))
    && (!path || theoryPath(r) === path));
  if (args.json) {
    console.log(JSON.stringify(shown, null, 2));
    return 0;
  }
  if (!shown.length) {
    console.log('реестр пуст: ' + file);
    return 0;
  }
  const queue = summarizeTheories(records);
  console.log('теорий: ' + theories.length + ' · открытых: ' + queue.count + ' · подтверждённых без пути: ' + queue.unrouted.length + ' · ' + file);
  for (const r of shown) {
    const pathText = theoryPath(r) ? pathLabel(theoryPath(r)) : '-';
    console.log([r.id, r.card, r.agent, r.status, pathText, r.at, String(r.observed ?? '').slice(0, 80)].join('  '));
  }
  return 0;
}

function cmdCheck(args) {
  const file = registryFile(args);
  const res = checkTheory({ registryText: readText(file), id: args.id, status: args.status, evidence: args.evidence });
  if (!res.ok) { failLines(res.errors); return 1; }
  appendRegistry(file, res.line);
  const path = theoryPath(res.entry);
  console.log('✓ ' + res.entry.id + ': ' + res.entry.status + (path ? ' · путь «' + pathLabel(path) + '»' : '') + ' → ' + file);
  if (res.entry.status === 'подтверждена' && !path) {
    console.log('  следующий шаг: node scripts/theories.mjs route --id ' + res.entry.id + ' --path card|inject|practices --reason "…"');
  }
  return 0;
}

/** Инжект-путь: блок в шаблон + явный рост бюджета с waiver; возвращает записи и строку итога. */
function planInjectWrite(args, entry) {
  const budgetText = readText(BUDGET);
  const plan = planInjectRoute({
    injectText: readText(INJECT), budget: budgetText ? JSON.parse(budgetText) : {},
    theory: entry, line: args.line, reason: args.reason, owner: args.owner, until: args.until,
  });
  if (!plan.ok) return { errors: plan.errors };
  entry.inject = { line: String(args.line).trim(), block: plan.block, budgetKey: 'injectBlocks', from: plan.from, to: plan.to };
  if (plan.already) return { writes: [], note: 'инжект: блок уже есть, бюджет не растёт повторно' };
  const { records, invalid } = parseWaivers(readText(WAIVERS_FILE));
  if (invalid.length) return { errors: ['битые строки в ' + WAIVERS_FILE + ': ' + invalid.map((x) => x.line).join(', ')] };
  const existing = records.find((r) => r.rule === 'process-budget' && r.id === 'injectBlocks');
  const waiver = existing
    ? renewWaiver(records, 'process-budget:injectBlocks', { until: args.until, reason: plan.waiver.reason, owner: args.owner })
    : addWaiver(records, plan.waiver);
  if (!waiver.ok) return { errors: [waiver.error] };
  return {
    writes: [[INJECT, plan.injectText], [BUDGET, JSON.stringify(plan.budget, null, 2) + '\n'], [WAIVERS_FILE, serializeWaivers(waiver.records)]],
    note: 'инжект: блок добавлен, бюджет injectBlocks ' + plan.from + ' → ' + plan.to + ' (waiver до ' + args.until + ')',
  };
}

/** Практики-путь: строка-кандидат в циклический файл; бюджет инжекта не трогается. */
function planPracticesWrite(args, entry) {
  const plan = planPracticesRoute({ practicesText: readText(PRACTICES), theory: entry, tag: args.tag, reason: args.reason });
  if (!plan.ok) return { errors: plan.errors };
  entry.practice = { tag: String(args.tag || 'process'), line: plan.line };
  return {
    writes: plan.already ? [] : [[PRACTICES, plan.practicesText]],
    note: 'практики: ' + (plan.already ? 'строка уже есть' : 'кандидат добавлен') + ' — ' + plan.line,
  };
}

function cmdRoute(args) {
  const file = registryFile(args);
  const route = routeTheory({
    registryText: readText(file), id: args.id, path: args.path, reason: args.reason,
    card: args.card, injectLine: args.line, tag: args.tag,
  });
  if (!route.ok) { failLines(route.errors); return 1; }
  if (route.already) {
    console.log('= ' + args.id + ' уже на пути «' + pathLabel(theoryPath(route.entry)) + '»');
    return 0;
  }
  const pathId = theoryPath(route.entry);
  let writes = [];
  if (pathId === 'inject') {
    const res = planInjectWrite(args, route.entry);
    if (res.errors) { failLines(res.errors); return 1; }
    writes = res.writes;
    console.log('  ' + res.note);
  }
  if (pathId === 'practices') {
    const res = planPracticesWrite(args, route.entry);
    if (res.errors) { failLines(res.errors); return 1; }
    writes = res.writes;
    console.log('  ' + res.note);
  }
  if (pathId === 'card') console.log('  карточка: ' + route.entry.pathCard + ' (заведена до маршрута)');
  if (args['dry-run'] === true) {
    for (const [f, text] of writes) console.log('  [dry-run] ' + f + ': ' + text.split(/\r?\n/).length + ' строк');
    console.log('  [dry-run] ' + file + ': ' + JSON.stringify(route.entry).slice(0, 200));
    return 0;
  }
  // Сначала внешние файлы, реестр последним: сорвавшаяся запись не оставит теорию «уже разведённой».
  for (const [f, text] of writes) writeAtomic(f, text);
  appendRegistry(file, JSON.stringify(route.entry));
  console.log('✓ ' + route.entry.id + ' → путь «' + pathLabel(pathId) + '» → ' + file);
  return 0;
}

function cmdGate(args) {
  const file = registryFile(args);
  const problems = theoryGateProblems(parseTheoryLog(readText(file)));
  if (!problems.length) { console.log('✓ теории: подтверждённые разведены по путям'); return 0; }
  console.error('✗ гейт теорий: ' + problems.length + ' проблем');
  for (const p of problems) console.error('  - ' + p);
  return 1;
}

function main(argv) {
  const args = parseArgs(argv);
  const cmd = args._[0] ?? 'list';
  if (cmd === 'add') return cmdAdd(args);
  if (cmd === 'list') return cmdList(args);
  if (cmd === 'check') return cmdCheck(args);
  if (cmd === 'route') return cmdRoute(args);
  if (cmd === 'gate') return cmdGate(args);
  console.error('✗ неизвестная команда: ' + cmd + ' (есть: add, list, check, route, gate)');
  return 1;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) process.exitCode = main(process.argv.slice(2));
