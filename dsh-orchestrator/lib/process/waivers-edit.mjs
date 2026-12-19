/**
 * process-14.12: жизненный цикл вайверов tasks/waivers.jsonl — чистые операции над строками.
 *
 * Раньше единственным способом продлить/снять исключение была ручная правка JSONL:
 * 61 запись, 23 истекают в декабре — ошибка в одной строке ломает весь реестр
 * (guard валидирует схему, но пишет уже поздно). Здесь один писатель:
 * CLI scripts/waivers.mjs вызывает эти функции, файл пишется атомарно.
 */
export const WAIVER_FIELDS = ['rule', 'id', 'reason', 'owner', 'until'];

export const waiverKey = (rule, id) => String(rule) + ':' + String(id);

/** Разбор файла: валидные записи и битые строки (с номерами) — не теряем молча. */
export function parseWaivers(text) {
  const records = [];
  const invalid = [];
  const lines = String(text ?? '').split(/\r?\n/);
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    try {
      const r = JSON.parse(line);
      if (!r || typeof r !== 'object') throw new Error('не объект');
      records.push(r);
    } catch {
      invalid.push({ line: i + 1, text: line.slice(0, 80) });
    }
  });
  return { records, invalid };
}

/** Ошибки схемы записи. until — ISO-дата YYYY-MM-DD (guard сравнивает её со сегодняшней). */
export function validateWaiver(rec, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const errors = [];
  for (const f of WAIVER_FIELDS) {
    if (!rec || !String(rec[f] ?? '').trim()) errors.push(`нужно поле ${f}`);
  }
  const until = String(rec?.until ?? '').trim();
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) errors.push('until: дата в формате YYYY-MM-DD');
  else if (until && Number.isNaN(Date.parse(until))) errors.push('until: невалидная дата');
  else if (until && until < today) errors.push(`until ${until} уже в прошлом — продли или почини нарушение, а не заводи просрочку`);
  return errors;
}

/** Сериализация: одна минифицированная строка на запись, без хвостовых пустых строк. */
export function serializeWaivers(records) {
  const body = (records ?? []).map((r) => JSON.stringify({
    rule: r.rule, id: r.id, reason: r.reason, owner: r.owner, until: r.until,
  })).join('\n');
  return (body ? body + '\n' : '');
}

/** Добавить исключение; существующий ключ rule:id — ошибка (продление идёт через renew). */
export function addWaiver(records, rec) {
  const key = waiverKey(rec.rule, rec.id);
  if ((records ?? []).some((r) => waiverKey(r.rule, r.id) === key)) {
    return { ok: false, error: `${key} уже есть — используй renew`, records };
  }
  return { ok: true, action: 'add', records: [...(records ?? []), rec] };
}

/**
 * Продлить существующее исключение: меняются until (обязательно), reason/owner (опционально).
 * Новый until обязан быть позже старого — продление не может сокращать срок молча.
 */
export function renewWaiver(records, key, { until, reason, owner } = {}) {
  const list = [...(records ?? [])];
  const idx = list.findIndex((r) => waiverKey(r.rule, r.id) === key);
  if (idx < 0) return { ok: false, error: `${key} нет в реестре — используй add`, records };
  const next = { ...list[idx] };
  if (until) next.until = String(until);
  else return { ok: false, error: 'нужно --until YYYY-MM-DD', records };
  if (reason) next.reason = String(reason);
  if (owner) next.owner = String(owner);
  if (String(next.until) < String(list[idx].until ?? '')) {
    return { ok: false, error: `until ${next.until} раньше текущего ${list[idx].until} — продление не сокращает срок`, records };
  }
  list[idx] = next;
  return { ok: true, action: 'renew', records: list, entry: next };
}

/** Снять исключение: нарушение снова блокирует (правильное действие — когда проблема починена). */
export function resolveWaiver(records, key) {
  const list = [...(records ?? [])];
  const idx = list.findIndex((r) => waiverKey(r.rule, r.id) === key);
  if (idx < 0) return { ok: false, error: `${key} нет в реестре`, records };
  const [removed] = list.splice(idx, 1);
  return { ok: true, action: 'resolve', records: list, entry: removed };
}

/** Список с состоянием по сроку: expired (до сегодня), expiring (в ближайшие N дней), active. */
export function waiverStatus(records, { today = new Date().toISOString().slice(0, 10), days = 14 } = {}) {
  const limit = new Date(Date.parse(today) + days * 86400000).toISOString().slice(0, 10);
  return (records ?? []).map((r) => {
    const until = String(r.until ?? '');
    const status = !until ? 'no-date' : until < today ? 'expired' : until <= limit ? 'expiring' : 'active';
    return { ...r, status, daysLeft: until ? Math.round((Date.parse(until) - Date.parse(today)) / 86400000) : null };
  });
}
