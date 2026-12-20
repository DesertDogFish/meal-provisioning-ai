// k2501: привязка stage → start одна для metric.mjs и iteration-close (автосбор гейтов/модели).
import { describe, expect, it } from 'vitest';

import { lastStartForCard, parseRawRecords, stagesForCard } from '../../dsh-orchestrator/lib/guard/lib/metrics-raw.mjs';

const START1 = { kind: 'start', ts: '2026-12-12T10:00:00.000Z', card: 'k1', agent: 'a', model: 'm/one' };
const START2 = { kind: 'start', ts: '2026-12-12T11:00:00.000Z', card: 'k2', agent: 'a', model: 'm/two' };

describe('metrics-raw: чтение журнала', () => {
  it('битая строка пропускается, а не роняет журнал', () => {
    const records = parseRawRecords('{"kind":"start","card":"k1"}\nне json\n');
    expect(records).toHaveLength(1);
    expect(records[0].card).toBe('k1');
  });
});

describe('metrics-raw: stage → start', () => {
  it('этап принадлежит последнему старту своего агента до этапа', () => {
    const records = [
      START1,
      { kind: 'stage', ts: '2026-12-12T10:10:00.000Z', agent: 'a', name: 'implement', sec: 600 },
      START2,
      { kind: 'stage', ts: '2026-12-12T11:10:00.000Z', agent: 'a', name: 'tests', sec: 300 },
    ];
    expect(stagesForCard(records, 'k1').map((r) => r.name)).toEqual(['implement']);
    expect(stagesForCard(records, 'k2').map((r) => r.name)).toEqual(['tests']);
  });

  it('этап без старта и нулевые секунды не приписываются', () => {
    const records = [
      { kind: 'stage', ts: '2026-12-12T09:00:00.000Z', agent: 'x', name: 'study', sec: 60 },
      START1,
      { kind: 'stage', ts: '2026-12-12T10:10:00.000Z', agent: 'a', name: 'gates', sec: 0 },
    ];
    expect(stagesForCard(records, 'k1')).toEqual([]);
  });

  it('последний старт карточки отдаёт модель', () => {
    const records = [START1, START2, { ...START1, ts: '2026-12-12T12:00:00.000Z', model: 'm/three' }];
    expect(lastStartForCard(records, 'k1').model).toBe('m/three');
    expect(lastStartForCard(records, 'k9')).toBeNull();
  });
});
