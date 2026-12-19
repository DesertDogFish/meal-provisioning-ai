// Тесты scripts/iteration-close.mjs: закрытие итерации и правило владельца
// «каждая итерация приносит новую гипотезу или проверку, а не раз в год».
// Ключевое: отказ (exit 6) должен случаться ДО записи метрики и ретро — иначе «не закрыта»
// ничего не значит, файлы уже изменены.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { openStore } from './lib/store/index.mjs';
import { bashPath, describeBash } from './lib/test-bash.mjs';
import { seedBoardStore } from './tests/seed-board-store.mjs';
import { seedCiStatus } from './tests/seed-ci-status.mjs';

const ROOT = process.cwd();
let dir = null;

const BASE = ['--t-code', '10', '--t-review', '5', '--files', '2', '--lines', '12', '--rounds', '1', '--gates', '2', '--model', 'm/x', '--kind', 'tech'];
const POOL_MODEL = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'process-config.json'), 'utf8')).pool.models[0].model;

const REGISTRY = '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n';

/**
 * Мастер-выключатель обходов (k4599) в копии process-config: по умолчанию включён,
 * чтобы тесты проверяли своё поведение, а не настройку репозитория.
 */
function setOwnerApprovals(dir, enabled) {
  const file = path.join(dir, 'scripts', 'process-config.json');
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  cfg.ownerApprovals = { ...(cfg.ownerApprovals || {}), enabled };
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2), 'utf8');
}

function makeProject({ cycle = REGISTRY + '| H1 | 12.12 | база | p | проверяется |\n- Наблюдение по H1 (итерация 3): x\n', cycleJson = null, retro = '## Итерация 5 · k1\nx\n', inject = null, ownerApprovals = true } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iclose-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'scripts'), path.join(dir, 'scripts'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'dsh-orchestrator'), path.join(dir, 'dsh-orchestrator'), { recursive: true });
  setOwnerApprovals(dir, ownerApprovals);
  fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), cycle, 'utf8');
  if (cycleJson !== null) fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.json'), cycleJson, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), retro, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| дата | карточка | t_code |\n|---|---|---|\n| 2026-12-11 | k1 | 5 |\n', 'utf8');
  if (inject !== null) fs.writeFileSync(path.join(dir, 'scripts', 'inject-template.md'), inject, 'utf8');
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({ cards: [{ id: 'k2', columnId: 'c1', title: 't', note: 'Задача: tasks/t.md\nОценка: C2 · 10 мин', comments: [], images: [] }], completedColumnId: 'c4' }), 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 't.md'), 'Status: READY\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), [
    JSON.stringify({ kind: 'start', ts: '2026-12-13T10:00:00Z', agent: 'a', card: 'k2', role: 'coder', model: 'm/x', brief: 'brief.md' }),
    JSON.stringify({ kind: 'stage', ts: '2026-12-13T10:05:00Z', agent: 'a', name: 'implement', sec: 60, mode: 'code' }),
    '',
  ].join('\n'), 'utf8');
  execFileSync(bashPath(), ['-lc', 'git init -q && git config user.email t@t && git config user.name t && git add -A && git commit -q -m base'], { cwd: dir, encoding: 'utf8' });
  return dir;
}

const snapshot = () => ({
  retro: fs.readFileSync(path.join(dir, 'tasks', 'retro-log.md'), 'utf8'),
  cycle: fs.readFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), 'utf8'),
  metrics: fs.readFileSync(path.join(dir, 'tasks', 'metrics-log.md'), 'utf8'),
});

function run(args) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/iteration-close.mjs', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

describeBash('iteration-close.mjs: правило гипотез', () => {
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
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--dry-run']);
    expect(r.code).toBe(6);
    expect(r.out).toMatch(/ИТЕРАЦИЯ НЕ ЗАКРЫТА/);
    expect(snapshot().retro).toBe(before.retro);
    expect(snapshot().cycle).toBe(before.cycle);
    expect(snapshot().metrics).toBe(before.metrics);
  });

  it('--new-hypothesis требует --prediction', () => {
    makeProject();
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--new-hypothesis', 'новая', '--dry-run']);
    expect(r.code).toBe(4);
    expect(r.out).toMatch(/--prediction/);
  });

  it('P-18: docs-срез (в коммитах карточки только .md) без H закрывается', () => {
    makeProject();
    fs.writeFileSync(path.join(dir, 'tasks', 'notes.md'), 'x\n', 'utf8');
    execFileSync(bashPath(), ['-lc', 'git add -A && git commit -q -m "k2: docs"'], { cwd: dir, encoding: 'utf8' });
    const r = run(['--card', 'k2', '--retro', 'обновил документацию', ...BASE, '--dry-run']);
    expect(r.code).not.toBe(6);
    expect(r.out).toMatch(/H не требуется: срез нулевой/);
  });

  it('P-18: ретро с числами замера закрывает без H', () => {
    makeProject();
    const r = run(['--card', 'k2', '--retro', 'срез 2 файла, 12 строк; тесты 90/90 passed, 15 мин', ...BASE, '--dry-run']);
    expect(r.code).not.toBe(6);
    expect(r.out).toMatch(/H не требуется: в ретро есть числа замера/);
  });

  it('P-18: кодовый срез без H и без чисел - прежний отказ', () => {
    makeProject();
    fs.writeFileSync(path.join(dir, 'scripts', 'extra.mjs'), 'export const x = 1;\n', 'utf8');
    execFileSync(bashPath(), ['-lc', 'git add -A && git commit -q -m "k2: code"'], { cwd: dir, encoding: 'utf8' });
    const r = run(['--card', 'k2', '--retro', 'ретро без чисел', ...BASE, '--dry-run']);
    expect(r.code).toBe(6);
    expect(r.out).toMatch(/ИТЕРАЦИЯ НЕ ЗАКРЫТА/);
  });

  it('авто-H: отказ содержит готовую H из отчёта (что проверялось + числа в предсказании)', () => {
    makeProject();
    const report = path.join(dir, 'report.md');
    fs.writeFileSync(report, '# Отчёт\n\nПроверял review-prep: снимок и evidence одним вызовом.\n\nТесты: 12 passed, 0 failed; guard --strict чист.\n', 'utf8');
    const r = run(['--card', 'k2', '--retro', 'ретро без чисел', ...BASE, '--report', report, '--dry-run']);
    expect(r.code).toBe(6);
    expect(r.out).toMatch(/--new-hypothesis "Срез k2: .*12 passed/);
    expect(r.out).toMatch(/--prediction "повторный прогон тех же проверок не хуже: .*12 passed/);
    expect(r.out).toMatch(/готовая H для копирования \(отчёт\)/);
  });

  it('авто-H: при лимите открытых H предлагает наблюдение, а не новую', () => {
    const rows = Array.from({ length: 5 }, (_, i) => `| H${i + 1} | 12.12 | гипотеза ${i + 1} | p | проверяется |`).join('\n');
    makeProject({ cycle: REGISTRY + rows + '\n' });
    const r = run(['--card', 'k2', '--retro', 'ретро без чисел', ...BASE, '--dry-run']);
    expect(r.code).toBe(6);
    expect(r.out).toMatch(/открытых H уже 5\/5/);
    expect(r.out).toMatch(/--observation/);
    expect(r.out).not.toMatch(/--new-hypothesis "/);
  });

  it('новая гипотеза вставляется в реестр с номером = максимум + 1', () => {
    makeProject();
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--new-hypothesis', 'дробим срезы', '--prediction', 'implement −20 %', '--dry-run']);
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
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--observation', 'проверено', '--dry-run']);
    expect(r.out).toMatch(/Наблюдение по H2/);
  });

  it('устаревший JSON-кэш реестра не откатывает вердикт: наблюдение идёт по Markdown', () => {
    const stale = JSON.stringify({ generatedAt: '2026-12-12T00:00:00Z', source: 'tasks/improvement-cycle.md', hypotheses: [{ id: 'H1', date: '12.12', text: 'база', status: 'подтверждена' }] });
    makeProject({ cycleJson: stale });
    const later = new Date(Date.now() + 60_000);
    for (const f of ['metrics-log.md', 'retro-log.md']) fs.utimesSync(path.join(dir, 'tasks', f), later, later);
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--observation', 'проверено', '--dry-run']);
    expect(r.code, r.out).not.toBe(6);
    expect(r.out).toMatch(/Наблюдение по H1/);
    expect(r.out).not.toMatch(/открытых гипотез для проверки нет/);
  });

  it('явный --hypothesis сильнее автовыбора', () => {
    makeProject();
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--observation', 'x', '--hypothesis', 'H1', '--dry-run']);
    expect(r.out).toMatch(/Наблюдение по H1/);
    expect(r.out).toMatch(/явно/);
  });

  it('открытый совет старше окна → exit 7 ДО записей', () => {
    makeProject();
    fs.writeFileSync(path.join(dir, 'tasks', 'agent-feedback.md'), [
      '| n | совет | совпадений | источники | статус | итерация |',
      '|---|---|---:|---|---|---|',
      '| 1 | зависший совет | 1 | a (k1) | открыт | 1 |',
    ].join('\n') + '\n', 'utf8');
    const before = snapshot();
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--observation', 'проверено']);
    expect(r.code, r.out).toBe(7);
    expect(r.out).toMatch(/советы агентов без исхода/);
    expect(snapshot()).toEqual(before);
  });

  it('в ретро итерации пишется метрика применения фидбека', () => {
    makeProject();
    fs.writeFileSync(path.join(dir, 'tasks', 'agent-feedback.md'), [
      '| n | совет | совпадений | источники | статус | итерация |',
      '|---|---|---:|---|---|---|',
      '| 1 | применённый совет | 1 | a (k1) | применён (k2) | 5 |',
    ].join('\n') + '\n', 'utf8');
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--observation', 'проверено', '--dry-run']);
    expect(r.code).not.toBe(7);
    expect(r.out).toMatch(/Фидбек: применено за итерацию 6: 1 \(#1 → k2\)/);
  });

  it('закрывает только просроченные висящие замеры, свежий не трогает', () => {
    makeProject();
    const later = new Date(Date.now() + 60_000);
    for (const f of ['metrics-log.md', 'retro-log.md']) fs.utimesSync(path.join(dir, 'tasks', f), later, later);
    const oldTs = new Date(Date.now() - 40 * 60000).toISOString();
    const freshTs = new Date(Date.now() - 2 * 60000).toISOString();
    const raw = [
      { kind: 'start', ts: oldTs, card: 'k2', role: 'coder', agent: 'a-old', model: 'm', brief: 'b' },
      { kind: 'stage', ts: oldTs, agent: 'a-old', name: 'implement', sec: 600 },
      { kind: 'start', ts: freshTs, card: 'k2', role: 'coder', agent: 'a-fresh', model: 'm', brief: 'b' },
    ];
    const rawPath = path.join(dir, 'tasks', 'metrics-raw.jsonl');
    fs.writeFileSync(rawPath, raw.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
    const before = fs.readFileSync(rawPath, 'utf8');
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--observation', 'x', '--dry-run']);
    expect(r.out).toMatch(/закрыл бы просроченные замеры: a-old/);
    expect(r.out).toMatch(/оставил бы свежие замеры: a-fresh/);
    expect(fs.readFileSync(rawPath, 'utf8')).toBe(before);
  });

  it('пятое наблюдение при n=4 невозможно: сначала вердикт', () => {
    const cycle =
      REGISTRY +
      '| H1 | 12.12 | база | p | проверяется |\n' +
      [1, 2, 3, 4].map((i) => `- Наблюдение по H1 (итерация ${i}): x\n`).join('');
    makeProject({ cycle });
    const before = snapshot();
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--observation', 'x', '--dry-run']);
    expect(r.code).toBe(5);
    expect(r.out).toMatch(/пора вердикт/);
    expect(r.out).toMatch(/hypotheses\.mjs verdict H1/);
    expect(snapshot().retro).toBe(before.retro);
  });

  it('ревизия инжекта обновляется сама, если подтверждённые H не потеряны', () => {
    const cycle = REGISTRY + '| H1 | 12.12 | база | p | подтверждена: n=4 |\n| H2 | 12.12 | открытая | p | проверяется |\n- Наблюдение по H2 (итерация 3): x\n';
    makeProject({ cycle, retro: '## Итерация 4 · k1\nx\n', inject: 'Гипотезы в инжекте: H1\nРевизия инжекта после итерации: 1\n' });
    const later = new Date(Date.now() + 60_000);
    for (const f of ['metrics-log.md', 'retro-log.md', 'improvement-cycle.md']) fs.utimesSync(path.join(dir, 'tasks', f), later, later);
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--observation', 'x', '--big-retro', 'разбор', '--dry-run']);
    expect(r.out).toMatch(/\[dry-run\] обновил бы ревизию инжекта: 5/);
  });

  it('ревизия инжекта не обновляется, если подтверждённая H потеряна', () => {
    const cycle = REGISTRY + '| H1 | 12.12 | база | p | подтверждена: n=4 |\n| H2 | 12.12 | открытая | p | проверяется |\n- Наблюдение по H2 (итерация 3): x\n';
    makeProject({ cycle, retro: '## Итерация 4 · k1\nx\n', inject: 'Ревизия инжекта после итерации: 1\n' });
    const later = new Date(Date.now() + 60_000);
    for (const f of ['metrics-log.md', 'retro-log.md', 'improvement-cycle.md']) fs.utimesSync(path.join(dir, 'tasks', f), later, later);
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--observation', 'x', '--big-retro', 'разбор', '--dry-run']);
    expect(r.out).toMatch(/ревизия инжекта не обновлена: подтверждённые H не перенесены: H1/);
  });

  it('guard не чист после записей → записи откатаны, повтор не даст дубль', () => {
    makeProject();
    const before = snapshot();
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--observation', 'x']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/откатаны/);
    expect(snapshot().retro).toBe(before.retro);
    expect(snapshot().cycle).toBe(before.cycle);
    expect(snapshot().metrics).toBe(before.metrics);
  });
});

describeBash('k2294: откат записей при нечистом guard', () => {
  const stubGuard = (body) => fs.writeFileSync(path.join(dir, 'scripts', 'guard.mjs'), body, 'utf8');
  const metrics = () => fs.readFileSync(path.join(dir, 'tasks', 'metrics-log.md'), 'utf8');

  it('guard только по долгу → metrics-log сохранён, exit 0', () => {
    makeProject();
    stubGuard("console.error('Проблемы: 1 штука [итерации 1].');console.error('Правило: итерации');process.exit(1);");
    const before = metrics();
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--hypothesis', 'H1', '--observation', 'проверено']);
    expect(r.code).toBe(0);
    expect(metrics()).not.toBe(before);
  });

  it('иная нечистота → откат, exit 1', () => {
    makeProject();
    stubGuard("console.error('Проблемы: 1 штука [доска 1].');console.error('Правило: доска');process.exit(1);");
    const before = metrics();
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--hypothesis', 'H1', '--observation', 'проверено']);
    expect(r.code).toBe(1);
    expect(metrics()).toBe(before);
  });

  it('после отката повторный прогон записывает итерацию ровно один раз', () => {
    makeProject();
    const args = ['--card', 'k2', '--retro', 'ретро', ...BASE, '--hypothesis', 'H1', '--observation', 'проверено'];
    const before = snapshot();
    expect(run(args).code).toBe(1);
    expect(snapshot()).toEqual(before);
    stubGuard('process.exit(0);');
    const second = run(args);
    expect(second.code, second.out).toBe(0);
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      expect(store.journals.iterations.list().filter((row) => row.card === 'k2')).toHaveLength(1);
      expect(store.journals.retros.list().filter((row) => row.card === 'k2')).toHaveLength(1);
    } finally {
      store.close();
    }
    expect(metrics().split('\n').filter((line) => /\|\s*k2\s*\|/.test(line))).toHaveLength(1);
    expect(snapshot().retro.match(/^## Итерация 6 · k2$/gm) || []).toHaveLength(1);
  });
});

describeBash('k2230: свежесть журналов по записи итерации', () => {
  it('коммит кода после журналов, но итерация записана - dry-run не считает журналы забытыми', () => {
    makeProject();
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'export const a = 1;\n', 'utf8');
    fs.appendFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| 2026-12-12 | k9 | 10 |\n', 'utf8');
    execFileSync(bashPath(), ['-lc', 'git add -A && git commit -q -m "k9: код итерации"'], { cwd: dir, encoding: 'utf8' });
    const past = new Date(Date.now() - 120_000);
    for (const f of ['metrics-log.md', 'retro-log.md']) fs.utimesSync(path.join(dir, 'tasks', f), past, past);
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--observation', 'x', '--dry-run']);
    expect(r.out).not.toMatch(/ЗАБЫТО/);
  });
});

describeBash('k2230: пул гипотез исчерпан - явный режим', () => {
  it('--no-hypothesis без причины - отказ (причина обязательна)', () => {
    makeProject();
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--no-hypothesis', '--dry-run']);
    expect(r.code).toBe(4);
    expect(r.out).toMatch(/причин/i);
  });

  it('--no-hypothesis вместе с наблюдением - отказ (режим исключает формальные наблюдения)', () => {
    makeProject();
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--no-hypothesis', 'пул исчерпан', '--observation', 'x', '--dry-run']);
    expect(r.code).toBe(4);
  });

  it('--no-hypothesis с причиной и разрешением владельца: обе строки уходят в ретро', () => {
    makeProject({ cycle: REGISTRY }); 
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--no-hypothesis', 'пул исчерпан: новые H только после вердикта', '--owner-ok', 'владелец: можно без H', '--dry-run']);
    expect(r.out).toMatch(/Без гипотезы: пул исчерпан/);
    expect(r.out).toMatch(/Владелец разрешил: владелец: можно без H/);
    expect(r.code).not.toBe(6);
  });

  it('--no-hypothesis без разрешения владельца - exit 4 и журналы не тронуты', () => {
    makeProject({ cycle: REGISTRY });
    const before = snapshot();
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--no-hypothesis', 'пул исчерпан']);
    expect(r.code).toBe(4);
    expect(r.out).toMatch(/сначала спроси владельца/);
    expect(snapshot().retro).toBe(before.retro);
    expect(snapshot().metrics).toBe(before.metrics);
    expect(snapshot().cycle).toBe(before.cycle);
  });

  it('разрешение владельца берётся из tmp/owner-approvals.json по карточке', () => {
    makeProject({ cycle: REGISTRY });
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'owner-approvals.json'), JSON.stringify([
      { card: 'k9', at: '2026-12-13T10:00:00Z', quote: 'чужая карточка' },
      { card: 'k2', at: '2026-12-13T11:00:00Z', quote: 'разрешаю закрыть без гипотезы' },
    ]), 'utf8');
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--no-hypothesis', 'пул исчерпан', '--dry-run']);
    expect(r.out).toMatch(/Владелец разрешил: разрешаю закрыть без гипотезы/);
    expect(r.out).not.toMatch(/чужая карточка/);
  });

  it('ownerApprovals.enabled=false: --owner-ok отклоняется с причиной', () => {
    makeProject({ cycle: REGISTRY, ownerApprovals: false });
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--no-hypothesis', 'пул исчерпан', '--owner-ok', 'владелец: можно без H', '--dry-run']);
    expect(r.code).toBe(4);
    expect(r.out).toMatch(/обходы выключены настройкой ownerApprovals/);
    expect(r.out).not.toMatch(/Владелец разрешил/);
  });

  it('ownerApprovals.enabled=false: tmp-запись отклоняется с причиной', () => {
    makeProject({ cycle: REGISTRY, ownerApprovals: false });
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'owner-approvals.json'), JSON.stringify([
      { card: 'k2', at: '2026-12-13T11:00:00Z', quote: 'разрешаю закрыть без гипотезы' },
    ]), 'utf8');
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--no-hypothesis', 'пул исчерпан', '--dry-run']);
    expect(r.code).toBe(4);
    expect(r.out).toMatch(/обходы выключены настройкой ownerApprovals/);
  });

  it('запись разрешения на другую карточку не считается', () => {
    makeProject({ cycle: REGISTRY });
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'owner-approvals.json'), JSON.stringify({ card: 'k9', at: '2026-12-13T11:00:00Z', quote: 'не та карточка' }), 'utf8');
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--no-hypothesis', 'пул исчерпан', '--dry-run']);
    expect(r.code).toBe(4);
    expect(r.out).toMatch(/сначала спроси владельца/);
  });

  it('формальное наблюдение без открытых гипотез не засчитывается', () => {
    makeProject({ cycle: REGISTRY });
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE, '--observation', 'x', '--dry-run']);
    expect(r.code).toBe(6);
    expect(r.out).toMatch(/не засчитано/);
  });
});

function makeCleanProject({ ownerApprovals = true } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tasks', 'done', '2026-12'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'scripts'), path.join(dir, 'scripts'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'dsh-orchestrator'), path.join(dir, 'dsh-orchestrator'), { recursive: true });
  setOwnerApprovals(dir, ownerApprovals);

  const now = new Date().toISOString();
  const board = {
    schemaVersion: 6,
    completedColumnId: 'c4',
    columns: [{ id: 'c1', title: 'Todo' }, { id: 'c2', title: 'In Progress' }, { id: 'c3', title: 'Review' }, { id: 'c4', title: 'Done' }],
    labels: [],
    cards: [
      { id: 'k2', columnId: 'c4', title: 'closed', priority: 'P2', note: 'Задача: tasks/done/2026-12/k2.md', completedAt: now, comments: [{ id: 'c1', content: 'тесты 3/3', source: 'agent', createdAt: now }], images: [] },
      { id: 'k9', columnId: 'c2', title: 'other coder', priority: 'P2', note: 'Задача: tasks/k9.md\nОценка: C2 · 10 мин', comments: [], images: [] },
    ],
  };
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify(board), 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'done', '2026-12', 'k2.md'), 'Status: DONE\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'k9.md'), 'Status: IN_PROGRESS\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n| H1 | 12.12 | база | p | проверяется |\n- Наблюдение по H1 (итерация 5): x\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), '## Итерация 5 · k1\nx\nпростой обоснован до 2099-01-01T00:00:00Z: тест\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| дата | карточка | t_code | t_review | rounds | gates | flakes | files | tree | total | note |\n|---|---|---|---|---|---|---|---|---|---|---|\n| 2026-12-13 | k2 | 5 | 2 | 1 | 2 | 0 | 1 | 1 | 7 | [этапы: code 5] |\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), JSON.stringify({ kind: 'start', ts: now, card: 'k9', agent: 'alien', role: 'coder', model: POOL_MODEL, brief: 'tmp/brief-alien.md', estimate_min: 10, complexity: 2 }) + '\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tmp', 'coder-pool.json'), JSON.stringify({ size: 2, members: ['coder-1', 'coder-2'], approvedBy: 'owner', date: '2026-12-13', worktreePolicy: 'all-coders' }), 'utf8');
  fs.writeFileSync(path.join(dir, 'scripts', 'inject-template.md'), 'Ревизия инжекта после итерации: 5\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'export const a = 1;\n', 'utf8');
  execFileSync(bashPath(), ['-lc', 'git init -q && git config user.email t@t && git config user.name t && git add -A && git commit -q -m "k2: итерация"'], { cwd: dir, encoding: 'utf8' });
  // Рантайм читает доску только из store (cutover): легаси .dsh-kanban.json выше - исходник фикстуры,
  // а guard/iteration-close видят карточки k2/k9 после импорта в .dsh/orchestrator.db.
  seedBoardStore({ board, storeFile: path.join(dir, '.dsh', 'orchestrator.db') });
  // Фикстура «чистого проекта» проходит те же правила цикла, что и живой: Done-карточка k2 закрыта
  // с approve-ревью, пушем в origin/<pool.branch> и зелёным CI (k4004), иначе guard красный не по тесту.
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
  const branch = JSON.parse(fs.readFileSync(path.join(dir, 'scripts', 'process-config.json'), 'utf8')).pool.branch || 'main';
  execFileSync('git', ['init', '--bare', '-q', 'origin.git'], { cwd: dir, encoding: 'utf8' });
  execFileSync('git', ['remote', 'add', 'origin', 'origin.git'], { cwd: dir, encoding: 'utf8' });
  execFileSync('git', ['push', '-q', 'origin', 'HEAD:' + branch], { cwd: dir, encoding: 'utf8' });
  fs.writeFileSync(path.join(dir, 'tasks', 'reviews.jsonl'), JSON.stringify({ at: now, card: 'k2', reviewer: 'rev', verdict: 'approve', commit: sha }) + '\n', 'utf8');
  seedCiStatus({ dir, status: { sha, conclusion: 'success' } });
  execFileSync('node', ['scripts/install-hooks.mjs'], { cwd: dir, encoding: 'utf8' });
  const later = new Date(Date.now() + 60_000);
  for (const f of ['tasks/metrics-log.md', 'tasks/retro-log.md', 'tasks/improvement-cycle.md']) fs.utimesSync(path.join(dir, f), later, later);
  execFileSync('node', ['scripts/dashboard.mjs', '--write'], { cwd: dir, encoding: 'utf8', timeout: 120000 });
  return dir;
}

describeBash('k2230: закрытие своей итерации при чужом открытом замере', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('открытый замер другого кодера на другой карточке не блокирует iteration-close', () => {
    makeCleanProject();
    const r = run(['--card', 'k2', '--retro', 'ретро k2230', ...BASE, '--observation', 'x', '--stages-na', 'таймер не запускался', '--owner-ok', 'владелец: этапы не применимы']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/guard --strict чист/);
  });

  it('ownerApprovals.enabled=false: --stages-na с --owner-ok отклоняется с причиной', () => {
    makeCleanProject({ ownerApprovals: false });
    const r = run(['--card', 'k2', '--retro', 'ретро k4599', ...BASE, '--observation', 'x', '--stages-na', 'таймер не запускался', '--owner-ok', 'владелец: этапы не применимы']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/обходы выключены настройкой ownerApprovals/);
    expect(r.out).toMatch(/ЭТАПЫ НЕ СНЯТЫ/);
  });

  it('--no-hypothesis с разрешением владельца: итерация закрыта, обе строки в ретро', () => {
    makeCleanProject();
    const r = run(['--card', 'k2', '--retro', 'ретро k2498', ...BASE, '--no-hypothesis', 'пул исчерпан', '--owner-ok', 'владелец: можно без H', '--stages-na', 'таймер не запускался']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/guard --strict чист/);
    const retro = fs.readFileSync(path.join(dir, 'tasks', 'retro-log.md'), 'utf8');
    expect(retro).toMatch(/- Без гипотезы: пул исчерпан/);
    expect(retro).toMatch(/- Владелец разрешил: владелец: можно без H/);
  });
});

describeBash('k2501: обязательный минимум метрики и автосбор', () => {
  const BASE_MIN = BASE;
  const BASE_NO_REVIEW = BASE.filter((x, i) => !(i >= 2 && i <= 3)); 
  const BASE_NO_FILES = BASE.filter((x, i) => !(i >= 4 && i <= 7)); 
  const BASE_NO_GATES_MODEL = ['--t-code', '10', '--t-review', '5', '--files', '2', '--lines', '12', '--rounds', '1', '--kind', 'tech'];
  const write = (name, text) => fs.writeFileSync(path.join(dir, name), text, 'utf8');

  beforeEach(() => { dir = null; });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('неполная метрика: exit 1, одна строка «чего нет и как дать», журналы не тронуты', () => {
    makeProject();
    const before = snapshot();
    const r = run(['--card', 'k2', '--retro', 'ретро', '--observation', 'x', '--dry-run']);
    expect(r.code).toBe(1);
    const errorLines = r.out.split('\n').filter((l) => l.includes('МЕТРИКА НЕПОЛНАЯ'));
    expect(errorLines).toHaveLength(1);
    expect(errorLines[0]).toMatch(/--na "<поле>: причина"/);
    for (const field of ['t-code', 't-review', 'files', 'lines', 'rounds', 'gates', 'kind']) expect(errorLines[0]).toContain(field);
    expect(r.out).toContain('model=m/x');
    expect(snapshot().retro).toBe(before.retro);
    expect(snapshot().metrics).toBe(before.metrics);
    expect(snapshot().cycle).toBe(before.cycle);
  });

  it('--review-na закрывает t-review причиной', () => {
    makeProject();
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE_NO_REVIEW, '--review-na', 'ревью не было', '--observation', 'x', '--dry-run']);
    expect(r.code).not.toBe(4);
    expect(r.out).toContain('t-review: ревью не было');
    expect(r.out).not.toMatch(/--t-review /);
  });

  it('--stages-na без причины - exit 4', () => {
    makeProject();
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE_MIN, '--observation', 'x', '--stages-na', '--dry-run']);
    expect(r.code).toBe(4);
    expect(r.out).toMatch(/--stages-na требует причину/);
  });

  it('--stages-na с причиной: причина в ретро и в заметке метрики', () => {
    makeProject();
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE_MIN, '--observation', 'x', '--stages-na', 'таймер не запускался', '--dry-run']);
    expect(r.out).toContain('- Этапы не сняты: таймер не запускался');
    expect(r.out).toContain('--stages-na');
  });

  it('без этапов и без разрешения владельца закрытие запрещено', () => {
    makeProject();
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), '', 'utf8');
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE_MIN, '--observation', 'x', '--stages-na', 'старый бриф', '--dry-run']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/ЭТАПЫ НЕ СНЯТЫ/);
  });

  it('t-review собирается из finish ревьюера в metrics-raw', () => {
    makeProject();
    const extra = [
      JSON.stringify({ kind: 'start', ts: '2026-12-13T11:00:00Z', agent: 'rev', card: 'k2', role: 'reviewer', model: 'm/x', brief: 'b.md' }),
      JSON.stringify({ kind: 'finish', ts: '2026-12-13T11:07:00Z', agent: 'rev', card: 'k2', role: 'reviewer', total_min: 7 }),
      '',
    ].join('\n');
    fs.appendFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), extra, 'utf8');
    const later = new Date(Date.now() + 60_000);
    for (const f of ['tasks/metrics-log.md', 'tasks/retro-log.md']) fs.utimesSync(path.join(dir, f), later, later);
    const r = run(['--card', 'k2', '--retro', 'ретро', '--t-code', '10', '--files', '2', '--lines', '12', '--rounds', '1', '--gates', '2', '--model', 'm/x', '--kind', 'tech', '--observation', 'x', '--dry-run']);
    expect(r.out).toContain('--t-review 7');
  });

  it('t-review и rounds собираются из tasks/reviews.jsonl по карточке', () => {
    makeProject();
    write('tasks/reviews.jsonl', [
      { at: '2026-12-13T10:00:00Z', card: 'k2', verdict: 'block' },
      { at: '2026-12-13T10:14:00Z', card: 'k2', verdict: 'approve' },
      { at: '2026-12-13T11:00:00Z', card: 'k9', verdict: 'approve' },
    ].map((x) => JSON.stringify(x)).join('\n') + '\n');
    const r = run(['--card', 'k2', '--retro', 'ретро', '--t-code', '10', '--files', '2', '--lines', '12', '--gates', '2', '--model', 'm/x', '--kind', 'tech', '--observation', 'x', '--dry-run']);
    expect(r.out).toContain('--t-review 14');
    expect(r.out).toContain('--rounds 2');
    expect(r.out).not.toContain('--t-review 0');
  });

  it('gates и model собираются из tasks/metrics-raw.jsonl', () => {
    makeProject();
    write('tasks/metrics-raw.jsonl', [
      { kind: 'start', ts: '2026-12-13T10:00:00Z', card: 'k2', agent: 'a', model: 'sub/x' },
      { kind: 'stage', ts: '2026-12-13T10:05:00Z', agent: 'a', name: 'gates', sec: 120 },
      { kind: 'stage', ts: '2026-12-13T10:06:00Z', agent: 'a', name: 'gates', sec: 60 },
      { kind: 'start', ts: '2026-12-13T11:00:00Z', card: 'k9', agent: 'b', model: 'other/y' },
      { kind: 'stage', ts: '2026-12-13T11:05:00Z', agent: 'b', name: 'gates', sec: 60 },
    ].map((x) => JSON.stringify(x)).join('\n') + '\n');
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE_NO_GATES_MODEL, '--observation', 'x', '--dry-run']);
    expect(r.out).toContain('--gates 2');
    expect(r.out).toContain('--model sub/x');
    expect(r.out).not.toContain('other/y');
  });

  it('flakes собираются из e2e/flakes.json', () => {
    makeProject();
    fs.mkdirSync(path.join(dir, 'e2e'), { recursive: true });
    write('e2e/flakes.json', JSON.stringify({ quarantine: [{ test: 'a' }, { test: 'b' }] }));
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE_MIN, '--observation', 'x', '--dry-run']);
    expect(r.out).toContain('--flakes 2');
  });

  it('files и lines собираются из git по коммитам карточки с --auto-scan', () => {
    makeProject();
    write('note.txt', 'одна строка\n');
    execFileSync(bashPath(), ['-lc', 'git add -A && git commit -q -m "k2: правка"'], { cwd: dir, encoding: 'utf8' });
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE_NO_FILES, '--auto-scan', '--observation', 'x', '--dry-run']);
    expect(r.out).toContain('[auto-scan] коммитов 1');
    expect(r.out).toMatch(/--files 1/);
    expect(r.out).toMatch(/--lines 1/);
  });

  it('явное значение сильнее автосбора', () => {
    makeProject();
    write('tasks/reviews.jsonl', [
      { at: '2026-12-13T10:00:00Z', card: 'k2', verdict: 'block' },
      { at: '2026-12-13T10:14:00Z', card: 'k2', verdict: 'approve' },
    ].map((x) => JSON.stringify(x)).join('\n') + '\n');
    const r = run(['--card', 'k2', '--retro', 'ретро', '--t-code', '10', '--files', '2', '--lines', '12', '--gates', '2', '--model', 'm/x', '--kind', 'tech', '--t-review', '7', '--rounds', '1', '--observation', 'x', '--dry-run']);
    expect(r.out).toContain('--t-review 7');
    expect(r.out).toContain('--rounds 1');
    expect(r.out).not.toContain('--t-review 14');
  });

  it('значение и --review-na одного поля вместе - exit 4', () => {
    makeProject();
    const r = run(['--card', 'k2', '--retro', 'ретро', ...BASE_MIN, '--review-na', 'и значение есть', '--observation', 'x', '--dry-run']);
    expect(r.code).toBe(4);
    expect(r.out).toMatch(/одновременно/);
  });

  it('полный замер закрывается без флагов: значения из metrics-raw, reviews и коммита среза', () => {
    makeProject();
    write('tasks/metrics-raw.jsonl', [
      { kind: 'start', ts: '2026-12-13T10:00:00Z', agent: 'a', card: 'k2', role: 'coder', model: 'm/x' },
      { kind: 'stage', ts: '2026-12-13T10:05:00Z', agent: 'a', name: 'implement', sec: 600 },
      { kind: 'stage', ts: '2026-12-13T10:20:00Z', agent: 'a', name: 'gates', sec: 120 },
      { kind: 'finish', ts: '2026-12-13T10:30:00Z', agent: 'a', card: 'k2', role: 'coder', start_ts: '2026-12-13T10:00:00Z', total_min: 20, work_min: 18, task_kind: 'tech' },
    ].map((x) => JSON.stringify(x)).join('\n') + '\n');
    write('tasks/reviews.jsonl', [
      { at: '2026-12-13T10:00:00Z', card: 'k2', verdict: 'block' },
      { at: '2026-12-13T10:14:00Z', card: 'k2', verdict: 'approve' },
    ].map((x) => JSON.stringify(x)).join('\n') + '\n');
    write('scripts/auto-note.txt', 'одна строка\n');
    execFileSync(bashPath(), ['-lc', 'git add scripts/auto-note.txt && git commit -q -m "k2: правка среза"'], { cwd: dir, encoding: 'utf8' });
    const later = new Date(Date.now() + 60_000);
    for (const f of ['tasks/metrics-log.md', 'tasks/retro-log.md']) fs.utimesSync(path.join(dir, f), later, later);
    write('scripts/guard.mjs', 'process.exit(0);');
    const r = run(['--card', 'k2', '--retro', 'ретро', '--observation', 'x', '--dry-run']);
    expect(r.code, r.out).toBe(0);
    for (const part of ['--t-code 20', '--t-review 14', '--files 1', '--lines 1', '--rounds 2', '--gates 1', '--model m/x', '--kind tech']) expect(r.out).toContain(part);
    expect(r.out).not.toContain('--na');
  });

  it('t-code и model берутся от кодера, а не от ревьюера', () => {
    makeProject();
    write('tasks/metrics-raw.jsonl', [
      { kind: 'start', ts: '2026-12-13T10:00:00Z', agent: 'a', card: 'k2', role: 'coder', model: 'm/x' },
      { kind: 'stage', ts: '2026-12-13T10:05:00Z', agent: 'a', name: 'gates', sec: 60 },
      { kind: 'finish', ts: '2026-12-13T10:30:00Z', agent: 'a', card: 'k2', role: 'coder', total_min: 30 },
      { kind: 'start', ts: '2026-12-13T10:40:00Z', agent: 'rev', card: 'k2', role: 'reviewer', model: 'rev/y' },
      { kind: 'finish', ts: '2026-12-13T10:47:00Z', agent: 'rev', card: 'k2', role: 'reviewer', total_min: 7 },
    ].map((x) => JSON.stringify(x)).join('\n') + '\n');
    const r = run(['--card', 'k2', '--retro', 'ретро', '--t-review', '5', '--files', '2', '--lines', '12', '--rounds', '1', '--gates', '1', '--kind', 'tech', '--observation', 'x', '--dry-run']);
    expect(r.out).toContain('--t-code 30');
    expect(r.out).toContain('--model m/x');
    expect(r.out).not.toContain('--t-code 7');
    expect(r.out).not.toContain('rev/y');
  });
});
