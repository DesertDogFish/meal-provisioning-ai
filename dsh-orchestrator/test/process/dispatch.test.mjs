import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { copyScriptsFixture } from '../../testlib/fixtures.mjs';
import { seedBoardStore } from '../../testlib/seed-board-store.mjs';
import { cleanupAll, tempDir } from '../../testlib/temp.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const DISPATCH = join(ROOT, 'scripts', 'dispatch.mjs');

// k5921: у каждого теста свой каталог в project-local tmp/test-tmp; после теста чистим все (раньше не было уборки вовсе).
afterEach(() => {
  cleanupAll();
});

const setup = (guardBody) => {
  const dir = tempDir('dispatch-');
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  writeFileSync(join(dir, 'scripts', 'spawn-guard.mjs'), guardBody, 'utf8');
  writeFileSync(join(dir, 'brief.md'), 'сгенерировано brief.mjs\nГипотеза цикла: H1\n[не-коммить] Не коммить.\n', 'utf8');
  writeFileSync(join(dir, 'task.md'), 'сделай проверяемую работу по карточке', 'utf8');
  return dir;
};

/** k5977: заглушки процесса из fixture вместо модулей бандла (DSH_PROCESS_SCRIPTS). */
const stubEnv = (dir) => ({ ...process.env, DSH_PROCESS_SCRIPTS: join(dir, 'scripts') });

const runDispatch = (dir) => {
  try {
    const out = execFileSync('node', [DISPATCH, '--agent', 'coder-x', '--card', 'k1', '--brief', 'brief.md', '--task', 'task.md', '--manual', 'тест: нет снимка очереди'], { cwd: dir, encoding: 'utf8', stdio: 'pipe', env: stubEnv(dir) });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status ?? 1, out: String((e.stdout || '') + (e.stderr || '')) };
  }
};

test('красный: spawn-guard не пропустил - сообщение не уходит', () => {
  const dir = setup("console.error('✗ нет брифа');process.exit(1);");
  const r = runDispatch(dir);
  assert.equal(r.code, 1);
  assert.match(r.out, /не отправлено/);
  assert.equal(existsSync(join(dir, 'tmp', 'dispatch-coder-x.json')), false);
});

test('зелёный: spawn-guard пропустил - сообщение и запись dispatch', () => {
  const dir = setup("console.log('✓ guard chatter');process.exit(0);");
  const r = runDispatch(dir);
  assert.equal(r.code, 0);
  assert.match(r.out, /Гипотеза цикла: H1/);
  assert.match(r.out, /сделай проверяемую работу/);
  assert.doesNotMatch(r.out, /guard chatter/);
  assert.equal(existsSync(join(dir, 'tmp', 'dispatch-coder-x.json')), true);
});

const runLiteDispatch = (dir, { extra = [], taskText = 'починить падающий парсер дат в отчёте' } = {}) => {
  const args = [DISPATCH, '--lite', '--agent', 'coder-x', '--brief', 'brief.md', ...extra];
  if (taskText) args.push('--task-text', taskText);
  try {
    const out = execFileSync('node', args, { cwd: dir, encoding: 'utf8', stdio: 'pipe', env: stubEnv(dir) });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status ?? 1, out: String((e.stdout || '') + (e.stderr || '')) };
  }
};

test('lite: без --card, запись dispatch с lite:true и без card', () => {
  const dir = setup("process.exit(0);");
  const r = runLiteDispatch(dir);
  assert.equal(r.code, 0);
  const rec = JSON.parse(readFileSync(join(dir, 'tmp', 'dispatch-coder-x.json'), 'utf8'));
  assert.equal(rec.lite, true);
  assert.equal(rec.card, undefined);
  assert.match(rec.taskText, /парсер дат/);
  assert.match(r.out, /## Правила кодинга|Гипотеза цикла/);
});

test('lite+карточка: card в dispatch-записи, в guard-аргументах и в замере', () => {
  const dir = setup("import fs from 'node:fs';fs.writeFileSync('guard-argv.json', JSON.stringify(process.argv.slice(2)));process.exit(0);");
  writeFileSync(join(dir, '.dsh-kanban.json'), JSON.stringify({ cards: [{ id: 'k1', columnId: 'c2', title: 't', note: '' }] }), 'utf8');
  seedBoardStore({ boardFile: join(dir, '.dsh-kanban.json'), storeFile: join(dir, '.dsh', 'orchestrator.db') });
  writeAgentTimer(dir);
  const r = runLiteDispatch(dir, { extra: ['--card', 'k1', '--model', 'test/model'], taskText: '' });
  assert.equal(r.code, 0, r.out);
  const rec = JSON.parse(readFileSync(join(dir, 'tmp', 'dispatch-coder-x.json'), 'utf8'));
  assert.equal(rec.lite, true);
  assert.equal(rec.card, 'k1');
  assert.equal(rec.taskText, undefined);
  const guardArgv = JSON.parse(readFileSync(join(dir, 'guard-argv.json'), 'utf8'));
  assert.ok(guardArgv.includes('--lite'));
  assert.equal(guardArgv[guardArgv.indexOf('--card') + 1], 'k1');
  assert.equal(startRecords(dir).at(-1).card, 'k1');
});

test('lite без --task-text: отказ до spawn-guard', () => {
  const dir = setup("process.exit(0);");
  let code = 0;
  let out = '';
  try {
    execFileSync('node', [DISPATCH, '--lite', '--agent', 'coder-x', '--brief', 'brief.md'], { cwd: dir, encoding: 'utf8', stdio: 'pipe', env: stubEnv(dir) });
  } catch (e) {
    code = e.status ?? 1;
    out = String((e.stdout || '') + (e.stderr || ''));
  }
  assert.equal(code, 2);
  assert.match(out, /task-text/);
});

const runDispatchNoManual = (dir) => {
  try {
    const out = execFileSync('node', [DISPATCH, '--agent', 'coder-x', '--card', 'k1', '--brief', 'brief.md', '--task', 'task.md'], { cwd: dir, encoding: 'utf8', stdio: 'pipe', env: stubEnv(dir) });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status ?? 1, out: String((e.stdout || '') + (e.stderr || '')) };
  }
};

test('k4550: карточка уже в In Progress - --manual не нужен', () => {
  const dir = setup("process.exit(0);");
  writeFileSync(join(dir, '.dsh-kanban.json'), JSON.stringify({ cards: [{ id: 'k1', columnId: 'c2' }] }), 'utf8');
  seedBoardStore({ boardFile: join(dir, '.dsh-kanban.json'), storeFile: join(dir, '.dsh', 'orchestrator.db') });
  const r = runDispatchNoManual(dir);
  assert.equal(r.code, 0);
  assert.equal(existsSync(join(dir, 'tmp', 'dispatch-coder-x.json')), true);
});

/** k4579: заглушка agent-timer, которая пишет start-запись в общий журнал замеров. */
const writeAgentTimer = (dir) => {
  writeFileSync(join(dir, 'scripts', 'agent-timer.mjs'), `import fs from 'node:fs';
const argv = process.argv.slice(2);
const get = (n) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : ''; };
fs.mkdirSync('tasks', { recursive: true });
fs.appendFileSync('tasks/metrics-raw.jsonl', JSON.stringify({ kind: 'start', agent: get('agent'), card: get('card'), model: get('model'), brief: get('brief'), role: get('role') }) + '\\n');
`, 'utf8');
};

const runDispatchWithModel = (dir) => {
  try {
    const out = execFileSync('node', [DISPATCH, '--agent', 'coder-x', '--card', 'k1', '--brief', 'brief.md', '--task', 'task.md', '--manual', 'тест: нет снимка очереди', '--model', 'test/model'], { cwd: dir, encoding: 'utf8', stdio: 'pipe', env: stubEnv(dir) });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status ?? 1, out: String((e.stdout || '') + (e.stderr || '')) };
  }
};

const startRecords = (dir) => readFileSync(join(dir, 'tasks', 'metrics-raw.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

test('k4579: dispatch без предварительного start открывает замер сам', () => {
  const dir = setup("process.exit(0);");
  writeAgentTimer(dir);
  const r = runDispatchWithModel(dir);
  assert.equal(r.code, 0, r.out);
  assert.equal(existsSync(join(dir, 'tmp', 'dispatch-coder-x.json')), true);
  const starts = startRecords(dir);
  assert.equal(starts.length, 1);
  assert.equal(starts[0].agent, 'coder-x');
  assert.equal(starts[0].card, 'k1');
  assert.equal(starts[0].model, 'test/model');
});

test('k4579: повторный dispatch по той же карточке не плодит старты', () => {
  const dir = setup("process.exit(0);");
  writeAgentTimer(dir);
  assert.equal(runDispatchWithModel(dir).code, 0);
  assert.equal(runDispatchWithModel(dir).code, 0);
  assert.equal(startRecords(dir).length, 1);
});

test('k4579: без agent-timer в дереве dispatch работает как раньше', () => {
  const dir = setup("process.exit(0);");
  const r = runDispatchWithModel(dir);
  assert.equal(r.code, 0);
  assert.equal(existsSync(join(dir, 'tasks', 'metrics-raw.jsonl')), false);
});

test('k4550: карточка в Todo - прежний отказ без --manual', () => {
  const dir = setup("process.exit(0);");
  writeFileSync(join(dir, '.dsh-kanban.json'), JSON.stringify({ cards: [{ id: 'k1', columnId: 'c1' }] }), 'utf8');
  seedBoardStore({ boardFile: join(dir, '.dsh-kanban.json'), storeFile: join(dir, '.dsh', 'orchestrator.db') });
  const r = runDispatchNoManual(dir);
  assert.equal(r.code, 3);
  assert.match(r.out, /нет --manual/);
});

test('k4553: lite dispatch проходит при заранее взятом lease той же карточки', () => {
  const dir = setup('process.exit(0);');
  copyScriptsFixture(dir, ['worktree-lease.mjs']);
  execFileSync('git', ['init', '-q'], { cwd: dir });
  const wt = join(dir, 'wt');
  mkdirSync(wt, { recursive: true });
  execFileSync('node', ['scripts/worktree-lease.mjs', 'acquire', '--worktree', wt, '--owner', 'coder-x', '--card', 'k4553'], { cwd: dir, encoding: 'utf8' });
  let code = 0;
  let out;
  try {
    out = execFileSync('node', [DISPATCH, '--lite', '--agent', 'coder-x', '--brief', 'brief.md', '--task-text', 'починить падающий парсер дат в отчёте', '--worktree', wt], { cwd: dir, encoding: 'utf8', stdio: 'pipe', env: stubEnv(dir) });
  } catch (e) {
    code = e.status ?? 1;
    out = String((e.stdout || '') + (e.stderr || ''));
  }
  assert.equal(code, 0, out);
  const leases = JSON.parse(readFileSync(join(dir, '.git', 'worktree-leases.json'), 'utf8')).leases;
  assert.equal(leases.length, 1);
  assert.equal(leases[0].owner, 'coder-x');
  assert.equal(leases[0].card, 'k4553');
});
