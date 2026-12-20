// k2501: автосбор t-review и rounds из журнала вердиктов.
import { describe, expect, it } from 'vitest';

import { parseReviewLog, reviewAutoForCard } from '../../dsh-orchestrator/lib/process/reviews-log.mjs';

describe('reviews-log: чтение и авто-поля', () => {
  it('битая строка пропускается', () => {
    expect(parseReviewLog('{"card":"k1"}\nмусор\n')).toHaveLength(1);
  });

  it('явные минуты ревью суммируются, раунды = число вердиктов', () => {
    const records = [
      { card: 'k1', at: '2026-12-13T10:00:00Z', minutes: 5 },
      { card: 'k1', at: '2026-12-13T10:20:00Z', minutes: 7 },
      { card: 'k2', at: '2026-12-13T10:30:00Z', minutes: 9 },
    ];
    expect(reviewAutoForCard(records, 'k1')).toEqual({ reviews: 2, rounds: '2', tReview: '12' });
  });

  it('без минут и с двумя вердиктами - размах от первого до последнего', () => {
    const records = [
      { card: 'k1', at: '2026-12-13T10:00:00Z' },
      { card: 'k1', at: '2026-12-13T10:14:00Z' },
    ];
    expect(reviewAutoForCard(records, 'k1').tReview).toBe('14');
  });

  it('один вердикт без минут - длительность неизвестна (null, а не 0)', () => {
    const out = reviewAutoForCard([{ card: 'k1', at: '2026-12-13T10:00:00Z' }], 'k1');
    expect(out).toEqual({ reviews: 1, rounds: '1', tReview: null });
  });

  it('другая карточка не подмешивается', () => {
    expect(reviewAutoForCard([{ card: 'k2', at: '2026-12-13T10:00:00Z', minutes: 5 }], 'k1')).toEqual({ reviews: 0, rounds: null, tReview: null });
  });
});
