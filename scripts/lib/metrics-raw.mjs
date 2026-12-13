/**
 * k2501: чтение журнала замеров tasks/metrics-raw.jsonl одной точкой.
 *
 * Привязка stage → start: этап принадлежит последнему start своего агента до этапа
 * (start → следующий start этого же агента). Так этапы не путаются между карточками
 * и между заходами одного агента. Раньше эта логика жила внутри metric.mjs, теперь
 * её использует и iteration-close (автосбор гейтов и модели), чтобы числа не расходились.
 */

/** Записи журнала: по строке JSON; битая строка пропускается, а не роняет разбор. */
export function parseRawRecords(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter(Boolean);
}

function startsByAgent(records) {
  const map = new Map();
  for (const r of records) {
    if (r.kind !== 'start' || !r.agent) continue;
    if (!map.has(r.agent)) map.set(r.agent, []);
    map.get(r.agent).push({ ts: Date.parse(r.ts), card: r.card });
  }
  for (const list of map.values()) list.sort((a, b) => a.ts - b.ts);
  return map;
}

/**
 * Stage-записи, привязанные к карточке: у записи есть агент, валидное время и секунды > 0,
 * а её владелец (последний start агента) - start этой карточки.
 */
export function stagesForCard(records, card) {
  const starts = startsByAgent(records ?? []);
  const out = [];
  for (const r of records ?? []) {
    if (r.kind !== 'stage' || !r.agent) continue;
    const ts = Date.parse(r.ts);
    const sec = Number(r.sec) || 0;
    if (!Number.isFinite(ts) || sec <= 0) continue;
    let owner = null;
    for (const s of starts.get(r.agent) || []) { if (s.ts <= ts) owner = s; else break; }
    if (!owner || owner.card !== card) continue;
    out.push(r);
  }
  return out;
}

/** Последний start карточки (в порядке журнала): модель, бриф, оценка. */
export function lastStartForCard(records, card) {
  let last = null;
  for (const r of records ?? []) if (r.kind === 'start' && r.card === card) last = r;
  return last;
}
