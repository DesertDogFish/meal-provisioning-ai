/// <reference types="vitest/globals" />
import { describe, expect, it } from 'vitest';

import {
  DASHBOARD_MARKER, METRICS_COLUMNS, boardData, cardLine, contentHash, dashboardLegend, dashboardProblems,
  displayValue, flakesOf, localDate, medianOf, metricLine, moscowNow, notePart, numOf, parseMetricsRows,
  parseRetroIterations, readScale, renderDashboard, sectionAcceptance, sectionBoard, sectionEstimateCalibration,
  sectionBudgets, sectionFeedback, sectionHypotheses, sectionImprovement, sectionInject, sectionMetrics, sectionPractices, sectionSettings, sectionSnapshot, sectionSummary, sectionTails,
  hypothesisSignals, parseHypothesisRows, summaryProblems, trendOf,
} from '../dsh-orchestrator/lib/dashboard-sections.mjs';
import { parseCardEstimate } from '../dsh-orchestrator/lib/guard/lib/estimate-calibration.mjs';
import { PRACTICES_MAX_KB } from '../dsh-orchestrator/lib/guard/lib/practices.mjs';

const RETRO = [
  '# Ретро-журнал',
  '',
  '## Итерация 121 · 12.12.2026 · k1730',
  'текст',
  '## Итерация 122 · 13.12.2026 · k1665',
  'текст',
].join('\n');

const METRICS = [
  '| дата | карточка | минут кода | минут ревью | раунды | гейтов | флейки | файлов | дерево | итог | заметка |',
  '|---|---|---|---|---|---|---|---|---|---|---|',
  '| 2026-12-12 | k1730 | 25 | 3 | 2 | 4 | 1 | 3 | 120 | 28 | [тип: bug] |',
  '| 2026-12-13 | k1665 | 40 | 8 | 1 | 3 | 0 | 2 | 90 | 48 | [тип: tech] |',
].join('\n');

const BOARD = {
  columns: [{ id: 'c1', title: 'Todo' }, { id: 'c2', title: 'In Progress' }, { id: 'c3', title: 'Review' }, { id: 'c4', title: 'Done' }],
  completedColumnId: 'c4',
  cards: [
    { id: 'k1', columnId: 'c1', title: 'старая', priority: 'low', createdAt: '2026-12-01T00:00:00.000Z' },
    { id: 'k2', columnId: 'c2', title: 'сейчас', priority: 'high', createdAt: '2026-12-13T00:00:00.000Z' },
    { id: 'k3', columnId: 'c4', title: 'готова', priority: 'medium', createdAt: '2026-12-10T00:00:00.000Z' },
  ],
};

/** 12 строк: последние 5 и предыдущие 5 различаются - видно тренд. */
const ROWS = Array.from({ length: 12 }, (_, i) => ({
  date: '2026-12-0' + ((i % 9) + 1),
  card: 'k' + (i + 1),
  tCode: String((i + 1) * 2),
  tReview: String(i + 1),
  rounds: '1',
  gates: '2',
  flakes: '0',
  files: String((i % 4) + 1),
  tree: '10',
  total: 'PASS',
  note: '[модель: m] [тип: bug]' + (i % 3 === 0 ? ' [объём: ' + ((i + 1) * 10) + ' строк]' : ''),
}));

const HYPO = [
  '| H1 | 12.12 | гипотеза один | предсказание 1 | метрика | проверяется | доказательство |',
  '| H2 | 12.12 | гипотеза два | предсказание 2 | метрика | подтверждена | следствие: правило работает |',
  '| H3 | 12.12 | гипотеза три | предсказание 3 | метрика | снята | устарела |',
  '- Наблюдение по H1 (итерация 122): что-то',
  '- Наблюдение по H1 (итерация 123): ещё',
].join('\n');

const INJECT = 'Гипотезы в инжекте: H5, H10\n[стенд] **Стенд до гейтов** (H5)\n[микрополоса] **Мелкое не эскалировать** (H10)\n';

const POOL = { size: 2, members: ['coder-1', 'coder-2'], reviewer: 1, worktreePolicy: 'all-coders', midSessionChange: { allowed: true, requiresApproval: 'owner' } };
const GATES = [
  { name: 'guard', protects: 'доска и журналы', command: 'node scripts/guard.mjs --strict', scripted: true },
  { name: 'bundle', protects: 'размер сборки', command: 'npm run build', scripted: false },
];
const REVIEWS = [
  { at: '2026-12-12T10:00:00.000Z', card: 'k1', verdict: 'approve', reviewer: 'r1' },
  { at: '2026-12-13T10:00:00.000Z', card: 'k2', verdict: 'block', reviewer: 'r1' },
];
const CARDS = [
  { id: 'k1', columnTitle: 'Todo', title: 'ускорить гейт', label: 'tech', priority: 'high', createdAt: '2026-12-01T00:00:00.000Z' },
  { id: 'k2', columnTitle: 'Review', title: 'правила качества', note: '', priority: 'high', createdAt: '2026-12-02T00:00:00.000Z' },
];

/**
 * Инвариант читаемости (k2455): у каждой строки метрики есть источник и «как читать»;
 * тренд — только когда есть прошлый замер, фразы-заглушки быть не должно;
 * у каждой таблицы - подпись периода/источника над ней.
 */
function readabilityProblems(md) {
  const problems = [];
  const lines = String(md).split('\n');
  lines.forEach((line, i) => {
    if (line.startsWith('- **')) {
      if (!line.includes('источник: ')) problems.push('метрика без источника: ' + line.slice(0, 90));
      if (!line.includes('как читать: ')) problems.push('метрика без «как читать»: ' + line.slice(0, 90));
      if (line.includes('нет данных для сравнения')) problems.push('метрика с фразой-заглушкой тренда: ' + line.slice(0, 90));
    }
    if (line.startsWith('|') && !(lines[i - 1] ?? '').startsWith('|') && !/^\|[\s|:-]+\|$/.test(line)) {
      const caption = lines.slice(Math.max(0, i - 4), i).join('\n');
      if (!caption.includes('источник:')) problems.push('таблица без подписи источника: ' + line.slice(0, 90));
    }
  });
  return problems;
}

describe('dashboard-sections: парсеры источников', () => {
  it('ретро: номера итераций по порядку', () => {
    expect(parseRetroIterations(RETRO).map((e) => e.label)).toEqual(['121', '122']);
  });

  it('ретро: пустой текст - пустой список', () => {
    expect(parseRetroIterations('')).toEqual([]);
  });

  it('метрики: 11 столбцов по шапке', () => {
    const rows = parseMetricsRows(METRICS);
    expect(rows).toHaveLength(2);
    expect(Object.keys(rows[0])).toEqual(METRICS_COLUMNS);
    expect(rows[1]).toMatchObject({ date: '2026-12-13', card: 'k1665', tCode: '40', tReview: '8', flakes: '0' });
  });

  it('доска: счётчики по колонкам', () => {
    const data = boardData(BOARD);
    expect(data.counts).toEqual({ Todo: 1, 'In Progress': 1, Review: 0, Done: 1 });
    expect(data.completedColumnId).toBe('c4');
  });
});

describe('dashboard-sections: метрика с контекстом (k2455)', () => {
  it('полная строка: значение, единица, период, выборка, источник, как читать, тренд', () => {
    const line = metricLine({
      label: 'медиана кода', value: 20, unit: 'мин', period: 'последние 5 итераций', source: 'tasks/metrics-log.md',
      n: 5, of: 196, reading: 'хорошо', trend: 'хуже на 2 мин (было 18)',
    });
    expect(line).toBe('- **медиана кода: 20 мин** · последние 5 итераций · выборка n=5 из 196 · источник: tasks/metrics-log.md · как читать: хорошо · тренд: хуже на 2 мин (было 18)');
  });

  it('без периода - ошибка, а не голое число', () => {
    expect(() => metricLine({ label: 'x', value: 1, source: 's' })).toThrow(/период/);
  });

  it('без источника - ошибка', () => {
    expect(() => metricLine({ label: 'x', value: 1, period: 'p' })).toThrow(/источник/);
  });

  it('без значения - ошибка', () => {
    expect(() => metricLine({ label: 'x', value: null, period: 'p', source: 's' })).toThrow(/значения/);
  });

  it('нет тренда - хвост тренда отсутствует, а не фраза-заглушка', () => {
    const line = metricLine({ label: 'x', value: 1, period: 'p', source: 's' });
    expect(line).not.toContain('тренд:');
    expect(line).not.toContain('нет данных для сравнения');
    expect(metricLine({ label: 'x', value: 1, period: 'p', source: 's', trend: 'лучше' })).toContain('тренд: лучше');
  });

  it('шкала: хорошо / норма / плохо по порогам', () => {
    expect(readScale(15, { good: 20, normal: 35, unit: 'мин' })).toMatch(/^хорошо/);
    expect(readScale(25, { good: 20, normal: 35, unit: 'мин' })).toMatch(/^норма/);
    expect(readScale(40, { good: 20, normal: 35, unit: 'мин' })).toMatch(/^плохо/);
  });

  it('шкала: когда больше - лучше', () => {
    expect(readScale(90, { good: 80, normal: 50, lowerIsBetter: false })).toMatch(/^хорошо/);
    expect(readScale(60, { good: 80, normal: 50, lowerIsBetter: false })).toMatch(/^норма/);
    expect(readScale(10, { good: 80, normal: 50, lowerIsBetter: false })).toMatch(/^плохо/);
  });

  it('шкала: без порогов вердикта нет (не выдумываем)', () => {
    expect(readScale(10, {})).toBeNull();
    expect(readScale(null, { good: 1 })).toBeNull();
  });

  it('тренд: хуже / лучше / без изменений / нет данных', () => {
    expect(trendOf(20, 14, { unit: 'мин' })).toBe('хуже на 6 мин (было 14)');
    expect(trendOf(14, 20, { unit: 'мин' })).toBe('лучше на 6 мин (было 20)');
    expect(trendOf(5, 5, { unit: 'мин' })).toBe('без изменений (5 мин)');
    expect(trendOf(null, 5)).toBe('');
  });

  it('медиана: нечётная, чётная и с «не замерено»', () => {
    expect(medianOf([3, 1, 2])).toBe(2);
    expect(medianOf([4, 1, 3, 2])).toBe(2);
    expect(medianOf(['—', null, 5])).toBe(5);
    expect(medianOf([])).toBeNull();
  });

  it('разбор ячеек: число, флейки, кусок заметки', () => {
    expect(numOf('40')).toBe(40);
    expect(numOf('1 из 4')).toBe(1);
    expect(numOf('—')).toBeNull();
    expect(numOf('PASS')).toBeNull();
    expect(flakesOf('1 из 4')).toEqual({ bad: 1, total: 4, quarantine: null });
    expect(flakesOf('0')).toEqual({ bad: 0, total: 0, quarantine: null });
    expect(flakesOf('4')).toEqual({ bad: null, total: null, quarantine: 4 });
    expect(flakesOf('—')).toEqual({ bad: null, total: null, quarantine: null });
    expect(notePart('[модель: sub/x] [тип: bug]', 'тип')).toBe('bug');
    expect(notePart('', 'тип')).toBeNull();
  });

  it('легенда объясняет формат метрики', () => {
    const md = dashboardLegend();
    expect(md).toContain('# Дашборд среза разработки');
    expect(md).toContain('Как читать метрику');
    expect(md).toContain('Содержание');
  });
});

describe('dashboard-sections: секции', () => {
  it('срез сейчас: итерация, свежесть журнала и карточка в работе', () => {
    const md = sectionSnapshot({
      iteration: '122', date: '2026-12-13', today: '2026-12-14', metrics: [{}, {}],
      inProgress: [{ id: 'k2', title: 'сейчас', priority: 'high', createdAt: '2026-12-13T00:00:00.000Z' }],
    });
    expect(md).toContain('## 1. Срез: где мы сейчас');
    expect(md).toContain('- **итерация: 122**');
    expect(md).toContain('источник: tasks/retro-log.md');
    expect(md).toContain('старше сегодня на 1 дн.');
    expect(md).toContain('| k2 · сейчас | high | 2026-12-13 03:00');
    expect(md).toContain('- **строк метрик: 2 строки**');
  });

  it('срез сейчас: без работы - ноль, а не прочерк', () => {
    expect(sectionSnapshot({})).toContain('- **в работе: 0 карточек**');
  });

  it('доска: очередь, приоритеты, возраст и все открытые', () => {
    const md = sectionBoard(BOARD, { today: '2026-12-13', now: new Date('2026-12-13T12:00:00.000Z') });
    expect(md).toContain('## 2. Доска: очередь, работа, долг');
    expect(md).toContain('- **открыто: 2 карточки**');
    expect(md).toContain('- **приоритет открытых: high 1 · medium 0 · low 1 · без приоритета 0**');
    expect(md).toContain('| In Progress | 1 | в работе; норма = 2 (кодеры в пуле) |');
    expect(md).toContain('| Done (готово) | 1 |');
    expect(md).toContain('| k2 · сейчас | In Progress | high | 2026-12-13 03:00');
    expect(md).toContain('12 ч | нет оценки |');
    expect(md).toContain('| k1 · старая | Todo | low | 2026-12-01 03:00');
    expect(md).toContain('ждёт 12 дн.');
    expect(md).toContain('- **оценка открытых: 0 из 2 карточек**');
  });

  it('доска: оценка из note «Оценка: C4 · 20 мин» видна у открытой карточки', () => {
    const board = {
      columns: [{ id: 'c1', title: 'Todo' }, { id: 'c4', title: 'Done' }],
      completedColumnId: 'c4',
      cards: [
        { id: 'k1', columnId: 'c1', title: 'с оценкой', priority: 'high', createdAt: '2026-12-13T00:00:00.000Z', note: 'Задача: tasks/x.md', complexity: 4, estimateMinutes: 20 },
        { id: 'k2', columnId: 'c1', title: 'без', priority: 'low', createdAt: '2026-12-13T00:00:00.000Z', note: 'Задача: tasks/y.md' },
      ],
    };
    const md = sectionBoard(board, { today: '2026-12-13' });
    expect(md).toContain('| k1 · с оценкой | Todo | high | 2026-12-13 03:00');
    expect(md).toContain('C4 · 20 мин |');
    expect(md).toContain('| k2 · без | Todo | low | 2026-12-13 03:00');
    expect(md).toContain('- **оценка открытых: 1 из 2 карточек**');
  });

  it('оценка читается из полей карточки, note и мусор - не оценка', () => {
    expect(parseCardEstimate({ complexity: 4, estimateMinutes: 20 })).toEqual({ complexity: 4, min: 20 });
    expect(parseCardEstimate({ complexity: 2, estimateMin: 7.5 })).toEqual({ complexity: 2, min: 7.5 });
    expect(parseCardEstimate({ note: 'Оценка: C4 · 20 мин' })).toBeNull();
    expect(parseCardEstimate({ complexity: 9, estimateMinutes: 20 })).toBeNull();
    expect(parseCardEstimate(null)).toBeNull();
  });

  it('файл: маркер первой строкой и обе секции', () => {
    const md = renderDashboard({ date: '2026-12-13', sections: [sectionSnapshot({}), sectionBoard(BOARD)] });
    const first = md.split('\n')[0];
    expect(first.startsWith(DASHBOARD_MARKER)).toBe(true);
    expect(first).toMatch(/sha256:[0-9a-f]{64}/);
    expect(md).toContain('## 1. Срез: где мы сейчас');
    expect(md).toContain('## 2. Доска: очередь, работа, долг');
    expect(md.match(/## \d\. /g)).toHaveLength(2);
  });

  it('файл: дата и время генерации в шапке, время хэш не меняет', () => {
    const a = renderDashboard({ date: '2026-12-13', sections: ['## 5. Теории', '| H1 | x |'] });
    const b = renderDashboard({ date: '2026-12-13', time: '18:28', sections: ['## 5. Теории', '| H1 | x |'] });
    expect(b).toContain('> Обновлён: 2026-12-13 18:28 (МСК)');
    expect(b.split('\n')[2].startsWith('> Обновлён: 2026-12-13')).toBe(true);
    expect(contentHash(a)).toBe(contentHash(b));
  });

  it('время генерации: Москва, а не UTC и не машинный пояс', () => {
    expect(moscowNow(new Date('2026-12-13T15:28:00Z'))).toEqual({ date: '2026-12-13', time: '18:28' });
    expect(moscowNow(new Date('2026-12-13T23:30:00Z'))).toEqual({ date: '2026-12-14', time: '02:30' });
  });
});

describe('dashboard-sections: остальные секции', () => {
  it('практики: пул и гейты', () => {
    const md = sectionPractices({
      pool: POOL,
      activeCoders: ['coder-1'],
      gates: [{ name: 'guard', protects: 'доска и журналы', command: 'node scripts/guard.mjs', scripted: true }],
    });
    expect(md).toContain('- **кодеров в пуле: 2**');
    expect(md).toContain('- **пул: занято 1 из 2**');
    expect(md).toContain('свободные слоты: coder-2');
    expect(md).toContain('- **ревьюеров: 1**');
    expect(md).toContain('- **изоляция правок: all-coders**');
    expect(md).toContain('| guard | доска и журналы | node scripts/guard.mjs | да |');
  });

  it('k2529: свободных слотов нет - честно, а не пустой список', () => {
    const md = sectionPractices({ pool: POOL, activeCoders: ['coder-1', 'coder-2'] });
    expect(md).toContain('- **пул: занято 2 из 2**');
    expect(md).toContain('свободных слотов нет');
  });

  it('практики: без пула - честно «не объявлен»', () => {
    expect(sectionPractices({})).toContain('- **пул кодеров: не объявлен**');
  });

  it('инжект: блоки и гипотезы при них', () => {
    const md = sectionInject(INJECT);
    expect(md).toContain('| [стенд] | Стенд до гейтов | H5 |');
    expect(md).toContain('- **блоков: 2**');
    expect(md).toContain('- **без явного блока: 0**');
    expect(md).toContain('нет - каждая гипотеза привязана к блоку.');
  });

  it('гипотезы: статусы словами, открытые и подтверждённые', () => {
    const md = sectionHypotheses(HYPO);
    expect(md).toContain('- **гипотез в реестре: 3**');
    expect(md).toContain('| проверяется | 1 | открыта: ждёт наблюдений и вердикта |');
    expect(md).toContain('| подтверждена | 1 | правило доказано, живёт в процессах |');
    expect(md).toContain('| H1 | гипотеза один | 2 | 123 |');
    expect(md).toContain('| H2 | гипотеза два | следствие: правило работает |');
    expect(md).toContain('- опровергнуты или сняты (мёртвые): H3');
  });

  it('гипотезы: открытая без наблюдений - потеря, а не статус', () => {
    const md = sectionHypotheses([
      '| H1 | 12.12 | открытая без наблюдений | предсказание 1 | метрика | проверяется | — |',
      '| H2 | 12.12 | открытая с наблюдением | предсказание 2 | метрика | проверяется | — |',
      '| H3 | 12.12 | подтверждённая | предсказание 3 | метрика | подтверждена | доказательство |',
      '- Наблюдение по H2 (итерация 122): что-то',
    ].join('\n'));
    expect(md).toContain('- **открытых без наблюдений: 1**');
    expect(md).toContain('открытые без наблюдений: H1 - теории без проверки');
  });

  it('теории из отчётов: очередь считает ожидающие, старейшую и авторов', () => {
    const rows = [
      { id: 'T-0001', at: '2026-12-10T10:00:00Z', card: 'k100', agent: 'coder-1m', status: 'ждёт проверки', observed: '3 из 5 тестов падают', mechanism: 'm', prediction: 'p', measure: 'x', impact: 'i' },
      { id: 'T-0002', at: '2026-12-12T10:00:00Z', card: 'k101', agent: 'reviewer-1', status: 'ждёт проверки', observed: 'ревью без чисел', mechanism: 'm', prediction: 'p', measure: 'x', impact: 'i' },
      { id: 'T-0003', at: '2026-12-13T10:00:00Z', card: 'k102', agent: 'coder-1m', status: 'подтверждена', observed: 'уже проверена', mechanism: 'm', prediction: 'p', measure: 'x', impact: 'i' },
    ].map((r) => JSON.stringify(r)).join('\n');
    const md = sectionHypotheses(HYPO, { theoriesText: rows, now: new Date('2026-12-15T10:00:00Z') });
    expect(md).toContain('### Теории в ожидании проверки (2)');
    expect(md).toContain('- **теорий в очереди: 2**');
    expect(md).toContain('- **старейшая: T-0001**');
    expect(md).toContain('- **от кого: coder-1m 1, reviewer-1 1**');
    expect(md).toContain('| T-0001 | k100 | coder-1m |');
    expect(md).not.toContain('| T-0003 |');
  });

  it('теории из отчётов: пустой реестр - честный ноль, а не пропуск', () => {
    const md = sectionHypotheses(HYPO);
    expect(md).toContain('### Теории в ожидании проверки (0)');
    expect(md).toContain('очередь пуста');
  });

  it('теории из отчётов: пути, итоги и статусы - каждый путь виден', () => {
    const base = { at: '2026-12-14T10:00:00Z', card: 'k100', agent: 'coder-1m', observed: 'o', mechanism: 'm', prediction: 'p', measure: 'x', impact: 'i' };
    const rows = [
      { ...base, id: 'T-0001', status: 'подтверждена', evidence: '5 из 5', path: 'card', pathCard: 'k3650' },
      { ...base, id: 'T-0002', status: 'подтверждена', evidence: '3 из 3', path: 'inject', inject: { from: 32, to: 33 } },
      { ...base, id: 'T-0003', status: 'подтверждена', evidence: '2 из 2', path: 'practices', pathReason: '3 повтора', practice: { tag: 'process' } },
      { ...base, id: 'T-0004', status: 'подтверждена', evidence: '1 из 1' },
      { ...base, id: 'T-0005', status: 'опровергнута', evidence: '0 из 5' },
    ].map((r) => JSON.stringify(r)).join('\n');
    const md = sectionHypotheses(HYPO, { theoriesText: rows, now: new Date('2026-12-15T10:00:00Z') });
    expect(md).toContain('### Пути подтверждённых теорий (3)');
    expect(md).toContain('- **карточка: 1**');
    expect(md).toContain('- **инжект: 1**');
    expect(md).toContain('- **практики: 1**');
    expect(md).toContain('- **без пути: 1**');
    expect(md).toContain('| T-0001 | подтверждена | карточка | k3650 |');
    expect(md).toContain('| T-0002 | подтверждена | инжект | бюджет 32→33 |');
    expect(md).toContain('| T-0003 | подтверждена | практики | process · 3 повтора |');
    expect(md).toContain('| опровергнута | 1 |');
  });

  it('метрики: медианы последних 5, тренд к прошлой пятёрке и агрегат по журналу', () => {
    const md = sectionMetrics(ROWS);
    expect(md).toContain('- **медиана кода: 20 мин**');
    expect(md).toContain('тренд: хуже на 10 мин (было 10)');
    expect(md).toContain('- **медиана кода по всему журналу: 12 мин**');
    expect(md).toContain('- **самая дорогая итерация: k12 - 36 мин**');
    expect(md).toContain('- **строк без этапов: 0 из 12 строк**');
  });

  it('метрики: последние 5 в таблице, более старые - нет', () => {
    const md = sectionMetrics(ROWS);
    expect(md).toContain('| 2026-12-08 | k8 |');
    expect(md).not.toContain('| 2026-12-02 | k2 |');
  });

  it('метрики: итог итерации - не минуты (раньше «самая дорогая» молчала)', () => {
    const rows = [{ date: '2026-12-13', card: 'k1', tCode: '5', tReview: '5', total: 'PASS', flakes: '0', note: '' }];
    const md = sectionMetrics(rows);
    expect(md).toContain('самая дорогая итерация: k1 - 10 мин');
  });

  it('метрики: «не замерено» - словом с причиной, а не «?»', () => {
    const md = sectionMetrics([{ date: '2026-12-13', card: 'k1', tCode: '5', tReview: '—', flakes: '0', note: '' }]);
    expect(md).toContain('- **медиана ревью: нет данных: минуты ревью не замерены**');
  });

  it('displayValue: пусто и «—» получают причину, причина из журнала сохраняется, 0 остаётся нулём', () => {
    expect(displayValue('', 'не замерено')).toBe('нет данных: не замерено');
    expect(displayValue('—', 'не замерено')).toBe('нет данных: не замерено');
    expect(displayValue('нет данных: ревью не было', 'не замерено')).toBe('нет данных: ревью не было');
    expect(displayValue('нет данных:', 'x')).toBe('нет данных: причина не указана');
    expect(displayValue('0', 'x')).toBe('0');
  });

  it('таблица метрик: у пустых ячеек причина, прочерка нет', () => {
    const md = sectionMetrics([{ date: '2026-12-13', card: 'k1', tCode: '5', tReview: '', flakes: '', rounds: '', gates: '', files: '', note: '' }]);
    expect(md).toContain('нет данных: минуты ревью не замерены');
    expect(md).toContain('нет данных: раунды не замерены');
    expect(md).toContain('нет данных: объём не записан');
    const dataRow = md.split('\n').find((l) => l.startsWith('| 2026-12-13 | k1 |'));
    expect(dataRow).not.toContain('| — |');
  });

  it('метрики: контекст строк - тип, модель, этапы', () => {
    const md = sectionMetrics([{ date: '2026-12-13', card: 'k1', tCode: '5', tReview: '5', total: 'PASS', flakes: '0', note: '[модель: sub/x] [тип: bug] [этапы: study 2 · implement 8]' }]);
    expect(md).toContain('| k1 | bug | sub/x | study 2 · implement 8 | PASS |');
  });

  it('приёмка: ревью, последний вердикт и долг high в Review', () => {
    const md = sectionAcceptance({ reviews: REVIEWS, cards: [{ columnTitle: 'Review', priority: 'high' }] });
    expect(md).toContain('- **ревью approve / block: 1 / 1**');
    expect(md).toContain('- **последний вердикт: 2026-12-13');
    expect(md).toContain('block · k2');
    expect(md).toContain('- **high без ревью (Review): 1 карточка**');
    expect(md).toContain('| k2 | block | r1 |');
  });

  it('улучшение: карточка процесса без метки tech видна по заголовку и заметке', () => {
    const md = sectionImprovement({
      cards: [
        { id: 'k1', columnTitle: 'Todo', title: 'правила процесса по режимам', note: 'Задача: tasks/mode-rules.md' },
        { id: 'k2', columnTitle: 'Todo', title: 'один модуль правил', note: 'Задача: tasks/improve-2.md\nКратко: их используют guard и drift' },
        { id: 'k3', columnTitle: 'Todo', title: 'наполнить каталог', note: 'Задача: tasks/product-data-fill.md' },
        { id: 'k4', label: 'tech', columnTitle: 'Done', title: 'готово', note: '' },
      ],
    });
    expect(md).toContain('| k1 | Todo |');
    expect(md).toContain('| k2 | Todo |'); 
    expect(md).not.toContain('| k3 |');
    expect(md).not.toContain('| k4 |');
  });

  it('улучшение: пусто - честная заглушка', () => {
    expect(sectionImprovement({})).toContain('открытых карточек процесса нет');
  });

  it('улучшение: открытые tech-карточки и ретро', () => {
    const md = sectionImprovement({
      cards: [
        { id: 'k9', label: 'tech', columnTitle: 'Todo', title: 'ускорить процесс гейта' },
        { id: 'k8', label: 'tech', columnTitle: 'Done', title: 'готово процесс' },
      ],
      lastRetro: 'итерация 122 закрыта',
    });
    expect(md).toContain('| k9 | Todo | ускорить процесс гейта |');
    expect(md).not.toContain('| k8 |');
    expect(md).toContain('**Последнее ретро:** итерация 122 закрыта');
  });

  it('карточка: id · заголовок (обрезан) · приоритет', () => {
    expect(cardLine({ id: 'k1', title: 'короткий', priority: 'high' })).toBe('k1 · короткий · high');
    const cut = cardLine({ id: 'k2', title: 'x'.repeat(100), priority: null });
    expect(cut.startsWith('k2 · ')).toBe(true);
    expect(cut.endsWith('…')).toBe(true);
    expect(cut.length).toBeLessThanOrEqual('k2 · '.length + 70);
  });

  it('хвосты: значения по умолчанию', () => {
    const md = sectionTails({ flakeSum: 3 });
    expect(md).toContain('- **флейки в последних 20 итерациях: 3 нечистых прогона**');
    expect(md).toContain('guard: не запускался');
  });

  it('хвосты: с guard - проблемы, новые и legacy долги, что не запускалось', () => {
    const md = sectionTails({
      guardText: 'Проблемы: 2 штуки [итерации 1 · дрейф 1].\nПроверок пройдено: 22.\n  • Done без итерации (новые): k1, k2\nитерации: legacy-долг до правила - 3 карточек (не новый)\n',
      flakeSum: 1,
      notRun: ['parity'],
    });
    expect(md).toContain('- **guard: 2 проблемы**');
    expect(md).toContain('[итерации 1 · дрейф 1] - чинить до сдачи');
    expect(md).toContain('- **Done без итерации: 2 новых / 3 legacy**');
    expect(md).toContain('- **не запускалось в этой генерации: parity**');
  });

  it('хвосты: чистый guard', () => {
    expect(sectionTails({ guardText: 'Проверок пройдено: 22.' })).toContain('- **guard: чист**');
  });
});

describe('dashboard-sections: оценка vs факт и калибровка (k2503)', () => {
  const RECORDS = [
    { kind: 'finish', card: 'k1', agent: 'c1', complexity: 3, estimate_min: 30, total_min: 12 },
    { kind: 'finish', card: 'k2', agent: 'c1', complexity: 3, estimate_min: 45, total_min: 15 },
    { kind: 'finish', card: 'k3', agent: 'c1', complexity: 4, estimate_min: 90, total_min: 18 },
    { kind: 'finish', card: 'k4', agent: 'c1', complexity: 2, estimate_min: 20, total_min: 4.5 },
    { kind: 'finish', card: 'k5', agent: 'c1', estimate_min: 60, total_min: 60 },
    { kind: 'start', card: 'k6', agent: 'c2', estimate_min: 10 },
  ];

  it('сводка: медиана |ошибки|, ±30% и знак систематического промаха', () => {
    const md = sectionEstimateCalibration(RECORDS);
    expect(md).toContain('## 11. Оценки: обещание vs факт');
    expect(md).toContain('- **медиана |ошибки| базы: 18 мин**');
    expect(md).toContain('- **в пределах ±30% (факт): 1 из 5 замеров**');
    expect(md).toContain('20% попаданий');
    expect(md).toContain('- **MedAPE базы: 200 %**');
    expect(md).toContain('- **bias% базы (медиана): 200 %**');
    expect(md).toContain('оценка завышает факт');
  });

  it('честный бэктест: при <11 парах - честное «нет данных», без выдуманных строк', () => {
    const md = sectionEstimateCalibration(RECORDS);
    expect(md).toContain('### Честный rolling-origin бэктест');
    expect(md).toContain('нет честного бэктеста (нужно ≥11 пар с C)');
    expect(md).toContain('LOO-прогноз (диагностика): MedAPE');
    expect(md).toContain('Без C в окне: 1 шт.');
    expect(md).not.toContain('| k5 |');
    expect(md).not.toContain('| k6 |');
  });

  it('калибровка: k группы с усадкой, P80, доверие по n, 3.7 не маскируется', () => {
    const md = sectionEstimateCalibration(RECORDS);
    expect(md).toContain('| C2 | модель не указана × тип не указан × coder × режим не указан × C2 | 1 | 4.5 | 2.3 | 4.3 | 3.1 | глобальный k |');
    expect(md).toContain('| C3 | модель не указана × тип не указан × coder × режим не указан × C3 | 2 | 13.5 | 4.5 | 4.3 | 4.8 | глобальный k |');
    expect(md).toContain('| C4 | модель не указана × тип не указан × coder × режим не указан × C4 | 1 | 18 | 4.5 | 4.3 | 4.6 | глобальный k |');
    expect(md).toContain('| C1 | 4.3 | — | 0 | глобальный k |');
    expect(md).toContain('константа 3.7 не используется');
  });

  it('n калибровки = окну: окно режется после фильтра по C', () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ kind: 'finish', card: 'k' + i, complexity: (i % 3) + 2, estimate_min: 30, total_min: 5 + i }));
    many.splice(0, 0, ...Array.from({ length: 5 }, (_, i) => ({ kind: 'finish', card: 'x' + i, estimate_min: 10, total_min: 1 })));
    const md = sectionEstimateCalibration(many, { window: 10 });
    expect(md).toContain('окно: последние 10 пар с C из 14');
  });

  it('пусто - честное «нет данных», а не нули', () => {
    expect(sectionEstimateCalibration([])).toContain('нет данных: ни одного замера с оценкой и фактом');
    expect(sectionEstimateCalibration([{ kind: 'finish', card: 'k1', total_min: 5 }])).toContain('нет данных');
  });

  it('окно: старые замеры не тянут медиану, если окно маленькое', () => {
    const md = sectionEstimateCalibration(RECORDS, { window: 2 });
    expect(md).toContain('- **в пределах ±30% (факт): 1 из 2 замеров**');
    expect(md).not.toContain('| k1 |');
  });
});

describe('dashboard-sections: бюджеты качества', () => {
  it('факт против бюджета: ок, превышен и не измерено — тремя статусами', () => {
    const at = '2026-12-14T09:00:00.000Z';
    const md = sectionBudgets({
      lint: { budget: { complexity: 93, 'no-console': 0 }, fact: { complexity: 90, 'no-console': 1 }, at },
      dep: { budget: { 'no-circular': 0 }, fact: { 'no-circular': 0 }, at },
      dup: { budget: { percentage: 4.01 }, fact: null },
      bundle: { baseline: 385, limit: 404.25, fact: { app: 392.15 }, at },
      coverageFront: { budget: { components: 95.8 }, fact: { components: 96 }, perFile: 80, at },
      coverageBack: { minimum: 0.7, fact: 72.6, at },
      processBudget: { budget: { injectBlocks: 32, injectHypotheses: 10 }, fact: { blocks: 29, hypotheses: 10 }, at },
      practices: {
        at, bytes: 3700,
        active: [{ tag: 'tests', text: 'практика про тесты — доказательство (k1, 3 прогона) · 14.12.2026' }],
        candidates: [{ tag: 'debug', text: 'кандидат про дебаг — доказательство (k2, 2 прогона) · 14.12.2026' }],
      },
    });
    expect(md).toContain('## 12. Бюджеты качества');
    expect(md).toContain('| гейт | описание | бюджет | факт | последний прогон | автопонижение | индустриальный стандарт | статус |');
    expect(md).toContain('цикломатическая сложность');
    expect(md).toContain('| lint: complexity | цикломатическая сложность функций | ≤ 93 | 90 |');
    expect(md).toContain('нет — вручную (--update)');
    expect(md).toContain('| lint: no-console | console.* в продакшн-коде | ≤ 0 | 1 |');
    expect(md).toContain('ПРЕВЫШЕН');
    expect(md).toContain('| dep: no-circular | круговые импорты модулей фронта | ≤ 0 | 0 |');
    expect(md).toContain('не измерено');
    expect(md).toContain('нет — константа в bundle-size.mjs');
    expect(md).toContain('нет — minimum в pom.xml');
    expect(md).toContain('| coverage бэкенд (JaCoCo) | покрытие бэкенда JaCoCo (LINE) | ≥ 70% | 72.6% |');
    expect(md).toContain('| гейт | описание | бюджет | факт | последний прогон | автопонижение | индустриальный стандарт | статус |');
    expect(md).toContain('≤20/функцию (ESLint default); когнитивная ≤15 (Sonar S3776)');
    expect(md).toContain('≤3% на новый код (Sonar way); jscpd-пример — 3%');
    expect(md).toContain('≤170 КБ critical-path (web.dev); initial ≤150 КБ gzip');
    expect(md).toContain('≥80% на новый код (Sonar way)');
    expect(md).toContain('### Практики (docs/practices.md)');
    expect(md).toContain('активных 1/60 · кандидатов 1');
    expect(md).toContain('| tests | практика про тесты');
    expect(md).toContain('кандидат про дебаг');
    expect(md).toContain('| practices: активные | циклический файл практик кодера (docs/practices.md) | ≤ 60 | 1 |');
    expect(md).toContain(`| practices: размер | размер docs/practices.md | ≤ ${PRACTICES_MAX_KB} КБ |`);
  });

  it('порог размера практик - тот же, что у guard-правила', () => {
    const at = '2026-12-14T09:00:00.000Z';
    const sizeLine = (bytes) => sectionBudgets({ practices: { at, bytes, active: [{ tag: 'tests', text: 'x' }], candidates: [] } })
      .split('\n').find((line) => line.startsWith('| practices: размер'));
    expect(sizeLine((PRACTICES_MAX_KB - 1) * 1024)).toContain('| ок |');
    expect(sizeLine(PRACTICES_MAX_KB * 1024 + 1024)).toContain('| ПРЕВЫШЕН |');
  });
});

describe('dashboard-sections: сводка', () => {
  it('вердикт и таблица показателей; внимание при проблемах', () => {
    const okMd = sectionSummary({ iteration: '233', guardProblems: 0, budgetsOver: 0, flakeRuns: 2, hypothesesOpen: 3, now: new Date('2026-12-14T12:00:00.000Z') });
    expect(okMd).toContain('## 0. Сводка');
    expect(okMd).toContain('**Итог:** спокойно');
    const badMd = sectionSummary({ guardProblems: 2, budgetsOver: 1, flakeRuns: 9, now: new Date('2026-12-14T12:00:00.000Z') });
    expect(badMd).toContain('требует внимания');
    expect(badMd).toContain('ВНИМАНИЕ');
  });
});

describe('dashboard-sections: настройки процесса', () => {
  it('все настройки таблицей: значение, источник, что значит', () => {
    const md = sectionSettings([
      { group: 'Процесс (guard)', key: 'doneLimit', value: 15, source: 'scripts/process-budget.json', description: 'потолок Done' },
      { group: 'Пул кодеров', key: 'pool.size', value: 3, source: 'store → pool', description: 'кодеров одновременно' },
    ]);
    expect(md).toContain('## 13. Настройки процесса');
    expect(md).toContain('| doneLimit | 15 | scripts/process-budget.json | потолок Done |');
    expect(md).toContain('| pool.size | 3 | store → pool | кодеров одновременно |');
    expect(md).toContain('источник: scripts/process-settings.mjs');
  });
});

describe('dashboard-sections: весь срез читается', () => {
  const full = () => renderDashboard({
    date: '2026-12-13',
    sections: [
      dashboardLegend(),
      sectionSummary({ iteration: '199', guardProblems: 0, budgetsOver: 0, flakeRuns: 1, practices: { active: [{ tag: 'tests', text: 'x' }], candidates: [], at: '2026-12-13T00:00:00.000Z' }, hypothesesOpen: 2, now: new Date('2026-12-13T12:00:00.000Z') }),
      sectionSnapshot({ iteration: '199', date: '2026-12-13', today: '2026-12-13', inProgress: [{ id: 'k2455', title: 'дашборд', priority: 'medium', createdAt: '2026-12-13T00:00:00.000Z' }], metrics: ROWS }),
      sectionBoard(BOARD, { today: '2026-12-13' }),
      sectionPractices({ pool: POOL, gates: GATES }),
      sectionInject(INJECT),
      sectionHypotheses(HYPO),
      sectionMetrics(ROWS),
      sectionAcceptance({ reviews: REVIEWS, cards: CARDS }),
      sectionImprovement({ cards: CARDS, lastRetro: 'итерация 199 закрыта' }),
      sectionTails({ guardText: 'Проблемы: 1 штука [гипотезы 1].\nПроверок пройдено: 22.\n  • Done без итерации (новые): k1\n', flakeSum: 0, notRun: ['parity', 'bundle', 'e2e'] }),
      sectionEstimateCalibration([
        { kind: 'finish', card: 'k1', agent: 'c1', complexity: 3, estimate_min: 30, total_min: 12 },
        { kind: 'finish', card: 'k2', agent: 'c1', complexity: 4, estimate_min: 90, total_min: 18 },
      ]),
      sectionSettings([{ group: 'Процесс (guard)', key: 'doneLimit', value: 15, source: 'scripts/process-budget.json', description: 'потолок Done' }]),
    ],
  });

  it('двенадцать секций и легенда на месте', () => {
    const md = full();
    expect(md.match(/## \d+\. /g)).toHaveLength(12);
    expect(md).toContain('# Дашборд среза разработки');
  });

  it('каждая метрика - с источником, чтением и трендом; каждая таблица - с подписью', () => {
    expect(readabilityProblems(full())).toEqual([]);
  });
});

describe('dashboard-sections: P0/P1/P2 отчёта владельца (k3321)', () => {
  it('сводка 0: до 3 проблем guard с командой, долг ревью и внимание при готовой Todo', () => {
    const md = sectionSummary({
      iteration: '250', guardProblems: 2, budgetsOver: 0, budgetsDebt: 1,
      guardList: [
        { text: 'проблема 1', command: 'node scripts/guard.mjs' },
        { text: 'проблема 2', command: 'node scripts/kanban.mjs repair' },
        { text: 'проблема 3', command: 'cmd3' },
        { text: 'проблема 4', command: 'cmd4' },
      ],
      inProgressCount: 1, poolSize: 3, readyTodo: ['k3261'],
      reviewDebt: [{ id: 'k3269', priority: 'high', columnTitle: 'Review' }],
      now: new Date('2026-12-14T12:00:00.000Z'),
    });
    expect(md).toContain('guard: 2 проблемы');
    expect(md).toContain('пул недогружен: k3261 готова - запусти');
    expect(md).toContain('| в работе | 1 из пула 3 · готова k3261 | ВНИМАНИЕ |');
    expect(md).toContain('превышений 0, долг 1');
    expect(md).toContain('проблема 1 — Что вызвать: `node scripts/guard.mjs`');
    expect(md).toContain('проблема 3');
    expect(md).not.toContain('проблема 4');
    expect(md).toContain('долг ревью: k3269 (high, Review)');
  });

  it('метрики: явный 0 — это ноль, карантин отдельно, не смешан с нечистыми прогонами', () => {
    const zeros = sectionMetrics([{ date: '2026-12-15', card: 'k1', tCode: '5', tReview: '5', rounds: '1', gates: '2', flakes: '0', files: '1', note: '' }]);
    expect(zeros).toContain('0 нечистых прогонов');
    expect(zeros).not.toContain('прогоны с флейками не записаны');
    const quarantine = sectionMetrics([{ date: '2026-12-15', card: 'k1', tCode: '5', tReview: '5', rounds: '1', gates: '2', flakes: '4', files: '1', note: '' }]);
    expect(quarantine).toContain('флейки в карантине: 4 теста');
    expect(quarantine).not.toContain('4 нечистых прогона');
    expect(quarantine).not.toContain('4 нечистых прогонов');
    const mixed = sectionMetrics([
      { date: '2026-12-15', card: 'k1', tCode: '5', tReview: '5', rounds: '1', gates: '2', flakes: '1 из 4', files: '1', note: '' },
      { date: '2026-12-15', card: 'k2', tCode: '5', tReview: '5', rounds: '1', gates: '2', flakes: '3', files: '1', note: '' },
    ]);
    expect(mixed).toContain('1 нечистый прогон');
    expect(mixed).toContain('флейки в карантине: 3 теста');
  });

  it('хвосты: лимит флейков из настроек и отдельный карантин', () => {
    const md = sectionTails({ flakeSum: 0, flakeRuns: 6, flakesMax: 13, flakesWindow: 20, flakeQuarantine: 2, flakeQuarantineRows: 1 });
    expect(md).toContain('6 из 20 (лимит 13)');
    expect(md).toContain('ок — выше лимита новая работа блокируется');
    expect(md).not.toContain('лимит 5');
    expect(md).toContain('флейки в карантине: 2 теста');
    expect(md).toContain('0 нечистых прогонов');
  });

  it('бюджеты: долг покрывает превышение, coverage backend отдельной строкой, старый bundle помечен', () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    const md = sectionBudgets({
      lint: { budget: { 'max-lines': 21, complexity: 80 }, fact: { 'max-lines': 22, complexity: 80 }, at: now.toISOString() },
      lintDebts: [{ card: 'k3028', rule: 'max-lines', over: 1, until: '2026-12-28' }],
      coverageFront: { budget: { components: 95.8, backend: 82.8 }, fact: { components: 96 }, perFile: 80, at: now.toISOString() },
      coverageBack: { minimum: 0.7, baseline: 82.8, fact: 72.1, at: now.toISOString() },
      bundle: { baseline: 385, limit: 404.25, fact: { app: 392 }, at: '2026-12-14T02:00:00.000Z' },
      today: '2026-12-15', now,
    });
    expect(md).toContain('| lint: max-lines | файлы длиннее 500 строк (находки) | ≤ 21 | 22 |');
    expect(md).toContain('долг k3028 до 28.12');
    expect(md).not.toContain('ПРЕВЫШЕН');
    expect(md).not.toContain('coverage фронт: backend');
    expect(md).toContain('| coverage бэкенд (JaCoCo) | покрытие бэкенда JaCoCo (LINE) | ≥ 70% | 72.1% |');
    expect(md).toContain('устарел >24 ч');
  });

  it('оценки: дубль finish — одна пара на карточку×роль, окно с C и LOO посчитаны', () => {
    const records = [
      { kind: 'finish', ts: '2026-12-15T10:00:00Z', card: 'k1', complexity: 2, estimate_min: 20, total_min: 10 },
      { kind: 'finish', ts: '2026-12-15T10:05:00Z', card: 'k2', complexity: 3, estimate_min: 30, total_min: 20 },
      { kind: 'finish', ts: '2026-12-15T10:10:00Z', card: 'k1', complexity: 2, estimate_min: 20, total_min: 14 },
      { kind: 'finish', ts: '2026-12-15T10:15:00Z', card: 'k3', complexity: 3, estimate_min: 30, total_min: 24 },
    ];
    const md = sectionEstimateCalibration(records);
    // 4 finish -> 3 пары (дубль k1 схлопнут, побеждает факт 14, а не 10)
    expect(md).toContain('окно: последние 3 пар с C из 3');
    expect(md).toContain('| C2 | модель не указана × тип не указан × coder × режим не указан × C2 | 1 | 14 | 7 | 7 | 7.2 | глобальный k |');
    expect(md).not.toContain('4 пар с C');
    expect(md).toContain('LOO-прогноз (диагностика): MedAPE: нет данных: в окне нет пар с C - LOO пуст');
    expect(md).toContain('выборка n=3');
    expect(md).toContain('честный rolling-origin');
  });

  it('инжект: заглушка H подписана; гипотезы: новые сегодня отделены от мёртвых; фидбек — триаж всех открытых', () => {
    expect(sectionInject(INJECT, { hypothesis: 'H68' })).toContain('заглушка шаблона');
    const hypo = sectionHypotheses(HYPO, { today: '12.12' });
    expect(hypo).toContain('### Новые сегодня (3)');
    expect(hypo).toContain('опровергнуты или сняты (мёртвые): нет');
    expect(hypo).toContain('| H3 | снята | гипотеза три |');
    expect(hypo).not.toContain('мёртвые): H3');
    const feedback = [
      '| 43 | применённый | 1 | сводка | применён (k1) |',
      ...Array.from({ length: 7 }, (_, i) => `| ${i + 1} | совет ${i + 1} | ${i % 3} | src | открыт |`),
    ].join('\n');
    const fb = sectionFeedback(feedback, []);
    expect(fb).toContain('### Нерешённые советы: триаж (7)');
    expect(fb).toContain('открыто без исхода: 7 · ждут карточки: 0');
    expect(fb).not.toContain('топ по повторениям');
    for (let i = 1; i <= 7; i += 1) expect(fb).toContain('совет ' + i);
  });

  it('настройки: дефолты флейков скрыты при заданном бюджете, backend покрытие в своей группе', async () => {
    const { buildSettingsRows, settingByKey } = await import('../dsh-orchestrator/lib/guard/lib/process-settings.mjs');
    const rows = buildSettingsRows({
      budget: { flakesWindow: 20, flakesMax: 13 }, budgetPresent: true,
      coverageModules: { components: 96.1, pages: 100, backend: 82.8 }, jacocoMinimum: 0.7,
    });
    expect(settingByKey(rows, 'flakesDefaultWindow')).toBeNull();
    expect(settingByKey(rows, 'flakesDefaultMax')).toBeNull();
    expect(settingByKey(rows, 'coverage-front:backend')).toBeNull();
    expect(settingByKey(rows, 'coverage-back:baseline')).toMatchObject({ value: '>= 82.8%' });
    expect(settingByKey(rows, 'coverage-back:LINE')).toMatchObject({ value: '>= 70%' });
  });
});

describe('dashboard-sections: проверка дашборда (k2244)', () => {
  const MARK = renderDashboard({ date: '2026-12-13', sections: ['## 5. Исследование теорий', '', '| H | статус |', '| H1 | проверяется |'] });

  it('локальная дата, а не UTC-срез', () => {
    expect(localDate(new Date(2026, 11, 13, 1, 30))).toBe('2026-12-13');
  });

  it('чистый дашборд - замечаний нет', () => {
    expect(dashboardProblems({ dashText: MARK, metricsText: '| 2026-12-13 | k1 |' })).toEqual([]);
  });

  it('нет маркера - замечание marker', () => {
    const rules = dashboardProblems({ dashText: '> Обновлён: 2026-12-13\n' }).map((p) => p.rule);
    expect(rules).toContain('dashboard-marker');
  });

  it('нет хэша в маркере - замечание hash', () => {
    const rules = dashboardProblems({ dashText: DASHBOARD_MARKER + ' -->\n\n> Обновлён: 2026-12-13\n' }).map((p) => p.rule);
    expect(rules).toContain('dashboard-hash');
  });

  it('удалённая строка даты - тоже замечание (обход не работает)', () => {
    const noDate = MARK.split('\n').filter((l) => !l.startsWith('> Обновлён:')).join('\n');
    const rules = dashboardProblems({ dashText: noDate }).map((p) => p.rule);
    expect(rules).toContain('dashboard-stale');
  });

  it('устарел относительно последней метрики', () => {
    const rules = dashboardProblems({ dashText: MARK, metricsText: '| 2026-12-14 | k2 |' }).map((p) => p.rule);
    expect(rules).toContain('dashboard-stale');
  });

  it('ручная правка - красный', () => {
    const rules = dashboardProblems({ dashText: MARK + 'руками дописано\n' }).map((p) => p.rule);
    expect(rules).toContain('dashboard-content');
  });

  it('смена доски - зелёный (волатильные секции вне хэша)', () => {
    const a = renderDashboard({ date: '2026-12-13', sections: ['## 2. Доска: очередь, работа, долг', '| Todo | 1 |', '## 5. Теории', '| H1 | x |'] });
    const b = renderDashboard({ date: '2026-12-14', sections: ['## 2. Доска: очередь, работа, долг', '| Todo | 99 |', '## 5. Теории', '| H1 | x |'] });
    expect(contentHash(a)).toBe(contentHash(b));
    expect(dashboardProblems({ dashText: a })).toEqual([]);
  });
});

describe('dashboard-sections: сводка проблем (k4606)', () => {
  const groups = (facts) => summaryProblems(facts).map((p) => p.group);

  it('пустые факты - нет строк', () => {
    expect(summaryProblems({})).toEqual([]);
    expect(summaryProblems()).toEqual([]);
  });

  it('guard: число, разбивка по правилам и команда', () => {
    const [line] = summaryProblems({ guard: { problems: 3, byRule: { доска: 2, гипотезы: 1 }, command: 'node scripts/guard.mjs' } });
    expect(line.group).toBe('guard');
    expect(line.text).toContain('3 проблемы');
    expect(line.text).toContain('доска 2');
    expect(line.command).toBe('node scripts/guard.mjs');
  });

  it('guard: не запускался - отдельная строка с причиной', () => {
    const [line] = summaryProblems({ guard: { error: 'guard упал' } });
    expect(line.text).toContain('не запускался');
    expect(line.text).toContain('guard упал');
  });

  it('итерация: старая метрика и журналы старше кода', () => {
    expect(groups({ iteration: { label: '343', ageMin: 2000 } })).toEqual(['iteration']);
    expect(groups({ iteration: { label: '343', ageMin: 30 } })).toEqual([]);
    expect(groups({ journalsStale: true })).toEqual(['iteration']);
  });

  it('пул: недогружен только при свободных слотах и карточках Todo', () => {
    const [line] = summaryProblems({ pool: { size: 3, busy: 1, todo: 5, models: [{ model: 'm', busy: 1, declared: 2 }] } });
    expect(line.group).toBe('pool');
    expect(line.text).toContain('2 свободных слота');
    expect(line.text).toContain('5 карточках Todo');
    expect(line.text).toContain('m 1/2');
    expect(groups({ pool: { size: 3, busy: 1, todo: 0 } })).toEqual([]);
    expect(groups({ pool: { size: 3, busy: 3, todo: 5 } })).toEqual([]);
  });

  it('замеры: открытый без карточки и In Progress без замера', () => {
    expect(groups({ timers: { openWithoutCard: ['a'] } })).toEqual(['timers']);
    expect(groups({ timers: { inProgressWithoutTimer: ['k1'] } })).toEqual(['timers']);
    expect(groups({ timers: { openWithoutCard: [], inProgressWithoutTimer: [] } })).toEqual([]);
  });

  it('агенты: только старше 60 мин', () => {
    expect(groups({ agents: { active: 2, stale: [{ agent: 'a', minutes: 61 }] } })).toEqual(['agents']);
    expect(groups({ agents: { active: 2, stale: [{ agent: 'a', minutes: 60 }] } })).toEqual([]);
  });

  it('CI: красный - отдельной строкой, зелёный молчит', () => {
    const [line] = summaryProblems({ ci: { red: true, branch: 'dev', sha: 'abcdef123', jobs: ['E2E'] } });
    expect(line.text).toContain('красный');
    expect(line.text).toContain('abcdef1');
    expect(line.text).toContain('E2E');
    expect(groups({ ci: { red: false, branch: 'dev', sha: 'abcdef123' } })).toEqual([]);
  });

  it('пуш: впереди origin', () => {
    const [line] = summaryProblems({ push: { branch: 'dev', ahead: 2, minutes: 15 } });
    expect(line.text).toContain('dev впереди origin на 2 коммита / 15 мин');
    expect(groups({ push: { branch: 'dev', ahead: 0 } })).toEqual([]);
  });

  it('доска: Triage без разбора, Done сверх лимита, файлы не из доски', () => {
    expect(groups({ board: { triageNoEstimate: ['k1'] } })).toEqual(['board']);
    expect(groups({ board: { done: 16, doneLimit: 15 } })).toEqual(['board']);
    expect(groups({ board: { done: 15, doneLimit: 15 } })).toEqual([]);
    expect(groups({ board: { filesOutsideBoard: 2 } })).toEqual(['board']);
  });

  it('гипотезы и теории', () => {
    expect(groups({ hypotheses: { open: 2, withoutObservations: 1 } })).toEqual(['hypotheses']);
    expect(groups({ hypotheses: { open: 2, withoutObservations: 0 } })).toEqual([]);
    expect(groups({ theories: { confirmedWithoutPath: ['H1'] } })).toEqual(['theories']);
  });

  it('долги: waivers, флейки сверх лимита, карантин', () => {
    expect(groups({ debts: { waiversExpiring: [{ id: 'src', until: '2026-12-21' }] } })).toEqual(['debts']);
    expect(groups({ debts: { flakesOpen: 6, flakesMax: 5 } })).toEqual(['debts']);
    expect(groups({ debts: { flakesOpen: 5, flakesMax: 5 } })).toEqual([]);
    expect(groups({ debts: { quarantine: 2 } })).toEqual(['debts']);
  });

  it('сводка печатает блок проблем, а при нуле - «нет проблем»', () => {
    const md = sectionSummary({ guardProblems: 1, guardList: [{ text: 'p', command: 'cmd' }], signals: { guard: { problems: 1, byRule: { доска: 1 }, command: 'cmd' } } });
    expect(md).toContain('### Проблемы: 1');
    expect(md).toContain('- ⚠ guard: 1 проблема [доска 1]');
    const empty = sectionSummary({ guardProblems: 0, signals: {} });
    expect(empty).toContain('### Проблемы: 0');
    expect(empty).toContain('нет проблем');
  });
});

describe('dashboard-sections: окно калибровки 0 - вся история (k5924)', () => {
  const records = [
    { kind: 'finish', ts: '2026-12-15T10:00:00Z', card: 'k1', complexity: 2, estimate_min: 20, total_min: 10 },
    { kind: 'finish', ts: '2026-12-15T10:05:00Z', card: 'k2', complexity: 3, estimate_min: 30, total_min: 20 },
  ];

  it('подписи говорят «вся история», а не «последние N» и не «окно 0»', () => {
    const md = sectionEstimateCalibration(records, { window: 0 });
    expect(md).toContain('окно: вся история');
    expect(md).not.toContain('окно: последние');
    expect(md).not.toContain('окно 0');
  });
});

describe('dashboard-sections: реестр гипотез (k4606)', () => {
  const TABLE = [
    '| # | дата | гипотеза | предсказание | метрика | статус | доказательство |',
    '|---|---|---|---|---|---|---|',
    '| H1 | 12.12 | открыта без наблюдений | предсказание | метрика | проверяется | план замера |',
    '| H2 | 12.12 | открыта с наблюдением | предсказание | метрика | проверяется | n=3: уже мерили |',
    '| H3 | 12.12 | закрыта, но в доказательстве ожидает-ci | предсказание | снята | ожидает-ci | нужен ещё замер, n=4 |',
  ].join('\n');

  it('статус - по значению ячейки, а не по номеру колонки: пропущенная колонка не делает снятую открытой', () => {
    const rows = parseHypothesisRows(TABLE);
    expect(rows.find((r) => r.id === 'H3').status).toBe('снята');
    expect(rows.find((r) => r.id === 'H3').open).toBe(false);
  });

  it('открытые и без наблюдений считаются раздельно', () => {
    expect(hypothesisSignals(TABLE)).toMatchObject({ total: 3, open: 2, withoutObservations: 1 });
  });

  it('пустая таблица - нули, а не ошибка', () => {
    expect(hypothesisSignals('')).toMatchObject({ total: 0, open: 0, withoutObservations: 0 });
  });
});

