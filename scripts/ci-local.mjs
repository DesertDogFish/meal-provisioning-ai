#!/usr/bin/env node
/**
 * Локальный повтор CI-шагов ДО пуша: те же команды, что в .github/workflows/ci.yml,
 * чтобы красный lint (бюджет --max-warnings) не обнаруживался после заливки.
 *   node scripts/ci-local.mjs          lint + фронтенд-тесты + guard --strict --ci
 *   node scripts/ci-local.mjs --e2e    ещё и e2e
 * Бюджет НЕ хардкодится: единственный источник - scripts.lint в package.json.
 * Красный шаг = exit 1 с именем шага; нет бюджета/окружения = exit 2.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

import { applyGitBashPath } from './git-bash-path.mjs';

export const PACKAGE_JSON = 'package.json';
export const VITEST_WORKERS = '8';

/** Бюджет предупреждений lint из package.json (--max-warnings N). Нет бюджета - ошибка, а не «0». */
export function lintBudget(pkg) {
  const script = String(pkg?.scripts?.lint ?? '');
  const match = script.match(/--max-warnings[= ](\d+)/);
  if (!match) throw new Error('в package.json scripts.lint нет --max-warnings - бюджет lint не определён');
  return Number(match[1]);
}

/** Итоговая строка eslint: «✖ 12 problems (1 error, 11 warnings)». null - строки нет (0 проблем). */
export function parseEslintSummary(output) {
  const match = String(output ?? '').match(/✖\s+(\d+)\s+problems?\s+\((\d+)\s+errors?,\s+(\d+)\s+warnings?\)/);
  if (!match) return null;
  return { problems: Number(match[1]), errors: Number(match[2]), warnings: Number(match[3]) };
}

/** Запас бюджета: 0 - ровно по бюджету, отрицательный - превышение. */
export function budgetReserve(warnings, budget) {
  return budget - warnings;
}

/** Строка отчёта: «warnings N из B (запас R)» или «(превышение на R)». */
export function budgetLine(warnings, budget) {
  const reserve = budgetReserve(warnings, budget);
  const tail = reserve >= 0 ? `запас ${reserve}` : `превышение на ${-reserve}`;
  return `lint: warnings ${warnings} из ${budget} (${tail})`;
}

const isWindows = () => process.platform === 'win32';

/**
 * npm на Windows - npm.cmd: без shell он не запускается, поэтому там строка команды (DEP0190).
 * На POSIX shell не нужен, а строка без shell не разбивается на слова: ENOENT «npm run lint».
 */
function npmRun(args, options) {
  if (isWindows()) {
    // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true, javascript.lang.security.detect-child-process.detect-child-process -- npm.cmd на Windows требует shell; команда - литерал + argv, не ввод пользователя (DEP0190)
    return spawnSync('npm ' + args.join(' '), { shell: true, ...options });
  }
  return spawnSync('npm', args, options);
}

function fail(step, detail) {
  console.error(`\nci-local: КРАСНЫЙ ШАГ - ${step}`);
  if (detail) console.error(detail);
  process.exit(1);
}

function main() {
  const e2e = process.argv.includes('--e2e');
  const unknown = process.argv.slice(2).filter((a) => a.startsWith('--') && a !== '--e2e');
  if (unknown.length) {
    console.error('ci-local: неизвестные аргументы: ' + unknown.join(', ') + ' (есть только --e2e)');
    process.exit(2);
  }
  if (!fs.existsSync(PACKAGE_JSON)) {
    console.error('ci-local: нет package.json - запускай из корня проекта');
    process.exit(2);
  }
  if (!fs.existsSync('node_modules')) {
    console.error('ci-local: нет node_modules - сначала npm ci');
    process.exit(2);
  }

  // k4579: на Windows Git-bash первым в PATH - вложенные bash-шаги (scripts-тесты, хуки)
  // не уходят в WSL-заглушку. Не Windows / нет Git - поведение прежнее.
  const gitBash = applyGitBashPath();
  if (gitBash) console.log('ci-local: Git-bash первым в PATH: ' + gitBash);

  let budget;
  try {
    budget = lintBudget(JSON.parse(fs.readFileSync(PACKAGE_JSON, 'utf8')));
  } catch (e) {
    console.error('ci-local: ' + e.message);
    process.exit(2);
  }

  // k4373: пуш при красном CI запрещён; пуш, везущий CI-фикс, пропускается (анти-дедлок).
  // Только если гейт есть в дереве: старые worktree и фикстуры ci-local не ломаются.
  if (fs.existsSync('scripts/pre-push.mjs')) {
    console.log('ci-local: pre-push CI-гейт (красный CI без CI-фикса запрещает пуш)');
    const gate = spawnSync(process.execPath, ['scripts/pre-push.mjs'], { stdio: 'inherit' });
    if (gate.status !== 0) fail('pre-push', 'красный CI по ветке цикла и в диапазоне нет CI-фикса');
  }

  console.log('ci-local: lint (бюджет ' + budget + ' из package.json)');
  const lint = npmRun(['run', 'lint'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const lintOut = `${lint.stdout ?? ''}${lint.stderr ?? ''}`;
  const summary = parseEslintSummary(lintOut);
  const warnings = summary?.warnings ?? 0;
  if (summary) console.log(budgetLine(warnings, budget));
  if (lint.status !== 0) {
    console.error(lintOut.trim());
    fail('lint', summary ? `errors ${summary.errors}, warnings ${summary.warnings} (бюджет ${budget})` : 'eslint упал без итоговой строки');
  }
  if (budgetReserve(warnings, budget) < 0) fail('lint', 'бюджет предупреждений превышен');

  console.log(`ci-local: фронтенд-тесты (VITEST_MAX_WORKERS=${VITEST_WORKERS})`);
  const test = npmRun(['run', 'test', '--', '--maxWorkers=' + VITEST_WORKERS], {
    stdio: 'inherit',
    env: { ...process.env, VITEST_MAX_WORKERS: VITEST_WORKERS },
  });
  if (test.status !== 0) fail('test');

  console.log('ci-local: guard --strict --ci');
  const guard = spawnSync(process.execPath, ['dsh-orchestrator/lib/guard/cli.mjs', '--strict', '--ci'], { stdio: 'inherit' });
  if (guard.status !== 0) fail('guard');

  if (e2e) {
    console.log('ci-local: e2e');
    const run = npmRun(['run', 'test:e2e'], { stdio: 'inherit' });
    if (run.status !== 0) fail('e2e');
  }

  console.log(`\nci-local: зелёное - lint warnings ${warnings} из ${budget}, тесты, guard${e2e ? ', e2e' : ''}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
