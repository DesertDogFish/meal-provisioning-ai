// Тесты scripts/spawn-guard.mjs: старт агента разрешается/запрещается по фактам, а не по памяти.
// Проверяем ровно те правила, которые уже давали ложные блоки и пропуски:
//  - карточки нет в доске → запрет
//  - бриф без снимка фактов → запрет
//  - грязное дерево без изоляции → запрет, с «Изоляция: worktree» → пропуск
//  - ревьюер не блокируется изоляцией
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, it } from 'node:test';
import { expect } from '../../testlib/expect.mjs';

import { bashPath, describeBash } from '../../testlib/test-bash.mjs';
import { openStore } from '../../lib/store/index.mjs';
import { seedBoardStore } from '../../testlib/seed-board-store.mjs';
import { seedCiStatus } from '../../testlib/seed-ci-status.mjs';
import { commitRepo, initRepo } from '../../testlib/repo-fixture.mjs';
import { copyScriptsFixture, projectFixture } from '../../testlib/fixtures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const fixture = projectFixture({ root: ROOT, id: import.meta.url });
let dir = null;

function sh(cmd, cwd) {
  return execFileSync(bashPath(), ['-lc', cmd], { cwd, encoding: 'utf8' });
}

const BOARD_CARD = { id: 'k1', columnId: 'c1', title: 't', note: 'Задача: tasks/t.md', complexity: 2, estimateMinutes: 20 };

const SELF_CONTAINED_NOTE = [
  'Цель: научить spawn-guard принимать самодостаточную карточку без файла задачи.',
  'Декомпозиция: 1) проверка note; 2) тесты; 3) сообщения и комментарии.',
  'Критерий: запуск по самодостаточной карточке без ссылки на файл проходит.',
].join('\n');

/** Мини-проект: пустая доска, свежие журналы, инжект без маркеров, чистый git. */
function makeProject({ cards = [BOARD_CARD], dirty = false, timerCli = false } = {}) {
  // timerCli: настоящий agent-timer рядом со spawn-guard - для --auto-close-dead (одна команда, один писатель журнала).
  const scripts = ['spawn-guard.mjs', 'coder-pool.mjs', 'process-budget.mjs'];
  if (timerCli) scripts.push('agent-timer.mjs', 'mode-guard.mjs', 'brief-env.mjs', 'blocked-reasons.mjs');
  dir = fixture.reset('spawn-guard-' + timerCli, (d) => {
    fs.mkdirSync(path.join(d, 'tasks'), { recursive: true });
    copyScriptsFixture(d, scripts);
    initRepo(d, 'base');
  }).dir;
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({ cards, completedColumnId: 'c4' }), 'utf8');
  // Рантайм читает доску из store: импортируем фикстуру тем же путём, что и migrate-to-store.
  seedBoardStore({ boardFile: path.join(dir, '.dsh-kanban.json'), storeFile: path.join(dir, '.dsh', 'orchestrator.db') });
  fs.writeFileSync(path.join(dir, 'scripts', 'inject-template.md'), '# инжект без маркеров\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| дата | карточка |\n|---|---|\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), '## Итерация 1 · k1\nx\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), '', 'utf8');
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'export const a = 1;\n', 'utf8');
  commitRepo(dir, 'base');
  const later = new Date(Date.now() + 60_000);
  for (const f of ['tasks/metrics-log.md', 'tasks/retro-log.md', 'tasks/improvement-cycle.md']) {
    fs.utimesSync(path.join(dir, f), later, later);
  }
  if (dirty) fs.writeFileSync(path.join(dir, 'src', 'dirty.ts'), 'export const d = 2;\n', 'utf8');
  return dir;
}

/** Вердикт ревью в store - то же событие review_verdict, что пишет инструмент плагина. */
function seedReview({ card = 'k1', verdict = 'approve', commit = 'abc', reviewer = 'r1' } = {}) {
  const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
  try {
    store.events.append({ kind: 'review_verdict', cardId: card, agent: reviewer, actor: 'agent', payload: { verdict, commitRef: commit } });
  } finally {
    store.close();
  }
}

function writeBrief(content) {
  const p = path.join(dir, 'brief.md');
  fs.writeFileSync(p, content, 'utf8');
  return p;
}

const GOOD_BRIEF = [
  '# Бриф',
  '',
  '## Снимок фактов на 2026-12-12 03:00 (снят машиной)',
  '- последний коммит кода: abc123',
  '- дерево: чистое дерево',
  '',
  'Не коммить.',
].join('\n');

function run({ agent = 'coder-x', card = 'k1', brief, extraArgs = [], lite = false, liteCard = '' } = {}) {
  const args = ['scripts/spawn-guard.mjs', '--agent', agent];
  if (lite) {
    args.push('--lite');
    if (liteCard) args.push('--card', liteCard);
  } else if (card) args.push('--card', card);
  if (brief) args.push('--brief', brief);
  args.push(...extraArgs);
  // spawnSync, а не execFileSync: нужны и предупреждения в stderr при exit 0.
  const r = spawnSync('node', args, { cwd: dir, encoding: 'utf8', timeout: 60000 });
  return { code: r.status ?? 1, out: `${r.stdout || ''}${r.stderr || ''}` };
}

function writePool(data) {
  fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tmp', 'coder-pool.json'), JSON.stringify(data), 'utf8');
}

/** Старт замера; atMin - сколько минут назад он был записан (для мёртвых/долгих замеров). Возвращает ts. */
function startTimer(agent = 'coder-x', card = 'k1', model = 'test/model', role = 'coder', atMin = 0) {
  const ts = new Date(Date.now() - atMin * 60000).toISOString();
  const line = JSON.stringify({
    kind: 'start',
    ts,
    card,
    role,
    agent,
    model,
    brief: 'brief.md',
    estimate_min: 10,
  });
  fs.appendFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), line + '\n');
  return ts;
}

/** Stage-запись (движение замера) в журнал: atMin минут назад. Возвращает ts. */
function stageRecord(agent = 'coder-x', atMin = 0, name = 'implement') {
  const ts = new Date(Date.now() - atMin * 60000).toISOString();
  fs.appendFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), JSON.stringify({ kind: 'stage', ts, agent, name, sec: 60, mode: 'code' }) + '\n');
  return ts;
}

describeBash('spawn-guard.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('карточки нет в доске → запрет с понятной причиной', () => {
    makeProject();
    const b = writeBrief(GOOD_BRIEF);
    const r = run({ card: 'k404', brief: b });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/нет в доске/);
  });

  it('бриф без «Снимок фактов» → запрет (руками собранный бриф не проходит)', () => {
    makeProject();
    const b = writeBrief('# Бриф без снимка\nНе коммить.\n');
    const r = run({ brief: b });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/Снимок фактов/);
  });

  it('k5967: бриф кодера без снимка фактов не блокируется - процессные блоки не его контракт', () => {
    makeProject();
    startTimer('coder-x');
    const brief = writeBrief([
      '# Бриф: coder-x (карточка k1)',
      '',
      '## Задание (k1)',
      'починить парсер дат',
      '',
      '## Карточка k1',
      '- Изоляция: worktree D:/wt/x',
      '- границы: только свой worktree и файлы среза; чужие файлы не трогай.',
      '- тесты среза: npm test -- src/dates.test.ts',
      '- ничего не коммить, не мержить, не пушить: обвязку делает оркестратор.',
      '- отчёт: файлы (файл:строка), тесты passed/failed.',
    ].join('\n'));
    const r = run({ brief });
    expect(r.out).not.toMatch(/Снимок фактов/);
  });

  it('грязное дерево без изоляции → запрет; с «Изоляция: worktree» изоляция не мешает', () => {
    makeProject({ dirty: true });
    startTimer('coder-x');
    const clean = writeBrief(GOOD_BRIEF);
    const blocked = run({ brief: clean });
    expect(blocked.code).not.toBe(0);
    expect(blocked.out).toMatch(/незакоммиченных файлов кода/);

    const isolated = writeBrief(GOOD_BRIEF + '\nИзоляция: worktree D:/wt/x\n');
    const ok = run({ brief: isolated });
    expect(ok.out).not.toMatch(/незакоммиченных файлов кода/);
  });

  it('ревьюер: изоляция дерева не требуется', () => {
    makeProject({ dirty: true });
    startTimer('reviewer-x');
    const b = writeBrief(GOOD_BRIEF);
    const r = run({ agent: 'reviewer-x', brief: b });
    expect(r.out).not.toMatch(/незакоммиченных файлов кода/);
  });

  it('без открытого замера → запрет (метрика не потеряется)', () => {
    makeProject();
    const b = writeBrief(GOOD_BRIEF);
    const r = run({ brief: b });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/нет открытого замера/);
  });

  it('k5902: маркер инжекта из store обязателен в брифе, файловый шаблон его не подменяет', () => {
    makeProject();
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      store.injects.add({
        id: 'store-coder',
        text: 'ПРАВИЛО STORE ДЛЯ КОДЕРА',
        condition: { role: 'coder' },
        evidence: 'k5902: 1 тест',
      });
    } finally {
      store.close();
    }
    startTimer('coder-x');
    const bad = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(bad.code).not.toBe(0);
    expect(bad.out).toMatch(/нет пункта инжекта \[store-coder\] \(store\.injects\)/);
    const good = run({ brief: writeBrief(GOOD_BRIEF + '\n[store-coder] ПРАВИЛО STORE ДЛЯ КОДЕРА\n') });
    expect(good.code).toBe(0);
    expect(good.out).toMatch(/разрешён/);
  });

  it('полностью корректный запуск разрешён', () => {
    makeProject();
    startTimer('coder-x');
    const b = writeBrief(GOOD_BRIEF);
    const r = run({ brief: b });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/разрешён/);
  });

  it('пул не объявлен: печатается дефолт 2, пул сам по себе не блокирует', () => {
    makeProject();
    startTimer('coder-x');
    const b = writeBrief(GOOD_BRIEF);
    const r = run({ brief: b });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/пул: пул 2 по умолчанию/);
  });

  it('объявленный пул 1: второй кодер с карточкой в работе блокируется', () => {
    makeProject({
      cards: [BOARD_CARD, { id: 'k2', columnId: 'c2', title: 't2', note: 'Задача: tasks/t.md' }],
    });
    writePool({ size: 1, members: ['coder-x'], reviewer: 1, approvedBy: 'owner', date: '2026-12-12', worktreePolicy: 'all-coders' });
    startTimer('coder-x', 'k1');
    startTimer('coder-y', 'k2');
    const b = writeBrief(GOOD_BRIEF);
    const r = run({ brief: b });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/лимит 1 кодера/);
  });

  it('карточка In Progress без замера блокирует новый старт (владелец: красное = exit 1)', () => {
    makeProject({
      cards: [BOARD_CARD, { id: 'k2', columnId: 'c2', title: 't2', note: 'Задача: tasks/t.md' }],
    });
    startTimer('coder-x', 'k1');
    const b = writeBrief(GOOD_BRIEF);
    const r = run({ brief: b });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/In Progress без открытого замера: k2/);
  });

  it('pool all-coders: кодер без worktree блокируется даже на чистом дереве', () => {
    makeProject();
    writePool({ size: 2, members: ['coder-x', 'coder-y'], reviewer: 1, approvedBy: 'owner', date: '2026-12-12', worktreePolicy: 'all-coders' });
    startTimer('coder-x');
    const b = writeBrief(GOOD_BRIEF);
    const r = run({ brief: b });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/worktreePolicy all-coders/);
  });

  it('k3670: модель вне объявленной смеси пула — запрет с подсказкой свободного слота', () => {
    makeProject();
    writePool({ size: 1, members: ['coder-1'], models: { 'coder-1': 'declared/model' }, reviewer: 1, approvedBy: 'owner', date: '2026-12-14', worktreePolicy: '' });
    startTimer('coder-1b');
    const r = run({ agent: 'coder-1b', brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/модель test\/model \(агент coder-1b\) не объявлена в пуле/);
    expect(r.out).toMatch(/свободен слот на declared\/model/);
  });

  it('красный CI не блокирует карточку dep-гейта (ci-red), блокирует продукт', () => {
    const depCard = { id: 'k1', columnId: 'c1', title: 'components → api: 16 рёбер → 0 (границы слоёв)', note: 'Задача: tasks/dep-components-to-api.md', complexity: 5, estimateMinutes: 120 };
    makeProject({ cards: [depCard] });
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    seedCiStatus({ dir, status: { red: true, jobs: ['Frontend Tests'], sha: head, at: new Date().toISOString() } });
    startTimer('coder-x');
    const okRun = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(okRun.out).toMatch(/первый слот отдан починке CI/);
    expect(okRun.out).not.toMatch(/продуктовая карточка не стартует/);
  });

  it('pool all-coders: «Изоляция: worktree» в брифе снимает запрет', () => {
    makeProject();
    writePool({ size: 2, members: ['coder-x', 'coder-y'], reviewer: 1, approvedBy: 'owner', date: '2026-12-12', worktreePolicy: 'all-coders' });
    startTimer('coder-x');
    const b = writeBrief(GOOD_BRIEF + '\nИзоляция: worktree D:/wt/x\n');
    const r = run({ brief: b });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/разрешён/);
  });
});

describeBash('k3670: старт по смеси моделей пула, имя агента — только метка', () => {
  const SAVANT = 'sub/subq-savant-1.4';
  const DEEPSEEK = 'opencode-go/deepseek-v4.1-flash';
  const MIX_POOL = {
    size: 3,
    members: ['coder-1', 'coder-2', 'coder-3'],
    models: { 'coder-1': SAVANT, 'coder-2': SAVANT, 'coder-3': DEEPSEEK },
    reviewer: 1,
    approvedBy: 'owner',
    date: '2026-12-15',
    worktreePolicy: 'all-coders',
  };
  const isolatedBrief = () => writeBrief(GOOD_BRIEF + '\nИзоляция: worktree D:/wt/x\n');

  it('3 суб-старта → третий отклонён, подсказка про свободный DeepSeek-слот', () => {
    makeProject();
    writePool(MIX_POOL);
    startTimer('coder-1', 'k1', SAVANT);
    startTimer('coder-2b', 'k1', SAVANT);
    startTimer('coder-3aa', 'k1', SAVANT);
    const r = run({ agent: 'coder-3aa', card: 'k1', brief: isolatedBrief() });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/модель sub\/subq-savant-1\.4 занята сверх объявленного: 3\/2/);
    expect(r.out).toMatch(/свободен слот на opencode-go\/deepseek-v4\.1-flash/);
  });

  it('2 sub + 1 DS → ок; имя агента не определяет слот (coder-2ab на DeepSeek)', () => {
    makeProject();
    writePool(MIX_POOL);
    startTimer('coder-1a', 'k1', SAVANT);
    startTimer('coder-2', 'k1', SAVANT);
    startTimer('coder-2ab', 'k1', DEEPSEEK);
    const r = run({ agent: 'coder-2ab', card: 'k1', brief: isolatedBrief() });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/разрешён/);
    expect(r.out).toMatch(/модели: sub\/subq-savant-1\.4 2\/2, opencode-go\/deepseek-v4\.1-flash 1\/1/);
    expect(r.out).toMatch(/смесь: sub\/subq-savant-1\.4 ×2, opencode-go\/deepseek-v4\.1-flash ×1/);
  });

  it('DS дважды → второй отклонён, подсказка про свободный sub-слот', () => {
    makeProject();
    writePool(MIX_POOL);
    startTimer('coder-3', 'k1', DEEPSEEK);
    startTimer('coder-1', 'k1', DEEPSEEK);
    const r = run({ agent: 'coder-1', card: 'k1', brief: isolatedBrief() });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/модель opencode-go\/deepseek-v4\.1-flash занята сверх объявленного: 2\/1/);
    expect(r.out).toMatch(/свободен слот на sub\/subq-savant-1\.4/);
  });
});

describeBash('k2147: Review без approve', () => {
  it('карточка в Review без approve - старт запрещён', () => {
    makeProject({ cards: [{ ...BOARD_CARD, columnId: 'c3' }] });
    const r = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(r.out).toMatch(/Review без approve/);
  });

  it('карточка в Review с approve - правило не блокирует', () => {
    makeProject({ cards: [{ ...BOARD_CARD, columnId: 'c3' }] });
    seedReview({ card: 'k1' });
    const r = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(r.out).not.toMatch(/Review без approve/);
  });

  it('approve только в tasks/reviews.jsonl больше не считается: источник - store', () => {
    makeProject({ cards: [{ ...BOARD_CARD, columnId: 'c3' }] });
    fs.writeFileSync(path.join(dir, 'tasks', 'reviews.jsonl'), '{"card":"k1","reviewer":"r1","verdict":"approve","commit":"abc"}\n', 'utf8');
    const r = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(r.out).toMatch(/Review без approve/);
  });

  it('ревьюер стартует на Review-карточке без approve: approve выдаёт он сам (k2230)', () => {
    makeProject({ cards: [{ ...BOARD_CARD, columnId: 'c3' }] });
    startTimer('review-1', 'k1');
    const r = run({ agent: 'review-1', brief: writeBrief(GOOD_BRIEF) });
    expect(r.out).not.toMatch(/Review без approve/);
  });
});

describeBash('k2187: сбой доски - fail-closed', () => {
  it('битая доска не даёт запустить кодера', () => {
    makeProject();
    // Источник рантайма - store: ломаем именно его (с WAL-хвостами), файл доски больше не читается.
    for (const f of ['orchestrator.db', 'orchestrator.db-wal', 'orchestrator.db-shm']) {
      fs.rmSync(path.join(dir, '.dsh', f), { force: true });
    }
    fs.writeFileSync(path.join(dir, '.dsh', 'orchestrator.db'), 'не sqlite', 'utf8');
    const r = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/доска не читается/);
  });
});

describeBash('k2171: маркер брифа', () => {
  it('tmp/brief-*.md без маркера - запрет', () => {
    makeProject();
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    const p = path.join(dir, 'tmp', 'brief-x.md');
    fs.writeFileSync(p, GOOD_BRIEF, 'utf8');
    const r = run({ brief: p });
    expect(r.out).toMatch(/маркер/);
  });

  it('tmp/brief-*.md с маркером - не ругается', () => {
    makeProject();
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    const p = path.join(dir, 'tmp', 'brief-x.md');
    fs.writeFileSync(p, 'сгенерировано brief.mjs\n' + GOOD_BRIEF, 'utf8');
    const r = run({ brief: p });
    expect(r.out).not.toMatch(/маркер/);
  });
});

describeBash('k2277: ревью-первым - при Review больше лимита новый код не стартует', () => {
  const inReview = (n) => Array.from({ length: n }, (_, i) => ({ ...BOARD_CARD, id: `r${i + 1}`, columnId: 'c3' }));
  const writeSettings = (limit) => {
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'worker-settings.json'), JSON.stringify({ reviewWipLimit: limit, reviewFirst: true, approvedBy: 'owner', date: '2026-12-13' }), 'utf8');
  };

  it('Review=3 при лимите 2 - старт на новой карточке запрещён', () => {
    makeProject({ cards: [BOARD_CARD, ...inReview(3)] });
    writeSettings(2);
    const r = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(r.out).toMatch(/возьми ревью/);
  });

  it('Review=2 при лимите 2 - старт разрешён', () => {
    makeProject({ cards: [BOARD_CARD, ...inReview(2)] });
    writeSettings(2);
    startTimer();
    const r = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).toBe(0);
  });

  it('Review=5, но старт на карточке из Review - разрешён', () => {
    makeProject({ cards: [BOARD_CARD, ...inReview(5)] });
    writeSettings(2);
    seedReview({ card: 'r1', reviewer: 'x' });
    startTimer('coder-x', 'r1');
    const r = run({ card: 'r1', brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).toBe(0);
  });

  it('агент review-1 не блокируется правилом', () => {
    makeProject({ cards: [BOARD_CARD, ...inReview(3)] });
    writeSettings(2);
    startTimer('review-1', 'k1', 'test/model', 'reviewer');
    const r = run({ agent: 'review-1', brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).toBe(0);
  });
});



describeBash('k2230: свежесть журналов подтверждается записью итерации', () => {
  it('коммит кода после журналов, но итерация записана - mtime не блокирует', () => {
    makeProject();
    fs.appendFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| 2026-12-13 | k1 | 10 |\n', 'utf8');
    fs.appendFileSync(path.join(dir, 'src', 'a.ts'), '// k1\n', 'utf8');
    sh('git add -A && git commit -q -m "k1: код итерации"', dir);
    const past = new Date(Date.now() - 120_000);
    for (const f of ['tasks/metrics-log.md', 'tasks/retro-log.md']) fs.utimesSync(path.join(dir, f), past, past);
    startTimer('coder-x');
    const r = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(r.out).not.toMatch(/старше последнего коммита кода/);
    expect(r.code).toBe(0);
  });

  it('карточка без оценки в полях — запуск запрещён', () => {
    makeProject({ cards: [{ ...BOARD_CARD, complexity: null, estimateMinutes: null }] });
    startTimer('coder-x');
    const r = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/нет оценки/);
  });

  it('k5928: карточка с полями complexity/estimateMinutes — запуск без строки оценки в note разрешён', () => {
    makeProject({ cards: [{ id: 'k1', columnId: 'c1', title: 't', note: SELF_CONTAINED_NOTE, complexity: 4, estimateMinutes: 30 }] });
    startTimer('coder-x');
    const r = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(r.out).not.toMatch(/нет оценки/);
    expect(r.code).toBe(0);
  });

  it('k5896: гипотеза цикла в брифе — архивный механизм, запуск запрещён до пересборки брифа', () => {

    makeProject();
    startTimer('coder-x');
    const brief = writeBrief([...GOOD_BRIEF.split('\n'), 'Гипотеза цикла: H999'].join('\n'));
    const r = run({ brief });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/экспорт-архив/);
  });

  it('без указателя на docs/practices.md при живом файле практик — запрет', () => {
    makeProject();
    fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'docs', 'practices.md'), '# Практики\n\n## Активные\n\n- [process] п — доказательство (k1, 1) · 01.01\n\n## Кандидаты\n', 'utf8');
    startTimer('coder-x');
    const r = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/docs\/practices\.md/);
  });

  it('открытые флейки сверх лимита блокируют обычную карточку, но не флейк-фикс', () => {
    const quarantine = Array.from({ length: 6 }, (_, i) => ({ test: 'M-' + i, reason: 'флейк', date: '2026-12-13' }));
    const writeFlakes = () => {
      fs.mkdirSync(path.join(dir, 'e2e'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'e2e', 'flakes.json'), JSON.stringify({ quarantine }), 'utf8');
    };
    makeProject();
    writeFlakes();
    startTimer('coder-x');
    const blocked = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(blocked.code).not.toBe(0);
    expect(blocked.out).toMatch(/открытых флейков 6/);
    makeProject({ cards: [{ ...BOARD_CARD, title: 'Флейки: починить карантин' }] });
    writeFlakes();
    startTimer('coder-x');
    const allowed = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(allowed.out).not.toMatch(/открытых флейков 6/);
  });

  it('k3576: ci-red карточка стартует при флейках сверх лимита — флейк-гейт не применяется', () => {
    const ciCard = { id: 'k3295', columnId: 'c2', title: 'CI: починить красный Frontend Tests', note: 'Задача: tasks/ci-red.md', complexity: 3, estimateMinutes: 40 };
    makeProject({ cards: [ciCard] });
    fs.mkdirSync(path.join(dir, 'e2e'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'e2e', 'flakes.json'), JSON.stringify({ quarantine: Array.from({ length: 6 }, (_, i) => ({ test: 'M-' + i, reason: 'флейк', date: '2026-12-13' })) }), 'utf8');
    sh('git add -A; git commit -q -m flakes', dir);
    startTimer('coder-x', 'k3295');
    const r = run({ card: 'k3295', brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/открытых флейков 6/);
    expect(r.out).toMatch(/CI\/гейт-карточка k3295, флейк-гейт не применяется/);
  });

  it('k3576: продуктовая карточка при тех же флейках по-прежнему блокируется', () => {
    const productCard = { id: 'k3296', columnId: 'c1', title: 'новая фича экрана', note: 'Задача: tasks/feature.md', complexity: 3, estimateMinutes: 40 };
    makeProject({ cards: [productCard] });
    fs.mkdirSync(path.join(dir, 'e2e'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'e2e', 'flakes.json'), JSON.stringify({ quarantine: Array.from({ length: 6 }, (_, i) => ({ test: 'M-' + i, reason: 'флейк', date: '2026-12-13' })) }), 'utf8');
    sh('git add -A; git commit -q -m flakes', dir);
    startTimer('coder-x', 'k3296');
    const r = run({ card: 'k3296', brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/открытых флейков 6/);
    expect(r.out).not.toMatch(/не применяется/);
  });

  it('k3576: смешанный случай — продуктовая карточка в работе, ci-red старт блокируется', () => {
    const ciCard = { id: 'k3295', columnId: 'c1', title: 'CI: починить красный Frontend Tests', note: 'Задача: tasks/ci-red.md', complexity: 3, estimateMinutes: 40 };
    const workingProduct = { id: 'k3296', columnId: 'c2', title: 'новая фича экрана', note: 'Задача: tasks/feature.md', complexity: 3, estimateMinutes: 40 };
    makeProject({ cards: [ciCard, workingProduct] });
    fs.mkdirSync(path.join(dir, 'e2e'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'e2e', 'flakes.json'), JSON.stringify({ quarantine: Array.from({ length: 6 }, (_, i) => ({ test: 'M-' + i, reason: 'флейк', date: '2026-12-13' })) }), 'utf8');
    sh('git add -A; git commit -q -m flakes', dir);
    startTimer('coder-y', 'k3296');
    startTimer('coder-x', 'k3295');
    const r = run({ card: 'k3295', brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/открытых флейков 6/);
    expect(r.out).not.toMatch(/не применяется/);
  });

  it('k1 не считается записанной из-за k10: граница id, mtime старше - блок', () => {
    makeProject();
    fs.appendFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| 2026-12-13 | k10 | 10 |\n', 'utf8');
    fs.appendFileSync(path.join(dir, 'src', 'a.ts'), '// k1\n', 'utf8');
    sh('git add -A && git commit -q -m "k1: код итерации"', dir);
    const past = new Date(Date.now() - 120_000);
    for (const f of ['tasks/metrics-log.md', 'tasks/retro-log.md']) fs.utimesSync(path.join(dir, f), past, past);
    // k5887: журнал итераций читается из store - строка k10 с прошедшим временем живёт там,
    // а запись k1 (граница id) не появляется: свежесть падает на mtime строки store.
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      store.journals.iterations.add({
        date: '2026-12-13', card: 'k10', tCode: '10', ts: past.toISOString(),
      });
    } finally {
      store.close();
    }
    startTimer('coder-x');
    const r = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(r.out).toMatch(/старше последнего коммита кода/);
    expect(r.code).not.toBe(0);
  });
});

describeBash('k4400: lite-поток без карточки', () => {
  const LITE_SETTINGS = { enabled: true, skipPlan: true, skipReview: true, brief: 'minimal', nonUiOnly: true, maxFiles: 3, maxLines: 40 };
  const LITE_BRIEF = [
    'сгенерировано brief.mjs',
    '# Бриф: coder-x · lite (без карточки)',
    '',
    '## Задание',
    'починить падающий парсер дат в отчёте',
    '',
    '## Файлы среза',
    'Файлы среза: 2 · строк: 12',
    '- scripts/a.mjs',
    '- scripts/b.mjs',
    '',
    '## Правила кодинга',
    '- К1. Одна ответственность за срез; мёртвый код не оставляем.',
    '',
    'Ничего не коммить: пришли отчёт - коммит и мерж делает оркестратор.',
  ].join('\n');
  const writeConfig = (liteWork = LITE_SETTINGS) => {
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      store.settings.set('pool.branch', 'main');
      for (const [key, value] of Object.entries(liteWork)) store.settings.set('liteWork.' + key, value);
    } finally {
      store.close();
    }
  };

  it('enabled: lite-бриф без карточки разрешён', () => {
    makeProject();
    writeConfig();
    startTimer('coder-x', 'lite-coder-x');
    const r = run({ lite: true, brief: writeBrief(LITE_BRIEF), extraArgs: ['--worktree', 'D:/wt/x'] });
    expect(r.code).toBe(0);
    expect(r.out).toContain('lite: запуск coder-x разрешён без карточки');
    expect(r.out).not.toContain('нет в доске');
  });

  it('enabled=false: lite запрещён, прежний путь без карточки тоже', () => {
    makeProject();
    writeConfig({ ...LITE_SETTINGS, enabled: false });
    startTimer('coder-x', 'lite-coder-x');
    const brief = writeBrief(LITE_BRIEF);
    const liteRun = run({ lite: true, brief });
    expect(liteRun.code).not.toBe(0);
    expect(liteRun.out).toContain('liteWork выключен');
    const normal = run({ card: '', brief });
    expect(normal.code).not.toBe(0);
    expect(normal.out).toContain('нет в доске');
  });

  it('UI-файл в срезе запрещает lite', () => {
    makeProject();
    writeConfig();
    startTimer('coder-x', 'lite-coder-x');
    const brief = writeBrief(LITE_BRIEF.replace('- scripts/b.mjs', '- src/components/Button.tsx'));
    const r = run({ lite: true, brief });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain('только для не-UI');
  });

  it('объём больше maxLines запрещает lite', () => {
    makeProject();
    writeConfig();
    startTimer('coder-x', 'lite-coder-x');
    const brief = writeBrief(LITE_BRIEF.replace('строк: 12', 'строк: 41'));
    const r = run({ lite: true, brief });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain('maxLines');
  });

  it('ссылка на skills/ в lite-брифе запрещена', () => {
    makeProject();
    writeConfig();
    startTimer('coder-x', 'lite-coder-x');
    const brief = writeBrief(LITE_BRIEF.replace('## Правила кодинга', '## Правила кодинга\nсм. skills/testing.md'));
    const r = run({ lite: true, brief });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain('skills/');
  });

  it('lite с карточкой: доска и замер на карточке - запуск разрешён', () => {
    makeProject();
    writeConfig();
    startTimer('coder-x', 'k1');
    const r = run({ lite: true, liteCard: 'k1', brief: writeBrief(LITE_BRIEF), extraArgs: ['--worktree', 'D:/wt/x'] });
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain('разрешён по карточке k1');
    expect(r.out).toContain('не объявляет «файлы:»');
  });

  it('lite с карточкой без замера - запрет', () => {
    makeProject();
    writeConfig();
    const r = run({ lite: true, liteCard: 'k1', brief: writeBrief(LITE_BRIEF), extraArgs: ['--worktree', 'D:/wt/x'] });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain('нет открытого замера');
  });

  it('lite с карточкой: замер на другой карточке - запрет', () => {
    makeProject();
    writeConfig();
    startTimer('coder-x', 'k2');
    const r = run({ lite: true, liteCard: 'k1', brief: writeBrief(LITE_BRIEF), extraArgs: ['--worktree', 'D:/wt/x'] });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/по карточке k2, а не k1/);
  });

  it('lite с карточкой: бриф называет карточку - запрет', () => {
    makeProject();
    writeConfig();
    startTimer('coder-x', 'k1');
    const r = run({ lite: true, liteCard: 'k1', brief: writeBrief(LITE_BRIEF + '\nсм. k1'), extraArgs: ['--worktree', 'D:/wt/x'] });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain('называет карточку k1');
  });

  it('lite с карточкой: файл вне «файлы:» карточки - запрет', () => {
    makeProject();
    writeConfig();
    fs.writeFileSync(path.join(dir, 'tasks', 't.md'), 'Status: IN_PROGRESS\nфайлы: scripts/other.mjs\n', 'utf8');
    startTimer('coder-x', 'k1');
    const r = run({ lite: true, liteCard: 'k1', brief: writeBrief(LITE_BRIEF), extraArgs: ['--worktree', 'D:/wt/x'] });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/вне списка «файлы:» карточки/);
  });

  it('k5900: lite с самодостаточной карточкой без tasks-файла - запуск разрешён', () => {
    makeProject({ cards: [{ id: 'k1', columnId: 'c1', title: 't', note: SELF_CONTAINED_NOTE, complexity: 3, estimateMinutes: 30 }] });
    writeConfig();
    startTimer('coder-x', 'k1');
    const r = run({ lite: true, liteCard: 'k1', brief: writeBrief(LITE_BRIEF), extraArgs: ['--worktree', 'D:/wt/x'] });
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain('разрешён по карточке k1');
    expect(r.out).toMatch(/без tasks-файла/);
  });
});

describeBash('k5900: самодостаточная карточка без ссылки на файл задачи', () => {
  it('полное описание в note (≥160 символов, цель/декомпозиция/критерий) - запуск разрешён', () => {
    makeProject({ cards: [{ id: 'k1', columnId: 'c1', title: 't', note: SELF_CONTAINED_NOTE, complexity: 3, estimateMinutes: 30 }] });
    startTimer('coder-x');
    const r = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/разрешён/);
    expect(r.out).not.toMatch(/нет самодостаточного описания/);
  });

  it('пустая note без ссылки на файл - отказ', () => {
    makeProject({ cards: [{ ...BOARD_CARD, note: '' }] });
    startTimer('coder-x');
    const r = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/нет самодостаточного описания в note/);
  });

  it('короткая note без ссылки на файл - отказ', () => {
    makeProject({ cards: [{ ...BOARD_CARD, note: 'Цель: коротко\nОценка: C2 · 20 мин' }] });
    startTimer('coder-x');
    const r = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/нет самодостаточного описания в note/);
  });

  it('длинная note без цели/декомпозиции/критерия - отказ', () => {
    makeProject({ cards: [{ ...BOARD_CARD, note: 'просто текст ' + 'а'.repeat(160) + '\nОценка: C2 · 20 мин' }] });
    startTimer('coder-x');
    const r = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/нет самодостаточного описания в note/);
  });
});

describeBash('k3964: потолок CI-резерва при repairBypass и явная категория', () => {
  const repair = (id, columnId) => ({
    id,
    columnId,
    title: 'CI: починить красный гейт',
    note: 'Задача: tasks/ci-red.md\nКатегория: process',
    complexity: 2,
    estimateMinutes: 20,
  });
  const POOL_1 = { size: 1, members: ['coder-x'], reviewer: 1, approvedBy: 'owner', date: '2026-12-17', worktreePolicy: '' };

  it('в пределах пула+резерва: repairBypass разрешает старт и печатает числа', () => {
    makeProject({ cards: [repair('k1', 'c1'), repair('k2', 'c2')] });
    writePool(POOL_1);
    startTimer('coder-x', 'k1');
    startTimer('coder-y', 'k2');
    const r = run({ card: 'k1', brief: writeBrief(GOOD_BRIEF), extraArgs: ['--worktree', 'D:/wt/x'] });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/сверх пула 1\/1/);
  });

  it('сверх потолка (пул+резерв): отказ с числами', () => {
    makeProject({ cards: [repair('k1', 'c1'), repair('k2', 'c2'), repair('k3', 'c2'), repair('k4', 'c2')] });
    writePool(POOL_1);
    startTimer('coder-x', 'k1');
    startTimer('coder-y', 'k2');
    startTimer('coder-z', 'k3');
    startTimer('coder-w', 'k4');
    const r = run({ card: 'k1', brief: writeBrief(GOOD_BRIEF), extraArgs: ['--worktree', 'D:/wt/x'] });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/сверх пула 3 > CI-резерва 1/);
  });

  it('явная product-категория перебивает текст ci-red: обхода нет, красный CI блокирует', () => {
    const product = {
      id: 'k1',
      columnId: 'c1',
      title: 'CI: красный Frontend Tests',
      note: 'Задача: tasks/feature.md\nКатегория: product',
      complexity: 2,
      estimateMinutes: 20,
    };
    makeProject({ cards: [product] });
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    seedCiStatus({ dir, status: { red: true, jobs: ['Frontend Tests'], sha: head, at: new Date().toISOString() } });
    startTimer('coder-x', 'k1');
    const r = run({ card: 'k1', brief: writeBrief(GOOD_BRIEF), extraArgs: ['--worktree', 'D:/wt/x'] });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/продуктовая карточка не стартует/);
  });
});

describeBash('k4892: сверка путей «файлы:» с диском', () => {
  const writeTask = (filesLine) => fs.writeFileSync(path.join(dir, 'tasks', 't.md'), `# Задача\n\nФайлы среза\nфайлы: ${filesLine}\n`, 'utf8');

  it('путь на диске есть → тишина, --strict старт не блокирует', () => {
    makeProject();
    startTimer('coder-x');
    writeTask('scripts/spawn-guard.mjs');
    const r = run({ brief: writeBrief(GOOD_BRIEF), extraArgs: ['--strict'] });
    expect(r.code).toBe(0);
    expect(r.out).not.toMatch(/путь из «файлы:»/);
  });

  it('опечатка → предупреждение с кандидатом, без --strict старт разрешён', () => {
    makeProject();
    startTimer('coder-x');
    writeTask('scripts/spawn-guard.mj');
    const r = run({ brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/предупреждение: в «файлы:»/);
    expect(r.out).toMatch(/похоже на scripts\/spawn-guard\.mjs/);
  });

  it('--strict: несуществующий путь → exit 1', () => {
    makeProject();
    startTimer('coder-x');
    writeTask('scripts/spawn-guard.mj');
    const r = run({ brief: writeBrief(GOOD_BRIEF), extraArgs: ['--strict'] });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/путь из «файлы:» не существует: scripts\/spawn-guard\.mj/);
  });
});

describeBash('k3952: repairOnly снимает review-first', () => {
  const inReview = (n) => Array.from({ length: n }, (_, i) => ({ ...BOARD_CARD, id: `r${i + 1}`, columnId: 'c3' }));
  const writeSettings = (limit) => {
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'worker-settings.json'), JSON.stringify({ reviewWipLimit: limit, reviewFirst: true, approvedBy: 'owner', date: '2026-12-13' }), 'utf8');
  };
  const CI_CARD = { id: 'k3295', columnId: 'c1', title: 'CI: починить красный Frontend Tests', note: 'Задача: tasks/ci-red.md', complexity: 3, estimateMinutes: 40 };
  const PRODUCT_CARD = { id: 'k3296', columnId: 'c1', title: 'новая фича экрана', note: 'Задача: tasks/feature.md', complexity: 3, estimateMinutes: 40 };

  it('ci-red стартует при Review=3 > лимита 2 - правило не применяется', () => {
    makeProject({ cards: [CI_CARD, ...inReview(3)] });
    writeSettings(2);
    startTimer('coder-x', 'k3295');
    const r = run({ card: 'k3295', brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/review-first не применяется/);
  });

  it('продуктовая карточка при Review=3 > лимита 2 по-прежнему запрещена', () => {
    makeProject({ cards: [PRODUCT_CARD, ...inReview(3)] });
    writeSettings(2);
    startTimer('coder-x', 'k3296');
    const r = run({ card: 'k3296', brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/возьми ревью/);
    expect(r.out).not.toMatch(/review-first не применяется/);
  });

  it('смешанный случай: продуктовая в работе - ci-red старт блокируется', () => {
    makeProject({ cards: [CI_CARD, { ...PRODUCT_CARD, id: 'k3297', columnId: 'c2' }, ...inReview(3)] });
    writeSettings(2);
    startTimer('coder-y', 'k3297');
    startTimer('coder-x', 'k3295');
    const r = run({ card: 'k3295', brief: writeBrief(GOOD_BRIEF) });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/возьми ревью/);
    expect(r.out).not.toMatch(/review-first не применяется/);
  });
});

describeBash('k5678: мёртвый замер в отказе «модель занята»', () => {
  const MODEL = 'test/model';
  const ONE_MODEL_POOL = { size: 1, members: ['coder-1'], models: { 'coder-1': MODEL }, reviewer: 1, approvedBy: 'owner', date: '2026-12-18', worktreePolicy: '' };
  const isolatedBrief = () => writeBrief(GOOD_BRIEF + '\nИзоляция: worktree D:/wt/x\n');

  it('мёртвый замер предлагается с точной командой, живой - нет', () => {
    makeProject();
    writePool(ONE_MODEL_POOL);
    startTimer('coder-x', 'k1', MODEL);
    const liveTs = startTimer('coder-live', 'k8', MODEL, 'coder', 5);
    stageRecord('coder-live', 2);
    const deadTs = startTimer('coder-dead', 'k9', MODEL, 'coder', 40);
    const r = run({ brief: isolatedBrief() });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/модель test\/model занята сверх объявленного: 3\/1/);
    expect(r.out).toMatch(/живых 2, мёртвых 1/);
    expect(r.out).toContain(`node scripts/agent-timer.mjs finish --start-ts ${deadTs} --outcome FAIL`);
    expect(r.out).not.toContain(`finish --start-ts ${liveTs}`);
    expect(r.out).toMatch(/coder-dead · test\/model · k9 · идёт 40 мин · без движения 40 мин · МЁРТВЫЙ/);
    expect(r.out).toMatch(/coder-live · test\/model · k8 · идёт 5 мин · без движения 2 мин · живой/);
  });

  it('--auto-close-dead закрывает мёртвый замер, и spawn проходит', () => {
    makeProject({ timerCli: true });
    writePool(ONE_MODEL_POOL);
    startTimer('coder-x', 'k1', MODEL);
    const deadTs = startTimer('coder-dead', 'k9', MODEL, 'coder', 40);
    const r = run({ brief: isolatedBrief(), extraArgs: ['--auto-close-dead'] });
    expect(r.code).toBe(0);
    expect(r.out).toContain('--auto-close-dead: закрыт coder-dead (k9)');
    expect(r.out).toMatch(/отказ снят/);
    expect(r.out).toMatch(/разрешён/);
    const records = fs.readFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const finish = records.find((x) => x.kind === 'finish' && x.start_ts === deadTs);
    expect(finish).toBeTruthy();
    expect(finish.outcome).toBe('FAIL');
  });

  it('долгий живой прогон со свежим stage не считается мёртвым', () => {
    makeProject();
    writePool(ONE_MODEL_POOL);
    startTimer('coder-x', 'k1', MODEL);
    const longTs = startTimer('coder-long', 'k8', MODEL, 'coder', 90);
    stageRecord('coder-long', 2);
    startTimer('coder-dead', 'k9', MODEL, 'coder', 40);
    const r = run({ brief: isolatedBrief() });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/coder-long · test\/model · k8 · идёт 90 мин · без движения 2 мин · живой/);
    expect(r.out).not.toContain(`finish --start-ts ${longTs}`);
    expect(r.out).toMatch(/мёртвых 1/);
  });

  it('карточка замера в Done - мёртвый, даже если stage свежий', () => {
    makeProject({ cards: [BOARD_CARD, { ...BOARD_CARD, id: 'k9', columnId: 'c4' }] });
    writePool(ONE_MODEL_POOL);
    startTimer('coder-x', 'k1', MODEL);
    const doneTs = startTimer('coder-done', 'k9', MODEL);
    stageRecord('coder-done', 1);
    const r = run({ brief: isolatedBrief() });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/МЁРТВЫЙ: карточка k9 в (c4|done|Done)/i);
    expect(r.out).toContain(`finish --start-ts ${doneTs} --outcome FAIL`);
  });
});
