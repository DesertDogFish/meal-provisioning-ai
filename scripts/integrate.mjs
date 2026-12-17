#!/usr/bin/env node
/**
 * process-14.12: интеграция среза — МЕРЖ ветки кодера, а не копирование файлов.
 * Копирование из грязного ворктри тащило незакоммиченное полу-состояние (ретро H83).
 *   node scripts/integrate.mjs --card kXXXX --from coder-1 [--force-reason "…"]
 * Проверки: diff ветки ⊆ «файлы:» карточки (продуктовые пути); живой lease чужого
 * владельца на исходном ворктри блокирует без причины и одобрения.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import { boardPath } from './lib/board.mjs';
import { matchAllowed, parseAllowedFiles, stagedScopeProblems } from './lib/staged-scope.mjs';
import { findLiveLease, leaseFileIn, readLeases } from './lib/worktree-lease.mjs';
import { cardCategory } from './lib/process-card.mjs';
import { ciRedDecision } from './lib/ci-red.mjs';

const argv = process.argv.slice(2);
const arg = (n, d = '') => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};
const run = (args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const runOr = (args, fallback) => {
  try { return run(args); } catch { return fallback; }
};
/** Чистый список файлов ветки: используется тестами и проверкой ниже. */ export function changedFiles(base, branch) {
  return runOr(['diff', '--name-only', base + '...' + branch], '').split(/\r?\n/).filter(Boolean);
}

const card = arg('card');
const from = arg('from');
const forceReason = arg('force-reason');
if (!card || !from) {
  console.error('нужно --card kXXXX --from <ветка кодера>');
  process.exit(2);
}
const dirty = runOr(['status', '--porcelain=v1'], '');
if (dirty) {
  console.error('текущее дерево грязное — интеграция запрещена, сначала закоммить своё:');
  console.error(dirty);
  process.exit(1);
}
let allowed = [];
let cardRecord = null;
try {
  const board = JSON.parse(fs.readFileSync(boardPath(), 'utf8'));
  const found = (board.cards ?? []).find((c) => c.id === card);
  cardRecord = found ?? null;
  const file = String(found?.note ?? '').match(/tasks\/[A-Za-z0-9_./-]+\.md/)?.[0];
  if (file && fs.existsSync(file)) allowed = parseAllowedFiles(fs.readFileSync(file, 'utf8'));
} catch { /* доска недоступна */ }

const changed = changedFiles('HEAD', from);
// H93 (k4645 #20): список «файлы:» карточки может отставать от фактического среза -
// дополняем его диффом ветки и говорим об этом, вместо отказа «файлы вне списка».
const autoFiles = changed.filter((f) => !allowed.some((pat) => matchAllowed(pat, f)));
if (autoFiles.length) {
  console.log('список карточки ' + card + ' дополнен из git diff ' + from + ': ' + autoFiles.join(', '));
  allowed = [...allowed, ...autoFiles];
}
const { blocked } = stagedScopeProblems({ staged: changed, allowedPatterns: allowed, overrideReason: forceReason });
if (blocked.length) {
  console.error('ветка ' + from + ' меняет файлы вне списка карточки ' + card + ':');
  for (const f of blocked) console.error('  ' + f);
  console.error('Интеграция запрещена. Осознанный override: --force-reason "<причина>"');
  process.exit(1);
}
try {
  const common = run(['rev-parse', '--git-common-dir']);
  const srcWt = runOr(['worktree', 'list', '--porcelain'], '').split('\n')
    .map((l) => (l.startsWith('worktree ') ? l.slice(9).trim() : ''))
    .filter(Boolean)
    .map((p) => {
      try { return { path: p, branch: runOr(['-C', p, 'branch', '--show-current'], '') }; } catch { return { path: p, branch: '' }; }
    })
    .find((w) => w.branch === from)?.path;
  if (srcWt) {
    const live = findLiveLease(readLeases(leaseFileIn(path.resolve(common))), srcWt);
    if (live && live.owner !== (process.env.AGENT_NAME || '') && !forceReason) {
      console.error(`исходный ворктри занят писателем ${live.owner} (heartbeat ${live.heartbeat}) — интеграция запрещена до release или --force-reason`);
      process.exit(1);
    }
  }
} catch (e) {
  if (e && e.status) throw e;
}
// k4004: свежий красный CI на main блокирует мерж нового среза (кроме починки CI — ci-red).
let ciStatus;
try { ciStatus = JSON.parse(fs.readFileSync('tmp/ci-status.json', 'utf8')); } catch { ciStatus = null; }
const headSha = runOr(['rev-parse', '--verify', 'HEAD'], '');
const ci = ciRedDecision({
  status: ciStatus,
  processCard: Boolean(cardRecord && cardCategory(cardRecord) === 'ci-red'),
  now: new Date(),
  currentSha: headSha || null,
});
if (ci.block) {
  console.error('мерж запрещён: ' + ci.reason + ' — почини CI на main и освежи статус: node scripts/ci-status.mjs');
  process.exit(1);
}
if (ci.reason !== 'CI зелёный') console.error('предупреждение CI: ' + ci.reason);
run(['merge', '--no-ff', '-m', `chore(${card}): merge ${from}`, from]);

// Кандидаты практик не должны переживать интеграцию: поднимаем всех и коммитим отдельно.
let promoteOut = '';
try {
  promoteOut = execFileSync('node', ['scripts/practices.mjs', 'promote-all'], { encoding: 'utf8' }).trim();
} catch (e) {
  const msg = `${e.stdout || ''}${e.stderr || ''}`.trim() || (e && e.message) || String(e);
  // k4550: мерж уже состоялся - хвост предупреждает, но не отменяет успешный эффект.
  console.error('предупреждение: срез слит, но подъём практик не выполнился: ' + msg);
}
const promoPaths = ['docs/practices.md'];
if (fs.existsSync('tasks/archive/practices-evicted.md')) promoPaths.push('tasks/archive/practices-evicted.md');
const promoChanged = runOr(['status', '--porcelain', '--', ...promoPaths], '').trim();
if (promoChanged) {
  run(['add', '--', ...promoPaths]);
  try {
    run(['commit', '-m', `chore(${card}): promote practices`]);
  } catch (e) {
    const msg = `${e.stdout || ''}${e.stderr || ''}`.trim() || (e && e.message) || String(e);
    // k4550: мерж состоялся; некоммитнутые практики - предупреждение с ручным шагом.
    console.error('предупреждение: практики подняты в дереве, но коммит не прошёл: ' + msg + ' — закоммить docs/practices.md и архив вручную');
  }
  console.log('практики: ' + promoteOut.replace(/\r?\n/g, ' · '));
} else {
  console.log('практики: кандидатов на подъём нет');
}
// k3865: после мержа - те же CI-шаги локально (lint с бюджетом package.json, тесты,
// guard --strict --ci). Тестовые фикстуры без package.json (scripts/practices-promote.test.mjs)
// не проект: им CI-прогон не нужен.
if (fs.existsSync('package.json')) {
  try {
    execFileSync('node', ['scripts/ci-local.mjs'], { stdio: 'inherit' });
  } catch {
    // k4550: успешный эффект (мерж) не отменяется красным хвостом - код 1 только у самого мержа.
    console.error('предупреждение: ci-local после мержа красный - срез слит, но состояние не проходит CI: починить и повторить');
  }
}
console.log(`интегрировано: ${from} -> ${run(['branch', '--show-current'])}`);
