// Тесты правил guard по доске (k4334): dispatch-хвосты после ротации Done и потеря карточек.
// Guard здесь настоящий, проект - мини-репо в temp; среда (bash/WSL) не нужна: git зовётся напрямую.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, bundleEntryOrNull, copyScriptsFixture, projectFixture } from '../../../testlib/fixtures.mjs';
import { productPrePush } from '../../../lib/runtime-paths.mjs';
import { seedBoardStore } from '../../../testlib/seed-board-store.mjs';
import { openStore } from '../../../lib/store/index.mjs';
import { importJournals } from '../../../lib/services/iteration-journal.mjs';
import { commitRepo, initRepo } from '../../../testlib/repo-fixture.mjs';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { expect } from '../../../testlib/expect.mjs';

const fixture = projectFixture({ id: import.meta.url });
const GUARD_SCRIPTS = ['guard.mjs', 'guard-test-stub.mjs', 'guard-test-stub-legacy.txt', 'iterations.mjs', 'hypotheses.mjs', 'drift.mjs', 'metrics-report.mjs', 'feedback-verify.mjs', 'coder-pool.mjs', 'mode-guard.mjs', 'process-budget.mjs', 'install-hooks.mjs', 'check-staged-scope.mjs', 'worktree.mjs', 'migrate-to-store.mjs', 'worktree-lease.mjs', 'check-coverage-include.mjs', 'dep-budget.json', 'dup-budget.json', 'lint-budget.json', 'lint-budget-debt.json', 'process-budget.json', 'coverage-include-legacy.txt', 'confirmed-rules.json', 'knip-budget.json', 'coverage-baseline.json'];
let dir = null;

// Оценка - в полях карточки (k5928), note её больше не хранит.
const CARD = (id, columnId = 'c1') => ({ id, columnId, title: id, note: `Задача: tasks/${id}.md`, complexity: 2, estimateMinutes: 10, comments: [], images: [] });

/** Мини-проект: скрипты из репозитория, доска, журналы и git-коммит (как в guard-git.test.mjs). */
function makeProject({ cards = [CARD('k1')], extraFiles = {} } = {}) {
  dir = fixture.reset('guard-board', (d) => {
    fs.mkdirSync(path.join(d, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(d, 'tasks'), { recursive: true });
    fs.mkdirSync(path.join(d, 'src'), { recursive: true });
    copyScriptsFixture(d, GUARD_SCRIPTS);
    initRepo(d, 'base');
  }).dir;
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({ schemaVersion: 6, completedColumnId: 'c4', columns: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }], labels: [], cards }), 'utf8');
  for (const c of cards) fs.writeFileSync(path.join(dir, 'tasks', c.id + '.md'), 'Status: READY\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), '', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), '## Итерация 1 · k1\nx\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| дата | карточка |\n|---|---|\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), '', 'utf8');
  fs.writeFileSync(path.join(dir, 'scripts', 'inject-template.md'), 'Ревизия инжекта после итерации: 1\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'export const a = 1;\n', 'utf8');
  for (const [rel, body] of Object.entries(extraFiles)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, body, 'utf8');
  }
  commitRepo(dir, 'k1: base');
  execFileSync('node', ['scripts/install-hooks.mjs'], { cwd: dir, encoding: 'utf8' });
  const later = new Date(Date.now() + 60_000);
  for (const f of ['tasks/metrics-log.md', 'tasks/retro-log.md', 'tasks/improvement-cycle.md']) {
    try { fs.utimesSync(path.join(dir, f), later, later); } catch { continue; }
  }
  return dir;
}

/** Журналы файлов -> store перед guard: рантайм читает только store (k5887). */
function seedJournals() {
  const file = path.join(dir, '.dsh', 'orchestrator.db');
  if (!dir || !fs.existsSync(file)) return;
  let store;
  try { store = openStore({ file }); } catch { return; }
  try { importJournals({ store, root: dir }); } catch { /* store сломан намеренно */ } finally { store.close(); }
}

function guard(args = []) {
  seedJournals();
  try {
    return { code: 0, out: execFileSync('node', ['scripts/guard.mjs', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 }) };
  } catch (e) {
    return { code: e.status ?? 1, out: `${e.stdout || ''}${e.stderr || ''}` };
  }
}

/** Выполнить ESM-код в проекте (импорты относительны корню проекта). */
function runIn(code) {
  const file = path.join(dir, 'tmp-run.mjs');
  fs.writeFileSync(file, code, 'utf8');
  try { return execFileSync('node', [file], { cwd: dir, encoding: 'utf8' }); } finally { fs.rmSync(file, { force: true }); }
}

const boardFile = () => path.join(dir, '.dsh-kanban.json');
const readBoard = () => JSON.parse(fs.readFileSync(boardFile(), 'utf8'));
const writeBoard = (b) => fs.writeFileSync(boardFile(), JSON.stringify(b), 'utf8');
/** Рантайм читает доску только из store: после makeProject заводим store из .dsh-kanban.json. */
const seedStore = () => seedBoardStore({ board: readBoard(), storeFile: path.join(dir, '.dsh', 'orchestrator.db') });

beforeEach(() => { dir = null; });
afterEach(() => {
  // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
  dir = null;
});

describe('guard.mjs: доска и хвосты ротации Done (k4334)', () => {
  it('dispatch-ghost.json карточки вне доски - не проблема «диспетч», а хвост ротации', () => {
    makeProject({ extraFiles: { 'tmp/dispatch-ghost.json': JSON.stringify({ agent: 'ghost', card: 'k9', at: new Date().toISOString() }) } });
    const r = guard();
    expect(r.out).not.toMatch(/карточки k9 нет на доске/);
    expect(r.out).toMatch(/хвосты ротации Done/);
  });

  it('удаление Done-карточки не считается потерей', () => {
    makeProject({ cards: [CARD('k1'), CARD('k2', 'c4')] });
    runIn(`import { withBoard } from './dsh-orchestrator/lib/guard/lib/board.mjs'; withBoard(() => {});`);
    const board = readBoard();
    delete board.revision; // панель DSH revision не пишет
    board.cards = board.cards.filter((c) => c.id !== 'k2').concat({ id: 'k3', columnId: 'c1', title: 'new', note: 'Задача: tasks/k3.md', comments: [] });
    writeBoard(board);
    const r = guard();
    expect(r.out).not.toMatch(/потеряны карточки/);
  });

  it('удаление живой карточки по-прежнему потеря', () => {
    makeProject({ cards: [CARD('k1'), CARD('k2', 'c4')] });
    runIn(`import { withBoard } from './dsh-orchestrator/lib/guard/lib/board.mjs'; withBoard(() => {});`);
    const board = readBoard();
    delete board.revision;
    board.cards = board.cards.filter((c) => c.id !== 'k1');
    writeBoard(board);
    const r = guard();
    expect(r.out).toMatch(/потеряны карточки: k1/);
  });
});

describe('guard.mjs: комментарии длиннее 2000 символов (k5934)', () => {
  it('длинный комментарий - не нарушение схемы (плагин длину не ограничивает)', () => {
    makeProject({ cards: [CARD('k1')] });
    const board = readBoard();
    board.cards[0].comments = [{ id: 'c-long', content: 'x'.repeat(2500), source: 'agent', author: 'lead', createdAt: new Date().toISOString() }];
    writeBoard(board);
    const r = guard();
    expect(r.out).not.toMatch(/схема комментариев/);
  });
});

describe('guard.mjs: подсказки ведут на существующие скрипты', () => {
  // Команда вида `node scripts/foo.mjs`: шаблоны `${…}` не ловятся, проверяется только конкретный путь.
  const commandsIn = (text) => [...String(text ?? '').matchAll(/node\s+(scripts\/[A-Za-z0-9_./-]+\.mjs)/g)].map((m) => m[1]);
  // Продуктовой обёртки может не быть: команда жива, если файл есть в checkout, имя
  // соответствует модулю пакета или это объявленная продуктовая проверка (product.prePush).
  // Так тест не зависит от продуктового репозитория (изолированный прогон, k5981).
  const productChecks = new Set(productPrePush().map((name) => name + '.mjs'));
  const missingScripts = (commands) => [...new Set(commands)].filter((rel) => {
    const name = path.basename(rel);
    if (productChecks.has(name)) return false;
    return !fs.existsSync(path.join(ROOT, rel)) && !bundleEntryOrNull(name);
  });

  it('каждая команда из подсказок guard.mjs и problem-help.mjs существует', () => {
    // «Как починить» печатает guard.mjs, «Что вызвать» - lib/problem-help.mjs: правило одно на оба.
    const sources = ['lib/guard/run.mjs', 'lib/guard/lib/problem-help.mjs'];
    const commands = sources.flatMap((rel) => commandsIn(fs.readFileSync(path.join(ROOT, rel), 'utf8')));
    expect(commands.length).toBeGreaterThan(20);
    expect(missingScripts(commands)).toEqual([]);
  });

  it('файл задачи без карточки → подсказка чинится доской, а не мёртвым скриптом', () => {
    makeProject({ cards: [], extraFiles: { 'tasks/orphan.md': 'Status: READY\n' } });
    const j = JSON.parse(guard(['--json']).out.trim().split('\n').at(-1));
    const problem = j.problems.find((p) => /файлов задач без карточки/.test(p.text));
    expect(problem, j.problems.map((p) => p.text).join(' | ')).toBeTruthy();
    expect(problem.fix).not.toMatch(/rebuild-board/);
    expect(problem.fix).toMatch(/card_create/);
    // Все команды из текста проблем этого прогона - реальные скрипты.
    expect(missingScripts(j.problems.flatMap((p) => commandsIn(p.fix)))).toEqual([]);
  });
});
describe('guard.mjs: файл задачи - только явная ссылка из note (k5920)', () => {
  it('упоминание пути в прозе не делает файл общим для карточек разных колонок', () => {
    makeProject({
      cards: [
        CARD('k1', 'c1'),
        // Проза упоминает чужой файл ДО явной ссылки: старый парсер брал первое совпадение.
        { ...CARD('k2', 'c2'), note: 'Цель: сослаться на tasks/k1.md в прозе как на пример.\nЗадача: tasks/k2.md' },
      ],
    });
    seedStore();
    const r = guard();
    expect(r.out).not.toMatch(/одного файла задачи в разных колонках/);
  });

  it('явная «Задача:» на один файл у карточек разных колонок - дубль остаётся', () => {
    makeProject({
      cards: [
        CARD('k1', 'c1'),
        { ...CARD('k2', 'c2'), note: 'Задача: tasks/k1.md' },
      ],
    });
    seedStore();
    const r = guard();
    expect(r.out).toMatch(/одного файла задачи в разных колонках/);
  });

  it('упоминание файла в прозе закрывает правило «файлов задач без карточки»', () => {
    makeProject({
      cards: [{ ...CARD('k1', 'c1'), note: 'Задача: tasks/k1.md\nЦель: разобрать пачку багов tasks/bugs-batch.md.' }],
      extraFiles: { 'tasks/bugs-batch.md': 'Status: READY\n' },
    });
    seedStore();
    const r = guard();
    expect(r.out).not.toMatch(/файлов задач без карточки/);
  });
});
