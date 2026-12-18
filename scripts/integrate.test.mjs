// k4886: CLI integrate.mjs - тонкая оболочка над сервисом integrateSlice.
// Фикстурный git-репозиторий + временный store: проверяются коды выхода, текст для
// человека и события integrate_* в журнале (успех, dirty, files, ci, конфликт).
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyScriptsFixture } from './lib/test-fixtures.mjs';
import { openStore } from './lib/store/index.mjs';
import { afterEach, describe, expect, it } from 'vitest';

let dir = null;

const git = (args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();

function run(args) {
  const r = spawnSync(process.execPath, ['scripts/integrate.mjs', ...args], { cwd: dir, encoding: 'utf8' });
  return { code: r.status ?? 1, out: `${r.stdout || ''}${r.stderr || ''}` };
}

const storePath = () => path.join(dir, '.dsh', 'orchestrator.db');

function withStore(fn) {
  const store = openStore({ file: storePath() });
  try { return fn(store); } finally { store.close(); }
}

const events = (kind) => withStore((store) => store.events.list({ cardId: 'k1', kind, limit: 100 }));
const kinds = () => withStore((store) => store.events.list({ cardId: 'k1', limit: 1000 }).map((event) => event.kind));

function makeRepo({ files = 'src/a.ts tasks/k1.md', card = {}, seed = null } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'integrate-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  // .dsh и tmp - рантайм проекта, как в настоящем .gitignore: иначе дерево фикстуры грязное.
  fs.writeFileSync(path.join(dir, '.gitignore'), '.dsh/\ntmp/\n', 'utf8');
  copyScriptsFixture(dir, ['integrate.mjs', 'practices.mjs']);
  fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'export const a = 1;\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'k1.md'), `Status: IN_PROGRESS\nфайлы: ${files}\n`, 'utf8');
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({
    schemaVersion: 6, completedColumnId: 'c4',
    columns: [
      { id: 'c1', title: 'Todo' }, { id: 'c2', title: 'In Progress' },
      { id: 'c3', title: 'Review' }, { id: 'c4', title: 'Done' },
    ],
    labels: [],
    cards: [{
      id: 'k1', columnId: 'c2', title: 'срез', note: 'Задача: tasks/k1.md', comments: [], images: [],
      createdAt: '2026-12-17T00:00:00.000Z', ...card,
    }],
  }), 'utf8');
  git(['init', '-q']);
  git(['symbolic-ref', 'HEAD', 'refs/heads/dev']);
  git(['config', 'user.email', 't@t']);
  git(['config', 'user.name', 't']);
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'k1: base']);
  if (seed) withStore(seed);
  return dir;
}

/** Ветка кодера: правка src/a.ts и, если просили, новый файл. */
function coderBranch({ extra = null, content = '// правка\n' } = {}) {
  git(['checkout', '-q', '-b', 'coder-1']);
  fs.appendFileSync(path.join(dir, 'src', 'a.ts'), content);
  if (extra) fs.writeFileSync(path.join(dir, extra), 'export const b = 2;\n', 'utf8');
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'feat(k1): срез']);
  git(['checkout', '-q', 'dev']);
}

const TASK_FILE = 'Status: IN_PROGRESS\nфайлы: src/a.ts tasks/k1.md\n';

/** Обе ветки правят файл задачи по-разному: конфликт tasks/k1.md (владелец - dev). */
function taskConflict({ owner = 'владелец' } = {}) {
  git(['checkout', '-q', '-b', 'coder-1']);
  fs.writeFileSync(path.join(dir, 'tasks', 'k1.md'), TASK_FILE + 'версия среза\n', 'utf8');
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'docs(k1): task file slice']);
  git(['checkout', '-q', 'dev']);
  fs.writeFileSync(path.join(dir, 'tasks', 'k1.md'), TASK_FILE + owner + '\n', 'utf8');
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'docs(k1): task file owner']);
}

describe('integrate.mjs: CLI поверх сервиса integrateSlice (k4886)', () => {
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    dir = null;
  });

  it('без --card/--from: exit 2 и прежняя подсказка', () => {
    makeRepo();
    const r = run(['--card', 'k1']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/нужно --card kXXXX --from <ветка кодера>/);
  });

  it('успех: мерж, события integrate_attempt и integrate_ok в store', () => {
    makeRepo({ files: 'src/a.ts src/b.ts tasks/k1.md' });
    coderBranch({ extra: 'src/b.ts' });
    const r = run(['--card', 'k1', '--from', 'coder-1']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/интегрировано: coder-1 -> dev/);
    expect(git(['log', '-1', '--format=%s'])).toBe('chore(k1): merge coder-1');
    expect(kinds()).toEqual(expect.arrayContaining(['integrate_attempt', 'integrate_ok']));
    expect(events('integrate_refusal')).toHaveLength(0);
    const ok = events('integrate_ok')[0];
    expect(ok.payload).toMatchObject({ branch: 'coder-1', sourceBranch: 'dev', files: 2 });
    expect(ok.payload.commitRef).toBe(git(['rev-parse', 'HEAD']));
  });

  it('неполный список карточки: список дополняется диффом, событие integrate_files_augmented', () => {
    makeRepo({ files: 'src/a.ts tasks/k1.md' });
    coderBranch({ extra: 'src/b.ts' });
    const r = run(['--card', 'k1', '--from', 'coder-1']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/список карточки k1 дополнен из git diff coder-1: src\/b\.ts/);
    expect(events('integrate_files_augmented')[0].payload.files).toEqual(['src/b.ts']);
    expect(events('integrate_ok')).toHaveLength(1);
  });

  it('полный список: дополнения нет, мерж идёт как раньше', () => {
    makeRepo({ files: 'src/a.ts src/b.ts tasks/k1.md' });
    coderBranch({ extra: 'src/b.ts' });
    const r = run(['--card', 'k1', '--from', 'coder-1']);
    expect(r.code).toBe(0);
    expect(r.out).not.toMatch(/дополнен из git diff/);
    expect(events('integrate_files_augmented')).toHaveLength(0);
    expect(fs.existsSync(path.join(dir, 'src', 'b.ts'))).toBe(true);
  });

  it('грязное дерево: exit 1, отказ dirty, мержа нет', () => {
    makeRepo();
    coderBranch();
    fs.appendFileSync(path.join(dir, 'src', 'a.ts'), '// не закоммичено\n');
    const r = run(['--card', 'k1', '--from', 'coder-1']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/текущее дерево грязное — интеграция запрещена, сначала закоммить своё:/);
    expect(r.out).toMatch(/src\/a\.ts/);
    expect(events('integrate_refusal')[0].payload.reason).toBe('dirty');
    expect(events('integrate_ok')).toHaveLength(0);
    expect(git(['log', '-1', '--format=%s'])).toBe('k1: base');
  });

  it('красный CI: свежий статус блокирует (отказ ci), устаревший - мерж с предупреждением', () => {
    makeRepo();
    coderBranch();
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    const head = git(['rev-parse', 'HEAD']);
    const statusFile = path.join(dir, 'tmp', 'ci-status.json');
    fs.writeFileSync(statusFile, JSON.stringify({ red: true, sha: head, at: new Date().toISOString(), jobs: ['lint'] }), 'utf8');
    const blocked = run(['--card', 'k1', '--from', 'coder-1']);
    expect(blocked.code).toBe(1);
    expect(blocked.out).toMatch(/мерж запрещён: красный CI \(lint\)/);
    expect(events('integrate_refusal')[0].payload.reason).toBe('ci');
    expect(events('integrate_ok')).toHaveLength(0);
    expect(git(['log', '-1', '--format=%s'])).toBe('k1: base');

    const old = new Date(Date.now() - 2 * 86400000).toISOString();
    fs.writeFileSync(statusFile, JSON.stringify({ red: true, sha: head, at: old, jobs: ['lint'] }), 'utf8');
    const soft = run(['--card', 'k1', '--from', 'coder-1']);
    expect(soft.code).toBe(0);
    expect(soft.out).toMatch(/предупреждение CI: статус CI старше суток/);
    expect(events('integrate_ok')).toHaveLength(1);
  });

  it('конфликт: exit 1, отказ conflict с последним работавшим, мерж отменён', () => {
    makeRepo({
      seed: (store) => {
        store.columns.save({ id: 'in_progress', title: 'In Progress', position: 2 });
        store.cards.create({ id: 'k1', columnId: 'in_progress', title: 'срез', note: 'Задача: tasks/k1.md', currentAgent: 'coder-9' });
      },
    });
    coderBranch({ content: 'branch line\n' });
    fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'dev line\n', 'utf8');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'dev line']);
    const r = run(['--card', 'k1', '--from', 'coder-1']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/pre-check coder-1 -> dev: конфликтующие пути \(1\):/);
    expect(r.out).toMatch(/код-конфликт: src\/a\.ts - авторазрешение task-файлов не применяется/);
    expect(r.out).toMatch(/мерж не прошёл \(conflict\): конфликт в: src\/a\.ts; последний работал: coder-9/);
    expect(events('integrate_refusal')[0].payload).toMatchObject({ reason: 'conflict', assignee: 'coder-9' });
    expect(events('integrate_ok')).toHaveLength(0);
    expect(git(['status', '--porcelain'])).toBe('');
    expect(fs.existsSync(path.join(dir, '.git', 'MERGE_HEAD'))).toBe(false);
  });

  it('конфликт только в tasks/: пути напечатаны, мерж проходит версией dev, событие integrate_tasks_resolved', () => {
    makeRepo();
    taskConflict();
    const r = run(['--card', 'k1', '--from', 'coder-1']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/pre-check coder-1 -> dev: конфликтующие пути \(1\):/);
    expect(r.out).toMatch(/ {2}tasks\/k1\.md/);
    expect(r.out).toMatch(/task-файлы \(1\): конфликт снимается версией dev \(владельца\)/);
    expect(r.out).toMatch(/task-файл: взята версия владельца \(dev\), файл среза - в отчёте кодера: tasks\/k1\.md/);
    expect(fs.readFileSync(path.join(dir, 'tasks', 'k1.md'), 'utf8')).toBe(TASK_FILE + 'владелец\n');
    expect(git(['log', '-1', '--format=%s'])).toBe('chore(k1): merge coder-1');
    expect(kinds()).toEqual(expect.arrayContaining(['integrate_tasks_resolved', 'integrate_ok']));
    expect(events('integrate_tasks_resolved')[0].payload).toMatchObject({ files: ['tasks/k1.md'], takenFrom: 'dev', branch: 'coder-1' });
  });

  it('--strict-conflicts: конфликт в tasks/ не разрешается - отказ conflict, мерж отменён', () => {
    makeRepo();
    taskConflict();
    const r = run(['--card', 'k1', '--from', 'coder-1', '--strict-conflicts']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/--strict-conflicts: авторазрешение отключено - конфликт в tasks\/k1\.md отклонит мерж/);
    expect(events('integrate_refusal')[0].payload.reason).toBe('conflict');
    expect(events('integrate_tasks_resolved')).toHaveLength(0);
    expect(events('integrate_ok')).toHaveLength(0);
    expect(git(['status', '--porcelain'])).toBe('');
    expect(fs.readFileSync(path.join(dir, 'tasks', 'k1.md'), 'utf8').replace(/\r\n/g, '\n')).toBe(TASK_FILE + 'владелец\n');
  });

  it('конфликт в коде и tasks/: авторазрешение не применяется, отказ', () => {
    makeRepo();
    taskConflict();
    git(['checkout', '-q', 'coder-1']);
    fs.appendFileSync(path.join(dir, 'src', 'a.ts'), '// срез\n');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'feat(k1): code']);
    git(['checkout', '-q', 'dev']);
    fs.appendFileSync(path.join(dir, 'src', 'a.ts'), '// владелец\n');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'feat(k1): owner code']);
    const r = run(['--card', 'k1', '--from', 'coder-1']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/pre-check coder-1 -> dev: конфликтующие пути \(2\):/);
    expect(r.out).toMatch(/код-конфликт: src\/a\.ts - авторазрешение task-файлов не применяется/);
    expect(events('integrate_tasks_resolved')).toHaveLength(0);
    expect(events('integrate_refusal')[0].payload.reason).toBe('conflict');
  });

  it('пустое хранилище: карточка досоздаётся по доске, события пишутся', () => {
    makeRepo({ files: 'src/a.ts src/b.ts tasks/k1.md' });
    coderBranch({ extra: 'src/b.ts' });
    const r = run(['--card', 'k1', '--from', 'coder-1']);
    expect(r.code).toBe(0);
    expect(withStore((store) => store.cards.get('k1'))).toMatchObject({
      id: 'k1', columnId: 'in_progress', legacySource: 'tasks/k1.md',
    });
    expect(events('integrate_ok')).toHaveLength(1);
  });
});
