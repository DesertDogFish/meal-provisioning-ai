// Журнал замеров: один инвариант открытых стартов для guard, drift, spawn-guard и iteration-close.
import { describe, it } from 'node:test';
import { expect } from '../../../testlib/expect.mjs';

import { analyzeTimerJournal, liveTimers, openTimerSummary } from '../../../lib/guard/rules/timer-journal.mjs';

const START = (agent, card, ts = '2026-12-12T10:00:00Z') => ({ kind: 'start', agent, card, ts });
const FINISH = (agent, card) => ({ kind: 'finish', agent, card, ts: '2026-12-12T11:00:00Z' });

describe('timer-journal: открытые старты', () => {
  it('finish закрывает последний start агента (LIFO), открытые считаются по карточкам', () => {
    const j = analyzeTimerJournal([START('a', 'k1'), START('b', 'k2'), FINISH('b', 'k2')]);
    expect(j.starts).toBe(2);
    expect(j.finishes).toBe(1);
    expect(j.open).toBe(1);
    expect(j.openByCard).toEqual({ k1: 1 });
    expect([...j.openByAgent.keys()]).toEqual(['a']);
  });

  it('start без агента не теряется: он в anonymousOpen и в openByCard', () => {
    const j = analyzeTimerJournal([{ kind: 'start', card: 'k9', ts: '2026-12-12T10:00:00Z' }]);
    expect(j.anonymousOpen).toHaveLength(1);
    expect(j.openByCard).toEqual({ k9: 1 });
    expect(j.open).toBe(1);
  });

  it('повторный start того же агента - два открытых замера, finish снимает последний', () => {
    const j = analyzeTimerJournal([START('a', 'k1'), START('a', 'k2'), FINISH('a', 'k2')]);
    expect(j.openByCard).toEqual({ k1: 1 });
    expect(j.open).toBe(1);
  });
});

describe('timer-journal: живость открытых замеров', () => {
  const NOW = Date.parse('2026-12-15T12:00:00Z');
  const ago = (min) => new Date(NOW - min * 60000).toISOString();

  it('свежий start - живой, старый без движения - мёртвый', () => {
    const j = openTimerSummary([
      START('fresh', 'k1', ago(5)),
      START('dead', 'k2', ago(40)),
    ], { staleMin: 15, now: NOW });
    expect(j.live).toBe(1);
    expect(j.stale).toBe(1);
    expect(j.liveByCard).toEqual({ k1: 1 });
    expect(j.staleByCard).toEqual({ k2: 1 });
  });

  it('stage обновляет движение: старый start со свежим stage - живой', () => {
    const j = openTimerSummary([
      START('a', 'k1', ago(40)),
      { kind: 'stage', agent: 'a', name: 'implement', ts: ago(2), sec: 60 },
    ], { staleMin: 15, now: NOW });
    expect(j.live).toBe(1);
    expect(j.stale).toBe(0);
  });

  it('start без агента - мёртвый: живость не доказана', () => {
    const j = openTimerSummary([{ kind: 'start', card: 'k9', ts: ago(1) }], { staleMin: 15, now: NOW });
    expect(j.live).toBe(0);
    expect(j.stale).toBe(1);
    expect(j.staleByCard).toEqual({ k9: 1 });
  });

  it('finish закрывает замер: ни живых, ни мёртвых', () => {
    const j = openTimerSummary([START('a', 'k1', ago(40)), FINISH('a', 'k1')], { staleMin: 15, now: NOW });
    expect(j.live).toBe(0);
    expect(j.stale).toBe(0);
  });
});

describe('timer-journal: живые замеры', () => {
  it('последний start побеждает, finish удаляет, estimates отдельно', () => {
    const records = [START('a', 'k1'), { kind: 'estimate', agent: 'a', min: 10, complexity: 2 }, START('a', 'k2')];
    const live = liveTimers(records);
    expect(live.started.get('a').card).toBe('k2');
    expect(live.estimates.get('a').min).toBe(10);
    liveTimers([...records, FINISH('a', 'k2')]);
    expect(liveTimers([...records, FINISH('a', 'k2')]).started.has('a')).toBe(false);
  });

  it('stage считается движением агента', () => {
    const records = [START('a', 'k1', '2026-12-12T10:00:00Z'), { kind: 'stage', agent: 'a', name: 'implement', ts: '2026-12-12T10:05:00Z', sec: 60 }];
    expect(liveTimers(records).lastMove.get('a')).toBe('2026-12-12T10:05:00Z');
  });
});
