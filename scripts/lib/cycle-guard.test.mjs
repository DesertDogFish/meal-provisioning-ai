import { describe, expect, it } from 'vitest';

import { reviewProblems, worktreeProblems } from '../../dsh-orchestrator/lib/guard/lib/cycle-guard.mjs';

const SINCE = '2026-12-16';
const AT = '2026-12-16T10:00:00.000Z';
const APPROVE = { at: AT, card: 'k1', reviewer: 'review-1', verdict: 'approve', commit: 'abc123', notes: '' };

describe('cycle-guard: ревью', () => {
  it('approve по существующему коммиту без кодинга ревьюера - чисто', () => {
    expect(reviewProblems({ reviews: [APPROVE], commitExists: () => true, since: SINCE })).toEqual([]);
  });

  it('approve без коммита или на несуществующий коммит - проблема', () => {
    const noCommit = reviewProblems({ reviews: [{ ...APPROVE, commit: '' }], since: SINCE });
    expect(noCommit.map((p) => p.text).join(' ')).toMatch(/без коммита/);
    const missing = reviewProblems({ reviews: [APPROVE], commitExists: () => false, since: SINCE });
    expect(missing.map((p) => p.text).join(' ')).toMatch(/которого нет в репозитории/);
  });

  it('ревьюер, который сам кодил карточку, не даёт approve', () => {
    const problems = reviewProblems({
      reviews: [APPROVE],
      coderStarts: [{ card: 'k1', agent: 'review-1' }, { card: 'k1', agent: 'coder-1' }],
      since: SINCE,
    });
    expect(problems).toHaveLength(1);
    expect(problems[0].text).toMatch(/сам кодил/);
    expect(problems[0].cards).toEqual(['k1']);
  });

  it('записи до введения правила не судятся задним числом', () => {
    expect(reviewProblems({ reviews: [{ ...APPROVE, at: '2026-12-01T00:00:00Z', commit: '' }], since: SINCE })).toEqual([]);
    expect(reviewProblems({ reviews: [{ ...APPROVE, at: null, commit: '' }], since: SINCE })).toEqual([]);
  });

  it('block-ревью не требует коммита для вердикта', () => {
    expect(reviewProblems({ reviews: [{ ...APPROVE, verdict: 'block', commit: '' }], since: SINCE })).toEqual([]);
  });
});

describe('cycle-guard: worktree после мержа', () => {
  const now = new Date('2026-12-16T12:00:00Z');
  const live = { worktree: 'D:/wt/coder-1', owner: 'coder-1', card: 'k1', heartbeat: '2026-12-16T11:55:00Z' };
  const cards = [{ id: 'k1', columnId: 'c4' }, { id: 'k2', columnId: 'c2' }];

  it('живой lease у Done-карточки - worktree не снесён', () => {
    const problems = worktreeProblems({ leases: [live], cards, now });
    expect(problems).toHaveLength(1);
    expect(problems[0].text).toMatch(/ещё занят/);
  });

  it('карточка не в Done, lease просрочен или карточки нет - не проблема', () => {
    expect(worktreeProblems({ leases: [{ ...live, card: 'k2' }], cards, now })).toEqual([]);
    expect(worktreeProblems({ leases: [{ ...live, heartbeat: '2026-12-16T10:00:00Z' }], cards, now })).toEqual([]);
    expect(worktreeProblems({ leases: [{ ...live, card: 'k9' }], cards, now })).toEqual([]);
  });
});
