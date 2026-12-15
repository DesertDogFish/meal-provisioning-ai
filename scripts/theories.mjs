#!/usr/bin/env node
/**
 * Реестр теорий «на проверку» из отчётов агентов: стандартный блок → tasks/theories.jsonl.
 *
 *   node scripts/theories.mjs add --card k3647 --agent coder-1m --report tmp/report.md
 *   node scripts/theories.mjs add --card k3647 --agent coder-1m --report -   # блок из stdin
 *   node scripts/theories.mjs list [--status "ждёт проверки"] [--json]
 *
 * Формат блока - scripts/lib/theories.mjs (renderTheoryTemplate): его же печатает бриф.
 * --registry <файл> - другой реестр (тесты, полигон); по умолчанию tasks/theories.jsonl.
 */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

import { THEORY_REGISTRY, addTheory, parseTheoryLog, summarizeTheories } from './lib/theories.mjs';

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

const readText = (file) => {
  try { return readFileSync(file, 'utf8'); } catch { return ''; }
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
  const file = typeof args.registry === 'string' ? args.registry : THEORY_REGISTRY;
  const records = parseTheoryLog(readText(file));
  const status = typeof args.status === 'string' ? args.status.toLowerCase() : null;
  const shown = status ? records.filter((r) => String(r.status ?? '').toLowerCase().startsWith(status)) : records;
  if (args.json) {
    console.log(JSON.stringify(shown, null, 2));
    return 0;
  }
  if (!shown.length) {
    console.log('реестр пуст: ' + file);
    return 0;
  }
  const queue = summarizeTheories(shown);
  console.log('теорий: ' + shown.length + ' · в ожидании проверки: ' + queue.count + ' · ' + file);
  for (const r of shown) {
    console.log([r.id, r.card, r.agent, r.status, r.at, String(r.observed ?? '').slice(0, 80)].join('  '));
  }
  return 0;
}

function main(argv) {
  const args = parseArgs(argv);
  const cmd = args._[0] ?? 'list';
  if (cmd === 'add') return cmdAdd(args);
  if (cmd === 'list') return cmdList(args);
  console.error('✗ неизвестная команда: ' + cmd + ' (есть: add, list)');
  return 1;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) process.exitCode = main(process.argv.slice(2));
