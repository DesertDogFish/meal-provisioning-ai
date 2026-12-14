// Журнал замеров: один инвариант открытых стартов для guard, drift, spawn-guard и iteration-close.
import { describe, expect, it } from 'vitest';

import { analyzeTimerJournal, liveTimers } from './timer-journal.mjs';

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
