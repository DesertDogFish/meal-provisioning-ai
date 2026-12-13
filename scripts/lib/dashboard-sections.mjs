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
  lines.push('', '### 5 самых свежих', '', '| карточка | колонка | создана |', '|---|---|---|');
  for (const c of recent) {
    lines.push('| ' + cardLine(c) + ' | ' + columnTitle(c.columnId) + ' | ' + String(c.createdAt ?? '').slice(0, 10) + ' |');
  }
  return lines.join('\n');
}

/**
 * Строка карточки для дашборда: id · заголовок (не длиннее maxTitle) · приоритет.
 * Голый k-id нечитаем - заголовок берётся из доски.
 */
export function cardLine(card, maxTitle = 70) {
  const title = String(card?.title ?? '').trim();
  const short = title.length > maxTitle ? title.slice(0, maxTitle - 1).trimEnd() + '…' : title;
  return [card?.id, short, card?.priority].filter(Boolean).join(' · ');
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

/** Секция 3: практики сейчас - пул кодеров и гейты. */
export function sectionPractices({ pool = null, gates = [] } = {}) {
  const lines = ['## 3. Практики сейчас', '', '| практика | значение |', '|---|---|'];
  if (pool) {
    lines.push('| пул кодеров | ' + pool.size + ' (' + (pool.members ?? []).join(', ') + ') · ревьюер ' + (pool.reviewer ?? '?') + ' |');
    lines.push('| worktree | ' + (pool.worktreePolicy ?? '?') + ' |');
    lines.push('| смена в сессии | ' + (pool.midSessionChange?.allowed
      ? 'можно, с апрувом ' + (pool.midSessionChange.requiresApproval ?? '?')
      : 'нельзя') + ' |');
  } else {
    lines.push('| пул кодеров | не объявлен |');
  }
  for (const g of gates) lines.push('| гейт ' + g.name + ' | ' + g.command + (g.scripted ? ' · проверяется скриптом' : '') + ' |');
  return lines.join('\n');
}

/** Секция 4: что инжектим и почему - блоки шаблона инжекта и гипотезы при них. */
export function sectionInject(templateText) {
  const lines = String(templateText ?? '').split(/\r?\n/);
  const hLine = lines.find((l) => /Гипотезы в инжекте:/.test(l)) ?? '';
  const hList = [...hLine.matchAll(/H\d+/g)].map((m) => m[0]);
  const blocks = [];
  for (const line of lines) {
    const m = line.match(/^\[([^\]]+)\]\s+\*\*(.+?)\*\*/);
    if (m) {
      blocks.push({
        key: m[1],
        title: m[2].replace(/[.,;:]+$/, ''),
        hs: [...line.matchAll(/H\d+/g)].map((x) => x[0]),
      });
    }
  }
  const used = new Set(blocks.flatMap((b) => b.hs));
  const rest = hList.filter((h) => !used.has(h));
  const out = ['## 4. Что инжектим и почему', '', '| блок | о чём | гипотезы |', '|---|---|---|'];
  for (const b of blocks) out.push('| [' + b.key + '] | ' + b.title + ' | ' + (b.hs.join(', ') || '—') + ' |');
  out.push('', 'Блоков: ' + blocks.length + ' · гипотез в списке: ' + hList.length + ' · без явного блока: ' + (rest.join(', ') || 'нет') + '.');
  return out.join('\n');
}

/** Секция 5: исследование теорий - реестр гипотез с их статусами и открытыми верхами. */
export function sectionHypotheses(improvementText) {
  const rows = [];
  for (const line of String(improvementText ?? '').split(/\r?\n/)) {
    const m = line.match(/^\|\s*(H\d+)\s*\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|/);
    if (m) {
      rows.push({
        id: m[1], date: m[2].trim(), text: m[3].trim(), prediction: m[4].trim(),
        metric: m[5].trim(), status: m[6].trim(), evidence: m[7].trim(),
      });
    }
  }
  const statuses = [...new Set(rows.map((r) => r.status))];
  const out = ['## 5. Исследование теорий', '', '| статус | гипотез |', '|---|---|'];
  for (const s of statuses) out.push('| ' + s + ' | ' + rows.filter((r) => r.status === s).length + ' |');
  out.push('', '### Открытые (до 10)', '', '| H | формулировка | предсказание |', '|---|---|---|');
  for (const r of rows.filter((r) => /проверя/.test(r.status)).slice(0, 10)) {
    out.push('| ' + r.id + ' | ' + r.text.slice(0, 90) + ' | ' + r.prediction.slice(0, 70) + ' |');
  }
  return out.join('\n');
}

/** Секция 6: метрики - последние 5 итераций, медианы и где болит. */
export function sectionMetrics(rows) {
  const last5 = (rows ?? []).slice(-5);
  const out = ['## 6. Метрики', '', '| дата | карточка | код | ревью | файлы | строки | флейки |', '|---|---|---|---|---|---|---|'];
  for (const r of last5) {
    out.push('| ' + r.date + ' | ' + r.card + ' | ' + r.tCode + ' | ' + r.tReview + ' | ' + r.files + ' | ' + r.tree + ' | ' + r.flakes + ' |');
  }
  const num = (v) => {
    const n = Number(String(v).replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) ? n : null;
  };
  const median = (vals) => {
    const a = vals.filter((v) => v != null).sort((x, y) => x - y);
    return a.length ? a[Math.floor((a.length - 1) / 2)] : null;
  };
  out.push('', '- медиана кода: ' + median(last5.map((r) => num(r.tCode))) + ' мин · ревью: ' + median(last5.map((r) => num(r.tReview))) + ' мин');
  const expensive = [...(rows ?? [])].sort((a, b) => (num(b.total) ?? 0) - (num(a.total) ?? 0))[0];
  if (expensive) out.push('- самая дорогая итерация: ' + expensive.card + ' (' + expensive.total + ' мин)');
  return out.join('\n');
}

/** Секция 7: приёмка - ревью-гейт и долг без ревью. */
export function sectionAcceptance({ reviews = [], cards = [] } = {}) {
  const approve = reviews.filter((r) => r.verdict === 'approve').length;
  const block = reviews.filter((r) => r.verdict === 'block').length;
  const highInReview = cards.filter((c) => c.columnTitle === 'Review' && c.priority === 'high').length;
  return [
    '## 7. Приёмка', '',
    '| показатель | значение |', '|---|---|',
    '| ревью approve / block | ' + approve + ' / ' + block + ' |',
    '| долг high без ревью (Review) | ' + highInReview + ' |',
    '| доказательство | прогон с числами + файл задачи + коммит |',
  ].join('\n');
}

/** Секция 8: улучшение - tech-карточки процесса и последнее ретро. */
export function sectionImprovement({ cards = [], lastRetro = '' } = {}) {
  const tech = cards.filter((c) => c.label === 'tech' && c.columnTitle !== 'Done');
  const out = ['## 8. Улучшение', '', '| карточка | статус | что даст |', '|---|---|---|'];
  for (const c of tech.slice(0, 10)) out.push('| ' + c.id + ' | ' + c.columnTitle + ' | ' + c.title.slice(0, 80) + ' |');
  if (!tech.length) out.push('| — | — | открытых tech-карточек нет |');
  if (lastRetro) out.push('', 'Последнее ретро: ' + lastRetro);
  return out.join('\n');
}

/** Секция 9: честные хвосты - что не проверялось и что осталось. */
export function sectionTails({ guardNote = 'не запускался в этой генерации', openIterations = 0, flakeSum = 0 } = {}) {
  return [
    '## 9. Честные хвосты', '',
    '| хвост | значение |', '|---|---|',
    '| guard | ' + guardNote + ' |',
    '| незакрытых итераций | ' + openIterations + ' |',
    '| флейки в последних 5 итерациях | ' + flakeSum + ' |',
  ].join('\n');
}
