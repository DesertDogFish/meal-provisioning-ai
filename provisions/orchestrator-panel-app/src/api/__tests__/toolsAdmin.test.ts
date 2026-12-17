import { beforeEach, describe, expect, it } from 'vitest';
import { createFakeTransport, type FakeTransport } from '../fakeTransport';
import { ToolError } from '../errors';
import { createTools, type Tools } from '../tools';

let fake: FakeTransport;
let tools: Tools;

beforeEach(() => {
  fake = createFakeTransport();
  tools = createTools(fake);
});

describe('пул и настройки', () => {
  it('pool_show returns models with busy/free', async () => {
    const models = await tools.poolShow();
    expect(models).toHaveLength(2);
    expect(models[0]).toMatchObject({ model: 'sub/subq-savant-1.4', busy: 1, free: 1, status: 'active' });
  });

  it('setting_show returns the tree and one key', async () => {
    const all = await tools.settingShow();
    expect(all.settings.board.mode).toBe('kanban');
    expect(all.key).toBeNull();

    const one = await tools.settingShow({ key: 'release.autoPush' });
    expect(one.key).toBe('release.autoPush');
    expect(one.value).toBe(false);

    await expect(tools.settingShow({ key: 'board.nope' })).rejects.toMatchObject({ code: 'validation' });
  });

  it('setting_change validates the key and the value type', async () => {
    const changed = await tools.settingChange({ key: 'board.mode', value: 'release' });
    expect(changed).toEqual({ key: 'board.mode', oldValue: 'kanban', newValue: 'release' });
    expect((await tools.settingShow({ key: 'board.mode' })).value).toBe('release');

    await expect(tools.settingChange({ key: 'board.mode', value: 5 })).rejects.toMatchObject({ code: 'validation' });
    await expect(tools.settingChange({ key: 'board.unknown', value: true })).rejects.toMatchObject({ code: 'validation' });
  });
});

describe('метрики, журнал, тик', () => {
  it('metric_show returns the summary and honours the window', async () => {
    const metrics = await tools.metricShow();
    expect(metrics.cards.total).toBe(7);
    expect(metrics.measurements.avgCodeMin).toBe(22);
    const windowed = await tools.metricShow({ from: '2026-12-01', to: '2026-12-17' });
    expect(windowed.from).toBe('2026-12-01');
    expect(windowed.to).toBe('2026-12-17');
  });

  it('log_tail pages by cursor and filters', async () => {
    expect(await tools.logTail()).toHaveLength(2);
    expect((await tools.logTail({ since: 1 })).map((event) => event.id)).toEqual([2]);
    expect(await tools.logTail({ kind: 'card_created' })).toHaveLength(1);
    expect(await tools.logTail({ limit: 1 })).toHaveLength(1);
  });

  it('tick_report returns the service report', async () => {
    const tick = await tools.tickReport();
    expect(tick.guardOk).toBe(true);
    expect(tick.checks.length).toBeGreaterThan(0);
  });
});

describe('релизы', () => {
  it('release_show reads the active release and rejects an unknown one', async () => {
    expect((await tools.releaseShow()).id).toBe('rel-1');
    await expect(tools.releaseShow({ release: 'rel-404' })).rejects.toMatchObject({ code: 'not_found' });
  });

  it('release_create + release_scope add cards and keep one release per card', async () => {
    const created = await tools.releaseCreate({ sourceBranch: 'dev', targetBranch: 'main' });
    expect(created.id).toBe('rel-2');
    const scoped = await tools.releaseScope({ release: created.id, cards: ['k4702'] });
    expect(scoped.cards).toEqual(['k4702']);

    const busy = await tools.releaseScope({ release: created.id, cards: ['k4687'] }).catch((e: unknown) => e);
    expect(busy).toMatchObject({ code: 'conflict', serverCode: 'RELEASE_SCOPE_BUSY' });
  });

  it('release_checks runs the configured checks after scope lock', async () => {
    const checks = await tools.releaseChecks({ release: 'rel-1' });
    expect(checks.map((check) => check.name)).toEqual(['tests', 'guard']);
    expect(checks.every((check) => check.ok)).toBe(true);
  });

  it('release_push needs a confirm and green checks, then returns the PR', async () => {
    await expect(tools.releasePush({ release: 'rel-1' })).rejects.toMatchObject({ serverCode: 'NEEDS_CONFIRM' });
    const fresh = await tools.releaseCreate();
    await expect(tools.releasePush({ release: fresh.id, confirm: true })).rejects.toMatchObject({ serverCode: 'RELEASE_CHECKS_RED' });

    await tools.releaseChecks({ release: 'rel-1' });
    const pushed = await tools.releasePush({ release: 'rel-1', confirm: true });
    expect(pushed.pushed).toBe(true);
    expect(pushed.prUrl).toContain('/pull/');
  });

  it('release_block freezes checks until unblocked', async () => {
    const blocked = await tools.releaseBlock({ release: 'rel-1', blocked: true, reason: 'ждём CI' });
    expect(blocked.blocked).toBe(true);
    expect(blocked.blockReason).toBe('ждём CI');
    await expect(tools.releaseChecks({ release: 'rel-1' })).rejects.toMatchObject({ serverCode: 'RELEASE_BLOCKED' });
    await tools.releaseBlock({ release: 'rel-1', blocked: false });
    await expect(tools.releaseChecks({ release: 'rel-1' })).resolves.toBeTruthy();
  });

  it('release_cancel needs a confirm', async () => {
    await expect(tools.releaseCancel({ release: 'rel-1' })).rejects.toMatchObject({ serverCode: 'NEEDS_CONFIRM' });
    const cancelled = await tools.releaseCancel({ release: 'rel-1', confirm: true });
    expect(cancelled.status).toBe('cancelled');
  });
});

describe('сбои связи', () => {
  it('offline rejects every call and recovers after reconnect', async () => {
    fake.setOffline(true);
    await expect(tools.cardFind()).rejects.toMatchObject({ code: 'offline' });
    fake.setOffline(false);
    expect(await tools.cardFind()).toHaveLength(7);
  });

  it('failNext injects one tool error without poisoning the next call', async () => {
    fake.failNext('pool_show', new ToolError({ code: 'server', message: 'пул упал' }));
    await expect(tools.poolShow()).rejects.toMatchObject({ code: 'server', message: 'пул упал' });
    expect(await tools.poolShow()).toHaveLength(2);
  });

  it('records calls for assertions', async () => {
    await tools.cardFind({ column: 'todo' });
    expect(fake.calls()[0]).toMatchObject({ name: 'card_find', args: { column: 'todo' } });
  });
});
