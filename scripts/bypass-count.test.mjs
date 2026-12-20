// Тесты scripts/bypass-count.mjs: маркеры обхода в окне и вне окна, порог 5 итераций,
// привязка строк журналов к итерациям, --json и код выхода, команда guard-api bypass.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { countBypasses, parseArgs, renderTable } from '../dsh-orchestrator/lib/cli/bypass-count.mjs';

const CLI = fileURLToPath(new URL('../dsh-orchestrator/lib/cli/bypass-count.mjs', import.meta.url));
const GUARD_API = fileURLToPath(new URL('../dsh-orchestrator/lib/cli/guard-api.mjs', import.meta.url));
const dirs = [];

function makeProject({ retro = '', metrics = '', improvement = '' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bypass-'));
  dirs.push(dir);
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), retro, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), metrics, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), improvement, 'utf8');
  return dir;
}
afterEach(() => { while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true }); });

function run(args, cwd, cli = CLI) {
  try {
    return { code: 0, out: execFileSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status ?? 1, out: String(e.stdout || '') + String(e.stderr || '') };
  }
}

function retro(entries) {
  return entries
    .map((e) => '## Итерация ' + e.n + ' · ' + (e.card || 'k' + (1000 + e.n)) + '\nСнято: 2026-12-18\n\n' + (e.body || 'шли по плану') + '\n')
    .join('\n');
}
function seq(n, bodies = {}) {
  return retro(Array.from({ length: n }, (_, i) => ({ n: i + 1, body: bodies[i + 1] })));
}
const marker = (report, name) => report.markers.find((m) => m.marker === name);

describe('countBypasses', () => {
  it('считает маркеры в окне и оставляет за окном отдельно', () => {
    const journals = { retro: seq(10, { 2: 'owner-ok: цитата владельца', 8: 'коммит --no-verify' }) };
    const report = countBypasses({ journals, window: 5 });
    expect(report.window).toMatchObject({ from: 6, until: 10, size: 5, last: 10 });
    expect(marker(report, 'no-verify')).toMatchObject({ count: 1, iterations: [8] });
    expect(marker(report, 'owner-ok')).toMatchObject({ count: 0, iterations: [], outside: 1 });
  });

  it('порог: маркер в последних 5 итерациях - критерий не выполнен', () => {
    const failed = countBypasses({ journals: { retro: seq(10, { 6: '--stages-na "причина"' }) } });
    expect(failed.threshold.iterations).toEqual([6, 7, 8, 9, 10]);
    expect(failed.threshold.failed).toBe(true);
    expect(failed.exitCode).toBe(1);
    const ok = countBypasses({ journals: { retro: seq(10, { 5: '--stages-na "причина"' }) } });
    expect(ok.threshold.failed).toBe(false);
    expect(ok.exitCode).toBe(0);
  });

  it('--since двигает границу окна', () => {
    const journals = { retro: seq(10, { 7: 'force-reason: лимит' }) };
    expect(marker(countBypasses({ journals, since: 7 }), 'force-reason').count).toBe(1);
    expect(marker(countBypasses({ journals, since: 8 }), 'force-reason').count).toBe(0);
    expect(countBypasses({ journals, since: 8 }).threshold.iterations).toEqual([8, 9, 10]);
  });

  it('метрики: строка привязана к итерации по карточке', () => {
    const journals = {
      retro: retro([{ n: 3, card: 'k333' }, { n: 7, card: 'k777' }]),
      metrics: '| 2026-12-18 | k777 | 10 | 0 | 1 | 2 | 0 из 2 | 3 | — | PASS | заметка --force-reason |',
    };
    expect(marker(countBypasses({ journals }), 'force-reason')).toMatchObject({ count: 1, iterations: [7] });
  });

  it('метрики: незнакомая карточка привязывается позицией от конца', () => {
    const metrics = ['z1', 'z2', 'z3', 'z4', 'z5']
      .map((c) => '| 2026-12-18 | ' + c + ' | 1 | 0 | 1 | 1 | 0 из 1 | 1 | — | PASS | ' + (c === 'z5' ? '--owner-ok' : 'ок') + ' |')
      .join('\n');
    expect(marker(countBypasses({ journals: { retro: seq(5), metrics } }), 'owner-ok')).toMatchObject({ count: 1, iterations: [5] });
  });

  it('цикл улучшений: номер из заголовка раздела, реестр без номера не считается', () => {
    const improvement = [
      '| H1 | идея | обход гейта руками |',
      '### Большое ретро после итерации 9',
      'Итог: обход через --owner-ok',
    ].join('\n');
    const report = countBypasses({ journals: { retro: seq(10), improvement } });
    expect(marker(report, 'обход')).toMatchObject({ count: 1, iterations: [9] });
    expect(marker(report, 'owner-ok')).toMatchObject({ count: 1, iterations: [9] });
  });

  it('таблица печатает все маркеры и вердикт порога', () => {
    const table = renderTable(countBypasses({ journals: { retro: seq(10) } }));
    for (const name of ['обход', 'owner-ok', 'stages-na', 'force-reason', 'no-verify', 'ownerApprovals']) expect(table).toContain(name);
    expect(table).toContain('критерий выполнен');
  });

  it('аргументы: мусор и нечисловое окно - ошибка', () => {
    expect(parseArgs(['--window', '0']).error).toContain('целое');
    expect(parseArgs(['--wat']).error).toContain('неизвестный');
    expect(parseArgs(['--window', '5', '--since', '9', '--json'])).toMatchObject({ window: 5, since: 9, json: true });
  });
});

describe('CLI', () => {
  it('--json печатает отчёт и выходит 0, когда порог чист', () => {
    const dir = makeProject({ retro: seq(10) });
    const { code, out } = run(['--json'], dir);
    expect(code).toBe(0);
    const json = JSON.parse(out);
    expect(json.window.last).toBe(10);
    expect(json.threshold.failed).toBe(false);
  });

  it('выходит 1 при маркере в последних 5 итерациях', () => {
    const dir = makeProject({ retro: seq(10, { 10: '--no-verify' }) });
    const { code, out } = run(['--json'], dir);
    expect(code).toBe(1);
    expect(JSON.parse(out).threshold.hits).toEqual([{ marker: 'no-verify', iteration: 10 }]);
  });

  it('--window сужает окно: старая итерация выпадает из порога', () => {
    const dir = makeProject({ retro: seq(10, { 8: '--owner-ok' }) });
    expect(run(['--window', '2'], dir).code).toBe(0);
    expect(run(['--window', '3'], dir).code).toBe(1);
    expect(marker(JSON.parse(run(['--window', '3', '--json'], dir).out), 'owner-ok').count).toBe(1);
  });

  it('без ретро - ошибка входа 2', () => {
    expect(run([], makeProject({ retro: '' })).code).toBe(2);
  });

  it('guard-api bypass - та же команда отчёта', () => {
    const dir = makeProject({ retro: seq(10, { 10: '--force-reason "x"' }) });
    const { code, out } = run(['bypass', '--json'], dir, GUARD_API);
    expect(code).toBe(1);
    expect(JSON.parse(out).threshold.hits).toEqual([{ marker: 'force-reason', iteration: 10 }]);
  });
});
