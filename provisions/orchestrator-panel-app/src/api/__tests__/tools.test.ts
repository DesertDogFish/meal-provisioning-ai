import { beforeEach, describe, expect, it } from 'vitest';
import { createFakeTransport, type FakeTransport } from '../fakeTransport';
import { createTools, type Tools } from '../tools';

let fake: FakeTransport;
let tools: Tools;

beforeEach(() => {
  fake = createFakeTransport();
  tools = createTools(fake);
});

describe('card_*', () => {
  it('card_find filters by column, query and limit', async () => {
    expect(await tools.cardFind({ column: 'triage' })).toHaveLength(1);
    expect(await tools.cardFind({ query: 'плагин' })).toHaveLength(1);
    expect(await tools.cardFind({ limit: 2 })).toHaveLength(2);
    expect(await tools.cardFind({ column: 'done' })).toMatchObject([{ id: 'k4690', status: 'done' }]);
  });

  it('card_find summaries carry children and ack counts', async () => {
    const [epic] = await tools.cardFind({ query: 'EPIC' });
    expect(epic.childrenCount).toBe(2);
    const [child] = await tools.cardFind({ column: 'in_progress' });
    expect(child.ackPending).toBeGreaterThanOrEqual(0);
  });

  it('card_show returns comments, children and events', async () => {
    const detail = await tools.cardShow({ id: 'k4618' });
    expect(detail.id).toBe('k4618');
    expect(detail.children.map((child) => child.id)).toEqual(['k4687', 'k4691']);
    expect(detail.comments).toEqual([]);

    const busy = await tools.cardShow({ id: 'k4687' });
    expect(busy.comments).toHaveLength(1);
    expect(busy.events.length).toBeGreaterThan(0);
  });

  it('card_show of a missing card gives a hint with card_find', async () => {
    const error = await tools.cardShow({ id: 'k9999' }).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'not_found', serverCode: 'CARD_NOT_FOUND' });
    expect(String((error as { hint?: string }).hint)).toContain('card_find');
  });

  it('card_create puts the card in Triage and records the event', async () => {
    const created = await tools.cardCreate({ title: 'Починить флейк', type: 'ci', priority: 'P1' });
    expect(created.id).toBe('k4900');
    expect(created.column).toBe('triage');
    expect(created.priority).toBe('P1');
    expect(await tools.cardFind({ query: 'Починить флейк' })).toHaveLength(1);
    const events = await tools.logTail({ since: 99 });
    expect(events.some((event) => event.kind === 'card_created' && event.cardId === 'k4900')).toBe(true);
  });

  it('card_change applies the patch and returns the card', async () => {
    const changed = await tools.cardChange({ id: 'k4702', patch: { priority: 'P0', note: 'уточнено' } });
    expect(changed.priority).toBe('P0');
    expect(changed.note).toBe('уточнено');
  });

  it('card_comment + card_ack close the requires_ack round', async () => {
    const { commentId } = await tools.cardComment({ id: 'k4687', text: 'Проверь числа', requiresAck: true });
    let detail = await tools.cardShow({ id: 'k4687' });
    expect(detail.comments.find((comment) => comment.id === commentId)).toMatchObject({ requiresAck: true });

    const ack = await tools.cardAck({ id: 'k4687', commentId });
    expect(ack.ackPending).toEqual([]);
    detail = await tools.cardShow({ id: 'k4687' });
    expect(detail.comments.find((comment) => comment.id === commentId)?.acks).toContain('lead');
  });

  it('card_move moves the card and respects board rules', async () => {
    const moved = await tools.cardMove({ id: 'k4702', column: 'todo' });
    expect(moved).toMatchObject({ from: 'triage', to: 'todo' });
    expect((await tools.cardFind({ column: 'todo' })).some((card) => card.id === 'k4702')).toBe(true);

    await tools.settingChange({ key: 'board.intakeOpen', value: false });
    await expect(tools.cardMove({ id: 'k4705', column: 'triage' })).resolves.toBeTruthy();
    const error = await tools.cardMove({ id: 'k4705', column: 'todo' }).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'validation', serverCode: 'MOVE_REJECTED' });
  });

  it('card_status changes status and reason', async () => {
    const result = await tools.cardStatus({ id: 'k4687', status: 'blocked', reason: 'manual' });
    expect(result.status).toBe('blocked');
    expect((await tools.cardFind({ status: 'blocked' })).map((card) => card.id)).toContain('k4687');
  });
});

describe('epic_*', () => {
  it('epic_children returns children in order', async () => {
    const children = await tools.epicChildren({ parent: 'k4618' });
    expect(children.map((child) => child.id)).toEqual(['k4687', 'k4691']);
  });

  it('epic_stack locks a child until the previous one reaches Pre-release', async () => {
    const stack = await tools.epicStack({ parent: 'k4618' });
    expect(stack[0]).toMatchObject({ cardId: 'k4687', order: 1, locked: false });
    expect(stack[1]).toMatchObject({ cardId: 'k4691', order: 2, locked: true });
    expect(stack[1].lockReason).toContain('Pre-release');
  });

  it('epic_reorder rewrites the order', async () => {
    const stack = await tools.epicReorder({ parent: 'k4618', order: ['k4691', 'k4687'] });
    expect(stack.map((child) => child.cardId)).toEqual(['k4691', 'k4687']);
    expect(stack[0].order).toBe(1);
  });
});

describe('flow_event', () => {
  it('moves the card along the flow', async () => {
    const started = await tools.flowEvent({ card: 'k4705', event: 'start' });
    expect(started).toMatchObject({ from: 'todo', to: 'in_progress' });
    const accepted = await tools.flowEvent({ card: 'k4705', event: 'accept', decision: true });
    expect(accepted.to).toBe('review');
  });

  it('asks for a decision on a manual owner step', async () => {
    await tools.settingChange({ key: 'flow.manualMode', value: true });
    const error = await tools.flowEvent({ card: 'k4705', event: 'accept' }).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'needs_decision', serverCode: 'NEEDS_DECISION' });
    expect((error as { details?: Record<string, unknown> }).details?.state).toBe('todo');
  });

  it('decision false returns the card to work', async () => {
    await tools.settingChange({ key: 'flow.manualMode', value: true });
    const result = await tools.flowEvent({ card: 'k4705', event: 'accept', decision: false });
    expect(result.to).toBe('in_progress');
  });
});
