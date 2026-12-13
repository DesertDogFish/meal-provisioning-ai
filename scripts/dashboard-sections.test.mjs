/// <reference types="vitest/globals" />
import { describe, expect, it } from 'vitest';

import {
  DASHBOARD_MARKER, METRICS_COLUMNS, boardData, cardLine, contentHash, dashboardProblems, localDate, moscowNow, parseMetricsRows,
  parseRetroIterations, renderDashboard, sectionAcceptance, sectionBoard, sectionHypotheses, sectionImprovement,
  sectionInject, sectionMetrics, sectionPractices, sectionSnapshot, sectionTails,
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
    const rows = md.split('\n').filter((l) => /^\| k\d+ ·/.test(l));
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('k2 · сейчас · high');
    expect(rows[0]).toContain('2026-12-13');
  });

  it('файл: маркер первой строкой и обе секции', () => {
    const md = renderDashboard({ date: '2026-12-13', sections: [sectionSnapshot({}), sectionBoard(BOARD)] });
    const first = md.split('\n')[0];
    expect(first.startsWith(DASHBOARD_MARKER)).toBe(true);
    expect(first).toMatch(/sha256:[0-9a-f]{64}/);
    expect(md).toContain('## 1. Срез сейчас');
    expect(md).toContain('## 2. Доска');
    expect(md.match(/## \d\. /g)).toHaveLength(2);
  });

  it('файл: дата и время генерации в шапке, время хэш не меняет', () => {
    const a = renderDashboard({ date: '2026-12-13', sections: ['## 5. Теории', '| H1 | x |'] });
    const b = renderDashboard({ date: '2026-12-13', time: '18:28', sections: ['## 5. Теории', '| H1 | x |'] });
    // дата остаётся в начале строки: guard парсит её регуляркой
    expect(b).toContain('> Обновлён: 2026-12-13 18:28 (МСК)');
    expect(b.split('\n')[2].startsWith('> Обновлён: 2026-12-13')).toBe(true);
    expect(contentHash(a)).toBe(contentHash(b));
  });

  it('время генерации: Москва, а не UTC и не машинный пояс', () => {
    expect(moscowNow(new Date('2026-12-13T15:28:00Z'))).toEqual({ date: '2026-12-13', time: '18:28' });
    // 23:30 UTC - в Москве уже следующие сутки
    expect(moscowNow(new Date('2026-12-13T23:30:00Z'))).toEqual({ date: '2026-12-14', time: '02:30' });
  });
});

describe('dashboard-sections: остальные секции', () => {
  it('практики: пул и гейты', () => {
    const md = sectionPractices({
      pool: { size: 2, members: ['a', 'b'], reviewer: 1, worktreePolicy: 'all-coders', midSessionChange: { allowed: true, requiresApproval: 'owner' } },
      gates: [{ name: 'guard', command: 'node scripts/guard.mjs', scripted: true }],
    });
    expect(md).toContain('| пул кодеров | 2 (a, b) · ревьюер 1 |');
    expect(md).toContain('| гейт guard | node scripts/guard.mjs · проверяется скриптом |');
  });

  it('практики: без пула', () => {
    expect(sectionPractices({})).toContain('| пул кодеров | не объявлен |');
  });

  it('инжект: блоки и гипотезы при них', () => {
    const md = sectionInject('Гипотезы в инжекте: H5, H10\n[стенд] **Стенд до гейтов** (H5)\n[микрополоса] **Мелкое не эскалировать** (H10)\n');
    expect(md).toContain('| [стенд] | Стенд до гейтов | H5 |');
    expect(md).toContain('Блоков: 2 · гипотез в списке: 2 · без явного блока: нет.');
  });

  it('гипотезы: статусы и открытые', () => {
    const md = sectionHypotheses([
      '| H1 | 12.12 | гипотеза один | предсказание 1 | метрика | проверяется | доказательство |',
      '| H2 | 12.12 | гипотеза два | предсказание 2 | метрика | подтверждена | доказательство |',
    ].join('\n'));
    expect(md).toContain('| проверяется | 1 |');
    expect(md).toContain('| подтверждена | 1 |');
    expect(md).toContain('| H1 | гипотеза один | 0 |');
  });

  it('метрики: потери этапов и медиана по всему журналу', () => {
    const rows = [1, 2, 3, 4, 5, 6].map((i) => ({
      date: '2026-12-0' + i, card: 'k' + i, tCode: String(i * 10), tReview: String(i * 2),
      files: '1', total: String(i * 12), flakes: '0',
    }));
    rows.push({ date: '2026-12-07', card: 'k7', tCode: '—', tReview: '—', files: '—', total: '—', flakes: '0' });
    rows.push({ date: '2026-12-08', card: 'k8', tCode: '—', tReview: '—', files: '—', total: '—', flakes: '0' });
    const md = sectionMetrics(rows);
    // последние 5 после пакетных закрытий - почти все «—», агрегат по журналу это показывает
    expect(md).toContain('итераций без этапов: 2 из 8');
    expect(md).toContain('медиана по всему журналу: код 30 мин · ревью 6 мин');
  });

  it('метрики: последние 5, медианы и самая дорогая', () => {
    const rows = [1, 2, 3, 4, 5, 6].map((i) => ({
      date: '2026-12-0' + i, card: 'k' + i, tCode: String(i * 10), tReview: String(i),
      files: '1', tree: '10', total: String(i * 20), flakes: i === 6 ? '2' : '0',
    }));
    const md = sectionMetrics(rows);
    expect(md).toContain('| 2026-12-02 | k2 |');
    expect(md).not.toContain('| 2026-12-01 | k1 |');
    expect(md).toContain('медиана за последние 5: код 40 мин');
    expect(md).toContain('самая дорогая итерация: k6 (120 мин)');
  });

  it('приёмка: ревью и долг high в Review', () => {
    const md = sectionAcceptance({
      reviews: [{ verdict: 'approve' }, { verdict: 'approve' }, { verdict: 'block' }],
      cards: [{ columnTitle: 'Review', priority: 'high' }],
    });
    expect(md).toContain('| ревью approve / block | 2 / 1 |');
    expect(md).toContain('| долг high без ревью (Review) | 1 |');
  });

  it('улучшение: карточка процесса без метки tech видна по заголовку и заметке', () => {
    const md = sectionImprovement({
      cards: [
        { id: 'k1', columnTitle: 'Todo', title: 'правила качества по режимам', note: 'Задача: tasks/mode-rules.md' },
        { id: 'k2', columnTitle: 'Todo', title: 'один модуль правил', note: 'Задача: tasks/improve-2.md\nКратко: их используют guard и drift' },
        { id: 'k3', columnTitle: 'Todo', title: 'наполнить каталог', note: 'Задача: tasks/product-data-fill.md' },
        { id: 'k4', label: 'tech', columnTitle: 'Done', title: 'готово', note: '' },
      ],
    });
    expect(md).toContain('| k1 | Todo |');
    expect(md).toContain('| k2 | Todo |'); // файл improve-2.md сам по себе не матчится - матчится заметка
    expect(md).not.toContain('| k3 |');
    expect(md).not.toContain('| k4 |');
  });

  it('улучшение: пусто - честная заглушка', () => {
    expect(sectionImprovement({})).toContain('открытых карточек процесса нет');
  });

  it('улучшение: открытые tech-карточки и ретро', () => {
    const md = sectionImprovement({
      cards: [
        { id: 'k9', label: 'tech', columnTitle: 'Todo', title: 'ускорить гейт' },
        { id: 'k8', label: 'tech', columnTitle: 'Done', title: 'готово' },
      ],
      lastRetro: 'итерация 122 закрыта',
    });
    expect(md).toContain('| k9 | Todo | ускорить гейт |');
    expect(md).not.toContain('| k8 |');
    expect(md).toContain('Последнее ретро: итерация 122 закрыта');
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
    expect(md).toContain('| флейки в последних 5 итерациях | 3 |');
    expect(md).toContain('| guard | не запускался в этой генерации |');
  });

  it('хвосты: с guard - новые и legacy вместе', () => {
    const md = sectionTails({
      guardText: 'Проблемы: 2 штуки [итерации 1 · дрейф 1].\n  • Done без итерации (новые): k1, k2\nитерации: legacy-долг до правила - 3 карточек (не новый)\n',
      flakeSum: 1,
    });
    expect(md).toContain('| guard | 2 проблем [итерации 1 · дрейф 1] |');
    expect(md).toContain('| Done без итерации: новые / legacy | 2 / 3 |');
  });

  it('гипотезы: предупреждение об открытых без наблюдений', () => {
    const md = sectionHypotheses([
      '| H1 | 12.12 | открытая без наблюдений | предсказание 1 | метрика | проверяется | — |',
      '| H2 | 12.12 | открытая с наблюдением | предсказание 2 | метрика | проверяется | — |',
      '| H3 | 12.12 | подтверждённая | предсказание 3 | метрика | подтверждена | доказательство |',
      '- Наблюдение по H2 (итерация 122): что-то',
    ].join('\n'));
    expect(md).toContain('открытых без наблюдений: 1 (H1)');
  });

  it('гипотезы: наблюдения и подтверждённые с формулировкой', () => {
    const md = sectionHypotheses([
      '| H1 | 12.12 | гипотеза один | предсказание 1 | метрика | проверяется | доказательство |',
      '| H2 | 12.12 | гипотеза два | предсказание 2 | метрика | подтверждена | следствие: правило работает |',
      '- Наблюдение по H1 (итерация 122): что-то',
      '- Наблюдение по H1 (итерация 123): ещё',
    ].join('\n'));
    expect(md).toContain('| H1 | гипотеза один | 2 | 123 |');
    expect(md).toContain('| H2 | гипотеза два | следствие: правило работает |');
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
    const a = renderDashboard({ date: '2026-12-13', sections: ['## 2. Доска', '| Todo | 1 |', '## 5. Теории', '| H1 | x |'] });
    const b = renderDashboard({ date: '2026-12-14', sections: ['## 2. Доска', '| Todo | 99 |', '## 5. Теории', '| H1 | x |'] });
    expect(contentHash(a)).toBe(contentHash(b));
    expect(dashboardProblems({ dashText: a })).toEqual([]);
  });
});
