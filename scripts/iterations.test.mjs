// Тесты scripts/iterations.mjs — единственной точки правды о номерах итераций.
// Гоняем CLI на ВРЕМЕННОЙ копии проекта, а не на живых журналах: тест не должен уметь
// испортить реальные tasks/retro-log.md и tasks/improvement-cycle.md.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir;

/** Временная копия нужной части проекта: скрипт + журналы. */
function makeProject({ retro, cycle = '' }) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iter-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'iterations.mjs'), path.join(dir, 'scripts', 'iterations.mjs'));
  // k2914: разбор номеров вынесен в scripts/rules - фикстура повторяет импорт-граф.
  fs.cpSync(path.join(ROOT, 'scripts', 'rules'), path.join(dir, 'scripts', 'rules'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), retro, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), cycle, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| дата | карточка |\n|---|---|\n', 'utf8');
}

function run(args = ['--json']) {
  try {
    const out = execFileSync('node', ['scripts/iterations.mjs', ...args], { cwd: dir, encoding: 'utf8' });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status ?? 1, out: `${e.stdout || ''}${e.stderr || ''}` };
  }
}

const it_ = (n, tail = '') => `## Итерация ${n}${tail ? ' · ' + tail : ''}\nтекст\n\n`;

describe('iterations.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  });

  it('чистая нумерация: дублей нет, последняя — максимум', () => {
    makeProject({ retro: it_(1) + it_(2) + it_(3) });
    const r = run();
    expect(r.code).toBe(0);
    const j = JSON.parse(r.out);
    expect(j.entriesCount).toBe(3);
    expect(j.uniqueCount).toBe(3);
    expect(j.last).toBe(3);
    expect(j.dups).toEqual([]);
  });

  it('ловит дубль номера', () => {
    makeProject({ retro: it_(1) + it_(2) + it_(2) });
    const j = JSON.parse(run().out);
    // dups в --json — номера как есть (строки/числа), сравниваем через String
    expect(j.dups.map(String)).toContain('2');
    expect(j.uniqueCount).toBe(2);
    expect(j.entriesCount).toBe(3);
  });

  it('--check возвращает exit 1 при дубле и 0 при чистом', () => {
    makeProject({ retro: it_(1) + it_(1) });
    expect(run(['--check']).code).toBe(1);
    makeProject({ retro: it_(1) + it_(2) });
    expect(run(['--check']).code).toBe(0);
  });

  it('суффикс 13b не считается дублем 13 (регресс: правила порядка)', () => {
    // Это тот случай, из-за которого guard ругался на «номера не по возрастанию»,
    // хотя файл был в порядке: 13, 13b — законная пометка вставленной задним числом записи.
    makeProject({ retro: '## Итерация 13 · a\nx\n\n## Итерация 13b · b\nx\n\n## Итерация 14 · c\nx\n\n' });
    const j = JSON.parse(run().out);
    expect(j.dups).toEqual([]);
    expect(j.outOfOrder).toBe(false);
  });

  it('видит разрывы в нумерации', () => {
    makeProject({ retro: it_(1) + it_(3) });
    const j = JSON.parse(run().out);
    expect(j.gaps).toContain(2);
  });

  it('пустой журнал не роняет скрипт', () => {
    makeProject({ retro: '' });
    const r = run();
    expect(r.code).toBe(0);
    const j = JSON.parse(r.out);
    expect(j.entriesCount).toBe(0);
    expect(j.last).toBe(0);
  });
});
