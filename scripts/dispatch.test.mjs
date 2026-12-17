import { test } from 'vitest';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { copyScriptsFixture } from './lib/test-fixtures.mjs';

const DISPATCH = join(process.cwd(), 'scripts', 'dispatch.mjs');

const setup = (guardBody) => {
  const dir = mkdtempSync(join(tmpdir(), 'dispatch-'));
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  writeFileSync(join(dir, 'scripts', 'spawn-guard.mjs'), guardBody, 'utf8');
  writeFileSync(join(dir, 'brief.md'), 'сгенерировано brief.mjs\nГипотеза цикла: H1\n[не-коммить] Не коммить.\n', 'utf8');
  writeFileSync(join(dir, 'task.md'), 'сделай проверяемую работу по карточке', 'utf8');
  return dir;
};

const runDispatch = (dir) => {
  try {
    const out = execFileSync('node', [DISPATCH, '--agent', 'coder-x', '--card', 'k1', '--brief', 'brief.md', '--task', 'task.md', '--manual', 'тест: нет снимка очереди'], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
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

const runLiteDispatch = (dir) => {
  try {
    const out = execFileSync('node', [DISPATCH, '--lite', '--agent', 'coder-x', '--brief', 'brief.md', '--task-text', 'починить падающий парсер дат в отчёте'], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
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

test('lite без --task-text: отказ до spawn-guard', () => {
  const dir = setup("process.exit(0);");
  let code = 0;
  let out = '';
  try {
    execFileSync('node', [DISPATCH, '--lite', '--agent', 'coder-x', '--brief', 'brief.md'], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
  } catch (e) {
    code = e.status ?? 1;
    out = String((e.stdout || '') + (e.stderr || ''));
  }
  assert.equal(code, 2);
  assert.match(out, /task-text/);
});

const runDispatchNoManual = (dir) => {
  try {
    const out = execFileSync('node', [DISPATCH, '--agent', 'coder-x', '--card', 'k1', '--brief', 'brief.md', '--task', 'task.md'], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status ?? 1, out: String((e.stdout || '') + (e.stderr || '')) };
  }
};

test('k4550: карточка уже в In Progress - --manual не нужен', () => {
  const dir = setup("process.exit(0);");
  writeFileSync(join(dir, '.dsh-kanban.json'), JSON.stringify({ cards: [{ id: 'k1', columnId: 'c2' }] }), 'utf8');
  const r = runDispatchNoManual(dir);
  assert.equal(r.code, 0);
  assert.equal(existsSync(join(dir, 'tmp', 'dispatch-coder-x.json')), true);
});

test('k4550: карточка в Todo - прежний отказ без --manual', () => {
  const dir = setup("process.exit(0);");
  writeFileSync(join(dir, '.dsh-kanban.json'), JSON.stringify({ cards: [{ id: 'k1', columnId: 'c1' }] }), 'utf8');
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
    out = execFileSync('node', [DISPATCH, '--lite', '--agent', 'coder-x', '--brief', 'brief.md', '--task-text', 'починить падающий парсер дат в отчёте', '--worktree', wt], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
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
