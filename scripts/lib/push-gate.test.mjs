// k4073: push-gate ловит approve-коммит по короткому sha из reviews.jsonl.
import { describe, expect, it } from 'vitest';

import { pushGateProblems } from '../../dsh-orchestrator/lib/push-gate.mjs';

const FULL_SHA = '1ac5798c3715f2326690aa44c50396f9f2a6839d';
const NOW = new Date('2026-12-15T23:00:00Z');
const freshAhead = (sha) => [{ sha, at: NOW.getTime() - 5 * 60 * 1000 }];

describe('push-gate: approve-коммит по короткому sha', () => {
  it('короткий sha блокирует пуш незапушенного approve-коммита', () => {
    const problems = pushGateProblems({
      aheadCommits: freshAhead(FULL_SHA),
      approveCommits: ['1ac5798c37'],
      now: NOW,
      maxMinutes: 30,
    });
    expect(problems).toHaveLength(1);
    expect(problems[0].rule).toBe('пуш');
  });

  it('чужой sha не считается approve', () => {
    const problems = pushGateProblems({
      aheadCommits: freshAhead(FULL_SHA),
      approveCommits: ['deadbeef00'],
      now: NOW,
      maxMinutes: 30,
    });
    expect(problems).toEqual([]);
  });
});
