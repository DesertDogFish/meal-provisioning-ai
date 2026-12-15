/**
 * Журнал замеров tasks/metrics-raw.jsonl: один разбор открытых стартов.
 *
 * До модуля каждое правило держало свою копию цикла по записям:
 *   - drift (класс 4) считал открытые старты LIFO по агенту и группировал по карточкам;
 *   - guard (раздел «агенты») строил started/lastMove/estimates;
 *   - spawn-guard (п.5) - open/estimates;
 *   - iteration-close закрывал просроченные замеры по ключу agent|card.
 * Четыре копии одного знания расходились в мелочах (agent|card против LIFO). Здесь
 * один инвариант: у агента один открытый замер; finish закрывает последний start.
 *
 * Семантика:
 *   - битая строка журнала пропускается (parseRawRecords), а не роняет разбор;
 *   - start без агента не теряется: попадает в anonymousOpen и в openByCard по card
 *     (или '' - тогда это отдельная корзина);
 *   - open = starts - finishes (не меньше 0): это число незакрытых замеров, а не живых агентов.
 */
import { parseRawRecords } from '../lib/metrics-raw.mjs';

/** Разбор открытых стартов: LIFO по агенту + группировка по карточкам. */
export function analyzeTimerJournal(records) {
  const openByAgent = new Map();
  const anonymousOpen = [];
  let starts = 0;
  let finishes = 0;
  for (const r of records ?? []) {
    if (r.kind === 'start') {
      starts++;
      if (r.agent) {
        const list = openByAgent.get(r.agent) || [];
        list.push(r);
        openByAgent.set(r.agent, list);
      } else anonymousOpen.push(r);
    } else if (r.kind === 'finish') {
      finishes++;
      if (r.agent) {
        const list = openByAgent.get(r.agent) || [];
        list.pop(); 
        if (list.length) openByAgent.set(r.agent, list);
        else openByAgent.delete(r.agent);
      }
    }
  }
  const openByCard = {};
  for (const r of [...[...openByAgent.values()].flat(), ...anonymousOpen]) {
    const key = r.card || '';
    openByCard[key] = (openByCard[key] || 0) + 1;
  }
  return { starts, finishes, openByAgent, anonymousOpen, open: Math.max(0, starts - finishes), openByCard };
}

/** Живые замеры для правил реального времени: последний start агента, движение, оценки. */
export function liveTimers(records) {
  const started = new Map();
  const lastMove = new Map();
  const estimates = new Map();
  for (const r of records ?? []) {
    if (r.agent && (r.kind === 'start' || r.kind === 'stage')) lastMove.set(r.agent, r.ts);
    if (r.kind === 'start' && r.agent) started.set(r.agent, r);
    if (r.kind === 'finish' && r.agent) {
      started.delete(r.agent);
      lastMove.delete(r.agent);
    }
    if (r.kind === 'estimate' && r.agent) estimates.set(r.agent, r);
  }
  return { started, lastMove, estimates };
}

/**
 * Живость открытых замеров: живой - агент с движением не старше staleMin (порог из process-budget).
 * analyzeTimerJournal считает незакрытые замеры, а не живых агентов; здесь тот же разбор
 * дополняется последним движением из liveTimers - второго цикла по журналу нет.
 * start без агента живость доказать не может, поэтому считается мёртвым (консервативно).
 */
export function openTimerSummary(records, { staleMin = 15, now = Date.now() } = {}) {
  const journal = analyzeTimerJournal(records);
  const { lastMove } = liveTimers(records);
  const liveByCard = {};
  const staleByCard = {};
  const bump = (map, card) => {
    const key = card || '';
    map[key] = (map[key] || 0) + 1;
  };
  for (const [agent, list] of journal.openByAgent) {
    const moved = Date.parse(lastMove.get(agent) || list[list.length - 1]?.ts || '');
    const minutes = Number.isFinite(moved) ? Math.max(0, Math.round((now - moved) / 60000)) : 0;
    const dead = !Number.isFinite(moved) || minutes > staleMin;
    for (const r of list) bump(dead ? staleByCard : liveByCard, r.card);
  }
  for (const r of journal.anonymousOpen) bump(staleByCard, r.card);
  const sum = (map) => Object.values(map).reduce((a, n) => a + n, 0);
  return { ...journal, live: sum(liveByCard), stale: sum(staleByCard), liveByCard, staleByCard, staleMin, now };
}

/** Записи журнала из текста файла - тот же разбор, что у metrics-raw.mjs. */
export function readTimerJournal(text) {
  return parseRawRecords(text);
}
