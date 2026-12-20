#!/usr/bin/env node
/**
 * process-14.12: API-фасад guard для оркестратора — один вызов вместо чтения кода.
 *   node scripts/guard-api.mjs [--measure] [--ci] [--strict]
 *   node scripts/guard-api.mjs bypass [--window N] [--since N] [--json]
 *       отчёт счётчика обходов (scripts/bypass-count.mjs); код возврата - его же.
 * Без --measure факты бюджетов не меряются (статус «не измерено», бюджет виден);
 * с --measure запускаются lint/dep/dup анализаторы (медленно, это генерация фактов).
 * Выход — один JSON: { generatedAt, guard:{problems,ok,counts}, budgets:[...], nextActions:[...] }.
 * Exit 1 только с --strict и при проблемах/превышениях; без него — информация, exit 0.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';

import { pathToFileURL } from 'node:url';
const loadProductModule = async (name, fallback) => {
  const file = productScript(name);
  if (!file) return fallback;
  try { return await import(pathToFileURL(file).href); } catch { return fallback; }
};
const { measure: measureCoverage } = await loadProductModule('coverage-gate', { measure: () => ({}) });
import { runBypassCommand } from './bypass-count.mjs';
import { collectSettings } from '../guard/lib/process-settings.mjs';
import { lintBudgetStatus, localDate } from '../dashboard-sections.mjs';
import { measureProcess, processBudgetFile } from '../guard/lib/process-budget.mjs';
import { bundleArgs, productFile, productScript } from '../runtime-paths.mjs';
const { DEFAULT_BASELINE, LIMIT_FACTOR, summarizeSizes } = await loadProductModule('bundle-size', { DEFAULT_BASELINE: 385, LIMIT_FACTOR: 1.05, summarizeSizes: () => null });

const readJson = (file, fallback = {}) => {
  if (!file) return fallback;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
};

/** JSON продуктового файла по имени: только из product.scriptsDir, в изоляции - fallback. */
const readProductJson = (name, fallback = {}) => readJson(productFile(name), fallback);

/** Текст продуктового файла по имени или null в изоляции. */
const readProductText = (name) => {
  const file = productFile(name);
  if (!file) return null;
  try { return fs.readFileSync(file, 'utf8'); } catch { return null; }
};

/** Чистая сборка строк бюджетов из конфигов и фактов (тестируется без запусков). */
export function buildBudgetsView({ lintBudget = {}, depBudget = {}, dupBudget = {}, processBudget = {}, bundleBaseline = DEFAULT_BASELINE, jacocoMinimum = null, vitestLines = null, facts = {}, lintDebts = [], today = null } = {}) {
  const rows = [];
  const push = (gate, budget, fact, over) => rows.push({ gate, budget, fact: fact ?? null, status: fact == null ? 'не измерено' : over ? 'ПРЕВЫШЕН' : 'ок' });
  for (const [k, lim] of Object.entries(lintBudget ?? {})) {
    const fact = facts.lint?.[k] ?? null;
    rows.push({ gate: 'lint:' + k, budget: '<= ' + lim, fact, status: lintBudgetStatus({ rule: k, fact, limit: lim, debts: lintDebts, today }) });
  }
  for (const [k, lim] of Object.entries(depBudget ?? {})) push('dep:' + k, '<= ' + lim, facts.dep ? (facts.dep[k] ?? 0) : null, facts.dep ? (facts.dep[k] ?? 0) > lim : null);
  if (dupBudget.percentage != null) push('dup:percentage', '<= ' + dupBudget.percentage + '%', facts.dup ? facts.dup.percentage + '%' : null, facts.dup ? facts.dup.percentage > dupBudget.percentage : null);
  if (facts.bundle) push('bundle:app-gzip', '<= ' + +(bundleBaseline * LIMIT_FACTOR).toFixed(2) + ' КБ', facts.bundle.app + ' КБ', facts.bundle.app > bundleBaseline * LIMIT_FACTOR);
  else push('bundle:app-gzip', '<= ' + +(bundleBaseline * LIMIT_FACTOR).toFixed(2) + ' КБ', null, null);
  for (const [mod, base] of Object.entries(facts.coverageFrontBudget ?? {})) {
    if (mod === 'backend') continue; 
    const fact = facts.coverageFront?.[mod] ?? null;
    push('coverage-front:' + mod, '>= ' + base + '%', fact == null ? null : fact + '%', fact == null ? null : fact < base);
  }
  if (vitestLines != null) push('coverage-front:perFile', '>= ' + vitestLines + '%', null, null);
  if (jacocoMinimum != null) {
    const lineMin = Number(jacocoMinimum) <= 1 ? Math.round(Number(jacocoMinimum) * 1000) / 10 : Number(jacocoMinimum);
    push('coverage-back:LINE', '>= ' + lineMin + '%', facts.coverageBack == null ? null : facts.coverageBack + '%', facts.coverageBack == null ? null : facts.coverageBack < lineMin);
  }
  if (processBudget.injectBlocks != null) {
    const f = facts.process ?? null;
    push('process:inject', '<= ' + processBudget.injectBlocks + ' блоков / ' + processBudget.injectHypotheses + ' H', f ? f.blocks + ' / ' + f.hypotheses : null, f ? f.blocks > processBudget.injectBlocks || f.hypotheses > processBudget.injectHypotheses : null);
  }
  return rows;
}

const isMain = process.argv[1] && import.meta.url === new URL('file://' + process.argv[1].replace(/\\/g, '/')).href;
if (isMain) {
  const argv = process.argv.slice(2);
  // Команда отчёта, не правило guard: порог обходов считается счётчиком, код возврата - его.
  if (argv[0] === 'bypass') process.exit(runBypassCommand(argv.slice(1)));
  const measureMode = argv.includes('--measure');
  const ci = argv.includes('--ci');
  const strict = argv.includes('--strict');
  const runGuardJson = () => {
    const args = bundleArgs('guard/cli', ['--json', ...(ci ? ['--ci'] : [])]);
    try {
      const out = execFileSync('node', args, { encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
      return JSON.parse(out.trim().split('\n').at(-1) ?? '{}');
    } catch (e) {
      try { return JSON.parse((String(e.stdout || '')).trim().split('\n').at(-1) ?? '{}'); } catch { return { problems: [], ok: [], counts: { problems: 0, ok: 0 } }; }
    }
  };
  const runFactJson = (script) => {
    if (!script) return null;
    try {
      const out = execFileSync('node', [script], { encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
      return JSON.parse(out.match(/факт: (\{.*\})/)?.[1] ?? 'null');
    } catch (e) {
      try { return JSON.parse((String(e.stdout || e.stderr || '')).match(/факт: (\{.*\})/)?.[1] ?? 'null'); } catch { return null; }
    }
  };
  const guard = runGuardJson();
  const facts = { lint: null, dep: null, dup: null, bundle: null, coverageFront: null, coverageFrontBudget: readProductJson('coverage-baseline.json').modules ?? {}, coverageBack: null, process: null };
  if (measureMode) {
    facts.lint = runFactJson(productScript('lint-budget'));
    facts.dep = runFactJson(productScript('dep-budget'));
    facts.dup = runFactJson(productScript('dup-budget'));
  }
  if (fs.existsSync('dist')) {
    const rows = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else if (e.name.endsWith('.js')) rows.push({ file: path.relative('dist', full), gzip: zlib.gzipSync(fs.readFileSync(full)).length });
      }
    };
    walk('dist');
    facts.bundle = summarizeSizes(rows);
  }
  if (fs.existsSync('coverage/coverage-summary.json')) {
    try { facts.coverageFront = measureCoverage(JSON.parse(fs.readFileSync('coverage/coverage-summary.json', 'utf8'))); } catch { /* нет замера */ }
  }
  if (fs.existsSync('backend/target/site/jacoco/jacoco.csv')) {
    const lines = fs.readFileSync('backend/target/site/jacoco/jacoco.csv', 'utf8').trim().split(/\r?\n/);
    const head = (lines[0] ?? '').split(',');
    const li = head.indexOf('LINE_MISSED');
    const lc = head.indexOf('LINE_COVERED');
    let covered = 0;
    let missed = 0;
    for (const l of lines.slice(1)) { const p = l.split(','); missed += Number(p[li]) || 0; covered += Number(p[lc]) || 0; }
    if (missed + covered) facts.coverageBack = Math.round((covered / (missed + covered)) * 1000) / 10;
  }
  try { facts.process = measureProcess({ injectText: readProductText('inject-template.md') ?? '' }); } catch { /* нет шаблона */ }
  const pomText = fs.existsSync('backend/pom.xml') ? fs.readFileSync('backend/pom.xml', 'utf8') : '';
  const jacocoMinimum = Number(pomText.match(/<minimum>([\d.]+)<\/minimum>/)?.[1] ?? NaN);
  const vitestText = fs.existsSync('vitest.config.ts') ? fs.readFileSync('vitest.config.ts', 'utf8') : '';
  const budgets = buildBudgetsView({
    lintBudget: readProductJson('lint-budget.json').budgets ?? {},
    depBudget: readProductJson('dep-budget.json'),
    dupBudget: readProductJson('dup-budget.json'),
    processBudget: readJson(processBudgetFile()),
    bundleBaseline: DEFAULT_BASELINE,
    jacocoMinimum: Number.isFinite(jacocoMinimum) ? jacocoMinimum : null,
    vitestLines: Number(vitestText.match(/thresholds:\s*\{[^}]*lines:\s*(\d+)/s)?.[1] ?? NaN) || null,
    facts,
    lintDebts: readProductJson('lint-budget-debt.json').debts ?? [],
    today: localDate(),
  });
  const nextActions = [...new Set((guard.problems ?? []).map((p) => p.fix).filter(Boolean))];
  const over = budgets.filter((b) => b.status === 'ПРЕВЫШЕН').length;
  console.log(JSON.stringify({
    generatedAt: new Date().toISOString(),
    measure: measureMode,
    guard: { problems: guard.problems ?? [], ok: guard.ok ?? [], counts: guard.counts ?? {} },
    budgets,
    budgetsOver: over,
    nextActions,
    settings: collectSettings({ bundleBaseline: DEFAULT_BASELINE, bundleLimitFactor: LIMIT_FACTOR }),
  }, null, 2));
  if (strict && ((guard.problems ?? []).length > 0 || over > 0)) process.exit(1);
}
