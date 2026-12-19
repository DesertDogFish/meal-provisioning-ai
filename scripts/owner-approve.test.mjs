// k4537: разрешение владельца - один источник чтения (lib/owner-approval) и CLI.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { cleanupAll, tempDir } from '../dsh-orchestrator/testlib/temp.mjs';

import {
  expiresAtOf,
  findOwnerApproval,
  isExpired,
  ownerApprovalFromConfig,
  parseOwnerApprovals,
} from './lib/owner-approval.mjs';

// k5921: после каждого теста убираем его каталог (раньше не убирались вовсе).
afterEach(() => {
  cleanupAll();
});

const NOW = new Date('2026-12-17T10:00:00Z');
const GLOBAL = {
  ownerApprovals: { enabled: true, by: 'owner', since: '2026-12-17T09:00:00Z', quote: 'владелец разрешил', maxAgeHours: null },
};

describe('owner-approval: нормализация', () => {
  it('три формы файла дают один список', () => {
    const rec = { card: 'k1', at: '2026-12-17T09:00:00Z', quote: 'ок' };
    for (const raw of [[rec], { approvals: [rec] }, rec]) {
      expect(parseOwnerApprovals(raw)).toEqual([
        { card: 'k1', at: '2026-12-17T09:00:00Z', quote: 'ок', maxAgeHours: null },
      ]);
    }
  });

  it('записи без карточки или цитаты отбрасываются', () => {
    expect(parseOwnerApprovals([{ card: '', quote: 'x' }, { card: 'k1', quote: '  ' }, { quote: 'x' }])).toEqual([]);
  });
});

describe('owner-approval: приоритет источников', () => {
  it('--owner-ok > запись по карточке > глобальная настройка', () => {
    const approvals = parseOwnerApprovals([{ card: 'k1', at: '2026-12-17T09:00:00Z', quote: 'из tmp' }]);
    expect(findOwnerApproval({ card: 'k1', approvals, cliQuote: 'из CLI', config: GLOBAL, now: NOW }).source).toBe('--owner-ok');
    expect(findOwnerApproval({ card: 'k1', approvals, config: GLOBAL, now: NOW })).toMatchObject({
      quote: 'из tmp',
      source: 'tmp/owner-approvals.json',
    });
    expect(findOwnerApproval({ card: 'k2', approvals, config: GLOBAL, now: NOW })).toMatchObject({
      quote: 'владелец разрешил',
      source: 'store → ownerApprovals',
    });
  });

  it('чужая карточка не считается', () => {
    const approvals = parseOwnerApprovals([{ card: 'k9', at: '2026-12-17T09:00:00Z', quote: 'чужая' }]);
    expect(findOwnerApproval({ card: 'k1', approvals, config: {}, now: NOW })).toBeNull();
  });

  it('без карточки глобальная настройка не срабатывает', () => {
    expect(findOwnerApproval({ card: '', approvals: [], config: GLOBAL, now: NOW })).toBeNull();
  });

  it('allowGlobal:false - только запись по карточке (lease-force)', () => {
    expect(findOwnerApproval({ card: 'k1', approvals: [], config: GLOBAL, now: NOW, allowGlobal: false })).toBeNull();
    const approvals = parseOwnerApprovals([{ card: 'k1', at: '2026-12-17T09:00:00Z', quote: 'по карточке' }]);
    expect(findOwnerApproval({ card: 'k1', approvals, config: GLOBAL, now: NOW, allowGlobal: false }).quote).toBe('по карточке');
  });
});

describe('owner-approval: срок жизни', () => {
  it('истёкшая запись отклоняется, legacy без срока действует', () => {
    const legacy = parseOwnerApprovals([{ card: 'k1', at: '2026-12-16T09:00:00Z', quote: 'старое' }]);
    expect(findOwnerApproval({ card: 'k1', approvals: legacy, config: {}, now: NOW }).quote).toBe('старое');

    const withTtl = parseOwnerApprovals([{ card: 'k1', at: '2026-12-16T09:00:00Z', quote: 'старое', maxAgeHours: 2 }]);
    expect(findOwnerApproval({ card: 'k1', approvals: withTtl, config: {}, now: NOW })).toBeNull();
    expect(isExpired(withTtl[0], NOW)).toBe(true);
    expect(expiresAtOf(withTtl[0]).toISOString()).toBe('2026-12-16T11:00:00.000Z');
  });

  it('срок задан, а даты нет - не принимается', () => {
    expect(isExpired({ card: 'k1', at: null, quote: 'x', maxAgeHours: 1 }, NOW)).toBe(true);
  });

  it('глобальная настройка протухает по maxAgeHours от since', () => {
    const cfg = { ownerApprovals: { enabled: true, since: '2026-12-17T08:00:00Z', quote: 'ок', maxAgeHours: 1 } };
    expect(ownerApprovalFromConfig(cfg)).not.toBeNull();
    expect(findOwnerApproval({ card: 'k1', approvals: [], config: cfg, now: NOW })).toBeNull();
  });

  it('выключенная настройка не даёт разрешения', () => {
    expect(
      findOwnerApproval({ card: 'k1', approvals: [], config: { ownerApprovals: { enabled: false, quote: 'ок' } }, now: NOW }),
    ).toMatchObject({ ok: false, reason: 'обходы выключены настройкой ownerApprovals' });
  });
});

describe('owner-approval: мастер-выключатель (k4599)', () => {
  const approvals = parseOwnerApprovals([{ card: 'k1', at: '2026-12-17T09:00:00Z', quote: 'из tmp' }]);
  const DISABLED = { ownerApprovals: { enabled: false, quote: 'ок' } };

  it('enabled:false + --owner-ok → отказ с причиной', () => {
    expect(findOwnerApproval({ card: 'k1', approvals, cliQuote: 'из CLI', config: DISABLED, now: NOW }))
      .toEqual({ ok: false, reason: 'обходы выключены настройкой ownerApprovals' });
  });

  it('enabled:false + tmp-запись → отказ с причиной', () => {
    expect(findOwnerApproval({ card: 'k1', approvals, config: DISABLED, now: NOW }))
      .toEqual({ ok: false, reason: 'обходы выключены настройкой ownerApprovals' });
  });

  it('enabled:false + глобальная цитата → отказ', () => {
    expect(findOwnerApproval({ card: 'k1', approvals: [], config: DISABLED, now: NOW }))
      .toMatchObject({ ok: false });
  });

  it('enabled:true + --owner-ok → проходит', () => {
    expect(findOwnerApproval({ card: 'k1', approvals, cliQuote: 'из CLI', config: GLOBAL, now: NOW }))
      .toMatchObject({ ok: true, quote: 'из CLI', source: '--owner-ok' });
  });

  it('enabled:true + tmp-запись → проходит', () => {
    expect(findOwnerApproval({ card: 'k1', approvals, config: GLOBAL, now: NOW }))
      .toMatchObject({ ok: true, quote: 'из tmp', source: 'tmp/owner-approvals.json' });
  });

  it('enabled:true: приоритет источников прежний (--owner-ok > tmp > настройка)', () => {
    expect(findOwnerApproval({ card: 'k1', approvals, cliQuote: 'из CLI', config: GLOBAL, now: NOW }).source).toBe('--owner-ok');
    expect(findOwnerApproval({ card: 'k1', approvals, config: GLOBAL, now: NOW }).source).toBe('tmp/owner-approvals.json');
    expect(findOwnerApproval({ card: 'k2', approvals, config: GLOBAL, now: NOW }).source)
      .toBe('store → ownerApprovals');
  });
});

describe('owner-approve CLI', () => {
  const cli = path.join(process.cwd(), 'scripts', 'owner-approve.mjs');
  const run = (cwd, ...args) => execFileSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });

  it('add/list/remove и без дублей', () => {
    const dir = tempDir('owner-approve-cli-');
    expect(run(dir, 'add', '--card', 'k1', '--quote', 'разрешаю')).toMatch(/добавлено/);
    expect(run(dir, 'add', '--card', 'k1', '--quote', 'разрешаю')).toMatch(/уже есть/);
    const list = run(dir, 'list');
    expect(list).toMatch(/записей 1/);
    expect(list).toMatch(/k1/);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'tmp', 'owner-approvals.json'), 'utf8'))).toHaveLength(1);
    expect(run(dir, 'remove', '--card', 'k1')).toMatch(/снято 1/);
    expect(run(dir, 'list')).toMatch(/записей 0/);
  });
});
