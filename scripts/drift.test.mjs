// Тесты scripts/drift.mjs: один прогон — все расхождения между источниками правды.
// Главный регресс: «## Итерация 13b» — пометка вставленной задним числом записи, а не
// второй дубль 13. drift раньше ловил только \d+ и расходился с scripts/iterations.mjs,
// который суффикс понимает: два гейта орали разное об одном состоянии.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyScriptsFixture } from './lib/test-fixtures.mjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir = null;

function makeProject({ retro = '', cycle = '', inject = '', metrics = '', board = null }) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drift-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  copyScriptsFixture(dir, ['drift.mjs']);
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), retro, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), cycle, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), metrics, 'utf8');
  fs.writeFileSync(path.join(dir, 'scripts', 'inject-template.md'), inject, 'utf8');
  if (board !== null) fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify(board), 'utf8');
  return dir;
}

function run(args = ['--json']) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/drift.mjs', ...args], { cwd: dir, encoding: 'utf8' });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  let json = null;
  try {
    json = JSON.parse(out);
  } catch {
    /* не JSON */
  }
  return { code, json, raw: out };
}

describe('drift.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('13b не считается дублем 13 (согласовано с iterations.mjs)', () => {
    makeProject({ retro: '## Итерация 13 · a\nx\n\n## Итерация 13b · b\nx\n\n## Итерация 14 · c\nx\n' });
    const r = run();
    expect(r.json, `не JSON: ${r.raw.slice(0, 200)}`).not.toBeNull();
    expect(r.json.iterations.dups).toEqual([]);
    expect(r.json.iterations.entries).toBe(3);
    expect(r.json.iterations.unique).toBe(2);
  });

  it('настоящий дубль ловится', () => {
    makeProject({ retro: '## Итерация 5 · a\nx\n\n## Итерация 5 · b\nx\n' });
    const j = run().json;
    expect(j.iterations.dups.map((d) => d.number)).toContain(5);
  });

  it('битая доска — это косяк отчёта, а не падение всех проверок', () => {
    makeProject({ retro: '## Итерация 1 · a\nx\n' });
    fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), '{bad json', 'utf8');
    const r = run();
    expect(r.code).toBe(0);
    expect(r.json).not.toBeNull();
    expect(String(r.json.board.error)).toMatch(/невалидный JSON/);
    // остальные классы при этом считаются
    expect(r.json.iterations.entries).toBe(1);
  });

  it('подтверждённая гипотеза, отсутствующая в инжекте, попадает в missing', () => {
    makeProject({
      retro: '## Итерация 1 · a\nx\n',
      cycle: '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n| H9 | 12.12 | г | п | подтверждена: n=4 |\n',
      inject: 'Ревизия инжекта после итерации: 1\n',
    });
    const j = run().json;
    expect(j.inject.missing).toContain('H9');
    expect(j.inject.confirmed).toBe(1);
  });

  it('«подтверждена» в тексте предсказания не делает гипотезу подтверждённой', () => {
    // Регресс: поиск по всей строке давал 17 «подтверждённых» вместо реального числа
    makeProject({
      retro: '## Итерация 1 · a\nx\n',
      cycle: '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n| H9 | 12.12 | г | будет подтверждена | проверяется |\n',
      inject: 'H9 в инжекте\nРевизия инжекта после итерации: 1\n',
    });
    const j = run().json;
    expect(j.inject.confirmed).toBe(0);
    expect(j.inject.missing).toEqual([]);
  });

  it('открытые старты считаются по карточкам, а не только глобально (k2230)', () => {
    makeProject({ retro: '## Итерация 1 · a\nx\n' });
    const now = new Date().toISOString();
    const raw = [
      { kind: 'start', ts: now, card: 'k10', agent: 'a', role: 'coder' },
      { kind: 'start', ts: now, card: 'k11', agent: 'b', role: 'coder' },
      { kind: 'finish', ts: now, card: 'k11', agent: 'b' },
    ];
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), raw.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
    const j = run().json;
    expect(j.metrics.open).toBe(1);
    expect(j.metrics.openByCard).toEqual({ k10: 1 });
  });
});
