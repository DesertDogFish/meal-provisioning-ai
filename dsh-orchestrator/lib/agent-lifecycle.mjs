/**
 * k4603: срок жизни агента (кодер/ревьюер) и пересоздание на спавне новой карточки.
 *
 * В DSH нет API «убить агента»: пересоздание - это НЕ переиспользовать старого, а спавнить
 * нового с новым именем, освободив lease; worktree переиспользуется (release → acquire → sync).
 * Возраст считается от ПЕРВОГО start-замера в tasks/metrics-raw.jsonl: журнал переживает
 * рестарты, в отличие от dispatch-файла. Нет start-записей - агент считается молодым.
 */

/** Дефолт жизни агента, если process-config.json → agents.maxSessionMinutes не задан. */
export const DEFAULT_MAX_SESSION_MINUTES = 60;

/** Порог из scripts/process-config.json → agents.maxSessionMinutes; 0/мусор - дефолт. */
export function maxSessionMinutes(config = {}) {
  const n = Number(config?.agents?.maxSessionMinutes);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_MAX_SESSION_MINUTES;
}

/**
 * Возраст агента в полных минутах от первого start-замера; null - стартов нет (молодой).
 * Будущий start (часы разъехались) даёт 0, а не отрицательное число.
 */
export function agentAgeMinutes({ agent, records = [], now = new Date() } = {}) {
  const name = String(agent ?? '');
  if (!name) return null;
  const starts = (records ?? [])
    .filter((r) => r && r.kind === 'start' && r.agent === name)
    .map((r) => Date.parse(String(r.ts ?? '')))
    .filter((t) => Number.isFinite(t));
  if (!starts.length) return null;
  const ms = new Date(now).getTime() - Math.min(...starts);
  return Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 60000) : 0;
}

/** Пора пересоздавать: граница включающая (ageMin >= maxMinutes); нет возраста/порога - нет. */
export function shouldRecreate({ ageMin = null, maxMinutes = DEFAULT_MAX_SESSION_MINUTES } = {}) {
  const age = Number(ageMin);
  const max = Number(maxMinutes);
  if (ageMin == null || !Number.isFinite(age) || !Number.isFinite(max) || max <= 0) return false;
  return age >= max;
}

/**
 * Следующее имя жизни: <base>-<n+1>, где n - больший из суффиксов агента и existingNames.
 * Оригинал без суффикса - первая жизнь (n=1), поэтому первое пересоздание даёт «-2».
 */
export function nextAgentName(agent, existingNames = []) {
  const name = String(agent ?? '');
  if (!name) return name;
  const tail = name.match(/-(\d+)$/);
  const base = tail ? name.slice(0, -tail[0].length) : name;
  let n = tail ? Number(tail[1]) : 1;
  for (const other of existingNames ?? []) {
    const o = String(other ?? '');
    if (!o.startsWith(base + '-')) continue;
    const rest = o.slice(base.length + 1);
    if (/^\d+$/.test(rest)) n = Math.max(n, Number(rest));
  }
  return base + '-' + (n + 1);
}
