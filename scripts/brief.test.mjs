// Тесты scripts/brief.mjs: что агент получает в руки и чего бриф НЕ делает.
// k2302: генерация брифа не ждёт стенд - --inject-only не трогает бэкенд вовсе,
// ensure запускается только по --ensure и обрывается по таймауту.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { seedBoardStore } from './tests/seed-board-store.mjs';

const ROOT = process.cwd();
const REGISTRY = '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n';
const CARD = {
  id: 'k1',
  columnId: 'c1',
  title: 'задача k1',
  note: 'Задача: tasks/t.md\nОценка: C2 · 20 мин',
  label: null,
  comments: [],
  images: [],
};

/** Фейковый backend.mjs: пишет вызовы в backend-calls.txt и умеет «зависать» в ensure. */
const FAKE_BACKEND = `import fs from 'node:fs';
const cmd = process.argv[2] || 'status';
fs.appendFileSync('backend-calls.txt', cmd + '\\n');
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
if (cmd === 'status') {
  console.log(process.env.FAKE_STATUS_TEXT || 'порт 8080: не слушает | API: не отвечает (нет ответа)');
  process.exit(0);
}
if (cmd === 'ensure') {
  sleep(Number(process.env.FAKE_ENSURE_SLEEP_MS || 0));
  console.log('стенд НЕ поднялся: фейк');
  process.exit(1);
}
`;

let dir = null;

function git(...args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
}

function makeProject() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brief-'));
  fs.mkdirSync(path.join(dir, 'scripts', 'lib'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  for (const f of ['brief.mjs', 'brief-env.mjs', 'blocked-reasons.mjs', 'hypotheses.mjs', 'process-budget.mjs']) {
    fs.copyFileSync(path.join(ROOT, 'scripts', f), path.join(dir, 'scripts', f));
  }
  fs.cpSync(path.join(ROOT, 'scripts', 'lib'), path.join(dir, 'scripts', 'lib'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'scripts', 'rules'), path.join(dir, 'scripts', 'rules'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'dsh-orchestrator'), path.join(dir, 'dsh-orchestrator'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'scripts', 'backend.mjs'), FAKE_BACKEND, 'utf8');
  fs.writeFileSync(path.join(dir, 'scripts', 'inject-template.md'), '[правило-один] текст правила\n[не-коммить] **Не коммить**\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 't.md'), 'Status: READY\n', 'utf8');
  fs.writeFileSync(
    path.join(dir, 'tasks', 'improvement-cycle.md'),
    REGISTRY +
      '| H1 | 12.12 | базовая | p | проверяется |\n' +
      '| H2 | 12.12 | вторая открытая | p | проверяется |\n' +
      '| H3 | 12.12 | закрытая | p | подтверждена |\n' +
      '- Наблюдение по H1 (итерация 9): x\n' +
      '- Наблюдение по H2 (итерация 10): y\n',
    'utf8',
  );
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), '## Итерация 10 · k1\nx\n', 'utf8');
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({ cards: [CARD], completedColumnId: 'c4' }), 'utf8');
  // Рантайм читает доску из store: фикстура импортируется до первого запуска брифа.
  seedBoardStore({ boardFile: path.join(dir, '.dsh-kanban.json'), storeFile: path.join(dir, '.dsh', 'orchestrator.db') });
  git('init', '-q');
  git('config', 'user.email', 't@t');
  git('config', 'user.name', 't');
  git('config', 'commit.gpgsign', 'false');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
}

/** Прогон брифа в фикстуре: код, вывод, миллисекунды, вызовы фейкового backend.mjs. */
function runBrief(args = [], env = {}) {
  const t0 = Date.now();
  const res = spawnSync('node', ['scripts/brief.mjs', '--card', 'k1', '--agent', 'probe', '--out', 'brief.md', ...args], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 30000,
    env: { ...process.env, ...env },
  });
  const code = res.status ?? (res.error ? 1 : 0);
  const out = `${res.stdout || ''}${res.stderr || ''}`;
  const ms = Date.now() - t0;
  const briefPath = path.join(dir, 'brief.md');
  const brief = fs.existsSync(briefPath) ? fs.readFileSync(briefPath, 'utf8') : '';
  const callsPath = path.join(dir, 'backend-calls.txt');
  const calls = fs.existsSync(callsPath) ? fs.readFileSync(callsPath, 'utf8').trim().split('\n').filter(Boolean) : [];
  return { code, out, ms, brief, calls };
}

const LITE_SETTINGS = { enabled: true, skipPlan: true, skipReview: true, brief: 'minimal', nonUiOnly: true, maxFiles: 3, maxLines: 40 };

/** process-config.json фикстуры: lite-поток включён/выключен. */
function writeProcessConfig(liteWork = LITE_SETTINGS) {
  fs.writeFileSync(path.join(dir, 'scripts', 'process-config.json'), JSON.stringify({ pool: { branch: 'main' }, liteWork }), 'utf8');
}

/** Прогон lite-брифа: без --card, только задание/файлы/правила. */
function runLite(args = []) {
  const res = spawnSync('node', ['scripts/brief.mjs', '--lite', '--agent', 'probe', '--out', 'brief.md', ...args], { cwd: dir, encoding: 'utf8', timeout: 30000 });
  const code = res.status ?? (res.error ? 1 : 0);
  const out = `${res.stdout || ''}${res.stderr || ''}`;
  const briefPath = path.join(dir, 'brief.md');
  const brief = fs.existsSync(briefPath) ? fs.readFileSync(briefPath, 'utf8') : '';
  return { code, out, brief };
}

describe('brief.mjs', () => {
  beforeEach(() => {
    makeProject();
  });
  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    dir = null;
  });

  it('--inject-only: только файлы, стенд не спрашивается', () => {
    const r = runBrief(['--inject-only'], { FAKE_ENSURE_SLEEP_MS: '5000' });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/Гипотеза цикла: H1/);
    expect(r.out).toMatch(/Практики \(docs\/practices\.md/);
    expect(r.calls).toEqual([]); 
    expect(r.ms).toBeLessThan(5000);
  });

  it('блок отчёта «Теория для проверки»: 4 поля в каждом брифе', () => {
    const r = runBrief([]);
    expect(r.code).toBe(0);
    expect(r.brief).toContain('### Теория для проверки');
    for (const label of ['наблюдал', 'объясняет', 'как проверить', 'если подтвердится']) {
      expect(r.brief).toContain('- ' + label + ':');
    }
    expect(r.brief).toContain('мерить:');
  });

  it('явная гипотеза вне реестра — отказ до сборки брифа (кейс H68)', () => {
    const r = runBrief(['--inject-only', '--hypothesis', 'H999']);
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/нет в реестре/);
  });

  it('явная закрытая гипотеза — отказ exit 3 с причиной и подсказкой', () => {
    const r = runBrief(['--inject-only', '--hypothesis', 'H3']);
    expect(r.code).toBe(3);
    expect(r.out).toMatch(/H3 не открыта \(статус подтверждена\)/);
    expect(r.out).toMatch(/hypotheses\.mjs/);
    expect(r.brief).toBe('');
  });

  it('явная открытая гипотеза — бриф собирается и помечает её явной', () => {
    const r = runBrief(['--hypothesis', 'H2']);
    expect(r.code).toBe(0);
    expect(r.brief).toMatch(/Гипотеза цикла: H2/);
    expect(r.brief).toMatch(/указана явно/);
  });

  it('без флага берётся движущаяся гипотеза (H1), а не вторая открытая (H2)', () => {
    const r = runBrief(['--inject-only']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/Гипотеза цикла: H1/);
    expect(r.out).not.toMatch(/Гипотеза цикла: H2/);
  });

  it('обычный бриф не поднимает стенд без --ensure', () => {
    const r = runBrief([], { FAKE_ENSURE_SLEEP_MS: '5000' });
    expect(r.code).toBe(0);
    expect(r.calls).toEqual(['status']); 
    expect(r.brief).toMatch(/НЕ поднят/);
    expect(r.brief).toMatch(/--ensure/);
    expect(r.ms).toBeLessThan(3000);
  });

  it('--no-ensure принимается как no-op: старые вызовы не падают', () => {
    const r = runBrief(['--no-ensure'], { FAKE_ENSURE_SLEEP_MS: '5000' });
    expect(r.code).toBe(0);
    expect(r.calls).toEqual(['status']);
  });

  it('--ensure: зависший стенд обрывается по таймауту с честным сообщением', () => {
    const r = runBrief(['--ensure'], { FAKE_ENSURE_SLEEP_MS: '10000', BRIEF_ENSURE_TIMEOUT_SEC: '1' });
    expect(r.code).toBe(0);
    expect(r.calls).toContain('ensure');
    expect(r.out).toMatch(/стенд не поднялся за 1 с, бриф собран без него/);
    expect(r.brief).toMatch(/НЕ ПОДНЯЛСЯ за 1 с/);
    expect(r.ms).toBeLessThan(6000);
  });

  it('обычный бриф на живом стенде: снимок «поднят», ensure не нужен', () => {
    const r = runBrief([], { FAKE_STATUS_TEXT: 'порт 8080: pid 1 | API: отвечает' });
    expect(r.code).toBe(0);
    expect(r.brief).toMatch(/стенд :8080: поднят/);
    expect(r.calls).toEqual(['status']);
  });

  it('блок «Правила среза»: контракт + режимы из --mode и строка отчёта', () => {
    const r = runBrief(['--mode', 'code,tests']);
    expect(r.code).toBe(0);
    expect(r.brief).toMatch(/## Правила среза: code, tests · всего \d+ \(контракт \d+ \+ режимы \d+\)/);
    expect(r.brief).toMatch(/Режим code:/);
    expect(r.brief).toMatch(/Режим tests:/);
    expect(r.brief).toMatch(/- code-1\. /);
    expect(r.brief).toMatch(/- tests-1\. /);
    expect(r.brief).toMatch(/- правила: \d+ · соблюдены: /);
  });

  it('команда этапов в отчёте требует --mode из брифа (k3007)', () => {
    const r = runBrief(['--mode', 'code']);
    expect(r.code).toBe(0);
    expect(r.brief).toMatch(/agent-timer\.mjs stage[^\n]*--mode code/);
  });

  it('неизвестный режим: предупреждение, профильных правил нет', () => {
    const r = runBrief(['--mode', 'teleport']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/неизвестные режимы teleport/);
    expect(r.brief).toMatch(/## Правила среза: только общий контракт · всего 6/);
    expect(r.brief).toMatch(/ВНИМАНИЕ: неизвестный режим teleport/);
    expect(r.brief).not.toMatch(/Режим code:/);
  });

  it('lite: только задание, файлы и правила текстом - без skills, карточки и гипотезы', () => {
    writeProcessConfig();
    const r = runLite(['--task-text', 'починить падающий парсер дат в отчёте', '--files', 'a.mjs,b.mjs', '--lines', '12', '--branch', 'coder-x']);
    expect(r.code).toBe(0);
    expect(r.brief).toContain('починить падающий парсер дат в отчёте');
    expect(r.brief).toContain('Файлы среза: 2 · строк: 12');
    expect(r.brief).toContain('- a.mjs');
    expect(r.brief).toContain('- К1. ');
    expect(r.brief).toContain('- code-6. ');
    expect(r.brief).toContain('Не коммить в main: коммит в ветку coder-x');
    expect(r.brief).not.toContain('skills/');
    expect(r.brief).not.toMatch(/k[0-9]{3,}/);
    expect(r.brief).not.toContain('Гипотеза цикла');
    expect(r.brief).not.toContain('docs/practices');
    expect(r.brief).not.toContain('Снимок фактов');
  });

  it('lite выключен: бриф не собирается, прежнее поведение', () => {
    writeProcessConfig({ ...LITE_SETTINGS, enabled: false });
    const r = runLite(['--task-text', 'починить падающий парсер дат в отчёте', '--files', 'a.mjs']);
    expect(r.code).toBe(3);
    expect(r.out).toContain('liteWork выключен');
    expect(r.brief).toBe('');
  });

  it('lite без текста задания: отказ до записи брифа', () => {
    writeProcessConfig();
    const r = runLite(['--files', 'a.mjs']);
    expect(r.code).toBe(2);
    expect(r.out).toContain('--task-text');
  });

  it('lite без --lines: объём помечен «не указано» (spawn-guard такой бриф не пропустит)', () => {
    writeProcessConfig();
    const r = runLite(['--task-text', 'починить падающий парсер дат в отчёте', '--files', 'a.mjs']);
    expect(r.code).toBe(0);
    expect(r.brief).toContain('Файлы среза: 1 · строк: не указано');
  });

  it('lite+карточка: задание и файлы из карточки, бриф карточку не называет', () => {
    writeProcessConfig();
    fs.writeFileSync(path.join(dir, 'tasks', 't.md'), 'Status: READY\nфайлы: a.mjs,b.mjs\n', 'utf8');
    const r = runLite(['--card', 'k1', '--lines', '12']);
    expect(r.code).toBe(0);
    expect(r.brief).toContain('задача');
    expect(r.brief).toContain('Файлы среза: 2 · строк: 12');
    expect(r.brief).toContain('- a.mjs');
    expect(r.brief).not.toContain('k1');
    expect(r.brief).not.toContain('skills/');
    expect(r.brief).not.toContain('Гипотеза цикла');
  });

  it('lite+карточка без файла задачи: бриф по note, файлы из --files', () => {
    writeProcessConfig();
    fs.rmSync(path.join(dir, 'tasks', 't.md'));
    const r = runLite(['--card', 'k1', '--files', 'a.mjs']);
    expect(r.code).toBe(0);
    expect(r.out).toContain('файла задачи нет');
    expect(r.brief).toContain('Файлы среза: 1');
    expect(r.brief).not.toContain('k1');
  });

  it('lite+карточка: неизвестная карточка - отказ', () => {
    writeProcessConfig();
    const r = runLite(['--card', 'k404', '--files', 'a.mjs']);
    expect(r.code).toBe(2);
    expect(r.out).toContain('нет в доске');
  });
});
