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

/**
 * Активные агенты на конец журнала: последний start без finish (в порядке журнала).
 * staleMin - тот же порог «замер без движения», что у guard: иначе дашборд считает занятым
 * слот, который гейт уже считает зависшим.
 */
/** Открытые start-записи (без finish) с исходными полями: модель, сложность, оценка. */
export function openStartRecords(records, { staleMin = null, now = Date.now() } = {}) {
  const started = new Map();
  const lastMove = new Map();
  for (const r of records ?? []) {
    if (r.agent && (r.kind === 'start' || r.kind === 'stage')) lastMove.set(r.agent, r.ts);
    if (r.kind === 'start' && r.agent) started.set(r.agent, r);
    if (r.kind === 'finish' && r.agent) {
      started.delete(r.agent);
      lastMove.delete(r.agent);
    }
  }
  const out = [];
  for (const [agent, r] of started) {
    const moved = Date.parse(lastMove.get(agent) || r.ts);
    const minutes = Number.isFinite(moved) ? Math.round((now - moved) / 60000) : 0;
    if (staleMin != null && minutes > staleMin) continue;
    out.push({ ...r, agent, minutes });
  }
  return out;
}

export function activeAgents(records, opts = {}) {
  return openStartRecords(records, opts).map((r) => ({ agent: r.agent, card: r.card, role: r.role || 'coder', minutes: r.minutes }));
}

/**
 * Минуты ревью по карточке из finish-записей роли reviewer.
 * work_min честнее total_min (без разгона), но при null берём total.
 * Нет замеров — null, а не 0: «ревью не было» и «ревью было, но не замерено» — разные факты.
 */
export function reviewerMinutesForCard(records, card) {
  let sum = 0;
  let found = false;
  for (const r of records ?? []) {
    if (r.kind !== 'finish' || r.role !== 'reviewer' || r.card !== card) continue;
    const n = Number(r.work_min ?? r.total_min);
    if (!Number.isFinite(n) || n < 0) continue;
    sum += n;
    found = true;
  }
  return found ? Math.round(sum * 10) / 10 : null;
}

/** Последний start карточки (в порядке журнала): модель, бриф, оценка. */
export function lastStartForCard(records, card) {
  let last = null;
  for (const r of records ?? []) if (r.kind === 'start' && r.card === card) last = r;
  return last;
}
