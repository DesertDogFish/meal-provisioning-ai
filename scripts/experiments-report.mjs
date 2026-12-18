#!/usr/bin/env node
/**
 * k5047: отчёт по журналу экспериментов (tasks/experiments.jsonl).
 *
 *   node scripts/experiments-report.mjs                 таблица решений и средний эффект принятых
 *   node scripts/experiments-report.mjs --json          то же машинночитаемо (для дашборда)
 *   node scripts/experiments-report.mjs --file <path>   другой журнал (тесты, разбор архива)
 *
 * Битая строка журнала не роняет отчёт: она пропускается с предупреждением в stderr,
 * а в --json попадает в errors. Журнал - экспорт, не второй источник правды (§15.7).
 */
import { readJournal, summarize } from './lib/experiments/journal.mjs';

const argv = process.argv.slice(2);
const has = (name) => argv.includes('--' + name);
const value = (name) => {
  const index = argv.indexOf('--' + name);
  if (index < 0) return undefined;
  const next = argv[index + 1];
  return next && !next.startsWith('--') ? next : null;
};

const file = value('file');
if (file === null) {
  console.error('использование: node scripts/experiments-report.mjs [--file <журнал>] [--json]');
  process.exit(2);
}

const { file: journalPath, records, errors } = readJournal(file ? { file } : {});
const report = { ...summarize(records), errors: errors.length };

for (const error of errors) {
  console.error('предупреждение: ' + journalPath + ':' + error.line + ' пропущена: ' + error.message);
}

if (has('json')) {
  console.log(JSON.stringify({
    file: journalPath,
    summary: report,
    records,
    errors: errors.map(({ line, code, message }) => ({ line, code, message })),
  }, null, 2));
  process.exit(0);
}

const fmtPct = (value) => (value === null || value === undefined ? '—' : (value > 0 ? '+' : '') + value.toFixed(1) + '%');
const fmtCi = (ci) => (ci ? '[' + ci[0].toFixed(1) + ', ' + ci[1].toFixed(1) + ']' : '—');
const fmtDay = (ts) => (ts ? ts.slice(0, 10) : '…');
const short = (text, max = 40) => {
  const value = String(text ?? '');
  return value.length > max ? value.slice(0, max - 1) + '…' : value;
};
const renderTable = (rows) => {
  const keys = Object.keys(rows[0]);
  const widths = Object.fromEntries(keys.map((key) => [key, Math.max(key.length, ...rows.map((row) => String(row[key]).length))]));
  return rows.map((row) => keys.map((key) => String(row[key]).padEnd(widths[key])).join('  ').trimEnd()).join('\n');
};

console.log('журнал: ' + journalPath);
console.log('записей ' + report.total + ' · идут ' + report.running + ' · принято ' + report.adopted
  + ' · откачено ' + report.reverted + ' · продлено ' + report.extended + ' · отложено ' + report.setAside
  + ' · битых строк ' + report.errors);

if (records.length) {
  console.log(renderTable(records.map((record) => ({
    id: record.id,
    правило: record.ruleId,
    решение: record.decision,
    эффект: fmtPct(record.effectPct),
    ci: fmtCi(record.ci),
    карт: record.nCards,
    событий: record.nEvents,
    период: fmtDay(record.startedAt) + ' → ' + (record.stoppedAt ? fmtDay(record.stoppedAt) : 'идёт'),
    причина: short(record.reason),
  }))));
} else {
  console.log('записей нет');
}

console.log(report.adoptedEffectN
  ? 'средний эффект принятых: ' + fmtPct(report.adoptedEffectPct) + ' (n=' + report.adoptedEffectN + ')'
  : 'средний эффект принятых: нет принятых с эффектом');

if (report.byRule.length) {
  console.log('по правилам:');
  const table = renderTable(report.byRule.map((rule) => ({
    правило: rule.ruleId,
    всего: rule.total,
    принято: rule.adopted,
    откачено: rule.reverted,
    продлено: rule.extended,
    идут: rule.running,
    отложено: rule.setAside,
    эффект: fmtPct(rule.effectPct),
    n: rule.effectN,
  })));
  console.log(table.split('\n').map((line) => '  ' + line).join('\n'));
}
