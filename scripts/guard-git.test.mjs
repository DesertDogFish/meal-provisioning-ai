// Тесты git-правил scripts/guard.mjs: журналы, дерево, инжект, коммит без k-id, мусор доски.
// Это правила, которые чаще всего дают ЛОЖНЫЕ срабатывания (и тогда коммиты блокируются зря)
// и ЛОЖНЫЕ пропуски (и тогда дрейф копится незамеченным). Каждый тест — мини-репо с коммитом.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir = null;

function sh(cmd) {
  return execFileSync('bash', ['-lc', cmd], { cwd: dir, encoding: 'utf8' });
}

const CARD = (id, columnId = 'c1') => ({ id, columnId, title: id, note: `Задача: tasks/${id}.md`, comments: [], images: [] });

function makeProject({ cards = [CARD('k1')], commitMsg = 'k1: base', extraFiles = {}, journalAfter = true, cycle = '', inject = '', retro = '## Итерация 1 · k1\nx\n' } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gguard-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  for (const f of ['guard.mjs', 'guard-test-stub.mjs', 'guard-test-stub-legacy.txt', 'iterations.mjs', 'hypotheses.mjs', 'drift.mjs', 'metrics-report.mjs', 'feedback-verify.mjs', 'coder-pool.mjs', 'mode-guard.mjs']) {
    const src = path.join(ROOT, 'scripts', f);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dir, 'scripts', f));
  }
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({ schemaVersion: 6, completedColumnId: 'c4', columns: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }], labels: [], cards }), 'utf8');
  for (const c of cards) fs.writeFileSync(path.join(dir, 'tasks', `${c.id}.md`), 'Status: READY\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), cycle, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), retro, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| дата | карточка |\n|---|---|\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), '', 'utf8');
  fs.writeFileSync(path.join(dir, 'scripts', 'inject-template.md'), inject || 'Ревизия инжекта после итерации: 1\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'export const a = 1;\n', 'utf8');
  for (const [rel, body] of Object.entries(extraFiles)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, body, 'utf8');
  }
  sh(`git init -q && git config user.email t@t && git config user.name t && git add -A && git commit -q -m "${commitMsg}"`);
  // журналы «свежее кода» — обычное рабочее состояние
  const t = journalAfter ? new Date(Date.now() + 60_000) : new Date(Date.now() - 60_000);
  for (const f of ['tasks/metrics-log.md', 'tasks/retro-log.md', 'tasks/improvement-cycle.md']) {
    try {
      fs.utimesSync(path.join(dir, f), t, t);
    } catch {
      /* нет файла */
    }
  }
  return dir;
}

function guard(args = []) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/guard.mjs', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

describe('guard.mjs: git-правила', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('журналы старше последнего коммита кода → косяк «журналы»', () => {
    makeProject({ journalAfter: false });
    const r = guard();
    // k1908: guard печатает «Правило: журналы» вместо «[журналы]».
    expect(r.out).toMatch(/Правило:\s*журналы/);
    expect(r.out).toMatch(/старше последнего коммита кода/);
  });

  it('дополнение к уже закрытой карточке (k-id есть в метриках) не считается отставанием', () => {
    // supplement: если последний коммит кода содержит k-id, который уже есть в metrics-log,
    // журналы не обязаны быть новее — иначе каждое дополнение блокируется зря.
    makeProject({ journalAfter: false, commitMsg: 'k1: дополнение' });
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| 2026-12-12 | k1 | 10 |\n', 'utf8');
    const t = new Date(Date.now() - 60_000);
    fs.utimesSync(path.join(dir, 'tasks', 'retro-log.md'), t, t);
    fs.utimesSync(path.join(dir, 'tasks', 'metrics-log.md'), new Date(Date.now() + 60_000), new Date(Date.now() + 60_000));
    const r = guard();
    expect(r.out).not.toMatch(/retro-log\.md старше/);
  });

  it('последний коммит кода без номера карточки → косяк', () => {
    makeProject({ commitMsg: 'правки без номера' });
    const r = guard();
    expect(r.out).toMatch(/последний коммит кода без номера карточки/);
  });

  it('коммит с номером карточки — не косяк', () => {
    makeProject({ commitMsg: 'k1: нормальное сообщение' });
    const r = guard();
    expect(r.out).not.toMatch(/без номера карточки/);
  });

  it('мусорный файл доски в корне → косяк «дерево»', () => {
    makeProject();
    fs.writeFileSync(path.join(dir, '.dsh-kanban.json.corrupt-2026-12-12T00-00-00'), '{"broken"', 'utf8');
    const r = guard();
    expect(r.out).toMatch(/мусорные файлы доски/);
  });

  it('подтверждённая H из АРХИВА не в инжекте → косяк «инжект» (после чистки реестра)', () => {
    makeProject({
      cycle: '',
      inject: 'Ревизия инжекта после итерации: 1\n',
      extraFiles: { 'tasks/archive/improvement-cycle-history.md': '| H5 | 12.12 | г | п | подтверждена |\n' },
    });
    const r = guard();
    expect(r.out).toMatch(/Правило:\s*инжект/);
    expect(r.out).toMatch(/H5/);
  });

  it('ревизия отстала, но все подтверждённые H в инжекте → косяка нет (без церемонии)', () => {
    makeProject({
      cycle: '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n| H5 | 12.12 | г | п | подтверждена |\n',
      inject: 'Гипотезы в инжекте: H5\nРевизия инжекта после итерации: 1\n',
      retro: '## Итерация 10 · k1\nx\n',
    });
    const r = guard();
    expect(r.out).not.toMatch(/Правило:\s*инжект/);
    expect(r.out).toMatch(/правка ради номера не нужна/);
  });

  it('подтверждённая гипотеза не в инжекте → косяк «инжект»', () => {
    makeProject({
      cycle: '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n| H5 | 12.12 | г | п | подтверждена: n=4 |\n',
      inject: 'Ревизия инжекта после итерации: 1\n',
    });
    const r = guard();
    // k1908: формат «Правило: инжект».
    expect(r.out).toMatch(/Правило:\s*инжект/);
    expect(r.out).toMatch(/H5/);
  });
});

describe('guard.mjs: перегрузка дерева', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('больше 30 незакоммиченных файлов кода → косяк дерева', () => {
    makeProject();
    for (let i = 0; i < 32; i++) fs.writeFileSync(path.join(dir, 'src', `f${i}.ts`), `export const v${i} = ${i};\n`, 'utf8');
    const r = guard();
    // untracked countится только с «??» в фильтре — регресс, который уже исправлен
    expect(r.out).toMatch(/незакоммиченных файлов кода/);
  });
});
