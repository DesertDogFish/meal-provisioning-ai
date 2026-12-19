// Тесты scripts/flow.mjs: порядок план → апрув → отчёт → тесты.
// Смысл скрипта в том, что порядок НЕ держится на памяти оркестратора, поэтому проверяем
// прежде всего ЗАПРЕТЫ: нельзя апрувить без плана, нельзя сдать отчёт без чисел прогонов,
// у бага нет отдельной фазы тестов, план обязан содержать обязательные разделы.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { seedBoardStore } from './tests/seed-board-store.mjs';

const ROOT = process.cwd();
let dir = null;

function makeProject({ cards = [] } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'scripts'), path.join(dir, 'scripts'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'dsh-orchestrator'), path.join(dir, 'dsh-orchestrator'), { recursive: true });
  // Доска в рантайме - store: архивный .dsh-kanban.json только импортируется тестовым мостом.
  const boardFile = path.join(dir, '.dsh-kanban.json');
  fs.writeFileSync(boardFile, JSON.stringify({ cards }), 'utf8');
  seedBoardStore({ boardFile, storeFile: path.join(dir, '.dsh', 'orchestrator.db') });
  return dir;
}

function run(args) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/flow.mjs', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

const state = (card) => JSON.parse(fs.readFileSync(path.join(dir, 'tmp', 'flow', `${card}.json`), 'utf8'));

/** Полноценный план: файлы, шаги, риски, проверки. */
function goodPlan() {
  const f = path.join(dir, 'plan.md');
  fs.writeFileSync(f, '0. Вердикт: уже сделано? Сверил с кодом и тестами - не сделано.\nПлан\n\nПроблема: наблюдается падение на экране, причина в старом коде (src/a.ts:10)\nФайлы: src/a.ts\nШаги: 1) поправить 2) проверить\nРиски: чужие экраны\nПроверки: npm run typecheck, eslint\nКак убедишься: сценарий до/после, реальный экран\n', 'utf8');
  return f;
}

function goodReport() {
  const f = path.join(dir, 'report.md');
  fs.writeFileSync(f, 'Отчёт реализации: правка в src/a.ts (строки 10-20), поведение подтверждено. typecheck 0 ошибок, тесты 12/12 прошли, гейты 3 прогона зелёные, eslint 0.\n', 'utf8');
  return f;
}

function goodTests() {
  const f = path.join(dir, 'tests.md');
  fs.writeFileSync(f, 'Отчёт по тестам: новый набор 8/8 прошёл, полный набор 250/2010 прошёл, покрытие ok, гейты зелёные, регрессов нет.\n', 'utf8');
  return f;
}

const CARD_FEATURE = { id: 'k10', columnId: 'c1', title: 'новая функция', note: 'Задача: tasks/t.md', label: 'New Feature' };
const CARD_BUG = { id: 'k11', columnId: 'c1', title: 'баг: не работает кнопка', note: 'Задача: tasks/t.md', label: 'bug', priority: 'P2' };
const CARD_LITE = { id: 'k12', columnId: 'c1', title: 'поправить отступ и радиус', note: 'Задача: tasks/t.md' };

describe('flow.mjs: флоу и запреты', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('без --card → exit 2', () => {
    makeProject();
    expect(run(['start']).code).toBe(2);
  });

  it('start создаёт состояние и печатает запрос плана', () => {
    makeProject({ cards: [CARD_FEATURE] });
    const r = run(['start', '--card', 'k10', '--agent', 'coder-x']);
    expect(r.code).toBe(0);
    expect(state('k10').phase).toBe('plan_requested');
    expect(r.out).toMatch(/Требования к плану/);
    expect(r.out).toMatch(/0\. Вердикт: УЖЕ СДЕЛАНО\?/);
  });

  it('план без --file не принимается', () => {
    makeProject({ cards: [CARD_FEATURE] });
    run(['start', '--card', 'k10']);
    const r = run(['plan', '--card', 'k10']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/нужен --file/);
  });

  it('слишком короткий план не принимается', () => {
    makeProject({ cards: [CARD_FEATURE] });
    run(['start', '--card', 'k10']);
    const f = path.join(dir, 'short.md');
    fs.writeFileSync(f, 'коротко\n', 'utf8');
    const r = run(['plan', '--card', 'k10', '--file', f]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/слишком короткий/);
  });

  it('план без пункта 0 «вердикт: уже сделано?» отвергается', () => {
    makeProject({ cards: [CARD_FEATURE] });
    run(['start', '--card', 'k10']);
    const f = path.join(dir, 'no0.md');
    fs.writeFileSync(f, 'План\n\nПроблема: наблюдается падение (src/a.ts:10), причина в старом коде\nФайлы: src/a.ts\nШаги: 1) поправить 2) проверить\nРиски: чужие экраны\nПроверки: npm run typecheck, eslint\nКак убедишься: сценарий до/после\n', 'utf8');
    const r = run(['plan', '--card', 'k10', '--file', f]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/пункт 0/);
  });

  it('план без обязательных разделов отвергается с перечнем', () => {
    makeProject({ cards: [CARD_FEATURE] });
    run(['start', '--card', 'k10']);
    const f = path.join(dir, 'bad.md');
    fs.writeFileSync(f, 'Длинный текст без нужных слов. '.repeat(5), 'utf8');
    const r = run(['plan', '--card', 'k10', '--file', f]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/в плане нет:/);
    expect(r.out).toMatch(/какие файлы изменишь/);
    expect(r.out).toMatch(/риски/);
  });

  it('полный план принимается → plan_submitted, затем апрув → plan_approved', () => {
    makeProject({ cards: [CARD_FEATURE] });
    run(['start', '--card', 'k10']);
    expect(run(['plan', '--card', 'k10', '--file', goodPlan()]).code).toBe(0);
    expect(state('k10').phase).toBe('plan_submitted');
    expect(run(['approve', '--card', 'k10']).code).toBe(0);
    expect(state('k10').phase).toBe('plan_approved');
  });

  it('апрув без плана запрещён', () => {
    makeProject({ cards: [CARD_FEATURE] });
    run(['start', '--card', 'k10']);
    const r = run(['approve', '--card', 'k10']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/сначала план/);
  });

  it('отчёт без апрува запрещён', () => {
    makeProject({ cards: [CARD_FEATURE] });
    run(['start', '--card', 'k10']);
    run(['plan', '--card', 'k10', '--file', goodPlan()]);
    const r = run(['report', '--card', 'k10', '--file', goodReport()]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/сначала апрув плана/);
  });

  it('отчёт без чисел прогонов не принимается', () => {
    makeProject({ cards: [CARD_FEATURE] });
    run(['start', '--card', 'k10']);
    run(['plan', '--card', 'k10', '--file', goodPlan()]);
    run(['approve', '--card', 'k10']);
    const f = path.join(dir, 'nonums.md');
    fs.writeFileSync(f, 'Сделал правку в src/a.ts, всё работает, тесты прошли, гейты зелёные, проверено вручную.\n', 'utf8');
    const r = run(['report', '--card', 'k10', '--file', f]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/нет чисел прогонов/);
  });

  it('отчёт фичи → implemented и запрос тестов', () => {
    makeProject({ cards: [CARD_FEATURE] });
    run(['start', '--card', 'k10']);
    run(['plan', '--card', 'k10', '--file', goodPlan()]);
    run(['approve', '--card', 'k10']);
    const r = run(['report', '--card', 'k10', '--file', goodReport()]);
    expect(r.code).toBe(0);
    expect(state('k10').phase).toBe('implemented');
    expect(r.out).toMatch(/запрос ТЕСТОВ/);
  });

  it('у бага нет фазы тестов: отчёт сразу закрывает карточку', () => {
    makeProject({ cards: [CARD_BUG] });
    run(['start', '--card', 'k11']);
    run(['plan', '--card', 'k11', '--file', goodPlan()]);
    run(['approve', '--card', 'k11']);
    const r = run(['report', '--card', 'k11', '--file', goodReport()]);
    expect(r.code).toBe(0);
    expect(state('k11').phase).toBe('done');
    expect(r.out).toMatch(/ГОТОВО \(баг\)/);
    const t = run(['tests', '--card', 'k11', '--file', goodTests()]);
    expect(t.code).toBe(1);
    expect(t.out).toMatch(/нет фазы тестов/);
  });

  it('тесты принимаются только после отчёта реализации', () => {
    makeProject({ cards: [CARD_FEATURE] });
    run(['start', '--card', 'k10']);
    const r = run(['tests', '--card', 'k10', '--file', goodTests()]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/сначала отчёт реализации/);
  });

  it('полный путь фичи: план → апрув → отчёт → тесты → done', () => {
    makeProject({ cards: [CARD_FEATURE] });
    run(['start', '--card', 'k10']);
    run(['plan', '--card', 'k10', '--file', goodPlan()]);
    run(['approve', '--card', 'k10']);
    run(['report', '--card', 'k10', '--file', goodReport()]);
    const r = run(['tests', '--card', 'k10', '--file', goodTests()]);
    expect(r.code).toBe(0);
    expect(state('k10').phase).toBe('done');
  });

  it('режим по карточке: lite для косметики, quick для бага, full для крупного', () => {
    makeProject({ cards: [CARD_FEATURE, CARD_BUG, CARD_LITE] });
    const lite = run(['start', '--card', 'k12', '--agent', 'a']);
    expect(lite.out).toMatch(/lite|дешёв|без плана/i);
    const quick = run(['start', '--card', 'k11', '--agent', 'a']);
    expect(quick.out).toMatch(/RED|GREEN|reproduce|воспроизв/i);
    const full = run(['start', '--card', 'k10', '--agent', 'a']);
    expect(full.out).toMatch(/Требования к плану/);
  });

  it('status печатает фазу и не падает без состояния', () => {
    makeProject({ cards: [CARD_FEATURE] });
    const r = run(['status', '--card', 'k10']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/нет|не начат|флоу/i);
  });
});

describe('k2429: durable-фаза flow (tmp/flow - только кэш)', () => {
  const CARD_WORK = { id: 'k20', columnId: 'c2', title: 'в работе', note: 'Задача: tasks/t.md', priority: 'P2' };

  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  const writeTask = (body) => fs.writeFileSync(path.join(dir, 'tasks', 't.md'), body, 'utf8');
  const status = () => {
    const r = run(['status', '--card', 'k20']);
    expect(r.code, r.out).toBe(0);
    return JSON.parse(r.out);
  };

  it('без кэша: In Progress → plan_approved и недостающий отчёт', () => {
    makeProject({ cards: [CARD_WORK] });
    writeTask('# Задача\n\nStatus: IN_PROGRESS\n');
    const j = status();
    expect(j.phase).toBe('plan_approved');
    expect(j.source).toBe('reconstructed');
    expect(j.missing.join(' ')).toMatch(/отчёт реализации/);
  });

  it('без кэша: отчёт в файле задачи двигает фазу в implemented и просит тесты', () => {
    makeProject({ cards: [CARD_WORK] });
    writeTask('# Задача\n\n## Результаты\n\nСделано: guard сгруппирован, 57/57.\n');
    const j = status();
    expect(j.phase).toBe('implemented');
    expect(j.evidence.join(' ')).toMatch(/отчёт в файле задачи/);
    expect(j.missing.join(' ')).toMatch(/тесты/);
  });

  it('без кэша: Review → review и недостающий approve', () => {
    makeProject({ cards: [{ ...CARD_WORK, columnId: 'c3' }] });
    writeTask('# Задача\n\nStatus: REVIEW\n');
    const j = status();
    expect(j.phase).toBe('review');
    expect(j.missing.join(' ')).toMatch(/approve/);
  });

  it('approve в tasks/reviews.jsonl закрывает фазу, даже если колонка отстала', () => {
    makeProject({ cards: [CARD_WORK] });
    writeTask('# Задача\n\nStatus: IN_PROGRESS\n');
    fs.writeFileSync(path.join(dir, 'tasks', 'reviews.jsonl'), JSON.stringify({ card: 'k20', reviewer: 'r1', verdict: 'approve', commit: 'abc1234' }) + '\n', 'utf8');
    const j = status();
    expect(j.phase).toBe('done');
    expect(j.evidence.join(' ')).toMatch(/approve/);
    expect(j.missing.join(' ')).toMatch(/Done/);
  });

  it('устаревший кэш не откатывает durable-фазу', () => {
    makeProject({ cards: [{ ...CARD_WORK, columnId: 'c4' }] });
    fs.mkdirSync(path.join(dir, 'tmp', 'flow'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'flow', 'k20.json'), JSON.stringify({ card: 'k20', phase: 'plan_submitted' }), 'utf8');
    const j = status();
    expect(j.phase).toBe('done');
    expect(j.cachePhase).toBe('plan_submitted');
    expect(j.note).toMatch(/кэш отстал/);
    expect(j.cacheStale).toBe(true);
  });

  it('противоречие кэша артефактам печатается перед мутацией, а не молча', () => {
    makeProject({ cards: [{ ...CARD_WORK, columnId: 'c4' }] });
    fs.mkdirSync(path.join(dir, 'tmp', 'flow'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'flow', 'k20.json'), JSON.stringify({ card: 'k20', phase: 'plan_requested' }), 'utf8');
    const r = spawnSync('node', ['scripts/flow.mjs', 'plan', '--card', 'k20', '--file', goodPlan()], { cwd: dir, encoding: 'utf8', timeout: 60000 });
    expect(r.status).toBe(0);
    expect(r.stderr).toMatch(/КЭШ ОТСТАЛ/);
    expect(state('k20').phase).toBe('plan_submitted');
  });

  it('P-5: устаревший кэш синхронизируется перед отчётом, а не блокирует', () => {
    makeProject({ cards: [CARD_WORK] });
    writeTask('# Задача\n\nStatus: IN_PROGRESS\n');
    fs.mkdirSync(path.join(dir, 'tmp', 'flow'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'flow', 'k20.json'), JSON.stringify({ card: 'k20', phase: 'plan_requested' }), 'utf8');
    const r = spawnSync('node', ['scripts/flow.mjs', 'report', '--card', 'k20', '--file', goodReport()], { cwd: dir, encoding: 'utf8', timeout: 60000 });
    expect(r.status).toBe(0);
    expect(r.stderr).toMatch(/кэш синхронизирован: plan_requested → plan_approved/);
    expect(state('k20').phase).toBe('implemented');
  });

  it('P-5: status --sync записывает кэш из артефактов, когда автосинхронизация неуместна', () => {
    makeProject({ cards: [{ ...CARD_WORK, columnId: 'c4' }] });
    fs.mkdirSync(path.join(dir, 'tmp', 'flow'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'flow', 'k20.json'), JSON.stringify({ card: 'k20', phase: 'plan_approved' }), 'utf8');
    const r = spawnSync('node', ['scripts/flow.mjs', 'status', '--card', 'k20', '--sync'], { cwd: dir, encoding: 'utf8', timeout: 60000 });
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/кэш синхронизирован: plan_approved → done/);
    expect(state('k20').phase).toBe('done');
  });
});

const CARD_HIGH = { id: 'k13', columnId: 'c1', title: 'сложная функция', note: 'Задача: tasks/t.md', priority: 'P0' };

describe('k2147: review-шаг для high', () => {
  const toTests = () => {
    run(['start', '--card', 'k13', '--agent', 'a']);
    run(['plan', '--card', 'k13', '--file', goodPlan()]);
    run(['approve', '--card', 'k13']);
    run(['report', '--card', 'k13', '--file', goodReport()]);
    return run(['tests', '--card', 'k13', '--file', goodTests(), '--commit', 'abc']);
  };

  it('high: после тестов фаза review, а не done', () => {
    makeProject({ cards: [CARD_HIGH] });
    const r = toTests();
    expect(r.code).toBe(0);
    expect(state('k13').phase).toBe('review');
  });

  it('high: review без approve-записи запрещён', () => {
    makeProject({ cards: [CARD_HIGH] });
    toTests();
    const r = run(['review', '--card', 'k13', '--commit', 'abc']);
    expect(r.code).toBe(1);
    expect(state('k13').phase).toBe('review');
  });

  it('high: review с approve закрывает карточку', () => {
    makeProject({ cards: [CARD_HIGH] });
    toTests();
    fs.writeFileSync(path.join(dir, 'tasks', 'reviews.jsonl'), '{"card":"k13","reviewer":"r1","verdict":"approve","commit":"abc"}\n', 'utf8');
    const r = run(['review', '--card', 'k13', '--commit', 'abc']);
    expect(r.code).toBe(0);
    expect(state('k13').phase).toBe('done');
  });
});

describe('k2187: щели гейта', () => {
  it('старый approve с другим commit не засчитывается', () => {
    makeProject({ cards: [CARD_HIGH] });
    run(['start', '--card', 'k13', '--agent', 'a']);
    run(['plan', '--card', 'k13', '--file', goodPlan()]);
    run(['approve', '--card', 'k13']);
    run(['report', '--card', 'k13', '--file', goodReport()]);
    run(['tests', '--card', 'k13', '--file', goodTests(), '--commit', 'abc']);
    fs.writeFileSync(path.join(dir, 'tasks', 'reviews.jsonl'), '{"card":"k13","reviewer":"r1","verdict":"approve","commit":"def"}\n', 'utf8');
    const r = run(['review', '--card', 'k13', '--commit', 'abc']);
    expect(r.code).toBe(1);
    expect(state('k13').phase).toBe('review');
  });

  it('сбой store → НЕЛЬЗЯ, а не «не high»', () => {
    makeProject({ cards: [CARD_FEATURE] });
    run(['start', '--card', 'k10', '--agent', 'a']);
    run(['plan', '--card', 'k10', '--file', goodPlan()]);
    run(['approve', '--card', 'k10']);
    run(['report', '--card', 'k10', '--file', goodReport()]);
    const db = path.join(dir, '.dsh', 'orchestrator.db');
    for (const suffix of ['', '-wal', '-shm']) fs.rmSync(db + suffix, { force: true });
    fs.writeFileSync(db, 'не база', 'utf8');
    const r = run(['tests', '--card', 'k10', '--file', goodTests()]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/НЕЛЬЗЯ/);
    expect(r.out).toMatch(/уровень карточки неизвестен/);
  });

  it('k5830: архивный .dsh-kanban.json не читается - режим по store-карточке', () => {
    makeProject({ cards: [CARD_FEATURE] });
    // Архив врёт: та же карточка выглядит багом. Читался бы архив - был бы quick вместо full.
    fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({ cards: [{ ...CARD_BUG, id: 'k10' }] }), 'utf8');
    const r = run(['start', '--card', 'k10', '--agent', 'a']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/Требования к плану/);
    expect(r.out).not.toMatch(/БЫСТРЫЙ РЕЖИМ|RED/);
  });
});

describe('k2215: ревью обязательно для medium+, low не требует', () => {
  const CARD_MEDIUM = { id: 'k13', columnId: 'c1', title: 'средняя функция', note: 'Задача: tasks/t.md', priority: 'P1' };
  const CARD_LOW = { id: 'k13', columnId: 'c1', title: 'мелкая правка', note: 'Задача: tasks/t.md', priority: 'P2' };

  const toTests = () => {
    run(['start', '--card', 'k13', '--agent', 'a']);
    run(['plan', '--card', 'k13', '--file', goodPlan()]);
    run(['approve', '--card', 'k13']);
    run(['report', '--card', 'k13', '--file', goodReport()]);
    return run(['tests', '--card', 'k13', '--file', goodTests(), '--commit', 'abc']);
  };

  it('medium: после тестов фаза review, review без approve запрещён', () => {
    makeProject({ cards: [CARD_MEDIUM] });
    expect(toTests().code).toBe(0);
    expect(state('k13').phase).toBe('review');
    const r = run(['review', '--card', 'k13', '--commit', 'abc']);
    expect(r.code).toBe(1);
  });

  it('low: после тестов сразу done, review не нужен', () => {
    makeProject({ cards: [CARD_LOW] });
    expect(toTests().code).toBe(0);
    expect(state('k13').phase).toBe('done');
  });
});

describe('k5272: машина состояний флоу (порядок этапов)', () => {
  const CARD = { id: 'k30', columnId: 'c1', title: 'новая функция', note: 'Задача: tasks/t.md', label: 'New Feature', priority: 'P2' };

  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  const setup = () => makeProject({ cards: [CARD] });
  /** Как run, но парает stderr и при успехе: сообщения об обходе идут в stderr. */
  const runFull = (args) => {
    const r = spawnSync('node', ['scripts/flow.mjs', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 });
    return { code: r.status ?? 1, out: (r.stdout || '') + (r.stderr || '') };
  };

  it('каждый переход по порядку: start → plan → approve → report → tests → done', () => {
    setup();
    expect(run(['start', '--card', 'k30']).code).toBe(0);
    expect(state('k30').phase).toBe('plan_requested');
    expect(run(['plan', '--card', 'k30', '--file', goodPlan()]).code).toBe(0);
    expect(state('k30').phase).toBe('plan_submitted');
    expect(run(['approve', '--card', 'k30']).code).toBe(0);
    expect(state('k30').phase).toBe('plan_approved');
    expect(run(['report', '--card', 'k30', '--file', goodReport()]).code).toBe(0);
    expect(state('k30').phase).toBe('implemented');
    expect(run(['tests', '--card', 'k30', '--file', goodTests()]).code).toBe(0);
    expect(state('k30').phase).toBe('done');
  });

  it('план без старта - прыжок: «сначала старт»', () => {
    setup();
    const r = run(['plan', '--card', 'k30', '--file', goodPlan()]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/прыжок через этап/);
    expect(r.out).toMatch(/сначала старт \(этап 1/);
  });

  it('апрув после старта - прыжок через план: «сначала план»', () => {
    setup();
    run(['start', '--card', 'k30']);
    const r = run(['approve', '--card', 'k30']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/прыжок через этап/);
    expect(r.out).toMatch(/сначала план \(этап 2/);
    expect(state('k30').phase).toBe('plan_requested');
  });

  it('тесты после апрува - прыжок через отчёт: «сначала отчёт реализации»', () => {
    setup();
    run(['start', '--card', 'k30']);
    run(['plan', '--card', 'k30', '--file', goodPlan()]);
    run(['approve', '--card', 'k30']);
    const r = run(['tests', '--card', 'k30', '--file', goodTests()]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/сначала отчёт реализации \(этап 4/);
  });

  it('повтор этапа: start дважды - «этап уже пройден» с номером', () => {
    setup();
    run(['start', '--card', 'k30']);
    const r = run(['start', '--card', 'k30']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/этап уже пройден: старт \(этап 1 из 6\)/);
    expect(state('k30').phase).toBe('plan_requested');
  });

  it('повтор этапа: plan дважды - «этап уже пройден» с номером', () => {
    setup();
    run(['start', '--card', 'k30']);
    run(['plan', '--card', 'k30', '--file', goodPlan()]);
    const r = run(['plan', '--card', 'k30', '--file', goodPlan()]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/этап уже пройден: план \(этап 2 из 6\)/);
  });

  it('повтор с --force-reason всё равно отклоняется: форс только для прыжка', () => {
    setup();
    run(['start', '--card', 'k30']);
    const r = run(['start', '--card', 'k30', '--force-reason', 'хочу заново']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/этап уже пройден/);
  });

  it('--force-reason разрешает прыжок и записывает причину в журнал флоу', () => {
    setup();
    run(['start', '--card', 'k30']);
    const r = runFull(['tests', '--card', 'k30', '--file', goodTests(), '--force-reason', 'план и отчёт потеряны']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/ОБХОД/);
    expect(r.out).toMatch(/план и отчёт потеряны/);
    const j = state('k30');
    expect(j.phase).toBe('done');
    expect(j.forced).toHaveLength(1);
    expect(j.forced[0]).toMatchObject({ stage: 'tests', from: 'plan_requested', reason: 'план и отчёт потеряны' });
  });

  it('--force-reason без причины не обходит прыжок', () => {
    setup();
    run(['start', '--card', 'k30']);
    const r = run(['tests', '--card', 'k30', '--file', goodTests(), '--force-reason', '']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/прыжок через этап/);
  });

  it('прыжок с форсом без старта создаёт журнал с причиной', () => {
    setup();
    const r = run(['plan', '--card', 'k30', '--file', goodPlan(), '--force-reason', 'журнал потерян']);
    expect(r.code).toBe(0);
    const j = state('k30');
    expect(j.phase).toBe('plan_submitted');
    expect(j.forced[0]).toMatchObject({ stage: 'plan', from: 'none', reason: 'журнал потерян' });
  });
});

describe('k5830: worktree читает store и общий журнал главного checkout', () => {
  let base = null;
  const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const runIn = (cwd, args) => {
    const r = spawnSync('node', ['scripts/flow.mjs', ...args], { cwd, encoding: 'utf8', timeout: 60000 });
    return { code: r.status ?? 1, stdout: r.stdout || '', out: (r.stdout || '') + (r.stderr || '') };
  };

  beforeEach(() => {
    dir = null;
    base = null;
  });
  afterEach(() => {
    if (base && fs.existsSync(base)) fs.rmSync(base, { recursive: true, force: true });
    base = null;
    dir = null;
  });

  /** Главный checkout с store и linked worktree; архивный .dsh-kanban.json намеренно врёт. */
  function makeWorktreeProject() {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-wt-'));
    const main = path.join(base, 'main');
    const wt = path.join(base, 'wt');
    fs.mkdirSync(main, { recursive: true });
    git(main, ['init', '-q']);
    git(main, ['config', 'user.email', 't@t']);
    git(main, ['config', 'user.name', 't']);
    git(main, ['commit', '-q', '--allow-empty', '-m', 'base']);
    git(main, ['worktree', 'add', '-q', wt, '-b', 'wt-branch']);
    // Архив говорит Todo (c1) - если flow прочитает его, карточка будет не найдена или фаза start.
    const archive = JSON.stringify({
      schemaVersion: 6,
      completedColumnId: 'c4',
      columns: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }],
      labels: [],
      cards: [{ id: 'k20', columnId: 'c1', title: 'архив', note: '' }],
    });
    for (const root of [main, wt]) {
      fs.mkdirSync(path.join(root, 'tasks'), { recursive: true });
      fs.cpSync(path.join(ROOT, 'scripts'), path.join(root, 'scripts'), { recursive: true });
      fs.cpSync(path.join(ROOT, 'dsh-orchestrator'), path.join(root, 'dsh-orchestrator'), { recursive: true });
      fs.writeFileSync(path.join(root, '.dsh-kanban.json'), archive, 'utf8');
    }
    seedBoardStore({
      board: { cards: [{ id: 'k20', columnId: 'c2', title: 'в работе', note: 'Задача: tasks/t.md', priority: 'P2' }] },
      storeFile: path.join(main, '.dsh', 'orchestrator.db'),
    });
    return { main, wt };
  }

  it('status в worktree показывает ту же карточку и фазу, что в главном checkout', () => {
    const { main, wt } = makeWorktreeProject();
    const fromWt = runIn(wt, ['status', '--card', 'k20']);
    const fromMain = runIn(main, ['status', '--card', 'k20']);
    expect(fromWt.code, fromWt.out).toBe(0);
    expect(fromMain.code, fromMain.out).toBe(0);
    const pick = (r) => {
      const j = JSON.parse(r.stdout);
      return { card: j.card, phase: j.phase, column: j.column };
    };
    expect(pick(fromWt)).toEqual(pick(fromMain));
    // store (In Progress), а не архив (Todo): в worktree карточка найдена и фаза не start
    expect(pick(fromWt)).toEqual({ card: 'k20', phase: 'plan_approved', column: 'c2' });
  });

  it('журнал флоу один: worktree читает и пишет tmp/flow главного checkout', () => {
    const { main, wt } = makeWorktreeProject();
    const journal = path.join(main, 'tmp', 'flow', 'k20.json');
    fs.mkdirSync(path.dirname(journal), { recursive: true });
    fs.writeFileSync(journal, JSON.stringify({ card: 'k20', phase: 'plan_requested' }), 'utf8');
    const r = runIn(wt, ['status', '--card', 'k20']);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/кэш синхронизирован: plan_requested → plan_approved/);
    expect(JSON.parse(fs.readFileSync(journal, 'utf8')).phase).toBe('plan_approved');
    expect(fs.existsSync(path.join(wt, 'tmp', 'flow'))).toBe(false);
  });
});

