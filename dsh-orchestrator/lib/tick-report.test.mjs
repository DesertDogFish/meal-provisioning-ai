// Тик-отчёт в пакете: 9 разделов на временном store и числа из его карточек/событий/замеров.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { openStore } from './store/index.mjs';
import { buildTickReport } from './tick-report.mjs';

const NOW = new Date('2026-12-18T12:00:00.000Z');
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

let dir;
let store;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tick-report-'));
  store = openStore({ file: join(dir, 'orchestrator.db') });
  [['c1', 'Todo'], ['c2', 'In Progress'], ['c3', 'Done']]
    .forEach(([id, title], index) => store.columns.save({ id, title, position: index + 1 }));
  store.cards.create({ id: 'k1', columnId: 'c2', title: 'Карточка в работе', complexity: 2, estimateMin: 20 });
  store.cards.create({ id: 'k2', columnId: 'c1', title: 'Следующая задача', priority: 'P1' });
  // Открытый замер: 30 минут к моменту NOW, последний этап implement.
  store.measurements.add({
    cardId: 'k1', agent: 'coder-1', model: 'm-a', startTs: '2026-12-18T11:30:00.000Z',
    complexity: 2, estimateMin: 20, stages: [{ name: 'study', sec: 300 }, { name: 'implement', sec: 600 }],
  });
  // Закрытые замеры для калибровки: C2 (unit=6) отдельно от C1 (15) и C3 (20);
  // у каждой C-группы свои модели, чтобы сработал именно уровень C, а не модель.
  const closed = [
    { card: 'h1', complexity: 1, minutes: 15, model: 'm-a' },
    { card: 'h2', complexity: 1, minutes: 15, model: 'm-b' },
    { card: 'h3', complexity: 1, minutes: 15, model: 'm-c' },
    { card: 'h4', complexity: 2, minutes: 12, model: 'm-a' },
    { card: 'h5', complexity: 2, minutes: 12, model: 'm-b' },
    { card: 'h6', complexity: 2, minutes: 12, model: 'm-c' },
    { card: 'h7', complexity: 3, minutes: 60, model: 'm-a' },
    { card: 'h8', complexity: 3, minutes: 60, model: 'm-b' },
    { card: 'h9', complexity: 3, minutes: 60, model: 'm-c' },
    { card: 'h10', complexity: 1, minutes: 15, model: 'm-d' },
    { card: 'h11', complexity: 1, minutes: 15, model: 'm-e' },
    { card: 'h12', complexity: 2, minutes: 12, model: 'm-d' },
    { card: 'h13', complexity: 2, minutes: 12, model: 'm-e' },
    { card: 'h14', complexity: 3, minutes: 60, model: 'm-d' },
    { card: 'h15', complexity: 3, minutes: 60, model: 'm-e' },
  ];
  closed.forEach((item, index) => {
    store.cards.create({ id: item.card, columnId: 'c1', title: item.card, type: 'feat' });
    const start = Date.UTC(2026, 11, 18, 8, index * 2, 0);
    store.measurements.add({
      cardId: item.card, agent: 'coder-2', model: item.model, complexity: item.complexity, estimateMin: item.complexity * 3,
      startTs: new Date(start).toISOString(), finishTs: new Date(start + item.minutes * 60000).toISOString(),
    });
  });
  store.events.append({
    kind: 'iteration_closed', ts: '2026-12-18T10:30:00.000Z', actor: 'lead',
    payload: { iteration: 42, card: 'k7', totalMin: 25, estimateMin: 20, errorPct: 25 },
  });
  // m-c с count 0 - выключенная модель: в пуле есть, слотов не даёт (k5947).
  store.settings.set('pool.models', [{ model: 'm-a', count: 2 }, { model: 'm-b', count: 1 }, { model: 'm-c', count: 0, maxWorkers: 0 }]);
});

after(async () => {
  store?.close();
  await rm(dir, { recursive: true, force: true });
});

/** Отчёт с источниками, которых store не ведёт: их передаёт вызывающий. */
const report = () => buildTickReport({
  store,
  now: NOW,
  lastIteration: { lesson: 'Урок ретро из источника.' },
  practices: { activeCount: 25, candidateCount: 2, promoted: ['практика k7'], card: 'k7' },
  removedWorktrees: {
    items: [{ worktree: 'D:/wt-coder-9', branch: 'coder-9', at: '2026-12-18T10:00:00.000Z' }],
    journal: 'worktree-removals.jsonl',
  },
  hypotheses: {
    openCount: 3, confirmedCount: 5,
    new: [{ id: 'H1', text: 'Новая' }], confirmed: [],
    routes: { rules: ['H1'], practices: [], inject: [] },
  },
});

describe('tick-report: разделы из store', () => {
  it('все 9 разделов на месте и в порядке', () => {
    const text = report();
    let from = -1;
    for (const heading of SECTIONS) {
      const at = text.indexOf(heading);
      assert.ok(at > from, heading);
      from = at;
    }
  });

  it('карточки, замеры и журнал дают числа разделов 1, 2, 5, 8, 9', () => {
    const text = report();
    // 1: карточка в работе и её открытый замер: прогноз с ролью, интервалом и статусом.
    assert.match(text, /\| k1 \| Карточка в работе \| coder-1 \| m-a \| implement \|/);
    assert.match(text, /C2 · P50 \d+ мин · P80 \d+ мин · \[\d+;\d+\] \(k=\d+(\.\d+)?, n=\d+, доверие: [^,]+, группа: [^)]+\)/);
    assert.match(text, /статус: (у\/за P80|между P50 и P80|в пределах P50)/);
    assert.match(text, /30 мин \(с /);
    // 2: последняя итерация и факт против оценки из события.
    assert.match(text, /итерация 42 · k7/);
    assert.match(text, /25 мин против 20 мин \(Δ \+5 мин, \+25%\)/);
    // 5: k - из тех же пар и тем же расчётом; окно store 180, C2 усажен к глобальному.
    assert.match(text, /глобальный k: 15 \(окно 15 пар из 180\)/);
    // k5933: доля work_unknown видна в тик-отчёте.
    assert.match(text, /работа не разделена \(other\): 0% \(0 из 15 пар с C\)/);
    assert.match(text, /по сложности: C1 15 · C2 10 · C3 17\.8 · C4 15 · C5 15/);
    assert.match(text, /доверие уровней: C1 C \(n=5\) · C2 C \(n=5\) · C3 C \(n=5\)/);
    assert.match(text, /- качество прогноза \(rolling-origin, n=5 из 15/);
    assert.match(text, /- промахи/);
    // 8: первая карточка Todo.
    assert.match(text, /k2 · Следующая задача · почему: первая в Todo по порядку доски; приоритет P1/);
    // 9: 3 слота пула, один занят открытым замером m-a.
    assert.match(text, /слотов занято: 1 из 3/);
    assert.match(text, /m-a ×2: занято 1, свободно 1/);
    assert.match(text, /m-b ×1: занято 0, свободно 1/);
    assert.match(text, /m-c ×0: занято 0, свободно 0/);
  });

  it('источники, которых нет в store, приходят параметрами', () => {
    const text = report();
    assert.match(text, /урок: Урок ретро из источника\./);
    assert.match(text, /активных: 25 · кандидатов: 2/);
    assert.match(text, /D:\/wt-coder-9 \(ветка coder-9/);
    assert.match(text, /в реестре: открыто 3 · подтверждено 5/);
    assert.match(text, /новые: H1/);
    assert.match(text, /в правила: H1 · в практики: нет · в инжект: нет/);
  });

  it('k5924: окно 0 из store - вся история, без «из 0» и без подмены на 180', () => {
    store.settings.set('experiments.calibrationWindow', 0);
    try {
      const text = report();
      assert.match(text, /глобальный k: 15 \(окно 15 пар\)/);
      assert.doesNotMatch(text, /окно 15 пар из/);
    } finally {
      store.settings.set('experiments.calibrationWindow', 180);
    }
  });
});

describe('tick-report: крайние случаи', () => {
  it('пустой store: 9 разделов и «нет данных» с причиной', async () => {
    const emptyDir = await mkdtemp(join(tmpdir(), 'tick-report-empty-'));
    const empty = openStore({ file: join(emptyDir, 'orchestrator.db') });
    try {
      const text = buildTickReport({ store: empty, now: NOW });
      for (const heading of SECTIONS) assert.ok(text.includes(heading), heading);
      assert.ok((text.match(/нет данных: /g) ?? []).length >= 9);
    } finally {
      empty.close();
      await rm(emptyDir, { recursive: true, force: true });
    }
  });

  it('k5933: тик-отчёт показывает ненулевую долю work_unknown (other) среди пар с C', async () => {
    const mixDir = await mkdtemp(join(tmpdir(), 'tick-report-mix-'));
    const mix = openStore({ file: join(mixDir, 'orchestrator.db') });
    try {
      mix.columns.save({ id: 'c1', title: 'Todo', position: 1 });
      const seed = (card, stages) => {
        mix.cards.create({ id: card, columnId: 'c1', title: card, type: 'feat' });
        mix.measurements.add({
          cardId: card, agent: 'coder-2', model: 'm-a', complexity: 2, estimateMin: 12,
          startTs: '2026-12-18T08:00:00.000Z', finishTs: '2026-12-18T08:12:00.000Z',
          stages, stagesSource: stages.some((s) => s.name !== 'other') ? 'hooks' : 'agent',
        });
      };
      seed('w1', [{ name: 'implement', sec: 720 }]);
      seed('u1', [{ name: 'other', sec: 720 }]);
      const text = buildTickReport({ store: mix, now: NOW });
      assert.match(text, /работа не разделена \(other\): 50% \(1 из 2 пар с C\)/);
      assert.match(text, /именованных работ 1 · legacy clean 0/);
    } finally {
      mix.close();
      await rm(mixDir, { recursive: true, force: true });
    }
  });

  it('без store и с неразборчивым now - TypeError', () => {
    assert.throws(() => buildTickReport({}), /store/);
    assert.throws(() => buildTickReport({ store, now: 'не дата' }), /now/);
  });

  it('C-группа n<3: честный fallback на глобальный k с уровнем доверия и n', async () => {
    const smallDir = await mkdtemp(join(tmpdir(), 'tick-report-small-'));
    const small = openStore({ file: join(smallDir, 'orchestrator.db') });
    try {
      small.columns.save({ id: 'c1', title: 'Todo', position: 1 });
      small.columns.save({ id: 'c2', title: 'In Progress', position: 2 });
      small.cards.create({ id: 'k1', columnId: 'c2', title: 'В работе', complexity: 2, estimateMin: 20, type: 'feat' });
      small.measurements.add({
        cardId: 'k1', agent: 'coder-1', model: 'm-a', startTs: '2026-12-18T11:30:00.000Z',
        complexity: 2, estimateMin: 20,
      });
      // Две пары C2 (мало, n<5) и три пары C3: глобальный k = 10.
      const closed = [
        { card: 'h1', complexity: 2, minutes: 8, model: 'm-a' },
        { card: 'h2', complexity: 2, minutes: 8, model: 'm-b' },
        { card: 'h3', complexity: 3, minutes: 30, model: 'm-a' },
        { card: 'h4', complexity: 3, minutes: 30, model: 'm-b' },
        { card: 'h5', complexity: 3, minutes: 30, model: 'm-c' },
      ];
      closed.forEach((item, index) => {
        small.cards.create({ id: item.card, columnId: 'c1', title: item.card, type: 'feat' });
        const start = Date.UTC(2026, 11, 18, 8, index * 2, 0);
        small.measurements.add({
          cardId: item.card, agent: 'coder-2', model: item.model, complexity: item.complexity, estimateMin: item.complexity * 4,
          startTs: new Date(start).toISOString(), finishTs: new Date(start + item.minutes * 60000).toISOString(),
        });
      });
      const text = buildTickReport({ store: small, now: NOW });
      assert.match(text, /глобальный k: 10 \(окно 5 пар из 180\)/);
      assert.match(text, /C2 · P50 20 мин · P80 20 мин · \[8;20\] \(k=10, n=5, доверие: глобальный k, группа: глобальный k\)/);
    } finally {
      small.close();
      await rm(smallDir, { recursive: true, force: true });
    }
  });
});
