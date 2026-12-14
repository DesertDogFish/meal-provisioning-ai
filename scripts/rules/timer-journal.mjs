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
        list.pop(); // finish закрывает последний старт этого агента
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
    // «движение» агента: старт или запись этапа (agent-timer stage)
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

/** Записи журнала из текста файла - тот же разбор, что у metrics-raw.mjs. */
export function readTimerJournal(text) {
  return parseRawRecords(text);
}
