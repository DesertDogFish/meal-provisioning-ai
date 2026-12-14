import { test } from 'vitest';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// k2300: CLI-уровень - dispatch.mjs целиком, spawn-guard подменён заглушкой в temp-проекте.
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
  // Инжект агенту — брифа (гипотеза+маркеры), а не stdout spawn-guard.
  assert.match(r.out, /Гипотеза цикла: H1/);
  assert.match(r.out, /сделай проверяемую работу/);
  assert.doesNotMatch(r.out, /guard chatter/);
  assert.equal(existsSync(join(dir, 'tmp', 'dispatch-coder-x.json')), true);
});
