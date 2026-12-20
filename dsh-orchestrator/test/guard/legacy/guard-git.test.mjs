// Тесты git-правил scripts/guard.mjs: журналы, дерево, инжект, коммит без k-id, мусор доски.
// Это правила, которые чаще всего дают ЛОЖНЫЕ срабатывания (и тогда коммиты блокируются зря)
// и ЛОЖНЫЕ пропуски (и тогда дрейф копится незамеченным). Каждый тест — мини-репо с коммитом.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyScriptsFixture, projectFixture } from '../../../testlib/fixtures.mjs';
import { commitRepo, initRepo } from '../../../testlib/repo-fixture.mjs';
import { openStore } from '../../../lib/store/index.mjs';
import { importJournals } from '../../../lib/services/iteration-journal.mjs';
import { afterEach, beforeEach, it } from 'node:test';
import { expect } from '../../../testlib/expect.mjs';

import { bashPath, describeBash } from '../../../testlib/test-bash.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const fixture = projectFixture({ root: ROOT, id: import.meta.url });
const GUARD_SCRIPTS = ['guard.mjs', 'guard-test-stub.mjs', 'guard-test-stub-legacy.txt', 'iterations.mjs', 'hypotheses.mjs', 'drift.mjs', 'metrics-report.mjs', 'feedback-verify.mjs', 'coder-pool.mjs', 'mode-guard.mjs', 'process-budget.mjs', 'install-hooks.mjs', 'check-staged-scope.mjs', 'worktree.mjs', 'migrate-to-store.mjs', 'worktree-lease.mjs', 'check-coverage-include.mjs', 'dep-budget.json', 'dup-budget.json', 'lint-budget.json', 'lint-budget-debt.json', 'process-budget.json', 'coverage-include-legacy.txt', 'confirmed-rules.json', 'knip-budget.json', 'coverage-baseline.json'];
let dir = null;

function sh(cmd) {
  return execFileSync(bashPath(), ['-lc', cmd], { cwd: dir, encoding: 'utf8' });
}

// createdAt обязателен store-схеме: без него migrate-to-store отказывает и guard видит пустую доску.
// Оценка - в полях карточки (k5928), note её больше не хранит.
const CARD = (id, columnId = 'c1') => ({ id, columnId, title: id, note: `Задача: tasks/${id}.md`, complexity: 2, estimateMinutes: 10, comments: [], images: [], createdAt: '2026-12-01T00:00:00.000Z' });
const START = (card, agent, extra = {}) => ({
  kind: 'start', ts: new Date().toISOString(), card, agent, role: 'coder',
  model: 'provider/model', brief: 'tmp/brief-' + agent + '.md', estimate_min: 10, complexity: 2, ...extra,
});
const POOL = { size: 2, members: ['coder-1', 'coder-2'], approvedBy: 'owner', date: '2026-12-13', worktreePolicy: 'all-coders' };

function makeProject({ cards = [CARD('k1')], commitMsg = 'k1: base', extraFiles = {}, journalAfter = true, cycle = '', inject = '', retro = '## Итерация 1 · k1\nx\n', raw = [], pool = null, statuses = {} } = {}) {
  dir = fixture.reset('guard-git', (d) => {
    fs.mkdirSync(path.join(d, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(d, 'tasks'), { recursive: true });
    fs.mkdirSync(path.join(d, 'src'), { recursive: true });
    copyScriptsFixture(d, GUARD_SCRIPTS);
    // Реестр правил - вход правила «инжект», а не свойство проекта: живой файл растёт
    // (H5 уже стало правилом доставки), и тесты «подтверждённая H не в инжекте» ломались
    // бы сами по себе (k5999). Фикстура объявляет пустой реестр явно.
    fs.writeFileSync(path.join(d, 'scripts', 'confirmed-rules.json'), '{"rules":[]}\n', 'utf8');
    initRepo(d, 'base');
  }).dir;
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({ schemaVersion: 6, completedColumnId: 'c4', columns: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }], labels: [], cards }), 'utf8');
  for (const c of cards) fs.writeFileSync(path.join(dir, 'tasks', `${c.id}.md`), `Status: ${statuses[c.id] ?? 'READY'}\n`, 'utf8');
  if (pool) {
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'coder-pool.json'), JSON.stringify(pool), 'utf8');
  }
  fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), cycle, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), retro, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| дата | карточка |\n|---|---|\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), raw.map((r) => JSON.stringify(r)).join('\n') + (raw.length ? '\n' : ''), 'utf8');
  fs.writeFileSync(path.join(dir, 'scripts', 'inject-template.md'), inject || 'Ревизия инжекта после итерации: 1\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'export const a = 1;\n', 'utf8');
  for (const [rel, body] of Object.entries(extraFiles)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, body, 'utf8');
  }
  commitRepo(dir, commitMsg);
  execFileSync('node', ['scripts/install-hooks.mjs'], { cwd: dir, encoding: 'utf8' });
  // Рантайм читает доску из store: тестовая доска импортируется тем же migrate-to-store,
  // что и в жизни (как в guard.test.mjs). Без этого guard видит пустую bootstrap-доску.
  try {
    fs.appendFileSync(path.join(dir, '.git', 'info', 'exclude'), '\n.dsh/\n');
    execFileSync('node', ['scripts/migrate-to-store.mjs', '--apply'], { cwd: dir, encoding: 'utf8', timeout: 60000 });
  } catch { /* доска не мигрирует - guard увидит пустую доску и это заметно в тесте */ }
  const t = journalAfter ? new Date(Date.now() + 60_000) : new Date(Date.now() - 60_000);
  for (const f of ['tasks/metrics-log.md', 'tasks/retro-log.md', 'tasks/improvement-cycle.md']) {
    try {
      fs.utimesSync(path.join(dir, f), t, t);
    } catch {
      continue;
    }
  }
  return dir;
}

/** Журналы файлов -> store перед guard: рантайм читает только store (k5887). */
function seedJournals() {
  const file = path.join(dir, '.dsh', 'orchestrator.db');
  if (!dir || !fs.existsSync(file)) return;
  let store;
  try { store = openStore({ file }); } catch { return; }
  try { importJournals({ store, root: dir }); } catch { /* store сломан намеренно */ } finally { store.close(); }
}

function guard(args = []) {
  seedJournals();
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/guard.mjs', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

describeBash('guard.mjs: git-правила', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('worktree позади main: отдельная диагностика с числом коммитов и командой sync (k4191)', () => {
    makeProject({ cards: [CARD('k1')] });
    sh('git branch -M main');
    const wtBase = fs.mkdtempSync(path.join(os.tmpdir(), 'gguard-wt-'));
    const wt = path.join(wtBase, 'wt-probe');
    const q = (p) => '"' + p.replace(/\\/g, '/') + '"';
    try {
      sh('git worktree add -q -b probe ' + q(wt));
      sh('echo later >> src/a.ts && git add -A && git commit -q --no-verify -m "k1: later"');
      const inWt = () => {
        seedJournals();
        try {
          return execFileSync('node', ['scripts/guard.mjs', '--json'], { cwd: wt, encoding: 'utf8', timeout: 60000 });
        } catch (e) {
          return `${e.stdout || ''}${e.stderr || ''}`;
        }
      };
      const before = JSON.parse(inWt());
      expect((before.notes || []).join(' ')).toMatch(/worktree отстал от main на 1 коммит/);
      expect((before.notes || []).join(' ')).toMatch(/node scripts\/worktree\.mjs sync probe/);
      const sync = execFileSync('node', ['scripts/worktree.mjs', 'sync', 'probe'], { cwd: dir, encoding: 'utf8' });
      expect(sync).toMatch(/отставание 1 -> 0/);
      const after = JSON.parse(inWt());
      expect((after.notes || []).join(' ')).not.toMatch(/worktree отстал/);
    } finally {
      fs.rmSync(wtBase, { recursive: true, force: true });
    }
  });

  it('Done-карточка без записи в журнале метрик → косяк «итерации» (k2157: сверка по Done, не по mtime)', () => {
    makeProject({ cards: [{ ...CARD('k1', 'c4'), completedAt: new Date().toISOString() }] });
    const past = new Date(Date.now() - 120_000);
    fs.utimesSync(path.join(dir, 'tasks', 'retro-log.md'), past, past);
    fs.utimesSync(path.join(dir, 'tasks', 'metrics-log.md'), past, past);
    // k2429 сгруппировал проблемы одной карточки: правило в строке «Правило: ревью+итерации+доска»,
    // поэтому проверяем машинный контракт --json, а не подстроку после «Правило:».
    const r = guard(['--json']);
    const j = JSON.parse(r.out.trim().split('\n').at(-1));
    const problem = j.problems.find((p) => (p.rules ?? [p.rule]).includes('итерации'));
    expect(problem).toBeTruthy();
    expect(problem.text).toMatch(/Done без итерации/);
  });

  it('Done-карточка с записью в журнале метрик → косяка «итерации» нет', () => {
    makeProject({ cards: [{ ...CARD('k1', 'c4'), completedAt: new Date().toISOString() }] });
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| 2026-12-12 | k1 | 10 |\n', 'utf8');
    const r = guard();
    expect(r.out).not.toMatch(/Правило:\s*итерации/);
  });

  it('последний коммит кода без номера карточки → косяк', () => {
    makeProject({ commitMsg: 'правки без номера' });
    const r = guard();
    expect(r.out).toMatch(/последний коммит кода без номера карточки/);
  });

  it('коммит с номером карточки — не косяк', () => {
    makeProject({ commitMsg: 'k1: нормальное сообщение' });
    const r = guard();
    expect(r.out).not.toMatch(/без номера карточки/);
  });

  it('мусорный файл доски в корне → косяк «дерево»', () => {
    makeProject();
    fs.writeFileSync(path.join(dir, '.dsh-kanban.json.corrupt-2026-12-12T00-00-00'), '{"broken"', 'utf8');
    const r = guard();
    expect(r.out).toMatch(/мусорные файлы доски/);
  });

  it('подтверждённая H из АРХИВА не в инжекте → косяк «инжект» (после чистки реестра)', () => {
    makeProject({
      cycle: '',
      inject: 'Ревизия инжекта после итерации: 1\n',
      extraFiles: { 'tasks/archive/improvement-cycle-history.md': '| H5 | 12.12 | г | п | подтверждена |\n' },
    });
    const r = guard();
    expect(r.out).toMatch(/Правило:\s*инжект/);
    expect(r.out).toMatch(/H5/);
  });

  it('ревизия отстала, но все подтверждённые H в инжекте → косяка нет (без церемонии)', () => {
    makeProject({
      cycle: '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n| H5 | 12.12 | г | п | подтверждена |\n',
      inject: 'Гипотезы в инжекте: H5\nРевизия инжекта после итерации: 1\n',
      retro: '## Итерация 10 · k1\nx\n',
    });
    const r = guard();
    expect(r.out).not.toMatch(/Правило:\s*инжект/);
    expect(r.out).toMatch(/правка ради номера не нужна/);
  });

  it('подтверждённая гипотеза не в инжекте → косяк «инжект»', () => {
    makeProject({
      cycle: '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n| H5 | 12.12 | г | п | подтверждена: n=4 |\n',
      inject: 'Ревизия инжекта после итерации: 1\n',
    });
    const r = guard();
    expect(r.out).toMatch(/Правило:\s*инжект/);
    expect(r.out).toMatch(/H5/);
  });
});

describeBash('guard.mjs: перегрузка дерева', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('больше 30 незакоммиченных файлов кода → косяк дерева', () => {
    makeProject();
    for (let i = 0; i < 32; i++) fs.writeFileSync(path.join(dir, 'src', `f${i}.ts`), `export const v${i} = ${i};\n`, 'utf8');
    const r = guard();
    expect(r.out).toMatch(/незакоммиченных файлов кода/);
  });
});

describeBash('k2230: у каждого кодера своя итерация', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  const twoAgents = () =>
    makeProject({
      cards: [CARD('k1', 'c3'), CARD('k2', 'c2')],
      statuses: { k1: 'REVIEW', k2: 'IN_PROGRESS' },
      raw: [START('k2', 'alien')],
      pool: POOL,
      retro: '## Итерация 1 · k1\nx\nпростой обоснован до 2099-01-01T00:00:00Z: тест\n',
    });


  it('k2529: dispatch без создания агента → косяк «агенты» (задание ушло в пустоту)', () => {
    makeProject({
      cards: [CARD('k1', 'c2')],
      statuses: { k1: 'IN_PROGRESS' },
      raw: [START('k1', 'ghost')],
      pool: POOL,
      extraFiles: { 'tmp/dispatch-ghost.json': JSON.stringify({ agent: 'ghost', card: 'k1', at: new Date().toISOString() }) },
      retro: '## Итерация 1 · k1\nx\nпростой обоснован до 2099-01-01T00:00:00Z: тест\n',
    });
    const r = guard();
    expect(r.out).toMatch(/задание отправлено, но агент не создан: ghost/);
  });

  it('k2529: старый ack от прошлого запуска того же имени не маскирует отсутствие агента', () => {
    makeProject({
      cards: [CARD('k1', 'c2')],
      statuses: { k1: 'IN_PROGRESS' },
      raw: [START('k1', 'ghost')],
      pool: POOL,
      extraFiles: {
        'tmp/dispatch-ghost.json': JSON.stringify({ agent: 'ghost', card: 'k1', at: new Date().toISOString() }),
        'tmp/spawned-ghost.json': JSON.stringify({ agent: 'ghost', card: 'k0-old', at: '2026-01-01T00:00:00.000Z' }),
      },
      retro: '## Итерация 1 · k1\nx\nпростой обоснован до 2099-01-01T00:00:00Z: тест\n',
    });
    const r = guard();
    expect(r.out).toMatch(/задание отправлено, но агент не создан: ghost/);
  });

  it('k2529: тот же dispatch с ack от созданного агента → косяка нет', () => {
    makeProject({
      cards: [CARD('k1', 'c2')],
      statuses: { k1: 'IN_PROGRESS' },
      raw: [START('k1', 'ghost')],
      pool: POOL,
      extraFiles: {
        'tmp/dispatch-ghost.json': JSON.stringify({ agent: 'ghost', card: 'k1', at: new Date().toISOString() }),
        'tmp/spawned-ghost.json': JSON.stringify({ agent: 'ghost', card: 'k1', session: 'ses_test', at: new Date().toISOString() }),
      },
      retro: '## Итерация 1 · k1\nx\nпростой обоснован до 2099-01-01T00:00:00Z: тест\n',
    });
    const r = guard();
    expect(r.out).not.toMatch(/задание отправлено, но агент не создан/);
  });

  it('анти-заморозка: финиш Done-карточки старше 2ч без строки метрики — косяк «итерации»', () => {
    const old = new Date(Date.now() - 3 * 3600_000).toISOString();
    makeProject({
      cards: [{ ...CARD('k1', 'c4'), completedAt: new Date().toISOString() }],
      statuses: { k1: 'DONE' },
      raw: [
        START('k1', 'ghost', { ts: old }),
        { kind: 'finish', ts: old, start_ts: old, card: 'k1', agent: 'ghost', role: 'coder', total_min: 5 },
      ],
    });
    const r = guard();
    expect(r.out).toMatch(/финиши без закрытой итерации/);
  });

  it('k5944: пауза и продолжение в In Progress не дают «журналы замерли»', () => {
    const old = new Date(Date.now() - 3 * 3600_000).toISOString();
    const recent = new Date(Date.now() - 5 * 60_000).toISOString();
    makeProject({
      cards: [CARD('k5887', 'c2')],
      statuses: { k5887: 'IN_PROGRESS' },
      pool: POOL,
      raw: [
        START('k5887', 'coder-old', { ts: old }),
        { kind: 'finish', ts: old, start_ts: old, card: 'k5887', agent: 'coder-old', role: 'coder', total_min: 5, paused: true },
        START('k5887', 'coder-new', { ts: recent }),
      ],
    });
    const r = guard();
    expect(r.out).not.toMatch(/финиши без закрытой итерации/);
  });

  it('k5944: легаси-финиш карточки в работе с открытым замером — не заморозка', () => {
    const old = new Date(Date.now() - 3 * 3600_000).toISOString();
    const recent = new Date(Date.now() - 5 * 60_000).toISOString();
    makeProject({
      cards: [CARD('k5887', 'c2')],
      statuses: { k5887: 'IN_PROGRESS' },
      pool: POOL,
      raw: [
        START('k5887', 'coder-old', { ts: old }),
        { kind: 'finish', ts: old, start_ts: old, card: 'k5887', agent: 'coder-old', role: 'coder', total_min: 5 },
        START('k5887', 'coder-new', { ts: recent }),
      ],
    });
    const r = guard();
    expect(r.out).not.toMatch(/финиши без закрытой итерации/);
  });

  it('открытый замер чужого агента на другой карточке не даёт drift-проблему при закрытии k1', () => {
    twoAgents();
    const r = guard(['--closing-card', 'k1']);
    expect(r.out).not.toMatch(/Правило:\s*дрейф/);
    expect(r.out).not.toMatch(/открытых стартов/);
  });

  it('k3946: живой открытый замер не блокирует коммит (без --closing-card)', () => {
    twoAgents();
    const r = guard();
    expect(r.out).not.toMatch(/Правило:\s*дрейф/);
    expect(r.out).toMatch(/дрейф: открытые замеры живых агентов \(1\)/);
  });

  it('k3946: живой замер на ЗАКРЫВАЕМОЙ карточке не замечание (iteration-close сам предупредит)', () => {
    twoAgents();
    const r = guard(['--closing-card', 'k2']);
    expect(r.out).not.toMatch(/Правило:\s*дрейф/);
    expect(r.out).toMatch(/дрейф: открытые замеры живых агентов \(1\)/);
  });

  it('k3946: мёртвый старт по-прежнему красный', () => {
    makeProject({
      cards: [CARD('k1', 'c3'), CARD('k2', 'c2')],
      statuses: { k1: 'REVIEW', k2: 'IN_PROGRESS' },
      raw: [START('k2', 'alien', { ts: new Date(Date.now() - 40 * 60000).toISOString() })],
      pool: POOL,
      retro: '## Итерация 1 · k1\nx\nпростой обоснован до 2099-01-01T00:00:00Z: тест\n',
    });
    const r = guard();
    expect(r.out).toMatch(/Правило:\s*дрейф/);
    expect(r.out).toMatch(/мёртвых стартов без finish: 1/);
  });

  it('просроченный чужой замер не блокирует закрытие, но виден обычному guard', () => {
    makeProject({
      cards: [CARD('k1', 'c3'), CARD('k2', 'c2')],
      statuses: { k1: 'REVIEW', k2: 'IN_PROGRESS' },
      raw: [START('k2', 'alien', { ts: new Date(Date.now() - 40 * 60000).toISOString() })],
      pool: POOL,
      retro: '## Итерация 1 · k1\nx\nпростой обоснован до 2099-01-01T00:00:00Z: тест\n',
    });
    const closing = guard(['--closing-card', 'k1']);
    expect(closing.out).not.toMatch(/замеры без движения/);
    const normal = guard();
    expect(normal.out).toMatch(/замеры без движения[^\n]*alien/);
  });
});

describeBash('k5891: правило «новая гипотеза/наблюдение на итерацию» снято', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('итерация без H и без «Владелец разрешил» не даёт замечания о гипотезах', () => {
    makeProject({ cycle: '', retro: '## Итерация 1 · k1\nБез гипотезы: пул исчерпан\n' });
    const r = guard();
    expect(r.out).not.toMatch(/итерация 1 закрыта, а новой гипотезы или наблюдения по H нет/);
    expect(r.out).not.toMatch(/«Без гипотезы» без разрешения владельца/);
    expect(r.out).not.toMatch(/без новой гипотезы и без проверки/);
  });
});

describeBash('k2429: дедлайн открытых гипотез', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('открытая H с просроченным дедлайном → косяк «гипотезы»', () => {
    makeProject({
      cycle: [
        '| # | дата | гипотеза | предсказание | статус |',
        '|---|---|---|---|---|',
        '| H1 | 01.12 | г | п | проверяется |',
        '- Наблюдение по H1 (итерация 1): x',
      ].join('\n'),
      retro: '## Итерация 10 · k1\nx\n',
    });
    const r = guard();
    expect(r.out).toMatch(/просрочен дедлайн/);
    expect(r.out).toMatch(/H1/);
  });

  it('«нужен ещё замер, n=k» в доказательстве снимает просрочку', () => {
    makeProject({
      cycle: [
        '| # | дата | гипотеза | предсказание | метрика | статус | доказательство |',
        '|---|---|---|---|---|---|---|',
        '| H1 | 01.12 | г | п | m | проверяется | нужен ещё замер, n=1 |',
        '- Наблюдение по H1 (итерация 1): x',
      ].join('\n'),
      retro: '## Итерация 10 · k1\nx\n',
    });
    const r = guard();
    expect(r.out).not.toMatch(/просрочен дедлайн/);
  });
});

describeBash('k2566: UTF-8 BOM в отслеживаемых файлах', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  const BOM = '\uFEFF';

  it('отслеживаемый файл с BOM → косяк класса «дерево» с именем файла', () => {
    makeProject({ extraFiles: { 'notes.md': BOM + '# заметка\n' } });
    const r = guard();
    expect(r.out).toMatch(/Правило:\s*дерево/);
    expect(r.out).toMatch(/UTF-8 BOM в отслеживаемых файлах: 1 \(notes\.md\)/);
  });

  it('тот же файл без BOM → косяка нет, проверка отчитывается числом файлов', () => {
    makeProject({ extraFiles: { 'notes.md': '# заметка\n' } });
    const r = guard();
    expect(r.out).not.toMatch(/UTF-8 BOM/);
    expect(r.out).toMatch(/дерево: BOM нет в \d+ отслеживаемых файлах/);
  });

  it('неотслеживаемый файл с BOM → косяка нет (правило про tracked, как шаг CI)', () => {
    makeProject();
    fs.writeFileSync(path.join(dir, 'untracked.md'), BOM + '# черновик\n', 'utf8');
    const r = guard();
    expect(r.out).not.toMatch(/UTF-8 BOM/);
  });
});