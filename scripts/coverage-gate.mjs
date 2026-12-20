#!/usr/bin/env node
/**
 * k2209: порог покрытия по модулям с baseline.
 * node scripts/coverage-gate.mjs [--summary coverage/coverage-summary.json] [--update] [--allow-drop "причина"]
 * node scripts/coverage-gate.mjs --files "src/utils/a.ts,src/components/*.tsx"
 *
 * Правила:
 *  - покрытие модуля НИЖЕ baseline - красный (exit 1);
 *  - рост: --update поднимает baseline до факта (только вверх);
 *  - падение: только явно, --allow-drop "причина" (пишется в файл baseline);
 *  - --files (k4222): тесты - только связанные с файлами среза (vitest related), покрытие
 *    считается только по ним, порог perFile - тот же, что в vitest.config.ts.
 *    Модульный baseline здесь не проверяется: отчёт сужен, суммы модулей по нему неполные.
 */
import fs from 'node:fs';
import { execFileSync, execSync } from 'node:child_process';

import { loadWaivers } from '../dsh-orchestrator/lib/guard/lib/waivers.mjs';
import { expandFiles, isTestFile, linesThreshold, parseAffected, perFileProblems, scopeVitestArgs } from './lib/coverage.mjs';

export const BASELINE_FILE = 'scripts/coverage-baseline.json';
export const MODULES = { components: 'src/components', pages: 'src/pages' };

/** Строки модуля по json-summary istanbul: взвешенно по total. */
export function moduleLines(summary, prefix) {
  let covered = 0;
  let total = 0;
  for (const [file, data] of Object.entries(summary || {})) {
    if (file === 'total') continue;
    const p = file.replace(/\\/g, '/');
    if (!p.includes(prefix)) continue;
    const lines = data && data.lines;
    if (!lines) continue;
    covered += Number(lines.covered) || 0;
    total += Number(lines.total) || 0;
  }
  return total ? Math.round((covered / total) * 1000) / 10 : null;
}

/** k2209: JaCoCo XML бэкенда - строки из итогового <counter type="LINE">. */
export function jacocoLines(xml) {
  const counters = String(xml).match(/<counter type="LINE" missed="(\d+)" covered="(\d+)"\/>/g) ?? [];
  const last = counters[counters.length - 1];
  if (!last) return null;
  const [, missed, covered] = last.match(/missed="(\d+)" covered="(\d+)"/);
  const total = Number(missed) + Number(covered);
  return total ? Math.round((Number(covered) / total) * 1000) / 10 : null;
}

/**
 * process-14.12 (P2): coverage-summary.json «из последнего локального прогона, если он есть»
 * молча пропускал регрессию. Отчёт старше последнего коммита, менявшего src/, не годится.
 */
export function staleSummary(summaryPath, lastSrcCommitMs) {
  if (!Number.isFinite(lastSrcCommitMs) || lastSrcCommitMs <= 0) return false;
  try { return fs.statSync(summaryPath).mtimeMs < lastSrcCommitMs; } catch { return true; }
}

/** process-14.12: машинное исключение для stale-отчёта — только с причиной, владельцем и сроком. */
export function coverageWaiver(records = []) {
  return records.find((r) => r.rule === 'coverage' && r.id === 'src') || null;
}

export function measure(summary, modules = MODULES) {
  const out = {};
  for (const [name, prefix] of Object.entries(modules)) out[name] = moduleLines(summary, prefix);
  return out;
}

/**
 * k2896: backend гейтится только при наличии JaCoCo-отчёта. Frontend-джоб CI отчёт не видит
 * (mvn живёт в backend-джобе), и baseline модуля без данных краснил бы каждый прогон.
 */
export function gatedBaseline(baseline, hasReport) {
  if (hasReport) return { ...baseline, backend: baseline.backend ?? null };
  const rest = { ...baseline };
  delete rest.backend;
  return rest;
}

/** Красный список: модуль ниже baseline на большую, чем tolerance. */
export function compare(actual, baseline, tolerance = 0.1) {
  const problems = [];
  for (const [name, base] of Object.entries(baseline || {})) {
    if (base == null) continue;
    const now = actual[name];
    if (now == null) { problems.push(name + ': нет данных покрытия (baseline ' + base + ')'); continue; }
    if (now < base - tolerance) problems.push(name + ': ' + now + '% < baseline ' + base + '%');
  }
  return problems;
}

/** Записи о разрешённых падениях: в baseline остаётся след причины. */
export function dropRecords(actual, baseline, reason, at = new Date().toISOString()) {
  const out = [];
  if (!reason) return out;
  for (const [name, now] of Object.entries(actual || {})) {
    const base = baseline?.[name];
    if (now != null && base != null && now < base) out.push({ at, module: name, from: base, to: now, reason });
  }
  return out;
}

/** Рост поднимает baseline, падение - только с разрешением. */
export function nextBaseline(actual, baseline, { allowDrop = '' } = {}) {
  const next = { ...baseline };
  for (const [name, now] of Object.entries(actual)) {
    if (now == null) continue;
    const base = baseline[name] ?? 0;
    if (now > base) next[name] = now;
    else if (now < base && allowDrop) next[name] = now;
  }
  return next;
}

/**
 * k4222: замер только файлов среза. Все тесты не гоняем: vitest related берёт те,
 * что импортируют цель, а coverage.include сужается до неё же - порог perFile
 * проверяет тот же конфиг vitest. Модульный baseline не трогаем: отчёт сужен.
 */
function scopedGate(filesArg) {
  const globs = filesArg.split(',').map((s) => s.trim()).filter(Boolean);
  if (!globs.length) { console.error('--files: пустой список'); return 2; }
  let tracked;
  try {
    tracked = execSync('git ls-files --cached --others --exclude-standard', { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
  } catch {
    console.error('--files: git ls-files недоступен - запускай из git-дерева');
    return 2;
  }
  let targets;
  try {
    targets = expandFiles(globs, tracked);
  } catch (e) {
    console.error('--files: ' + e.message);
    return 2;
  }
  const tests = targets.filter(isTestFile);
  if (tests.length) {
    console.error('--files: убери тестовые файлы, related найдёт тесты по исходнику: ' + tests.join(', '));
    return 2;
  }
  let threshold = null;
  try { threshold = linesThreshold(fs.readFileSync('vitest.config.ts', 'utf8')); } catch { /* нет конфига */ }
  if (threshold == null) {
    console.error('--files: в vitest.config.ts нет thresholds.lines - порог perFile неизвестен');
    return 2;
  }
  const vitestBin = 'node_modules/vitest/vitest.mjs';
  if (!fs.existsSync(vitestBin)) { console.error('--files: нет ' + vitestBin + ' - сначала npm ci'); return 2; }

  const reportsDirectory = 'coverage/scope';
  fs.rmSync(reportsDirectory, { recursive: true, force: true });
  const started = Date.now();
  let output;
  let code = 0;
  try {
    output = execFileSync(process.execPath, [vitestBin, ...scopeVitestArgs(targets, reportsDirectory)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024 });
  } catch (e) {
    code = e.status ?? 1;
    output = String(e.stdout ?? '') + String(e.stderr ?? '');
  }
  console.log(String(output ?? '').trim().split(/\r?\n/).slice(-12).join('\n'));
  const summaryPath = reportsDirectory + '/coverage-summary.json';
  if (!fs.existsSync(summaryPath)) { console.error('--files: прогон не дал отчёта покрытия (exit ' + code + ')'); return 1; }
  let summary;
  try {
    summary = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
  } catch {
    console.error('--files: отчёт покрытия не читается: ' + summaryPath);
    return 1;
  }
  const affected = parseAffected(output);
  const problems = perFileProblems(summary, threshold, targets);
  const seconds = Math.round((Date.now() - started) / 100) / 10;
  console.log('срез: файлов ' + targets.length + ' · тестов ' + (affected ? affected.affected + ' из ' + affected.total : 'не определено') + ' · ' + seconds + ' с · порог perFile ' + threshold + '%');
  if (problems.length) { console.error('ПОКРЫТИЕ НИЖЕ ПОРОГА:\n  ' + problems.join('\n  ')); return 1; }
  if (code) { console.error('vitest завершился с кодом ' + code + ': падение тестов, а не порога покрытия'); return 1; }
  console.log('порог perFile соблюдён (' + targets.length + ' файл(ов))');
  return 0;
}

const isMain = process.argv[1] && import.meta.url === new URL('file://' + process.argv[1].replace(/\\/g, '/')).href;
if (isMain) {
  const args = process.argv.slice(2);
  const arg = (n, d = '') => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : d; };
  const filesArg = arg('files');
  if (args.includes('--files')) {
    if (!filesArg) { console.error('--files: нужен glob, например "src/utils/*.ts"'); process.exit(2); }
    const conflict = ['summary', 'update', 'allow-drop', 'jacoco'].find((name) => args.includes('--' + name));
    if (conflict) { console.error('--files не сочетается с --' + conflict); process.exit(2); }
    process.exit(scopedGate(filesArg));
  }
  const summaryPath = arg('summary', 'coverage/coverage-summary.json');
  if (!fs.existsSync(summaryPath)) {
    console.error('НЕЛЬЗЯ: нет ' + summaryPath + ' - сначала прогон с покрытием: npm run test:coverage');
    process.exit(2);
  }
  let lastSrcMs = 0;
  try { lastSrcMs = Number(execSync('git log -1 --format=%ct -- src', { encoding: 'utf8' }).trim()) * 1000; } catch { /* нет git */ }
  if (staleSummary(summaryPath, lastSrcMs)) {
    const waiver = coverageWaiver(loadWaivers().records);
    if (waiver) {
      console.log(`ВНИМАНИЕ: ${summaryPath} старше последнего коммита в src/ — принято исключение до ${waiver.until}: ${waiver.reason}`);
    } else {
      console.error(`НЕЛЬЗЯ: ${summaryPath} старше последнего коммита в src/ — прогон устарел, регрессия покрытия не ловится. Сначала: npm run test:coverage или добавь машинное исключение в tasks/waivers.jsonl с причиной и сроком`);
      process.exit(3);
    }
  }
  const summary = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
  const baseline = fs.existsSync(BASELINE_FILE) ? JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8')).modules || {} : {};
  const actual = measure(summary);
  // бэкенд (JaCoCo) - если отчёт есть: mvn -B test jacoco:report в backend/
  const jacocoPath = arg('jacoco', 'backend/target/site/jacoco/jacoco.xml');
  const hasJacoco = fs.existsSync(jacocoPath);
  if (hasJacoco) actual.backend = jacocoLines(fs.readFileSync(jacocoPath, 'utf8'));
  const gated = gatedBaseline(baseline, hasJacoco);
  if (!hasJacoco && baseline.backend != null) {
    console.log('backend: нет ' + jacocoPath + ' - модуль пропущен (гейтится при наличии отчёта: mvn -B test jacoco:report)');
  }
  console.log('факт: ' + JSON.stringify(actual));
  console.log('baseline: ' + JSON.stringify(gated));
  const allowDrop = arg('allow-drop');
  if (args.includes('--update')) {
    const next = nextBaseline(actual, baseline, { allowDrop });
    const prevDrops = fs.existsSync(BASELINE_FILE) ? JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8')).drops || [] : [];
    const drops = [...prevDrops, ...dropRecords(actual, baseline, allowDrop)];
    fs.writeFileSync(BASELINE_FILE, JSON.stringify({ note: 'k2209: baseline покрытия по модулям; вниз - только с --allow-drop', modules: next, ...(drops.length ? { drops } : {}) }, null, 2) + '\n');
    console.log('baseline обновлён: ' + JSON.stringify(next));
    process.exit(0);
  }
  const problems = compare(actual, gated);
  if (problems.length) {
    console.error('ПОКРЫТИЕ НИЖЕ BASELINE:\n  ' + problems.join('\n  '));
    process.exit(1);
  }
  console.log('порог соблюдён (' + Object.keys(gated).length + ' модулей)');
}
