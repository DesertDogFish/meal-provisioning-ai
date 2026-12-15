/**
 * Реестр теорий «на проверку» из отчётов агентов: один владелец формата.
 *
 * Блок отчёта задаёт инжект брифа (renderTheoryTemplate), CLI scripts/theories.mjs
 * разбирает его и дописывает запись в tasks/theories.jsonl, дашборд читает тот же
 * журнал и показывает очередь. Здесь только чистые функции: файл и argv - в CLI.
 */

export const THEORY_REGISTRY = 'tasks/theories.jsonl';

/** Статусы ретро-шага: теория не живёт вечно - её проверяют и выносят вердикт. */
export const THEORY_STATUS_PENDING = 'ждёт проверки';
export const THEORY_STATUS_CHECKING = 'проверяется';
export const THEORY_STATUS_CONFIRMED = 'подтверждена';
export const THEORY_STATUS_REFUTED = 'опровергнута';
export const THEORY_STATUSES = [
  THEORY_STATUS_PENDING, THEORY_STATUS_CHECKING, THEORY_STATUS_CONFIRMED, THEORY_STATUS_REFUTED,
];

/** Три пути подтверждённой теории: ровно один на теорию. */
export const THEORY_PATHS = { card: 'карточка', inject: 'инжект', practices: 'практики' };
export const THEORY_PATH_IDS = Object.keys(THEORY_PATHS);

/** Стандартный блок отчёта: ровно 4 поля, которые можно проверить. */
export function renderTheoryTemplate() {
  return [
    '### Теория для проверки',
    '- наблюдал: <факт с числами: сколько, где, при каких условиях>',
    '- объясняет: <механизм: почему это происходит>',
    '- как проверить: <предсказание> · мерить: <команда/метрика/порог>',
    '- если подтвердится: <что изменится в процессе или коде>',
    'Если теории нет: `- наблюдал: нет` и `- объясняет: почему проверять нечего`.',
  ].join('\n');
}

const LABELS = [
  ['observed', 'наблюдал'],
  ['mechanism', 'объясняет'],
  ['prediction', 'как проверить'],
  ['impact', 'если подтвердится'],
];

const LABEL_TO_KEY = new Map(LABELS.map(([key, label]) => [label, key]));

/** Строка поля блока: `- **наблюдал:** текст` (markdown-обвязка не мешает). */
function matchField(line) {
  const m = String(line).match(/^\s*(?:[-*+]\s*)?(?:\*\*)?([^:*]+?)(?:\*\*)?\s*:\s*(.*)$/);
  if (!m) return null;
  const label = m[1].trim().toLowerCase().replace(/[.,;]+$/, '');
  const key = LABEL_TO_KEY.get(label);
  return key ? { key, value: m[2].trim() } : null;
}

/** «как проверить» несёт предсказание и меру: `<предсказание> · мерить: <чем>`. */
function splitCheck(value) {
  const text = String(value ?? '').trim();
  const m = text.match(/^(.*?)(?:\s*[·;]\s*|\s+)мерить\s*:\s*(.+)$/i);
  return m ? { prediction: m[1].trim(), measure: m[2].trim() } : { prediction: text, measure: '' };
}

const isEmptyObserved = (value) => /^(нет|нет теории|не было|отсутствует)(\s|$|[.,;:—-])/i.test(String(value ?? '').trim());

/**
 * Разбор блока «Теория для проверки» из отчёта.
 * Возвращает { found, empty, theory, reason, errors }: пустой блок (наблюдал: нет) -
 * валидный ответ отчёта, но в реестр не идёт; ошибки - что дописать.
 */
export function parseTheoryBlock(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const start = lines.findIndex((l) => /Теория для проверки/i.test(l));
  if (start < 0) return { found: false, empty: false, theory: null, errors: ['нет блока «Теория для проверки»'] };

  const fields = {};
  let current = null;
  for (const line of lines.slice(start + 1)) {
    if (/^\s*#{1,6}\s+/.test(line) || /^\s*---\s*$/.test(line)) break;
    const hit = matchField(line);
    if (hit) {
      current = hit.key;
      fields[current] = hit.value;
      continue;
    }
    if (!line.trim()) continue;
    // Новый пункт списка после полей - блок кончился: хвост отчёта не приклеиваем.
    if (/^\s*[-*+]\s+/.test(line)) break;
    if (current) fields[current] = (fields[current] + ' ' + line.trim()).trim();
  }

  if (isEmptyObserved(fields.observed)) {
    const rest = String(fields.observed ?? '').replace(/^(?:нет(?: теории)?|не было|отсутствует)\s*[.:;,!—-]?\s*/i, '').trim();
    return { found: true, empty: true, theory: null, reason: (fields.mechanism || fields.impact || rest || '').trim(), errors: [] };
  }

  const check = splitCheck(fields.prediction);
  const theory = {
    observed: fields.observed ?? '',
    mechanism: fields.mechanism ?? '',
    prediction: check.prediction,
    measure: check.measure,
    impact: fields.impact ?? '',
  };
  const errors = [];
  if (!theory.observed) errors.push('нет поля «наблюдал» (факт с числами)');
  if (!theory.mechanism) errors.push('нет поля «объясняет» (механизм)');
  if (!theory.prediction) errors.push('нет поля «как проверить» (предсказание)');
  if (theory.prediction && !theory.measure) errors.push('в «как проверить» нет «· мерить: <чем мерить>»');
  if (!theory.impact) errors.push('нет поля «если подтвердится» (что изменится)');
  return { found: true, empty: false, theory, errors };
}

/** Записи JSONL: битая строка пропускается, а не рушит очередь. */
export function parseTheoryLog(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter(Boolean);
}

const statusOf = (record) => THEORY_STATUSES
  .find((s) => String(record?.status ?? '').toLowerCase().startsWith(s.toLowerCase())) ?? String(record?.status ?? '');

export const theoryStatus = statusOf;
export const isPendingTheory = (record) => statusOf(record) === THEORY_STATUS_PENDING;
/** Открытая теория: ждёт проверки или уже проверяется - это очередь дашборда. */
export const isOpenTheory = (record) => [THEORY_STATUS_PENDING, THEORY_STATUS_CHECKING].includes(statusOf(record));
export const isConfirmedTheory = (record) => statusOf(record) === THEORY_STATUS_CONFIRMED;
export const isRefutedTheory = (record) => statusOf(record) === THEORY_STATUS_REFUTED;

/** Путь теории: id (card/inject/practices) или null; принимает и русскую подпись. */
export const pathIdOf = (value) => {
  const v = String(value ?? '').trim().toLowerCase();
  if (!v) return null;
  return THEORY_PATH_IDS.find((id) => id === v || THEORY_PATHS[id] === v) ?? null;
};
export const theoryPath = (record) => pathIdOf(record?.path);
export const pathLabel = (id) => THEORY_PATHS[pathIdOf(id)] ?? null;

/** Реестр - журнал: истина о теории - её последняя строка, а не первая. */
export function latestTheories(records = []) {
  const byId = new Map();
  for (const r of records) {
    if (!r?.id) continue;
    byId.set(r.id, r);
  }
  return [...byId.values()];
}

export function nextTheoryId(records = []) {
  let max = 0;
  for (const r of records) {
    const m = String(r?.id ?? '').match(/^T-(\d+)$/i);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return 'T-' + String(max + 1).padStart(4, '0');
}

const keyOf = (t) => [t.card, t.agent, t.observed, t.mechanism, t.prediction]
  .map((v) => String(v ?? '').trim().replace(/\s+/g, ' '))
  .join('\n');

/**
 * Разобрать отчёт и решить, что дописать в реестр.
 * Возвращает { written, entry?, line?, reason?, empty?, errors? } - без исключений,
 * чтобы CLI и тесты видели один и тот же вердикт.
 */
export function addTheory({ registryText = '', card, agent, reportText, at = new Date().toISOString() }) {
  const errors = [];
  if (!card) errors.push('нужно --card <id>');
  if (!agent) errors.push('нужно --agent <имя>');
  if (errors.length) return { written: false, errors };

  const parsed = parseTheoryBlock(reportText);
  if (parsed.errors.length) return { written: false, errors: parsed.errors };
  if (parsed.empty) return { written: false, empty: true, reason: parsed.reason || 'теории нет' };

  const records = parseTheoryLog(registryText);
  const key = keyOf({ card, agent, ...parsed.theory });
  const duplicate = latestTheories(records).find((r) => isPendingTheory(r) && keyOf(r) === key);
  if (duplicate) return { written: false, reason: 'уже в реестре', entry: duplicate };

  const entry = {
    id: nextTheoryId(records),
    at,
    card,
    agent,
    status: THEORY_STATUS_PENDING,
    ...parsed.theory,
  };
  return { written: true, entry, line: JSON.stringify(entry) };
}

const shortText = (value, max) => {
  const s = String(value ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
};

/**
 * Проверка теории: статус проверяется / подтверждена / опровергнута.
 * Вердикт (подтверждена | опровергнута) требует чисел замера; вынесенный вердикт не переигрывается.
 * Возвращает { ok, entry?, line?, errors? } - без исключений.
 */
export function checkTheory({ registryText = '', id, status, evidence = '', at = new Date().toISOString() } = {}) {
  const errors = [];
  const latest = latestTheories(parseTheoryLog(registryText)).find((r) => r.id === id);
  const want = statusOf({ status });
  if (!id) errors.push('нужно --id <T-…>');
  else if (!latest) errors.push('теории ' + id + ' нет в реестре');
  if (![THEORY_STATUS_CHECKING, THEORY_STATUS_CONFIRMED, THEORY_STATUS_REFUTED].includes(want)) {
    errors.push('статус проверки: проверяется | подтверждена | опровергнута');
  }
  if (latest && [THEORY_STATUS_CONFIRMED, THEORY_STATUS_REFUTED].includes(statusOf(latest))) {
    errors.push('вердикт уже вынесен: ' + latest.status);
  }
  if (latest && [THEORY_STATUS_CONFIRMED, THEORY_STATUS_REFUTED].includes(want) && !String(evidence).trim()) {
    errors.push('вердикт требует --evidence с числами замера');
  }
  if (latest && theoryPath(latest) && want === THEORY_STATUS_REFUTED) {
    errors.push('у теории уже есть путь «' + pathLabel(theoryPath(latest)) + '» — опровержение не отменяет путь молча');
  }
  if (errors.length) return { ok: false, errors };
  const entry = { ...latest, status: want, evidence: String(evidence).trim(), checkedAt: at };
  return { ok: true, entry, line: JSON.stringify(entry) };
}

/**
 * Назначить ровно один путь подтверждённой теории.
 * card требует номер уже заведённой карточки; inject - промпт-строку и причину;
 * practices - тег практики. Повтор того же пути идемпотентен, второй другой путь - ошибка.
 */
export function routeTheory({
  registryText = '', id, path, reason = '', card = '', injectLine = '', tag = 'process',
  inject = null, practiceLine = null, at = new Date().toISOString(),
} = {}) {
  const errors = [];
  const latest = latestTheories(parseTheoryLog(registryText)).find((r) => r.id === id);
  const pathId = pathIdOf(path);
  if (!id) errors.push('нужно --id <T-…>');
  else if (!latest) errors.push('теории ' + id + ' нет в реестре');
  if (!pathId) errors.push('путь: card | inject | practices (карточка | инжект | практики)');
  if (latest && !isConfirmedTheory(latest)) errors.push('путь даётся только подтверждённой теории (сейчас: ' + latest.status + ')');
  if (latest && pathId && theoryPath(latest)) {
    if (theoryPath(latest) === pathId) return { ok: true, already: true, entry: latest };
    errors.push('у теории уже есть путь «' + pathLabel(theoryPath(latest)) + '» — ровно один путь, второй не назначается');
  }
  if (pathId === 'inject' && !String(injectLine).trim()) errors.push('для пути «инжект» нужна --line "<промпт-строка>"');
  if (pathId === 'inject' && !String(reason).trim()) errors.push('для пути «инжект» нужна причина --reason');
  if (pathId === 'card' && !/^k\d+$/i.test(String(card))) errors.push('для пути «карточка» нужен --card k#### (сначала завести карточку)');
  if (pathId === 'practices' && !/^[a-z-]+$/.test(String(tag))) errors.push('тег практики: латиница и дефис (process, backend, frontend, tests, debug)');
  if (errors.length) return { ok: false, errors };
  const entry = { ...latest, path: pathId, pathReason: String(reason).trim(), pathAt: at };
  if (pathId === 'card') entry.pathCard = card;
  if (pathId === 'inject') entry.inject = inject ?? { line: String(injectLine).trim() };
  if (pathId === 'practices') entry.practice = { tag: String(tag), line: practiceLine };
  return { ok: true, entry, line: JSON.stringify(entry) };
}

const countInjectBlocks = (text) => String(text ?? '').split(/\r?\n/).filter((l) => /^\[[a-zа-я-]+\]/.test(l)).length;

/**
 * План пути «инжект»: строка становится блоком инжект-ротации, а бюджет растёт на этот блок.
 * Рост оформлен явно: новая цена + waiver с причиной (guard-храповик не пропустит молча).
 * Идемпотентно: тот же блок второй раз не добавляется и бюджет не удваивается.
 */
export function planInjectRoute({
  injectText = '', budget = {}, theory = {}, line = '', reason = '',
  owner = '', until = '', today = new Date().toISOString().slice(0, 10),
} = {}) {
  const errors = [];
  const id = String(theory?.id ?? '');
  if (!id) errors.push('нужна теория с id');
  if (!String(line).trim()) errors.push('нужна промпт-строка');
  if (!String(reason).trim()) errors.push('нужна причина');
  if (!String(owner).trim()) errors.push('нужен --owner (кто поднял бюджет)');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(until)) || String(until) < today) {
    errors.push('нужен --until YYYY-MM-DD (не в прошлом)');
  }
  if (errors.length) return { ok: false, errors };
  const block = '[теория] **' + id + ' · ' + shortText(theory?.observed, 60) + '**: ' + String(line).trim();
  const already = String(injectText).includes('[теория] **' + id + ' ·');
  const from = Number.isFinite(Number(budget?.injectBlocks)) ? Number(budget.injectBlocks) : countInjectBlocks(injectText);
  const to = already ? from : from + 1;
  const nextText = already
    ? String(injectText)
    : String(injectText).replace(/\s*$/, '') + '\n\n' + block + '\n';
  const waiver = already ? null : {
    rule: 'process-budget', id: 'injectBlocks',
    reason: 'теория ' + id + ' → инжект: ' + String(reason).trim(),
    owner: String(owner).trim(), until: String(until),
  };
  return {
    ok: true, already, block, injectText: nextText,
    budget: already ? budget : { ...budget, injectBlocks: to }, from, to, waiver,
  };
}

/** План пути «практики»: строка-кандидат в docs/practices.md (поднимает писатель на интеграции). */
export function planPracticesRoute({
  practicesText = '', theory = {}, tag = 'process', reason = '',
  date = new Date().toISOString().slice(0, 10),
} = {}) {
  const id = String(theory?.id ?? '');
  const errors = [];
  if (!id) errors.push('нужна теория с id');
  if (!/^[a-z-]+$/.test(String(tag))) errors.push('тег практики: латиница и дефис');
  const lines = String(practicesText ?? '').split(/\r?\n/);
  const header = lines.findIndex((l) => /^##\s+Кандидаты/i.test(l));
  if (header < 0) errors.push('в docs/practices.md нет секции «Кандидаты»');
  if (errors.length) return { ok: false, errors };
  const line = '- [' + tag + '] Теория ' + id + ': ' + shortText(theory?.impact || theory?.observed, 120)
    + (String(reason).trim() ? ' — ' + String(reason).trim() : '') + ' · ' + date;
  if (lines.some((l) => l.includes('Теория ' + id + ':'))) return { ok: true, already: true, line, practicesText };
  let insertAt = header + 1;
  for (let i = header + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) break;
    if (/^- \[/.test(lines[i]) || /^<!--/.test(lines[i])) insertAt = i + 1;
  }
  lines.splice(insertAt, 0, line);
  return { ok: true, already: false, line, practicesText: lines.join('\n') };
}

/** Черновик карточки для пути «карточка»; у опровергнутой карточки нет. */
export function theoryCardDraft(record) {
  if (!isConfirmedTheory(record) || theoryPath(record) !== 'card') return null;
  return {
    title: 'Теория ' + record.id + ': ' + shortText(record.observed, 60),
    note: [
      'Теория ' + record.id + ' (карточка ' + (record.card ?? '?') + ', агент ' + (record.agent ?? '?') + ') подтверждена: ' + (record.evidence ?? ''),
      '- наблюдал: ' + (record.observed ?? ''),
      '- объясняет: ' + (record.mechanism ?? ''),
      '- как проверить: ' + (record.prediction ?? '') + ' · мерить: ' + (record.measure ?? ''),
      '- если подтвердится: ' + (record.impact ?? ''),
    ].join('\n'),
  };
}

/** Гейт: подтверждённая теория не может остаться без пути; путь не живёт без вердикта. */
export function theoryGateProblems(records = []) {
  const out = [];
  for (const r of latestTheories(records)) {
    const path = theoryPath(r);
    if (isConfirmedTheory(r) && !path) {
      out.push(r.id + ': подтверждена без пути — выбери card | inject | practices');
    }
    if (path && !isConfirmedTheory(r)) {
      out.push(r.id + ': путь «' + pathLabel(path) + '» у неподтверждённой (' + r.status + ')');
    }
    if (path === 'card' && !/^k\d+$/i.test(String(r.pathCard ?? ''))) {
      out.push(r.id + ': путь «карточка» без номера карточки');
    }
  }
  return out;
}

/** Очередь и счётчики для дашборда: статусы, пути, подтверждённые без пути. */
export function summarizeTheories(records = [], { now = new Date() } = {}) {
  const theories = latestTheories(records);
  const pending = theories
    .filter(isOpenTheory)
    .map((r) => ({ ...r, atMs: Date.parse(r.at) }))
    .sort((a, b) => (Number.isFinite(a.atMs) ? a.atMs : Infinity) - (Number.isFinite(b.atMs) ? b.atMs : Infinity));
  const counts = new Map();
  for (const r of pending) {
    const agent = String(r.agent ?? '?');
    counts.set(agent, (counts.get(agent) ?? 0) + 1);
  }
  const byAgent = [...counts.entries()]
    .map(([agent, count]) => ({ agent, count }))
    .sort((a, b) => b.count - a.count || a.agent.localeCompare(b.agent));
  const oldest = pending[0] ?? null;
  const ageMin = oldest && Number.isFinite(oldest.atMs)
    ? Math.max(0, Math.round((new Date(now).getTime() - oldest.atMs) / 60000))
    : null;
  const byStatus = Object.fromEntries(THEORY_STATUSES.map((s) => [s, theories.filter((r) => statusOf(r) === s).length]));
  const byPath = Object.fromEntries(THEORY_PATH_IDS.map((p) => [p, theories.filter((r) => theoryPath(r) === p).length]));
  return {
    total: records.length,
    theories: theories.length,
    count: pending.length,
    pending,
    byAgent,
    oldest: oldest ? { ...oldest, ageMin } : null,
    byStatus,
    byPath,
    confirmed: theories.filter(isConfirmedTheory),
    refuted: theories.filter(isRefutedTheory),
    routed: theories.filter((r) => theoryPath(r)),
    unrouted: theories.filter((r) => isConfirmedTheory(r) && !theoryPath(r)),
  };
}
