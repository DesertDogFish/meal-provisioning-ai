// Тесты scripts/guard.mjs — правил, которые не зависят от git и работают по файлам.
// Guard — главный гейт проекта (35 правил): ложное срабатывание блокирует коммиты и запуски,
// пропуск — прячет настоящий дефект. Тестируем по группам на мини-проекте в temp.
//
// Группы здесь: доска (схема, сироты, метки, WIP, completedAt), задачи (Status: DONE),
// фидбек (сортировка, статусы). Git-правила (журналы, дерево, коммит) — в отдельном файле.
import { execFileSync } from 'node:child_process';
import { UPDATED_PREFIX, contentHash, markerWithHash } from '../../../lib/dashboard-sections.mjs';
import { withBoard } from '../../../lib/guard/lib/board.mjs';
import { openStore } from '../../../lib/store/index.mjs';
import { importJournals } from '../../../lib/services/iteration-journal.mjs';
import { seedBoardStore } from '../../../testlib/seed-board-store.mjs';
import { commitRepo, initRepo } from '../../../testlib/repo-fixture.mjs';
import { copyScriptsFixture, projectFixture, seedProductLayout } from '../../../testlib/fixtures.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { expect } from '../../../testlib/expect.mjs';

const fixture = projectFixture({ id: import.meta.url });
const GUARD_SCRIPTS = ['guard.mjs', 'guard-test-stub.mjs', 'guard-test-stub-legacy.txt', 'iterations.mjs', 'hypotheses.mjs', 'drift.mjs', 'metrics-report.mjs', 'feedback-verify.mjs', 'coder-pool.mjs', 'mode-guard.mjs', 'process-budget.mjs', 'install-hooks.mjs', 'check-staged-scope.mjs', 'worktree.mjs', 'migrate-to-store.mjs', 'worktree-lease.mjs', 'check-coverage-include.mjs', 'dep-budget.json', 'dup-budget.json', 'lint-budget.json', 'lint-budget-debt.json', 'process-budget.json', 'coverage-include-legacy.txt', 'confirmed-rules.json', 'knip-budget.json', 'coverage-baseline.json'];
let dir = null;

// Оценка живёт в полях карточки (k5928): note - только описание задачи, строка «Оценка: …» в нём ничего не значит.
const CARD = (id, columnId, note = 'Задача: tasks/t.md', extra = {}) => ({ id, columnId, title: id, note, comments: [], images: [], createdAt: '2026-12-01T00:00:00.000Z', complexity: 2, estimateMinutes: 10, ...extra });

function makeProject({ cards = [], labels = [{ name: 'bug' }], schemaVersion = 6, completedColumnId = 'c4', taskFiles = {}, feedback = null, cycle = null, cycleJson = null, retro = null } = {}) {
  dir = fixture.reset('guard', (d) => {
    fs.mkdirSync(path.join(d, 'tasks'), { recursive: true });
    copyScriptsFixture(d, GUARD_SCRIPTS);
    fs.rmSync(path.join(d, 'scripts', 'process-config.json'), { force: true });
    initRepo(d, 'base');
  }).dir;
  fs.writeFileSync(
    path.join(dir, '.dsh-kanban.json'),
    JSON.stringify({ schemaVersion, completedColumnId, columns: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }], labels, cards }),
    'utf8',
  );
  for (const [name, body] of Object.entries(taskFiles)) fs.writeFileSync(path.join(dir, 'tasks', name), body, 'utf8');
  if (feedback !== null) fs.writeFileSync(path.join(dir, 'tasks', 'agent-feedback.md'), feedback, 'utf8');
  if (cycle !== null) fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), cycle, 'utf8');
  if (cycleJson !== null) fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.json'), cycleJson, 'utf8');
  if (retro !== null) fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), retro, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| дата | карточка |\n|---|---|\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), '', 'utf8');
  fs.writeFileSync(path.join(dir, 'scripts', 'inject-template.md'), 'Ревизия инжекта после итерации: 0\n', 'utf8');
  const dashBody = '\n# Дашборд\n\nпустой проектный дашборд\n';
  const dashDate = UPDATED_PREFIX + new Date().toISOString().slice(0, 10) + '\n';
  const dashDraft = markerWithHash('') + '\n' + dashDate + dashBody;
  fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'docs', 'dashboard.md'), markerWithHash(contentHash(dashDraft)) + '\n' + dashDate + dashBody, 'utf8');
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'export const a = 1;\n', 'utf8');
  commitRepo(dir, 'k1: base');
  execFileSync('node', ['scripts/install-hooks.mjs'], { cwd: dir, encoding: 'utf8' });
  const later = new Date(Date.now() + 60_000);
  for (const f of ['tasks/metrics-log.md', 'tasks/retro-log.md']) {
    try {
      fs.utimesSync(path.join(dir, f), later, later);
    } catch {
      continue;
    }
  }
  // Рантайм читает доску из store: тестовая доска импортируется тем же migrate-to-store,
  // что и в жизни. Store не должен попадать в git status - в проекте он в .gitignore.
  try {
    fs.appendFileSync(path.join(dir, '.git', 'info', 'exclude'), '\n.dsh/\n');
    execFileSync('node', ['scripts/migrate-to-store.mjs', '--apply'], { cwd: dir, stdio: 'ignore', timeout: 60000 });
  } catch { /* доска не мигрирует - guard увидит пустую доску и это заметно в тесте */ }
  // k5980: продуктовые пути - настройки store; фикстура объявляет ту же раскладку, что проверяют тесты.
  seedProductLayout(dir);
  return dir;
}

/** Вердикт ревью в store: тем же импортом, что штатный перенос хвоста reviews.jsonl. */
function seedReview(rows) {
  const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
  try {
    return store.reviews.importRows(rows);
  } finally {
    store.close();
  }
}

/** Журналы файлов -> store перед guard: рантайм читает только store (k5887). */
function seedJournals() {
  const file = path.join(dir, '.dsh', 'orchestrator.db');
  if (!dir || !fs.existsSync(file)) return;
  let store;
  try { store = openStore({ file }); } catch { return; }
  try { importJournals({ store, root: dir }); } catch { /* store сломан намеренно - тест про это */ } finally { store.close(); }
}

function guard(args = [], cwd = dir) {
  seedJournals();
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/guard.mjs', ...args], { cwd, encoding: 'utf8', timeout: 60000 });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

/** Есть ли косяк, начатая с указанной метки правила. */
// k1908: guard печатает правило человеческими словами, а машинный код — в конце
// строки («Правило: WIP»). Принимаем оба вида, чтобы старые ожидания не гнили.
// k1908: guard печатает правило человеческими словами, а машинный код — в конце
// строки («Правило: WIP»). Принимаем оба вида, чтобы старые ожидания не гнили.
// Внимание: \\b после кириллицы в JS не работает (\\w — только латиница),
// поэтому границу слова задаём вручную: пробел/конец строки после тега.
const has = (out, tag) =>
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- tag - имя правила из теста
  new RegExp(`\\[${tag}\\]`).test(out) || new RegExp(`Правило:\\s*${tag}(?=\\s|$)`).test(out);

describe('guard.mjs: API-режим --json', () => {
  it('отдаёт структуру problems/ok/counts без чтения кода гарда', () => {
    makeProject({ cards: [CARD('k1', 'c1', 'Задача: tasks/done.md')], taskFiles: { 'done.md': 'Status: DONE\n' } });
    const r = guard(['--json']);
    const j = JSON.parse(r.out.trim().split('\n').at(-1));
    expect(Array.isArray(j.problems)).toBe(true);
    expect(j.problems.some((p) => p.text.includes('DONE'))).toBe(true);
    expect(j.counts.problems).toBe(j.problems.length);
  });
});

describe('guard.mjs: --worktree - чужой долг не блокирует (k4645 #18)', () => {
  let wtParent = null;
  const addLinked = () => {
    wtParent = fs.mkdtempSync(path.join(os.tmpdir(), 'wtx-'));
    const wt = path.join(wtParent, 'wt-x');
    execFileSync('git', ['worktree', 'add', '-q', wt, '-b', 'coder-x'], { cwd: dir, encoding: 'utf8' });
    return wt;
  };
  const acquire = (wt, card) => execFileSync('node', ['scripts/worktree-lease.mjs', 'acquire', '--worktree', wt, '--owner', 'coder-x', '--card', card], { cwd: dir, encoding: 'utf8' });
  const lastJson = (out) => JSON.parse(out.trim().split('\n').at(-1));
  afterEach(() => {
    if (wtParent && fs.existsSync(wtParent)) fs.rmSync(wtParent, { recursive: true, force: true });
    wtParent = null;
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('своя карточка (lease) блокирует, чужая - предупреждение', () => {
    makeProject({
      cards: [CARD('k1', 'c2', 'Задача: tasks/k1.md\nОценка: C2 · 10 мин'), CARD('k2', 'c2', 'Задача: tasks/k2.md\nОценка: C2 · 10 мин')],
      taskFiles: { 'k1.md': 'Status: IN_PROGRESS\n', 'k2.md': 'Status: IN_PROGRESS\n' },
    });
    const wt = addLinked();
    acquire(wt, 'k1');
    const r = guard(['--worktree', wt, '--json'], wt);
    const j = lastJson(r.out);
    const own = j.problems.map((p) => p.text).join('\n');
    const foreign = j.foreign.map((p) => p.text).join('\n');
    expect(own).toMatch(/k1/);
    expect(own).not.toMatch(/k2/);
    expect(foreign).toMatch(/k2/);
    expect(foreign).not.toMatch(/k1/);
    // в linked worktree режим включается сам, без флага
    const auto = lastJson(guard(['--json'], wt).out);
    expect(auto.foreign.map((p) => p.text).join('\n')).toMatch(/k2/);
    // в главном checkout (вне worktree) чужой долг по-прежнему блокирует
    const off = lastJson(guard(['--json'], dir).out);
    expect(off.problems.map((p) => p.text).join('\n')).toMatch(/k2/);
  });

  it('только чужой долг - --strict выходит 0', () => {
    makeProject({
      cards: [CARD('k1', 'c2', 'Задача: tasks/k1.md\nОценка: C2 · 10 мин'), CARD('k2', 'c2', 'Задача: tasks/k2.md\nОценка: C2 · 10 мин')],
      taskFiles: { 'k1.md': 'Status: IN_PROGRESS\n', 'k2.md': 'Status: IN_PROGRESS\n' },
    });
    const wt = addLinked();
    // настройки процесса - в store главного checkout: из linked worktree он тот же
    const wtStore = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      wtStore.settings.set('pool.models', [{ model: 'm/1', count: 2 }]);
      wtStore.settings.set('pool.branch', 'dev');
      wtStore.settings.set('pool.worktreePolicy', 'all-coders');
      wtStore.settings.set('pool.approvedBy', 'owner');
      wtStore.settings.set('pool.date', '2026-12-17');
    } finally { wtStore.close(); }
    acquire(wt, 'k1');
    fs.appendFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), JSON.stringify({
      kind: 'start', ts: new Date().toISOString(), card: 'k1', agent: 'coder-x', role: 'coder',
      model: 'm/1', brief: 'tmp/brief-coder-x.md', estimate_min: 10, complexity: 2, worktree: wt.replace(/\\/g, '/'),
    }) + '\n');
    const r = guard(['--worktree', wt, '--json', '--strict'], wt);
    const j = lastJson(r.out);
    expect(j.counts.foreign).toBeGreaterThan(0);
    expect(j.foreign.map((p) => p.text).join('\n')).toMatch(/k2/);
    expect(j.problems).toEqual([]);
    expect(r.code).toBe(0);
  });
});

describe('guard.mjs: доска и WIP', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('карточка без файла задачи → косяк доски', () => {
    makeProject({ cards: [CARD('k1', 'c1', 'без ссылки на задачу')], taskFiles: {} });
    const r = guard();
    expect(r.out).toMatch(/карточек без файла задачи/);
  });

  it('файл задачи без карточки → косяк доски', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n', 'orphan.md': 'Status: READY\n' } });
    const r = guard();
    expect(r.out).toMatch(/файлов задач без карточки/);
  });

  it('Done-карточка ссылается на файл, перенесённый в tasks/done/ → не сирота', () => {
    makeProject({ cards: [CARD('k1', 'c4')], taskFiles: {} });
    fs.mkdirSync(path.join(dir, 'tasks', 'done', '2026-12'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tasks', 'done', '2026-12', 't.md'), 'Status: DONE\n', 'utf8');
    const r = guard();
    expect(r.out).not.toMatch(/карточек без файла задачи/);
  });

  it('карточка ссылается на untracked файл задачи → косяк (в CI будет «без файла»)', () => {
    makeProject({
      cards: [CARD('k1', 'c1', 'Задача: tasks/new-task.md\nОценка: C2 · 10 мин')],
    });
    fs.writeFileSync(path.join(dir, 'tasks', 'new-task.md'), 'Status: READY\n', 'utf8');
    const r = guard();
    expect(r.out).toMatch(/k1 ссылается на незакоммиченный файл задачи tasks\/new-task\.md/);
    expect(r.out).toMatch(/git add tasks\/new-task\.md/);
  });

  it('больше двух In Progress → косяк WIP', () => {
    makeProject({
      cards: [CARD('k1', 'c2'), CARD('k2', 'c2', 'Задача: tasks/u.md'), CARD('k3', 'c2', 'Задача: tasks/v.md')],
      taskFiles: { 't.md': 'Status: IN_PROGRESS\n', 'u.md': 'Status: IN_PROGRESS\n', 'v.md': 'Status: IN_PROGRESS\n' },
    });
    const r = guard();
    expect(has(r.out, 'WIP')).toBe(true);
  });

  it('--ci не применяет локальные лимиты сессии: процессный-WIP и WIP пропущены', () => {
    makeProject({
      cards: [
        CARD('k1', 'c2', 'Задача: tasks/t.md\nОценка: C2 · 10 мин', { title: 'process guard: лимиты' }),
        CARD('k2', 'c2', 'Задача: tasks/u.md\nОценка: C2 · 10 мин'),
        CARD('k3', 'c2', 'Задача: tasks/v.md\nОценка: C2 · 10 мин'),
      ],
      taskFiles: { 't.md': 'Status: IN_PROGRESS\n', 'u.md': 'Status: IN_PROGRESS\n', 'v.md': 'Status: IN_PROGRESS\n' },
    });
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'worker-settings.json'), JSON.stringify({ processWipLimit: 1, reviewWipLimit: 2, reviewFirst: true }), 'utf8');
    const ci = guard(['--ci']);
    expect(has(ci.out, 'процессный-WIP')).toBe(false);
    expect(has(ci.out, 'WIP')).toBe(false);
    expect(ci.out).toMatch(/настройки сессии .* пропущены в --ci/);
    const local = guard();
    expect(has(local.out, 'процессный-WIP')).toBe(true);
  });

  it('--ci не красится живым состоянием: открытый замер и In Progress → --ci 0, --strict 1', () => {
    makeProject({
      cards: [CARD('k1', 'c2', 'Задача: tasks/t.md\nОценка: C2 · 10 мин')],
      taskFiles: { 't.md': 'Status: IN_PROGRESS\n' },
    });
    fs.appendFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), JSON.stringify({ kind: 'start', agent: 'coder-1', card: 'k1', ts: new Date().toISOString() }) + '\n');
    const ci = guard(['--strict', '--ci']);
    expect(ci.code).toBe(0);
    expect(ci.out).toMatch(/дрейф: открытые замеры пропущены в --ci/);
    const local = guard(['--strict']);
    expect(local.code).toBe(1);
  });

  it('--ci судит закрытое: Done без итерации красный и в --ci', () => {
    makeProject({
      cards: [CARD('k1', 'c4', 'Задача: tasks/done/2026-12/t.md\nОценка: C2 · 10 мин', {
        completedAt: '2026-12-15T10:00:00Z',
        comments: [{ id: 'm1', content: 'сделано', source: 'agent', createdAt: '2026-12-15T10:00:00Z' }],
      })],
      taskFiles: {},
    });
    fs.mkdirSync(path.join(dir, 'tasks', 'done', '2026-12'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tasks', 'done', '2026-12', 't.md'), 'Status: DONE\n', 'utf8');
    execFileSync('git', ['add', '-A'], { cwd: dir });
    execFileSync('git', ['commit', '-q', '--no-verify', '-m', 'k1: done file'], { cwd: dir });
    const ci = guard(['--strict', '--ci']);
    expect(ci.code).toBe(1);
    expect(ci.out).toMatch(/Done без итерации: k1/);
  });

  it('k3576: пул занят починкой CI/гейтов — WIP и процессный-WIP не блокируют', () => {
    makeProject({
      cards: [
        CARD('k1', 'c2', 'Задача: tasks/t.md\nОценка: C2 · 10 мин', { title: 'CI: починить Frontend Tests' }),
        CARD('k2', 'c2', 'Задача: tasks/u.md\nОценка: C2 · 10 мин', { title: 'CI: починить Lint Budget' }),
        CARD('k3', 'c2', 'Задача: tasks/v.md\nОценка: C2 · 10 мин', { title: 'CI: починить Dep Budget' }),
      ],
      taskFiles: { 't.md': 'Status: IN_PROGRESS\n', 'u.md': 'Status: IN_PROGRESS\n', 'v.md': 'Status: IN_PROGRESS\n' },
    });
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'coder-pool.json'), JSON.stringify({
      size: 2, members: ['coder-1', 'coder-2'], models: { 'coder-1': 'm/savant', 'coder-2': 'm/savant' },
      reviewer: 1, approvedBy: 'owner', date: '2026-12-15', worktreePolicy: 'all-coders',
    }), 'utf8');
    const r = guard();
    expect(has(r.out, 'WIP')).toBe(false);
    expect(has(r.out, 'процессный-WIP')).toBe(false);
    expect(r.out).toMatch(/в работе только починка CI\/гейтов/);
  });

  it('k3576: продуктовая карточка в работе — прежний лимит WIP', () => {
    makeProject({
      cards: [
        CARD('k1', 'c2', 'Задача: tasks/t.md\nОценка: C2 · 10 мин', { title: 'CI: починить Frontend Tests' }),
        CARD('k2', 'c2', 'Задача: tasks/u.md\nОценка: C2 · 10 мин', { title: 'CI: починить Lint Budget' }),
        CARD('k3', 'c2', 'Задача: tasks/v.md\nОценка: C2 · 10 мин', { title: 'Экран каталога' }),
      ],
      taskFiles: { 't.md': 'Status: IN_PROGRESS\n', 'u.md': 'Status: IN_PROGRESS\n', 'v.md': 'Status: IN_PROGRESS\n' },
    });
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'coder-pool.json'), JSON.stringify({
      size: 2, members: ['coder-1', 'coder-2'], models: { 'coder-1': 'm/savant', 'coder-2': 'm/savant' },
      reviewer: 1, approvedBy: 'owner', date: '2026-12-15', worktreePolicy: 'all-coders',
    }), 'utf8');
    const r = guard();
    expect(has(r.out, 'WIP')).toBe(true);
  });

  it('пул из store (а не tmp)', () => {
    makeProject({
      cards: [CARD('k1', 'c2', 'Задача: tasks/t.md\nОценка: C2 · 10 мин')],
      taskFiles: { 't.md': 'Status: IN_PROGRESS\n' },
    });
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      store.settings.set('pool.models', [{ model: 'm/x', count: 1 }]);
      store.settings.set('pool.worktreePolicy', 'all-coders');
      store.settings.set('pool.approvedBy', 'owner');
      store.settings.set('pool.date', '2026-12-14');
    } finally { store.close(); }
    const r = guard();
    expect(r.out).toMatch(/пул: пул 1 \(coder-1\).*store → pool/);
  });

  it('пул объявлен на 3: три In Progress — не косяк WIP', () => {
    makeProject({
      cards: [CARD('k1', 'c2'), CARD('k2', 'c2', 'Задача: tasks/u.md'), CARD('k3', 'c2', 'Задача: tasks/v.md')],
      taskFiles: { 't.md': 'Status: IN_PROGRESS\n', 'u.md': 'Status: IN_PROGRESS\n', 'v.md': 'Status: IN_PROGRESS\n' },
    });
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'coder-pool.json'), JSON.stringify({
      size: 3, members: ['coder-1', 'coder-2', 'coder-3'],
      models: { 'coder-1': 'm/savant', 'coder-2': 'm/savant', 'coder-3': 'm/deepseek' },
      reviewer: 1, approvedBy: 'owner', date: '2026-12-14', worktreePolicy: 'all-coders',
    }), 'utf8');
    const r = guard();
    expect(has(r.out, 'WIP')).toBe(false);
  });

  it('doneLimit из process-budget.json, а не хардкод 15', () => {
    makeProject({
      cards: [CARD('k1', 'c4'), CARD('k2', 'c4'), CARD('k3', 'c4')],
      taskFiles: { 't.md': 'Status: IN_PROGRESS\n' },
    });
    fs.writeFileSync(path.join(dir, 'scripts', 'process-budget.json'), JSON.stringify({ doneLimit: 1 }), 'utf8');
    const r = guard();
    expect(r.out).toMatch(/в Done 3 карточек \(лимит 1\)/);
  });

  it('completedAt у карточки не в Done → косяк', () => {
    makeProject({
      cards: [CARD('k1', 'c1', 'Задача: tasks/t.md')],
      taskFiles: { 't.md': 'Status: READY\n' },
    });
    // В store дата закрытия - отдельное поле done_at: ставим её карточке не в Done.
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      store.cards.update('k1', { doneAt: '2026-12-12T00:00:00Z' });
    } finally {
      store.close();
    }
    const r = guard();
    expect(r.out).toMatch(/completedAt у карточек не в Done/);
  });

  it('метки store выводятся из tags карточек - «призрачной» метки не бывает', () => {
    makeProject({
      cards: [CARD('k1', 'c1', 'Задача: tasks/t.md', { label: 'ghost' })],
      labels: [{ name: 'bug' }],
      taskFiles: { 't.md': 'Status: READY\n' },
    });
    const r = guard();
    // Файловые labels больше не источник: метка карточки - её tag в store.
    expect(r.out).not.toMatch(/несуществующие метки/);
  });

  it('доска из store нормализуется в schemaVersion 6: старый файл не подставляется', () => {
    makeProject({ cards: [CARD('k1', 'c1')], schemaVersion: 5, taskFiles: { 't.md': 'Status: READY\n' } });
    const r = guard();
    expect(r.out).not.toMatch(/schemaVersion не 6/);
  });

  it('свежая H без наблюдений не считается мёртвой', () => {
    const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(5, 10).split('-').reverse().join('.');
    const cycle = '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n' + `| H1 | ${today} | новая | p | проверяется |\n`;
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' }, cycle });
    const r = guard();
    expect(r.out).not.toMatch(/открытые без наблюдений/);
  });

  it('старая H без наблюдений → косяк', () => {
    const cycle = '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n| H1 | 01.01 | старая | p | проверяется |\n';
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' }, cycle });
    const r = guard();
    expect(r.out).toMatch(/открытые без наблюдений/);
  });

  it('при 2 открытых H чередование не считается монополией', () => {
    const cycle =
      '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n' +
      '| H1 | 12.12 | a | p | проверяется |\n' +
      '| H2 | 12.12 | b | p | проверяется |\n' +
      '- Наблюдение по H1 (итерация 5): x\n' +
      '- Наблюдение по H2 (итерация 6): x\n' +
      '- Наблюдение по H1 (итерация 7): x\n' +
      '- Наблюдение по H2 (итерация 8): x\n' +
      '- Наблюдение по H1 (итерация 9): x\n';
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' }, cycle });
    const r = guard();
    expect(r.out).not.toMatch(/ротация нарушена/);
  });

  it('строка «цикл заморожен» больше не отключает правило мёртвых H', () => {
    const cycle = '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n| H1 | 01.01 | старая | p | проверяется |\n';
    makeProject({
      cards: [CARD('k1', 'c1')],
      taskFiles: { 't.md': 'Status: READY\n' },
      cycle,
      retro: '## Итерация 1 · k1\nцикл заморожен: ждём владельца\n',
    });
    const r = guard();
    expect(r.out).toMatch(/мёртвые открытые гипотезы/);
  });

  it('устаревший JSON-кэш реестра не подменяет Markdown: guard и hypotheses видят одно', () => {
    const cycle = '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n| H1 | 01.01 | старая | p | проверяется |\n';
    const cycleJson = JSON.stringify({ generatedAt: '2026-12-12T00:00:00Z', source: 'tasks/improvement-cycle.md', hypotheses: [{ id: 'H1', date: '01.01', text: 'старая', status: 'подтверждена' }] });
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' }, cycle, cycleJson });
    const r = guard();
    expect(r.out).toMatch(/мёртвые открытые гипотезы/);
    const h = JSON.parse(execFileSync('node', ['scripts/hypotheses.mjs', '--json'], { cwd: dir, encoding: 'utf8' }));
    expect(h.registrySource).toBe('markdown');
    expect(h.open.map((o) => o.id)).toContain('H1');
    expect(h.open.find((o) => o.id === 'H1').status).toBe('проверяется');
  });

  it('в шапке проблем видно, какие правила горят', () => {
    makeProject({
      cards: [CARD('k1', 'c1'), CARD('k2', 'c2'), CARD('k3', 'c2'), CARD('k4', 'c2')],
      taskFiles: { 't.md': 'Status: READY\n', 'k2.md': 'Status: IN_PROGRESS\n', 'k3.md': 'Status: IN_PROGRESS\n', 'k4.md': 'Status: IN_PROGRESS\n' },
    });
    const r = guard();
    expect(r.out).toMatch(/Проблемы: \d+ штук[а-я]* \[[^\]]*WIP/);
  });

  it('--strict даёт exit 1 при косяках и 0 без них', () => {
    const until = new Date(Date.now() + 30 * 60_000).toISOString();
    const retroOk = `## Итерация 1 · k1\nпростой обоснован до ${until}: нет подходящей карточки (заблокирована: k1 — Status: BLOCKED, ждём решения владельца)\n`;
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: BLOCKED\n' }, retro: retroOk });
    const clean = guard(['--strict']);
    expect(clean.out, `косяки:\n${clean.out}`).not.toMatch(/✗/);
    expect(clean.code).toBe(0);

    fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({ schemaVersion: 5, completedColumnId: 'c4', columns: [], labels: [], cards: [CARD('k9', 'c1')] }), 'utf8');
    // Store - источник рантайма: без него доска пуста, и tasks/t.md остаётся сиротой.
    for (const f of ['orchestrator.db', 'orchestrator.db-wal', 'orchestrator.db-shm']) {
      fs.rmSync(path.join(dir, '.dsh', f), { force: true });
    }
    expect(guard(['--strict']).code).toBe(1);
  });
});

describe('guard.mjs: задачи и фидбек', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('ослабление бюджета против HEAD без waiver — косяк «бюджеты»', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' } });
    const p = path.join(dir, 'scripts', 'dep-budget.json');
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    data['no-circular'] = 5;
    fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n', 'utf8');
    const r = guard();
    expect(r.out).toMatch(/бюджет ослаблен/);
    expect(r.out).toMatch(/no-circular/);
  });

  it('tasks/*.md со Status: DONE не перенесён → косяк', () => {
    makeProject({ cards: [CARD('k1', 'c1', 'Задача: tasks/done.md')], taskFiles: { 'done.md': 'Status: DONE\n' } });
    const r = guard();
    expect(r.out).toMatch(/со статусом DONE не перенесён/);
  });

  it('фидбек: запись без статуса → косяк', () => {
    const fb = ['| n | совет | совпадений | источники | статус |', '|---|---|---:|---|---|', '| 1 | совет | 1 | a (k1) | непонятно |'].join('\n');
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' }, feedback: fb });
    const r = guard();
    expect(r.out).toMatch(/записи без статуса/);
  });

  it('фидбек: повторяющийся совет без применения → косяк', () => {
    const fb = ['| n | совет | совпадений | источники | статус |', '|---|---|---:|---|---|', '| 1 | совет | 3 | a (k1) | открыт |'].join('\n');
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' }, feedback: fb });
    const r = guard();
    expect(r.out).toMatch(/повторяющиеся советы не применены/);
  });

  it('фидбек: открытый совет старше окна → косяк', () => {
    const fb = [
      '| n | совет | совпадений | источники | статус | итерация |',
      '|---|---|---:|---|---|---|',
      '| 1 | зависший совет | 1 | a (k1) | открыт | 1 |',
    ].join('\n');
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' }, feedback: fb, retro: '## Итерация 5 · k1\nx\n' });
    const r = guard();
    expect(r.out).toMatch(/завис #1/);
    expect(r.out).toMatch(/triage 1/);
  });

  it('фидбек: открытых больше порога → косяк', () => {
    const fb = [
      '| n | совет | совпадений | источники | статус | итерация |',
      '|---|---|---:|---|---|---|',
      '| 1 | a | 1 | a (k1) | открыт | 6 |',
      '| 2 | b | 1 | a (k1) | открыт | 6 |',
    ].join('\n');
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' }, feedback: fb, retro: '## Итерация 5 · k1\nx\n' });
    fs.writeFileSync(path.join(dir, 'scripts', 'process-budget.json'), JSON.stringify({ feedbackOpenMax: 1 }), 'utf8');
    const r = guard();
    expect(r.out).toMatch(/больше порога 1/);
  });

  it('фидбек: не отсортирован по частоте → косяк', () => {
    const fb = [
      '| n | совет | совпадений | источники | статус |',
      '|---|---|---:|---|---|',
      '| 1 | первый | 1 | a (k1) | открыт |',
      '| 2 | второй | 5 | b (k1) | открыт |',
    ].join('\n');
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' }, feedback: fb });
    const r = guard();
    expect(r.out).toMatch(/не отсортирован по частоте/);
  });

  it('фидбек: маршрут в закрытую карточку → косяк', () => {
    const fb = [
      '| n | совет | совпадений | источники | статус | итерация |',
      '|---|---|---:|---|---|---|',
      '| 1 | совет | 1 | a (k2) | в карточке k2 | 6 |',
    ].join('\n');
    makeProject({ cards: [CARD('k1', 'c1'), CARD('k2', 'c4')], taskFiles: { 't.md': 'Status: READY\n' }, feedback: fb });
    const r = guard();
    expect(r.out).toMatch(/ждут закрытой карточки k2/);
  });

  it('фидбек: маршрут в карточку, которой нет на доске → косяк', () => {
    const fb = [
      '| n | совет | совпадений | источники | статус | итерация |',
      '|---|---|---:|---|---|---|',
      '| 1 | совет | 1 | a (k9) | в карточке k9 | 6 |',
    ].join('\n');
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' }, feedback: fb });
    const r = guard();
    expect(r.out).toMatch(/которой нет на доске: k9/);
  });
});

describe('guard.mjs: этапы в метрике закрываемой итерации (k1893)', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  const metricRow = (marker = '', gates = '2') => `| 2026-12-12 | k1 | 20 | 5 | 1 | ${gates} | 0 | 5 | 10 | PASS | проверка ${marker} |`;
  const appendMetric = (line) => fs.appendFileSync(path.join(dir, 'tasks', 'metrics-log.md'), line + '\n', 'utf8');

  it('k6021: gates 0 у закрываемой карточки → косяка нет', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' } });
    appendMetric(metricRow('[этапы: study 2 · итого 2]', '0'));
    const r = guard(['--closing-card', 'k1']);
    expect(r.out).not.toMatch(/гейты заменены причиной/);
    expect(has(r.out, 'метрика')).toBe(false);
  });

  it('k6021: gates заменены причиной → косяк', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' } });
    appendMetric(metricRow('[этапы: study 2 · итого 2]', 'нет данных: гейты не сняты замером'));
    const r = guard(['--closing-card', 'k1']);
    expect(has(r.out, 'метрика')).toBe(true);
    expect(r.out).toMatch(/гейты заменены причиной/);
  });

  it('закрываемая карточка без этапов → косяк', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' } });
    appendMetric(metricRow());
    const r = guard(['--closing-card', 'k1']);
    expect(has(r.out, 'метрика')).toBe(true);
    expect(r.out).toMatch(/нет этапов/);
  });

  it('этапы записаны → косяка нет', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' } });
    appendMetric(metricRow('[этапы: study 2 · итого 2]'));
    const r = guard(['--closing-card', 'k1']);
    expect(has(r.out, 'метрика')).toBe(false);
  });

  it('k5933: закрытый замер только с auto-other без именованных этапов → косяк', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' } });
    appendMetric(metricRow('[этапы: study 2 · итого 2]'));
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      store.measurements.add({
        cardId: 'k1', agent: 'coder-x', model: 'm', complexity: 2, estimateMin: 10,
        startTs: '2026-12-12T10:00:00.000Z', finishTs: '2026-12-12T10:10:00.000Z',
        stages: [{ name: 'other', sec: 600 }],
      });
    } finally {
      store.close();
    }
    const r = guard(['--closing-card', 'k1']);
    expect(has(r.out, 'метрика')).toBe(true);
    expect(r.out).toMatch(/без именованных этапов/);
  });

  it('k6010: тот же замер с разрешением владельца → замечания нет', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' } });
    appendMetric(metricRow('[этапы: study 2 · итого 2]'));
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      store.measurements.add({
        cardId: 'k1', agent: 'coder-x', model: 'm', complexity: 2, estimateMin: 10,
        startTs: '2026-12-12T10:00:00.000Z', finishTs: '2026-12-12T10:10:00.000Z',
        stages: [{ name: 'other', sec: 600 }],
      });
    } finally {
      store.close();
    }
    const r = guard(['--closing-card', 'k1', '--stages-na-approved']);
    expect(has(r.out, 'метрика')).toBe(false);
    expect(r.out).toMatch(/разрешению владельца/);
  });

  it('k5933: закрытый замер с именованными этапами → замечания нет', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' } });
    appendMetric(metricRow('[этапы: implement 10 · итого 10]'));
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      store.measurements.add({
        cardId: 'k1', agent: 'coder-x', model: 'm', complexity: 2, estimateMin: 10,
        startTs: '2026-12-12T10:00:00.000Z', finishTs: '2026-12-12T10:10:00.000Z',
        stages: [{ name: 'implement', sec: 600 }], stagesSource: 'hooks',
      });
    } finally {
      store.close();
    }
    const r = guard(['--closing-card', 'k1']);
    expect(has(r.out, 'метрика')).toBe(false);
    expect(r.out).toMatch(/с именованными этапами \(1\/1\)/);
  });

  it('явное «не применимо» без разрешения владельца в ретро → косяк', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' } });
    appendMetric(metricRow('[этапы: не применимо]'));
    const r = guard(['--closing-card', 'k1']);
    expect(has(r.out, 'метрика')).toBe(true);
    expect(r.out).toMatch(/без разрешения владельца/);
  });

  it('«не применимо» с разрешением владельца в ретро → косяка нет', () => {
    makeProject({
      cards: [CARD('k1', 'c1')],
      taskFiles: { 't.md': 'Status: READY\n' },
      retro: '## Итерация 1 · k1\n- Этапы не сняты: таймер не запускался (разрешение владельца: "можно")\n',
    });
    appendMetric(metricRow('[этапы: не применимо]'));
    const r = guard(['--closing-card', 'k1']);
    expect(r.out).not.toMatch(/без разрешения владельца/);
  });

  it('без --closing-card правило молчит (старые строки не блокируют)', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' } });
    appendMetric(metricRow());
    const r = guard();
    expect(has(r.out, 'метрика')).toBe(false);
  });
});

describe('guard.mjs: blocked без причины у закрываемой карточки (k2022)', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  const metricRow = (marker = '') => `| 2026-12-12 | k1 | 20 | 5 | 1 | 2 | 0 | 5 | 10 | PASS | проверка ${marker} |`;
  const appendMetric = (line) => fs.appendFileSync(path.join(dir, 'tasks', 'metrics-log.md'), line + '\n', 'utf8');

  it('blocked > 15 мин без причины → замечание', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' } });
    appendMetric(metricRow('[этапы: study 2 · blocked 20 · итого 22]'));
    const r = guard(['--closing-card', 'k1']);
    expect(has(r.out, 'метрика')).toBe(true);
    expect(r.out).toMatch(/20 мин без причины/);
  });

  it('blocked > 15 мин с причиной → замечания нет', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' } });
    appendMetric(metricRow('[этапы: study 2 · blocked 20 · итого 22] [блокеры: всего 20 мин из 22 (91%) · docker 20]'));
    const r = guard(['--closing-card', 'k1']);
    expect(r.out).not.toMatch(/без причины/);
  });

  it('blocked ≤ 15 мин без причины → замечания нет (порог)', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' } });
    appendMetric(metricRow('[этапы: study 2 · blocked 10 · итого 12]'));
    const r = guard(['--closing-card', 'k1']);
    expect(r.out).not.toMatch(/без причины/);
  });

  it('часть blocked без причины → замечание с недостающими минутами', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' } });
    appendMetric(metricRow('[этапы: study 2 · blocked 20 · итого 22] [блокеры: всего 20 мин из 22 (91%) · docker 5]'));
    const r = guard(['--closing-card', 'k1']);
    expect(r.out).toMatch(/15 мин без причины/);
  });
});

describe('guard.mjs: пул кодеров (k2089)', () => {
  beforeEach(() => { dir = null; });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  const startAgent = (agent = 'coder-x', card = 'k1') => {
    const line = JSON.stringify({
      kind: 'start', ts: new Date().toISOString(), card, role: 'coder', agent,
      model: 'test/model', brief: 'tmp/b.md', estimate_min: 10, complexity: 2,
    });
    fs.appendFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), line + '\n', 'utf8');
  };
  const writePool = (data) => {
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'coder-pool.json'), JSON.stringify(data), 'utf8');
  };
  const POOL = { size: 2, members: ['coder-1', 'coder-2'], reviewer: 1, approvedBy: 'owner', date: '2026-12-12', worktreePolicy: 'all-coders' };

  it('кодер запущен без объявленного пула → замечание', () => {
    makeProject({ cards: [CARD('k1', 'c2'), CARD('k2', 'c1')], taskFiles: { 't.md': 'Status: IN_PROGRESS\n' } });
    startAgent();
    const r = guard();
    expect(r.out).toMatch(/пул не объявлен/);
    expect(r.out).toMatch(/< WIP 2/);
  });

  it('объявленный пул 1 и один активный кодер → нехватки нет', () => {
    makeProject({ cards: [CARD('k1', 'c2'), CARD('k2', 'c1')], taskFiles: { 't.md': 'Status: IN_PROGRESS\n' } });
    writePool({ ...POOL, size: 1, members: ['coder-x'] });
    startAgent();
    const r = guard();
    expect(r.out).not.toMatch(/< WIP 1/);
    expect(r.out).toMatch(/пул: пул 1/);
  });

  it('нехватка кодеров с обоснованием в ретро → замечания нет (заблокирована названная карточка)', () => {
    makeProject({
      cards: [CARD('k1', 'c2'), CARD('k2', 'c1', 'Задача: tasks/b.md\nОценка: C2 · 10 мин')],
      taskFiles: { 't.md': 'Status: IN_PROGRESS\n', 'b.md': 'Status: BLOCKED\n' },
      retro: '## Итерация 1 · k1\nпростой обоснован до 2027-01-01T00:00:00Z: нет подходящей карточки (заблокирована: k2 — Status: BLOCKED, ждём решения владельца)\n',
    });
    writePool(POOL);
    startAgent();
    const r = guard();
    expect(r.out).not.toMatch(/< WIP 2/);
    expect(r.out).toMatch(/простой обоснован/);
  });

  it('обоснование «ждёт решения владельца» без заблокированной карточки → простой не принят', () => {
    makeProject({
      cards: [CARD('k1', 'c1', 'Задача: tasks/t.md\nОценка: C2 · 10 мин')],
      taskFiles: { 't.md': 'Status: READY\n' },
      retro: '## Итерация 1 · k1\nпростой обоснован до 2099-01-01T00:00:00Z: нет подходящей карточки (заблокирована: Todo ждёт решения владельца по приоритетам)\n',
    });
    writePool(POOL);
    const r = guard();
    expect(has(r.out, 'простой')).toBe(true);
    expect(r.out).toMatch(/не принято/);
    expect(r.out).toMatch(/должна называть k-id/);
    expect(r.out).toMatch(/Что вызвать/);
    expect(r.out).toMatch(/Параметры:/);
    expect(r.out).toMatch(/откуда: store → pool\.models/);
    expect(r.out).toMatch(/варианты:/);
  });

  it('guard --json отдаёт help с шагами и параметрами', () => {
    makeProject({
      cards: [CARD('k1', 'c1', 'Задача: tasks/t.md\nОценка: C2 · 10 мин')],
      taskFiles: { 't.md': 'Status: READY\n' },
      retro: '## Итерация 1 · k1\nпростой обоснован до 2099-01-01T00:00:00Z: нет подходящей карточки (заблокирована: Todo ждёт решения владельца)\n',
    });
    writePool(POOL);
    const j = JSON.parse(guard(['--json']).out.trim().split('\n').at(-1));
    const prostoy = j.problems.find((p) => (p.rules || []).includes('простой'));
    expect(prostoy.help.steps[0].command).toMatch(/dispatch\.mjs/);
    expect(prostoy.help.steps[0].params.length).toBeGreaterThan(2);
  });

  it('обоснование называет готовую карточку → простой не принят', () => {
    makeProject({
      cards: [CARD('k1', 'c1', 'Задача: tasks/t.md\nОценка: C2 · 10 мин')],
      taskFiles: { 't.md': 'Status: READY\n' },
      retro: '## Итерация 1 · k1\nпростой обоснован до 2099-01-01T00:00:00Z: нет подходящей карточки (заблокирована: k1 ждёт решения владельца)\n',
    });
    writePool(POOL);
    const r = guard();
    expect(has(r.out, 'простой')).toBe(true);
    expect(r.out).toMatch(/k1 не заблокирована/);
  });

  it('обоснование простоя повторено 3+ итераций подряд → нарушение', () => {
    const lines = [1, 2, 3].map((n) => `## Итерация ${n} · k1\nпростой обоснован до 2099-01-01T00:00:00Z: нет подходящей карточки (заблокирована: k2 — Status: BLOCKED, ждём)\n`).join('');
    makeProject({
      cards: [CARD('k1', 'c1', 'Задача: tasks/t.md\nОценка: C2 · 10 мин')],
      taskFiles: { 't.md': 'Status: READY\n' },
      retro: lines,
    });
    writePool(POOL);
    const r = guard();
    expect(r.out).toMatch(/обоснование простоя повторяется 3\+ итераций/);
  });

  it('статус CI без sha → заметно «пересобери», но не блокирует (нет токена — не тупик)', () => {
    makeProject();
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try { store.ciStatus.save({ branch: 'main', red: false, conclusion: 'success', jobs: [], at: new Date().toISOString() }); } finally { store.close(); }
    const r = guard();
    expect(r.out).toMatch(/без sha/);
    expect(r.out).toMatch(/пересобери: node scripts\/ci-status\.mjs/);
  });

  it('k5887: статус CI читается только из store; tmp/ci-status.json - экспорт, не фолбэк', () => {
    makeProject();
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try { store.ciStatus.save({ branch: 'main', sha: 'abcdef1234567890', red: false, conclusion: 'success', jobs: [], at: new Date().toISOString() }); } finally { store.close(); }
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'ci-status.json'), JSON.stringify({ sha: 'deadbeef12345678', red: true, conclusion: 'failure', jobs: ['Old'], at: new Date().toISOString() }), 'utf8');
    const fromStore = guard();
    expect(fromStore.out).toMatch(/ci: статус success по abcdef12 .*store → ci_status\[main\]/);
    expect(fromStore.out).not.toMatch(/deadbeef/);

    // Store пуст: старый tmp-файл не подставляется - гейт мягкий, а не «зелёный по файлу».
    makeProject();
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'ci-status.json'), JSON.stringify({ sha: 'deadbeef12345678', red: false, conclusion: 'success', jobs: [], at: new Date().toISOString() }), 'utf8');
    const fromTmp = guard();
    expect(fromTmp.out).not.toMatch(/deadbeef/);
    expect(fromTmp.out).not.toMatch(/tmp\/ci-status\.json \(legacy\)/);
  });

  it('k5887: реестр гипотез из store главнее Markdown-рендера', () => {
    const fileRegistry = [
      '| # | дата | гипотеза | предсказание | статус |',
      '|---|---|---|---|---|',
      '| H1 | 01.01 | файл-версия | p | проверяется |',
      '- Наблюдение по H1 (итерация 1): a',
      '- Наблюдение по H1 (итерация 2): b',
      '- Наблюдение по H1 (итерация 3): c',
      '- Наблюдение по H1 (итерация 4): d',
      '- Наблюдение по H1 (итерация 5): e',
      '',
    ].join('\n');
    makeProject({ cycle: fileRegistry });
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      const at = new Date().toISOString();
      store.hypotheses.create({ id: 'H2', text: 'store-версия', createdAt: at, updatedAt: at });
    } finally {
      store.close();
    }
    const r = guard();
    expect(r.out).toMatch(/гипотезы: реестр из store/);
    // Файл с 5 наблюдениями дал бы «пятое запрещено» - store-версия его не читает.
    expect(r.out).not.toMatch(/пятое запрещено/);
  });

  it('k2167: флейк без причины - замечание', () => {
    makeProject();
    fs.mkdirSync(path.join(dir, 'e2e'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'e2e', 'flakes.json'), JSON.stringify({ quarantine: [{ test: 'M-05', reason: '', date: '2026-12-13' }] }), 'utf8');
    expect(guard([]).out).toMatch(/Правило: флейки/);
  });

  it('k2167: старый флейк - замечание', () => {
    makeProject();
    fs.mkdirSync(path.join(dir, 'e2e'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'e2e', 'flakes.json'), JSON.stringify({ quarantine: [{ test: 'M-12', reason: 'флейк', date: '2025-01-01' }] }), 'utf8');
    expect(guard([]).out).toMatch(/Правило: флейки/);
  });

  it('k2167: с причиной и свежей датой - чисто', () => {
    makeProject();
    fs.mkdirSync(path.join(dir, 'e2e'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'e2e', 'flakes.json'), JSON.stringify({ quarantine: [{ test: 'M-13', reason: 'флейк', date: new Date().toISOString().slice(0, 10) }] }), 'utf8');
    expect(guard([]).out).not.toMatch(/Правило: флейки/);
  });

  it('k2167: битый JSON - замечание, а не отключение правила', () => {
    makeProject();
    fs.mkdirSync(path.join(dir, 'e2e'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'e2e', 'flakes.json'), '{ битый', 'utf8');
    expect(guard([]).out).toMatch(/e2e\/flakes.json не читается/);
  });

  it('k2167: невалидная дата - замечание', () => {
    makeProject();
    fs.mkdirSync(path.join(dir, 'e2e'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'e2e', 'flakes.json'), JSON.stringify({ quarantine: [{ test: 'M-05', reason: 'флейк', date: 'не-дата' }] }), 'utf8');
    expect(guard([]).out).toMatch(/невалидная дата/);
  });
describe('guard.mjs: политика ревью на реальных путях (k4156)', () => {
  beforeEach(() => { dir = null; });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('Done-карточка без approve, срез трогал src/utils/itogModel.ts → ревью обязательно', () => {
    makeProject({
      cards: [CARD('k1', 'c4', 'Задача: tasks/t.md\nОценка: C2 · 10 мин', { completedAt: '2026-12-16T09:00:00Z', priority: 'low' })],
      taskFiles: { 't.md': 'Status: DONE\n' },
    });
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'coder-pool.json'), JSON.stringify({
      size: 1, members: ['coder-1'], reviewer: 1, approvedBy: 'owner', date: '2026-12-15',
      worktreePolicy: 'all-coders', deliverySince: '2026-12-16',
    }), 'utf8');
    fs.mkdirSync(path.join(dir, 'src', 'utils'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'utils', 'itogModel.ts'), 'export const moneyTotals = () => 0;\n', 'utf8');
    execFileSync('git', ['add', '-A'], { cwd: dir });
    // фикстура: хук проекта в temp-проекте не проверяем
    execFileSync('git', ['commit', '-q', '-m', 'k1: деньги', '--no-verify'], { cwd: dir });
    const r = guard();
    expect(r.out).toMatch(/k1: гейты\/деньги\/миграции/);
    expect(r.out).toMatch(/обязателен ревьюер/);
  });
});


  it('k2167: дата в будущем не считается свежей', () => {
    makeProject();
    fs.mkdirSync(path.join(dir, 'e2e'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'e2e', 'flakes.json'), JSON.stringify({ quarantine: [{ test: 'M-12', reason: 'флейк', date: '2099-01-01' }] }), 'utf8');
    expect(guard([]).out).toMatch(/дата в будущем/);
  });

  it('k2167: не-объект в карантине не роняет правило', () => {
    makeProject();
    fs.mkdirSync(path.join(dir, 'e2e'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'e2e', 'flakes.json'), JSON.stringify({ quarantine: [null] }), 'utf8');
    const out = guard([]).out;
    expect(out).not.toMatch(/TypeError/);
    expect(out).toMatch(/Правило: флейки/);
  });

  it('k2300: dispatch старше брифа - замечание', () => {
    makeProject();
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    const brief = path.join(dir, 'tmp', 'brief-coder-x.md');
    fs.writeFileSync(brief, '# бриф\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'tmp', 'dispatch-coder-x.json'), JSON.stringify({ at: '2020-01-01T00:00:00.000Z', agent: 'coder-x', card: 'k1', brief: 'tmp/brief-coder-x.md' }), 'utf8');
    expect(guard([]).out).toMatch(/в обход spawn-guard/);
  });

  it('k2300: свежий dispatch - чисто', () => {
    makeProject();
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    const brief = path.join(dir, 'tmp', 'brief-coder-x.md');
    fs.writeFileSync(brief, '# бриф\n', 'utf8');
    const past = new Date(Date.now() - 60000);
    fs.utimesSync(brief, past, past);
    fs.writeFileSync(path.join(dir, 'tmp', 'dispatch-coder-x.json'), JSON.stringify({ at: new Date().toISOString(), agent: 'coder-x', card: 'k1', brief: 'tmp/brief-coder-x.md' }), 'utf8');
    expect(guard([]).out).not.toMatch(/в обход spawn-guard/);
  });
});

describe('k2153: простой из пула и живых агентов', () => {
  const POOL2 = { size: 2, members: ['coder-1', 'coder-2'], reviewer: 1, approvedBy: 'owner', date: '2026-12-12', worktreePolicy: 'all-coders' };
  const writePool2 = () => {
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'coder-pool.json'), JSON.stringify(POOL2), 'utf8');
  };

  it('Todo-high и кодеров меньше пула - замечание', () => {
    makeProject({ cards: [CARD('k20', 'c1', 'Задача: tasks/t.md', { priority: 'high' })], taskFiles: { 't.md': '# Задача\n' } });
    writePool2();
    const r = guard();
    expect(has(r.out, 'простой'), 'OUT_HIGH: ' + r.out.replace(/\n/g, ' | ')).toBe(true);
  });

  it('k2529: Todo без high и свободный слот - замечание (раньше молчало)', () => {
    makeProject({ cards: [CARD('k21', 'c1', 'Задача: tasks/t.md', { priority: 'low' })], taskFiles: { 't.md': '# Задача\n' } });
    writePool2();
    const r = guard();
    expect(has(r.out, 'простой'), 'OUT_LOW: ' + r.out.replace(/\n/g, ' | ')).toBe(true);
    expect(r.out).toMatch(/< WIP 2/);
  });
});

describe('k2529: пул по максимуму - Todo и свободный слот', () => {
  const POOL2 = { size: 2, members: ['coder-1', 'coder-2'], reviewer: 1, approvedBy: 'owner', date: '2026-12-12', worktreePolicy: 'all-coders' };
  const writePool2 = () => {
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'coder-pool.json'), JSON.stringify(POOL2), 'utf8');
  };
  const startAgent2 = (agent, card) => {
    const line = JSON.stringify({
      kind: 'start', ts: new Date().toISOString(), card, role: 'coder', agent,
      model: 'test/model', brief: 'tmp/b.md', estimate_min: 10, complexity: 2,
    });
    fs.appendFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), line + '\n', 'utf8');
  };
  beforeEach(() => { dir = null; });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('Todo с одной карточкой и 1 кодер - красное', () => {
    makeProject({ cards: [CARD('k1', 'c2', 'Задача: tasks/k1.md'), CARD('k2', 'c1', 'Задача: tasks/k2.md')], taskFiles: { 'k1.md': 'Status: IN_PROGRESS\n', 'k2.md': 'Status: READY\n' } });
    writePool2();
    startAgent2('coder-1', 'k1');
    const r = guard();
    expect(has(r.out, 'простой'), 'OUT_1: ' + r.out.replace(/\n/g, ' | ')).toBe(true);
    expect(r.out).toMatch(/< WIP 2/);
  });

  it('Todo и 2 кодера - зелёное', () => {
    makeProject({ cards: [CARD('k1', 'c2', 'Задача: tasks/k1.md'), CARD('k2', 'c2', 'Задача: tasks/k2.md'), CARD('k3', 'c1', 'Задача: tasks/k3.md')], taskFiles: { 'k1.md': 'Status: IN_PROGRESS\n', 'k2.md': 'Status: IN_PROGRESS\n', 'k3.md': 'Status: READY\n' } });
    writePool2();
    startAgent2('coder-1', 'k1');
    startAgent2('coder-2', 'k2');
    const r = guard();
    expect(r.out, 'OUT_2: ' + r.out.replace(/\n/g, ' | ')).not.toMatch(/< WIP 2/);
  });

  it('обоснование «нет подходящей» с причиной и сроком - зелёное (пересечение называет карточку в Review)', () => {
    makeProject({
      cards: [CARD('k1', 'c2', 'Задача: tasks/k1.md'), CARD('k2', 'c1', 'Задача: tasks/k2.md'), CARD('k9', 'c3', 'Задача: tasks/k9.md')],
      taskFiles: { 'k1.md': 'Status: IN_PROGRESS\n', 'k2.md': 'Status: READY\n', 'k9.md': 'Status: REVIEW\n' },
      retro: '## Итерация 1 · k1\nпростой обоснован до 2099-01-01T00:00:00Z: нет подходящей карточки (пересечение файлов: k9 трогает те же src/a.ts, он занят карточкой k9 в Review)\n',
    });
    writePool2();
    startAgent2('coder-1', 'k1');
    const r = guard();
    expect(r.out, 'OUT_J: ' + r.out.replace(/\n/g, ' | ')).not.toMatch(/< WIP 2/);
    expect(r.out).toMatch(/простой обоснован/);
  });
});

describe('k3670: смесь моделей пула — занятость по моделям, а не по именам агентов', () => {
  const SAVANT = 'sub/subq-savant-1.4';
  const DEEPSEEK = 'opencode-go/deepseek-v4.1-flash';
  const MIX_POOL = {
    size: 3,
    members: ['coder-1', 'coder-2', 'coder-3'],
    models: { 'coder-1': SAVANT, 'coder-2': SAVANT, 'coder-3': DEEPSEEK },
    reviewer: 1,
    approvedBy: 'owner',
    date: '2026-12-15',
    worktreePolicy: 'all-coders',
  };
  const writePoolMix = () => {
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'coder-pool.json'), JSON.stringify(MIX_POOL), 'utf8');
  };
  const startAgent = (agent, card, model) => {
    const line = JSON.stringify({
      kind: 'start', ts: new Date().toISOString(), card, role: 'coder', agent,
      model, brief: 'tmp/b.md', estimate_min: 10, complexity: 2,
    });
    fs.appendFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), line + '\n', 'utf8');
  };
  beforeEach(() => { dir = null; });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('2 sub заняты, Todo есть, DeepSeek-слот пуст → простой с подсказкой модели', () => {
    makeProject({
      cards: [
        CARD('k1', 'c2', 'Задача: tasks/k1.md\nОценка: C2 · 10 мин'),
        CARD('k2', 'c2', 'Задача: tasks/k2.md\nОценка: C2 · 10 мин'),
        CARD('k3', 'c1', 'Задача: tasks/k3.md\nОценка: C2 · 10 мин'),
      ],
      taskFiles: { 'k1.md': 'Status: IN_PROGRESS\n', 'k2.md': 'Status: IN_PROGRESS\n', 'k3.md': 'Status: READY\n' },
    });
    writePoolMix();
    startAgent('coder-2aa', 'k1', SAVANT);
    startAgent('coder-2bb', 'k2', SAVANT);
    const r = guard();
    expect(has(r.out, 'простой')).toBe(true);
    expect(r.out).toMatch(/< WIP 3/);
    expect(r.out).toMatch(/свободен слот на opencode-go\/deepseek-v4\.1-flash/);
    expect(r.out).not.toMatch(/не объявлена в пуле/);
  });

  it('2 sub + 1 DS на работе, Todo есть → простоя нет (пул по максимуму)', () => {
    makeProject({
      cards: [
        CARD('k1', 'c2', 'Задача: tasks/k1.md\nОценка: C2 · 10 мин'),
        CARD('k2', 'c2', 'Задача: tasks/k2.md\nОценка: C2 · 10 мин'),
        CARD('k3', 'c2', 'Задача: tasks/k3.md\nОценка: C2 · 10 мин'),
        CARD('k4', 'c1', 'Задача: tasks/k4.md\nОценка: C2 · 10 мин'),
      ],
      taskFiles: {
        'k1.md': 'Status: IN_PROGRESS\n', 'k2.md': 'Status: IN_PROGRESS\n',
        'k3.md': 'Status: IN_PROGRESS\n', 'k4.md': 'Status: READY\n',
      },
    });
    writePoolMix();
    startAgent('coder-2aa', 'k1', SAVANT);
    startAgent('coder-2bb', 'k2', SAVANT);
    startAgent('coder-2cc', 'k3', DEEPSEEK);
    const r = guard();
    expect(r.out).not.toMatch(/< WIP 3/);
    expect(r.out).not.toMatch(/занята .* сверх объявленной смеси/);
  });

  it('3 кодовых старта на sub (имена разные) → замечание о модели сверх смеси', () => {
    makeProject({
      cards: [
        CARD('k1', 'c2', 'Задача: tasks/k1.md\nОценка: C2 · 10 мин'),
        CARD('k2', 'c2', 'Задача: tasks/k2.md\nОценка: C2 · 10 мин'),
        CARD('k3', 'c2', 'Задача: tasks/k3.md\nОценка: C2 · 10 мин'),
      ],
      taskFiles: { 'k1.md': 'Status: IN_PROGRESS\n', 'k2.md': 'Status: IN_PROGRESS\n', 'k3.md': 'Status: IN_PROGRESS\n' },
    });
    writePoolMix();
    startAgent('coder-1a', 'k1', SAVANT);
    startAgent('coder-2b', 'k2', SAVANT);
    startAgent('coder-3c', 'k3', SAVANT);
    const r = guard();
    expect(r.out).toMatch(/модель sub\/subq-savant-1\.4 занята 3\/2/);
    expect(r.out).toMatch(/свободен слот на opencode-go\/deepseek-v4\.1-flash/);
  });
});

describe('k2429: ревизия доски против устаревшей панели', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('Done без итерации и без доказательства - один пункт с составной командой', () => {
    makeProject({
      cards: [CARD('k77', 'c4', 'Задача: tasks/t.md', { completedAt: new Date().toISOString() })],
      taskFiles: { 't.md': 'Status: DONE\n' },
    });
    const r = guard();
    expect(r.out).toMatch(/k77: Done без итерации; Done без комментария-доказательства/);
    expect((r.out.match(/^\s*• .*k77/gm) || []).length).toBe(1);
    expect(r.out).toMatch(/iteration-close\.mjs --card k77[\s\S]*?kanban\.mjs comment k77/);
  });

  it('ревизия откатилась против снимка → косяк с «перезагрузи панель»', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' } });
    const p = path.join(dir, '.dsh-kanban.json');
    const b = JSON.parse(fs.readFileSync(p, 'utf8'));
    fs.writeFileSync(p, JSON.stringify({ ...b, revision: 5 }), 'utf8');
    fs.writeFileSync(p + '.last-good', JSON.stringify({ ...b, revision: 7 }), 'utf8');
    const r = guard();
    expect(r.out).toMatch(/перезагрузи панель/);
  });
});

describe('k2429: простой ревьюера при Review>0 - красное, не «обоснованно»', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('Review>0 без запущенного ревьюера - нарушение даже с обоснованием в ретро', () => {
    makeProject({
      cards: [CARD('k1', 'c3')],
      taskFiles: { 't.md': 'Status: REVIEW\n' },
      retro: '## Итерация 1 · k1\nпростой обоснован до 2099-01-01T00:00:00Z: ждём владельца\n',
    });
    const r = guard();
    expect(has(r.out, 'простой')).toBe(true);
    expect(r.out).toMatch(/ревьюер не запущен/);
  });

  it('ревьюер запущен - замечания о простое нет', () => {
    makeProject({ cards: [CARD('k1', 'c3')], taskFiles: { 't.md': 'Status: REVIEW\n' } });
    const start = { kind: 'start', ts: new Date().toISOString(), card: 'k1', role: 'reviewer', agent: 'review-1', model: 'test/model', brief: 'tmp/b.md', estimate_min: 10, complexity: 2 };
    fs.appendFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), JSON.stringify(start) + '\n');
    const r = guard();
    expect(r.out).not.toMatch(/ревьюер не запущен/);
  });
});

describe('k3541: Triage - разбор и оценка до старта', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('карточка в Triage без оценки - замечание, с оценкой - нет', () => {
    makeProject({ taskFiles: { 't.md': 'Status: TRIAGE\n' } });
    const writeBoard = (note, extra = {}) => {
      fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({
        schemaVersion: 6, completedColumnId: 'c4',
        columns: [{ id: 'c3467' }, { id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }],
        labels: [{ name: 'bug' }],
        cards: [{ id: 'k1', columnId: 'c3467', title: 't', note, comments: [], ...extra }],
      }), 'utf8');
      seedBoardStore({ boardFile: path.join(dir, '.dsh-kanban.json'), storeFile: path.join(dir, '.dsh', 'orchestrator.db') });
    };
    writeBoard('Задача: tasks/t.md');
    expect(guard().out).toMatch(/Triage без оценки/);
    // k5928: строка оценки в note больше не считается оценкой - только поля карточки.
    writeBoard('Задача: tasks/t.md\nОценка: C2 · 10 мин');
    expect(guard().out).toMatch(/Triage без оценки/);
    writeBoard('Задача: tasks/t.md', { complexity: 3, estimateMinutes: 30 });
    expect(guard().out).not.toMatch(/Triage без оценки/);
    writeBoard('Задача: tasks/t.md', { complexity: 3 });
    expect(guard().out).toMatch(/Triage без оценки/);
  });

  it('k5928: открытая карточка оценена только полями complexity/estimateMinutes, note не источник', () => {
    makeProject({ taskFiles: { 't.md': 'Status: TODO\n' } });
    const writeBoard = (note, extra = {}) => {
      fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({
        schemaVersion: 6, completedColumnId: 'c4',
        columns: [{ id: 'c3467' }, { id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }],
        labels: [{ name: 'bug' }],
        cards: [{ id: 'k1', columnId: 'c1', title: 't', note, comments: [], ...extra }],
      }), 'utf8');
      seedBoardStore({ boardFile: path.join(dir, '.dsh-kanban.json'), storeFile: path.join(dir, '.dsh', 'orchestrator.db') });
    };
    writeBoard('Задача: tasks/t.md');
    expect(guard().out).toMatch(/открытых карточек без оценки: 1/);
    writeBoard('Задача: tasks/t.md\nОценка: C2 · 10 мин');
    expect(guard().out).toMatch(/открытых карточек без оценки: 1/);
    writeBoard('Задача: tasks/t.md', { complexity: 3, estimateMinutes: 30 });
    expect(guard().out).not.toMatch(/открытых карточек без оценки/);
    writeBoard('Задача: tasks/t.md', { complexity: 3 });
    expect(guard().out).toMatch(/открытых карточек без оценки: 1/);
    // фикс-сообщение подсказывает поля карточки, а не запись в note
    expect(guard().out).toMatch(/поля complexity и estimateMinutes/);
    expect(guard().out).not.toMatch(/Оценка: C1–C5 · N мин/);
  });
});

describe('k4530: пуш-правило не в pre-commit; заморозка H', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('--pre-commit снимает пуш-проблему, обычный прогон её видит, --ci не менялся', () => {
    makeProject();
    const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
    git('branch', '-M', 'main');
    git('update-ref', 'refs/remotes/origin/main', git('rev-parse', 'HEAD'));
    fs.writeFileSync(path.join(dir, 'src', 'b.ts'), 'export const b = 2;\n', 'utf8');
    git('add', '-A');
    git('commit', '-q', '--no-verify', '-m', 'k2: approve');
    const approve = git('rev-parse', 'HEAD');
    seedReview([{ at: new Date().toISOString(), card: 'k2', reviewer: 'lead', verdict: 'approve', commit: approve }]);

    expect(guard().out).toMatch(/незапушенные approve-коммиты/);
    expect(guard(['--pre-commit']).out).not.toMatch(/незапушенные approve-коммиты/);
    expect(guard(['--ci']).out).not.toMatch(/незапушенные approve-коммиты/);
  });
});


describe('k3748: guard из worktree читает файлы задач через главный checkout', () => {
  let wt = null;
  beforeEach(() => {
    dir = null;
    wt = null;
  });
  afterEach(() => {
    if (wt && fs.existsSync(wt)) fs.rmSync(wt, { recursive: true, force: true });
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
    wt = null;
  });

  it('untracked файл задачи в главном checkout не роняет guard из worktree', () => {
    makeProject({
      cards: [CARD('k1', 'c1', 'Задача: tasks/t.md')],
      taskFiles: { 't.md': 'Status: READY\n' },
    });
    fs.writeFileSync(path.join(dir, 'tasks', 'only-main.md'), 'Status: READY\n', 'utf8');
    wt = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-wt-'));
    execFileSync('git', ['worktree', 'add', '--detach', wt, 'HEAD'], { cwd: dir, encoding: 'utf8' });
    const r = guard([], wt);
    expect(r.out, 'OUT: ' + r.out.replace(/\n/g, ' | ')).not.toMatch(/ENOENT/);
    expect(r.out).not.toMatch(/node:fs/);
    expect(r.out).toMatch(/файлов задач без карточки/);
  });
});

describe('k2291: инжект доходит до агента', () => {
  it('tmp/brief-*.md есть, а в последнем старте нет brief - замечание', () => {
    makeProject({ cards: [CARD('k1', 'c2')], taskFiles: { 't.md': 'Status: IN_PROGRESS\n' } });
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'brief-x.md'), 'бриф', 'utf8');
    const r = guard();
    expect(r.out, 'OUT: ' + r.out.replace(/\n/g, ' | ')).toMatch(/замере нет/);
  });

  it('brief передан в старт - замечания нет', () => {
    makeProject({ cards: [CARD('k1', 'c2')], taskFiles: { 't.md': 'Status: IN_PROGRESS\n' } });
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'brief-x.md'), 'бриф', 'utf8');
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), JSON.stringify({ kind: 'start', agent: 'coder-x', card: 'k1', brief: 'tmp/brief-x.md' }) + '\n', 'utf8');
    const r = guard();
    expect(r.out).not.toMatch(/замере нет/);
  });
});

describe('guard.mjs: кандидаты практик старше окна', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('старый кандидат → косяк, свежий в окне — нет', () => {
    makeProject({ retro: '## Итерация 10 · k9\nx\n\n## Итерация 12 · k12\nx\n' });
    fs.writeFileSync(path.join(dir, 'docs', 'practices.md'), [
      '# Практики',
      '',
      '## Активные',
      '',
      '- [process] база — k8, 1 · 14.12.2026',
      '',
      '## Кандидаты',
      '',
      '- [tests] старая — k9, 2/2 · 14.12.2026',
      '- [process] свежая — k12, 1/1 · 15.12.2026',
      '',
    ].join('\n'), 'utf8');
    const r = guard(['--strict']);
    expect(r.out).toMatch(/кандидатов 1 старше 1 итераций — подними или выкинь/);
    expect(r.out).toMatch(/\[tests\] старая/);
    expect(r.out).not.toMatch(/свежая.*итер\./);
  });
});

describe('k3872: закрытие итерации не делает H «буксующей» само по себе', () => {
  const REG = '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n';
  const cycle = (obsIter) => REG + `| H1 | 12.12 | база | p | проверяется |\n- Наблюдение по H1 (итерация ${obsIter}): x\n`;
  const retro = (last) => Array.from({ length: last }, (_, i) => `## Итерация ${i + 1} · k1\nx\n`).join('');
  const appendIteration = (n) => fs.appendFileSync(path.join(dir, 'tasks', 'retro-log.md'), `## Итерация ${n} · k1\nx\n`);
  const PROBLEM = /буксуют без движения .*H1/;

  beforeEach(() => { dir = null; });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('одна и та же H: до записи итерации чисто, после записи - косяк (расхождение)', () => {
    makeProject({ cycle: cycle(5), retro: retro(8) });
    expect(guard().out).not.toMatch(PROBLEM);
    appendIteration(9);
    expect(guard().out).toMatch(PROBLEM);
  });

  it('--closing-iteration судит закрываемую итерацию на её начале: косяка нет', () => {
    makeProject({ cycle: cycle(5), retro: retro(8) });
    appendIteration(9);
    const r = guard(['--closing-card', 'k1', '--closing-iteration', '9']);
    expect(r.out).not.toMatch(PROBLEM);
    expect(r.out).toMatch(/движется 1/);
  });
});

describe('k4586: подсказка guard «доска записана CLI»', () => {
  beforeEach(() => { dir = null; });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  const jsonOf = (r) => JSON.parse(r.out.trim().split('\n').at(-1));

  it('после CLI-записи подсказывает перезагрузить панель, после записи панели - молчит', () => {
    makeProject({ cards: [CARD('k1', 'c1')], taskFiles: { 't.md': 'Status: READY\n' } });
    const boardFile = path.join(dir, '.dsh-kanban.json');
    withBoard((b) => { b.cards[0].title = 'записано CLI'; }, { file: boardFile });
    expect(jsonOf(guard(['--json'])).notes.join(' ')).toMatch(/доска записана CLI/);

    // панель пишет своей копией из памяти и транзакцию не обновляет: подсказка снимается
    const board = JSON.parse(fs.readFileSync(boardFile, 'utf8'));
    board.cards[0].title = 'записано панелью';
    fs.writeFileSync(boardFile, JSON.stringify(board), 'utf8');
    expect(jsonOf(guard(['--json'])).notes.join(' ')).not.toMatch(/доска записана CLI/);
  });
});

describe('k5851: Done по локальной приёмке - origin и CI не гейтят закрытие', () => {
  beforeEach(() => { dir = null; });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('Done-карточка с approve, но без origin/<branch> и без CI закрывается', () => {
    makeProject({
      cards: [CARD('k1', 'c4', 'Задача: tasks/t.md\nОценка: C2 · 10 мин', { completedAt: '2026-12-16T09:00:00Z', priority: 'low' })],
      taskFiles: { 't.md': 'Status: DONE\n' },
      retro: '## Итерация 1 · k1\nx\nпростой обоснован до 2099-01-01T00:00:00Z: тест\n',
    });
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'coder-pool.json'), JSON.stringify({
      size: 1, members: ['coder-1'], reviewer: 1, approvedBy: 'owner', date: '2026-12-15',
      worktreePolicy: 'all-coders', deliverySince: '2026-12-16',
    }), 'utf8');
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    seedReview([{
      at: '2026-12-16T10:00:00.000Z', card: 'k1', reviewer: 'review-1', verdict: 'approve', commit: sha, notes: '',
    }]);
    fs.appendFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| 2026-12-16 | k1 | 20 | 5 | 1 | 2 | 0 | 5 | 10 | PASS | [этапы: study 2 · итого 2] |\n');

    const r = guard(['--closing-card', 'k1', '--closing-iteration', '1']);
    expect(r.out).toMatch(/метрика: k1 .*этап/);
    expect(has(r.out, 'доставка')).toBe(false);
    expect(r.out).not.toMatch(/пуш не доказан|CI не доказан|не отправлен в origin/);
  });

  it('k5887: approve только в tasks/reviews.jsonl не считается - источник вердиктов store', () => {
    makeProject({
      cards: [CARD('k1', 'c4', 'Задача: tasks/t.md', { completedAt: '2026-12-16T09:00:00Z', priority: 'high' })],
      taskFiles: { 't.md': 'Status: DONE\n' },
      retro: '## Итерация 1 · k1\nx\nпростой обоснован до 2099-01-01T00:00:00Z: тест\n',
    });
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'coder-pool.json'), JSON.stringify({
      size: 1, members: ['coder-1'], reviewer: 1, approvedBy: 'owner', date: '2026-12-15',
      worktreePolicy: 'all-coders', deliverySince: '2026-12-16',
    }), 'utf8');
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    const verdict = { at: '2026-12-16T10:00:00.000Z', card: 'k1', reviewer: 'review-1', verdict: 'approve', commit: sha, notes: '' };
    fs.writeFileSync(path.join(dir, 'tasks', 'reviews.jsonl'), JSON.stringify(verdict) + '\n', 'utf8');

    expect(guard().out).toMatch(/обязателен ревьюер, а approve нет/);

    seedReview([verdict]);

    expect(guard().out).not.toMatch(/обязателен ревьюер, а approve нет/);
  });
});

describe('k5923: guard берёт прогноз по иерархии и печатает уровень доверия', () => {
  beforeEach(() => { dir = null; });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('предупреждение калибровки: C2-коэффициент (19 мин, доверие C, n=3), а не глобальный k', () => {
    makeProject({
      cards: [CARD('k1', 'c2', 'Задача: tasks/t.md\nОценка: C2 · 100 мин')],
      taskFiles: { 't.md': 'Status: IN_PROGRESS\n' },
    });
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      const columnId = store.columns.list()[0].id;
      const closed = [
        { card: 'h1', complexity: 1, minutes: 15, model: 'm-a' },
        { card: 'h2', complexity: 1, minutes: 15, model: 'm-b' },
        { card: 'h3', complexity: 1, minutes: 15, model: 'm-c' },
        { card: 'h4', complexity: 2, minutes: 12, model: 'm-a' },
        { card: 'h5', complexity: 2, minutes: 12, model: 'm-b' },
        { card: 'h6', complexity: 2, minutes: 12, model: 'm-c' },
        { card: 'h7', complexity: 3, minutes: 60, model: 'm-a' },
        { card: 'h8', complexity: 3, minutes: 60, model: 'm-b' },
        { card: 'h9', complexity: 3, minutes: 60, model: 'm-c' },
        { card: 'h10', complexity: 2, minutes: 12, model: 'm-d' },
        { card: 'h11', complexity: 2, minutes: 12, model: 'm-e', agent: 'review-2' },
      ];
      closed.forEach((item, index) => {
        store.cards.create({ id: item.card, columnId, title: item.card, type: 'feat' });
        const start = Date.UTC(2026, 11, 18, 8, index * 2, 0);
        store.measurements.add({
          cardId: item.card, agent: item.agent || 'coder-2', model: item.model, complexity: item.complexity,
          estimateMin: item.complexity * 3,
          startTs: new Date(start).toISOString(), finishTs: new Date(start + item.minutes * 60000).toISOString(),
        });
      });
    } finally {
      store.close();
    }
    fs.appendFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), JSON.stringify({
      kind: 'start', ts: new Date().toISOString(), card: 'k1', agent: 'coder-x', role: 'coder',
      model: 'm-a', brief: 'tmp/b.md', estimate_min: 100, complexity: 2, task_kind: 'feat',
    }) + '\n');
    const j = JSON.parse(guard(['--json']).out.trim().split('\n').at(-1));
    expect(j.ok.join('\n')).toMatch(/замечание калибровки/);
    expect(j.ok.join('\n')).toMatch(/P50 20 мин, P80 24 мин, \[12;24\] мин, доверие: C, n=5/);
    expect(j.ok.join('\n')).toMatch(/калибровка: пар с C 11, work_unknown 0 \(0%\)/);
  });

  it('двустороннее предупреждение: заниженная оценка < P10/1.5 тоже ловится', () => {
    makeProject({
      cards: [CARD('k1', 'c2', 'Задача: tasks/t.md\nОценка: C2 · 5 мин')],
      taskFiles: { 't.md': 'Status: IN_PROGRESS\n' },
    });
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      const columnId = store.columns.list()[0].id;
      const closed = [
        { card: 'h1', complexity: 1, minutes: 15, model: 'm-a' },
        { card: 'h2', complexity: 1, minutes: 15, model: 'm-b' },
        { card: 'h3', complexity: 1, minutes: 15, model: 'm-c' },
        { card: 'h4', complexity: 2, minutes: 12, model: 'm-a' },
        { card: 'h5', complexity: 2, minutes: 12, model: 'm-b' },
        { card: 'h6', complexity: 2, minutes: 12, model: 'm-c' },
        { card: 'h7', complexity: 3, minutes: 60, model: 'm-a' },
        { card: 'h8', complexity: 3, minutes: 60, model: 'm-b' },
        { card: 'h9', complexity: 3, minutes: 60, model: 'm-c' },
        { card: 'h10', complexity: 2, minutes: 12, model: 'm-d' },
        { card: 'h11', complexity: 2, minutes: 12, model: 'm-e', agent: 'review-2' },
      ];
      closed.forEach((item, index) => {
        store.cards.create({ id: item.card, columnId, title: item.card, type: 'feat' });
        const start = Date.UTC(2026, 11, 18, 8, index * 2, 0);
        store.measurements.add({
          cardId: item.card, agent: item.agent || 'coder-2', model: item.model, complexity: item.complexity,
          estimateMin: item.complexity * 3,
          startTs: new Date(start).toISOString(), finishTs: new Date(start + item.minutes * 60000).toISOString(),
        });
      });
    } finally {
      store.close();
    }
    fs.appendFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), JSON.stringify({
      kind: 'start', ts: new Date().toISOString(), card: 'k1', agent: 'coder-x', role: 'coder',
      model: 'm-a', brief: 'tmp/b.md', estimate_min: 5, complexity: 2, task_kind: 'feat',
    }) + '\n');
    const j = JSON.parse(guard(['--json']).out.trim().split('\n').at(-1));
    expect(j.ok.join('\n')).toMatch(/занижено/);
    expect(j.ok.join('\n')).toMatch(/P50 20 мин, P80 24 мин, \[12;24\] мин, доверие: C, n=5/);
  });
});



