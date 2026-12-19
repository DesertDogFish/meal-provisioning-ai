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
  store.cards.create({ id: 'k1', columnId: 'c2', title: 'Карточка в работе', complexity: 3, estimateMin: 10 });
  store.cards.create({ id: 'k2', columnId: 'c1', title: 'Следующая задача', priority: 'P1' });
  // Открытый замер: 30 минут к моменту NOW, последний этап implement.
  store.measurements.add({
    cardId: 'k1', agent: 'coder-1', model: 'm-a', startTs: '2026-12-18T11:30:00.000Z',
    complexity: 3, estimateMin: 10, stages: [{ name: 'study', sec: 300 }, { name: 'implement', sec: 600 }],
  });
  // Закрытые замеры для калибровки: у всех unit = факт / C = 10 минут на единицу C.
  const closed = [
    { complexity: 3, startTs: '2026-12-18T09:00:00.000Z', finishTs: '2026-12-18T09:30:00.000Z', estimateMin: 10 },
    { complexity: 2, startTs: '2026-12-18T09:40:00.000Z', finishTs: '2026-12-18T10:00:00.000Z', estimateMin: 10 },
    { complexity: 1, startTs: '2026-12-18T10:10:00.000Z', finishTs: '2026-12-18T10:20:00.000Z', estimateMin: 10 },
  ];
  for (const measurement of closed) store.measurements.add({ agent: 'coder-2', model: 'm-a', ...measurement });
  store.events.append({
    kind: 'iteration_closed', ts: '2026-12-18T10:30:00.000Z', actor: 'lead',
    payload: { iteration: 42, card: 'k7', totalMin: 25, estimateMin: 20, errorPct: 25 },
  });
  store.settings.set('pool.models', [{ model: 'm-a', count: 2 }, { model: 'm-b', count: 1 }]);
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
    // 1: карточка в работе и её открытый замер, прогноз C3 × k=10.
    assert.match(text, /\| k1 \| Карточка в работе \| coder-1 \| m-a \| implement \|/);
    assert.match(text, /C3 · прогноз 30 мин \(k=10, n=3\) · база 10 мин/);
    assert.match(text, /30 мин \(с /);
    // 2: последняя итерация и факт против оценки из события.
    assert.match(text, /итерация 42 · k7/);
    assert.match(text, /25 мин против 20 мин \(Δ \+5 мин, \+25%\)/);
    // 5: k - медиана unit по 3 парам, окно из настроек по умолчанию.
    assert.match(text, /глобальный k: 10 \(окно 3 пар из 20\)/);
    assert.match(text, /по сложности: C1 10 · C2 10 · C3 10 · C4 10 · C5 10/);
    // 8: первая карточка Todo.
    assert.match(text, /k2 · Следующая задача · почему: первая в Todo по порядку доски; приоритет P1/);
    // 9: 3 слота пула, один занят открытым замером m-a.
    assert.match(text, /слотов занято: 1 из 3/);
    assert.match(text, /m-a ×2: занято 1, свободно 1/);
    assert.match(text, /m-b ×1: занято 0, свободно 1/);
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

  it('без store и с неразборчивым now - TypeError', () => {
    assert.throws(() => buildTickReport({}), /store/);
    assert.throws(() => buildTickReport({ store, now: 'не дата' }), /now/);
  });
});
