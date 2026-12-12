/**
 * k2089: пул кодеров сессии - ОДИН файл, который читают guard и spawn-guard.
 *
 * Формат tmp/coder-pool.json:
 *   { "size": 2, "members": ["coder-a", "coder-b"], "approvedBy": "владелец", "date": "2026-12-12" }
 *
 * Владелец ещё отвечает на вопросы (сколько кодеров, входит ли ревьюер, worktree),
 * поэтому безопасный дефолт - 2 кодера без объявленного состава: правила работают,
 * а файл переопределяет их позже без правки кода.
 */
export const POOL_FILE = 'tmp/coder-pool.json';
export const DEFAULT_POOL = { size: 2, members: [], reviewer: 1, approvedBy: '', date: '', worktreePolicy: '' };
/** Лимит платформы: не больше 3 сабагентов-кодеров одновременно; ревьюер - отдельно. */
export const MAX_POOL = 3;

/** Разбор файла пула: null/пусто -> дефолт 2 и «не объявлен»; кривой JSON - тоже дефолт с причиной. */
export function parsePool(text) {
  if (text == null || !String(text).trim()) return { pool: { ...DEFAULT_POOL }, declared: false, problems: [] };
  let raw;
  try {
    raw = JSON.parse(String(text));
  } catch (e) {
    return { pool: { ...DEFAULT_POOL }, declared: false, problems: ['пул не разобран: ' + e.message] };
  }
  const problems = [];
  const size = Number(raw?.size);
  if (!Number.isInteger(size) || size < 1) problems.push('size: нужно целое >= 1');
  else if (size > MAX_POOL) problems.push('size ' + size + ': больше лимита платформы ' + MAX_POOL);
  const members = Array.isArray(raw?.members) ? raw.members.filter((m) => typeof m === 'string' && m.trim()) : [];
  if (!members.length) problems.push('members: объяви весь состав при запуске первого кодера');
  if (!raw?.approvedBy) problems.push('approvedBy: кто согласовал пул');
  if (!raw?.date) problems.push('date: когда согласован');
  const reviewer = Number(raw?.reviewer ?? 1);
  if (!Number.isInteger(reviewer) || reviewer < 0) problems.push('reviewer: нужно целое >= 0');
  // Владелец 12.12.2026: worktree ВСЕМ кодерам, не только конфликтующим.
  if (!raw?.worktreePolicy) problems.push('worktreePolicy: all-coders (владелец 12.12.2026)');
  // Уточнение владельца 12.12.2026: состав пула можно менять посреди сессии ТОЛЬКО с его
  // разрешения; факт разрешения - отметка approvedBy + date в файле пула.
  const msc = raw?.midSessionChange;
  if (msc && msc.allowed === true && (!raw?.approvedBy || !raw?.date)) {
    problems.push('midSessionChange: смена пула посреди сессии без отметки согласования (approvedBy + date)');
  }
  if (msc && msc.requiresApproval && msc.requiresApproval !== 'owner') {
    problems.push('midSessionChange: requiresApproval может быть только owner (сейчас ' + msc.requiresApproval + ')');
  }
  return {
    pool: {
      size: Number.isInteger(size) && size >= 1 ? Math.min(size, MAX_POOL) : DEFAULT_POOL.size,
      members,
      reviewer: Number.isInteger(reviewer) && reviewer >= 0 ? reviewer : 1,
      approvedBy: String(raw?.approvedBy ?? ''),
      date: String(raw?.date ?? ''),
      worktreePolicy: String(raw?.worktreePolicy ?? ''),
      midSessionChange: msc ?? null,
    },
    declared: true,
    problems,
  };
}

/** Обоснование простоя в последнем ретро: «простой обоснован до <ISO>[: причина]». */
export function shortfallJustification(retroText = '', now = new Date()) {
  const text = String(retroText);
  const lastEntry = text.slice(Math.max(0, text.lastIndexOf('## Итерация')));
  const matches = [...lastEntry.matchAll(/простой обоснован до ([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z)[:\s]*([^\n]*)/gi)];
  const last = matches.length ? matches[matches.length - 1] : null;
  return { justified: Boolean(last && new Date(last[1]) > now), reason: last ? String(last[2]).trim() : '' };
}

/** Не хватает кодеров до пула? Обоснование из ретро снимает замечание. */
export function poolShortfall({ pool = DEFAULT_POOL, activeCoders = 0, retroText = '', now = new Date() } = {}) {
  const { justified, reason } = shortfallJustification(retroText, now);
  return { short: activeCoders < pool.size, justified, reason, activeCoders, size: pool.size };
}

/** Строка для отчёта: объявлен пул или работает дефолт. */
export function poolLine({ pool = DEFAULT_POOL, declared = false } = {}) {
  const who = pool.members.length ? pool.members.join(', ') : 'состав не объявлен';
  const rev = pool.reviewer ? ' + ревьюер ' + pool.reviewer : '';
  const wt = pool.worktreePolicy ? ' · worktree: ' + pool.worktreePolicy : '';
  const mid = pool.midSessionChange?.allowed ? ' · смена состава: ' + (pool.midSessionChange.requiresApproval || 'owner') : '';
  return 'пул ' + pool.size + (declared ? ' (' + who + ')' + rev + wt + mid : ' по умолчанию (не объявлен: ' + POOL_FILE + ')');
}
