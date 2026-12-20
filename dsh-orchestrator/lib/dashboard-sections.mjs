/**
 * Чистые сборщики секций дашборда разработки (k2244).
 *
 * Вход - уже прочитанные тексты/объекты, выход - markdown-строки: так секции
 * тестируются на фикстурах без файловой системы. Чтение источников и запись
 * файла живут в scripts/dashboard.mjs.
 */

/** Маркер первой строки: файл только генерируется, ручные правки запрещены. */
import { createHash } from 'node:crypto';

import { DEFAULT_WINDOW, MIN_TRUST, backtestStats, calibrateCoefficients, estimateStats, looStats, parseCardEstimate, predictFor } from './guard/lib/estimate-calibration.mjs';
import { DEFAULT_POOL, poolLoad, poolUnits } from './guard/lib/coder-pool.mjs';
import { FLAKE_MAX, FLAKE_WINDOW } from './guard/lib/flakes-counter.mjs';
import { groupSettings } from './guard/lib/process-settings.mjs';
import { PRACTICES_MAX_ACTIVE, PRACTICES_MAX_KB } from './guard/lib/practices.mjs';
import { isProcessCard, processProductSplit } from './guard/lib/process-card.mjs'; 
import { ago, formatDateTimeAgo, iterationsAgo } from './dashboard-time.mjs'; // владелец: «сколько минут назад»
import { parseTheoryLog, pathLabel, summarizeTheories } from './guard/lib/theories.mjs';
import { ageOf, appliedInIterations, cardIterations, isInCard, isOpen, isUnresolved, lastIteration, parseFeedback, waitingFor } from './guard/lib/feedback-registry.mjs';

export const DASHBOARD_MARKER = '<!-- СГЕНЕРИРОВАНО scripts/dashboard.mjs - не править';

/** Маркер с sha256 содержимого: ручная правка ломает хэш, дрейф доски - нет. */
export const markerWithHash = (hash) => DASHBOARD_MARKER + ' · sha256:' + hash + ' -->';

/** Секции, которые меняются от данных стенда: в хэш не входят (доска/метрики/guard). */
export const VOLATILE_SECTIONS = [
  '## 0. Сводка:', '## 1. Срез:', '## 2. Доска:', '## 6. Метрики:', '## 7. Приёмка:', '## 8. Улучшение:', '## 9. Честные хвосты:', '## 11. Оценки:', '## 12. Бюджеты:', '## 13. Настройки:',
];

/**
 * Текст для хэша: без строки даты и без содержимого волатильных секций.
 * Заголовки секций остаются - перестановка секций тоже ловится.
 */
export function hashableText(text) {
  const out = [];
  let skip = false;
  for (const line of String(text ?? '').split(/\r?\n/)) {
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

/** Русская форма слова для числа: 1 карточка, 2 карточки, 5 карточек. */
export function pluralRu(n, one, few, many) {
  const abs = Math.abs(Number(n) || 0);
  const n10 = abs % 10;
  const n100 = abs % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
  return many;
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
    note: c.note ?? '',
    // Оценка - поля карточки (k5928); estimateMinutes - контракт инструментов, estimateMin - колонка store.
    complexity: c.complexity ?? null,
    estimateMinutes: c.estimateMinutes ?? c.estimateMin ?? null,
  }));
  const counts = Object.fromEntries(columns.map((c) => [c.title, cards.filter((x) => x.columnId === c.id).length]));
  return { columns, cards, counts, completedColumnId: board?.completedColumnId ?? null };
}



/**
 * Строка метрики: подпись, значение с единицей, период, выборка, источник,
 * «как читать» и тренд. Период и источник обязательны: без них число - обрубок,
 * а не метрика (k2455), поэтому вызов бросает, а не печатает голое число.
 */
export function metricLine({ label, value, unit = '', period = null, source = null, reading = null, trend = null, n = null, of = null } = {}) {
  if (!label) throw new Error('metricLine: у метрики нет подписи');
  if (value == null || value === '') throw new Error('metricLine: у метрики «' + label + '» нет значения');
  if (!period) throw new Error('metricLine: у метрики «' + label + '» нет периода');
  if (!source) throw new Error('metricLine: у метрики «' + label + '» нет источника');
  const sample = n == null ? null : 'выборка n=' + n + (of == null ? '' : ' из ' + of);
  const ctx = [period, sample, 'источник: ' + source].filter(Boolean).join(' · ');
  const tail = [reading ? 'как читать: ' + reading : null, trend ? 'тренд: ' + trend : null].filter(Boolean).join(' · ');
  return '- **' + label + ': ' + value + (unit ? ' ' + unit : '') + '** · ' + ctx + (tail ? ' · ' + tail : '');
}

/**
 * «Как читать»: вердикт по шкале. good/normal - пороги в тех же единицах,
 * lowerIsBetter - меньше значит лучше (минуты, доля потерь, флейки).
 * Без порогов шкалы нет: возвращается null, а не выдуманный вердикт.
 */
export function readScale(value, { good = null, normal = null, unit = '', lowerIsBetter = true } = {}) {
  if (value == null || !Number.isFinite(Number(value))) return null;
  if (good == null && normal == null) return null;
  const v = Number(value);
  const within = (t) => (lowerIsBetter ? v <= t : v >= t);
  const verdict = good != null && within(good) ? 'хорошо' : normal != null && within(normal) ? 'норма' : 'плохо';
  const sign = lowerIsBetter ? '≤ ' : '≥ ';
  const scale = [
    good != null ? sign + good + (unit ? ' ' + unit : '') + ' - хорошо' : null,
    normal != null ? sign + normal + (unit ? ' ' + unit : '') + ' - норма' : null,
    'иначе - плохо',
  ].filter(Boolean).join(', ');
  return verdict + ' (шкала: ' + scale + ')';
}

/** Тренд к прошлому срезу: направление, дельта и прошлое значение. */
export function trendOf(current, previous, { unit = '', lowerIsBetter = true } = {}) {
  const round = (x) => Math.round(x * 10) / 10;
  const cur = current == null ? null : Number(current);
  const prev = previous == null ? null : Number(previous);
  if (!Number.isFinite(cur) || !Number.isFinite(prev)) return '';
  const d = round(cur - prev);
  if (d === 0) return 'без изменений (' + round(cur) + (unit ? ' ' + unit : '') + ')';
  const worse = lowerIsBetter ? d > 0 : d < 0;
  return (worse ? 'хуже' : 'лучше') + ' на ' + Math.abs(d) + (unit ? ' ' + unit : '') + ' (было ' + round(prev) + ')';
}

/** Медиана числовых значений; «—» и мусор пропускаются - это «не замерено», а не ноль. */
export function medianOf(values) {
  const a = (values ?? []).filter((v) => v != null && v !== '' && Number.isFinite(Number(v))).map(Number).sort((x, y) => x - y);
  return a.length ? a[Math.floor((a.length - 1) / 2)] : null;
}

/** Первое число ячейки журнала: «40» → 40; «—», «нет», «PASS» → null. */
export function numOf(value) {
  const m = String(value ?? '').trim().match(/^(\d+(?:[.,]\d+)?)/);
  return m ? Number(m[1].replace(',', '.')) : null;
}

/**
 * Флейки из ячейки: «1 из 4» → нечистые прогоны; голый 0 → явный ноль;
 * голое положительное число → размер карантина (отдельная величина, не прогоны).
 */
export function flakesOf(value) {
  const text = String(value ?? '').trim();
  if (!text || text === '—' || /^нет данных/i.test(text)) return { bad: null, total: null, quarantine: null };
  const explicit = text.match(/^(\d+)\s*(?:из|\/)\s*(\d+)/);
  if (explicit) return { bad: Number(explicit[1]), total: Number(explicit[2]), quarantine: null };
  const plain = text.match(/^(\d+)/);
  if (!plain) return { bad: null, total: null, quarantine: null };
  const n = Number(plain[1]);
  if (n === 0) return { bad: 0, total: 0, quarantine: null };
  return { bad: null, total: null, quarantine: n };
}

/**
 * k2501: значение метрики для показа. Пусто или «—» - это не ноль: показываем
 * «нет данных: <причина>». Если причина уже записана в журнале («нет данных: …») -
 * показываем её как есть, а не подменяем своей.
 */
export function displayValue(value, reason = 'не замерено') {
  const v = String(value ?? '').trim();
  if (!v || v === '—') return 'нет данных: ' + reason;
  if (/^нет данных:\s*$/.test(v)) return 'нет данных: причина не указана';
  return v;
}

/** Кусок заметки метрики в квадратных скобках: «[тип: bug]» → «bug». */
export function notePart(note, key) {
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- key - имя поля из собственного markdown
  return String(note ?? '').match(new RegExp('\\[' + key + ': ([^\\]]+)\\]'))?.[1] ?? null;
}

/** Заголовок карточки не длиннее max: хвост заменяется многоточием. */
export function shortTitle(title, max = 70) {
  const t = String(title ?? '').trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

/**
 * Секция 0: сводка одним взглядом — verdict первой строкой, дальше таблица показателей.
 * Считается из уже собранных данных генерации; ничего дополнительно не меряет.
 */
export function sectionSummary({
  iteration = null, lastMetricAt = null, inProgressCount = 0, poolSize = DEFAULT_POOL.size,
  guardProblems = null, guardList = [], budgetsOver = null, budgetsDebt = 0,
  flakeRuns = null, flakesMax = FLAKE_MAX, flakesWindow = FLAKE_WINDOW,
  practices = null, hypothesesOpen = null, readyTodo = [], reviewDebt = [], signals = null, now = new Date(),
} = {}) {
  const ready = Array.isArray(readyTodo) ? readyTodo : [];
  const underWithReady = inProgressCount < poolSize && ready.length > 0;
  const attention = [];
  if (guardProblems != null && guardProblems > 0) attention.push('guard: ' + guardProblems + ' ' + pluralRu(guardProblems, 'проблема', 'проблемы', 'проблем'));
  if (budgetsOver != null && budgetsOver > 0) attention.push('бюджеты превышены: ' + budgetsOver);
  if (flakeRuns != null && flakeRuns > flakesMax) attention.push('флейки: ' + flakeRuns + ' итераций (>' + flakesMax + ')');
  if (underWithReady) attention.push('пул недогружен: ' + ready[0] + ' готова - запусти');
  const verdict = attention.length ? '**Итог:** требует внимания — ' + attention.join(' · ') : '**Итог:** спокойно — guard чист, превышений бюджетов нет';
  const st = (bad) => (bad == null ? 'не измерено' : bad ? 'ВНИМАНИЕ' : 'ок');
  const lines = [
    '## 0. Сводка',
    '',
    verdict,
    '',
    'Период: эта генерация · источник: scripts/dashboard.mjs',
    '',
    '| показатель | сейчас | статус |',
    '|---|---|---|',
    `| итерация | ${iteration ?? '—'}${lastMetricAt ? ' · метрика ' + formatDateTimeAgo(lastMetricAt, now) : ''} | ок |`,
    `| в работе | ${inProgressCount} из пула ${poolSize}${underWithReady ? ' · готова ' + ready.join(', ') : ''} | ${st(inProgressCount > poolSize || underWithReady)} |`,
    `| guard | ${guardProblems == null ? 'не запускался' : guardProblems === 0 ? 'чист' : guardProblems + ' ' + pluralRu(guardProblems, 'проблема', 'проблемы', 'проблем')} | ${st(guardProblems == null ? null : guardProblems > 0)} |`,
    `| бюджеты качества | превышений ${budgetsOver == null ? 'не измерено' : budgetsOver}, долг ${budgetsDebt ?? 0} | ${st(budgetsOver == null ? null : budgetsOver > 0)} |`,
    `| флейки | ${flakeRuns == null ? 'не измерено' : flakeRuns + ' итер. из ' + flakesWindow} | ${st(flakeRuns == null ? null : flakeRuns > flakesMax)} |`,
    `| гипотезы открыты | ${hypothesesOpen ?? '—'} | ок |`,
    `| практики | ${practices ? (practices.active?.length ?? 0) + ' активных · ' + (practices.candidates?.length ?? 0) + ' кандидатов · обновлено ' + (practices.at ? formatDateTimeAgo(practices.at, now) : 'не измерено') : 'не измерено'} | ок |`,
  ];
  if (Array.isArray(guardList) && guardList.length) {
    lines.push('', '### Что чинить: guard (до 3 проблем)', '', 'Период: эта генерация · источник: node scripts/guard.mjs --json', '');
    for (const p of guardList.slice(0, 3)) {
      const command = p.command ?? p.fix ?? p.help?.steps?.[0]?.command ?? '';
      lines.push('- ' + p.text + (command ? ' — Что вызвать: `' + command + '`' : ''));
    }
  }
  if (Array.isArray(reviewDebt) && reviewDebt.length) {
    const rank = { high: 0, medium: 1, low: 2 };
    const sorted = [...reviewDebt].sort((a, b) => (rank[a.priority] ?? 3) - (rank[b.priority] ?? 3) || String(a.id).localeCompare(String(b.id)));
    lines.push('', 'долг ревью: ' + sorted.map((c) => c.id + ' (' + (c.priority ?? '—') + ', ' + (c.columnTitle ?? 'Review') + ')').join('; '));
  } else {
    lines.push('', 'долг ревью: нет');
  }
  const problems = summaryProblems(signals ?? {});
  lines.push('', '### Проблемы: ' + problems.length, '', 'Период: эта генерация · источник: guard, доска, журналы, пул, CI');
  if (!problems.length) lines.push('', 'нет проблем');
  for (const p of problems) lines.push('- ⚠ ' + p.text + (p.command ? ' - ' + p.command : ''));
  return lines.join('\n');
}

/**
 * k4606: строки проблем сводки. Каждая группа появляется только при своём условии,
 * пусто - пустой список («нет проблем»). Вход - уже собранные факты: guard-проблемы
 * приходят готовыми, остальное - счётчики и списки из dashboard.mjs.
 */
const problemLine = (group, text, command = '') => ({ group, text, command });

/** Длительность в минутах человеческим языком: 45 мин · 2 ч · 3 дн. */
export function minutesLabel(minutes) {
  if (minutes == null || !Number.isFinite(Number(minutes))) return null;
  const m = Math.max(0, Math.round(Number(minutes)));
  if (m < 90) return m + ' мин';
  const hours = Math.round(m / 60);
  if (hours < 36) return hours + ' ч';
  return Math.round(hours / 24) + ' дн.';
}

function guardLines(guard = {}) {
  if (guard.error) return [problemLine('guard', 'guard: не запускался - ' + guard.error, 'node scripts/guard.mjs')];
  if (!guard.problems) return [];
  const rules = Object.entries(guard.byRule ?? {}).sort((a, b) => b[1] - a[1]).map(([rule, n]) => rule + ' ' + n).join(' · ');
  return [problemLine('guard', 'guard: ' + guard.problems + ' ' + pluralRu(guard.problems, 'проблема', 'проблемы', 'проблем') + (rules ? ' [' + rules + ']' : ''), guard.command || 'node scripts/guard.mjs')];
}

function flowLines({ iteration = null, journalsStale = false } = {}) {
  const out = [];
  const age = iteration?.ageMin;
  if (iteration?.label && age != null && age > (iteration.staleAfterMin ?? 1440)) {
    out.push(problemLine('iteration', 'итерация: последняя ' + iteration.label + ', метрика ' + minutesLabel(age) + ' назад - журнал не дописан', 'node scripts/iteration-close.mjs --card <id> --retro "…"'));
  }
  if (journalsStale) out.push(problemLine('iteration', 'журналы старше кода: метрики/ретро не дописаны после последнего коммита', 'node scripts/guard.mjs'));
  return out;
}

function poolLines(pool = null) {
  if (!pool || pool.size == null) return [];
  const free = Math.max(0, pool.size - (pool.busy ?? 0));
  if (!free || !(pool.todo > 0)) return [];
  const mix = (pool.models ?? []).map((m) => m.model + ' ' + (m.busy ?? 0) + '/' + (m.declared ?? 0)).join(' · ');
  return [problemLine('pool', 'пул недогружен: ' + free + ' свободных ' + pluralRu(free, 'слот', 'слота', 'слотов') + ' при ' + pool.todo + ' ' + pluralRu(pool.todo, 'карточке', 'карточках', 'карточках') + ' Todo' + (mix ? ' (' + mix + ')' : ''), 'node scripts/next-card.mjs')];
}

function timerLines(timers = {}) {
  const out = [];
  const open = timers.openWithoutCard ?? [];
  const missing = timers.inProgressWithoutTimer ?? [];
  if (open.length) out.push(problemLine('timers', 'замеры: ' + open.length + ' открытых без карточки (' + open.slice(0, 3).join(', ') + ')', 'node scripts/agent-timer.mjs diagnose'));
  if (missing.length) out.push(problemLine('timers', 'In Progress без замера: ' + missing.length + ' (' + missing.slice(0, 3).join(', ') + ')', 'node scripts/agent-timer.mjs start --card <id> --agent <имя> --model <модель>'));
  return out;
}

function agentLines(agents = {}) {
  const stale = (agents.stale ?? []).filter((a) => Number(a.minutes) > 60);
  if (!stale.length) return [];
  return [problemLine('agents', 'агенты: ' + (agents.active ?? stale.length) + ' активных, старше 60 мин: ' + stale.map((a) => a.agent + ' (' + a.minutes + ' мин)').join(', ') + ' - пересоздать', 'node scripts/agent-timer.mjs finish --agent <имя> --outcome FAIL')];
}

function ciLines({ ci = null, push = null } = {}) {
  const out = [];
  if (ci?.red) {
    out.push(problemLine('ci', 'CI: красный (' + (ci.branch || 'ветка пула') + ', ' + String(ci.sha || '').slice(0, 7) + (ci.jobs?.length ? ', упало: ' + ci.jobs.join(', ') : '') + ')', 'node scripts/ci-status.mjs'));
  }
  if (push && push.ahead > 0) {
    out.push(problemLine('push', 'пуш: ' + push.branch + ' впереди origin на ' + push.ahead + ' ' + pluralRu(push.ahead, 'коммит', 'коммита', 'коммитов') + (push.minutes != null ? ' / ' + push.minutes + ' мин' : ''), 'git push origin ' + push.branch));
  }
  return out;
}

function boardLines(board = {}) {
  const out = [];
  const triage = board.triageNoEstimate ?? [];
  if (triage.length) out.push(problemLine('board', 'доска: ' + triage.length + ' в Triage без разбора (нет оценки): ' + triage.slice(0, 5).join(', '), 'разбери и заполни поля complexity и estimateMinutes (card_change)'));
  if (board.done != null && board.doneLimit != null && board.done > board.doneLimit) out.push(problemLine('board', 'Done сверх лимита: ' + board.done + ' из ' + board.doneLimit, 'node scripts/card.mjs close --card <id> … (ротация Done)'));
  if (board.filesOutsideBoard > 0) out.push(problemLine('board', 'файлы задач не из доски: ' + board.filesOutsideBoard, 'node scripts/guard.mjs'));
  return out;
}

function theoryLines({ hypotheses = null, theories = null } = {}) {
  const out = [];
  if (hypotheses && (hypotheses.withoutObservations ?? 0) > 0) {
    out.push(problemLine('hypotheses', 'гипотезы: ' + hypotheses.open + ' открыто, ' + hypotheses.withoutObservations + ' без наблюдений', 'node scripts/hypotheses.mjs add --observation "…"'));
  }
  const noPath = theories?.confirmedWithoutPath ?? [];
  if (noPath.length) out.push(problemLine('theories', 'теории: ' + noPath.length + ' подтверждённых без пути (' + noPath.slice(0, 5).join(', ') + ')', 'node scripts/theories.mjs gate'));
  return out;
}

function debtLines(debts = {}) {
  const out = [];
  const waivers = debts.waiversExpiring ?? [];
  if (waivers.length) out.push(problemLine('debts', 'долги: ' + waivers.length + ' ' + pluralRu(waivers.length, 'waiver истекает', 'waiver истекают', 'waiver истекают') + ' в 14 дн (' + waivers.slice(0, 3).map((w) => w.id + ' до ' + w.until).join(', ') + ')', 'node scripts/waivers.mjs list --expiring 14'));
  if (debts.flakesOpen != null && debts.flakesOpen > (debts.flakesMax ?? Infinity)) out.push(problemLine('debts', 'флейки: ' + debts.flakesOpen + ' открытых (лимит ' + debts.flakesMax + ')', 'e2e/flakes.json: почини или сними запись'));
  if ((debts.quarantine ?? 0) > 0) out.push(problemLine('debts', 'карантин: ' + debts.quarantine + ' ' + pluralRu(debts.quarantine, 'тест', 'теста', 'тестов'), 'e2e/flakes.json'));
  return out;
}

export function summaryProblems(facts = {}) {
  return [
    ...guardLines(facts.guard ?? {}),
    ...flowLines({ iteration: facts.iteration ?? null, journalsStale: facts.journalsStale === true }),
    ...poolLines(facts.pool ?? null),
    ...timerLines(facts.timers ?? {}),
    ...agentLines(facts.agents ?? {}),
    ...ciLines({ ci: facts.ci ?? null, push: facts.push ?? null }),
    ...boardLines(facts.board ?? {}),
    ...theoryLines({ hypotheses: facts.hypotheses ?? null, theories: facts.theories ?? null }),
    ...debtLines(facts.debts ?? {}),
  ];
}

/** Статусы гипотез в таблице tasks/improvement-cycle.md. */
const HYPOTHESIS_STATUSES = ['проверяется', 'в проверке', 'ожидает-ci', 'подтверждена', 'опровергнута', 'снята'];
const OPEN_HYPOTHESIS_STATUSES = ['проверяется', 'в проверке', 'ожидает-ci'];

/**
 * Строки реестра гипотез: ячейки таблицы и настоящий статус.
 * Статус ищется по значению, а не по номеру колонки: строка с пропущенной колонкой
 * иначе читала бы «ожидает-ci» из доказательства как открытую гипотезу (k4606).
 */
export function parseHypothesisRows(text = '') {
  return String(text ?? '')
    .split(/\r?\n/)
    .filter((line) => /^\|\s*H\d+\s*\|/.test(line))
    .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()))
    .map((cells) => {
      const statusAt = cells.findIndex((cell) => HYPOTHESIS_STATUSES.includes(cell));
      const status = statusAt >= 0 ? cells[statusAt] : null;
      return {
        id: cells[0], cells, status,
        open: OPEN_HYPOTHESIS_STATUSES.includes(status),
        evidence: statusAt >= 0 ? cells.slice(statusAt + 1).join(' ') : '',
      };
    });
}

/** Открытые гипотезы и из них без наблюдений (в доказательстве нет n= или «наблюдени»). */
export function hypothesisSignals(text = '') {
  const rows = parseHypothesisRows(text);
  const open = rows.filter((r) => r.open);
  return {
    total: rows.length,
    open: open.length,
    withoutObservations: open.filter((r) => !/n=\d+|наблюдени/i.test(r.evidence)).length,
    rows: open,
  };
}

/** Секция 1: срез сейчас - итерация, свежесть журнала, что в работе. */
export function sectionSnapshot({ iteration = null, date = null, inProgress = [], metrics = [], today = null, now = new Date(), poolSize = DEFAULT_POOL.size } = {}) {
  const staleDays = date && today ? Math.round((Date.parse(today) - Date.parse(String(date).slice(0, 10))) / 86400000) : null;
  const lines = [
    '## 1. Срез: где мы сейчас',
    '',
    '**Смысл:** последняя закрытая итерация, свежесть журнала и что прямо сейчас в работе - точка отсчёта для остальных секций.',
    '',
    metricLine({
      label: 'итерация', value: displayValue(iteration, 'ретро-журнал пуст'), period: 'последняя закрытая', source: 'tasks/retro-log.md',
      reading: 'номер растёт на 1 за карточку; отставание от доски - дрейф',
    }),
    metricLine({
      label: 'последняя метрика', value: date ? formatDateTimeAgo(date, now) : displayValue(date, 'журнал метрик пуст'), period: 'дата строки журнала', source: 'tasks/metrics-log.md',
      reading: staleDays == null ? 'свежесть проверяет guard'
        : staleDays <= 0 ? 'сегодняшняя - журнал дописан'
          : 'старше сегодня на ' + staleDays + ' дн. - журнал не дописан',
    }),
    metricLine({
      label: 'в работе', value: inProgress.length, unit: pluralRu(inProgress.length, 'карточка', 'карточки', 'карточек'), period: 'сейчас', source: '.dsh-kanban.json',
      reading: 'норма = ' + poolSize + ' кодеров в пуле; свободных слотов ' + Math.max(0, poolSize - inProgress.length),
    }),
    metricLine({
      label: 'строк метрик', value: metrics.length, unit: pluralRu(metrics.length, 'строка', 'строки', 'строк'), period: 'весь журнал', source: 'tasks/metrics-log.md',
      reading: 'одна строка = одна итерация',
    }),
  ];
  if (inProgress.length) {
    lines.push('', '### В работе', '', 'Период: сейчас · источник: .dsh-kanban.json', '',
      '| карточка | приоритет | создана |', '|---|---|---|');
    for (const c of inProgress) lines.push('| ' + c.id + ' · ' + c.title + ' | ' + (c.priority ?? '—') + ' | ' + (c.createdAt ? formatDateTimeAgo(c.createdAt, now) : '?') + ' |');
  }
  return lines.join('\n');
}

/** Секция 2: доска - очередь, работа, ревью-долг, закрытое и все открытые карточки. */
export function sectionBoard(board, { poolSize = DEFAULT_POOL.size, now = new Date() } = {}) {
  const { columns, counts, cards, completedColumnId } = boardData(board);
  const columnTitle = (id) => columns.find((c) => c.id === id)?.title ?? id;
  const isDone = (c) => c.columnId === completedColumnId;
  const open = cards.filter((c) => !isDone(c));
  const done = cards.filter(isDone);
  const inWork = open.filter((c) => columnTitle(c.columnId) === 'In Progress');
  const review = open.filter((c) => columnTitle(c.columnId) === 'Review');
  const highReview = review.filter((c) => c.priority === 'high');
  const ageOf = (c) => {
    if (!c.createdAt) return null;
    const ms = now.getTime() - Date.parse(c.createdAt);
    if (!Number.isFinite(ms) || ms < 0) return null;
    const hours = Math.floor(ms / 3600000);
    if (hours < 1) return Math.max(0, Math.floor(ms / 60000)) + ' мин';
    if (hours < 24) return hours + ' ч';
    const days = Math.floor(hours / 24);
    return days + ' дн.';
  };
  const rank = { high: 0, medium: 1, low: 2 };
  const openSorted = [...open].sort((a, b) => (rank[a.priority] ?? 3) - (rank[b.priority] ?? 3) || String(a.createdAt).localeCompare(String(b.createdAt)));
  const oldest = [...open].filter((c) => c.createdAt).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))[0] ?? null;
  const recent = [...cards].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 5);
  const priorityLine = ['high', 'medium', 'low'].map((p) => p + ' ' + open.filter((c) => c.priority === p).length).join(' · ')
    + ' · без приоритета ' + open.filter((c) => !c.priority).length;
  const estimateOf = (c) => parseCardEstimate(c);
  const estimated = open.filter((c) => estimateOf(c)).length;
  const columnMeaning = {
    Todo: 'очередь: нарезано, не взято',
    'In Progress': 'в работе; норма = ' + poolSize + ' (кодеры в пуле)',
    Review: 'ждёт ревью; high без ревью - долг',
    Done: 'закрыто; история, а не очередь',
  };
  const lines = [
    '## 2. Доска: очередь, работа, долг',
    '',
    '**Смысл:** сколько карточек ждёт, что в работе, что ждёт ревью и сколько закрыто - очередь и долг процесса.',
    '',
    metricLine({ label: 'открыто', value: open.length, unit: pluralRu(open.length, 'карточка', 'карточки', 'карточек'), period: 'снимок сейчас', source: '.dsh-kanban.json', reading: 'очередь: нарезано, но не взято; растёт - входим медленнее, чем нарезаем' }),
    (() => {
      const split = processProductSplit(open);
      return metricLine({ label: 'процесс / продукт', value: `${split.process}/${split.product}`, period: 'снимок сейчас', source: '.dsh-kanban.json · scripts/lib/process-card.mjs', reading: 'сколько очереди съедает починка контура; растёт - цикл чинит сам себя вместо продукта' });
    })(),
    metricLine({ label: 'в работе', value: inWork.length, unit: pluralRu(inWork.length, 'карточка', 'карточки', 'карточек'), period: 'снимок сейчас', source: '.dsh-kanban.json', reading: 'норма = ' + poolSize + ' кодеров в пуле; ' + (inWork.length > poolSize ? 'свыше нормы — лишний слот занят' : 'свободных слотов ' + (poolSize - inWork.length)) }),
    metricLine({ label: 'на ревью', value: review.length, unit: pluralRu(review.length, 'карточка', 'карточки', 'карточек'), period: 'снимок сейчас', source: '.dsh-kanban.json', reading: 'ревью-долг: high без ревью ' + highReview.length + (highReview.length ? ' - не сдавать дальше' : ' - норма') }),
    metricLine({ label: 'закрыто', value: done.length, unit: pluralRu(done.length, 'карточка', 'карточки', 'карточек'), period: 'вся история доски', source: '.dsh-kanban.json', reading: 'Done - история среза, а не очередь' }),
    metricLine({ label: 'приоритет открытых', value: priorityLine, period: 'снимок сейчас', source: '.dsh-kanban.json', reading: 'high - риск: деньги, данные, блокеры; low - косметика' }),
    metricLine({ label: 'оценка открытых', value: estimated + ' из ' + open.length, unit: pluralRu(open.length, 'карточки', 'карточек', 'карточек'), period: 'снимок сейчас', source: '.dsh-kanban.json · поля complexity/estimateMinutes', reading: estimated < open.length ? 'у ' + (open.length - estimated) + ' нет оценки (' + open.filter((c) => !estimateOf(c)).slice(0, 5).map((c) => c.id).join(', ') + '…) — оценка обязательна перед стартом, иначе не с чем сверять факт' : 'у каждой открытой карточки есть оценка' }),
  ];
  if (oldest) {
    const age = ageOf(oldest);
    lines.push(metricLine({ label: 'старейшая открытая', value: oldest.id + ' · ' + oldest.title, period: 'снимок сейчас', source: '.dsh-kanban.json', reading: age == null ? 'возраст не посчитать: нет даты' : 'ждёт ' + age + ' - или забыта, или держится осознанно' }));
  }
  lines.push('', '### Колонки', '', 'Период: снимок сейчас · источник: .dsh-kanban.json', '', '| колонка | карточек | что значит |', '|---|---|---|');
  for (const c of columns) {
    lines.push('| ' + c.title + (c.id === completedColumnId ? ' (готово)' : '') + ' | ' + counts[c.title] + ' | ' + (columnMeaning[c.title] ?? '—') + ' |');
  }
  lines.push('', '### Открытые карточки (' + open.length + ')', '', 'Период: снимок сейчас · источник: .dsh-kanban.json · оценка - из полей complexity/estimateMinutes', '',
    '| карточка | колонка | приоритет | создана | возраст | оценка |', '|---|---|---|---|---|---|');
  if (!openSorted.length) lines.push('| — | — | — | — | — | — |');
  for (const c of openSorted) {
    const age = ageOf(c);
    const est = estimateOf(c);
    lines.push('| ' + c.id + ' · ' + c.title + ' | ' + columnTitle(c.columnId) + ' | ' + (c.priority ?? '—') + ' | ' + (c.createdAt ? formatDateTimeAgo(c.createdAt, now) : '?') + ' | ' + (age == null ? '?' : age) + ' | ' + (est ? 'C' + est.complexity + ' · ' + est.min + ' мин' : 'нет оценки') + ' |');
  }
  lines.push('', '### 5 самых свежих', '', 'Период: снимок сейчас · источник: .dsh-kanban.json', '', '| карточка | колонка | создана |', '|---|---|---|');
  for (const c of recent) lines.push('| ' + cardLine(c) + ' | ' + columnTitle(c.columnId) + ' | ' + (c.createdAt ? formatDateTimeAgo(c.createdAt, now) : '') + ' |');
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
    sections.join('\n\n---\n\n'),
    '',
  ].join('\n');
  return markerWithHash(contentHash(body)) + '\n\n' + body;
}


/** Секция 3: практики - пул, изоляция правок, гейты и что каждый защищает. */
export function sectionPractices({ pool = null, gates = [], activeCoders = [], ciStatus = null } = {}) {
  const lines = [
    '## 3. Практики: пул, изоляция, гейты',
    '',
    '**Смысл:** кем работаем, где изолированы правки и какие машинные гейты не дают сдать брак.',
    '',
  ];
  if (pool) {
    const load = poolLoad({ pool, active: activeCoders });
    lines.push(metricLine({ label: 'пул', value: 'занято ' + load.busy + ' из ' + load.size, period: 'сейчас', source: 'store → pool + tasks/metrics-raw.jsonl', reading: load.freeLine }));
    if (load.outside?.length) {
      lines.push(metricLine({ label: 'вне пула', value: load.outside.join(', '), period: 'сейчас', source: 'tasks/metrics-raw.jsonl', reading: load.outsideLine + ' — слот пула не занимают' }));
    }
    lines.push(metricLine({ label: 'кодеров в пуле', value: pool.size, period: 'на сессию', source: 'store → pool', reading: '≤ открытых срезов; ревьюер занят, пока в Review есть карточки' }));
    lines.push(metricLine({ label: 'ревьюеров', value: pool.reviewer ?? '?', period: 'на сессию', source: 'store → pool', reading: 'ревьюит параллельно кодерам' }));
    lines.push(metricLine({ label: 'ветка цикла', value: pool.branch ?? 'main', period: 'на сессию', source: 'store → pool', reading: 'сюда мерж и пуш; CI проверяется на этой ветке' }));
    for (const u of poolUnits(pool)) {
      lines.push(metricLine({ label: 'модель ' + u.model, value: u.count + ' шт · ' + (u.supportsImages ? 'картинки' : 'без картинок'), period: 'на сессию', source: 'store → pool', reading: 'штука модели = 1 кодер + 1 ревьюер этой модели; UI-карточки - только моделям с картинками' }));
    }
    lines.push(metricLine({ label: 'ревью для UI', value: pool.reviewRequiredForUi === false ? 'не обязательно' : 'обязательно', period: 'на сессию', source: 'store → pool', reading: 'UI/вёрстка по умолчанию идёт через ревьюера' }));
    lines.push(metricLine({ label: 'порог ревью', value: pool.reviewMinPriority ?? 'high', period: 'на сессию', source: 'store → pool', reading: 'карточки этой критичности и выше обязательно через ревьюера' }));
    lines.push(ciStatus
      ? metricLine({ label: 'CI', value: (ciStatus.red ? 'красный' : (ciStatus.conclusion || 'зелёный')), period: ciStatus.at ? 'на ' + String(ciStatus.at).slice(0, 16).replace('T', ' ') : 'сейчас', source: 'store .dsh/orchestrator.db → ci_status', reading: ciStatus.sha ? 'коммит ' + String(ciStatus.sha).slice(0, 8) + ((ciStatus.jobs || []).length ? ' · упали: ' + ciStatus.jobs.join(', ') : '') : 'без sha — зелёным не считается' })
      : metricLine({ label: 'CI', value: 'нет статуса', period: 'сейчас', source: 'store .dsh/orchestrator.db → ci_status (пусто)', reading: 'статус не собран: node scripts/ci-status.mjs (нужен GH_TOKEN); зелёным не считается' }));
    lines.push(metricLine({ label: 'изоляция правок', value: pool.worktreePolicy ?? '?', period: 'на сессию', source: 'store → pool', reading: 'all-coders - у каждого кодера свой worktree, main checkout не трогают' }));
    lines.push(metricLine({ label: 'смена состава в сессии', value: pool.midSessionChange?.allowed ? 'можно' : 'нельзя', period: 'на сессию', source: 'store → pool', reading: pool.midSessionChange?.allowed ? 'только с апрувом ' + (pool.midSessionChange.requiresApproval ?? '?') : 'состав фиксирован до конца сессии' }));
  } else {
    lines.push(metricLine({ label: 'пул кодеров', value: 'не объявлен', period: 'на сессию', source: 'store → pool (не задан)', reading: 'работает дефолт ' + DEFAULT_POOL.size + ' кодера; явный пул - контракт сессии' }));
  }
  lines.push('', '### Гейты', '', 'Период: сейчас · источник: scripts/ (каждый гейт - скрипт)', '',
    '| гейт | что защищает | команда | машинная |', '|---|---|---|---|');
  for (const g of gates) lines.push('| ' + g.name + ' | ' + (g.protects ?? '—') + ' | ' + g.command + ' | ' + (g.scripted ? 'да' : 'нет - глазами') + ' |');
  return lines.join('\n');
}

/** Секция 4: инжект - блоки шаблона брифа и гипотезы, которые за ними стоят. */
export function sectionInject(templateText, { hypothesis = 'H…' } = {}) {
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
        line: line.trim(),
      });
    }
  }
  const used = new Set(blocks.flatMap((b) => b.hs));
  const rest = hList.filter((h) => !used.has(h));
  const out = [
    '## 4. Инжект: что агент получает и почему',
    '',
    '**Смысл:** обязательные блоки в брифе субагента и гипотезы, которые за ними стоят - правило без теории не видно, теория без правила не работает.',
    '',
    metricLine({ label: 'блоков', value: blocks.length, period: 'текущий шаблон', source: 'scripts/inject-template.md', reading: 'каждый блок - обязательное правило брифа' }),
    metricLine({ label: 'гипотез в списке', value: hList.length, period: 'текущий шаблон', source: 'scripts/inject-template.md', reading: 'строка «Гипотезы в инжекте»: сколько гипотез учитывается' }),
    metricLine({ label: 'без явного блока', value: rest.length, period: 'текущий шаблон', source: 'scripts/inject-template.md', reading: rest.length ? 'теория без привязки к правилу - живёт только в списке' : 'у каждой гипотезы есть блок' }),
    '',
    '### Блоки',
    '',
    'Период: текущий шаблон · источник: scripts/inject-template.md',
    '',
    '| блок | о чём | гипотезы |',
    '|---|---|---|',
  ];
  for (const b of blocks) out.push('| [' + b.key + '] | ' + b.title + ' | ' + (b.hs.join(', ') || '—') + ' |');
  out.push('', '### Гипотезы без блока', '', 'Период: текущий шаблон · источник: scripts/inject-template.md', '',
    rest.length ? rest.join(', ') + ' - в списке инжекта есть, к блоку не привязаны.' : 'нет - каждая гипотеза привязана к блоку.');
  const preview = [
    'Инжект (--inject-only):',
    'Гипотеза цикла: ' + hypothesis + ' — заглушка шаблона: реальный H цикла подставляет scripts/brief.mjs',
    'Правила:',
    ...blocks.map((b) => '  ' + b.line),
    'Проверки: скилы бандла test-task и coding-rules (команды прогонов проекта - в его проектных скилах)',
    'Ничего не коммить: коммит, мерж и журналы делает оркестратор.',
  ];
  out.push('', '### Как выглядит инжект (шаблон; H цикла — заглушка, его подставляет scripts/brief.mjs)', '', 'Период: текущий шаблон · источник: scripts/inject-template.md → scripts/brief.mjs --inject-only', '', '```text', ...preview, '```');
  return out.join('\n');
}

/** Что значит статус гипотезы - словами, а не кодом. */
const STATUS_MEANING = [
  ['проверяется', 'открыта: ждёт наблюдений и вердикта'],
  ['подтверждена', 'правило доказано, живёт в процессах'],
  ['опровергнута', 'правило не работает - снять из процесса'],
  ['снята', 'закрыта без вердикта или устарела'],
];

const statusMeaning = (s) => STATUS_MEANING.find(([k]) => s.startsWith(k))?.[1] ?? '—';

/** Очередь теорий из отчётов: сколько, старейшая и от кого (tasks/theories.jsonl). */
function theoryQueueLines(theoriesText, now) {
  const queue = summarizeTheories(parseTheoryLog(theoriesText), { now });
  const oldest = queue.oldest;
  const agents = queue.byAgent.length ? queue.byAgent.map((a) => a.agent + ' ' + a.count).join(', ') : 'нет';
  const out = [
    '',
    '### Теории в ожидании проверки (' + queue.count + ')',
    '',
    'Период: сейчас · источник: tasks/theories.jsonl',
    '',
    metricLine({ label: 'теорий в очереди', value: queue.count, period: 'сейчас', source: 'tasks/theories.jsonl', reading: queue.count ? 'каждая ждёт замера: у неё есть предсказание и мера' : 'очередь пуста - ни одна теория не ждёт проверки' }),
    metricLine({ label: 'старейшая', value: oldest ? oldest.id : 'нет', period: 'сейчас', source: 'tasks/theories.jsonl', reading: oldest ? oldest.card + ' от ' + oldest.agent + ' · ' + ago(now, oldest.at) + ' · ' + shortTitle(oldest.observed, 60) : 'нет записей' }),
    metricLine({ label: 'от кого', value: agents, period: 'сейчас', source: 'tasks/theories.jsonl', reading: 'кто породил теории - видно перекос между кодером и ревьюером' }),
  ];
  if (queue.count) {
    out.push('', '| id | карточка | агент | создана | теория |', '|---|---|---|---|---|');
    for (const r of queue.pending.slice(0, 10)) {
      out.push('| ' + r.id + ' | ' + (r.card ?? '?') + ' | ' + (r.agent ?? '?') + ' | ' + formatDateTimeAgo(r.at, now) + ' | ' + shortTitle(r.observed, 70).replace(/\|/g, '/') + ' |');
    }
    if (queue.count > 10) out.push('', '- в таблице первые 10; все: `node scripts/theories.mjs list`');
  }
  const paths = queue.byPath ?? {};
  const routed = queue.routed ?? [];
  const unrouted = queue.unrouted ?? [];
  out.push(
    '',
    '### Пути подтверждённых теорий (' + routed.length + ')',
    '',
    'Период: сейчас · источник: tasks/theories.jsonl',
    '',
    metricLine({ label: 'карточка', value: paths.card ?? 0, period: 'сейчас', source: 'tasks/theories.jsonl', reading: 'подтверждённо снимает боль: карточка заведена и кодится' }),
    metricLine({ label: 'инжект', value: paths.inject ?? 0, period: 'сейчас', source: 'tasks/theories.jsonl', reading: 'промпт-строка в инжект-ротации; бюджет растёт только с причиной и waiver' }),
    metricLine({ label: 'практики', value: paths.practices ?? 0, period: 'сейчас', source: 'tasks/theories.jsonl', reading: 'ушла в docs/practices.md и крутится там' }),
    metricLine({ label: 'без пути', value: unrouted.length, period: 'сейчас', source: 'tasks/theories.jsonl', reading: unrouted.length ? 'ГЕЙТ: подтверждённая не может остаться без пути - выбери один из трёх' : 'каждая подтверждённая разведена' }),
  );
  if (routed.length) {
    const outcome = (r) => {
      const p = r.path;
      if (p === 'card') return r.pathCard ?? 'номер карточки не записан';
      if (p === 'inject') return r.inject?.to != null ? 'бюджет ' + r.inject.from + '→' + r.inject.to : 'бюджет +1';
      if (p === 'practices') return (r.practice?.tag ?? 'process') + ' · ' + shortTitle(r.pathReason || r.impact, 50);
      return shortTitle(r.evidence, 60) || '—';
    };
    out.push('', '| id | статус | путь | итог |', '|---|---|---|---|');
    for (const r of routed.slice(0, 10)) {
      out.push('| ' + r.id + ' | ' + r.status + ' | ' + pathLabel(r.path) + ' | ' + String(outcome(r)).replace(/\|/g, '/') + ' |');
    }
    if (routed.length > 10) out.push('', '- в таблице первые 10; все: `node scripts/theories.mjs list`');
  }
  const statuses = Object.entries(queue.byStatus ?? {});
  out.push('', '### Статусы теорий', '', 'Период: весь реестр · источник: tasks/theories.jsonl', '', '| статус | теорий |', '|---|---|');
  for (const [s, n] of statuses) out.push('| ' + s + ' | ' + n + ' |');
  return out;
}

/** Секция 5: теории - реестр гипотез, их статусы и открытые верхи. */
export function sectionHypotheses(improvementText, { currentIteration = null, theoriesText = '', today = null, now = new Date() } = {}) {
  const todayLabel = today ?? (String(now.getDate()).padStart(2, '0') + '.' + String(now.getMonth() + 1).padStart(2, '0'));
  const text = String(improvementText ?? '');
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!/^\|\s*H\d+\s*\|/.test(line)) continue;
    const cells = line.split('|').map((c) => c.trim());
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
  const STATUS_ORDER = ['проверяется', 'подтверждена', 'опровергнута', 'снята'];
  const orderOf = (s) => { const i = STATUS_ORDER.findIndex((k) => s.startsWith(k)); return i < 0 ? STATUS_ORDER.length : i; };
  const statuses = [...new Set(rows.map(statusOf))].sort((a, b) => orderOf(a) - orderOf(b));
  const open = rows.filter((r) => /проверя/.test(statusOf(r)));
  const confirmed = rows.filter((r) => /подтвержд/.test(statusOf(r)));
  const closed = rows.filter((r) => /опровергнут|снят/.test(statusOf(r)));
  const fresh = rows.filter((r) => r.date === todayLabel);
  const oldClosed = closed.filter((r) => r.date !== todayLabel);
  const blind = open.filter((r) => (observations[r.id]?.n ?? 0) === 0);
  const out = [
    '## 5. Теории: что проверяем',
    '',
    '**Смысл:** реестр гипотез цикла улучшений: какие правила уже доказаны, какие проверяются, какие сняты - и не буксует ли теория без наблюдений.',
    '',
    metricLine({ label: 'гипотез в реестре', value: rows.length, period: 'весь реестр', source: 'tasks/improvement-cycle.md', reading: 'одна теория процесса = одно правило с предсказанием и метрикой' }),
    metricLine({ label: 'открытых', value: open.length, period: 'сейчас', source: 'tasks/improvement-cycle.md', reading: 'проверяются; раз в 5 итераций каждая обязана получить вердикт' }),
    metricLine({ label: 'открытых без наблюдений', value: blind.length, period: 'сейчас', source: 'tasks/improvement-cycle.md', reading: blind.length ? 'теория не проверяется - это потеря, а не статус' : 'у каждой открытой есть хотя бы одно наблюдение' }),
    metricLine({ label: 'подтверждённых', value: confirmed.length, period: 'весь реестр', source: 'tasks/improvement-cycle.md', reading: 'правило доказано и живёт в процессах' }),
    metricLine({ label: 'новых сегодня', value: fresh.length, period: 'сегодня (' + todayLabel + ')', source: 'tasks/improvement-cycle.md', reading: fresh.length ? fresh.map((r) => r.id + ' (' + r.status + ')').join(', ') : 'новых гипотез сегодня нет' }),
    ...theoryQueueLines(theoriesText, now),
    '',
    '### Статусы',
    '',
    'Период: весь реестр · источник: tasks/improvement-cycle.md',
    '',
    '| статус | гипотез | что значит |',
    '|---|---|---|',
  ];
  for (const s of statuses) out.push('| ' + s + ' | ' + rows.filter((r) => statusOf(r) === s).length + ' | ' + statusMeaning(s) + ' |');
  out.push('', '### Открытые (' + open.length + ')', '',
    'Период: сейчас · источник: tasks/improvement-cycle.md',
    '',
    '| H | формулировка | наблюдений | последняя итерация | висит без наблюдения |',
    '|---|---|---|---|---|');
  for (const r of open.slice(0, 10)) {
    const o = observations[r.id] ?? { n: 0, last: null };
    out.push('| ' + r.id + ' | ' + shortTitle(r.text, 80) + ' | ' + o.n + ' | ' + displayValue(o.last, 'наблюдений не было') + ' | ' + iterationsAgo(currentIteration, o.last) + ' |');
  }
  out.push('', '- открытые без наблюдений: ' + (blind.length ? blind.map((r) => r.id).join(', ') + ' - теории без проверки' : 'нет'));
  out.push('', '### Подтверждённые (' + confirmed.length + ')', '',
    'Период: весь реестр · источник: tasks/improvement-cycle.md',
    '',
    '| H | формулировка | что следует |',
    '|---|---|---|');
  for (const r of confirmed) {
    out.push('| ' + r.id + ' | ' + shortTitle(r.text, 70) + ' | ' + shortTitle(r.evidence || r.prediction, 90) + ' |');
  }
  out.push('', '### Новые сегодня (' + fresh.length + ')', '', 'Период: сегодня (' + todayLabel + ') · источник: tasks/improvement-cycle.md', '');
  if (fresh.length) {
    out.push('| H | статус | формулировка |', '|---|---|---|');
    for (const r of fresh) out.push('| ' + r.id + ' | ' + r.status + ' | ' + shortTitle(r.text, 80) + ' |');
  } else {
    out.push('новых гипотез сегодня нет.');
  }
  out.push('', '- опровергнуты или сняты (мёртвые): ' + (oldClosed.length ? oldClosed.map((r) => r.id).join(', ') + ' - разбор в tasks/improvement-cycle.md' : 'нет'));
  return out.join('\n');
}

/** Секция 6: метрики - цена, качество, объём итерации и насколько данным можно верить. */
export function sectionMetrics(rows) {
  const all = rows ?? [];
  const last5 = all.slice(-5);
  const prev5 = all.slice(-10, -5);
  const med = (list, field) => medianOf(list.map((r) => numOf(r[field])));
  const lineCount = (r) => numOf(notePart(r.note, 'объём'));
  const costOf = (r) => {
    const c = numOf(r.tCode);
    const v = numOf(r.tReview);
    return c == null && v == null ? null : (c ?? 0) + (v ?? 0);
  };
  const withoutStages = (list) => list.filter((r) => numOf(r.tCode) == null && numOf(r.tReview) == null).length;
  const share = (part, whole) => (whole ? Math.round((part / whole) * 100) : null);
  const flakes = (list) => list.reduce((acc, r) => {
    const f = flakesOf(r.flakes);
    if (f.bad != null) { acc.rows += 1; acc.bad += f.bad; acc.total += f.total ?? 0; }
    if (f.quarantine != null) { acc.quarantineRows += 1; acc.quarantine += f.quarantine; }
    return acc;
  }, { rows: 0, bad: 0, total: 0, quarantine: 0, quarantineRows: 0 });

  const medCode = med(last5, 'tCode');
  const medReview = med(last5, 'tReview');
  const medCodeAll = med(all, 'tCode');
  const medReviewAll = med(all, 'tReview');
  const medRounds = med(last5, 'rounds');
  const medGates = med(last5, 'gates');
  const medFiles = med(last5, 'files');
  const medFilesAll = med(all, 'files');
  const medLines = medianOf(last5.map(lineCount));
  const medLinesAll = medianOf(all.map(lineCount));
  const noStages = withoutStages(all);
  const noStagesShare = share(noStages, all.length);
  const noStagesShare5 = share(withoutStages(last5), last5.length);
  const noStagesSharePrev = share(withoutStages(prev5), prev5.length);
  const flake5 = flakes(last5);
  const flakePrev = flakes(prev5);
  const flakeShare = share(flake5.bad, flake5.total);
  const flakeSharePrev = share(flakePrev.bad, flakePrev.total);
  const flakeKnown = flake5.rows > 0;
  const expensive = [...all].map((r) => ({ r, min: costOf(r) })).filter((x) => x.min != null).sort((a, b) => b.min - a.min)[0] ?? null;
  const scale = (value, opts, note) => {
    const s = readScale(value, opts);
    return s == null ? 'нет замеров - шкала не считается' : s + (note ? ' · ' + note : '');
  };
  const v = (x, unit, reason = 'не замерено в журнале') => ({ value: x ?? displayValue(null, reason), unit: x == null ? '' : unit });
  const out = [
    '## 6. Метрики: цена итерации и где болит',
    '',
    '**Смысл:** сколько минут и объёма стоит итерация, насколько ровно она идёт и насколько данным можно верить - медианы по последним 5 и по всему журналу. «Медиана» - середина выборки: половина итераций быстрее, половина медленнее.',
    '',
    '### Цена одной итерации',
    '',
    metricLine({ label: 'медиана кода', ...v(medCode, 'мин', 'минуты кода не замерены'), period: 'последние 5 итераций', source: 'tasks/metrics-log.md · столбец «минут кода»', n: last5.length, of: all.length,
      reading: scale(medCode, { good: 20, normal: 35, unit: 'мин' }, 'цель 20 мин, база 35'),
      trend: trendOf(medCode, med(prev5, 'tCode'), { unit: 'мин' }) }),
    metricLine({ label: 'медиана ревью', ...v(medReview, 'мин', 'минуты ревью не замерены'), period: 'последние 5 итераций', source: 'tasks/metrics-log.md · столбец «минут ревью»', n: last5.length, of: all.length,
      reading: scale(medReview, medReviewAll == null ? {} : { good: medReviewAll, normal: medReviewAll * 2, unit: 'мин' }, 'нормы нет - шкала от медианы журнала ' + (medReviewAll ?? '?') + ' мин'),
      trend: trendOf(medReview, med(prev5, 'tReview'), { unit: 'мин' }) }),
    '',
    '### Качество и доверие к данным',
    '',
    metricLine({ label: 'флейки', value: flakeKnown ? flake5.bad : displayValue(null, 'прогоны с флейками не записаны форматом «X из N» (голое число — размер карантина)'), unit: flakeKnown ? pluralRu(flake5.bad, 'нечистый прогон', 'нечистых прогона', 'нечистых прогонов') : '', period: 'последние 5 итераций', source: 'tasks/metrics-log.md · столбец «флейки»', n: flakeKnown ? (flake5.total || null) : null,
      reading: !flakeKnown ? 'доля не посчитана: в строках нет «X из N»' : flake5.total > 0 ? scale(flakeShare, { good: 5, normal: 12, unit: '%' }, 'доля ' + flakeShare + '%; цель < 5%, база 12%') : 'явный ноль: нечистых прогонов нет; карантин учитывается отдельно',
      trend: trendOf(flakeShare, flakeSharePrev, { unit: '%' }) }),
    ...(flake5.quarantineRows > 0 ? [metricLine({ label: 'флейки в карантине', value: flake5.quarantine, unit: pluralRu(flake5.quarantine, 'тест', 'теста', 'тестов'), period: 'последние 5 итераций', source: 'tasks/metrics-log.md · голое число = карантин e2e/flakes.json', reading: 'карантин — отдельная величина, не входит в нечистые прогоны' })] : []),
    metricLine({ label: 'раунды ревью', ...v(medRounds, medRounds == null ? 'раундов' : pluralRu(medRounds, 'раунд', 'раунда', 'раундов'), 'раунды не замерены'), period: 'последние 5 итераций', source: 'tasks/metrics-log.md · столбец «раунды»', n: last5.length, of: all.length,
      reading: scale(medRounds, { good: 1, normal: 2 }, 'цель 1.2 - PASS с первого раунда'),
      trend: trendOf(medRounds, med(prev5, 'rounds')) }),
    metricLine({ label: 'гейтов на итерацию', ...v(medGates, medGates == null ? 'прогонов' : pluralRu(medGates, 'прогон', 'прогона', 'прогонов'), 'гейты не замерены'), period: 'последние 5 итераций', source: 'tasks/metrics-log.md · столбец «гейтов»', n: last5.length, of: all.length,
      reading: scale(medGates, { good: 3, normal: 6 }, 'цель 3; для косметики 1-2'),
      trend: trendOf(medGates, med(prev5, 'gates')) }),
    metricLine({ label: 'строк без этапов', value: noStages, unit: 'из ' + all.length + ' ' + pluralRu(all.length, 'строки', 'строк', 'строк'), period: 'весь журнал', source: 'tasks/metrics-log.md',
      reading: scale(noStagesShare, { good: 10, normal: 30, unit: '%' }, 'доля ' + (noStagesShare ?? '?') + '%; «—» - не замерено, медиана по ним не считается'),
      trend: trendOf(noStagesShare5, noStagesSharePrev, { unit: '%' }) }),
    '',
    '### Объём диффа',
    '',
    metricLine({ label: 'медиана файлов', ...v(medFiles, medFiles == null ? 'файлов' : pluralRu(medFiles, 'файл', 'файла', 'файлов'), 'файлы не замерены'), period: 'последние 5 итераций', source: 'tasks/metrics-log.md · столбец «файлов»', n: last5.length, of: all.length,
      reading: scale(medFiles, medFilesAll == null ? {} : { good: medFilesAll, normal: medFilesAll * 2, unit: 'файлов' }, 'размер диффа: больше - дороже ревью'),
      trend: trendOf(medFiles, med(prev5, 'files')) }),
    metricLine({ label: 'медиана объёма', ...v(medLines, medLines == null ? 'строк' : pluralRu(medLines, 'строка', 'строки', 'строк'), 'объём не записан'), period: 'последние 5 итераций', source: 'tasks/metrics-log.md · заметка «[объём: N строк]»', n: last5.filter((r) => lineCount(r) != null).length, of: all.length,
      reading: scale(medLines, medLinesAll == null ? {} : { good: medLinesAll, normal: medLinesAll * 2, unit: 'строк' }, 'только там, где объём записан'),
      trend: trendOf(medLines, medianOf(prev5.map(lineCount)), { unit: 'строк' }) }),
    '',
    '### Весь журнал',
    '',
    metricLine({ label: 'медиана кода по всему журналу', ...v(medCodeAll, 'мин'), period: 'весь журнал', source: 'tasks/metrics-log.md', n: all.length,
      reading: scale(medCodeAll, { good: 20, normal: 35, unit: 'мин' }, 'агрегат честнее последних 5 после пакетных закрытий') }),
    metricLine({ label: 'медиана ревью по всему журналу', ...v(medReviewAll, 'мин'), period: 'весь журнал', source: 'tasks/metrics-log.md', n: all.length,
      reading: medReviewAll == null ? 'нет замеров ревью' : 'нормы нет - это база для шкалы выше' }),
    metricLine({ label: 'самая дорогая итерация', value: expensive ? expensive.r.card + ' - ' + expensive.min + ' мин' : '?', period: 'весь журнал', source: 'tasks/metrics-log.md · код + ревью',
      reading: 'верхний хвост распределения - смотреть, а не равняться' }),
    '',
    '### Последние 5 итераций',
    '',
    'Период: последние 5 строк журнала · источник: tasks/metrics-log.md',
    '',
    '| дата | карточка | код, мин | ревью, мин | итого, мин | раунды | гейты | флейки | файлов | объём, строк |',
    '|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const r of last5) {
    out.push('| ' + [
      r.date,
      r.card,
      displayValue(r.tCode, 'минуты кода не замерены'),
      displayValue(r.tReview, 'минуты ревью не замерены'),
      costOf(r) ?? 'нет данных: нет минут кода/ревью',
      displayValue(r.rounds, 'раунды не замерены'),
      displayValue(r.gates, 'гейты не замерены'),
      displayValue(r.flakes, 'флейки не замерены'),
      displayValue(r.files, 'файлы не замерены'),
      lineCount(r) ?? 'нет данных: объём не записан',
    ].join(' | ') + ' |');
  }
  out.push(
    '',
    '### Контекст этих же итераций',
    '',
    'Период: те же 5 строк · источник: tasks/metrics-log.md · заметка',
    '',
    '| карточка | тип | модель | этапы | итог |',
    '|---|---|---|---|---|',
  );
  for (const r of last5) {
    out.push('| ' + [
      r.card,
      notePart(r.note, 'тип') ?? 'нет данных: тип не записан',
      notePart(r.note, 'модель') ?? 'нет данных: модель не записана',
      notePart(r.note, 'этапы') ?? 'нет данных: этапы не сняты',
      displayValue(r.total, 'итог не записан'),
    ].join(' | ') + ' |');
  }
  return out.join('\n');
}

/** Секция 7: приёмка - ревью-гейт и долг без ревью. */
export function sectionAcceptance({ reviews = [], cards = [], now = new Date() } = {}) {
  const approve = reviews.filter((r) => r.verdict === 'approve').length;
  const block = reviews.filter((r) => r.verdict === 'block').length;
  const total = reviews.length;
  const blockShare = total ? Math.round((block / total) * 100) : null;
  const dated = reviews.filter((r) => r.at).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const last = dated.at(-1) ?? null;
  const highInReview = cards.filter((c) => c.columnTitle === 'Review' && c.priority === 'high').length;
  const out = [
    '## 7. Приёмка: что доказано',
    '',
    '**Смысл:** ревью-гейт: сколько вердиктов approve/block, когда был последний и нет ли high-карточки без ревью.',
    '',
    metricLine({ label: 'ревью approve / block', value: approve + ' / ' + block, period: 'весь журнал ревью (' + total + ' вердиктов)', source: 'tasks/reviews.jsonl',
      reading: 'block - найденные проблемы до слияния, а не брак; доля block ' + (blockShare ?? '?') + '%' }),
    metricLine({ label: 'последний вердикт', value: last ? formatDateTimeAgo(last.at, now) + ' · ' + last.verdict + ' · ' + last.card : 'нет вердиктов', period: 'последняя запись', source: 'tasks/reviews.jsonl',
      reading: 'свежесть ревью: старый вердикт = карточки стоят в Review' }),
    metricLine({ label: 'high без ревью (Review)', value: highInReview, unit: pluralRu(highInReview, 'карточка', 'карточки', 'карточек'), period: 'снимок сейчас', source: '.dsh-kanban.json',
      reading: highInReview ? 'долг: high нельзя сдавать без ревью' : 'норма 0' }),
    metricLine({ label: 'доказательство приёмки', value: 'прогон с числами + файл задачи + коммит', period: 'на карточку', source: 'скил бандла close-task',
      reading: 'без трёх доказательств карточка не закрывается' }),
  ];
  const recent = [...dated].reverse().slice(0, 5);
  if (recent.length) {
    out.push('', '### Последние 5 вердиктов', '', 'Период: последние 5 записей · источник: tasks/reviews.jsonl', '',
      '| дата | карточка | вердикт | ревьюер |', '|---|---|---|---|');
    for (const r of recent) out.push('| ' + (r.at ? formatDateTimeAgo(r.at, now) : '?') + ' | ' + (r.card ?? '?') + ' | ' + (r.verdict ?? '?') + ' | ' + (r.reviewer ?? '?') + ' |');
  }
  return out.join('\n');
}

/** Секция 8: улучшение - открытые карточки процесса и последнее ретро. */
export function sectionImprovement({ cards = [], lastRetro = '' } = {}) {
  const process = cards.filter((c) => c.columnTitle !== 'Done' && isProcessCard(c));
  const byColumn = (title) => process.filter((c) => c.columnTitle === title).length;
  const out = [
    '## 8. Улучшение: что дальше',
    '',
    '**Смысл:** открытые карточки процесса (guard, метрики, гипотезы, флоу) и итог последнего ретро - куда бьёт следующий цикл.',
    '',
    metricLine({ label: 'открыто карточек процесса', value: process.length, unit: pluralRu(process.length, 'карточка', 'карточки', 'карточек'), period: 'снимок сейчас', source: '.dsh-kanban.json',
      reading: 'Todo ' + byColumn('Todo') + ' · In Progress ' + byColumn('In Progress') + ' · Review ' + byColumn('Review') + (process.length ? '' : ' - очередь улучшений пуста') }),
    '',
    '### Открытые карточки процесса',
    '',
    'Период: снимок сейчас · источник: .dsh-kanban.json (метка tech или текст про процесс)',
    '',
    '| карточка | статус | что даст |',
    '|---|---|---|',
  ];
  for (const c of process.slice(0, 10)) out.push('| ' + c.id + ' | ' + c.columnTitle + ' | ' + shortTitle(c.title, 80) + ' |');
  if (!process.length) out.push('| — | — | открытых карточек процесса нет |');
  if (lastRetro) out.push('', '**Последнее ретро:** ' + lastRetro);
  return out.join('\n');
}

/** Секция 9: честные хвосты - что не проверялось и что осталось. */
export function sectionTails({ guardText = null, guardError = null, flakeSum = null, flakeRuns = null, flakeQuarantine = null, flakeQuarantineRows = 0, flakesMax = FLAKE_MAX, flakesWindow = FLAKE_WINDOW, notRun = [] } = {}) {
  const out = [
    '## 9. Честные хвосты: что не проверено',
    '',
    '**Смысл:** что в этой генерации не запускалось и где данные неполные - чтобы «нет проблем» не читалось как «всё проверено».',
    '',
  ];
  if (guardText == null) {
    out.push(metricLine({ label: 'guard', value: 'не запускался', period: 'эта генерация', source: 'node scripts/guard.mjs', reading: guardError ?? 'причина не записана' }));
  } else {
    const summary = String(guardText).match(/Проблемы: (\d+) штуки? \[([^\]]*)\]/);
    const checks = String(guardText).match(/Проверок пройдено: (\d+)/)?.[1] ?? '?';
    const problems = summary ? Number(summary[1]) : 0;
    out.push(metricLine({ label: 'guard', value: problems ? problems + ' ' + pluralRu(problems, 'проблема', 'проблемы', 'проблем') : 'чист', period: 'эта генерация', source: 'node scripts/guard.mjs', reading: problems ? '[' + summary[2] + '] - чинить до сдачи' : 'все ' + checks + ' ' + pluralRu(Number(checks), 'проверка', 'проверки', 'проверок') + ' прошли' }));
    const fresh = String(guardText).match(/Done без итерации \(новые\): ([^\n]+)/);
    const freshIds = fresh ? fresh[1].split(',').map((s) => s.trim()).filter(Boolean) : [];
    const legacy = String(guardText).match(/legacy-долг до правила - (\d+) карточек/);
    out.push(metricLine({ label: 'Done без итерации', value: freshIds.length + ' новых / ' + (legacy ? legacy[1] : '0') + ' legacy', period: 'снимок guard', source: 'node scripts/guard.mjs', reading: 'карточка закрыта без строки метрики - история итерации потеряна' }));
  }
  out.push(metricLine({ label: 'флейки в последних ' + flakesWindow + ' итерациях', value: flakeSum == null ? 'нет источника' : flakeSum, unit: flakeSum == null ? '' : pluralRu(flakeSum, 'нечистый прогон', 'нечистых прогона', 'нечистых прогонов'), period: 'последние ' + flakesWindow + ' итераций', source: 'tasks/metrics-log.md', reading: 'нечистый прогон - красный гейт не по вине кода; повторяющиеся - в карантин' }));
  if (flakeQuarantineRows > 0) {
    out.push(metricLine({ label: 'флейки в карантине', value: flakeQuarantine ?? 0, unit: pluralRu(flakeQuarantine ?? 0, 'тест', 'теста', 'тестов'), period: 'последние ' + flakesWindow + ' итераций', source: 'tasks/metrics-log.md · голое число = карантин e2e/flakes.json', reading: 'карантин — отдельная величина, не входит в нечистые прогоны' }));
  }
  if (flakeRuns != null) out.push(metricLine({ label: 'итераций с флейками', value: flakeRuns, unit: 'из ' + flakesWindow + ' (лимит ' + flakesMax + ')', period: 'последние ' + flakesWindow + ' итераций', source: 'tasks/metrics-log.md · spawn-guard', reading: flakeRuns > flakesMax ? 'превышен — spawn-guard блокирует новую работу, кроме починки флейков' : 'ок — выше лимита новая работа блокируется' }));
  if (notRun.length) {
    out.push(metricLine({ label: 'не запускалось в этой генерации', value: notRun.join(', '), period: 'эта генерация', source: 'scripts/dashboard.mjs', reading: 'дашборд гоняет только guard; parity, bundle и e2e проверяются отдельно' }));
  }
  return out.join('\n');
}

/** Шапка-легенда: что это за файл и как читать метрику. */
export function dashboardLegend() {
  return [
    '# Дашборд среза разработки',
    '',
    '**Что это.** Один срез процесса: где мы сейчас, что на доске, какими практиками работаем, что получает агент, какие теории проверяем, сколько стоит итерация, что доказано и что не проверено. Файл генерируется целиком - ручные правки запрещены.',
    '',
    '**Как читать метрику.**',
    '',
    '- Формат строки: **подпись: значение единица** · период · выборка · источник · как читать · тренд.',
    '- «период» - за что считано число; «источник» - файл или команда, откуда оно. Без них число не выводится: генератор бросает ошибку.',
    '- «выборка n=5 из 196» - размер выборки и объём журнала. «нет данных: <причина>» значит «не замерено», а не ноль; «0» - это ноль.',
    '- «как читать» - вердикт по шкале: хорошо / норма / плохо; пороги указаны в скобках.',
    '- «тренд» показывается только когда есть предыдущие 5 итераций с замерами; без них хвоста «тренд» у строки нет.',
    '- Оценка карточки живёт в её полях complexity (C1-C5 - сложность) и estimateMinutes (ожидаемое время): дашборд показывает её в таблице открытых карточек, а после закрытия сверяет с фактом. Note - только описание задачи.',
    '',
    '**Содержание:** 0. Сводка · 1. Срез · 2. Доска · 3. Практики · 4. Инжект · 5. Теории · 6. Метрики · 7. Приёмка · 8. Улучшение · 9. Хвосты · 10. Фидбек · 11. Оценки · 12. Бюджеты качества · 13. Настройки процесса.',
  ].join('\n');
}

/**
 * Секция 10 (13.12.2026, k3532): фидбек агентов - что применено и чего ждёт каждый открытый.
 * Разбор реестра общий с feedback.mjs/guard (lib/feedback-registry): окно считается по
 * итерациям из ретро-журнала и k-id в статусе, а не по дате в свободном тексте.
 */
export function sectionFeedback(feedbackText, { retroText = '', openMax = null } = {}) {
  const rows = parseFeedback(feedbackText);
  const cardMap = cardIterations(retroText);
  const current = lastIteration(retroText);
  const windowIterations = current ? Array.from({ length: Math.min(5, current) }, (_, i) => current - i) : [];
  const applied = appliedInIterations(rows, { iterations: windowIterations, cardMap });
  const win = applied.filter((r) => r.inWindow);
  const unresolved = rows.filter((r) => isUnresolved(r.status));
  const open = rows.filter((r) => isOpen(r.status));
  const inCard = rows.filter((r) => isInCard(r.status));
  const oldest = unresolved
    .map((r) => ({ ...r, age: ageOf(r, current, cardMap), wait: waitingFor(r.status) }))
    .sort((a, b) => (b.age ?? -1) - (a.age ?? -1) || b.count - a.count);
  const out = ['## 10. Фидбек агентов: что улучшено', ''];

  out.push(`**Смысл:** советы из отчётов агентов, что из них реально применено и чего ждёт каждый нерешённый. Окно - последние ${windowIterations.length} итераций; привязка по k-id из статуса и карте «карточка → итерация» из ретро-журнала.`);
  out.push('');
  out.push(`**Применено за последние ${windowIterations.length} итераций: ${win.length}** · применено всего: ${applied.length} · открыто без исхода: ${open.length}${openMax == null ? '' : ` (порог ${openMax})`} · ждут карточки: ${inCard.length} · советов в реестре: ${rows.length}`);
  out.push('');
  out.push('| совет | источники | статус | карточка | итерация | в окне |');
  out.push('|---|---|---|---|---|---|');
  for (const r of applied.slice(0, 10)) out.push(`| ${r.text.slice(0, 80)} | ${r.sources.slice(0, 50)} | ${r.status.slice(0, 70)} | ${r.card ?? '—'} | ${r.iteration ?? '?'} | ${r.inWindow ? 'да' : 'ранее'} |`);
  if (!applied.length) out.push('| — | — | реестр не содержит применённых советов — фидбек теряется |');
  if (oldest.length) {
    out.push('');
    out.push(`### Нерешённые советы: триаж (${oldest.length})`);
    out.push('');
    out.push('| n | совет | повторов | ждёт | возраст | источники |');
    out.push('|---:|---|---:|---|---:|---|');
    for (const r of oldest.slice(0, 10)) out.push(`| ${r.n} | ${r.text.slice(0, 80)} | ${r.count} | ${r.wait} | ${r.age == null ? '?' : r.age + ' итер.'} | ${r.sources.slice(0, 40)} |`);
    if (oldest.length > 10) out.push('');
    if (oldest.length > 10) out.push(`ещё ${oldest.length - 10} открытых: \`node scripts/feedback.mjs list\``);
  }
  return out.join('\n');
}


/**
 * Секция 11 (k2503/k3530/k4595/k5929): оценка vs факт, иерархия k и качество прогноза.
 * Источник - finish-записи (store → calibrationRecordsFromStore или metrics-raw.jsonl).
 * Один расчёт с guard/брифом/тиком/панелью: calibrateCoefficients, predictFor,
 * backtestStats (rolling-origin), estimateStats (база estimate_min). LOO - диагностика.
 */
export function sectionEstimateCalibration(records = [], { window: size = DEFAULT_WINDOW } = {}) {
  const stats = estimateStats(records, { window: size });
  const calibration = calibrateCoefficients(records, { window: size });
  const backtest = backtestStats(records, { window: size });
  const loo = looStats(records, { window: size });
  const out = ['## 11. Оценки: обещание vs факт', ''];
  out.push('**Смысл:** насколько база estimate_min и калиброванный прогноз P50 совпадают с фактом работы: иерархия k (C×модель×тип×роль×режим → … → глобальный), эмпирические P80/[P10;P90], MedAPE/±30%/bias/покрытие и честный rolling-origin бэктест.');
  out.push('');
  if (!stats.n) {
    out.push('нет данных: ни одного замера с оценкой и фактом');
    return out.join('\n');
  }
  const source = 'замеры: finish/measurements (estimate_min, работа по stage_min, complexity, model, task_kind, role; дедуп: последняя пара карточка×роль)';
  const fullHistory = !(Number.isFinite(size) && size > 0);
  const period = (fullHistory ? 'окно: вся история (' + stats.n + ' пар из ' + stats.total + ')' : 'окно: последние ' + stats.n + ' пар из ' + stats.total) + ' · период: ' + stats.period;
  const withC = calibration.total - calibration.withoutC;
  const calPeriod = (fullHistory ? 'окно: вся история (' + calibration.n + ' пар с C из ' + withC + ')' : 'окно: последние ' + calibration.n + ' пар с C из ' + withC) + ' · период: ' + calibration.period;
  out.push(metricLine({
    label: 'медиана |ошибки| базы', value: stats.medianAbsError, unit: 'мин', period, source, n: stats.n,
    reading: 'меньше - точнее; 0 значит «оценка = факт»',
  }));
  out.push(metricLine({
    label: 'в пределах ±30% (факт)', value: stats.within30 + ' из ' + stats.n, unit: pluralRu(stats.n, 'замера', 'замеров', 'замеров'), period, source, n: stats.n,
    reading: stats.shareWithin30 + '% попаданий (|факт−прогноз| ≤ 0.3×факт); цель MedAPE ≤ 25%, ±30% ≥ 60%',
  }));
  out.push(metricLine({
    label: 'MedAPE базы', value: stats.medApe, unit: '%', period, source, n: stats.n,
    reading: 'медиана |факт−оценка|/факт×100; базовая линия, цель ≤ 25%',
  }));
  out.push(metricLine({
    label: 'bias% базы (медиана)', value: stats.biasMedian, unit: '%', period, source, n: stats.n,
    reading: stats.biasMedian > 0 ? 'положительный - оценка завышает факт' : (stats.biasMedian < 0 ? 'отрицательный - оценка занижает факт' : 'нулевой - без систематического смещения') + ' (цель |bias| ≤ 10%)',
  }));
  out.push(metricLine({
    label: 'rolling-origin: MedAPE',
    value: backtest.n ? backtest.medApe : displayValue(null, 'нужно ≥11 пар с C для честного бэктеста'),
    unit: backtest.n ? '%' : '',
    period: calPeriod,
    source: source + ' · прогноз только по предыдущим парам (окно ' + (fullHistory ? 'вся история' : size) + ')',
    n: backtest.n,
    reading: backtest.n
      ? 'честная ошибка P50; ±30%: ' + backtest.shareWithin30 + '% (' + backtest.within30 + '/' + backtest.n + '), bias медиана ' + backtest.biasMedian + '% / среднее ' + backtest.biasMean + '%, покрытие [P10;P90] ' + (backtest.coverage80 ?? '—') + '%, P80 ' + (backtest.coverageP80 ?? '—') + '%'
      : 'нет данных: прогноз не с чем сравнить',
  }));
  out.push(metricLine({
    label: 'LOO-прогноз (диагностика): MedAPE',
    value: loo.medApe ?? displayValue(null, 'в окне нет пар с C - LOO пуст'),
    unit: loo.medApe == null ? '' : '%',
    period: calPeriod,
    source: source + ' · k считается без самой пары',
    n: loo.n,
    reading: loo.medApe == null ? 'нет данных: прогноз не с чем сравнить' : 'контроль утечки; ±30%: ' + loo.within30 + ' из ' + loo.n + ' (' + loo.shareWithin30 + '%)',
  }));
  if (backtest.n) {
    out.push('- **базовые линии rolling-origin (MedAPE):** сырая база estimate ' + backtest.baselines.base.medApe + '% · C×глобальный k ' + backtest.baselines.globalK.medApe + '% · P50 ' + backtest.medApe + '% · P50 должен быть не хуже обеих линий');
  }
  out.push('', '### Честный rolling-origin бэктест (прогноз по прошлым парам)', '',
    'Период: ' + (backtest.n ? backtest.period : calPeriod) + ' · n=' + backtest.n + ' из ' + backtest.totalPairs + ' пар · окно ' + (fullHistory ? 'вся история' : size) + ' · источник: ' + source, '',
    '| карточка | C | роль | модель | P50 | P80 | [P10;P90] | факт | APE % | bias % | промах |',
    '|---|---|---|---|---|---|---|---|---|---|---|');
  const sign = (n) => (n > 0 ? '+' : '') + n;
  if (backtest.rows.length) {
    for (const row of backtest.rows) {
      const interval = row.p10 != null && row.p90 != null ? '[' + row.p10 + ';' + row.p90 + ']' : '—';
      out.push('| ' + [
        row.card, 'C' + row.complexity, row.role || '—', row.model || '—',
        row.forecast ?? '—', row.p80 ?? '—', interval, row.fact,
        row.apePct == null ? '—' : row.apePct + '%', row.biasPct == null ? '—' : sign(row.biasPct) + '%',
        row.miss ? row.missReasons.join(',') : '—',
      ].join(' | ') + ' |');
    }
  } else {
    out.push('| — | — | — | — | — | — | — | — | — | — | нет честного бэктеста (нужно ≥11 пар с C) |');
  }
  if (backtest.byComplexity?.length) {
    out.push('', 'Разрез по C (бэктест): ' + backtest.byComplexity.map((s) => 'C' + s.key + ' n=' + s.n + ' MedAPE ' + (s.medApe ?? '—') + '% ±30% ' + (s.shareWithin30 ?? '—') + '% bias ' + (s.biasMedian ?? '—') + '%').join(' · '));
  }
  if (backtest.byRole?.length) {
    out.push('Разрез по ролям (бэктест): ' + backtest.byRole.map((s) => s.key + ' n=' + s.n + ' MedAPE ' + (s.medApe ?? '—') + '% bias ' + (s.biasMedian ?? '—') + '%').join(' · '));
  }
  out.push('', '### Промахи (факт > P80 или вне [P10;P90])', '');
  if (backtest.misses.length) {
    for (const m of backtest.misses) {
      out.push('- ' + m.card + ' C' + (m.complexity ?? '?') + ' · факт ' + m.fact + ' мин · P50 ' + (m.forecast ?? '—') + ' · P80 ' + (m.p80 ?? '—') + ' · [' + (m.p10 ?? '—') + ';' + (m.p90 ?? '—') + '] · ' + m.reasons.join(','));
    }
  } else {
    out.push('- нет' + (backtest.n ? '' : ' (честного бэктеста нет)'));
  }
  if (calibration.withoutC) {
    out.push('', 'Без C в окне: ' + calibration.withoutC + ' шт. - в калибровку не входят (C пишут start/finish, см. agent-timer).');
  }
  out.push('', '### Калибровка коэффициентов и квантилей', '', 'Период: ' + calPeriod + ' · источник: ' + source,
    ' · исключено: пустых ' + calibration.excludedEmpty + ', ожидание ' + calibration.excludedWait + ', работа неизвестна (other) ' + calibration.excludedUnknownWork + ' (' + (calibration.unknownShare ?? 0) + '% пар с C), дублей ' + calibration.excludedDuplicate + ' · именованных работ ' + (calibration.namedWork ?? 0) + ', legacy clean ' + (calibration.legacyClean ?? 0), '',
    '| C | группа | n | медиана факта, мин | k сырой, мин/ед | k с усадкой | P80, мин/ед | доверие |',
    '|---|---|---|---|---|---|---|---|');
  if (calibration.groups.length) {
    for (const g of calibration.groups) {
      out.push('| ' + ['C' + g.complexity, g.key, g.n, g.medianFact, g.kRaw, g.k, g.q80 ?? '—', g.trust].join(' | ') + ' |');
    }
  } else {
    out.push('| — | нет пар с C | 0 | нет данных | нет данных | нет данных | нет данных | нет данных |');
  }
  out.push('', '### Что уходит в бриф и guard', '', 'Период: ' + calPeriod + ' · источник: ' + source + ' → predictFor (P50/P80/[P10;P90])', '',
    '| C | коэффициент для прогноза | P80 | n | откуда |', '|---|---|---|---|---|');
  for (const level of [1, 2, 3, 4, 5]) {
    const l = calibration.levels[level];
    out.push('| C' + level + ' | ' + (l.coefficient ?? 'нет данных') + ' | ' + (l.q80 ?? '—') + ' | ' + l.n + ' | ' + l.source + ' |');
  }
  out.push('', 'Оценка = C × k, P80 = C × q80, интервал [P10;P90] = C × [q10;q90]; k без n и интервала не показывается. Группа с n < ' + MIN_TRUST + ' не заслуживает доверия и берёт ближайший надёжный уровень/глобальный k; константа 3.7 не используется.');
  return out.join('\n');
}

/**
 * Секция 12: бюджеты качества одним взглядом — бюджет (конфиг), факт (замер генерации),
 * статус. Факты меряет generator (dashboard.mjs), секция только форматирует.
 * «Не измерено» — честный статус, а не ноль: анализатор не запускался или артефакта нет.
 */
const fmtNum = (v) => (v == null || !Number.isFinite(Number(v)) ? 'не измерено' : String(v));
const budgetStatus = (over) => (over == null ? 'не измерено' : over ? 'ПРЕВЫШЕН' : 'ок');
const shortDate = (iso) => {
  const m = String(iso ?? '').match(/^\d{4}-(\d{2})-(\d{2})/);
  return m ? m[2] + '.' + m[1] : String(iso ?? '?');
};
/** Долг линт-бюджета, покрывающий превышение правила; null — долга нет. */
export function lintDebtFor({ debts = [], rule, fact, limit, today = null } = {}) {
  if (fact == null || limit == null) return null;
  const excess = Number(fact) - Number(limit);
  if (!(excess > 0)) return null;
  return (debts ?? []).find((d) => d && d.rule === rule && d.card && Number(d.over) >= excess && (!today || !d.until || String(d.until) >= String(today))) || null;
}
/** Статус линт-правила с учётом долга: «ок», «долг k3028 до 28.12» или «ПРЕВЫШЕН». */
export function lintBudgetStatus({ rule, fact, limit, debts = [], today = null } = {}) {
  if (fact == null) return 'не измерено';
  if (Number(fact) <= Number(limit)) return 'ок';
  const debt = lintDebtFor({ debts, rule, fact, limit, today });
  return debt ? 'долг ' + debt.card + ' до ' + shortDate(debt.until) : 'ПРЕВЫШЕН';
}
const percentOf = (minimum) => {
  const n = Number(minimum);
  if (!Number.isFinite(n)) return null;
  return n <= 1 ? Math.round(n * 1000) / 10 : n;
};

/**
 * Индустриальные стандарты-ориентиры (константы секции, не конфиги проекта):
 * Sonar way gate — покрытие ≥80% и дубли ≤3% на НОВЫЙ код, когнитивная ≤15 (S3776);
 * ESLint defaults — complexity 20/функцию, max-lines 300 (рекомендации 100–500);
 * web.dev — critical-path ≤170 КБ. У нас бюджеты меряют весь код целиком, поэтому
 * сравнение с «новым кодом» Sonar — ориентир, а не эквивалент.
 */
export const INDUSTRY_STANDARDS = {
  lintComplexity: '≤20/функцию (ESLint default); когнитивная ≤15 (Sonar S3776)',
  lintMaxLines: '≤300 строк/файл (ESLint default; рекомендации 100–500)',
  lintNoConsole: '0 в проде',
  lintNoAny: '0 в новом коде (strict TS)',
  lintTodo: '0 (Sonar way: нет новых issues)',
  depCircular: '0',
  depComponentsApi: '0 (граница слоёв)',
  depComponentsPages: '0 (граница слоёв)',
  dup: '≤3% на новый код (Sonar way); jscpd-пример — 3%',
  bundle: '≤170 КБ critical-path (web.dev); initial ≤150 КБ gzip',
  coverageFront: '≥80% на новый код (Sonar way)',
  coveragePerFile: '≥80% (Sonar way, новый код)',
  coverageBack: '≥80% на новый код (Sonar way)',
  process: '— (внутренний стандарт)',
};

export function sectionBudgets({
  lint = null, dep = null, dup = null, bundle = null, lintDebts = [],
  coverageFront = null, coverageBack = null, processBudget = null, practices = null,
  now = new Date(), today = null,
} = {}) {
  const out = ['## 12. Бюджеты качества', ''];
  out.push('**Смысл:** все ratchet-бюджеты проекта в одном месте: потолок из конфига, факт этой генерации и статус. Ослабление любого бюджета против HEAD без waiver запрещает guard; снижение — штатные `--update` скриптов.');
  out.push('');
  out.push('Период: эта генерация · источник: scripts/dashboard.mjs (lint/dep/dup — живые прогоны; coverage/bundle — артефакты сборки)');
  out.push('');
  out.push('| гейт | описание | бюджет | факт | последний прогон | автопонижение | индустриальный стандарт | статус |');
  out.push('|---|---|---|---|---|---|---|---|');
  const LINT_DESC = {
    complexity: 'цикломатическая сложность функций',
    'max-lines': 'файлы длиннее 500 строк (находки)',
    'no-console': 'console.* в продакшн-коде',
    '@typescript-eslint/no-explicit-any': 'явный any вне allowlist',
    'todo-without-card': 'TODO без ссылки на карточку',
  };
  const LINT_STD = {
    complexity: INDUSTRY_STANDARDS.lintComplexity,
    'max-lines': INDUSTRY_STANDARDS.lintMaxLines,
    'no-console': INDUSTRY_STANDARDS.lintNoConsole,
    '@typescript-eslint/no-explicit-any': INDUSTRY_STANDARDS.lintNoAny,
    'todo-without-card': INDUSTRY_STANDARDS.lintTodo,
  };
  const DEP_STD = {
    'no-circular': INDUSTRY_STANDARDS.depCircular,
    'components-not-to-api': INDUSTRY_STANDARDS.depComponentsApi,
    'components-not-to-pages': INDUSTRY_STANDARDS.depComponentsPages,
  };
  const DEP_DESC = {
    'no-circular': 'круговые импорты модулей фронта',
    'components-not-to-api': 'компоненты импортируют api напрямую',
    'components-not-to-pages': 'компоненты импортируют страницы',
  };
  const lastRun = (at) => (at ? formatDateTimeAgo(at, now) : 'не измерено');
  const lintBudget = lint?.budget ?? {};
  const lintFact = lint?.fact ?? {};
  for (const key of Object.keys(lintBudget)) {
    const fact = lintFact[key] ?? null;
    const limit = lintBudget[key];
    const status = lintBudgetStatus({ rule: key, fact, limit, debts: lintDebts, today });
    out.push(`| lint: ${key} | ${LINT_DESC[key] ?? 'ESLint-находки по правилу'} | ≤ ${limit} | ${fmtNum(fact)} | ${lastRun(lint?.at)} | нет — вручную (--update) | ${LINT_STD[key] ?? '—'} | ${status} |`);
  }
  if (dep) {
    for (const [key, lim] of Object.entries(dep.budget ?? {})) {
      const fact = dep.fact?.[key] ?? 0;
      out.push(`| dep: ${key} | ${DEP_DESC[key] ?? 'нарушения зависимостей'} | ≤ ${lim} | ${dep.fact == null ? 'не измерено' : fact} | ${lastRun(dep?.at)} | нет — вручную (--update) | ${DEP_STD[key] ?? '0'} | ${budgetStatus(dep.fact == null ? null : fact > lim)} |`);
    }
  }
  if (dup) {
    const over = dup.fact == null ? null : dup.fact.percentage > dup.budget.percentage;
    out.push(`| dup: дубли % | скопированные блоки кода (jscpd) | ≤ ${dup.budget.percentage}% | ${dup.fact == null ? 'не измерено' : dup.fact.percentage + '% (' + dup.fact.clones + ' клонов)'} | ${lastRun(dup?.at)} | нет — вручную (--update) | ${INDUSTRY_STANDARDS.dup} | ${budgetStatus(over)} |`);
  }
  if (practices?.active || practices?.candidates) {
    const pCount = practices.active?.length ?? 0;
    const pKb = practices.bytes != null ? Math.round((practices.bytes / 1024) * 10) / 10 : null;
    out.push(`| practices: активные | циклический файл практик кодера (docs/practices.md) | ≤ ${PRACTICES_MAX_ACTIVE} | ${pCount} | ${lastRun(practices?.at)} | нет — promote вручную, вытеснение снизу | ${INDUSTRY_STANDARDS.process} | ${budgetStatus(pCount > PRACTICES_MAX_ACTIVE)} |`);
    out.push(`| practices: размер | размер docs/practices.md | ≤ ${PRACTICES_MAX_KB} КБ | ${pKb == null ? 'не измерено' : pKb + ' КБ'} | ${lastRun(practices?.at)} | нет — вытеснение при promote | ${INDUSTRY_STANDARDS.process} | ${budgetStatus(pKb == null ? null : pKb > PRACTICES_MAX_KB)} |`);
  }
  if (bundle) {
    const stale = bundle.fact != null && bundle.at && now.getTime() - Date.parse(bundle.at) > 24 * 3600 * 1000;
    const factCell = bundle.fact == null ? 'не измерено (dist не собран)' : bundle.fact.app + ' КБ' + (stale ? ' (устарел >24 ч)' : '');
    out.push(`| bundle app gzip | вес приложения в gzip, PWA отдельно | ≤ ${bundle.limit} КБ (baseline ${bundle.baseline}+5%) | ${factCell} | ${lastRun(bundle?.at)} | нет — константа в bundle-size.mjs | ${INDUSTRY_STANDARDS.bundle} | ${budgetStatus(bundle.fact == null ? null : bundle.fact.app > bundle.limit)} |`);
  }
  if (coverageFront) {
    for (const [mod, base] of Object.entries(coverageFront.budget ?? {})) {
      if (mod === 'backend') continue; 
      const fact = coverageFront.fact?.[mod] ?? null;
      out.push(`| coverage фронт: ${mod} | покрытие тестами модуля фронта | ≥ ${base}% | ${fmtNum(fact)}${fact == null ? '' : '%'} | ${lastRun(coverageFront?.at)} | нет — вручную (--update поднимает) | ${INDUSTRY_STANDARDS.coverageFront} | ${budgetStatus(fact == null ? null : fact < base)} |`);
    }
    out.push(`| coverage фронт perFile | покрытие по файлу, строки | ≥ ${coverageFront.perFile}% | не измеряется здесь | ${lastRun(coverageFront?.at)} | нет — константа в vitest.config | ${INDUSTRY_STANDARDS.coveragePerFile} | не измерено |`);
  }
  if (coverageBack) {
    const fact = coverageBack.fact ?? null;
    const minPct = percentOf(coverageBack.minimum);
    const budget = minPct == null ? '—' : '≥ ' + minPct + '%';
    out.push(`| coverage бэкенд (JaCoCo) | покрытие бэкенда JaCoCo (LINE) | ${budget} | ${fact == null ? 'не измерено (нет JaCoCo)' : fact + '%'} | ${lastRun(coverageBack?.at)} | нет — minimum в pom.xml | ${INDUSTRY_STANDARDS.coverageBack} | ${budgetStatus(fact == null || minPct == null ? null : fact < minPct)} |`);
  }
  if (processBudget) {
    const over = processBudget.fact == null ? null : processBudget.fact.blocks > processBudget.budget.injectBlocks || processBudget.fact.hypotheses > processBudget.budget.injectHypotheses;
    out.push(`| process: инжект | блоки инжекта и H-ID в брифе агента | ≤ ${processBudget.budget.injectBlocks} блоков / ${processBudget.budget.injectHypotheses} H | ${processBudget.fact == null ? 'не измерено' : processBudget.fact.blocks + ' / ' + processBudget.fact.hypotheses} | ${lastRun(processBudget?.at)} | нет — правка process-budget.json | ${INDUSTRY_STANDARDS.process} | ${budgetStatus(over)} |`);
  }
  out.push('', '### Практики (docs/practices.md)', '');
  if (practices?.at || practices?.active?.length || practices?.candidates?.length) {
    const kb = practices.bytes != null ? Math.round((practices.bytes / 1024) * 10) / 10 + ' КБ' : 'размер неизвестен';
    out.push(`Обновлён: ${lastRun(practices?.at)} · активных ${practices.active?.length ?? 0}/${PRACTICES_MAX_ACTIVE} · кандидатов ${practices.candidates?.length ?? 0} · ${kb}`);
    out.push('', '| тег | практика |', '|---|---|');
    for (const p of practices.active ?? []) out.push(`| ${p.tag} | ${String(p.text).replace(/\|/g, '/')} |`);
    if (!practices.active?.length) out.push('| — | активных практик нет |');
    if (practices.candidates?.length) {
      out.push('', '**Кандидаты (ждут подъёма на интеграции):**');
      for (const c of practices.candidates) out.push(`- [${c.tag}] ${String(c.text).replace(/\|/g, '/')}`);
    }
  } else {
    out.push('не измерено: docs/practices.md нет или пуст');
  }
  out.push('', 'Полный разбор гейтов и их бюджетов — `ARCHITECTURE.md` §Testing Strategy → «Бюджеты качества».');
  return out.join('\n');
}

/**
 * Секция 13: все настройки процесса разом — значение, источник, что значит.
 * Источник строк — scripts/lib/process-settings.mjs (collectSettings); секция
 * только показывает действующие значения, ничего не меняет.
 */
export function sectionSettings(rows = []) {
  const cell = (v) => String(v ?? '—').replace(/\|/g, '/');
  const out = [
    '## 13. Настройки процесса: все разом',
    '',
    '**Смысл:** каждая действующая настройка контура одним списком — чтобы отвечать «что сейчас настроено» без чтения скриптов. Запрос одной: `node scripts/process-settings.mjs --key <ключ>`; все разом: `node scripts/process-settings.mjs --json`.',
    '',
  ];
  if (!rows?.length) {
    out.push('не измерено: реестр настроек пуст (scripts/process-settings.mjs)');
    return out.join('\n');
  }
  for (const { group, items } of groupSettings(rows)) {
    out.push(`Период: сейчас · источник: scripts/process-settings.mjs (${group})`, '');
    out.push('| настройка | значение | источник | что значит |', '|---|---|---|---|');
    for (const r of items) out.push(`| ${cell(r.key)} | ${cell(r.value)} | ${cell(r.source)} | ${cell(r.description)} |`);
    out.push('');
  }
  return out.join('\n').trimEnd();
}
