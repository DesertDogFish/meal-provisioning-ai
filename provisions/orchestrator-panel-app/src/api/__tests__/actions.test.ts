import { beforeEach, describe, expect, it } from 'vitest';
import {
  ackCommentAction, addCommentAction, blockReleaseAction, changeSettingAction, createCardAction,
  moveCardAction, moveInList,
} from '../actions';
import { ToolError } from '../errors';
import { createFakeTransport, type FakeTransport } from '../fakeTransport';
import { defaultSettings, makeCard } from '../fakeSeed';
import { setAtPath } from '../jsonPath';
import { runOptimistic } from '../optimistic';
import { createTools, type Tools } from '../tools';
import type { Card, CardDetail, PanelSettings, Release } from '../types';

function portsFor<S>(get: () => S, set: (next: S) => void) {
  return { get, set, onError: () => {} };
}

describe('чистые утилиты состояния', () => {
  it('moveInList moves within and between columns, before an anchor', () => {
    const cards: Card[] = [makeCard('a', 'todo'), makeCard('b', 'todo'), makeCard('c', 'review')];
    expect(moveInList(cards, 'a', 'todo', 'b').map((card) => card.id)).toEqual(['a', 'b', 'c']);
    expect(moveInList(cards, 'c', 'todo', 'b').map((card) => card.id)).toEqual(['a', 'c', 'b']);
    expect(moveInList(cards, 'a', 'done').find((card) => card.id === 'a')?.column).toBe('done');
    expect(moveInList(cards, 'nope', 'todo')).toBe(cards);
  });

  it('setAtPath writes a nested key without mutating the source', () => {
    const settings = defaultSettings();
    const next = setAtPath(settings, 'board.mode', 'release');
    expect(next.board.mode).toBe('release');
    expect(settings.board.mode).toBe('kanban');
    expect(setAtPath(settings, 'board.unknown.deep', true)).toBe(settings);
  });
});

describe('действия через инструменты', () => {
  let fake: FakeTransport;
  let tools: Tools;

  beforeEach(() => {
    fake = createFakeTransport();
    tools = createTools(fake);
  });

  it('moveCardAction moves optimistically and keeps the server column', async () => {
    let cards: Card[] = fake.snapshot().cards;
    const action = moveCardAction(tools, { id: 'k4702', column: 'todo' });
    await runOptimistic(action, portsFor(() => cards, (next) => { cards = next; }));
    expect(cards.find((card) => card.id === 'k4702')?.column).toBe('todo');
    expect(fake.snapshot().cards.find((card) => card.id === 'k4702')?.column).toBe('todo');
  });

  it('moveCardAction rolls back when the tool rejects', async () => {
    const cards: Card[] = fake.snapshot().cards;
    fake.failNext('card_move', new ToolError({ code: 'validation', message: 'нельзя' }));
    let state = cards;
    const action = moveCardAction(tools, { id: 'k4702', column: 'todo' });
    await expect(runOptimistic(action, portsFor(() => state, (next) => { state = next; }))).rejects.toMatchObject({ code: 'validation' });
    expect(state.find((card) => card.id === 'k4702')?.column).toBe('triage');
  });

  it('changeSettingAction patches the tree and reconciles', async () => {
    let settings: PanelSettings = (await tools.settingShow()).settings;
    const action = changeSettingAction(tools, { key: 'board.mode', value: 'release' });
    const result = await runOptimistic(action, portsFor(() => settings, (next) => { settings = next; }));
    expect(result.newValue).toBe('release');
    expect(settings.board.mode).toBe('release');
    expect((await tools.settingShow({ key: 'board.mode' })).value).toBe('release');
  });

  it('createCardAction replaces the pending card with the server one', async () => {
    let cards: Card[] = [];
    const action = createCardAction(tools, { title: 'Новая', type: 'bug' }, { now: () => '2026-12-17T20:00:00.000Z' });
    const created = await runOptimistic(action, portsFor(() => cards, (next) => { cards = next; }));
    expect(created.id).toBe('k4900');
    expect(cards.map((card) => card.id)).toEqual(['k4900']);
  });

  it('comment + ack actions keep the drawer state consistent', async () => {
    let detail: CardDetail = await tools.cardShow({ id: 'k4687' });
    const comment = addCommentAction(tools, { id: 'k4687', text: 'Проверь', requiresAck: true }, { now: () => '2026-12-17T20:00:00.000Z' });
    const { commentId } = await runOptimistic(comment, portsFor(() => detail, (next) => { detail = next; }));
    expect(detail.comments.some((item) => item.id === commentId)).toBe(true);

    const ack = ackCommentAction(tools, { id: 'k4687', commentId });
    await runOptimistic(ack, portsFor(() => detail, (next) => { detail = next; }));
    expect(detail.comments.find((item) => item.id === commentId)?.ackPending).toEqual([]);
  });

  it('blockReleaseAction flips the release and reconciles', async () => {
    let releases: Release[] = [await tools.releaseShow()];
    const action = blockReleaseAction(tools, { release: 'rel-1', blocked: true, reason: 'ждём CI' });
    await runOptimistic(action, portsFor(() => releases, (next) => { releases = next; }));
    expect(releases[0]).toMatchObject({ blocked: true, blockReason: 'ждём CI' });
    expect((await tools.releaseShow()).blocked).toBe(true);
  });
});