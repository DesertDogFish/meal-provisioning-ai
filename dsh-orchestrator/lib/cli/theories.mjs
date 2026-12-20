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
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  THEORY_REGISTRY, addTheory, checkTheory, latestTheories, parseTheoryLog, pathIdOf, pathLabel,
  planInjectRoute, planPracticesRoute, routeTheory, summarizeTheories, theoryGateProblems, theoryPath,
} from '../guard/lib/theories.mjs';
import { WAIVERS_FILE } from '../guard/lib/waivers.mjs';
import { addWaiver, parseWaivers, renewWaiver, serializeWaivers } from '../process/waivers-edit.mjs';
import { openStore } from '../store/index.mjs';
import { resolveDbPath } from '../store/db.mjs';
import { importTheories } from '../services/theories.mjs';
import { productFile } from '../runtime-paths.mjs';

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

/**
 * Доступ к реестру теорий (k5887): по умолчанию источник - store, а
 * tasks/theories.jsonl - его рендер. --registry оставляет файловый режим
 * (тесты и полигон). Мутация пишет store и сразу перерисовывает файл.
 */
function openRegistry(args) {
  const file = registryFile(args);
  if (typeof args.registry === 'string') {
    return { file, mode: 'file', read: () => readText(file), append: (line) => appendRegistry(file, line), close: () => {} };
  }
  const store = openStore({ file: resolveDbPath() });
  // Первый запуск на живой БД: хвост файла переносится тем же импортом, что у CLI.
  if (!store.journals.theories.count()) {
    try { importTheories({ store, file }); } catch { /* реестра нет - начинаем пустой */ }
  }
  return {
    file,
    mode: 'store',
    read: () => store.journals.theories.render(),
    append: (line) => {
      store.journals.theories.add(JSON.parse(line));
      writeAtomic(file, store.journals.theories.render());
    },
    close: () => store.close(),
  };
}

function reportText(args) {
  if (typeof args.text === 'string') return args.text;
  if (args.report === true) return '';
  if (typeof args.report === 'string') {
    if (args.report === '-') return readFileSync(0, 'utf8');
    return readText(args.report);
  }
  return '';
}

function cmdAdd(args, registry) {
  const text = reportText(args);
  if (!text.trim()) {
    console.error('✗ нечего разбирать: передай --report <файл>, --report - (stdin) или --text "<отчёт>"');
    return 1;
  }
  const file = registry.file;
  const res = addTheory({
    registryText: registry.read(),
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
  registry.append(res.line);
  console.log('✓ теория ' + res.entry.id + ' записана: ' + res.entry.card + ' от ' + res.entry.agent + ' → ' + file);
  return 0;
}

function cmdList(args, registry) {
  const file = registry.file;
  const records = parseTheoryLog(registry.read());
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

function cmdCheck(args, registry) {
  const file = registry.file;
  const res = checkTheory({ registryText: registry.read(), id: args.id, status: args.status, evidence: args.evidence });
  if (!res.ok) { failLines(res.errors); return 1; }
  registry.append(res.line);
  const path = theoryPath(res.entry);
  console.log('✓ ' + res.entry.id + ': ' + res.entry.status + (path ? ' · путь «' + pathLabel(path) + '»' : '') + ' → ' + file);
  if (res.entry.status === 'подтверждена' && !path) {
    console.log('  следующий шаг: node scripts/theories.mjs route --id ' + res.entry.id + ' --path card|inject|practices --reason "…"');
  }
  return 0;
}

/** Инжект-путь: блок в шаблон + явный рост бюджета с waiver; возвращает записи и строку итога. */
function planInjectWrite(args, entry) {
  // Оба файла - продуктовые: в изоляции инжект-путь недоступен, это явная ошибка, а не тихая запись.
  const injectPath = productFile('inject-template.md');
  const budgetPath = productFile('process-budget.json');
  if (!injectPath || !budgetPath || !existsSync(injectPath) || !existsSync(budgetPath)) {
    return { errors: ['инжект-путь теории недоступен: нет инжект-шаблона или бюджета процесса (product.scriptsDir)'] };
  }
  const budgetText = readText(budgetPath);
  const plan = planInjectRoute({
    injectText: readText(injectPath), budget: budgetText ? JSON.parse(budgetText) : {},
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
    writes: [[injectPath, plan.injectText], [budgetPath, JSON.stringify(plan.budget, null, 2) + '\n'], [WAIVERS_FILE, serializeWaivers(waiver.records)]],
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

function cmdRoute(args, registry) {
  const file = registry.file;
  const route = routeTheory({
    registryText: registry.read(), id: args.id, path: args.path, reason: args.reason,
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
  for (const [f, text] of writes) writeAtomic(f, text);
  registry.append(JSON.stringify(route.entry));
  console.log('✓ ' + route.entry.id + ' → путь «' + pathLabel(pathId) + '» → ' + file);
  return 0;
}

function cmdGate(args, registry) {
  const file = registry.file;
  const problems = theoryGateProblems(parseTheoryLog(registry.read()));
  if (!problems.length) { console.log('✓ теории: подтверждённые разведены по путям'); return 0; }
  console.error('✗ гейт теорий: ' + problems.length + ' проблем');
  for (const p of problems) console.error('  - ' + p);
  return 1;
}

function main(argv) {
  const args = parseArgs(argv);
  const cmd = args._[0] ?? 'list';
  if (!['add', 'list', 'check', 'route', 'gate'].includes(cmd)) {
    console.error('✗ неизвестная команда: ' + cmd + ' (есть: add, list, check, route, gate)');
    return 1;
  }
  const registry = openRegistry(args);
  try {
    if (cmd === 'add') return cmdAdd(args, registry);
    if (cmd === 'list') return cmdList(args, registry);
    if (cmd === 'check') return cmdCheck(args, registry);
    if (cmd === 'route') return cmdRoute(args, registry);
    return cmdGate(args, registry);
  } finally {
    registry.close();
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) process.exitCode = main(process.argv.slice(2));
