// Тесты scripts/brief.mjs: что агент получает в руки и чего бриф НЕ делает.
// k2302: генерация брифа не трогает стенд - --inject-only не вызывает бэкенд вовсе.
import { afterEach, beforeEach, describe, it } from 'node:test';
import { expect } from '../../testlib/expect.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { openStore } from '../../lib/store/index.mjs';
import { seedBoardStore } from '../../testlib/seed-board-store.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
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

/** Фейковый backend.mjs: пишет вызовы в backend-calls.txt - бриф не должен его звать. */
const FAKE_BACKEND = `import fs from 'node:fs';
const cmd = process.argv[2] || 'status';
fs.appendFileSync('backend-calls.txt', cmd + '\\n');
console.log('порт 8080: не слушает | API: не отвечает (нет ответа)');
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
function runBrief(args = [], env = {}, agent = 'probe') {
  const t0 = Date.now();
  const res = spawnSync('node', ['scripts/brief.mjs', '--card', 'k1', '--agent', agent, '--out', 'brief.md', ...args], {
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

/** Настройки процесса фикстуры в store: lite-поток включён/выключен (файл рантайм не читает). */
function writeProcessConfig(liteWork = LITE_SETTINGS) {
  const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
  try {
    store.settings.set('pool.branch', 'main');
    for (const [key, value] of Object.entries(liteWork)) store.settings.set('liteWork.' + key, value);
  } finally {
    store.close();
  }
}

/** Заполнить store фикстуры слоями «Роли и Соул»: Соул владельца и вставки оркестратора. */
function seedRolePrompt(role, soul, insertions = []) {
  const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
  try {
    if (soul) store.settings.set(`role.soul.${role}`, soul);
    if (insertions.length) store.settings.set(`role.insertions.${role}`, insertions);
  } finally {
    store.close();
  }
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

  it('--inject-only: только инжект, backend не вызывается', () => {
    const r = runBrief(['--inject-only']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/Гипотеза цикла: H1/);
    expect(r.out).toMatch(/Практики \(docs\/practices\.md/);
    expect(r.calls).toEqual([]); 
    expect(r.ms).toBeLessThan(5000);
  });

  it('Соул роли и вставки оркестратора из store попадают в бриф в порядке Соул → вставки → инжект', () => {
    const soul = 'СОУЛ ВЛАДЕЛЬЦА: сначала тесты, потом код.';
    const insertions = [
      { author: 'lead', text: 'ВСТАВКА 1: не трогай чужие файлы.', ts: '2026-12-19T07:00:00.000Z' },
      { author: 'lead', text: 'ВСТАВКА 2: дифф минимальный.', ts: '2026-12-19T07:01:00.000Z' },
    ];
    seedRolePrompt('coder', soul, insertions);
    const r = runBrief([], {}, 'coder-62h');
    expect(r.code).toBe(0);
    const positions = [soul, insertions[0].text, insertions[1].text, '[правило-один]'].map((part) => r.brief.indexOf(part));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it('пустой Соул: блок Соула и вставок в брифе не выводится', () => {
    const r = runBrief([], {}, 'coder-62h');
    expect(r.code).toBe(0);
    expect(r.brief).not.toMatch(/### вставка/);
    expect(r.brief).not.toContain('СОУЛ');
    expect(r.brief).toContain('[правило-один]');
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

  it('карточка ссылается на tasks/<файл>.md, а файл перенесён в tasks/done - путь резолвится из архива', () => {
    fs.mkdirSync(path.join(dir, 'tasks', 'done', '2026-12'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tasks', 'done', '2026-12', 't.md'), 'Status: READY\nфайлы: scripts/brief.mjs\n', 'utf8');
    fs.rmSync(path.join(dir, 'tasks', 't.md'));
    const r = runBrief([]);
    expect(r.code).toBe(0);
    expect(r.brief).toContain('Файл задачи: tasks/done/2026-12/t.md');
    expect(r.brief).not.toContain('файла задачи нет на диске');
    expect(r.brief).toContain('пути «файлы:»: 1 на месте');
  });

  it('без флага берётся движущаяся гипотеза (H1), а не вторая открытая (H2)', () => {
    const r = runBrief(['--inject-only']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/Гипотеза цикла: H1/);
    expect(r.out).not.toMatch(/Гипотеза цикла: H2/);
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

  it('lite+карточка: файл задачи в tasks/done - читается оттуда, файлы среза не теряются', () => {
    writeProcessConfig();
    fs.mkdirSync(path.join(dir, 'tasks', 'done', '2026-12'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tasks', 'done', '2026-12', 't.md'), 'Status: DONE\nфайлы: a.mjs,b.mjs\n', 'utf8');
    fs.rmSync(path.join(dir, 'tasks', 't.md'));
    const r = runLite(['--card', 'k1', '--lines', '12']);
    expect(r.code).toBe(0);
    expect(r.out).not.toContain('файла задачи нет');
    expect(r.brief).toContain('Файлы среза: 2');
    expect(r.brief).toContain('- b.mjs');
  });

  it('lite+карточка: неизвестная карточка - отказ', () => {
    writeProcessConfig();
    const r = runLite(['--card', 'k404', '--files', 'a.mjs']);
    expect(r.code).toBe(2);
    expect(r.out).toContain('нет в доске');
  });
});
