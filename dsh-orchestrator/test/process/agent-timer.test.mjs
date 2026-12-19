import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyScriptsFixture, scriptsProjectFixture } from '../../testlib/fixtures.mjs';
import { seedBoardStore } from '../../testlib/seed-board-store.mjs';
import { openStore } from '../../lib/store/index.mjs';
import { calibrationRecordsFromStore } from '../../lib/estimate.mjs';
import { afterEach, describe, it } from 'node:test';
import { expect } from '../../testlib/expect.mjs';

let dir = null;
const fixture = scriptsProjectFixture({ id: import.meta.url, files: ['agent-timer.mjs', 'blocked-reasons.mjs', 'mode-guard.mjs', 'process-budget.mjs'] });

function makeProject() {
  dir = fixture.reset('timer').dir;
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  return dir;
}
function run(args) {
  return execFileSync('node', ['scripts/agent-timer.mjs', ...args], { cwd: dir, encoding: 'utf8' });
}
const records = () => fs.readFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map((l) => JSON.parse(l));

afterEach(() => {
  // k5922: основной каталог переиспользуется; временный base worktree-теста убираем.
  if (dir && !dir.startsWith(fixture.dir)) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  dir = null;
});

describe('agent-timer: branch/worktree ревьюемого (k2089)', () => {
  it('start сохраняет ветку и worktree, finish переносит их в замер', () => {
    makeProject();
    run(['start', '--card', 'k1', '--agent', 'rev-1', '--role', 'reviewer', '--branch', 'feat/x', '--worktree', '../wt-x', '--complexity', '2']);
    run(['finish', '--agent', 'rev-1', '--outcome', 'PASS']);
    // finish теперь дописывает stage-записи (#12): ищем по kind, а не по порядку.
    const start = records().find((r) => r.kind === 'start');
    const finish = records().find((r) => r.kind === 'finish');
    expect(start).toMatchObject({ kind: 'start', branch: 'feat/x', worktree: '../wt-x' });
    expect(finish).toMatchObject({ kind: 'finish', branch: 'feat/x', worktree: '../wt-x' });
  });

  it('без флагов - пустые строки, а не undefined', () => {
    makeProject();
    run(['start', '--card', 'k1', '--agent', 'coder-1', '--complexity', '2']);
    expect(records()[0]).toMatchObject({ branch: '', worktree: '' });
  });
});

describe('reviewer-readonly: имя review* стартует только ревьюером', () => {
  it('review-1 без --role reviewer - отказ', () => {
    makeProject();
    const res = spawnSync('node', ['scripts/agent-timer.mjs', 'start', '--card', 'k1', '--agent', 'review-1', '--complexity', '2'], { cwd: dir, encoding: 'utf8' });
    expect(res.status).toBe(2);
    expect(res.stderr).toMatch(/не кодит/);
  });

  it('review-1 с --role reviewer - старт с ролью reviewer', () => {
    makeProject();
    run(['start', '--card', 'k1', '--agent', 'review-1', '--role', 'reviewer', '--complexity', '2']);
    expect(records()[0]).toMatchObject({ kind: 'start', role: 'reviewer', agent: 'review-1' });
  });
});

describe('agent-timer: калибровка оценок по факту (k2503)', () => {
  // k5887: источник калибровки - store.measurements; журнал только рендер.
  const seed = (records) => {
    const file = path.join(dir, '.dsh', 'orchestrator.db');
    for (const suffix of ['', '-wal', '-shm']) fs.rmSync(file + suffix, { force: true });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const store = openStore({ file });
    try {
      store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
      records.forEach((r, index) => {
        if (r.card && !store.cards.get(r.card)) store.cards.create({ id: r.card, columnId: 'todo', title: r.card });
        if (!r.card) return;
        const start = new Date(Date.UTC(2026, 11, 18, 8, index * 2)).toISOString();
        const finish = new Date(Date.parse(start) + r.total_min * 60000).toISOString();
        store.measurements.add({
          cardId: r.card, agent: r.agent, model: r.model ?? null, complexity: r.complexity,
          estimateMin: r.estimate_min, startTs: start, finishTs: finish,
        });
      });
    } finally {
      store.close();
    }
  };
  const HISTORY = [
    { kind: 'finish', card: 'k1', agent: 'a1', complexity: 4, estimate_min: 90, total_min: 18 },
    { kind: 'finish', card: 'k2', agent: 'a1', complexity: 4, estimate_min: 90, total_min: 20 },
    { kind: 'finish', card: 'k3', agent: 'a1', complexity: 4, estimate_min: 90, total_min: 22 },
    { kind: 'finish', card: 'k4', agent: 'a1', complexity: 4, estimate_min: 90, total_min: 24 },
    { kind: 'finish', card: 'k5', agent: 'a1', complexity: 4, estimate_min: 90, total_min: 26 },
  ];

  it('estimate без --min считает минуты из калибровки (P50/P80/интервал) и печатает поля карточки', () => {
    makeProject();
    seed(HISTORY);
    // тип карточки - часть группы калибровки: без него прогноз честно спускается на уровень ниже
    const out = run(['estimate', '--agent', 'coder-1', '--complexity', '4', '--kind', 'feat']);
    expect(out).toContain('из факта: C4 · P50 22 мин · P80 24 · [19;25]');
    expect(out).toContain('доверие: группа · n=5');
    expect(out).toContain('в карточку (card_change): complexity=4, estimateMinutes=22');
    expect(records().find((r) => r.kind === 'estimate')).toMatchObject({ min: 22, complexity: 4 });
  });

  it('k5924: окно 0 в store - калибровка по всей истории, а не последние 10 пар', () => {
    makeProject();
    fs.mkdirSync(path.join(dir, '.dsh'), { recursive: true });
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
      // 20 старых пар C2 × 10 мин (unit 5) и 10 новых C2 × 100 мин (unit 50).
      for (let i = 0; i < 20; i += 1) {
        store.cards.create({ id: 'old' + i, columnId: 'todo', title: 'old' + i });
        const start = Date.UTC(2026, 0, 1, 0, i * 20, 0);
        store.measurements.add({
          cardId: 'old' + i, agent: 'coder-2', model: 'm-a', complexity: 2, estimateMin: 6,
          startTs: new Date(start).toISOString(), finishTs: new Date(start + 10 * 60000).toISOString(),
        });
      }
      for (let i = 0; i < 10; i += 1) {
        store.cards.create({ id: 'new' + i, columnId: 'todo', title: 'new' + i });
        const start = Date.UTC(2026, 0, 2, 0, i * 5, 0);
        store.measurements.add({
          cardId: 'new' + i, agent: 'coder-2', model: 'm-a', complexity: 2, estimateMin: 6,
          startTs: new Date(start).toISOString(), finishTs: new Date(start + 100 * 60000).toISOString(),
        });
      }
      store.settings.set('experiments.calibrationWindow', 10);
    } finally {
      store.close();
    }
    expect(run(['estimate', '--agent', 'coder-1', '--complexity', '2'])).toContain('из факта: C2 · P50 100 мин');

    const all = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      all.settings.set('experiments.calibrationWindow', 0);
    } finally {
      all.close();
    }
    expect(run(['estimate', '--agent', 'coder-1', '--complexity', '2'])).toContain('из факта: C2 · P50 10 мин');
  });

  it('estimate с ручной оценкой показывает расхождение с калибровкой', () => {
    makeProject();
    seed(HISTORY);
    const out = run(['estimate', '--agent', 'coder-1', '--complexity', '4', '--min', '90']);
    expect(out).toContain('калибровка: C4 · P50 22 мин');
    expect(out).toContain('ручная оценка выше на 68 мин');
    expect(records().find((r) => r.kind === 'estimate')).toMatchObject({ min: 90, complexity: 4 });
  });

  it('estimate без истории и без --min - ошибка, а не константа 3.7', () => {
    makeProject();
    const res = spawnSync('node', ['scripts/agent-timer.mjs', 'estimate', '--agent', 'coder-1', '--complexity', '4'], { cwd: dir, encoding: 'utf8' });
    expect(res.status).toBe(2);
    expect(res.stderr).toContain('нет истории для C4');
    expect(fs.existsSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'))).toBe(false);
  });

  it('report: по каждой итерации ошибка в минутах и %, калибровка коэффициентов', () => {
    makeProject();
    seed(HISTORY);
    // отчёт - человеческий вид журнала (экспорт): строки рендера лежат рядом со store
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), HISTORY.map((r) => JSON.stringify({
      kind: 'finish', card: r.card, agent: r.agent, role: 'coder', complexity: r.complexity,
      estimate_min: r.estimate_min, total_min: r.total_min, ts: new Date().toISOString(),
    })).join('\n') + '\n');
    const out = run(['report', '--last', '20']);
    expect(out).toContain('оценка: n=5');
    expect(out).toContain('медиана |ошибки|');
    expect(out).toContain('в пределах ±30% 0/5 (0%)');
    expect(out).toContain('карточка   C   оценка');
    expect(out).toContain('k1');
    expect(out).toContain('-72');
    expect(out).toContain('-400%');
    expect(out).toContain('калибровка (окно 5 пар с C');
    expect(out).toContain('C4: 5.5 мин/ед · n=5');
    expect(out).toContain('константа 3.7 не используется');
  });

  it('finish пишет error_pct и within30, start хранит сложность', () => {
    makeProject();
    run(['start', '--card', 'k1', '--agent', 'c1', '--estimate', '20', '--complexity', '3']);
    run(['finish', '--agent', 'c1', '--outcome', 'PASS']);
    const start = records().find((r) => r.kind === 'start');
    const finish = records().find((r) => r.kind === 'finish');
    expect(start).toMatchObject({ complexity: 3, estimate_min: 20 });
    expect(finish).toMatchObject({ estimate_min: 20, complexity: 3, within30: false });
    expect(typeof finish.error_pct).toBe('number');
  });

  it('start без --complexity и без оценки в полях - ошибка, а не C ~', () => {
    makeProject();
    const res = spawnSync('node', ['scripts/agent-timer.mjs', 'start', '--card', 'k1', '--agent', 'c1'], { cwd: dir, encoding: 'utf8' });
    expect(res.status).toBe(2);
    expect(res.stderr).toContain('--complexity');
  });

  it('finish не берёт complexity из последнего estimate агента чужой карточки', () => {
    makeProject();
    run(['estimate', '--agent', 'c1', '--card', 'k2', '--min', '20', '--complexity', '5']);
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'),
      JSON.stringify({ kind: 'start', ts: new Date().toISOString(), card: 'k3', role: 'coder', agent: 'c1', model: '', brief: '', estimate_min: 10, complexity: null }) + '\n' +
      JSON.stringify({ kind: 'estimate', ts: new Date().toISOString(), agent: 'c1', card: 'k2', min: 20, complexity: 5 }) + '\n', 'utf8');
    run(['finish', '--agent', 'c1', '--outcome', 'PASS']);
    const finish = records().filter((r) => r.kind === 'finish').at(-1);
    expect(finish.card).toBe('k3');
    expect(finish.complexity).toBeNull();
  });
});

describe('agent-timer: stage по таймстемпам (#19, k4645)', () => {
  const isoAgo = (min) => new Date(Date.now() - min * 60000).toISOString();
  const writeJournal = (all) => fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), all.map((r) => JSON.stringify(r)).join('\n') + '\n');

  it('--start пишет маркер, завершение считает секунды по таймстемпам и игнорирует --sec', () => {
    makeProject();
    run(['start', '--card', 'k1', '--agent', 'c1', '--complexity', '2']);
    run(['stage', '--agent', 'c1', '--name', 'implement', '--start']);
    const marker = records().find((r) => r.kind === 'stage-start');
    expect(marker).toMatchObject({ agent: 'c1', name: 'implement' });
    const all = records();
    for (const r of all) if (r.kind === 'stage-start') r.ts = isoAgo(2);
    writeJournal(all);
    const out = run(['stage', '--agent', 'c1', '--name', 'implement', '--sec', '5']);
    expect(out).toContain('--sec 5 игнорирован');
    const done = records().find((r) => r.kind === 'stage');
    expect(done.start_ts).toBe(all.find((r) => r.kind === 'stage-start').ts);
    expect(done.sec).toBeGreaterThanOrEqual(119);
    expect(done.sec).toBeLessThanOrEqual(121);
  });

  it('finish считает stage_min из таймстемпов, старые записи без start_ts - из sec', () => {
    makeProject();
    writeJournal([
      { kind: 'start', ts: isoAgo(10), card: 'k1', agent: 'c1', role: 'coder', complexity: 2, estimate_min: 10, model: 'm/1' },
      { kind: 'stage-start', ts: isoAgo(5), agent: 'c1', name: 'implement' },
      { kind: 'stage', ts: isoAgo(6), agent: 'c1', name: 'study', sec: 90 },
    ]);
    run(['stage', '--agent', 'c1', '--name', 'implement']);
    run(['finish', '--agent', 'c1', '--outcome', 'PASS']);
    const finish = records().find((r) => r.kind === 'finish');
    expect(finish.stage_min.implement).toBeGreaterThanOrEqual(4.9);
    expect(finish.stage_min.implement).toBeLessThanOrEqual(5.1);
    expect(finish.stage_min.study).toBe(1.5);
  });
});

describe('agent-timer: C и минуты из карточки, идемпотентный finish (k3530)', () => {
  const board = (card) => seedBoardStore({
    storeFile: path.join(dir, '.dsh', 'orchestrator.db'),
    board: { cards: [{ id: 'k1', ...card }] },
  });

  it('start берёт C и минуты из полей карточки, если флагов нет', () => {
    makeProject();
    board({ complexity: 4, estimateMinutes: 20 });
    run(['start', '--card', 'k1', '--agent', 'c1']);
    expect(records()[0]).toMatchObject({ complexity: 4, estimate_min: 20 });
  });

  it('--complexity побеждает поля; мусор в --complexity - ошибка, а не C7', () => {
    makeProject();
    board({ complexity: 4, estimateMinutes: 20 });
    run(['start', '--card', 'k1', '--agent', 'c1', '--complexity', '2']);
    expect(records()[0]).toMatchObject({ complexity: 2, estimate_min: 20 });
    const bad = spawnSync('node', ['scripts/agent-timer.mjs', 'start', '--card', 'k1', '--agent', 'c2', '--complexity', '7'], { cwd: dir, encoding: 'utf8' });
    expect(bad.status).toBe(2);
    expect(bad.stderr).toContain('--complexity: нужно целое 1-5');
  });

  it('estimate --card берёт C и минуты из полей и пишет их в замер', () => {
    makeProject();
    board({ complexity: 2, estimateMinutes: 8 });
    run(['estimate', '--card', 'k1', '--agent', 'c1']);
    expect(records().find((r) => r.kind === 'estimate')).toMatchObject({ card: 'k1', complexity: 2, min: 8 });
  });

  it('estimate без C - отказ: без сложности калибровать нечего', () => {
    makeProject();
    const res = spawnSync('node', ['scripts/agent-timer.mjs', 'estimate', '--agent', 'c1', '--min', '20'], { cwd: dir, encoding: 'utf8' });
    expect(res.status).toBe(2);
    expect(res.stderr).toContain('нужна сложность');
  });

  it('finish пишет C старта, а повторный finish не добавляет запись', () => {
    makeProject();
    run(['start', '--card', 'k1', '--agent', 'c1', '--estimate', '20', '--complexity', '3']);
    run(['finish', '--agent', 'c1', '--outcome', 'PASS']);
    const again = run(['finish', '--agent', 'c1', '--outcome', 'PASS']);
    const finishes = records().filter((r) => r.kind === 'finish');
    expect(finishes).toHaveLength(1);
    expect(finishes[0]).toMatchObject({ complexity: 3, estimate_min: 20, start_ts: records()[0].ts });
    expect(again).toContain('уже закрыт');
  });

  it('секунды этапа: отрицательные, нулевые и больше 24 ч - отказ без записи (#22)', () => {
    makeProject();
    const stage = (sec) => spawnSync('node', ['scripts/agent-timer.mjs', 'stage', '--agent', 'c1', '--name', 'study', '--sec', String(sec)], { cwd: dir, encoding: 'utf8' });
    const journal = path.join(dir, 'tasks', 'metrics-raw.jsonl');

    const negative = stage(-10320);
    expect(negative.status).toBe(2);
    expect(negative.stderr).toMatch(/sec должен быть положительным числом/);
    expect(negative.stderr).toMatch(/\[DateTimeOffset\]::Parse\(\.\.\.\)\.ToUnixTimeSeconds\(\)/);
    expect(fs.existsSync(journal)).toBe(false);

    expect(stage(0).status).toBe(2);
    expect(stage(90000).stderr).toMatch(/24 ч/);
    expect(fs.existsSync(journal)).toBe(false);

    run(['stage', '--agent', 'c1', '--name', 'study', '--sec', '90']);
    expect(records()[0]).toMatchObject({ kind: 'stage', name: 'study', sec: 90 });
  });

  it('finish переносит доп признаки: тип, этапы, простой, попытки, перезапуск', () => {
    makeProject();
    run(['start', '--card', 'k1', '--agent', 'c1', '--estimate', '20', '--complexity', '3', '--kind', 'bug']);
    run(['stage', '--agent', 'c1', '--name', 'implement', '--sec', '120']);
    run(['stage', '--agent', 'c1', '--name', 'blocked', '--reason', 'env', '--sec', '60']);
    run(['finish', '--agent', 'c1', '--outcome', 'PASS']);
    const first = records().find((r) => r.kind === 'finish');
    expect(first).toMatchObject({ task_kind: 'bug', attempts: 1, restart: false, blocked_min: 1, stage_count: 2 });
    expect(first.stages).toEqual(['implement', 'blocked']);
    run(['start', '--card', 'k1', '--agent', 'c1', '--estimate', '20', '--complexity', '3']);
    run(['finish', '--agent', 'c1', '--outcome', 'PASS']);
    const second = records().filter((r) => r.kind === 'finish')[1];
    expect(second).toMatchObject({ attempts: 2, restart: true });
  });
});

describe('agent-timer: доска из store, а не из архивного JSON (worktree)', () => {
  it('старт и финиш в worktree без .dsh-kanban.json: C и минуты из store главного checkout', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'timer-wt-'));
    dir = base;
    const main = path.join(base, 'main');
    const wt = path.join(base, 'wt');
    fs.mkdirSync(path.join(main, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(main, 'tasks'), { recursive: true });
    copyScriptsFixture(main, ['agent-timer.mjs', 'blocked-reasons.mjs', 'mode-guard.mjs', 'process-budget.mjs']);
    const git = (...args) => execFileSync('git', args, { cwd: main, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    git('init', '-q');
    git('config', 'user.email', 't@t');
    git('config', 'user.name', 't');
    git('add', '-A');
    git('commit', '-q', '-m', 'init');
    git('worktree', 'add', '-q', wt, '-b', 'wt-test');
    seedBoardStore({ storeFile: path.join(main, '.dsh', 'orchestrator.db'), board: { cards: [{ id: 'k1', complexity: 4, estimateMinutes: 20 }] } });
    expect(fs.existsSync(path.join(main, '.dsh-kanban.json'))).toBe(false);
    expect(fs.existsSync(path.join(wt, '.dsh-kanban.json'))).toBe(false);
    const runIn = (args) => execFileSync('node', ['scripts/agent-timer.mjs', ...args], { cwd: wt, encoding: 'utf8' });
    runIn(['start', '--card', 'k1', '--agent', 'c1']);
    runIn(['finish', '--agent', 'c1', '--outcome', 'PASS']);
    const all = fs.readFileSync(path.join(main, 'tasks', 'metrics-raw.jsonl'), 'utf8')
      .split('\n').filter(Boolean).map((l) => JSON.parse(l));
    expect(all.find((r) => r.kind === 'start')).toMatchObject({ complexity: 4, estimate_min: 20 });
    expect(all.find((r) => r.kind === 'finish')).toMatchObject({ complexity: 4, estimate_min: 20 });
  });
});

describe('agent-timer: один замер на работу, повторный start - продолжение (k5930)', () => {
  const board = (fields = { complexity: 2, estimateMinutes: 15 }) => seedBoardStore({
    storeFile: path.join(dir, '.dsh', 'orchestrator.db'),
    board: { cards: [{ id: 'k1', note: '', ...fields }] },
  });
  const withStore = (fn) => {
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try { return fn(store); } finally { store.close(); }
  };

  it('повторный start не пишет вторую start-запись и не перезаписывает оценку', () => {
    makeProject();
    board();
    run(['start', '--card', 'k1', '--agent', 'c1', '--model', 'm/1']);
    const second = run(['start', '--card', 'k1', '--agent', 'c1', '--model', 'm/1', '--estimate', '20']);
    expect(second).toContain('продолжение того же замера');
    expect(records().filter((r) => r.kind === 'start')).toHaveLength(1);
    withStore((store) => {
      const open = store.measurements.openAll();
      expect(open).toHaveLength(1);
      expect(open[0].estimateMin).toBe(15);
      expect(open[0].complexity).toBe(2);
      expect(open[0].segments).toHaveLength(1);
    });
  });

  it('ручной start привязывается к авто-замеру спавна, а не создаёт второй', () => {
    makeProject();
    board();
    const autoId = withStore((store) => store.measurements.add({
      cardId: 'k1', agent: 'c1', model: 'm/1', startTs: '2026-12-19T10:00:00.000Z',
    }).id);
    run(['start', '--card', 'k1', '--agent', 'c1', '--model', 'm/1']);
    withStore((store) => {
      const open = store.measurements.openAll();
      expect(open).toHaveLength(1);
      expect(open[0].id).toBe(autoId);
    });
  });

  it('finish - пауза: сегмент закрыт, замер остаётся открытым до Done', () => {
    makeProject();
    board();
    run(['start', '--card', 'k1', '--agent', 'c1', '--model', 'm/1']);
    run(['finish', '--agent', 'c1', '--outcome', 'PASS']);
    expect(records().find((r) => r.kind === 'finish').paused).toBe(true);
    withStore((store) => {
      const open = store.measurements.activeFor('c1');
      expect(open).not.toBe(null);
      expect(open.finishTs).toBe(null);
      expect(open.segments).toHaveLength(1);
      expect(open.segments[0].endTs).not.toBe(null);
    });
    run(['start', '--card', 'k1', '--agent', 'c1', '--model', 'm/1']);
    withStore((store) => {
      const open = store.measurements.activeFor('c1');
      expect(open.segments).toHaveLength(2);
      expect(open.segments[1].endTs).toBe(null);
    });
  });

  it('finish пишет паузу в store: калибровка видит её из store, а не из журнала', () => {
    makeProject();
    board();
    run(['start', '--card', 'k1', '--agent', 'c1', '--model', 'm/1']);
    run(['stage', '--agent', 'c1', '--name', 'implement', '--sec', '120']);
    withStore((store) => {
      const open = store.measurements.activeFor('c1');
      expect(open.stages).toHaveLength(1);
      expect(open.stages[0]).toMatchObject({ name: 'implement', sec: 120 });
      expect(open.stagesSource).toBe('agent');
    });
    run(['finish', '--agent', 'c1', '--outcome', 'PASS']);
    // журнал удалён: store - источник правды и самодостаточен для калибровки
    fs.rmSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), { force: true });
    withStore((store) => {
      const records = calibrationRecordsFromStore(store);
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({ kind: 'finish', card: 'k1', estimate_min: 15, complexity: 2 });
      expect(records[0].total_min).toBeGreaterThanOrEqual(0);
      expect(records[0].stage_min).toMatchObject({ implement: 2 });
      const rows = store.measurements.list({ cardId: 'k1', limit: 100 });
      expect(rows[0].stages).toHaveLength(1, 'этап не задвоен при finish');
    });
  });

  it('k5933: именованные этапы в store не затираются авто-other при finish', () => {
    makeProject();
    board();
    run(['start', '--card', 'k1', '--agent', 'c1', '--model', 'm/1']);
    withStore((store) => {
      const open = store.measurements.activeFor('c1');
      store.measurements.appendStage(open.id, { name: 'study', sec: 30 });
      store.measurements.appendStage(open.id, { name: 'tests', sec: 90 });
    });
    run(['finish', '--agent', 'c1', '--outcome', 'PASS']);
    withStore((store) => {
      const open = store.measurements.activeFor('c1');
      expect(open.stages.map((s) => s.name)).toEqual(['study', 'tests']);
      expect(open.stages.some((s) => s.name === 'other')).toBe(false);
      const records = calibrationRecordsFromStore(store);
      expect(records[0].stage_min).toMatchObject({ study: 0.5, tests: 1.5 });
      expect(records[0].stage_min.other).toBe(undefined);
    });
  });

  it('import переносит хвост журнала в store идемпотентно', () => {
    makeProject();
    board();
    const t0 = '2026-12-19T10:00:00.000Z';
    const t1 = '2026-12-19T10:10:00.000Z';
    fs.appendFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), [
      { kind: 'start', ts: t0, card: 'k1', agent: 'c1', role: 'coder', estimate_min: 15, complexity: 2 },
      { kind: 'finish', ts: t1, start_ts: t0, card: 'k1', agent: 'c1', role: 'coder', estimate_min: 15, complexity: 2, total_min: 10, stage_min: { implement: 10 }, paused: true },
    ].map((r) => JSON.stringify(r)).join('\n') + '\n');
    const first = run(['import']);
    expect(first).toContain('создано замеров 1');
    withStore((store) => {
      const rows = store.measurements.list({ limit: 100 });
      expect(rows).toHaveLength(1);
      expect(rows[0].finishTs).toBe(null);
      expect(rows[0].segments[0]).toMatchObject({ startTs: t0, endTs: t1 });
      expect(calibrationRecordsFromStore(store)).toHaveLength(1);
    });
    const second = run(['import']);
    expect(second).toContain('создано замеров 0');
    withStore((store) => expect(store.measurements.list({ limit: 100 })).toHaveLength(1));
  });

  it('collapse штатно сводит дубли открытых замеров и сохраняет оценку', () => {
    makeProject();
    board();
    withStore((store) => {
      store.measurements.add({ cardId: 'k1', agent: 'c1', startTs: '2026-12-19T10:00:00.000Z' });
      store.measurements.add({ cardId: 'k1', agent: 'c1', startTs: '2026-12-19T10:00:02.000Z', estimateMin: 15, complexity: 2 });
    });
    const dry = run(['collapse', '--card', 'k1', '--dry-run']);
    expect(dry).toContain('свёл бы');
    withStore((store) => expect(store.measurements.openAll()).toHaveLength(2));
    const out = run(['collapse', '--card', 'k1']);
    expect(out).toContain('сведено');
    withStore((store) => {
      const open = store.measurements.openAll();
      expect(open).toHaveLength(1);
      expect(open[0].estimateMin).toBe(15);
      expect(open[0].complexity).toBe(2);
    });
  });
});

describe('agent-timer: stage --mode сверяется с брифом до записи (k5219)', () => {
  const brief = (text, agent = 'a1') => {
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', `brief-${agent}.md`), text, 'utf8');
  };
  const stage = (args) => spawnSync('node', ['scripts/agent-timer.mjs', 'stage', ...args], { cwd: dir, encoding: 'utf8' });
  const stages = () => records().filter((r) => r.kind === 'stage');

  it('режим из брифа записывается', () => {
    makeProject();
    brief('## Режим среза: code\n');
    const res = stage(['--agent', 'a1', '--name', 'implement', '--sec', '60', '--mode', 'code']);
    expect(res.status).toBe(0);
    expect(stages()).toEqual([expect.objectContaining({ name: 'implement', mode: ['code'] })]);
  });

  it('чужой режим - отказ кодом 2 с подсказкой, ничего не записано', () => {
    makeProject();
    brief('## Режим среза: code\n');
    const res = stage(['--agent', 'a1', '--name', 'tests', '--sec', '60', '--mode', 'tests']);
    expect(res.status).toBe(2);
    expect(res.stderr).toContain('из брифа: code');
    expect(fs.existsSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'))).toBe(false);
  });

  it('бриф не найден - предупреждение, но запись', () => {
    makeProject();
    const res = stage(['--agent', 'a1', '--name', 'study', '--sec', '60', '--mode', 'code']);
    expect(res.status).toBe(0);
    expect(res.stderr).toContain('не с чем сверить');
    expect(stages()).toEqual([expect.objectContaining({ name: 'study', mode: ['code'] })]);
  });

  it('несколько режимов в брифе - любой из них ок, чужой - отказ', () => {
    makeProject();
    brief('## Режим среза: code, tests\n');
    expect(stage(['--agent', 'a1', '--name', 'tests', '--sec', '60', '--mode', 'tests']).status).toBe(0);
    const bad = stage(['--agent', 'a1', '--name', 'tests', '--sec', '60', '--mode', 'review']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toContain('из брифа: code, tests');
    expect(stages()).toHaveLength(1);
  });

  it('без --mode при объявленном режиме - отказ', () => {
    makeProject();
    brief('## Режим среза: code\n');
    const res = stage(['--agent', 'a1', '--name', 'implement', '--sec', '60']);
    expect(res.status).toBe(2);
    expect(res.stderr).toContain('без --mode');
    expect(fs.existsSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'))).toBe(false);
  });

  it('нет tmp/brief-<agent>.md, но старт замера помнит режимы - сверка по ним', () => {
    makeProject();
    fs.mkdirSync(path.join(dir, 'tmp'));
    fs.writeFileSync(path.join(dir, 'tmp', 'other.md'), '## Режим среза: code\n', 'utf8');
    run(['start', '--card', 'k1', '--agent', 'a1', '--brief', 'tmp/other.md', '--complexity', '2']);
    const res = stage(['--agent', 'a1', '--name', 'tests', '--sec', '60', '--mode', 'tests']);
    expect(res.status).toBe(2);
    expect(res.stderr).toContain('из брифа: code');
  });

  it('неизвестный режим отклоняется словарём до записи', () => {
    makeProject();
    brief('## Режим среза: code\n');
    const res = stage(['--agent', 'a1', '--name', 'implement', '--sec', '60', '--mode', 'super-mode']);
    expect(res.status).toBe(2);
    expect(res.stderr).toContain('неизвестный режим super-mode');
    expect(fs.existsSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'))).toBe(false);
  });
});