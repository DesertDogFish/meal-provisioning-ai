// process-14.12 (P1-2/P1-3): тесты на новые правила процессного контура.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { duplicateOf, normalizeHypothesis } from '../dsh-orchestrator/lib/guard/lib/hypothesis-registry.mjs';
import { cardCategory, ciRepairContext, explicitCategory, isCiGateRepairCard, isProcessCard, processProductSplit, processWipIssue } from '../dsh-orchestrator/lib/guard/lib/process-card.mjs';
import { cleanInjectLine, injectDeadIds } from '../dsh-orchestrator/lib/guard/lib/inject-hygiene.mjs';
import { repeatedRetroLines } from '../dsh-orchestrator/lib/guard/lib/retro-quality.mjs';
import { coverageWaiver, staleSummary } from './coverage-gate.mjs';
import { loadWaivers, waivedProblem } from '../dsh-orchestrator/lib/guard/lib/waivers.mjs';
import { budgetProblems, measureProcess, processSettings } from '../dsh-orchestrator/lib/guard/lib/process-budget.mjs';
import { buildSettingsRows, settingByKey } from '../dsh-orchestrator/lib/guard/lib/process-settings.mjs';
import { ciRedDecision } from '../dsh-orchestrator/lib/process/ci-red.mjs';
import { budgetIncreases } from '../dsh-orchestrator/lib/guard/lib/process-budget.mjs';
import { dispatchEligible } from '../dsh-orchestrator/lib/services/dispatch.mjs';
import { copyScriptsFixture } from './lib/test-fixtures.mjs';
import { ago, formatDateTimeAgo } from '../dsh-orchestrator/lib/dashboard-time.mjs';
import { countFlakeyIterations, countOpenFlakes, isFlakeFixCard } from '../dsh-orchestrator/lib/guard/lib/flakes-counter.mjs';
import { oldestDoneOverLimit } from '../dsh-orchestrator/lib/guard/lib/board-done.mjs';
import { reviewerMinutesForCard } from '../dsh-orchestrator/lib/guard/lib/metrics-raw.mjs';
import { collectConfirmedRules } from '../dsh-orchestrator/lib/cli/rules-sync.mjs';
import { knownSessionIds } from '../dsh-orchestrator/lib/cli/spawn-ack.mjs';
import { matchAllowed, parseAllowedFiles, stagedScopeProblems } from '../dsh-orchestrator/lib/process/staged-scope.mjs';
import { finishedWithoutMetric } from '../dsh-orchestrator/lib/guard/lib/journal-freshness.mjs';
import { parsePractices, promoteCandidate, selectPractices } from '../dsh-orchestrator/lib/guard/lib/practices.mjs';
import { buildBudgetsView } from '../dsh-orchestrator/lib/cli/guard-api.mjs';
import { flattenNumbers, loosenedKeys } from '../dsh-orchestrator/lib/guard/lib/budget-guard.mjs';

describe(' dedup гипотез по тексту', () => {
  it('нормализуёт ё/е, регистр и разделители', () => {
    expect(normalizeHypothesis('Устный остаток карточки — сразу строкой!'))
      .toBe(normalizeHypothesis('устный остаток карточки, сразу строкой'));
  });

  it('находит дубль под другим номером и не путает разные гипотезы', () => {
    const rows = [{ id: 'H45', hypothesis: 'Устный остаток карточки должен сразу становиться строкой в журнале' }];
    expect(duplicateOf(rows, 'устный остаток карточки должен сразу становиться строкой в журнале')).toBe('H45');
    expect(duplicateOf(rows, 'совсем другая гипотеза про ротацию журналов')).toBeNull();
  });

  it('короткий текст не блокирует запись', () => {
    expect(duplicateOf([{ id: 'H1', hypothesis: 'кэш' }], 'кэш')).toBeNull();
  });
});

describe('приоритет карточек починки контура', () => {
  it('распознаёт процессную карточку по заголовку, note и пути файла', () => {
    expect(isProcessCard({ title: 'Process Guard: гейты в CI' })).toBe(true);
    expect(isProcessCard({ note: 'Задача: tasks/hypothesis-debt.md' })).toBe(true);
    expect(isProcessCard({ title: 'Добавить экран каталога' })).toBe(false);
  });

  it('даёт соотношение процесс/product по снимку доски', () => {
    const split = processProductSplit([
      { title: 'Process Guard' }, { title: 'Гипотезный долг' }, { title: 'Экран каталога' },
    ]);
    expect(split).toEqual({ process: 2, product: 1, total: 3 });
  });
});

describe('вердикт «снята»', () => {
  let dir;
  const make = () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verdict-'));
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    copyScriptsFixture(dir, ['hypotheses.mjs']);
    fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), [
      '| # | дата | гипотеза | предсказание | статус |',
      '|---|---|---|---|---|',
      '| H1 | 01.12 | что-то проверить | метрика | проверяется |',
    ].join('\n'));
    fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), '');
  };
  const run = (args) => {
    try {
      return { code: 0, out: execFileSync('node', ['scripts/hypotheses.mjs', ...args], { cwd: dir, encoding: 'utf8' }) };
    } catch (e) {
      return { code: e.status ?? 1, out: `${e.stdout || ''}${e.stderr || ''}` };
    }
  };

  it('отвергает снятие без причины и плана замера', () => {
    make();
    const r = run(['verdict', 'H1', '--status', 'снята', '--evidence', 'надоело']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/причиной и планом замера/);
  });

  it('пропускает снятие с причиной и планом замера', () => {
    make();
    const r = run(['verdict', 'H1', '--status', 'снята', '--evidence', 'причина: нет провайдера; план: замерить после обновления']);
    expect(r.code).toBe(0);
    expect(fs.readFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), 'utf8')).toMatch(/снята/);
  });

  it('hypotheses add не создаёт дубль по тексту', () => {
    make();
    const first = run(['add', '--text', 'устный остаток карточки сразу становится строкой в журнале', '--prediction', 'метрика: строк в журнале']);
    expect(first.code).toBe(0);
    const dup = run(['add', '--text', 'Устный остаток карточки сразу становится строкой в журнале!', '--prediction', 'метрика']);
    expect(dup.code).toBe(3);
    expect(dup.out).toMatch(/дублирует H2/);
    const rows = [...fs.readFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), 'utf8').matchAll(/^\| H\d+\s*\|/gm)].length;
    expect(rows).toBe(2); 
  });
});

describe('process-14.12: добор пунктов', () => {
  it('WIP процессного долга считает только процессные карточки в работе', () => {
    const cards = [
      { id: 'k1', columnId: 'c2', title: 'Process Guard' },
      { id: 'k2', columnId: 'c2', title: 'Экран каталога' },
      { id: 'k3', columnId: 'c3', title: 'Гипотезный долг' },
    ];
    expect(processWipIssue(cards, {})).toEqual({ count: 1, limit: 1, ids: ['k1'] });
    expect(processWipIssue(cards, { processWipLimit: 2 })).toBeNull();
    expect(processWipIssue(cards, {}, { exceptId: 'k1' })).toBeNull();
  });

  it('инжект чистит только снятые H без наблюдений', () => {
    const inject = 'Гипотезы в инжекте: H1, H2, H3\n';
    const rows = [
      { id: 'H1', status: 'снята' },
      { id: 'H2', status: 'подтверждена' },
      { id: 'H3', status: 'снята' },
    ];
    expect(injectDeadIds({ injectText: inject, rows, observedIds: new Set(['H3']) })).toEqual(['H1']);
    expect(cleanInjectLine(inject, ['H1'])).toContain('H2, H3');
    expect(cleanInjectLine(inject, ['H1'])).not.toContain('H1,');
  });

  it('открытая H с прошедшим дедлайном и без наблюдений тоже мёртвая', () => {
    const inject = 'Гипотезы в инжекте: H7, H8\n';
    const rows = [
      { id: 'H7', status: 'проверяется', deadlineCell: 'дедлайн: итерация 220' },
      { id: 'H8', status: 'проверяется', deadlineCell: 'дедлайн: итерация 230' },
    ];
    expect(injectDeadIds({ injectText: inject, rows, observedIds: new Set(), currentIteration: 222 })).toEqual(['H7']);
  });

  it('ретро с тремя одинаковыми строками считается шаблоном', () => {
    const line = 'Цикл бьёт по implement: следующий срез получает точный файл-цель и замер';
    const text = [1, 2, 3].map((n) => `## Итерация ${n}\n- ${line}\n`).join('\n');
    expect(repeatedRetroLines(text)).toContain(line);
  });

  it('переформулировка шаблона не обходит правило', () => {
    const lines = [
      'Цикл бьёт по implement: следующий срез получает точный файл-цель и замер',
      'цикл бьёт по implement — следующий срез получает точный файл-цель и замер!',
      'Цикл бьёт по implement, следующий срез получает точный файл-цель и замер.',
    ];
    expect(repeatedRetroLines(lines.map((l, i) => `## Итерация ${i + 1}\n- ${l}\n`).join('\n')).length).toBe(1);
  });

  it('coverage-stale: отчёт старше коммита в src/ красный', () => {
    const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cov-')), 'summary.json');
    fs.writeFileSync(p, '{}');
    expect(staleSummary(p, Date.now() + 100000)).toBe(true);
    expect(staleSummary(p, 0)).toBe(false);
  });

  it('coverage-waiver: исключение только с причиной, владельцем и сроком', () => {
    expect(coverageWaiver([{ rule: 'coverage', id: 'src', reason: 'k2857', owner: 'lead', until: '2026-12-21' }])).toBeTruthy();
    expect(coverageWaiver([{ rule: 'process-budget', id: 'injectHypotheses' }])).toBeNull();
    expect(loadWaivers('tasks/waivers.jsonl').records.some((r) => r.rule === 'coverage' && r.id === 'src')).toBe(true);
  });

  it('waivers: унаследованное не блокирует, новое блокируется, срок истёк — блок', () => {
    const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'waiv-')), 'waivers.jsonl');
    fs.writeFileSync(p, [
      JSON.stringify({ rule: 'гипотезы', id: 'H1', reason: 'до правила', owner: 't', until: '2027-01-31' }),
      JSON.stringify({ rule: 'гипотезы', id: 'H2', reason: 'старый', owner: 't', until: '2020-01-01' }),
    ].join('\n'));
    const { records, expired } = loadWaivers(p);
    expect(waivedProblem({ rule: 'гипотезы', text: 'H1: снята без причины' }, records)).toBe(true);
    expect(waivedProblem({ rule: 'гипотезы', text: 'H3: снята без причины' }, records)).toBe(false);
    expect(expired.map((r) => r.id)).toEqual(['H2']);
  });

  it('битые и дублированные исключения ловятся, а не молча игнорируются', () => {
    const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'waiv2-')), 'waivers.jsonl');
    fs.writeFileSync(p, [
      '{не JSON',
      JSON.stringify({ rule: 'гипотезы', id: 'H1', reason: 'до правила' }),
      JSON.stringify({ rule: 'гипотезы', id: 'H3', reason: 'a', owner: 'x' }),
      JSON.stringify({ rule: 'гипотезы', id: 'H3', reason: 'b', owner: 'x' }),
    ].join('\n'));
    const r = loadWaivers(p);
    expect(r.invalid.length).toBe(2);
    expect(r.duplicates).toEqual(['гипотезы:H3']);
  });

  it('бюджет инжекта/журналов — храповик без блокировки текущего', () => {
    const actual = measureProcess({ injectText: 'Гипотезы в инжекте: H1, H2\n[блок] **x**\n', statFile: () => ({ size: 1024 }), readFile: () => '' });
    expect(actual.blocks).toBe(1);
    expect(budgetProblems(actual, { injectBlocks: 2, injectHypotheses: 3, journalKb: {} })).toEqual([]);
    expect(budgetProblems(actual, { injectBlocks: 0 }).length).toBe(1);
  });

  it('красный CI блокирует продукт, но пускает починку; без статуса не блокирует', () => {
    const now = new Date('2026-12-14T12:00:00Z');
    const red = { red: true, jobs: ['backend'], at: '2026-12-14T11:00:00Z' };
    expect(ciRedDecision({ status: red, now }).block).toBe(true);
    expect(ciRedDecision({ status: red, processCard: true, now }).block).toBe(false);
    expect(ciRedDecision({ status: null, now }).block).toBe(false);
    expect(ciRedDecision({ status: { ...red, sha: 'aaa111' }, now, currentSha: 'bbb222' }).block).toBe(false);
    expect(ciRedDecision({ status: { ...red, sha: 'bbb222' }, now, currentSha: 'bbb222' }).block).toBe(true);
    expect(ciRedDecision({ status: { red: false, conclusion: 'in_progress', at: '2026-12-14T11:00:00Z' }, now }).block).toBe(false);
    const legacy = ciRedDecision({ status: { red: false, conclusion: 'success', at: '2026-12-14T11:00:00Z' }, now, currentSha: 'abc123' });
    expect(legacy.block).toBe(false);
    expect(legacy.reason).toMatch(/без sha/);
  });

  it('карточка dep-бюджетного гейта — ci-red, а не продукт (кейс k3172)', () => {
    expect(cardCategory({ title: 'components → api: 16 рёбер → 0 (границы слоёв)', note: 'Задача: tasks/dep-components-to-api.md\nОценка: C5 · 120 мин', label: 'tech' })).toBe('ci-red');
    expect(cardCategory({ title: 'lint: complexity 94 → 80', note: 'Задача: tasks/lint-complexity-80.md', label: 'tech' })).toBe('ci-red');
    expect(cardCategory({ title: 'новая фича экрана', note: 'Задача: tasks/feature.md', label: 'feat' })).toBe('product');
  });

  it('k3964: явная категория карточки выигрывает у текстовой эвристики', () => {
    expect(explicitCategory({ note: 'Категория: product' })).toBe('product');
    expect(explicitCategory({ category: 'ci-red' })).toBe('ci-red');
    expect(explicitCategory({ note: 'Категория: что-то' })).toBeNull();
    // продуктовая карточка с «CI»/«guard» в тексте и явной product-категорией не идёт в починку CI
    const productWithCi = { title: 'Журнал питания', note: 'Категория: product\nCI: зелёный, guard не нужен', label: 'user' };
    expect(cardCategory(productWithCi)).toBe('product');
    expect(isProcessCard(productWithCi)).toBe(false);
    expect(isCiGateRepairCard(productWithCi)).toBe(false);
    // явная починка process/ci-red по-прежнему считается обходом
    expect(isCiGateRepairCard({ note: 'Категория: process' })).toBe(true);
    expect(cardCategory({ note: 'Категория: ci-red' })).toBe('ci-red');
  });

  it('k3576: пул починки CI/гейтов — только пока в работе нет продуктовой карточки', () => {
    const ci = { id: 'k1', columnId: 'c2', title: 'CI: починить Frontend Tests' };
    const process = { id: 'k2', columnId: 'c2', title: 'process guard: лимиты' };
    const product = { id: 'k3', columnId: 'c2', title: 'Экран каталога' };
    const todoProduct = { id: 'k4', columnId: 'c1', title: 'Экран поездки' };
    expect(isCiGateRepairCard(ci)).toBe(true);
    expect(isCiGateRepairCard(process)).toBe(true);
    expect(isCiGateRepairCard(product)).toBe(false);
    expect(ciRepairContext([ci, process])).toEqual({ ids: ['k1', 'k2'], productIds: [], repairOnly: true });
    expect(ciRepairContext([ci, process, todoProduct])).toEqual({ ids: ['k1', 'k2'], productIds: [], repairOnly: true });
    expect(ciRepairContext([ci, process, product])).toEqual({ ids: ['k1', 'k2', 'k3'], productIds: ['k3'], repairOnly: false });
    expect(ciRepairContext([ci, product], { exceptId: 'k3' }).repairOnly).toBe(true);
    expect(ciRepairContext([]).repairOnly).toBe(true);
  });

  it('бюджет нельзя поднять молча', () => {
    expect(budgetIncreases({ injectBlocks: 30, journalKb: { 'tasks/retro-log.md': 160 } }, { injectBlocks: 32, journalKb: { 'tasks/retro-log.md': 180 } }))
      .toEqual(['injectBlocks', 'journalKb:tasks/retro-log.md']);
    expect(budgetIncreases({ doneLimit: 15 }, { doneLimit: 20 })).toEqual(['doneLimit']);
    expect(budgetIncreases({}, { doneLimit: 15 })).toEqual([]);
  });

  it('настройки процесса: дефолты — те же числа, что были хардкодами guard', () => {
    expect(processSettings({})).toMatchObject({
      injectHypotheses: 10, doneLimit: 15, staleMin: 15, blockedMin: 15, treeDirtyMax: 30,
      quarantineMaxDays: 30, finishedWithoutMetricMin: 120, flakesWindow: 20, flakesMax: 5,
      rotationRounds: 5, reviewPeriod: 5,
    });
    expect(processSettings({ doneLimit: 7, staleMin: 'x' }).doneLimit).toBe(7);
    expect(processSettings({ doneLimit: 7, staleMin: 'x' }).staleMin).toBe(15);
  });

  it('реестр настроек: все разом с источниками, ответ по ключу', () => {
    const rows = buildSettingsRows({
      budget: { injectBlocks: 32, injectHypotheses: 10, doneLimit: 7 },
      budgetPresent: true,
      poolInfo: { declared: true, pool: { size: 3, members: ['coder-1', 'coder-3'], models: { 'coder-3': 'm/deepseek' }, reviewer: 1, worktreePolicy: 'all-coders', midSessionChange: { allowed: true, requiresApproval: 'owner' } } },
      workerSettings: null, workerSettingsPresent: false,
    });
    expect(settingByKey(rows, 'doneLimit')).toMatchObject({ value: 7, source: 'scripts/process-budget.json' });
    expect(settingByKey(rows, 'staleMin')?.value).toBe(15);
    expect(settingByKey(rows, 'pool.models:coder-3')?.value).toBe('m/deepseek');
    expect(settingByKey(rows, 'verdictN')?.value).toBe(4);
    expect(settingByKey(rows, 'injectHypotheses')?.value).toBe(10);
  });

  it('dispatch требует карточку из machine-очереди или явный --manual', () => {
    const next = { at: new Date().toISOString(), cards: ['k1'] };
    expect(dispatchEligible({ next, card: 'k1' }).ok).toBe(true);
    expect(dispatchEligible({ next, card: 'k2' }).ok).toBe(false);
    expect(dispatchEligible({ next, card: 'k2', manual: 'ревью вне очереди' }).ok).toBe(true);
    expect(dispatchEligible({ next: null, card: 'k1' }).ok).toBe(false);
  });

  it('spawn-ack: sessionID сверяется с runtime-хранилищем DSH, а не принимается текстом', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ack-'));
    const home = path.join(dir, 'dsh-home');
    const real = '750133f1-9d4d-457e-8a60-b08b8d6f95c4';
    fs.mkdirSync(path.join(home, 'sessions', '--ws--', 'session-' + real), { recursive: true });
    fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    copyScriptsFixture(dir, ['spawn-ack.mjs']);
    const run = (args) => {
      try {
        execFileSync('node', ['scripts/spawn-ack.mjs', ...args], { cwd: dir, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, DSH_HOME: home } });
        return 0;
      } catch (e) { return e.status ?? 1; }
    };
    expect(run(['--agent', 'coder-1', '--card', 'k1'])).toBe(2);
    expect(run(['--agent', 'coder-1', '--card', 'k1', '--session', 'ses_abc'])).toBe(1);
    expect(run(['--agent', 'coder-1', '--card', 'k1', '--session', 'session-' + real])).toBe(0);
    const ack = JSON.parse(fs.readFileSync(path.join(dir, 'tmp', 'spawned-coder-1.json'), 'utf8'));
    expect(ack.session).toBe('session-' + real);
    expect(knownSessionIds({ root: path.join(home, 'sessions') }).has(real)).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('даты: дата-время по Москве и точные минуты назад', () => {
    const now = new Date('2026-12-14T12:00:00Z');
    expect(formatDateTimeAgo('2026-12-14T09:54:00Z', now)).toMatch(/2 ч 6 мин назад/);
    expect(ago(now, '2026-12-14T11:30:00Z')).toBe('30 мин назад');
  });

  it('флейки: голое число и «X из N» считаются, NA — нет', () => {
    const c = countFlakeyIterations(['4', '0 из 4', '1 из 4', 'нет данных: x', '—', '2'], { window: 20 });
    expect(c.flakey).toBe(3);
    expect(c.explicitBad).toBe(1);
    expect(isFlakeFixCard({ title: 'Флейки: починить e2e/flakes.json' })).toBe(true);
    expect(isFlakeFixCard({ title: 'Экран каталога' })).toBe(false);
  });

  it('открытые флейки: считаются записи карантина, снял запись - счётчик упал', () => {
    expect(countOpenFlakes({ quarantine: [{ test: 'M-05' }, { test: 'M-12' }] })).toBe(2);
    expect(countOpenFlakes({ quarantine: [{ test: 'M-05' }] })).toBe(1);
    expect(countOpenFlakes({ quarantine: [] })).toBe(0);
    expect(countOpenFlakes({})).toBe(0);
    expect(countOpenFlakes(null)).toBe(0);
    expect(countOpenFlakes({ quarantine: [null, { test: '  ' }, { test: 'M-13' }] })).toBe(1);
  });

  it('Done >15: самые старые по completedAt', () => {
    const cards = Array.from({ length: 16 }, (_, i) => ({
      id: 'k' + (i + 1), columnId: 'c4',
      completedAt: `2026-12-${String(i + 1).padStart(2, '0')}T00:00:00Z`,
    }));
    const r = oldestDoneOverLimit(cards, 15);
    expect(r.count).toBe(16);
    expect(r.over.map((c) => c.id)).toEqual(['k1']);
  });

  it('минуты ревьюера суммируются по finish роли reviewer', () => {
    const recs = [
      { kind: 'finish', role: 'reviewer', card: 'k1', total_min: 7 },
      { kind: 'finish', role: 'reviewer', card: 'k1', work_min: 3, total_min: 9 },
      { kind: 'finish', role: 'coder', card: 'k1', total_min: 100 },
    ];
    expect(reviewerMinutesForCard(recs, 'k1')).toBe(10);
    expect(reviewerMinutesForCard(recs, 'k2')).toBeNull();
  });

  it('правила из архива берутся полным текстом, а не заглушкой', () => {
    const archive = [
      '| # | дата | гипотеза | предсказание | метрика | статус | доказательство |',
      '|---|---|---|---|---|---|---|',
      '| H5 | 10.12 | пре-флайт конфига гейта до прогона | ложных красных 0 | — | подтверждена | на 3 случаях |',
      '| H6 | 10.12 | команды в брифе сразу | старт −5 мин | — | снята | нет замера |',
    ].join('\n');
    const rules = collectConfirmedRules('', archive);
    expect(rules).toEqual([{ id: 'H5', rule: 'пре-флайт конфига гейта до прогона', evidence: 'на 3 случаях', at: '10.12' }]);
  });

  it('staged-scope: продуктовый чужой файл блокируется, процессные пути — всегда ок', () => {
    const allowed = parseAllowedFiles('- [ ] 1. дело — файлы: src/a.ts, src/components/; приёмка: тесты\nДелай в src/b.ts и backend/x.java');
    expect(allowed).toContain('src/a.ts');
    expect(matchAllowed('src/components/', 'src/components/X.tsx')).toBe(true);
    const r = stagedScopeProblems({ staged: ['src/a.ts', 'src/evil.ts', 'scripts/guard.mjs', 'tasks/x.md'], allowedPatterns: allowed });
    expect(r.blocked).toEqual(['src/evil.ts']);
    expect(stagedScopeProblems({ staged: ['src/evil.ts'], allowedPatterns: [], overrideReason: 'инцидент: файл относится к карточке' }).blocked).toEqual([]);
  });

  it('анти-заморозка: старый финиш без метрики ловится, свежий и закрытый — нет', () => {
    const now = new Date('2026-12-14T12:00:00Z');
    const metrics = '| 2026-12-14 | k1 | 5 |\n';
    const recs = [
      { kind: 'finish', card: 'k1', ts: '2026-12-14T01:00:00Z', agent: 'a' },
      { kind: 'finish', card: 'k2', ts: '2026-12-14T02:00:00Z', agent: 'b' },
      { kind: 'finish', card: 'k3', ts: '2026-12-14T11:30:00Z', agent: 'c' },
      { kind: 'finish', card: 'k4', ts: '2026-12-13T20:00:00Z', agent: 'd' },
    ];
    expect(finishedWithoutMetric(recs, metrics, { now }).map((x) => x.card)).toEqual(['k2']);
  });

  it('k5944: пауза (finish=paused) и продолжение не считаются заморозкой журналов', () => {
    const now = new Date('2026-12-19T20:00:00Z');
    const old = '2026-12-19T17:00:00Z';
    const metrics = '| 2026-12-18 | k1 | 5 |\n';
    const recs = [
      { kind: 'start', card: 'k5887', agent: 'c1', ts: '2026-12-19T16:00:00Z', role: 'coder' },
      { kind: 'finish', card: 'k5887', agent: 'c1', ts: old, start_ts: '2026-12-19T16:00:00Z', role: 'coder', paused: true },
      // продолжение после паузы - новый сегмент того же открытого замера
      { kind: 'start', card: 'k5887', agent: 'c2', ts: '2026-12-19T19:00:00Z', role: 'coder' },
      // пауза без продолжения - тоже не долг: итерация закрывается на Done
      { kind: 'finish', card: 'k5888', agent: 'c3', ts: old, role: 'coder', paused: true },
    ];
    expect(finishedWithoutMetric(recs, metrics, { now })).toEqual([]);
  });

  it('k5944: финиш карточки в работе или с открытым замером не долг; Done без метрики — долг', () => {
    const now = new Date('2026-12-19T20:00:00Z');
    const old = '2026-12-19T17:00:00Z';
    const metrics = '| 2026-12-18 | k1 | 5 |\n';
    const recs = ['k2', 'k3', 'k4', 'k5'].map((card) => ({ kind: 'finish', card, ts: old, agent: 'c', role: 'coder' }));
    // k2 в работе (не Done) - не судим; k3 Done, но замер открыт - не заморозка;
    // k4/k5 Done без открытого замера - долг закрытия итерации.
    const frozen = finishedWithoutMetric(recs, metrics, {
      now,
      skipCards: new Set(['k2']),
      openCards: new Set(['k3']),
    });
    expect(frozen.map((x) => x.card)).toEqual(['k4', 'k5']);
  });

  it('бюджеты: потолок вниз — не ослабление, вверх — ослабление; пол наоборот', () => {
    expect(loosenedKeys({ a: 10, b: 5 }, { a: 0, b: 5 }, 'max')).toEqual([]);
    expect(loosenedKeys({ a: 10 }, { a: 12 }, 'max')).toEqual([{ key: 'a', before: 10, after: 12 }]);
    expect(loosenedKeys({ a: 0.7 }, { a: 0.6 }, 'min')).toEqual([{ key: 'a', before: 0.7, after: 0.6 }]);
    expect(loosenedKeys({ a: 0.6 }, { a: 0.7 }, 'min')).toEqual([]);
    expect(flattenNumbers({ budgets: { x: 1 }, note: 'ignore 5' })).toEqual({ 'budgets.x': 1 });
  });

  it('практики: разбор, выборка по тегам и вытеснение снизу при promote', () => {
    const active = Array.from({ length: 60 }, (_, i) => `- [process] п${i} — доказательство (k1, 1) · 01.01`).join('\n');
    const text = `# Практики\n\n## Активные\n\n${active}\n\n## Кандидаты\n\n- [tests] новый приём — доказательство (k9, 3 прогона) · 14.12\n`;
    const parsed = parsePractices(text);
    expect(parsed.active).toHaveLength(60);
    expect(parsed.candidates).toHaveLength(1);
    const picked = selectPractices(parsed.active, ['tests'], 2);
    expect(picked).toHaveLength(2);
    expect(picked[0].text).toContain('п0');
    const r = promoteCandidate(text, 'новый приём');
    expect(r.promoted).toContain('новый приём');
    expect(r.evicted).toHaveLength(1);
    expect(parsePractices(r.text).active).toHaveLength(60);
    expect(parsePractices(r.text).candidates).toHaveLength(0);
  });

  it('guard-api: бюджеты одним взглядом — превышение видно без чтения скриптов', () => {
    const rows = buildBudgetsView({
      lintBudget: { complexity: 93 },
      depBudget: { 'no-circular': 0 },
      dupBudget: { percentage: 4.01 },
      processBudget: { injectBlocks: 32, injectHypotheses: 10 },
      bundleBaseline: 385,
      jacocoMinimum: 0.7,
      vitestLines: 80,
      facts: { lint: { complexity: 94 }, dep: { 'no-circular': 0 }, dup: { percentage: 4.01, clones: 309 }, bundle: null, coverageFront: null, coverageFrontBudget: {}, coverageBack: null, process: { blocks: 29, hypotheses: 10 } },
    });
    expect(rows.find((r) => r.gate === 'lint:complexity')?.status).toBe('ПРЕВЫШЕН');
    expect(rows.find((r) => r.gate === 'dep:no-circular')?.status).toBe('ок');
    expect(rows.find((r) => r.gate === 'bundle:app-gzip')?.status).toBe('не измерено');
  });

  it('waiver без точного id не покрывает новую карточку', () => {
    const records = [{ rule: 'доска', id: 'k1', reason: 'старая', owner: 't' }];
    expect(waivedProblem({ rule: 'доска', text: 'открытых карточек без оценки: 1 (k1)' }, records)).toBe(true);
    expect(waivedProblem({ rule: 'доска', text: 'открытых карточек без оценки: 1 (k9999)' }, records)).toBe(false);
  });
});
