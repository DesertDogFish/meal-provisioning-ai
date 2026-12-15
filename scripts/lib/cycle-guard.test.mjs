import { describe, expect, it } from 'vitest';

import { deliveryProblems, requiredReviewProblems, reviewProblems, worktreeProblems } from './cycle-guard.mjs';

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

describe('cycle-guard: доставка (Done только после пуша и зелёного CI)', () => {
  const card = { id: 'k1', columnId: 'c4', completedAt: '2026-12-16T09:00:00.000Z' };
  const green = { red: false, conclusion: 'success', sha: 'abc123', at: AT };
  const base = { card, reviews: [APPROVE], deliverySince: SINCE, branch: 'main', commitExists: () => true, remoteRefExists: () => true, isAncestor: () => true };

  it('коммит в origin/<branch>, CI зелёный по нему - чисто', () => {
    expect(deliveryProblems({ ...base, ciStatus: green })).toEqual({ problems: [], skipped: null });
  });

  it('CI зелёный по merge-коммиту, куда влит approve - чисто', () => {
    const isAncestor = (a, b) => (a === 'abc123' && b === 'merge456') || b === 'origin/main';
    expect(deliveryProblems({ ...base, ciStatus: { ...green, sha: 'merge456' }, isAncestor }).problems).toEqual([]);
  });

  it('без approve-ревью, без пуша, с красным CI - по проблеме на каждое', () => {
    expect(deliveryProblems({ ...base, reviews: [], ciStatus: green }).problems.map((p) => p.text).join(' ')).toMatch(/без approve/);
    expect(deliveryProblems({ ...base, ciStatus: green, isAncestor: () => false }).problems.map((p) => p.text).join(' ')).toMatch(/не отправлен/);
    expect(deliveryProblems({ ...base, ciStatus: green, remoteRefExists: () => false }).problems.map((p) => p.text).join(' ')).toMatch(/пуш не доказан/);
    expect(deliveryProblems({ ...base, ciStatus: { ...green, red: true, conclusion: 'failure' } }).problems.map((p) => p.text).join(' ')).toMatch(/CI не зелёный/);
    expect(deliveryProblems({ ...base, ciStatus: null }).problems.map((p) => p.text).join(' ')).toMatch(/CI не доказан/);
    expect(deliveryProblems({ ...base, ciStatus: { ...green, sha: '' } }).problems.map((p) => p.text).join(' ')).toMatch(/нет sha/);
    expect(deliveryProblems({ ...base, ciStatus: { ...green, sha: 'other' }, isAncestor: () => false }).problems.map((p) => p.text).join(' ')).toMatch(/по другому коммиту/);
  });

  it('карточка закрыта до правила или правило не включено - пропуск, а не проблема', () => {
    expect(deliveryProblems({ ...base, card: { ...card, completedAt: '2026-12-01T00:00:00Z' }, ciStatus: null }).skipped).toMatch(/до 2026-12-16/);
    expect(deliveryProblems({ ...base, deliverySince: null, ciStatus: null }).skipped).toMatch(/не включено/);
  });
});

describe('cycle-guard: обязательное ревью по UI и критичности', () => {
  const done = (id, extra = {}) => ({ id, columnId: 'c4', completedAt: '2026-12-16T09:00:00Z', ...extra });
  const base = { since: SINCE, reviewRequiredForUi: true, reviewMinPriority: 'high', isUiCard: () => false };

  it('UI-карточка и карточка high+ в Done без approve - проблемы', () => {
    const ui = requiredReviewProblems({ ...base, cards: [done('k1')], isUiCard: () => true });
    expect(ui).toHaveLength(1);
    expect(ui[0].text).toMatch(/UI\/вёрстка/);
    const high = requiredReviewProblems({ ...base, cards: [done('k2', { priority: 'high' })] });
    expect(high).toHaveLength(1);
    expect(high[0].text).toMatch(/критичность high/);
    const critical = requiredReviewProblems({ ...base, cards: [done('k3', { priority: 'critical' })] });
    expect(critical).toHaveLength(1);
  });

  it('ниже порога, не UI или есть approve - не проблема', () => {
    expect(requiredReviewProblems({ ...base, cards: [done('k1', { priority: 'medium' })] })).toEqual([]);
    expect(requiredReviewProblems({ ...base, cards: [done('k1', { priority: 'low' })] })).toEqual([]);
    expect(requiredReviewProblems({ ...base, reviewRequiredForUi: false, cards: [done('k1')], isUiCard: () => true })).toEqual([]);
    expect(requiredReviewProblems({ ...base, cards: [done('k1', { priority: 'high' })], reviews: [APPROVE] })).toEqual([]);
  });

  it('карточка до since или не в Done - не судится', () => {
    expect(requiredReviewProblems({ ...base, cards: [{ ...done('k1'), completedAt: '2026-12-01T00:00:00Z' }], isUiCard: () => true })).toEqual([]);
    expect(requiredReviewProblems({ ...base, cards: [{ id: 'k1', columnId: 'c2' }], isUiCard: () => true })).toEqual([]);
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
