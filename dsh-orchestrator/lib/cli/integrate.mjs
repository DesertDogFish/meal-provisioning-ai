#!/usr/bin/env node
/**
 * process-14.12: интеграция среза — МЕРЖ ветки кодера, а не копирование файлов.
 * Копирование из грязного ворктри тащило незакоммиченное полу-состояние (ретро H83).
 *   node scripts/integrate.mjs --card kXXXX --from coder-1 [--force-reason "…"]
 *     [--resolve-tasks-ours|--strict-conflicts]
 *
 * k5113: до мержа - pre-check конфликтов (git merge-tree, дерево не трогается): пути печатаются.
 * Конфликт только в tasks/** снимается версией главной ветки (владельца) с предупреждением;
 * конфликт в коде - отказ как раньше. --strict-conflicts выключает авторазрешение,
 * --resolve-tasks-ours возвращает (последний флаг побеждает).
 *
 * k4886: проверки dirty/files/ci/конфликта и сам мерж живут в сервисе
 * scripts/lib/services/integrate.mjs; он же пишет integrate_attempt / integrate_ok /
 * integrate_refusal в store. Здесь остаются аргументы, контекст карточки, lease,
 * решение по свежести CI и печать: коды выхода и текст для человека прежние.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import { boardPath } from '../guard/lib/board.mjs';
import { parseAllowedFiles } from '../process/staged-scope.mjs';
import { findLiveLease, leaseFileIn, readLeases } from '../worktree-lease.mjs';
import { cardCategory } from '../guard/lib/process-card.mjs';
import { ciRedDecision } from '../process/ci-red.mjs';
import { readCiStatus } from '../process/ci-status.mjs';
import { openStore } from '../store/index.mjs';
import { integrateSlice } from '../services/integrate.mjs';
import { attributionContext } from '../experiments/effective-settings.mjs';
import { planBoard } from './migrate-to-store.mjs';
import { bundleArgs } from '../runtime-paths.mjs';
import { main as localCiMain } from '../process/local-ci.mjs';

const argv = process.argv.slice(2);
const arg = (n, d = '') => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};
const run = (args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const runOr = (args, fallback) => {
  try { return run(args); } catch { return fallback; }
};

const card = arg('card');
const from = arg('from');
const forceReason = arg('force-reason');
// k5113: авторазрешение конфликтов task-файлов включено по умолчанию; последний флаг побеждает.
let resolveTasksOurs = true;
for (const flag of argv) {
  if (flag === '--strict-conflicts') resolveTasksOurs = false;
  else if (flag === '--resolve-tasks-ours') resolveTasksOurs = true;
}
if (!card || !from) {
  console.error('нужно --card kXXXX --from <ветка кодера>');
  process.exit(2);
}

// Контекст карточки: доска пока источник списка файлов и категории.
let board = null;
let cardRecord = null;
let allowed = [];
const boardFile = boardPath();
try {
  board = JSON.parse(fs.readFileSync(boardFile, 'utf8'));
  cardRecord = (board.cards ?? []).find((c) => c.id === card) ?? null;
  const file = String(cardRecord?.note ?? '').match(/tasks\/[A-Za-z0-9_./-]+\.md/)?.[0];
  if (file && fs.existsSync(file)) allowed = parseAllowedFiles(fs.readFileSync(file, 'utf8'));
} catch { /* доска недоступна */ }

// Живой чужой lease на исходном ворктри блокирует без причины и одобрения.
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

// Свежесть и sha статуса CI решает общее правило ci-red.mjs; сервису уходит только
// блокирующий статус, иначе он блокировал бы и устаревший красный (поведение менялось бы).
const ciStatus = readCiStatus();
const headSha = runOr(['rev-parse', '--verify', 'HEAD'], '');
const ciRedCard = Boolean(cardRecord && cardCategory(cardRecord) === 'ci-red');
const ci = ciRedDecision({ status: ciStatus, processCard: ciRedCard, now: new Date(), currentSha: headSha || null });
if (!ci.block && ci.reason !== 'CI зелёный') console.error('предупреждение CI: ' + ci.reason);

// k5113: pre-check до мержа - какие пути конфликтуют и что с ними будет; дерево не трогается.
const sourceBranch = runOr(['symbolic-ref', '--short', 'HEAD'], '');
const precheck = mergeTreeConflicts(sourceBranch, from);
const resolution = planConflictResolution(precheck.paths, { resolveTasksOurs });
printPrecheck({ from, sourceBranch, precheck, resolution, resolveTasksOurs });

ensureRuntimeIgnored();

// Хранилище событий: .dsh/orchestrator.db главного checkout (правило store/db.mjs).
let store;
try {
  store = openStore({});
} catch (error) {
  console.error('хранилище событий не открылось: ' + (error?.message ?? error));
  process.exit(1);
}
let result = null;
let failure = null;
let augmented = [];
try {
  ensureStoreCard(store, { cardId: card, board, boardFile });
  const lastEventId = store.events.list({ cardId: card, limit: 1 })[0]?.id ?? 0;
  const integrate = () => integrateSlice({
    store,
    cardId: card,
    branch: from,
    repo: process.cwd(),
    sourceBranch,
    expectedFiles: allowed,
    preCheck: true,
    ciStatus: ci.block ? ciStatus : null,
    ciRedCard,
    mergeMessage: `chore(${card}): merge ${from}`,
  });
  result = resolution.resolve ? withTasksOursMerge(integrate) : integrate();
  // Разрешение не молчит: событие карточки рядом с integrate_ok сервиса.
  if (result.ok && resolution.resolve) {
    store.events.append({
      kind: 'integrate_tasks_resolved',
      cardId: card,
      ...attributionContext(store.settings, {
        experiments: store.settings.experiments.list(),
        cardId: card,
      }),
      payload: { files: resolution.tasks, takenFrom: sourceBranch, branch: from },
    });
  }
  augmented = store.events.list({ cardId: card, kind: 'integrate_files_augmented', limit: 100 })
    .filter((event) => event.id > lastEventId)
    .sort((a, b) => a.id - b.id);
} catch (error) {
  failure = error;
} finally {
  store.close();
}
if (failure) {
  console.error('интеграция не выполнена: ' + (failure?.message ?? failure));
  process.exit(1);
}

for (const event of augmented) {
  const files = Array.isArray(event.payload?.files) ? event.payload.files : [];
  console.log('список карточки ' + card + ' дополнен из git diff ' + from + ': ' + files.join(', '));
}

/** Текст отказа для человека: прежние сообщения CLI, данные - из refusal сервиса. */
function printRefusal(refusal) {
  const reason = refusal?.reason;
  const detail = String(refusal?.detail ?? '');
  if (reason === 'dirty') {
    console.error('текущее дерево грязное — интеграция запрещена, сначала закоммить своё:');
    const listing = detail.replace(/^грязное дерево:\n?/, '');
    if (listing) console.error(listing);
    return;
  }
  if (reason === 'files') {
    console.error('ветка ' + from + ' меняет файлы вне списка карточки ' + card + ':');
    for (const file of detail.replace(/^вне списка карточки:\s*/, '').split(/,\s*/).filter(Boolean)) {
      console.error('  ' + file);
    }
    console.error('Интеграция запрещена. Осознанный override: --force-reason "<причина>"');
    return;
  }
  if (reason === 'ci') {
    const why = ci.block ? ci.reason : detail;
    console.error('мерж запрещён: ' + why + ' — почини CI на main и освежи статус: node scripts/ci-status.mjs');
    return;
  }
  console.error('мерж не прошёл (' + reason + '): ' + detail);
}

if (!result.ok) {
  printRefusal(result.refusal);
  process.exit(1);
}
if (resolution.resolve) {
  console.log('task-файл: взята версия владельца (' + sourceBranch + '), файл среза - в отчёте кодера: ' + resolution.tasks.join(', '));
}

// Кандидаты практик не должны переживать интеграцию: поднимаем всех и коммитим отдельно.
let promoteOut = '';
try {
  promoteOut = execFileSync('node', bundleArgs('cli/practices', ['promote-all']), { encoding: 'utf8' }).trim();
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
// k3865/k5984: после мержа - те же CI-шаги локально (lint с бюджетом package.json, тесты,
// guard --strict --ci): код шагов в бандле, значения (скрипты, бюджет) - в product package.json.
// Тестовые фикстуры без package.json (scripts/practices-promote.test.mjs) не проект: им CI не нужен.
if (fs.existsSync('package.json')) {
  const code = localCiMain({ root: process.cwd() });
  // k4550: успешный эффект (мерж) не отменяется красным хвостом - код 1 только у самого мержа.
  if (code !== 0) console.error('предупреждение: ci-local после мержа красный - срез слит, но состояние не проходит CI: починить и повторить');
}
console.log(`интегрировано: ${from} -> ${run(['branch', '--show-current'])}`);

/**
 * k4886: integrate_* события пишутся в store, и cards там - внешний ключ события.
 * Карточки ещё живут в .dsh-kanban.json, поэтому на свежей БД вставка события падала бы
 * FOREIGN KEY. Недостающая карточка досоздаётся по доске тем же маппером, что
 * migrate-to-store (planBoard), идемпотентно: миграция потом её пропустит (exists).
 */
function ensureStoreCard(store, { cardId, board, boardFile }) {
  if (store.cards.get(cardId)) return;
  const plan = board ? planBoard(board, { boardFile }) : null;
  const entry = plan?.cards.find((item) => item.input.id === cardId) ?? null;
  // order_no - порядок доски, а не журнала: у досозданной карточки его нет.
  const input = entry
    ? { ...entry.input, orderNo: null }
    : { id: cardId, columnId: 'triage', title: cardId, createdAt: new Date().toISOString() };
  if (entry) {
    const column = plan.columns.find((item) => item.id === input.columnId);
    if (column && !store.columns.get(column.id)) {
      store.columns.save({ id: column.id, title: column.title, position: column.position, wipLimit: column.wipLimit });
    }
  } else if (!store.columns.get(input.columnId)) {
    const position = store.columns.list().reduce((max, column) => Math.max(max, column.position), -1) + 1;
    store.columns.save({ id: input.columnId, title: 'Triage', position });
  }
  // Внешние ключи, которых ещё нет в store, не должны мешать записи события.
  if (input.parentId && !store.cards.get(input.parentId)) input.parentId = null;
  if (input.prevId && !store.cards.get(input.prevId)) input.prevId = null;
  if (input.releaseId && !store.releases?.get?.(input.releaseId)) input.releaseId = null;
  store.cards.create(input);
}

/**
 * Store - рантайм в .dsh/ рабочего дерева, и он не должен попадать в git status:
 * в проекте каталог закрыт .gitignore. Если правила нет (фикстура, чужой репозиторий),
 * дописываем .dsh/ в локальный .git/info/exclude - отслеживаемые файлы не меняются,
 * а проверка «дерево грязное» видит только настоящие правки.
 */
function ensureRuntimeIgnored() {
  try {
    execFileSync('git', ['check-ignore', '-q', '.dsh/orchestrator.db'], { stdio: 'ignore' });
    return;
  } catch { /* правила нет - добавляем */ }
  try {
    const info = path.join(path.resolve(run(['rev-parse', '--git-common-dir'])), 'info');
    fs.mkdirSync(info, { recursive: true });
    fs.appendFileSync(path.join(info, 'exclude'), '\n# рантайм оркестратора (store)\n.dsh/\n', 'utf8');
  } catch (error) {
    console.error('предупреждение: .dsh/ не игнорируется git, exclude не дописан: ' + (error?.message ?? error));
  }
}

/** k5113: task-файл - путь под tasks/ (единственное, что разрешается версией главной ветки). */
function isTaskFile(file) {
  return String(file).replace(/\\/g, '/').startsWith('tasks/');
}

/**
 * k5113: пробный мерж без рабочего дерева (git merge-tree --write-tree). Возвращает
 * конфликтующие пути; ошибка (старый git, битая ветка) означает «политику не применяем».
 */
function mergeTreeConflicts(sourceBranch, branch) {
  try {
    execFileSync('git', ['merge-tree', '--write-tree', '--name-only', sourceBranch, branch], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { paths: [], error: '' };
  } catch (error) {
    if (error?.status !== 1) return { paths: [], error: String(error?.stderr || error?.message || error).trim() };
    // Вывод: OID дерева, затем конфликтующие пути до пустой строки, затем информационные сообщения.
    const lines = String(error.stdout ?? '').split(/\r?\n/);
    const paths = [];
    for (const line of lines.slice(1)) {
      if (!line.trim()) break;
      paths.push(line.trim());
    }
    if (!paths.length) return { paths: [], error: 'merge-tree не вернул список путей' };
    return { paths, error: '' };
  }
}

/** k5113: пути делятся на task-файлы (снимаются) и код (отказ). Разрешаем только tasks-only. */
function planConflictResolution(paths, { resolveTasksOurs }) {
  const tasks = paths.filter((file) => isTaskFile(file));
  const code = paths.filter((file) => !isTaskFile(file));
  return { tasks, code, resolve: resolveTasksOurs && tasks.length > 0 && code.length === 0 };
}

/** k5113: pre-check печатает пути и решение по ним - разрешение не молчит. */
function printPrecheck({ from, sourceBranch, precheck, resolution, resolveTasksOurs }) {
  if (precheck.error) {
    console.error('pre-check не выполнен (' + precheck.error + '): авторазрешение task-файлов не применяется');
    return;
  }
  if (!precheck.paths.length) return;
  console.log('pre-check ' + from + ' -> ' + sourceBranch + ': конфликтующие пути (' + precheck.paths.length + '):');
  for (const file of precheck.paths) console.log('  ' + file);
  if (resolution.code.length) {
    console.error('код-конфликт: ' + resolution.code.join(', ') + ' - авторазрешение task-файлов не применяется, мерж будет отклонён');
  } else if (!resolveTasksOurs) {
    console.error('--strict-conflicts: авторазрешение отключено - конфликт в ' + resolution.tasks.join(', ') + ' отклонит мерж');
  } else {
    console.log('task-файлы (' + resolution.tasks.length + '): конфликт снимается версией ' + sourceBranch + ' (владельца) - версия среза останется в ветке ' + from + ' и отчёте кодера');
  }
}

/**
 * k5113: на время мержа tasks/** разрешаются версией главной ветки («ours»).
 * Атрибуты и merge-драйвер передаются только через окружение процесса: файлы репозитория
 * и его конфиг не меняются, после мержа окружение восстановлено.
 */
function withTasksOursMerge(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'integrate-attrs-'));
  const attributesFile = path.join(dir, 'attributes');
  fs.writeFileSync(attributesFile, 'tasks/** merge=tasks-ours\n', 'utf8');
  // Унаследованные GIT_CONFIG_* (их передаёт родительский git) сохраняются: свои дописываем в конец.
  const base = Number(process.env.GIT_CONFIG_COUNT ?? 0) || 0;
  const injected = {
    ['GIT_CONFIG_KEY_' + base]: 'core.attributesFile',
    ['GIT_CONFIG_VALUE_' + base]: attributesFile,
    ['GIT_CONFIG_KEY_' + (base + 1)]: 'merge.tasks-ours.driver',
    ['GIT_CONFIG_VALUE_' + (base + 1)]: 'true',
    GIT_CONFIG_COUNT: String(base + 2),
  };
  const saved = Object.keys(injected).map((key) => [key, process.env[key]]);
  Object.assign(process.env, injected);
  try {
    return fn();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
