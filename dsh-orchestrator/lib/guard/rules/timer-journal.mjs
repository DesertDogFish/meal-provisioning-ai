/**
 * Журнал замеров tasks/metrics-raw.jsonl: один разбор открытых стартов и живости.
 *
 * finish сопоставляется со start по start_ts; для legacy-finish без start_ts сохраняется
 * fallback LIFO по агенту (с приоритетом той же карточки). Осиротевший старт (после него
 * у агента был более поздний старт) остаётся в журнале, но не считается живым/мёртвым
 * блокером: его закрывают явно через finish --start-ts.
 * start без агента не теряется: попадает в anonymousOpen и в openByCard по card.
 * open = starts - finishes (не меньше 0): число незакрытых замеров, а не живых агентов.
 */

function tsOf(value) {
  const t = Date.parse(value ?? '');
  return Number.isFinite(t) ? t : 0;
}

/** Разбор открытых стартов: матчинг по start_ts + legacy LIFO + группировка по карточкам. */
export function analyzeTimerJournal(records) {
  const openStarts = [];
  const anonymousOpen = [];
  const lastStartByAgent = new Map();
  let starts = 0;
  let finishes = 0;
  for (const r of records ?? []) {
    if (!r || typeof r !== 'object') continue;
    if (r.kind === 'start') {
      starts++;
      openStarts.push(r);
      if (r.agent) lastStartByAgent.set(r.agent, r);
      else anonymousOpen.push(r);
    } else if (r.kind === 'finish') {
      finishes++;
      if (r.start_ts) {
        const idx = openStarts.findIndex((s) => s.ts === r.start_ts);
        if (idx >= 0) openStarts.splice(idx, 1);
        continue;
      }
      if (!r.agent) continue;
      const candidates = openStarts
        .map((s, i) => ({ s, i }))
        .filter((x) => x.s.agent === r.agent);
      const byCard = r.card ? candidates.filter((x) => x.s.card === r.card) : [];
      const pool = byCard.length ? byCard : candidates;
      if (pool.length) openStarts.splice(pool[pool.length - 1].i, 1);
    }
  }
  const openByAgent = new Map();
  for (const r of openStarts) {
    if (!r.agent) continue;
    const list = openByAgent.get(r.agent) || [];
    list.push(r);
    openByAgent.set(r.agent, list);
  }
  for (const list of openByAgent.values()) list.sort((a, b) => tsOf(a.ts) - tsOf(b.ts));
  const orphanedStarts = openStarts.filter((r) => r.agent && lastStartByAgent.get(r.agent) !== r);
  const openByCard = {};
  for (const r of openStarts) {
    const key = r.card || '';
    openByCard[key] = (openByCard[key] || 0) + 1;
  }
  return {
    starts, finishes, openByAgent, anonymousOpen, openStarts, orphanedStarts,
    open: Math.max(0, starts - finishes), openByCard,
  };
}

/** Живые замеры для правил реального времени: последний незакрытый старт агента, движение, оценки. */
export function liveTimers(records) {
  const journal = analyzeTimerJournal(records);
  const orphaned = new Set(journal.orphanedStarts);
  const started = new Map();
  for (const [agent, list] of journal.openByAgent) {
    const current = list.find((s) => !orphaned.has(s));
    if (current) started.set(agent, current);
  }
  const lastMove = new Map();
  const estimates = new Map();
  for (const r of records ?? []) {
    if (!r || typeof r !== 'object') continue;
    if (r.kind === 'estimate' && r.agent) estimates.set(r.agent, r);
    if (!r.agent || !['start', 'stage', 'heartbeat'].includes(r.kind)) continue;
    const st = started.get(r.agent);
    if (!st || tsOf(r.ts) < tsOf(st.ts)) continue;
    const prev = lastMove.get(r.agent);
    if (!prev || tsOf(r.ts) >= tsOf(prev)) lastMove.set(r.agent, r.ts);
  }
  return { started, lastMove, estimates };
}

/**
 * Живость открытых замеров: живой - текущий (не осиротевший) старт агента с движением
 * не старше staleMin. Осиротевшие старты считаются отдельно и коммит не блокируют.
 * start без агента живость доказать не может, поэтому считается мёртвым (консервативно).
 * k5930: агент с замером на паузе (стоп без закрытия работы) - не мёртвый старт:
 * pausedAgents приходит из store, где пауза и записана.
 */
export function openTimerSummary(records, {
  staleMin = 15, now = Date.now(), activeAgents = new Set(), pausedAgents = new Set(),
} = {}) {
  const journal = analyzeTimerJournal(records);
  const { lastMove } = liveTimers(records);
  const orphaned = new Set(journal.orphanedStarts);
  const paused = pausedAgents instanceof Set ? pausedAgents : new Set(pausedAgents ?? []);
  const liveByCard = {};
  const staleByCard = {};
  const orphanedByCard = {};
  const pausedByCard = {};
  const bump = (map, card) => {
    const key = card || '';
    map[key] = (map[key] || 0) + 1;
  };
  for (const r of journal.openStarts) {
    if (!r.agent) {
      bump(staleByCard, r.card);
      continue;
    }
    if (orphaned.has(r)) {
      bump(orphanedByCard, r.card);
      continue;
    }
    if (paused.has(r.agent)) {
      bump(pausedByCard, r.card);
      continue;
    }
    const moved = Date.parse(lastMove.get(r.agent) || r.ts || '');
    const minutes = Number.isFinite(moved) ? Math.max(0, Math.round((now - moved) / 60000)) : 0;
    // k4086: агент с выданным и незакрытым dispatch работает, даже не пиша stage:
    // его старт живой, а не мёртвый.
    const dead = !activeAgents.has(r.agent) && (!Number.isFinite(moved) || minutes > staleMin);
    bump(dead ? staleByCard : liveByCard, r.card);
  }
  const sum = (map) => Object.values(map).reduce((a, n) => a + n, 0);
  return {
    ...journal,
    live: sum(liveByCard), stale: sum(staleByCard), orphaned: sum(orphanedByCard), paused: sum(pausedByCard),
    liveByCard, staleByCard, orphanedByCard, pausedByCard, staleMin, now,
  };
}
