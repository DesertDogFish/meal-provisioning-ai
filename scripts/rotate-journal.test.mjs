// process-14.12: ротация журналов — границы по структуре, архив, номера итераций не сдвигаются.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { planMetricsRotation, planRetroRotation, rotationFor } from './lib/journal-rotation.mjs';
import { analyzeIterations } from './rules/iteration-log.mjs';
import { copyScriptsFixture } from './lib/test-fixtures.mjs';

let dir = null;

afterEach(() => {
  if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

const RETRO = [
  '# Журнал улучшений',
  '',
  'Формат: шапка.',
  '',
  '---',
  '',
  '## Итерация 1 · k1',
  'текст 1',
  '## Итерация 2 · k2',
  'текст 2',
  '### Большое ретро 2',
  'сводка',
  '## Итерация 3 · k3',
  'текст 3',
  '## Итерация 4 · k4',
  'текст 4',
  '## Итерация 5 · k5',
  'текст 5',
  '',
].join('\n');

const METRICS = [
  '# Метрики итераций',
  '',
  'шапка',
  '',
  '## Живое окно',
  '',
  '| дата | карточка | минут кода |',
  '|---|---|---|',
  '| 2026-12-10 | k1 | 10 |',
  '| 2026-12-11 | k2 | 20 |',
  '| 2026-12-12 | k3 | 30 |',
  '| 2026-12-13 | k4 | 40 |',
  '| 2026-12-14 | k5 | 50 |',
  '',
].join('\n');

describe('journal-rotation: чистая логика', () => {
  it('retro: режет по целым записям, шапка и последние keep остаются, номер не сдвигается', () => {
    const plan = planRetroRotation(RETRO, { keep: 2, date: '2026-12-14', archiveRel: 'tasks/archive/2026-12/retro-x.md' });
    expect(plan.changed).toBe(true);
    expect(plan.moved).toEqual({ count: 3, first: '1', last: '3' });
    expect(plan.archive).toContain('## Итерация 1');
    expect(plan.archive).toContain('### Большое ретро 2');
    expect(plan.archive).not.toContain('## Итерация 4');
    expect(plan.live).toContain('# Журнал улучшений');
    expect(plan.live).toContain('Ротация 2026-12-14: итерации 1–3');
    expect(plan.live).not.toContain('## Итерация 3');
    expect(plan.live).toContain('## Итерация 4');
    expect(plan.live).toContain('## Итерация 5');
    expect(analyzeIterations(plan.live).last).toBe(5);
    expect(analyzeIterations(plan.live).gaps).toEqual([]);
    expect(plan.lastBefore).toBe(5);
    expect(plan.lastAfter).toBe(5);
  });

  it('retro: записей не больше keep — ничего не меняется', () => {
    const plan = planRetroRotation(RETRO, { keep: 10 });
    expect(plan.changed).toBe(false);
    expect(plan.live).toBe(RETRO);
  });

  it('metrics: старые строки уходят с шапкой таблицы, свежие и текст остаются', () => {
    const plan = planMetricsRotation(METRICS, { keep: 2, date: '2026-12-14', archiveRel: 'tasks/archive/2026-12/metrics-x.md' });
    expect(plan.changed).toBe(true);
    expect(plan.moved).toEqual({ count: 3, first: '2026-12-10', last: '2026-12-12' });
    expect(plan.archive).toContain('| дата | карточка |');
    expect(plan.archive).toContain('|---|---|---|');
    expect(plan.archive).toContain('| 2026-12-10 | k1 | 10 |');
    expect(plan.archive).not.toContain('k4');
    expect(plan.live).toContain('шапка');
    expect(plan.live).toContain('## Живое окно');
    expect(plan.live).toContain('Ротация 2026-12-14: строки 2026-12-10–2026-12-12');
    expect(plan.live).not.toContain('| 2026-12-10 |');
    expect(plan.live).toContain('| 2026-12-13 | k4 | 40 |');
    expect(plan.live).toContain('| 2026-12-14 | k5 | 50 |');
    expect(plan.live.match(/^\| 2026-/gm)).toHaveLength(2);
  });

  it('rotationFor: поддерживает только журналы, не режет файлы наугад', () => {
    expect(rotationFor('tasks/retro-log.md').kind).toBe('retro');
    expect(rotationFor('tasks/metrics-log.md').kind).toBe('metrics');
    expect(rotationFor('tasks/improvement-cycle.md')).toBeNull();
  });
});

describe('rotate-journal.mjs: CLI', () => {
  it('dry-run ничего не пишет; --apply создаёт архив и укорачивает живой файл', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rotate-'));
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    copyScriptsFixture(dir, ['rotate-journal.mjs', 'process-budget.mjs']);
    fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), RETRO, 'utf8');
    const run = (args) => execFileSync('node', ['scripts/rotate-journal.mjs', ...args], { cwd: dir, encoding: 'utf8' });

    const dry = run(['--keep', '2']);
    expect(dry).toMatch(/план ротации/);
    expect(dry).toMatch(/итераций \(1–3\)/);
    expect(fs.readFileSync(path.join(dir, 'tasks', 'retro-log.md'), 'utf8')).toBe(RETRO);

    const applied = run(['--keep', '2', '--apply']);
    expect(applied).toMatch(/✓ ротация/);
    const live = fs.readFileSync(path.join(dir, 'tasks', 'retro-log.md'), 'utf8');
    expect(live).not.toContain('## Итерация 3');
    expect(live).toContain('## Итерация 5');
    const archives = fs.readdirSync(path.join(dir, 'tasks', 'archive'), { recursive: true }).map(String).filter((f) => f.endsWith('.md'));
    expect(archives).toHaveLength(1);
    const archiveText = fs.readFileSync(path.join(dir, 'tasks', 'archive', archives[0]), 'utf8');
    expect(archiveText).toContain('## Итерация 1');
    expect(archiveText).toContain('## Итерация 3');
    expect(archiveText).not.toContain('## Итерация 4');

    const again = run(['--keep', '2']);
    expect(again).toMatch(/ротация не нужна/);
  });
});
