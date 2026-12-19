#!/usr/bin/env node
/**
 * k4892: сверка путей строки «файлы:» файла задачи с диском.
 *
 *   node scripts/lib/task-paths.mjs --task tasks/<файл>.md [--root <дерево>] [--strict]
 *
 * Зачем: в k4844 в задаче стоял `dsh-orchestrator/`, а канон - `skills/dsh-orchestrator/`;
 * кодер нашёл это сам, потратив время. Сверка ловит опечатку до старта потока:
 * несуществующий путь - предупреждение с ближайшим совпадением из git ls-files и
 * исправленной строкой, с --strict - отказ (exit 1).
 * Разбор строки - общий со slice/staged-scope (parseAllowedFiles), не третья копия правила.
 * Глобы (`*.md`) не сверяются: это не один путь; голые имена без слэша и расширения
 * общий разбор путями не считает - они тоже пропускаются.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import { parseAllowedFiles } from './staged-scope.mjs';

const normalize = (p) => String(p ?? '').replace(/\\/g, '/');

/** Расстояние Левенштейна: цена опечатки в имени. */
function editDistance(a, b) {
  if (a === b) return 0;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const previous = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = previous;
    }
  }
  return row[b.length];
}

/** Похожесть двух строк 0..1 (1 - совпали). */
function similarity(a, b) {
  const max = Math.max(a.length, b.length);
  return max ? 1 - editDistance(a, b) / max : 1;
}

/**
 * Кандидаты для подсказки: отслеживаемые файлы и все их каталоги
 * (git ls-files отдаёт только файлы, а в задаче бывает каталог).
 */
export function pathCandidates(files = []) {
  const out = new Set();
  for (const raw of files) {
    const file = normalize(raw).replace(/^\.\//, '').replace(/\/+$/, '');
    if (!file) continue;
    out.add(file);
    let cut = file.lastIndexOf('/');
    while (cut > 0) {
      const dir = file.slice(0, cut);
      out.add(dir);
      cut = dir.lastIndexOf('/');
    }
  }
  return [...out].sort();
}

/**
 * Ближайшее совпадение для несуществующего пути: общий basename - главный сигнал
 * опечатки (dsh-orchestrator → skills/dsh-orchestrator), при равенстве - ближе каталог.
 * null - ничего достаточно близкого.
 */
export function closestPath(missing, candidates = []) {
  const target = normalize(missing).replace(/\/+$/, '');
  if (!target) return null;
  const base = target.split('/').pop();
  let best = null;
  let bestScore = 0;
  for (const raw of candidates) {
    const candidate = normalize(raw).replace(/\/+$/, '');
    if (!candidate || candidate === target) continue;
    const candidateBase = candidate.split('/').pop();
    let score;
    if (candidate.endsWith('/' + target) || target.endsWith('/' + candidate)) {
      score = 90 + 10 * similarity(target, candidate);
    } else if (candidateBase === base) {
      score = 70 + 30 * similarity(target, candidate);
    } else {
      // Разное имя подсказываем только при высокой похожести basename: иначе
      // «ближайшим» станет случайный файл и предупреждение начнёт врать.
      const baseSimilarity = similarity(base, candidateBase);
      score = baseSimilarity >= 0.8 ? 60 * baseSimilarity + 10 * similarity(target, candidate) : 0;
    }
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return bestScore >= 45 ? best : null;
}

/** Отслеживаемые git файлы под root; [] - git недоступен, подсказок не будет. */
function trackedFiles(root) {
  try {
    return execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      .split('\0')
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** Исправленная строка: каждый найденный токен заменён подсказкой (хвостовой слэш каталога сохраняется). */
function fixTaskLine(line, fixes) {
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let out = line;
  for (const [from, to] of [...fixes].sort((a, b) => b[0].length - a[0].length)) {
    const replacement = from.endsWith('/') && !to.endsWith('/') ? to + '/' : to;
    out = out.replace(new RegExp(`(?<![\\w./-])${escape(from)}(?![\\w./-])`, 'g'), replacement);
  }
  return out;
}

/**
 * Проверка «файлы:»: каждый литеральный путь должен существовать (файл или каталог) под root.
 * tracked - список файлов для подсказок (тесты передают его, прод берёт git ls-files лениво).
 * problem = { path, line, suggestion, fixedLine }.
 */
export function checkTaskPaths(taskText, { root = process.cwd(), tracked } = {}) {
  const checked = new Set();
  const skipped = new Set();
  const problems = [];
  let candidates = null;
  String(taskText ?? '').split(/\r?\n/).forEach((line, index) => {
    const tokens = parseAllowedFiles(line);
    if (!tokens.length) return;
    const fixes = new Map();
    for (const token of tokens) {
      if (token.includes('*')) {
        skipped.add(token);
        continue;
      }
      checked.add(token);
      if (fs.existsSync(path.join(root, token))) continue;
      candidates ??= pathCandidates(tracked ?? trackedFiles(root));
      const suggestion = closestPath(token, candidates);
      if (suggestion) fixes.set(token, suggestion);
      problems.push({ path: token, line: index + 1, suggestion, fixedLine: null });
    }
    if (fixes.size) {
      const fixedLine = fixTaskLine(line, fixes);
      for (const problem of problems) if (problem.line === index + 1) problem.fixedLine = fixedLine;
    }
  });
  return { checked: [...checked], skipped: [...skipped], problems };
}

/** Человекочитаемые строки: проблема + (один раз на строку) предлагаемое исправление. */
export function formatTaskPathProblems(problems = [], { taskFile = '' } = {}) {
  const out = [];
  const shown = new Set();
  for (const problem of problems) {
    const where = taskFile ? `${taskFile}:${problem.line}` : `строка ${problem.line}`;
    out.push(`путь из «файлы:» не существует: ${problem.path}${problem.suggestion ? ` — похоже на ${problem.suggestion}` : ''} (${where})`);
    if (problem.fixedLine && !shown.has(problem.fixedLine)) {
      shown.add(problem.fixedLine);
      out.push(`  исправленная строка: ${problem.fixedLine}`);
    }
  }
  return out;
}

export function main() {
  const argv = process.argv.slice(2);
  const arg = (name, fallback = '') => {
    const i = argv.indexOf('--' + name);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
  };
  const task = arg('task');
  if (!task) {
    console.error('использование: node scripts/lib/task-paths.mjs --task tasks/<файл>.md [--root <дерево>] [--strict]');
    process.exitCode = 2;
    return;
  }
  let text;
  try {
    text = fs.readFileSync(task, 'utf8');
  } catch (e) {
    console.error(`файл задачи не читается: ${task} (${e.message})`);
    process.exitCode = 2;
    return;
  }
  const root = path.resolve(arg('root', process.cwd()));
  const { checked, skipped, problems } = checkTaskPaths(text, { root });
  for (const line of formatTaskPathProblems(problems, { taskFile: task })) console.error('предупреждение: ' + line);
  console.log(`пути «файлы:»: ${checked.length} проверено, ${problems.length} не найдено${skipped.length ? `, ${skipped.length} глоб пропущен` : ''}`);
  if (argv.includes('--strict') && problems.length) {
    console.error('--strict: отказ (исправь список «файлы:» в файле задачи)');
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) main();
