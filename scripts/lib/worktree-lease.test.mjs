// k4553 (P-24): lease на worktree - один писатель, но тот же владелец продлевает, а не блокирует.
// Заранее взятый lease той же карточки не должен мешать dispatch (в т.ч. lite без карточки).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { acquireLease, findLiveLease, readLeases, releaseIdleForCard, releaseIfIdle, releaseLease } from '../../dsh-orchestrator/lib/worktree-lease.mjs';

const WT = 'D:/Study/Code/wt-coder-3';
let file = null;

beforeEach(() => {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lease-')), 'worktree-leases.json');
});

afterEach(() => {
  if (file) fs.rmSync(path.dirname(file), { recursive: true, force: true });
  file = null;
});

describe('worktree-lease: один писатель на worktree', () => {
  it('тот же владелец продлевает lease и не теряет карточку при пустой новой', () => {
    expect(acquireLease({ file, worktree: WT, owner: 'coder-3', card: 'k4553' }).ok).toBe(true);
    const again = acquireLease({ file, worktree: WT, owner: 'coder-3', card: '' });
    expect(again.ok).toBe(true);
    expect(again.lease.card).toBe('k4553');
    expect(readLeases(file)).toHaveLength(1);
  });

  it('другой владелец блокируется, force-reason записывается в реестр', () => {
    acquireLease({ file, worktree: WT, owner: 'coder-3', card: 'k4553' });
    const blocked = acquireLease({ file, worktree: WT, owner: 'coder-4' });
    expect(blocked.ok).toBe(false);
    expect(blocked.conflict.owner).toBe('coder-3');
    const forced = acquireLease({ file, worktree: WT, owner: 'coder-4', forceReason: 'владелец разрешил' });
    expect(forced.ok).toBe(true);
    expect(forced.lease.forced).toBe('владелец разрешил');
  });

  it('k5007: lease живого агента не снимается - у владельца открытый замер', () => {
    acquireLease({ file, worktree: WT, owner: 'coder-3', card: 'k5007' });
    const r = releaseIfIdle({ file, worktree: WT, activeAgents: ['coder-3'], cards: [{ id: 'k5007', columnId: 'c3' }] });
    expect(r.released).toBe(false);
    expect(r.reason).toMatch(/открытый замер/);
    expect(readLeases(file)).toHaveLength(1);
  });

  it('k5007: устаревший lease снимается - замер закрыт, карточка не In Progress', () => {
    acquireLease({ file, worktree: WT, owner: 'coder-3', card: 'k5007' });
    const r = releaseIfIdle({ file, worktree: WT, activeAgents: [], cards: [{ id: 'k5007', columnId: 'c3' }] });
    expect(r.released).toBe(true);
    expect(readLeases(file)).toHaveLength(0);
  });

  it('k5007: move в Review освобождает lease завершённого владельца', () => {
    acquireLease({ file, worktree: WT, owner: 'coder-3', card: 'k5007' });
    const [r] = releaseIdleForCard({ file, card: 'k5007', activeAgents: [], cards: [{ id: 'k5007', columnId: 'c3' }] });
    expect(r.released).toBe(true);
    expect(readLeases(file)).toHaveLength(0);
  });

  it('k5007: move в In Progress lease не освобождает - карточка в работе', () => {
    acquireLease({ file, worktree: WT, owner: 'coder-3', card: 'k5007' });
    const [r] = releaseIdleForCard({ file, card: 'k5007', activeAgents: [], cards: [{ id: 'k5007', columnId: 'c2' }] });
    expect(r.released).toBe(false);
    expect(r.reason).toMatch(/In Progress/);
    expect(readLeases(file)).toHaveLength(1);
  });

  it('протухший lease не блокирует; release снимает по владельцу', () => {
    const old = new Date(Date.now() - 2 * 3600 * 1000);
    acquireLease({ file, worktree: WT, owner: 'coder-3', now: old });
    expect(findLiveLease(readLeases(file), WT)).toBeNull();
    expect(acquireLease({ file, worktree: WT, owner: 'coder-4' }).ok).toBe(true);
    releaseLease({ file, worktree: WT, owner: 'coder-4' });
    expect(readLeases(file)).toHaveLength(0);
  });
});
