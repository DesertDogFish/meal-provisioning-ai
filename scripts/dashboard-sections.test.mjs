/// <reference types="vitest/globals" />
import { describe, expect, it } from 'vitest';

import {
  DASHBOARD_MARKER, METRICS_COLUMNS, boardData, parseMetricsRows, parseRetroIterations,
  renderDashboard, sectionBoard, sectionSnapshot,
} from './lib/dashboard-sections.mjs';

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

describe('dashboard-sections: секции', () => {
  it('срез сейчас: итерация, дата и карточка в работе', () => {
    const md = sectionSnapshot({
      iteration: '122', date: '2026-12-13', metrics: [{}, {}],
      inProgress: [{ id: 'k2', title: 'сейчас', priority: 'high' }],
    });
    expect(md).toContain('## 1. Срез сейчас');
    expect(md).toContain('| итерация | 122 |');
    expect(md).toContain('| дата последней метрики | 2026-12-13 |');
    expect(md).toContain('k2 сейчас · high');
    expect(md).toContain('| строк метрик | 2 |');
  });

  it('срез сейчас: без работы - прочерк', () => {
    expect(sectionSnapshot({})).toContain('| в работе | — |');
  });

  it('доска: счётчики и самые свежие первыми', () => {
    const md = sectionBoard(BOARD);
    expect(md).toContain('| In Progress | 1 |');
    expect(md).toContain('| Done (готово) | 1 |');
    const rows = md.split('\n').filter((l) => /^\| k\d+ \|/.test(l));
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('k2');
    expect(rows[0]).toContain('2026-12-13');
  });

  it('файл: маркер первой строкой и обе секции', () => {
    const md = renderDashboard({ date: '2026-12-13', sections: [sectionSnapshot({}), sectionBoard(BOARD)] });
    expect(md.split('\n')[0]).toBe(DASHBOARD_MARKER);
    expect(md).toContain('## 1. Срез сейчас');
    expect(md).toContain('## 2. Доска');
    expect(md.match(/## \d\. /g)).toHaveLength(2);
  });
});
