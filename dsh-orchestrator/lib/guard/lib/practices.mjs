/**
 * process-14.12: циклический файл практик docs/practices.md.
 * Активные записи — сверху вниз по подтверждённой полезности; бюджет по числу записей и объёму.
 * Кандидаты дописывает кодер в конце работы; поднимает наверх и вытесняет лишнее снизу
 * один писатель на интеграции (оркестратор/ревьюер) — сам кодер файл не переставляет.
 */
export const PRACTICES_MAX_ACTIVE = 60;
// Бюджет объёма: 60 активных записей × ~300 Б ≈ 18 КБ (18432 Б) - запись это одна строка
// с тегом, практикой и доказательством; короче ~300 Б без потери смысла не выходит.
// Ограничения дополняют друг друга: 60 коротких записей влезают, 60 длинных - нет.
export const PRACTICES_MAX_KB = 18;
const PRACTICES_MAX_BYTES = PRACTICES_MAX_KB * 1024;

const ENTRY = /^- \[([a-z-]+)\]\s+(.+)$/;

/** Разбор файла практик: { active: [{tag,text}], candidates: [{tag,text}] }. */
export function parsePractices(text) {
  const active = [];
  const candidates = [];
  let section = 'active';
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    if (/^##\s+Кандидаты/i.test(raw)) { section = 'candidates'; continue; }
    if (/^##\s+/.test(raw)) { section = 'active'; continue; }
    const m = raw.match(ENTRY);
    if (!m) continue;
    (section === 'candidates' ? candidates : active).push({ tag: m[1], text: m[2].trim() });
  }
  return { active, candidates };
}

/** Выборка для брифа: сначала совпавшие теги, затем самые свежие сверху; лимит — сверху вниз. */
export function selectPractices(entries, tags = [], limit = 10) {
  const wanted = new Set(tags);
  const matched = (entries ?? []).filter((e) => wanted.has(e.tag));
  const rest = (entries ?? []).filter((e) => !wanted.has(e.tag));
  return [...matched, ...rest].slice(0, limit);
}

/** Проблемы бюджета практик: записей и размер файла. */
export function practicesBudgetProblems({ parsed = null, bytes = 0 } = {}) {
  const problems = [];
  const n = parsed?.active?.length ?? 0;
  if (n > PRACTICES_MAX_ACTIVE) problems.push(`активных практик ${n} > бюджета ${PRACTICES_MAX_ACTIVE} — вытесни нижние (node scripts/practices.mjs promote …)`);
  const kb = Math.round((bytes / 1024) * 10) / 10;
  if (kb > PRACTICES_MAX_KB) problems.push(`docs/practices.md ${kb} КБ > бюджета ${PRACTICES_MAX_KB} КБ`);
  return problems;
}

/** Байты файла практик как он ляжет на диск: CLI дописывает финальный перевод строки. */
function practicesBytes(text) {
  const s = String(text ?? '');
  return Buffer.byteLength(s.endsWith('\n') ? s : s + '\n', 'utf8');
}

/**
 * Вытеснить нижние активные записи (наименее полезные - в конце файла), пока активные
 * не влезут в бюджет по числу и по объёму. keep - сколько верхних записей не вытеснять
 * никогда (только что поднятые кандидаты: вытеснить их значит потерять смысл promote).
 * Мутирует lines; вытесненные идут снизу вверх.
 */
function evictToBudget(lines, activeEnd, keep = 0) {
  const activeIdx = lines.map((l, i) => (i < activeEnd && ENTRY.test(l) ? i : -1)).filter((i) => i >= 0);
  const evicted = [];
  let bytes = practicesBytes(lines.join('\n'));
  while (activeIdx.length > keep && (activeIdx.length > PRACTICES_MAX_ACTIVE || bytes > PRACTICES_MAX_BYTES)) {
    const idx = activeIdx.pop();
    evicted.push(lines[idx]);
    lines.splice(idx, 1);
    bytes = practicesBytes(lines.join('\n'));
  }
  return { evicted, bytes };
}

/**
 * Отчёт при нехватке места: исключение с числами (сколько занимают поднятые записи,
 * сколько под них свободно). Молча писать файл сверх бюджета нельзя - guard покраснеет,
 * а причина потеряется.
 */
function assertBudgetFits(promoted, bytes) {
  if (bytes <= PRACTICES_MAX_BYTES) return;
  const candidateBytes = promoted.reduce((sum, l) => sum + Buffer.byteLength(l, 'utf8') + 1, 0);
  const overBytes = bytes - PRACTICES_MAX_BYTES;
  const freeBytes = Math.max(0, candidateBytes - overBytes);
  throw new Error(
    `практики: поднятые записи не влезают в бюджет: кандидатов ${promoted.length} на ${candidateBytes} Б, ` +
    `свободно ${freeBytes} Б (бюджет ${PRACTICES_MAX_BYTES} Б, не хватает ${overBytes} Б) - ` +
    'сократи формулировки или подними PRACTICES_MAX_KB с записанной причиной',
  );
}

/**
 * Поднять кандидата наверх активных; лишние снизу вытеснить в архивный список (возвращается).
 * Чистая функция над текстом файла: { text, promoted, evicted }.
 */
export function promoteCandidate(text, needle) {
  const lines = String(text ?? '').split(/\r?\n/);
  const candIdx = lines.findIndex((l) => /^##\s+Кандидаты/i.test(l));
  const matchIdx = lines.findIndex((l, i) => i > candIdx && candIdx >= 0 && ENTRY.test(l) && l.includes(needle));
  if (matchIdx < 0) return { text: String(text ?? ''), promoted: null, evicted: [] };
  const [line] = lines.splice(matchIdx, 1);
  const activeHeader = lines.findIndex((l) => ENTRY.test(l));
  const insertAt = activeHeader >= 0 ? activeHeader : lines.findIndex((l) => /^##\s+Активные/i.test(l)) + 1;
  lines.splice(insertAt, 0, line);
  const candHeader = lines.findIndex((l) => /^##\s+Кандидаты/i.test(l));
  const { evicted, bytes } = evictToBudget(lines, candHeader >= 0 ? candHeader : lines.length, 1);
  assertBudgetFits([line], bytes);
  return { text: lines.join('\n'), promoted: line.trim(), evicted };
}

/**
 * Поднять всех кандидатов в активные (порядок сохраняется), лишние снизу - в вытесненные:
 * сначала по числу записей, затем по объёму файла, пока он не влезет в PRACTICES_MAX_KB.
 * Не влезло совсем - исключение с числами (кандидатов N байт, свободно M).
 * Нужна интеграции: после мержа кандидатов в файле оставаться не должно.
 */
export function promoteAllCandidates(text) {
  const source = String(text ?? '');
  const lines = source.split(/\r?\n/);
  const candHeader = lines.findIndex((l) => /^##\s+Кандидаты/i.test(l));
  if (candHeader < 0) return { text: source, promoted: [], evicted: [] };
  let candEnd = lines.length;
  for (let i = candHeader + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) { candEnd = i; break; }
  }
  const promoted = [];
  const kept = [];
  for (let i = 0; i < lines.length; i++) {
    if (i > candHeader && i < candEnd && ENTRY.test(lines[i])) promoted.push(lines[i]);
    else kept.push(lines[i]);
  }
  if (!promoted.length) return { text: source, promoted: [], evicted: [] };
  const firstActive = kept.findIndex((l) => ENTRY.test(l));
  const activeHeader = kept.findIndex((l) => /^##\s+Активные/i.test(l));
  const insertAt = firstActive >= 0 ? firstActive : activeHeader + 1;
  kept.splice(insertAt, 0, ...promoted);
  const end = kept.findIndex((l) => /^##\s+Кандидаты/i.test(l));
  const { evicted, bytes } = evictToBudget(kept, end >= 0 ? end : kept.length, promoted.length);
  assertBudgetFits(promoted, bytes);
  return { text: kept.join('\n'), promoted: promoted.map((l) => l.trim()), evicted };
}

const CANDIDATE_DATE = /·\s*(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?\s*$/;

/** Карта «итерация → дата YYYY-MM-DD» из metrics-log «| дата | k#### |» и карты карточка→итерация. */
export function iterationDatesFromMetrics(metricsText, cardMap = new Map()) {
  const dates = new Map();
  for (const line of String(metricsText ?? '').split(/\r?\n/)) {
    const m = line.match(/^\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(k\d+)\s*\|/);
    if (!m) continue;
    const iteration = cardMap.get(m[2]);
    if (!Number.isFinite(iteration)) continue;
    const prev = dates.get(iteration);
    if (!prev || m[1] < prev) dates.set(iteration, m[1]);
  }
  return dates;
}

/** Итерация, из которой кандидат: по k-id (ретро-журнал), иначе по дате «· ДД.ММ.ГГГГ» (metrics-log). */
export function candidateIteration(text, { cardMap = new Map(), iterationDates = new Map() } = {}) {
  const card = (String(text ?? '').match(/\bk\d+\b/) || [])[0];
  if (card && cardMap.has(card)) return { iteration: cardMap.get(card), via: 'card' };
  const m = String(text ?? '').match(CANDIDATE_DATE);
  if (!m || !iterationDates.size) return null;
  const rows = [...iterationDates.entries()]
    .filter(([, d]) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[0] - b[0]));
  if (!rows.length) return null;
  const year = m[3] || rows[rows.length - 1][1].slice(0, 4);
  const iso = year + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0');
  let source = rows[0][0];
  for (const [iteration, date] of rows) if (date <= iso) source = iteration;
  return { iteration: source, via: 'date' };
}

/** Кандидаты старше окна: age = current - итерация кандидата; нарушение при age > window. */
export function candidateAgeProblems(parsed = { candidates: [] }, { current = 0, window = 1, cardMap = new Map(), iterationDates = new Map() } = {}) {
  const aged = [];
  const unknown = [];
  for (const c of parsed?.candidates ?? []) {
    const src = Number(current) > 0 ? candidateIteration(c.text, { cardMap, iterationDates }) : null;
    if (!src) { unknown.push(c); continue; }
    const age = current - src.iteration;
    if (age > window) aged.push({ ...c, age, iteration: src.iteration, via: src.via });
  }
  return { aged, unknown };
}
