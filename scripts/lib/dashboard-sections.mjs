/**
 * Чистые сборщики секций дашборда разработки (k2244).
 *
 * Вход - уже прочитанные тексты/объекты, выход - markdown-строки: так секции
 * тестируются на фикстурах без файловой системы. Чтение источников и запись
 * файла живут в scripts/dashboard.mjs.
 */

/** Маркер первой строки: файл только генерируется, ручные правки запрещены. */
import { createHash } from 'node:crypto';

export const DASHBOARD_MARKER = '<!-- СГЕНЕРИРОВАНО scripts/dashboard.mjs - не править';

/** Маркер с sha256 содержимого: ручная правка ломает хэш, дрейф доски - нет. */
export const markerWithHash = (hash) => DASHBOARD_MARKER + ' · sha256:' + hash + ' -->';

/** Секции, которые меняются от данных стенда: в хэш не входят (доска/метрики/guard). */
export const VOLATILE_SECTIONS = [
  '## 1. Срез сейчас', '## 2. Доска', '## 6. Метрики', '## 7. Приёмка', '## 8. Улучшение', '## 9. Честные хвосты',
];

/**
 * Текст для хэша: без строки даты и без содержимого волатильных секций.
 * Заголовки секций остаются - перестановка секций тоже ловится.
 */
export function hashableText(text) {
  const out = [];
  let skip = false;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    // Маркер несёт сам хэш - в хэш не входит; строка даты меняется при каждой пересборке.
    if (line.startsWith('<!-- СГЕНЕРИРОВАНО')) continue;
    if (line.startsWith('> Обновлён:')) continue;
    if (/^## \d+\. /.test(line)) {
      skip = VOLATILE_SECTIONS.some((h) => line.startsWith(h));
      out.push(line);
      continue;
    }
    if (!skip) out.push(line);
  }
  return out.join('\n').trim();
}

/** sha256 нормализованного содержимого. */
export function contentHash(text) {
  return createHash('sha256').update(hashableText(text), 'utf8').digest('hex');
}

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
    // Заметка несёт путь к файлу задачи («Задача: tasks/…») и краткое описание:
    // по ней sectionImprovement узнаёт карточки процесса без метки tech.
    note: c.note ?? '',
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

/** Локальная дата YYYY-MM-DD (как в metric.mjs: UTC-срез сдвигал ночные итерации). */
export function localDate(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/** Префикс строки даты в шапке дашборда - единый формат для генератора и проверки. */
export const UPDATED_PREFIX = '> Обновлён: ';

/**
 * Дата и время генерации по Москве: владелец и журналы итераций живут по МСК.
 * Явный часовой пояс, а не машинный: дашборд коммитится и собирается на разных стендах,
 * а метка «(МСК)» должна быть правдой.
 */
export function moscowNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type) => parts.find((p) => p.type === type)?.value ?? '?';
  return {
    date: part('year') + '-' + part('month') + '-' + part('day'),
    time: part('hour') + ':' + part('minute'),
  };
}

/**
 * Строка шапки. Дата стоит в начале - её парсит guard (свежесть против последней метрики);
 * время добавляется, когда известно. hashableText эту строку игнорирует, хэш не ломается.
 */
export function updatedLine(date, time = null) {
  const when = date == null ? '?' : String(date) + (time ? ' ' + time + ' (МСК)' : '');
  return UPDATED_PREFIX + when + '. Файл пересобирается целиком; ручные правки запрещены.';
}

/**
 * Замечания по docs/dashboard.md (k2244): маркер, наличие строки даты, свежесть
 * относительно последней метрики и расхождение содержимого с генератором.
 * freshText - вывод dashboard.mjs --print (регенерация в память); строку даты
 * при сравнении содержимого не учитываем - она меняется сама по себе.
 */
export function dashboardProblems({ dashText = '', metricsText = '' } = {}) {
  const problems = [];
  const add = (rule, text, fix) => problems.push({ rule, text, fix });
  if (!String(dashText).startsWith(DASHBOARD_MARKER)) {
    add('dashboard-marker', 'docs/dashboard.md: нет маркера «не править» - файл правили руками?', 'node scripts/dashboard.mjs --write');
  }
  const updated = String(dashText).match(/> Обновлён: (\d{4}-\d{2}-\d{2})/)?.[1];
  if (!updated) {
    add('dashboard-stale', 'docs/dashboard.md: нет строки «Обновлён: …» - проверка свежести отключена', 'node scripts/dashboard.mjs --write');
  } else {
    const metricLines = String(metricsText).split(/\r?\n/).filter((l) => /^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(l));
    const lastDate = (metricLines.at(-1) ?? '').match(/^\|\s*(\d{4}-\d{2}-\d{2})/)?.[1];
    if (lastDate && updated < lastDate) {
      add('dashboard-stale', 'docs/dashboard.md устарел: обновлён ' + updated + ', последняя метрика ' + lastDate, 'node scripts/dashboard.mjs --write');
    }
  }
  const stored = String(dashText).match(/sha256:([0-9a-f]{64})/)?.[1];
  if (!stored) {
    add('dashboard-hash', 'docs/dashboard.md: в маркере нет sha256 - файл старый или правился руками', 'node scripts/dashboard.mjs --write');
  } else if (stored !== contentHash(dashText)) {
    add('dashboard-content', 'docs/dashboard.md расходится с хэшем в маркере (ручная правка?)', 'node scripts/dashboard.mjs --write');
  }
  return problems;
}

/** Файл целиком: маркер, шапка и секции. Перезапись с нуля - никакого дописывания. */
export function renderDashboard({ sections = [], date = null, time = null } = {}) {
  const body = [
    updatedLine(date, time),
    '',
    ...sections.flatMap((s) => [s, '']),
  ].join('\n');
  return markerWithHash(contentHash(body)) + '\n\n' + body;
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
  const text = String(improvementText ?? '');
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!/^\|\s*H\d+\s*\|/.test(line)) continue;
    const cells = line.split('|').map((c) => c.trim());
    // Статус ищем по известным значениям, а не по индексу: в тексте ячеек встречается «|».
    const si = cells.findIndex((c, i) => i > 2 && /^(проверяется|подтверждена|опровергнута|снята)/i.test(c));
    if (si < 0) continue;
    rows.push({
      id: cells[1] ?? '', date: cells[2] ?? '', text: cells[3] ?? '', prediction: cells[4] ?? '',
      metric: cells[5] ?? '', status: cells[si], evidence: cells[si + 1] ?? '',
    });
  }
  const statusOf = (r) => r.status.toLowerCase().replace(/[.,;]+$/, '');
  const observations = {};
  for (const m of text.matchAll(/Наблюдение по (H\d+)(?: \(итерация (\d+)\))?/g)) {
    const o = observations[m[1]] ?? { n: 0, last: null };
    o.n += 1;
    if (m[2]) o.last = m[2];
    observations[m[1]] = o;
  }
  const statuses = [...new Set(rows.map(statusOf))];
  const out = ['## 5. Исследование теорий', '', 'Всего гипотез в реестре: ' + rows.length + '.', '', '| статус | гипотез |', '|---|---|'];
  for (const s of statuses) out.push('| ' + s + ' | ' + rows.filter((r) => statusOf(r) === s).length + ' |');
  const open = rows.filter((r) => /проверя/.test(statusOf(r)));
  out.push('', '### Открытые (' + open.length + ')', '', '| H | формулировка | наблюдений | последняя |', '|---|---|---|---|');
  for (const r of open.slice(0, 10)) {
    const o = observations[r.id] ?? { n: 0, last: null };
    out.push('| ' + r.id + ' | ' + r.text.slice(0, 80) + ' | ' + o.n + ' | ' + (o.last ?? '—') + ' |');
  }
  // Открытая гипотеза без наблюдений - теория, которая не проверяется: это потеря, а не статус.
  const blind = open.filter((r) => (observations[r.id]?.n ?? 0) === 0);
  out.push('', '- открытых без наблюдений: ' + blind.length + (blind.length ? ' (' + blind.map((r) => r.id).join(', ') + ')' : ''));
  const confirmed = rows.filter((r) => /подтвержд/.test(statusOf(r)));
  out.push('', '### Подтверждённые (' + confirmed.length + ')', '', '| H | формулировка | что следует |', '|---|---|---|');
  for (const r of confirmed) {
    out.push('| ' + r.id + ' | ' + r.text.slice(0, 70) + ' | ' + (r.evidence || r.prediction).slice(0, 90) + ' |');
  }
  return out.join('\n');
}

/** Секция 6: метрики - последние 5 итераций, медианы и где болит. */
export function sectionMetrics(rows) {
  const all = rows ?? [];
  const last5 = all.slice(-5);
  const num = (v) => {
    const t = String(v ?? '').trim();
    return /^\d/.test(t) ? Number(t.replace(/[^\d.-]/g, '')) : null;
  };
  const out = [
    '## 6. Метрики', '',
    'Последние ' + last5.length + ' из ' + all.length + ' итераций (журнал tasks/metrics-log.md).', '',
    '| дата | карточка | код | ревью | файлы | строки | флейки |', '|---|---|---|---|---|---|---|',
  ];
  for (const r of last5) {
    const volume = (r.note ?? '').match(/\[объём: ([^\]]+)\]/)?.[1] ?? '—';
    out.push('| ' + r.date + ' | ' + r.card + ' | ' + r.tCode + ' | ' + r.tReview + ' | ' + r.files + ' | ' + volume + ' | ' + r.flakes + ' |');
  }
  const median = (vals) => {
    const a = vals.filter((v) => v != null).sort((x, y) => x - y);
    return a.length ? a[Math.floor((a.length - 1) / 2)] : null;
  };
  out.push('', '- медиана за последние 5: код ' + (median(last5.map((r) => num(r.tCode))) ?? '?')
    + ' мин · ревью ' + (median(last5.map((r) => num(r.tReview))) ?? '?') + ' мин');
  // k2423: агрегат по всему журналу - последние 5 после пакетных закрытий все «—» и врут о норме.
  out.push('- медиана по всему журналу: код ' + (median(all.map((r) => num(r.tCode))) ?? '?')
    + ' мин · ревью ' + (median(all.map((r) => num(r.tReview))) ?? '?') + ' мин');
  // «Этап» здесь - минуты кода или ревью: строка без обоих ничего не говорит о цене итерации.
  const noStages = all.filter((r) => num(r.tCode) == null && num(r.tReview) == null).length;
  out.push('- итераций без этапов: ' + noStages + ' из ' + all.length);
  const totals = all.map((r) => ({ r, n: num(r.total) })).filter((x) => x.n != null);
  const expensive = [...totals].sort((a, b) => b.n - a.n)[0];
  if (expensive) out.push('- самая дорогая итерация: ' + expensive.r.card + ' (' + expensive.n + ' мин)');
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

/** Слова процесса в заголовке/заметке карточки (заметка несёт путь к файлу задачи). */
export const PROCESS_CARD_RE = /guard|итерац|процесс|улучш|качеств|метрик|гипотез|флоу|ревью/i;

/**
 * Карточка процесса: метка tech ИЛИ заголовок/заметка про guard, итерации, процесс,
 * улучшение, качество, метрики, гипотезы, флоу, ревью. Открытые карточки процесса без
 * метки tech - тоже «Улучшение»: иначе они теряются и улучшение выглядит пустым.
 */
export function isProcessCard(card) {
  return card?.label === 'tech' || PROCESS_CARD_RE.test(String(card?.title ?? '') + ' ' + String(card?.note ?? ''));
}

/** Секция 8: улучшение - открытые карточки процесса и последнее ретро. */
export function sectionImprovement({ cards = [], lastRetro = '' } = {}) {
  const process = cards.filter((c) => c.columnTitle !== 'Done' && isProcessCard(c));
  const out = ['## 8. Улучшение', '', '| карточка | статус | что даст |', '|---|---|---|'];
  for (const c of process.slice(0, 10)) out.push('| ' + c.id + ' | ' + c.columnTitle + ' | ' + c.title.slice(0, 80) + ' |');
  if (!process.length) out.push('| — | — | открытых карточек процесса нет |');
  if (lastRetro) out.push('', 'Последнее ретро: ' + lastRetro);
  return out.join('\n');
}

/** Секция 9: честные хвосты - что не проверялось и что осталось. */
export function sectionTails({ guardText = null, guardError = null, flakeSum = null } = {}) {
  const out = ['## 9. Честные хвосты', '', '| хвост | значение |', '|---|---|'];
  if (guardText == null) {
    out.push('| guard | ' + (guardError ?? 'не запускался в этой генерации') + ' |');
  } else {
    const summary = String(guardText).match(/Проблемы: (\d+) штуки? \[([^\]]*)\]/);
    out.push('| guard | ' + (summary ? summary[1] + ' проблем [' + summary[2] + ']' : 'чист') + ' |');
    const fresh = String(guardText).match(/Done без итерации \(новые\): ([^\n]+)/);
    const freshIds = fresh ? fresh[1].split(',').map((s) => s.trim()).filter(Boolean) : [];
    const legacy = String(guardText).match(/legacy-долг до правила - (\d+) карточек/);
    out.push('| Done без итерации: новые / legacy | ' + freshIds.length + ' / ' + (legacy ? legacy[1] : '?') + ' |');
  }
  out.push('| флейки в последних 5 итерациях | ' + (flakeSum == null ? 'нет источника' : flakeSum) + ' |');
  return out.join('\n');
}
