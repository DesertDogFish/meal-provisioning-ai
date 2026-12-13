/**
 * Чистые сборщики секций дашборда разработки (k2244).
 *
 * Вход - уже прочитанные тексты/объекты, выход - markdown-строки: так секции
 * тестируются на фикстурах без файловой системы. Чтение источников и запись
 * файла живут в scripts/dashboard.mjs.
 */

/** Маркер первой строки: файл только генерируется, ручные правки запрещены. */
export const DASHBOARD_MARKER = '<!-- СГЕНЕРИРОВАНО scripts/dashboard.mjs - не править -->';

/** Заголовки «## Итерация N · …» из ретро-журнала (тот же формат, что у iterations.mjs). */
export function parseRetroIterations(text) {
  const out = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const m = line.match(/^## Итерация (\d+)([a-zа-я]?)\s*(.*)$/i);
    if (m) out.push({ number: Number(m[1]), label: m[1] + (m[2] || '').toLowerCase(), tail: m[3].trim() });
  }
  return out;
}

/** Столбцы таблицы метрик - ровно из шапки tasks/metrics-log.md. */
export const METRICS_COLUMNS = [
  'date', 'card', 'tCode', 'tReview', 'rounds', 'gates', 'flakes', 'files', 'tree', 'total', 'note',
];

/** Строки таблицы метрик (дата в первом столбце) в объекты по шапке. */
export function parseMetricsRows(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .filter((line) => /^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(line))
    .map((line) => {
      const cells = line.split('|').map((c) => c.trim());
      const row = {};
      METRICS_COLUMNS.forEach((name, i) => { row[name] = cells[i + 1] ?? ''; });
      return row;
    });
}

/** Карточки доски по колонкам: счётчики и плоский список. */
export function boardData(board) {
  const columns = (board?.columns ?? []).map((c) => ({ id: c.id, title: c.title }));
  const cards = (board?.cards ?? []).map((c) => ({
    id: c.id,
    columnId: c.columnId,
    title: c.title ?? '',
    label: c.label ?? null,
    priority: c.priority ?? null,
    createdAt: c.createdAt ?? null,
  }));
  const counts = Object.fromEntries(columns.map((c) => [c.title, cards.filter((x) => x.columnId === c.id).length]));
  return { columns, cards, counts, completedColumnId: board?.completedColumnId ?? null };
}

/** Секция 1: срез сейчас - итерация, дата, что в работе. */
export function sectionSnapshot({ iteration = null, date = null, inProgress = [], metrics = [] } = {}) {
  const work = inProgress.length
    ? inProgress.map((c) => c.id + ' ' + c.title + (c.priority ? ' · ' + c.priority : '')).join('<br>')
    : '—';
  return [
    '## 1. Срез сейчас', '',
    '| поле | значение |', '|---|---|',
    '| итерация | ' + (iteration ?? '?') + ' |',
    '| дата последней метрики | ' + (date ?? '?') + ' |',
    '| в работе | ' + work + ' |',
    '| строк метрик | ' + metrics.length + ' |',
  ].join('\n');
}

/** Секция 2: доска - счётчики по колонкам и 5 самых свежих карточек. */
export function sectionBoard(board) {
  const { columns, counts, cards, completedColumnId } = boardData(board);
  const recent = [...cards]
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 5);
  const columnTitle = (id) => columns.find((c) => c.id === id)?.title ?? id;
  const lines = ['## 2. Доска', '', '| колонка | карточек |', '|---|---|'];
  for (const c of columns) lines.push('| ' + c.title + (c.id === completedColumnId ? ' (готово)' : '') + ' | ' + counts[c.title] + ' |');
  lines.push('', '### 5 самых свежих', '', '| карточка | колонка | приоритет | создана |', '|---|---|---|---|');
  for (const c of recent) {
    lines.push('| ' + c.id + ' | ' + columnTitle(c.columnId) + ' | ' + (c.priority ?? '—') + ' | ' + String(c.createdAt ?? '').slice(0, 10) + ' |');
  }
  return lines.join('\n');
}

/** Файл целиком: маркер, шапка и секции. Перезапись с нуля - никакого дописывания. */
export function renderDashboard({ sections = [], date = null } = {}) {
  return [
    DASHBOARD_MARKER,
    '',
    '> Обновлён: ' + (date ?? '?') + '. Файл пересобирается целиком; ручные правки запрещены.',
    '',
    ...sections.flatMap((s) => [s, '']),
  ].join('\n');
}
