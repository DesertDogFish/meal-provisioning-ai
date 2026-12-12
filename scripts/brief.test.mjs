// Тесты scripts/brief.mjs: что агент получает в руки.
// Главное, что уже ломалось: гипотеза цикла бралась «первая открытая» вместо «движущейся»,
// а бриф мог не нести снимок фактов (стенд, дерево) — тогда агент тратил прогон на разведку.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const TODAY = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(5, 10).split('-').reverse().join('.');
let dir = null;

function sh(cmd, cwd) {
  return execFileSync('bash', ['-lc', cmd], { cwd, encoding: 'utf8' });
}

const CARD = (id, extra = {}) => ({
  id,
  columnId: 'c1',
  title: `задача ${id}`,
  note: `Задача: tasks/t.md\nСтатус файла: READY\nТема: тест`,
  label: null,
  comments: [],
  images: [],
  ...extra,
});

function makeProject({ cards = [CARD('k1')], cycle = DEFAULT_CYCLE, inject = '[правило]\n', clean = true } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brief-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  for (const f of ['brief.mjs', 'brief-env.mjs', 'hypotheses.mjs', 'blocked-reasons.mjs']) fs.copyFileSync(path.join(ROOT, 'scripts', f), path.join(dir, 'scripts', f));
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({ cards, completedColumnId: 'c4' }), 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 't.md'), 'Status: READY\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), cycle, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), '## Итерация 10 · k1\nx\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '', 'utf8');
  fs.writeFileSync(path.join(dir, 'scripts', 'inject-template.md'), inject, 'utf8');
  fs.writeFileSync(path.join(dir, '.env'), 'JWT_SECRET=test\n', 'utf8');
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'export const a = 1;\n', 'utf8');
  sh('git init -q && git config user.email t@t && git config user.name t && git add -A && git commit -q -m base', dir);
  if (!clean) fs.writeFileSync(path.join(dir, 'src', 'dirty.ts'), 'export const d = 2;\n', 'utf8');
  return dir;
}

const REGISTRY = '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n';
// Бриф по правилу не собирается без гипотезы цикла (exit 3), поэтому по умолчанию
// в проекте есть одна «проверяется» с наблюдением на прошлой итерации.
const DEFAULT_CYCLE = REGISTRY + '| H1 | 12.12 | базовая | p | проверяется |\n- Наблюдение по H1 (итерация 9): x\n';

function runBrief({ card = 'k1', args = [] } = {}) {
  let out;
  let code = 0;
  const outPath = path.join(dir, 'brief.md');
  try {
    out = execFileSync('node', ['scripts/brief.mjs', '--card', card, '--agent', 'coder-x', '--out', outPath, '--no-ensure', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  const brief = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8') : '';
  return { code, out, brief };
}

describe('brief.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('берёт гипотезу, которую дольше всех не проверяли, а не первую по реестру', () => {
    // H1 проверялась на 10-й итерации, H2 — на 3-й: «новая в раунде» = H2
    const cycle =
      REGISTRY +
      '| H1 | 12.12 | первая | p | проверяется |\n' +
      '| H2 | 12.12 | вторая | p | проверяется |\n' +
      '- Наблюдение по H1 (итерация 10): x\n' +
      '- Наблюдение по H2 (итерация 3): x\n';
    makeProject({ cycle });
    const { brief } = runBrief();
    expect(brief).toMatch(/Гипотеза цикла: H2/);
  });

  it('бриф несёт снимок фактов (стенд, коммит, дерево)', () => {
    makeProject();
    const { brief } = runBrief();
    expect(brief).toMatch(/## Снимок фактов на/);
    expect(brief).toMatch(/стенд :8080:/);
  });

  it('грязное дерево видно в брифе, включая неотслеживаемые файлы', () => {
    // Регресс: фильтр без «??» не замечал свежие untracked-правки
    makeProject({ clean: false });
    const { brief } = runBrief();
    expect(brief).toMatch(/ГРЯЗНОЕ дерево/);
  });

  it('свежая H без наблюдений попадает в выбор, а не в «все мёртвые»', () => {
    // k2042: новая H больше не мёртвая - бриф выбирает её и не уходит в фолбэк
    const cycle = REGISTRY + `| H1 | ${TODAY} | новая | p | проверяется |\n`;
    makeProject({ cycle });
    const { brief } = runBrief();
    expect(brief).toMatch(/Гипотеза цикла: H1/);
    expect(brief).not.toMatch(/все открытые мёртвые/);
  });

  it('явный --hypothesis сильнее автоматики', () => {
    const cycle = REGISTRY + '| H1 | 12.12 | a | p | проверяется |\n| H2 | 12.12 | b | p | проверяется |\n';
    makeProject({ cycle });
    const { brief } = runBrief({ args: ['--hypothesis', 'H1'] });
    expect(brief).toMatch(/Гипотеза цикла: H1/);
    expect(brief).toMatch(/указана явно/);
  });

  it('нет карточки → exit 2', () => {
    makeProject();
    const r = runBrief({ card: 'k404' });
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/нет в доске/);
  });

  it('бриф учит читать лог стенда при ожидании', () => {
    makeProject();
    const { brief } = runBrief();
    expect(brief).toMatch(/backend\.mjs status/);
    expect(brief).toMatch(/backend\.mjs logs --tail 50/);
    expect(brief).toMatch(/2 минут/);
  });

  it('бриф требует записывать blocked с причиной и перечисляет категории', () => {
    makeProject();
    const { brief } = runBrief();
    expect(brief).toMatch(/## Блокеры \(этап blocked\)/);
    expect(brief).toMatch(/--name blocked --reason <категория>/);
    expect(brief).toMatch(/просто работал → ничего не пиши/);
    for (const r of ['env', 'docker', 'lock', 'provider', 'sandbox', 'wait', 'unknown']) {
      expect(brief).toContain(`\`${r}\``);
    }
  });

  it('маркеры инжекта попадают в бриф (полнота проверяется spawn-guard)', () => {
    makeProject({ inject: '[правило-один]\n[правило-два]\n' });
    const { brief } = runBrief();
    expect(brief).toContain('[правило-один]');
    expect(brief).toContain('[правило-два]');
  });

  it('блок «Окружение» даёт стенд, фронт, лог, креды и команды', () => {
    makeProject();
    const { brief } = runBrief();
    expect(brief).toMatch(/## Окружение/);
    expect(brief).toContain('http://localhost:5173');
    expect(brief).toContain('tmp/backend.log');
    expect(brief).toContain('ADMIN_PASSWORD');
    expect(brief).toContain('node scripts/polygon.mjs --reset');
  });

  it('typecheck по своему срезу подсказан в брифе', () => {
    makeProject();
    const { brief } = runBrief();
    expect(brief).toContain('typecheck-scope.mjs');
    expect(brief).toMatch(/--all/);
  });

  it('семантика-инвариант из шаблона инжекта доходит до брифа', () => {
    const realInject = fs.readFileSync(path.join(ROOT, 'scripts', 'inject-template.md'), 'utf8');
    makeProject({ inject: realInject });
    const { brief } = runBrief();
    expect(brief).toContain('[семантика]');
  });

  it('политика покрытия из шаблона инжекта доходит до брифа', () => {
    const realInject = fs.readFileSync(path.join(ROOT, 'scripts', 'inject-template.md'), 'utf8');
    makeProject({ inject: realInject });
    const { brief } = runBrief();
    expect(brief).toContain('[покрытие]');
    expect(brief).toMatch(/coverage-include-legacy/);
  });

  it('правило «тест проверяет эффект, а не payload» доходит до брифа', () => {
    const realInject = fs.readFileSync(path.join(ROOT, 'scripts', 'inject-template.md'), 'utf8');
    makeProject({ inject: realInject });
    const { brief } = runBrief();
    expect(brief).toContain('[эффект]');
  });
});
