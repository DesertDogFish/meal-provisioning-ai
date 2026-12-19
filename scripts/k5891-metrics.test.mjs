// k5891: метрика Done-карточки без ручных полей считается из замера store;
// ручные t-code/t-review/rounds/gates отклоняются.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { openStore } from '../dsh-orchestrator/lib/store/index.mjs';
import { copyScriptsFixture } from './lib/test-fixtures.mjs';

let dir = null;
const T0 = '2026-12-19T10:00:00.000Z';
const at = (min) => new Date(Date.parse(T0) + min * 60000).toISOString();

function makeProject() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'k5891-'));
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| дата | карточка | t_code |\n|---|---|---|\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), '', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n', 'utf8');
  copyScriptsFixture(dir, ['metric.mjs', 'iteration-close.mjs']);
  // Стабы внешних проверок: проверяем метрику и отказ ручного ввода, не guard.
  fs.writeFileSync(path.join(dir, 'scripts', 'guard.mjs'), 'process.exit(0);\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'scripts', 'dashboard.mjs'), 'process.exit(0);\n', 'utf8');
  const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
  try {
    store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
    store.columns.save({ id: 'done', title: 'Done', position: 1 });
    store.cards.create({ id: 'k1', columnId: 'done', title: 'Срез', status: 'done', complexity: 2, estimateMin: 10 });
    store.measurements.add({
      cardId: 'k1', agent: 'coder-1d', model: 'sub/model', startTs: T0, finishTs: at(12.5),
      estimateMin: 10, complexity: 2, rounds: 2, toolCalls: 9,
      stages: [{ name: 'implement', sec: 720 }, { name: 'gates', sec: 30 }], stagesSource: 'hooks',
    });
    store.measurements.add({
      cardId: 'k1', agent: 'review-1d', model: 'sub/model', startTs: at(20), finishTs: at(23.5),
      stages: [], stagesSource: 'agent',
    });
  } finally {
    store.close();
  }
  return dir;
}

function run(script, args) {
  try {
    const out = execFileSync('node', ['scripts/' + script, ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status ?? 1, out: (e.stdout || '') + (e.stderr || '') };
  }
}

const metricsText = () => fs.readFileSync(path.join(dir, 'tasks', 'metrics-log.md'), 'utf8');

describe('k5891: метрика из замера без ручных полей', () => {
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('metric.mjs без t-code/t-review/rounds/gates берёт их из замера', () => {
    makeProject();
    const r = run('metric.mjs', ['--card', 'k1', '--files', '1', '--lines', '2', '--model', 'sub/model', '--kind', 'bug', '--outcome', 'PASS']);
    expect(r.code, r.out).toBe(0);
    const line = metricsText().trim().split('\n').at(-1);
    const cells = line.split('|').map((c) => c.trim());
    expect(cells[3]).toBe('12.5');
    expect(cells[4]).toBe('3.5');
    expect(cells[5]).toBe('2');
    expect(cells[6]).toBe('1');
    expect(line).toContain('[этапы: implement 12 · gates 0.5 · итого 12.5]');
  });

  it('ручные t-code/t-review/rounds/gates отклоняются, журнал не меняется', () => {
    makeProject();
    const before = metricsText();
    for (const flag of ['--t-code', '--t-review', '--rounds', '--gates']) {
      const r = run('metric.mjs', ['--card', 'k1', '--files', '1', '--lines', '2', '--model', 'm/x', '--kind', 'bug', flag, '99']);
      expect(r.code).toBe(4);
      expect(r.out).toMatch(new RegExp('ручной ввод ' + flag.slice(2) + ' запрещён'));
    }
    expect(metricsText()).toBe(before);
  });

  it('iteration-close отклоняет ручные замера и не передаёт их metric.mjs', () => {
    makeProject();
    const bad = run('iteration-close.mjs', ['--card', 'k1', '--retro', 'урок', '--files', '1', '--lines', '2', '--model', 'sub/model', '--kind', 'bug', '--t-code', '99', '--dry-run']);
    expect(bad.code).toBe(4);
    expect(bad.out).toMatch(/ручной ввод t-code запрещён/);

    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), '');
    const dry = run('iteration-close.mjs', ['--card', 'k1', '--retro', 'урок 12.5 мин', '--files', '1', '--lines', '2', '--model', 'sub/model', '--kind', 'bug', '--dry-run']);
    expect(dry.code, dry.out).toBe(0);
    expect(dry.out).toMatch(/\[dry-run\] node scripts\/metric\.mjs/);
    expect(dry.out).not.toMatch(/--t-code|--t-review|--rounds|--gates/);
  });
});
