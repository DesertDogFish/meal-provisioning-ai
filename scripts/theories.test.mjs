// Тесты реестра теорий: блок отчёта → запись JSONL → очередь дашборда.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  addTheory, checkTheory, isPendingTheory, latestTheories, nextTheoryId,
  parseTheoryBlock, parseTheoryLog, planInjectRoute, planPracticesRoute, renderTheoryTemplate,
  routeTheory, summarizeTheories, theoryCardDraft, theoryGateProblems, theoryPath,
} from '../dsh-orchestrator/lib/guard/lib/theories.mjs';

const REPORT = [
  '## Отчёт',
  '### Теория для проверки',
  '- наблюдал: 3 из 5 тестов падают на Windows',
  '- объясняет: путь с пробелом ломает spawn',
  '- как проверить: прогнать brief.mjs на пути с пробелом · мерить: exit code и число упавших тестов',
  '- если подтвердится: экранировать пути в brief',
  '',
  '## Что улучшить',
  '- медленно',
].join('\n');

const rec = (over = {}) => ({
  id: 'T-0001', at: '2026-12-10T10:00:00Z', card: 'k1', agent: 'coder-1m', status: 'ждёт проверки',
  observed: 'наблюдение', mechanism: 'механизм', prediction: 'предсказание', measure: 'мера', impact: 'эффект',
  ...over,
});

describe('теории: стандартный блок отчёта', () => {
  it('шаблон несёт 4 поля и правило пустого ответа', () => {
    const t = renderTheoryTemplate();
    for (const label of ['наблюдал', 'объясняет', 'как проверить', 'если подтвердится']) expect(t).toContain(label + ':');
    expect(t).toContain('мерить:');
    expect(t).toContain('наблюдал: нет');
  });

  it('инжект брифа требует блок теории (маркер видит spawn-guard)', () => {
    const inject = fs.readFileSync('scripts/inject-template.md', 'utf8');
    expect(inject).toMatch(/^\[теория\].*Теория для проверки/m);
    expect(inject).toContain('theories.mjs add');
  });

  it('разбирает блок с предсказанием и мерой', () => {
    const p = parseTheoryBlock(REPORT);
    expect(p.found).toBe(true);
    expect(p.errors).toEqual([]);
    expect(p.theory).toEqual({
      observed: '3 из 5 тестов падают на Windows',
      mechanism: 'путь с пробелом ломает spawn',
      prediction: 'прогнать brief.mjs на пути с пробелом',
      measure: 'exit code и число упавших тестов',
      impact: 'экранировать пути в brief',
    });
  });

  it('перенос строки продолжает поле, а следующий раздел закрывает блок', () => {
    const p = parseTheoryBlock([
      '### Теория для проверки',
      '- наблюдал: 2 прогона',
      '  подряд упали',
      '- объясняет: флейк',
      '- как проверить: повторить · мерить: доля чистых',
      '- если подтвердится: карантин',
      '## Хвост',
      '- наблюдал: это уже не теория',
    ].join('\n'));
    expect(p.theory.observed).toBe('2 прогона подряд упали');
  });

  it('нет блока - ошибка, а не молчание', () => {
    const p = parseTheoryBlock('просто отчёт');
    expect(p.found).toBe(false);
    expect(p.errors).toContain('нет блока «Теория для проверки»');
  });

  it('предсказание без «мерить» - ошибка: теорию нельзя проверить', () => {
    const p = parseTheoryBlock(REPORT.replace(' · мерить: exit code и число упавших тестов', ''));
    expect(p.errors.join('; ')).toContain('мерить');
  });

  it('пустой блок валиден для отчёта, но в реестр не идёт', () => {
    const p = parseTheoryBlock('### Теория для проверки\n- наблюдал: нет\n- объясняет: всё зелёное');
    expect(p.empty).toBe(true);
    expect(p.errors).toEqual([]);
    expect(p.reason).toBe('всё зелёное');
  });
});

describe('теории: реестр JSONL', () => {
  it('битая строка журнала пропускается', () => {
    const records = parseTheoryLog(JSON.stringify(rec()) + '\nэто не JSON\n' + JSON.stringify(rec({ id: 'T-0002' })));
    expect(records.map((r) => r.id)).toEqual(['T-0001', 'T-0002']);
  });

  it('id продолжается по максимуму, а не по числу строк', () => {
    expect(nextTheoryId([])).toBe('T-0001');
    expect(nextTheoryId([rec(), rec({ id: 'T-0007' })])).toBe('T-0008');
  });

  it('addTheory пишет запись со статусом «ждёт проверки», карточкой и агентом', () => {
    const res = addTheory({ registryText: '', card: 'k3647', agent: 'coder-1m', reportText: REPORT, at: '2026-12-15T06:00:00Z' });
    expect(res.written).toBe(true);
    expect(res.entry).toMatchObject({ id: 'T-0001', card: 'k3647', agent: 'coder-1m', status: 'ждёт проверки' });
    expect(isPendingTheory(res.entry)).toBe(true);
  });

  it('повторная запись той же теории не дублируется', () => {
    const first = addTheory({ registryText: '', card: 'k3647', agent: 'c1', reportText: REPORT });
    const second = addTheory({ registryText: first.line, card: 'k3647', agent: 'c1', reportText: REPORT });
    expect(second.written).toBe(false);
    expect(second.reason).toBe('уже в реестре');
    expect(second.entry.id).toBe(first.entry.id);
  });

  it('без карточки или агента - ошибка, а не запись-сирота', () => {
    const res = addTheory({ registryText: '', card: '', agent: '', reportText: REPORT });
    expect(res.written).toBe(false);
    expect(res.errors.join('; ')).toContain('--card');
    expect(res.errors.join('; ')).toContain('--agent');
  });

  it('очередь: сколько, старейшая и от кого; подтверждённые не ждут', () => {
    const q = summarizeTheories([
      rec(),
      rec({ id: 'T-0002', at: '2026-12-12T10:00:00Z', agent: 'reviewer-1' }),
      rec({ id: 'T-0003', at: '2026-12-13T10:00:00Z', status: 'подтверждена' }),
    ], { now: new Date('2026-12-15T10:00:00Z') });
    expect(q.count).toBe(2);
    expect(q.oldest.id).toBe('T-0001');
    expect(q.oldest.ageMin).toBeGreaterThan(0);
    expect(q.byAgent).toEqual([{ agent: 'coder-1m', count: 1 }, { agent: 'reviewer-1', count: 1 }]);
  });
});

describe('теории: store как источник (k5887)', () => {
  const tempProject = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'theories-cli-'));
    fs.mkdirSync(path.join(dir, 'tasks'));
    fs.writeFileSync(path.join(dir, 'tasks', 'theories.jsonl'), JSON.stringify(rec()) + '\n', 'utf8');
    return dir;
  };
  const cli = (dir, ...args) => spawnSync(process.execPath, [path.resolve('dsh-orchestrator/lib/cli/theories.mjs'), ...args], { cwd: dir, encoding: 'utf8' });

  it('первый запуск переносит хвост файла в store, list читает store', () => {
    const dir = tempProject();
    const list = cli(dir, 'list', '--json');
    expect(list.status).toBe(0);
    expect(JSON.parse(list.stdout).map((r) => r.id)).toEqual(['T-0001']);
    // файл больше не нужен: после удаления list всё равно видит запись из store
    fs.rmSync(path.join(dir, 'tasks', 'theories.jsonl'));
    const again = cli(dir, 'list', '--json');
    expect(again.status).toBe(0);
    expect(JSON.parse(again.stdout).map((r) => r.id)).toEqual(['T-0001']);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('check пишет вердикт в store и перерисовывает файл', () => {
    const dir = tempProject();
    const check = cli(dir, 'check', '--id', 'T-0001', '--status', 'проверяется');
    expect(check.status).toBe(0);
    const lines = fs.readFileSync(path.join(dir, 'tasks', 'theories.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean);
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[1])).toMatchObject({ id: 'T-0001', status: 'проверяется' });
    const gate = cli(dir, 'gate');
    expect(gate.status).toBe(0);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('теории: проверка и вердикт', () => {
  const registry = (r) => JSON.stringify(r) + '\n';
  const confirmed = (over = {}) => rec({ status: 'подтверждена', evidence: '5 из 5 прогонов', ...over });

  it('проверяется ставится без вердикта, вердикт требует чисел замера', () => {
    const checking = checkTheory({ registryText: registry(rec()), id: 'T-0001', status: 'проверяется' });
    expect(checking.ok).toBe(true);
    expect(checking.entry.status).toBe('проверяется');
    const blind = checkTheory({ registryText: registry(rec()), id: 'T-0001', status: 'подтверждена' });
    expect(blind.ok).toBe(false);
    expect(blind.errors.join('; ')).toContain('--evidence');
    const proven = checkTheory({ registryText: registry(rec()), id: 'T-0001', status: 'подтверждена', evidence: '5 из 5' });
    expect(proven.ok).toBe(true);
    expect(proven.entry.evidence).toBe('5 из 5');
  });

  it('вынесенный вердикт не переигрывается', () => {
    const after = checkTheory({ registryText: registry(confirmed()), id: 'T-0001', status: 'опровергнута', evidence: '0 из 5' });
    expect(after.ok).toBe(false);
    expect(after.errors.join('; ')).toContain('вердикт уже вынесен');
  });

  it('журнал схлопывается по id: последняя строка - истина о теории', () => {
    const first = rec();
    const second = { ...first, status: 'опровергнута', evidence: '0 из 5' };
    const latest = latestTheories([first, second]);
    expect(latest).toHaveLength(1);
    expect(latest[0].status).toBe('опровергнута');
  });
});

describe('теории: три пути', () => {
  const registry = (r) => JSON.stringify(r) + '\n';
  const confirmed = (over = {}) => rec({ status: 'подтверждена', evidence: '5 из 5 прогонов', ...over });

  it('подтверждённая без пути - проблема гейта', () => {
    expect(theoryGateProblems([confirmed()])).toEqual([
      'T-0001: подтверждена без пути — выбери card | inject | practices',
    ]);
    expect(theoryGateProblems([confirmed({ path: 'card', pathCard: 'k3650' })])).toEqual([]);
  });

  it('карточка: путь только с номером уже заведённой карточки', () => {
    const noCard = routeTheory({ registryText: registry(confirmed()), id: 'T-0001', path: 'card', reason: 'боль' });
    expect(noCard.ok).toBe(false);
    expect(noCard.errors.join('; ')).toContain('--card');
    const ok = routeTheory({ registryText: registry(confirmed()), id: 'T-0001', path: 'card', reason: 'боль', card: 'k3650' });
    expect(ok.ok).toBe(true);
    expect(theoryPath(ok.entry)).toBe('card');
    expect(ok.entry.pathCard).toBe('k3650');
    expect(theoryCardDraft(ok.entry)).toMatchObject({ title: expect.stringContaining('Теория T-0001') });
  });

  it('опровергнутая не создаёт карточку и не получает путь', () => {
    const refuted = rec({ status: 'опровергнута', evidence: '0 из 5' });
    expect(theoryCardDraft(refuted)).toBeNull();
    const route = routeTheory({ registryText: registry(refuted), id: 'T-0001', path: 'card', reason: 'x', card: 'k1' });
    expect(route.ok).toBe(false);
    expect(route.errors.join('; ')).toContain('только подтверждённой');
  });

  it('ровно один путь: второй отклоняется, повтор того же идемпотентен', () => {
    const first = routeTheory({ registryText: registry(confirmed()), id: 'T-0001', path: 'practices', tag: 'process', reason: 'крутится' });
    expect(first.ok).toBe(true);
    const again = routeTheory({ registryText: registry(confirmed()) + first.line + '\n', id: 'T-0001', path: 'practices', reason: 'крутится' });
    expect(again.already).toBe(true);
    const second = routeTheory({ registryText: registry(confirmed()) + first.line + '\n', id: 'T-0001', path: 'inject', injectLine: 'x', reason: 'y' });
    expect(second.ok).toBe(false);
    expect(second.errors.join('; ')).toContain('ровно один путь');
  });

  it('инжект: строка становится блоком, бюджет растёт на 1, причина - в waiver', () => {
    const plan = planInjectRoute({
      injectText: '[a] x\n', budget: { injectBlocks: 3 }, theory: confirmed(),
      line: 'Всегда проверяй путь', reason: '3 повтора', owner: 'lead', until: '2027-01-01', today: '2026-12-15',
    });
    expect(plan.ok).toBe(true);
    expect(plan.block).toContain('[теория] **T-0001');
    expect(plan.budget.injectBlocks).toBe(4);
    expect(plan.waiver).toMatchObject({ rule: 'process-budget', id: 'injectBlocks', owner: 'lead' });
    expect(plan.waiver.reason).toContain('3 повтора');
  });

  it('инжект идемпотентен: второй заход не удваивает бюджет', () => {
    const first = planInjectRoute({
      injectText: '[a] x\n', budget: { injectBlocks: 3 }, theory: confirmed(),
      line: 'правило', reason: 'r', owner: 'lead', until: '2027-01-01', today: '2026-12-15',
    });
    const second = planInjectRoute({
      injectText: first.injectText, budget: first.budget, theory: confirmed(),
      line: 'правило', reason: 'r', owner: 'lead', until: '2027-01-01', today: '2026-12-15',
    });
    expect(second.already).toBe(true);
    expect(second.budget.injectBlocks).toBe(4);
    expect(second.waiver).toBeNull();
  });

  it('бюджет не растёт у путей карточки и практик: инжект-план для них не вызывается', () => {
    const card = routeTheory({ registryText: registry(confirmed()), id: 'T-0001', path: 'card', reason: 'боль', card: 'k3650' });
    const practice = routeTheory({ registryText: registry(confirmed()), id: 'T-0001', path: 'practices', tag: 'tests', reason: 'крутится' });
    expect(card.entry.inject).toBeUndefined();
    expect(practice.entry.inject).toBeUndefined();
  });

  it('практики: строка-кандидат дописывается, повтор не дублируется', () => {
    const text = '## Активные\n\n- [process] a · 1\n\n## Кандидаты\n\n<!-- заметка -->\n- [tests] b · 2\n';
    const plan = planPracticesRoute({ practicesText: text, theory: confirmed(), tag: 'process', reason: '3 повтора', date: '2026-12-15' });
    expect(plan.ok).toBe(true);
    expect(plan.practicesText).toContain('- [process] Теория T-0001:');
    expect(plan.practicesText).toContain('3 повтора');
    expect(plan.practicesText.indexOf('Теория T-0001')).toBeGreaterThan(plan.practicesText.indexOf('- [tests] b'));
    const again = planPracticesRoute({ practicesText: plan.practicesText, theory: confirmed(), tag: 'process', reason: '3 повтора' });
    expect(again.already).toBe(true);
  });
});
