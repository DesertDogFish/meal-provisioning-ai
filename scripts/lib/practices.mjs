/**
 * process-14.12: циклический файл практик docs/practices.md.
 * Активные записи — сверху вниз по подтверждённой полезности; бюджет по числу записей.
 * Кандидаты дописывает кодер в конце работы; поднимает наверх и вытесняет лишнее снизу
 * один писатель на интеграции (оркестратор/ревьюер) — сам кодер файл не переставляет.
 */
export const PRACTICES_MAX_ACTIVE = 60;
export const PRACTICES_MAX_KB = 18;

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
  // Кандидаты могли быть единственными записями — вставляем после заголовка секции активных.
  const insertAt = activeHeader >= 0 ? activeHeader : lines.findIndex((l) => /^##\s+Активные/i.test(l)) + 1;
  lines.splice(insertAt, 0, line);
  // Бюджет: лишние активные снизу (последние ENTRY до секции кандидатов) — в архив.
  const candHeader = lines.findIndex((l) => /^##\s+Кандидаты/i.test(l));
  const end = candHeader >= 0 ? candHeader : lines.length;
  const activeIdx = lines.map((l, i) => (i < end && ENTRY.test(l) ? i : -1)).filter((i) => i >= 0);
  const evicted = [];
  while (activeIdx.length > PRACTICES_MAX_ACTIVE) {
    const idx = activeIdx.pop();
    evicted.push(lines[idx]);
    lines.splice(idx, 1);
  }
  return { text: lines.join('\n'), promoted: line.trim(), evicted };
}
