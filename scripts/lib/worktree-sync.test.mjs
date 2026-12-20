// Тесты чистых частей k4191: разбор worktree list и тексты диагностики отставшего worktree.
import { describe, expect, it } from 'vitest';

import { commitsWord, parseWorktrees, pickUpstream, staleWorktreeNotice, withStaleHint, worktreeName } from '../../dsh-orchestrator/lib/guard/lib/worktree-sync.mjs';

const PORCELAIN = [
  'worktree D:/Study/Code/meal-provisioning-ai',
  'HEAD 1111111111111111111111111111111111111111',
  'branch refs/heads/main',
  '',
  'worktree D:/Study/Code/wt-coder-25',
  'HEAD 2222222222222222222222222222222222222222',
  'branch refs/heads/coder-25',
  'locked',
  '',
].join('\n');

describe('worktree-sync', () => {
  it('parseWorktrees: путь, HEAD и короткая ветка каждого дерева', () => {
    const list = parseWorktrees(PORCELAIN);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ path: 'D:/Study/Code/meal-provisioning-ai', branch: 'main' });
    expect(list[1]).toMatchObject({ path: 'D:/Study/Code/wt-coder-25', branch: 'coder-25' });
    expect(list[1].head).toMatch(/^2+$/);
  });

  it('parseWorktrees: пустой ввод - пустой список, detached branch = null', () => {
    expect(parseWorktrees('')).toEqual([]);
    const [one] = parseWorktrees('worktree /x\nHEAD abc\ndetached\n');
    expect(one).toMatchObject({ path: '/x', branch: null });
  });

  it('worktreeName: wt- префикс снимается, windows и posix пути одинаково', () => {
    expect(worktreeName('D:/Study/Code/wt-coder-25')).toBe('coder-25');
    expect(worktreeName('/home/u/wt-coder-7')).toBe('coder-7');
    expect(worktreeName('D:/Study/Code/meal-provisioning-ai')).toBe('meal-provisioning-ai');
    expect(worktreeName('')).toBe('');
  });

  it('pickUpstream: origin/main приоритетнее main, иначе main, иначе null', () => {
    expect(pickUpstream({ originMain: true, main: true })).toBe('origin/main');
    expect(pickUpstream({ main: true })).toBe('main');
    expect(pickUpstream({})).toBeNull();
  });

  it('staleWorktreeNotice: 0 - нет строки, 1/3/5 - число и склонение', () => {
    expect(staleWorktreeNotice({ behind: 0, name: 'coder-25' })).toBeNull();
    expect(staleWorktreeNotice({ behind: 1, name: 'coder-25' })).toContain('на 1 коммит ');
    expect(staleWorktreeNotice({ behind: 3, name: 'coder-25' })).toContain('на 3 коммита ');
    expect(staleWorktreeNotice({ behind: 5, name: 'coder-25' })).toContain('на 5 коммитов ');
    expect(staleWorktreeNotice({ behind: 5, name: 'coder-25' })).toContain('node scripts/worktree.mjs sync coder-25');
  });

  it('withStaleHint: без отставания текст не меняется; с отставанием - отдельная причина', () => {
    expect(withStaleHint('поправь доску', { behind: 0 })).toBe('поправь доску');
    expect(withStaleHint('', { behind: 2, name: 'x' })).toMatch(/^возможно, это чужой долг: worktree отстал/);
    expect(withStaleHint('поправь доску', { behind: 2, name: 'x' })).toMatch(/^поправь доску · возможно, это чужой долг/);
  });

  it('commitsWord: границы 1, 2, 5, 11, 21', () => {
    expect([1, 2, 5, 11, 21].map(commitsWord)).toEqual(['коммит', 'коммита', 'коммитов', 'коммитов', 'коммит']);
  });
});
