/// <reference types="vitest/globals" />
// k3879: фикстура тик-отчёта — все 9 секций и числа из фикстур.
import { describe, expect, it } from 'vitest';

import { renderTickReport } from '../dsh-orchestrator/lib/tick-report.mjs';

const FIXTURE = {
  now: '2026-12-15T13:30:00.000Z',
  inProgress: {
    cards: [
      {
        id: 'k9101', title: 'Первая карточка в работе', agent: 'coder-1', model: 'model-a', stage: 'implement',
        startedAt: '2026-12-15T13:00:00.000Z', complexity: 3, baseMin: 60, calibratedMin: 29, k: 5.8, n: 4,
      },
      {
        id: 'k9102', title: 'Вторая карточка в работе', agent: 'coder-2', model: 'model-b', stage: 'study',
        startedAt: '2026-12-15T13:15:00.000Z', complexity: 4, baseMin: 90, calibratedMin: 44, k: 11, n: 2,
      },
    ],
  },
  lastIteration: {
    number: 277, card: 'k9100', closedAt: '2026-12-15T12:57:00.000Z', result: 'закрыта (PASS)',
    estimateMin: 30, factMin: 24, deltaMin: -6, errorPct: -20,
    lesson: 'Данные сначала файлом в git, потом импорт.',
  },
  practices: {
    activeCount: 25, candidateCount: 2, promoted: ['- [process] практика k9100 — доказательство'], card: 'k9100',
  },
  calibration: {
    global: 5.8, n: 9, window: 10, previousGlobal: 5.5,
    levels: { 1: { coefficient: 4.1 }, 2: { coefficient: 5 }, 3: { coefficient: 5.8 }, 4: { coefficient: 6.2 }, 5: { coefficient: 7 } },
  },
  removedWorktrees: {
    items: [{ worktree: 'D:/Study/Code/wt-coder-9zz', branch: 'coder-9zz', at: '2026-12-15T12:58:00.000Z' }],
    journal: 'worktree-removals.jsonl',
  },
  hypotheses: {
    openCount: 8, confirmedCount: 22,
    new: [{ id: 'H901', text: 'Новая гипотеза' }, { id: 'H902', text: 'Ещё новая' }],
    confirmed: [{ id: 'H900', text: 'Подтверждённая' }],
    routes: { rules: ['H900'], practices: ['H10'], inject: ['H901'] },
  },
  nextCard: { id: 'k9103', title: 'Следующая задача', reason: 'первая по next-card.mjs; приоритет high' },
  pool: {
    models: [
      { model: 'model-a', count: 2, supportsImages: false, occupied: 1, free: 1 },
      { model: 'model-b', count: 1, supportsImages: true, occupied: 1, free: 0 },
    ],
    totalSlots: 3, occupiedSlots: 2,
  },
};

const SECTIONS = [
  '### 1. Задачи в работе',
  '### 2. Последняя итерация',
  '### 3. Ретро',
  '### 4. Практики',
  '### 5. Коэффициент сложности (k)',
  '### 6. Worktree, удалённые за последнюю итерацию',
  '### 7. Гипотезы',
  '### 8. Следующая задача в работу',
  '### 9. Пул',
];

describe('tick-report: фикстура', () => {
  const report = renderTickReport(FIXTURE);

  it('содержит все 9 секций в порядке', () => {
    let from = -1;
    for (const heading of SECTIONS) {
      const at = report.indexOf(heading);
      expect(at, heading).toBeGreaterThan(from);
      from = at;
    }
  });

  it('задачи в работе: обе карточки, агенты, модели, этапы, прогноз и время', () => {
    expect(report).toContain('| k9101 |');
    expect(report).toContain('| k9102 |');
    expect(report).toContain('| Первая карточка в работе |');
    expect(report).toContain('| coder-1 | model-a | implement |');
    expect(report).toContain('C3 · P50 29 мин (k=5.8, n=4) · база 60 мин');
    expect(report).toContain('C4 · P50 44 мин (k=11, n=2) · база 90 мин');
    expect(report).toContain('30 мин (с ');
    expect(report).toContain('15 мин (с ');
  });

  it('последняя итерация, ретро, практики и k взяты из фикстуры', () => {
    expect(report).toContain('итерация 277 · k9100');
    expect(report).toContain('результат: закрыта (PASS)');
    expect(report).toContain('24 мин против 30 мин (Δ -6 мин, -20%)');
    expect(report).toContain('урок: Данные сначала файлом в git, потом импорт.');
    expect(report).toContain('активных: 25 · кандидатов: 2');
    expect(report).toContain('практика k9100');
    expect(report).toContain('глобальный k: 5.8 (окно 9 пар из 10)');
    expect(report).toContain('было 5.5 → стало 5.8 (Δ +0.3)');
    expect(report).toContain('C3 5.8');
  });

  it('удалённый worktree, гипотезы, следующая задача и пул — из фикстуры', () => {
    expect(report).toContain('D:/Study/Code/wt-coder-9zz (ветка coder-9zz');
    expect(report).toContain('открыто 8 · подтверждено 22');
    expect(report).toContain('новые: H901, H902');
    expect(report).toContain('подтверждены: H900');
    expect(report).toContain('в правила: H900 · в практики: H10 · в инжект: H901');
    expect(report).toContain('k9103 · Следующая задача · почему: первая по next-card.mjs');
    expect(report).toContain('слотов занято: 2 из 3');
    expect(report).toContain('model-a ×2: занято 1, свободно 1');
    expect(report).toContain('model-b ×1: занято 1, свободно 0 · картинки');
  });
});

describe('tick-report: пустые источники', () => {
  it('каждая из 9 секций печатает «нет данных» с причиной, без выдумок', () => {
    const report = renderTickReport({});
    for (const heading of SECTIONS) expect(report).toContain(heading);
    expect((report.match(/нет данных: /g) || []).length).toBeGreaterThanOrEqual(9);
  });
});
