// Тесты scripts/iteration-close.mjs: закрытие итерации и правило владельца
// «каждая итерация приносит новую гипотезу или проверку, а не раз в год».
// Ключевое: отказ (exit 6) должен случаться ДО записи метрики и ретро — иначе «не закрыта»
// ничего не значит, файлы уже изменены.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir = null;

const REGISTRY = '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n';

function makeProject({ cycle = REGISTRY + '| H1 | 12.12 | база | p | проверяется |\n- Наблюдение по H1 (итерация 3): x\n', retro = '## Итерация 5 · k1\nx\n' } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iclose-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  for (const f of ['iteration-close.mjs', 'iterations.mjs', 'hypotheses.mjs', 'metric.mjs', 'guard.mjs']) {
    const src = path.join(ROOT, 'scripts', f);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dir, 'scripts', f));
  }
  fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), cycle, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), retro, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| дата | карточка | t_code |\n|---|---|---|\n| 2026-12-11 | k1 | 5 |\n', 'utf8');
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({ cards: [{ id: 'k2', columnId: 'c1', title: 't', note: 'Задача: tasks/t.md', comments: [], images: [] }], completedColumnId: 'c4' }), 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 't.md'), 'Status: READY\n', 'utf8');
  execFileSync('bash', ['-lc', 'git init -q && git config user.email t@t && git config user.name t && git add -A && git commit -q -m base'], { cwd: dir, encoding: 'utf8' });
  return dir;
}

const snapshot = () => ({
  retro: fs.readFileSync(path.join(dir, 'tasks', 'retro-log.md'), 'utf8'),
  cycle: fs.readFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), 'utf8'),
  metrics: fs.readFileSync(path.join(dir, 'tasks', 'metrics-log.md'), 'utf8'),
});

function run(args) {
  let out = '';
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/iteration-close.mjs', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

describe('iteration-close.mjs: правило гипотез', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('без гипотезы и без наблюдения — exit 6 и файлы НЕ изменены', () => {
    makeProject();
    const before = snapshot();
    const r = run(['--card', 'k2', '--retro', 'ретро', '--dry-run']);
    expect(r.code).toBe(6);
    expect(r.out).toMatch(/ИТЕРАЦИЯ НЕ ЗАКРЫТА/);
    // главное: отказ до записи
    expect(snapshot().retro).toBe(before.retro);
    expect(snapshot().cycle).toBe(before.cycle);
    expect(snapshot().metrics).toBe(before.metrics);
  });

  it('--new-hypothesis требует --prediction', () => {
    makeProject();
    const r = run(['--card', 'k2', '--retro', 'ретро', '--new-hypothesis', 'новая', '--dry-run']);
    expect(r.code).toBe(4);
    expect(r.out).toMatch(/--prediction/);
  });

  it('новая гипотеза вставляется в реестр с номером = максимум + 1', () => {
    makeProject();
    const r = run(['--card', 'k2', '--retro', 'ретро', '--new-hypothesis', 'дробим срезы', '--prediction', 'implement −20 %', '--dry-run']);
    expect(r.out).toMatch(/H2/);
    expect(r.out).toMatch(/дробим срезы/);
  });

  it('наблюдение выбирает гипотезу, которую давно не проверяли', () => {
    const cycle =
      REGISTRY +
      '| H1 | 12.12 | свежая | p | проверяется |\n' +
      '| H2 | 12.12 | старая | p | проверяется |\n' +
      '- Наблюдение по H1 (итерация 5): x\n' +
      '- Наблюдение по H2 (итерация 1): x\n';
    makeProject({ cycle });
    const r = run(['--card', 'k2', '--retro', 'ретро', '--observation', 'проверено', '--dry-run']);
    expect(r.out).toMatch(/Наблюдение по H2/);
  });

  it('явный --hypothesis сильнее автовыбора', () => {
    makeProject();
    const r = run(['--card', 'k2', '--retro', 'ретро', '--observation', 'x', '--hypothesis', 'H1', '--dry-run']);
    expect(r.out).toMatch(/Наблюдение по H1/);
    expect(r.out).toMatch(/явно/);
  });

  it('guard не чист после записей → записи откатаны, повтор не даст дубль', () => {
    // в фикстуре карточка в Todo без обоснования простоя → guard --strict красный
    makeProject();
    const before = snapshot();
    const r = run(['--card', 'k2', '--retro', 'ретро', '--observation', 'x']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/откатаны/);
    expect(snapshot().retro).toBe(before.retro);
    expect(snapshot().cycle).toBe(before.cycle);
    expect(snapshot().metrics).toBe(before.metrics);
  });
});
