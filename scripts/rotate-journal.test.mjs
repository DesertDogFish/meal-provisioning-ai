// process-14.12: ротация журналов — границы по структуре, архив, номера итераций не сдвигаются.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { planImprovementRotation, planMetricsRawRotation, planMetricsRotation, planRetroRotation, rotationFor } from '../dsh-orchestrator/lib/process/journal-rotation.mjs';
import { analyzeIterations } from '../dsh-orchestrator/lib/guard/rules/iteration-log.mjs';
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


const IMPROVEMENT = [
  '# Цикл улучшений: теории → проба → метрики → анализ → новый цикл',
  '',
  'шапка с правилами',
  '',
  '## Реестр гипотез',
  '',
  '| # | дата | гипотеза | предсказание | метрика | статус | доказательство |',
  '|---|---|---|---|---|---|---|',
  '| H1 | 10.12 | база | p | m | проверяется | — |',
  '',
  '## История',
  '',
  '- Ротация 14.12.2026: старые ретро в архиве.',
  '',
  '### Большое ретро после итерации 100 (2026-12-12)',
  '',
  'текст 100',
  '',
  '- Наблюдение по H1 (итерация 101): x',
  '',
  '### Большое ретро после итерации 110 (2026-12-14)',
  '',
  'текст 110',
  '',
  '### Большое ретро после итерации 120 (2026-12-16)',
  '',
  'текст 120',
  '',
].join('\n');

const RAW_AT = (m) => `2026-12-14T10:${String(m).padStart(2, '0')}:00.000Z`;
const RAW = [
  { kind: 'start', ts: RAW_AT(0), card: 'k1', agent: 'a1', model: 'm/x', brief: 'tmp/b1.md' },
  { kind: 'stage', ts: RAW_AT(1), agent: 'a1', name: 'study', sec: 60 },
  { kind: 'finish', ts: RAW_AT(2), card: 'k1', agent: 'a1', total_min: 2 },
  { kind: 'start', ts: RAW_AT(3), card: 'k2', agent: 'a2', model: 'm/x', brief: 'tmp/b2.md' },
  { kind: 'stage', ts: RAW_AT(4), agent: 'a2', name: 'implement', sec: 120 },
  { kind: 'start', ts: RAW_AT(5), card: 'k3', agent: 'a3', model: 'm/x', brief: 'tmp/b3.md' },
  { kind: 'finish', ts: RAW_AT(6), card: 'k3', agent: 'a3', total_min: 1 },
  { kind: 'start', ts: RAW_AT(7), card: 'k4', agent: 'a4', model: 'm/x', brief: 'tmp/b4.md' },
  { kind: 'finish', ts: RAW_AT(8), card: 'k4', agent: 'a4', total_min: 1 },
].map((r) => JSON.stringify(r)).join('\n') + '\n';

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


  it('raw: старые строки в архив, открытый start со stage остаётся, строки не дублируются', () => {
    const plan = planMetricsRawRotation(RAW, { keep: 4 });
    expect(plan.changed).toBe(true);
    expect(plan.moved).toEqual({ count: 3, first: '2026-12-14', last: '2026-12-14' });
    const orig = RAW.trim().split('\n');
    const live = plan.live.trim().split('\n');
    const archive = plan.archive.trim().split('\n');
    expect(live).toContain(orig[3]);
    expect(live).toContain(orig[4]);
    expect(archive.join('\n')).not.toContain('"card":"k2"');
    expect([...live, ...archive].sort()).toEqual([...orig].sort());
    expect(new Set([...live, ...archive]).size).toBe(orig.length);
    expect(live.every((l) => JSON.parse(l).kind)).toBe(true);
    expect(archive.every((l) => JSON.parse(l).kind)).toBe(true);
    const cards = [...live, ...archive].map((l) => JSON.parse(l).card).filter(Boolean);
    expect(cards.filter((c) => c === 'k2')).toEqual(['k2']);
  });

  it('raw: граница окна не рвёт закрытый замер', () => {
    const plan = planMetricsRawRotation(RAW, { keep: 3 });
    const live = plan.live.trim().split('\n').map((l) => JSON.parse(l));
    const starts = new Set(live.filter((r) => r.kind === 'start').map((r) => r.agent));
    const finishes = live.filter((r) => r.kind === 'finish');
    expect(finishes.length).toBeGreaterThan(0);
    expect(finishes.every((r) => starts.has(r.agent))).toBe(true);
    expect(live.some((r) => r.kind === 'start' && r.card === 'k2')).toBe(true);
  });

  it('raw: повторный прогон идемпотентен и ничего не переносит', () => {
    const first = planMetricsRawRotation(RAW, { keep: 4 });
    const second = planMetricsRawRotation(first.live, { keep: 4 });
    expect(second.changed).toBe(false);
    expect(second.live).toBe(first.live);
    expect(second.archive).toBe('');
  });

  it('improvement: режет старые большие ретро целыми блоками, реестр и шапка остаются (#23)', () => {
    const plan = planImprovementRotation(IMPROVEMENT, { keep: 5, date: '2026-12-17', archiveRel: 'tasks/archive/2026-12/improvement-cycle-rotated-100-110.md' });
    expect(plan.changed).toBe(true);
    expect(plan.moved).toEqual({ count: 2, first: 100, last: 110 });
    expect(plan.archive).toContain('### Большое ретро после итерации 100');
    expect(plan.archive).toContain('- Наблюдение по H1 (итерация 101): x');
    expect(plan.archive).toContain('### Большое ретро после итерации 110');
    expect(plan.archive).not.toContain('после итерации 120');
    expect(plan.live).toContain('# Цикл улучшений');
    expect(plan.live).toContain('## Реестр гипотез');
    expect(plan.live).toContain('| H1 | 10.12 | база');
    expect(plan.live).toContain('- Ротация 14.12.2026: старые ретро в архиве.');
    expect(plan.live).toContain('Ротация 2026-12-17: большие ретро 100–110');
    expect(plan.live).not.toContain('после итерации 110');
    expect(plan.live).not.toContain('итерация 101');
    expect(plan.live).toContain('### Большое ретро после итерации 120');
    expect(plan.lastBefore).toBe(120);
    expect(plan.lastAfter).toBe(120);
  });

  it('improvement: окно keep в итерациях - записи внутри окна не двигаются', () => {
    const plan = planImprovementRotation(IMPROVEMENT, { keep: 60 });
    expect(plan.changed).toBe(false);
    expect(plan.live).toBe(IMPROVEMENT);
  });

  it('rotationFor: metrics-raw.jsonl и improvement-cycle.md поддержаны', () => {
    expect(rotationFor('tasks/metrics-raw.jsonl').kind).toBe('raw');
    expect(rotationFor('tasks/improvement-cycle.md').kind).toBe('improvement');
  });

  it('rotationFor: поддерживает только журналы, не режет файлы наугад', () => {
    expect(rotationFor('tasks/retro-log.md').kind).toBe('retro');
    expect(rotationFor('tasks/metrics-log.md').kind).toBe('metrics');
    expect(rotationFor('tasks/residual-debts.md')).toBeNull();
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

  it('improvement: dry-run не пишет, --apply создаёт архив и укорачивает живой файл (#23)', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rotate-improvement-'));
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    copyScriptsFixture(dir, ['rotate-journal.mjs', 'process-budget.mjs']);
    fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), IMPROVEMENT, 'utf8');
    const run = (args) => execFileSync('node', ['scripts/rotate-journal.mjs', '--file', 'tasks/improvement-cycle.md', ...args], { cwd: dir, encoding: 'utf8' });
    const archivesOf = () => {
      const root = path.join(dir, 'tasks', 'archive');
      return fs.existsSync(root) ? fs.readdirSync(root, { recursive: true }).map(String).filter((f) => f.endsWith('.md')) : [];
    };

    const dry = run(['--keep', '5']);
    expect(dry).toMatch(/план ротации/);
    expect(dry).toMatch(/итераций \(100–110\)/);
    expect(fs.readFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), 'utf8')).toBe(IMPROVEMENT);
    expect(archivesOf()).toHaveLength(0);

    const applied = run(['--keep', '5', '--apply']);
    expect(applied).toMatch(/✓ ротация/);
    const live = fs.readFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), 'utf8');
    expect(live).not.toContain('после итерации 110');
    expect(live).toContain('после итерации 120');
    expect(live).toContain('## Реестр гипотез');
    expect(archivesOf()).toHaveLength(1);
    const archiveText = fs.readFileSync(path.join(dir, 'tasks', 'archive', archivesOf()[0]), 'utf8');
    expect(archiveText).toContain('после итерации 100');
    expect(archiveText).toContain('после итерации 110');
    expect(archiveText).not.toContain('после итерации 120');

    const again = run(['--keep', '5']);
    expect(again).toMatch(/ротация не нужна/);
  });

  it('metrics-raw: --apply создаёт JSONL-архив, dry-run не пишет, повтор идемпотентен', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rotate-raw-'));
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    copyScriptsFixture(dir, ['rotate-journal.mjs', 'process-budget.mjs']);
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), RAW, 'utf8');
    const run = (args) => execFileSync('node', ['scripts/rotate-journal.mjs', '--file', 'tasks/metrics-raw.jsonl', ...args], { cwd: dir, encoding: 'utf8' });
    const archivesOf = () => {
      const root = path.join(dir, 'tasks', 'archive');
      return fs.existsSync(root) ? fs.readdirSync(root, { recursive: true }).map(String).filter((f) => f.endsWith('.jsonl')) : [];
    };

    const dry = run(['--keep', '4']);
    expect(dry).toMatch(/план ротации/);
    expect(fs.readFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), 'utf8')).toBe(RAW);
    expect(archivesOf()).toHaveLength(0);

    const applied = run(['--keep', '4', '--apply']);
    expect(applied).toMatch(/✓ ротация/);
    const live = fs.readFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), 'utf8');
    expect(live).toContain('"card":"k2"');
    expect(live).not.toContain('"card":"k1"');
    expect(archivesOf()).toHaveLength(1);
    const archiveText = fs.readFileSync(path.join(dir, 'tasks', 'archive', archivesOf()[0]), 'utf8');
    expect(archiveText).toContain('"card":"k1"');
    expect(archiveText).not.toContain('"card":"k2"');
    for (const line of [...live.trim().split('\n'), ...archiveText.trim().split('\n')]) expect(() => JSON.parse(line)).not.toThrow();

    const again = run(['--keep', '4']);
    expect(again).toMatch(/ротация не нужна/);
    run(['--keep', '4', '--apply']);
    expect(archivesOf()).toHaveLength(1);
  });
});
