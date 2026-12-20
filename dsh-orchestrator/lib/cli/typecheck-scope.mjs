#!/usr/bin/env node
// Typecheck ТОЛЬКО своего среза: не дать чужим файлам в общем дереве красить проверку.
//
//   node scripts/typecheck-scope.mjs                 файлы из git diff (плюс незакоммиченные)
//   node scripts/typecheck-scope.mjs --card k1700   сузить до файлов, упомянутых в задаче карточки
//   node scripts/typecheck-scope.mjs --all          весь проект (как npm run typecheck)
//   node scripts/typecheck-scope.mjs --json
//
// Зачем (советы агентов #16, #20): в общем дереве соседний агент оставляет незакоммиченный
// файл с ошибкой, и `tsc --noEmit` краснеет «из-за чужих». Агент доказывает чистоту своего
// файла вручную. Вместо этого — проверка, которая по построению смотрит только в свой срез.
//
// Как ограничиваем: tsc не умеет «проверь вот эти файлы» при include-проекте, поэтому
// генерируем временный tsconfig с files: [...] и теми же опциями, что у основного.

import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boardPath } from '../guard/lib/board.mjs';
import { productSourcePrefixes, productTypecheckInclude } from '../runtime-paths.mjs';

const argv = process.argv.slice(2);
const has = (f) => argv.includes('--' + f);
const arg = (n, d = '') => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};

const CODE_EXT = /\.(ts|tsx)$/;
const SKIP = /(^|\/)(node_modules|dist|build|coverage|provisions?|tmp)\//;

function sh(cmd) {
  try {
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- dev-скрипт: команды - git из констант
    return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return '';
  }
}

/** Изменённые файлы кода: добавленные и изменённые относительно HEAD + не отслеживаемые. */
function changedFiles() {
  const tracked = sh('git diff --name-only HEAD').split(/\r?\n/).filter(Boolean);
  const untracked = sh('git ls-files --others --exclude-standard').split(/\r?\n/).filter(Boolean);
  return [...new Set([...tracked, ...untracked])].filter((f) => CODE_EXT.test(f) && !SKIP.test(f));
}

/**
 * Регулярка файлов кода под настроенными префиксами продукта (k5980): sourcePrefixes -
 * настройка проекта, пустой список - сузить по карточке нечем.
 */
function sourceFilePattern(prefixes = []) {
  const dirs = prefixes
    .map((p) => String(p).replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, ''))
    .filter(Boolean)
    .map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!dirs.length) return null;
  return new RegExp('(?:^|[\\s`(])(' + '(?:' + dirs.join('|') + ')/[A-Za-z0-9_./-]+\\.(?:ts|tsx))', 'gm');
}

/** Файлы, упомянутые в файле задачи карточки (пути под product.sourcePrefixes). */
function cardFiles(cardId) {
  let board;
  try {
    board = JSON.parse(fs.readFileSync(boardPath(), 'utf8'));
  } catch {
    return null;
  }
  const card = board.cards.find((c) => c.id === cardId);
  if (!card) return null;
  const m = (card.note || '').match(/tasks\/[A-Za-z0-9_.-]+\.md/);
  if (!m || !fs.existsSync(m[0])) return { files: [], task: m ? m[0] : null };
  const task = fs.readFileSync(m[0], 'utf8');
  const pattern = sourceFilePattern(productSourcePrefixes());
  const files = pattern ? [...new Set([...task.matchAll(pattern)].map((x) => x[1]))] : [];
  return { files, task: m[0] };
}

function baseOptions() {
  const cfg = JSON.parse(fs.readFileSync('tsconfig.json', 'utf8'));
  const opts = { ...cfg.compilerOptions };
  delete opts.paths;
  return { opts, paths: cfg.compilerOptions.paths };
}

function runTsc(fileList) {
  const { opts, paths } = baseOptions();
  // k5980: какие файлы покрывает typecheck - настройка проекта, а не раскладка бандла.
  const include = productTypecheckInclude();
  const tsconfig = {
    compilerOptions: { ...opts, ...(paths ? { baseUrl: '.', paths } : {}) },
    files: fileList.length ? fileList : [],
    include: fileList.length ? [] : include,
  };
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsc-scope-'));
  const tmpCfg = path.join(tmpDir, 'tsconfig.scope.json');
  tsconfig.files = fileList.map((f) => path.resolve(f));
  fs.writeFileSync(tmpCfg, JSON.stringify(tsconfig, null, 2), 'utf8');
  try {
    const out = execFileSync('npx', ['tsc', '--noEmit', '--project', tmpCfg], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: true,
    });
    return { ok: true, output: out || '' };
  } catch (e) {
    return { ok: false, output: `${e.stdout || ''}${e.stderr || ''}` };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      console.warn('не удалось удалить временный tsconfig: ' + tmpDir);
    }
  }
}

const card = arg('card');
let scope = changedFiles();
let source = 'git diff (свой срез)';
let cardNote = null;
if (card) {
  const info = cardFiles(card);
  if (info) {
    cardNote = info.task;
    const mine = new Set(info.files);
    if (!mine.size) {
      // В файле задачи нет путей под product.sourcePrefixes — сузить по карточке нечем. Не притворяемся, что сузили:
      // остаёмся на git diff, но говорим об этом прямо, иначе «свой срез» окажется всем деревом.
      source = `git diff (в ${info.task} нет путей файлов — сузить по карточке нечем)`;
    } else {
      // своё = изменённые файлы, которые упомянуты в задаче
      scope = scope.filter((f) => mine.has(f));
      source = `карточка ${card} (${info.task}): ${mine.size} пути в задаче`;
    }
  }
}

if (has('all')) {
  // «Весь проект» — это ровно npm run typecheck, а не временный конфиг: при include-сборке
  // временный tsconfig терял файлы (найдено при проверке: 1 ошибка из 2).
  let ok = true;
  let output;
  try {
    output = execFileSync('npx', ['tsc', '--noEmit'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: true });
  } catch (e) {
    ok = false;
    output = `${e.stdout || ''}${e.stderr || ''}`;
  }
  if (has('json')) {
    process.stdout.write(JSON.stringify({ scope: 'all', ok, output }) + '\n');
    process.exit(ok ? 0 : 1);
  }
  console.log(ok ? '✓ весь проект: 0 ошибок' : '✗ весь проект красный:');
  if (!ok) console.log(output.trim().slice(0, 3000));
  process.exit(ok ? 0 : 1);
}

if (!scope.length) {
  if (has('json')) {
    process.stdout.write(JSON.stringify({ scope: [], source, ok: true, output: '', note: 'нет изменённых файлов кода' }) + '\n');
    process.exit(0);
  }
  console.log(`свой срез пуст (${source}): нет изменённых .ts/.tsx — проверять нечего`);
  process.exit(0);
}

const result = runTsc(scope);
const otherDirty = changedFiles().filter((f) => !scope.includes(f));

if (has('json')) {
  process.stdout.write(JSON.stringify({
    scope, source, taskFile: cardNote, ok: result.ok,
    errors: result.output.split('\n').filter((l) => /error TS/.test(l)).length,
    otherDirty,
  }) + '\n');
  process.exit(result.ok ? 0 : 1);
}

const errors = result.output.split('\n').filter((l) => /error TS/.test(l));
console.log(`свой срез: ${scope.length} файл(ов) из ${source}`);
if (result.ok) {
  console.log(`✓ 0 ошибок в своих файлах`);
  if (otherDirty.length) console.log(`  (чужих изменённых файлов в дереве: ${otherDirty.length} — в проверку не входят)`);
} else {
  console.log(`✗ ошибок: ${errors.length}`);
  for (const e of errors.slice(0, 20)) console.log('  ' + e.trim());
  if (errors.length > 20) console.log(`  … ещё ${errors.length - 20}`);
}
process.exit(result.ok ? 0 : 1);
