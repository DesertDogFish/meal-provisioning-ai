// Тесты scripts/metric.mjs и scripts/agent-timer.mjs: журналы метрик и замеры агентов.
// Это append-only история, по которой считаются все выводы о процессе. Ошибка здесь тихо
// портит статистику (например, «~» и «нет» не должны становиться нулями).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyScriptsFixture } from './lib/test-fixtures.mjs';
import { openStore } from '../dsh-orchestrator/lib/store/index.mjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openScriptsFixture } from './lib/test-fixtures.mjs';

const fixture = openScriptsFixture({ id: import.meta.url, files: ['metric.mjs', 'agent-timer.mjs', 'blocked-reasons.mjs', 'mode-guard.mjs', 'process-budget.mjs'] });
let dir = null;

const COMPLETE = ['--files', '2', '--lines', '12', '--model', 'm/x', '--kind', 'tech'];

/** k5891: замер в store - обязательные поля метрики считаются из него, не из флагов. */
function seedMeasured(target, { card = 'k1', gates = 2, tCode = 10, tReview = 5, rounds = 1 } = {}) {
  const store = openStore({ file: path.join(target, '.dsh', 'orchestrator.db') });
  try {
    store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
    store.cards.create({ id: card, columnId: 'todo', title: card });
    store.measurements.add({
      cardId: card, agent: 'coder-1t', model: 'm/x', startTs: '2026-12-19T10:00:00.000Z',
      finishTs: new Date(Date.parse('2026-12-19T10:00:00.000Z') + tCode * 60000).toISOString(),
      estimateMin: tCode, complexity: 2, rounds,
      stages: Array.from({ length: gates }, () => ({ name: 'gates', sec: 60 })), stagesSource: 'hooks',
    });
    if (tReview > 0) {
      store.measurements.add({
        cardId: card, agent: 'review-1t', model: 'm/x', startTs: '2026-12-19T10:20:00.000Z',
        finishTs: new Date(Date.parse('2026-12-19T10:20:00.000Z') + tReview * 60000).toISOString(),
        stages: [], stagesSource: 'agent',
      });
    }
  } finally {
    store.close();
  }
}

function makeProject() {
  dir = fixture.reset('metrics-timer').dir;
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  return dir;
}

function run(script, args) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', [`scripts/${script}`, ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

const metricsText = () => fs.readFileSync(path.join(dir, 'tasks', 'metrics-log.md'), 'utf8');
const rawLines = () =>
  fs.readFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

describe('metric.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && dir !== fixture.dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('дописывает одну строку с карточкой и числами', () => {
    makeProject();
    const r = run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--tree', '20', '--outcome', 'PASS']);
    expect(r.code).toBe(0);
    const t = metricsText();
    expect(t).toMatch(/k1/);
    expect(t).toMatch(/12/);
    expect(t).toMatch(/PASS/);
  });

  it('append-only: две записи не затирают друг друга', () => {
    makeProject();
    run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--outcome', 'PASS']);
    run('metric.mjs', ['--card', 'k2', ...COMPLETE, '--outcome', 'PASS']);
    const t = metricsText();
    expect((t.match(/k1/g) || []).length).toBeGreaterThan(0);
    expect((t.match(/k2/g) || []).length).toBeGreaterThan(0);
  });

  it('этапы из metrics-raw.jsonl попадают в строку метрики (по агенту и карточке)', () => {
    makeProject();
    const raw = [
      { kind: 'start', ts: '2026-12-12T10:00:00.000Z', card: 'k1', role: 'coder', agent: 'a' },
      { kind: 'stage', ts: '2026-12-12T10:05:00.000Z', agent: 'a', name: 'study', sec: 120 },
      { kind: 'stage', ts: '2026-12-12T10:20:00.000Z', agent: 'a', name: 'implement', sec: 600 },
      { kind: 'start', ts: '2026-12-12T11:00:00.000Z', card: 'k2', role: 'coder', agent: 'a' },
      { kind: 'stage', ts: '2026-12-12T11:10:00.000Z', agent: 'a', name: 'tests', sec: 300 },
    ];
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), raw.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
    run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--outcome', 'PASS']);
    const t = metricsText();
    expect(t).toContain('[этапы: study 2 · implement 10 · итого 12]');
    expect(t).not.toContain('tests 5');
  });

  it('blocked-этапы попадают в строку метрики по категориям и с долей', () => {
    makeProject();
    const raw = [
      { kind: 'start', ts: '2026-12-12T10:00:00.000Z', card: 'k1', role: 'coder', agent: 'a' },
      { kind: 'stage', ts: '2026-12-12T10:05:00.000Z', agent: 'a', name: 'implement', sec: 300 },
      { kind: 'stage', ts: '2026-12-12T10:10:00.000Z', agent: 'a', name: 'blocked', reason: 'docker', sec: 300 },
      { kind: 'stage', ts: '2026-12-12T10:15:00.000Z', agent: 'a', name: 'blocked', reason: 'lock', sec: 120 },
    ];
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), raw.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
    run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--outcome', 'PASS']);
    expect(metricsText()).toContain('[блокеры: всего 7 мин из 12 (58%) · docker 5 · lock 2]');
  });

  it('blocked без причины читается как «не указана», а не теряется', () => {
    makeProject();
    const raw = [
      { kind: 'start', ts: '2026-12-12T10:00:00.000Z', card: 'k1', role: 'coder', agent: 'a' },
      { kind: 'stage', ts: '2026-12-12T10:05:00.000Z', agent: 'a', name: 'implement', sec: 180 },
      { kind: 'stage', ts: '2026-12-12T10:10:00.000Z', agent: 'a', name: 'blocked', sec: 180 },
    ];
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), raw.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
    run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--outcome', 'PASS']);
    expect(metricsText()).toContain('[блокеры: всего 3 мин из 6 (50%) · не указана 3]');
  });

  it('без blocked маркера блокеров нет (старые строки совместимы)', () => {
    makeProject();
    const raw = [
      { kind: 'start', ts: '2026-12-12T10:00:00.000Z', card: 'k1', role: 'coder', agent: 'a' },
      { kind: 'stage', ts: '2026-12-12T10:05:00.000Z', agent: 'a', name: 'implement', sec: 300 },
    ];
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), raw.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
    run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--outcome', 'PASS']);
    expect(metricsText().trim().split('\n').at(-1)).not.toContain('[блокеры:');
  });

  it('--stages-na пишет явное «не применимо», если замеров не было', () => {
    makeProject();
    run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--outcome', 'PASS', '--stages-na', 'замеров не было']);
    expect(metricsText()).toContain('[этапы: не применимо]');
  });

  it('без замеров и без --stages-na маркера этапов нет (guard это ловит)', () => {
    makeProject();
    run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--outcome', 'PASS']);
    expect(metricsText()).not.toContain('[этапы:');
  });

  it('ручной --t-code отклоняется: exit 4, журнал не создан', () => {
    makeProject();
    const r = run('metric.mjs', ['--card', 'k1', '--t-code', '10']);
    expect(r.code).toBe(4);
    expect(r.out).toMatch(/ручной ввод t-code запрещён/);
    expect(fs.existsSync(path.join(dir, 'tasks', 'metrics-log.md'))).toBe(false);
  });

  it('неполная строка без files/lines/model/kind: exit 4, журнал не создан', () => {
    makeProject();
    seedMeasured(dir);
    const r = run('metric.mjs', ['--card', 'k1']);
    expect(r.code).toBe(4);
    expect(r.out).toMatch(/МЕТРИКА НЕПОЛНАЯ/);
    expect(r.out).toMatch(/files/);
    expect(fs.existsSync(path.join(dir, 'tasks', 'metrics-log.md'))).toBe(false);
  });

  it('--na пишет причину вместо значения', () => {
    makeProject();
    const r = run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--na', 't-review: ревью не было']);
    expect(r.code).toBe(0);
    expect(metricsText()).toContain('| нет данных: ревью не было |');
  });

  it('--review-na: сокращение для причины t-review', () => {
    makeProject();
    const r = run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--review-na', 'вердикта не было']);
    expect(r.code).toBe(0);
    expect(metricsText()).toContain('нет данных: вердикта не было');
  });

  it('--na без причины - exit 4', () => {
    makeProject();
    const r = run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--na', 't-review:']);
    expect(r.code).toBe(4);
    expect(fs.existsSync(path.join(dir, 'tasks', 'metrics-log.md'))).toBe(false);
  });

  it('--na неизвестного поля - exit 4', () => {
    makeProject();
    const r = run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--na', 'trip: x']);
    expect(r.code).toBe(4);
    expect(r.out).toMatch(/неизвестное поле/);
  });

  it('ручной --t-review отклоняется даже с --review-na: exit 4', () => {
    makeProject();
    const r = run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--review-na', 'и значение есть', '--t-review', '5']);
    expect(r.code).toBe(4);
    expect(r.out).toMatch(/ручной ввод t-review запрещён/);
  });

  it('--stages-na без причины - exit 4', () => {
    makeProject();
    const r = run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--stages-na']);
    expect(r.code).toBe(4);
    expect(r.out).toMatch(/--stages-na требует причину/);
    expect(fs.existsSync(path.join(dir, 'tasks', 'metrics-log.md'))).toBe(false);
  });

  it('--stages-na с причиной: дословный маркер для guard + причина рядом', () => {
    makeProject();
    run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--stages-na', 'таймер не запускался']);
    const line = metricsText().trim().split('\n').at(-1);
    expect(line).toContain('[этапы: не применимо]');
    expect(line).toContain('[этапы не сняты: таймер не запускался]');
  });

  it('флейки по умолчанию — явный «0 из N», а не голое 0', () => {
    makeProject();
    seedMeasured(dir, { gates: 2 });
    run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--outcome', 'PASS']);
    const cells = metricsText().trim().split('\n').at(-1).split('|').map((c) => c.trim());
    expect(cells[7]).toBe('0 из 2');
  });

  it('явное --flakes 0 нормализуется в «0 из N», голое положительное остаётся карантином', () => {
    makeProject();
    seedMeasured(dir, { gates: 2 });
    run('metric.mjs', ['--card', 'k1', ...COMPLETE, '--flakes', '0', '--outcome', 'PASS']);
    let cells = metricsText().trim().split('\n').at(-1).split('|').map((c) => c.trim());
    expect(cells[7]).toBe('0 из 2');
    run('metric.mjs', ['--card', 'k2', ...COMPLETE, '--flakes', '3', '--outcome', 'PASS']);
    cells = metricsText().trim().split('\n').at(-1).split('|').map((c) => c.trim());
    expect(cells[7]).toBe('3');
  });
});

describe('agent-timer.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && dir !== fixture.dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('start пишет запись с моделью и брифом', () => {
    makeProject();
    const r = run('agent-timer.mjs', ['start', '--card', 'k1', '--agent', 'coder-x', '--model', 'm/x', '--brief', 'b.md', '--estimate', '20', '--complexity', '2']);
    expect(r.code).toBe(0);
    const start = rawLines().find((l) => l.kind === 'start' && l.agent === 'coder-x');
    expect(start).toBeTruthy();
    expect(start.model).toBe('m/x');
    expect(start.brief).toBe('b.md');
    expect(start.estimate_min).toBe(20);
  });

  it('stage добавляет этап с секундами', () => {
    makeProject();
    run('agent-timer.mjs', ['start', '--card', 'k1', '--agent', 'coder-x', '--model', 'm', '--brief', 'b.md', '--estimate', '20', '--complexity', '2']);
    run('agent-timer.mjs', ['stage', '--agent', 'coder-x', '--name', 'implement', '--sec', '120']);
    const stage = rawLines().find((l) => l.kind === 'stage');
    expect(stage).toBeTruthy();
    expect(stage.name).toBe('implement');
    expect(stage.sec).toBe(120);
    expect(stage.reason).toBeUndefined();
  });

  it('stage blocked без --reason не пишется (exit 2)', () => {
    makeProject();
    const r = run('agent-timer.mjs', ['stage', '--agent', 'coder-x', '--name', 'blocked', '--sec', '300']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/--reason/);
    expect(fs.existsSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'))).toBe(false);
  });

  it('stage blocked с неизвестной категорией не пишется (exit 2)', () => {
    makeProject();
    const r = run('agent-timer.mjs', ['stage', '--agent', 'coder-x', '--name', 'blocked', '--reason', 'coffee', '--sec', '300']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/неизвестная причина/);
    expect(fs.existsSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'))).toBe(false);
  });

  it('stage blocked пишет категорию, минуты и что именно', () => {
    makeProject();
    const r = run('agent-timer.mjs', ['stage', '--agent', 'coder-x', '--name', 'blocked', '--reason', 'docker', '--sec', '300', '--note', 'pg не поднялся']);
    expect(r.code).toBe(0);
    const stage = rawLines().find((l) => l.kind === 'stage');
    expect(stage.name).toBe('blocked');
    expect(stage.reason).toBe('docker');
    expect(stage.sec).toBe(300);
    expect(stage.note).toBe('pg не поднялся');
  });

  it('--reason на обычном этапе отклоняется (не выдаёт работу за простой)', () => {
    makeProject();
    const r = run('agent-timer.mjs', ['stage', '--agent', 'coder-x', '--name', 'implement', '--reason', 'docker', '--sec', '60']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/только для этапа blocked/);
  });

  it('finish закрывает замер (start больше не открыт)', () => {
    makeProject();
    run('agent-timer.mjs', ['start', '--card', 'k1', '--agent', 'coder-x', '--model', 'm', '--brief', 'b.md', '--estimate', '20', '--complexity', '2']);
    run('agent-timer.mjs', ['finish', '--agent', 'coder-x', '--outcome', 'PASS']);
    const kinds = rawLines().map((l) => l.kind);
    expect(kinds).toContain('finish');
  });

  it('diagnose не падает при отсутствии активных замеров', () => {
    makeProject();
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), '', 'utf8');
    const r = run('agent-timer.mjs', ['diagnose']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/активных замеров нет|нечего/);
  });

  it('diagnose показывает простой по состаренному старту', () => {
    makeProject();
    const old = new Date(Date.now() - 40 * 60_000).toISOString();
    fs.writeFileSync(
      path.join(dir, 'tasks', 'metrics-raw.jsonl'),
      JSON.stringify({ kind: 'start', ts: old, card: 'k1', role: 'coder', agent: 'coder-x', model: 'm', brief: 'b.md', estimate_min: 20 }) + '\n',
      'utf8',
    );
    const r = run('agent-timer.mjs', ['diagnose', '--agent', 'coder-x']);
    expect(r.out).toMatch(/без движения 40 мин|превышен порог/);
  });
});
