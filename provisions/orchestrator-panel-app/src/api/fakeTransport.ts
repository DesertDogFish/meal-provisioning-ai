/* Фейковый транспорт слоя данных: те же инструменты и конверты, что у плагина,
   но состояние в памяти. Нужен тестам (все инструменты, ошибки, офлайн) и демо-панели
   без установленного плагина. Ответы сериализуются как по проводу: undefined не доезжает. */

import { offlineError, ToolError } from './errors';
import { createSeed, makeCard, type FakePanelSeed } from './fakeSeed';
import { getAtPath, setAtPath } from './jsonPath';
import type { ToolTransport } from './transport';
import type { ErrorEnvelope, ToolArgs, ToolEnvelope, ToolName } from './toolContract';
import type {
  Card, CardDetail, CardSummary, CheckRun, ColumnId, Comment, EpicChild, EventEnvelope,
  JsonObject, JsonValue, MetricsSummary, Release,
} from './types';

/* ---------- состояние ---------- */

export interface FakeCall {
  name: ToolName;
  args: unknown;
}

export interface FakeTransport extends ToolTransport {
  setOffline(offline: boolean): void;
  failNext(name: ToolName, error: ToolError): void;
  pushEvent(input: Partial<EventEnvelope> & { kind: string }): EventEnvelope;
  snapshot(): FakePanelSeed;
  calls(): readonly FakeCall[];
}

/* ---------- сериализация и конверты ---------- */

function wire(value: unknown): JsonValue {
  const parsed: unknown = JSON.parse(JSON.stringify(value));
  return parsed as JsonValue;
}

function ok(fields: JsonObject = {}): ToolEnvelope {
  return { ok: true, ...fields } as ToolEnvelope;
}

function fail(code: string, message: string, hint?: string, extra: JsonObject = {}): ToolEnvelope {
  const envelope: ErrorEnvelope = { ok: false, code, message, ...extra };
  if (hint) envelope.hint = hint;
  return envelope;
}

function nowIso(): string {
  return new Date().toISOString();
}

function toSummary(card: Card, all: Card[], comments: Record<string, Comment[]>): CardSummary {
  const list = comments[card.id] ?? [];
  return {
    id: card.id,
    title: card.title,
    column: card.column,
    type: card.type,
    priority: card.priority,
    status: card.status,
    statusReason: card.statusReason,
    complexity: card.complexity,
    estimateMin: card.estimateMin,
    agent: card.agent,
    model: card.model,
    releaseId: card.releaseId,
    parentId: card.parentId,
    updatedAt: card.updatedAt,
    childrenCount: all.filter((item) => item.parentId === card.id).length,
    ackPending: list.reduce((sum, comment) => sum + comment.ackPending.length, 0),
  };
}

/* ---------- фейковый транспорт ---------- */

export function createFakeTransport(seed: FakePanelSeed = createSeed()): FakeTransport {
  const state: FakePanelSeed = JSON.parse(JSON.stringify(seed)) as FakePanelSeed;
  const failures = new Map<ToolName, ToolError[]>();
  const log: FakeCall[] = [];
  let offline = false;

  const findCard = (id: string): Card | undefined => state.cards.find((card) => card.id === id);
  const findRelease = (id: string): Release | undefined => state.releases.find((release) => release.id === id);

  const pushEvent = (input: Partial<EventEnvelope> & { kind: string }): EventEnvelope => {
    const event: EventEnvelope = {
      id: state.nextEventId++,
      ts: nowIso(),
      kind: input.kind,
      cardId: input.cardId ?? null,
      agent: input.agent ?? null,
      model: input.model ?? null,
      actor: input.actor ?? 'user',
      expId: input.expId ?? null,
      arm: input.arm ?? null,
      payload: input.payload ?? {},
      rulesVersion: input.rulesVersion ?? 'fake',
    };
    state.events.push(event);
    return event;
  };

  const notFound = (id: string): ToolEnvelope =>
    fail('CARD_NOT_FOUND', id + ' не найдена', 'Похожие: ' + (state.cards.map((card) => card.id).slice(0, 3).join(', ') || 'нет') + ' - попробуй card_find({query:"' + id + '"})');

  const handlers: { [K in ToolName]: (args: ToolArgs<K>) => ToolEnvelope } = {
    card_find: (args) => {
      const query = args.query?.toLowerCase();
      const found = state.cards
        .filter((card) => !args.column || card.column === args.column)
        .filter((card) => !args.status || card.status === args.status)
        .filter((card) => !args.type || card.type === args.type)
        .filter((card) => !args.agent || card.agent === args.agent)
        .filter((card) => !args.model || card.model === args.model)
        .filter((card) => !args.release || card.releaseId === args.release)
        .filter((card) => !args.tag || card.tags.includes(args.tag))
        .filter((card) => !args.parent || card.parentId === args.parent)
        .filter((card) => !query || [card.id, card.title, card.note, card.agent ?? '', card.model ?? ''].join(' ').toLowerCase().includes(query))
        .slice(0, args.limit ?? 50);
      const summaries = found.map((card) => toSummary(card, state.cards, state.comments));
      return ok({ cards: wire(summaries), message: 'Найдено карточек: ' + summaries.length });
    },

    card_show: (args) => {
      const card = findCard(args.id);
      if (!card) return notFound(args.id);
      const detail: CardDetail = {
        ...card,
        comments: state.comments[card.id] ?? [],
        children: state.cards.filter((item) => item.parentId === card.id).map((item) => toSummary(item, state.cards, state.comments)),
        events: state.events.filter((event) => event.cardId === card.id),
      };
      return ok({ card: wire(card), comments: wire(detail.comments), children: wire(detail.children), events: wire(detail.events) });
    },

    card_create: (args) => {
      const card: Card = makeCard('k' + state.nextCardNo++, args.column ?? 'triage', {
        title: args.title,
        type: args.type,
        priority: args.priority ?? 'P2',
        note: args.note ?? '',
        parentId: args.parent ?? null,
        orderNo: args.orderNo ?? null,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      });
      state.cards.unshift(card);
      const event = pushEvent({ kind: 'card_created', cardId: card.id, payload: { column: card.column } });
      return ok({ card: wire(card), event: event.id, message: 'Создана ' + card.id + ' в ' + card.column });
    },

    card_change: (args) => {
      const card = findCard(args.id);
      if (!card) return notFound(args.id);
      Object.assign(card, args.patch, { updatedAt: nowIso() });
      const event = pushEvent({ kind: 'card_updated', cardId: card.id, payload: wire(args.patch) as JsonObject });
      return ok({ card: wire(card), event: event.id });
    },

    card_comment: (args) => {
      const card = findCard(args.id);
      if (!card) return notFound(args.id);
      const comment: Comment = {
        id: 'c' + state.nextCommentNo++,
        cardId: card.id,
        author: 'lead',
        source: 'agent',
        text: args.text,
        requiresAck: args.requiresAck === true,
        acks: [],
        ackPending: args.requiresAck === true ? ['lead'] : [],
        createdAt: nowIso(),
      };
      (state.comments[card.id] ??= []).push(comment);
      const event = pushEvent({ kind: 'comment_added', cardId: card.id, payload: { commentId: comment.id, requiresAck: comment.requiresAck } });
      return ok({ commentId: comment.id, event: event.id });
    },

    card_ack: (args) => {
      const card = findCard(args.id);
      if (!card) return notFound(args.id);
      const list = state.comments[card.id] ?? [];
      const comment = args.commentId ? list.find((item) => item.id === args.commentId) : list.find((item) => item.ackPending.length > 0);
      if (!comment) return fail('COMMENT_NOT_FOUND', 'Комментарий не найден', 'card_show({id:"' + card.id + '"}) покажет комментарии');
      comment.ackPending = comment.ackPending.filter((name) => name !== 'lead');
      if (!comment.acks.includes('lead')) comment.acks.push('lead');
      const event = pushEvent({ kind: 'comment_ack', cardId: card.id, payload: { commentId: comment.id } });
      return ok({ ackPending: wire(comment.ackPending), event: event.id });
    },

    card_move: (args) => {
      const card = findCard(args.id);
      if (!card) return notFound(args.id);
      const from = card.column;
      if (from === 'archive') return fail('MOVE_REJECTED', 'Из Archive карточки не возвращаются');
      if (args.column === 'archive' && from !== 'done') return fail('MOVE_REJECTED', 'В Archive переносятся только карточки из Done');
      if (from === 'triage' && !state.settings.board.intakeOpen) return fail('MOVE_REJECTED', 'Приём из Triage закрыт', 'Включи «Приём из Triage», чтобы забрать карточку');
      state.cards = state.cards.filter((item) => item.id !== card.id);
      card.column = args.column;
      card.updatedAt = nowIso();
      const beforeIndex = args.beforeId ? state.cards.findIndex((item) => item.id === args.beforeId) : -1;
      if (beforeIndex >= 0) state.cards.splice(beforeIndex, 0, card);
      else state.cards.push(card);
      const event = pushEvent({ kind: 'manual_move', cardId: card.id, payload: { from, to: args.column, reason: args.reason ?? null } });
      return ok({ from: wire(from), to: wire(args.column), event: event.id });
    },

    card_status: (args) => {
      const card = findCard(args.id);
      if (!card) return notFound(args.id);
      card.status = args.status;
      card.statusReason = args.reason ?? null;
      card.updatedAt = nowIso();
      const event = pushEvent({ kind: 'status_change', cardId: card.id, payload: { status: card.status, reason: card.statusReason } });
      return ok({ status: wire(card.status), event: event.id });
    },

    epic_children: (args) => {
      const children = state.cards
        .filter((card) => card.parentId === args.parent)
        .sort((a, b) => (a.orderNo ?? 0) - (b.orderNo ?? 0))
        .map((card) => toSummary(card, state.cards, state.comments));
      return ok({ children: wire(children) });
    },

    epic_stack: (args) => {
      const children = state.cards
        .filter((card) => card.parentId === args.parent)
        .sort((a, b) => (a.orderNo ?? 0) - (b.orderNo ?? 0));
      const stack: EpicChild[] = children.map((card, index) => {
        const prev = index > 0 ? children[index - 1] : null;
        const locked = prev !== null && prev.column !== 'pre_release';
        return {
          cardId: card.id,
          order: card.orderNo ?? index + 1,
          locked,
          ...(locked ? { lockReason: 'Доступно после перехода ' + (prev?.id ?? '') + ' в Pre-release' } : {}),
        };
      });
      return ok({ stack: wire(stack) });
    },

    epic_reorder: (args) => {
      args.order.forEach((cardId, index) => {
        const card = findCard(cardId);
        if (card) card.orderNo = index + 1;
      });
      const event = pushEvent({ kind: 'order_changed', cardId: args.parent, payload: { order: wire(args.order) } });
      const stack = handlers.epic_stack({ parent: args.parent });
      return ok({ ...(stack as JsonObject), event: event.id });
    },

    flow_event: (args) => {
      const card = findCard(args.card);
      if (!card) return notFound(args.card);
      if (args.decision === undefined && state.settings.flow.manualMode) {
        return fail('NEEDS_DECISION', 'Нужно решение оркестратора: принять или вернуть', 'flow_event({decision:true}) принимает, false возвращает', {
          state: wire(card.column),
          checks: wire([{ id: 'report-numbers', ok: true }]),
        });
      }
      const from = card.column;
      const to = flowTarget(args.event, card, args.decision);
      card.column = to;
      card.updatedAt = nowIso();
      if (args.event === 'start') card.status = 'running';
      if (args.event === 'accept') card.status = 'waiting';
      if (args.event === 'block') { card.status = 'blocked'; card.blockedReason = 'flow_event block'; }
      if (args.event === 'done') { card.status = 'done'; card.doneAt = nowIso(); }
      const event = pushEvent({ kind: 'flow_transition', cardId: card.id, payload: { from, to, event: args.event } });
      return ok({ from: wire(from), to: wire(to), event: event.id });
    },

    release_create: (args) => {
      const id = 'rel-' + state.nextReleaseNo++;
      const release: Release = {
        id,
        name: args.name ?? id,
        sourceBranch: args.sourceBranch ?? state.settings.release.sourceBranch,
        releaseBranch: args.releaseBranch ?? state.settings.release.branchPattern.replace('{name}', id),
        targetBranch: args.targetBranch ?? state.settings.release.targetBranch,
        status: 'preparing',
        cards: [],
        checks: [],
        prUrl: null,
        blocked: false,
        blockReason: null,
        scopeLockedAt: null,
        createdAt: nowIso(),
        pushedAt: null,
      };
      state.releases.push(release);
      const event = pushEvent({ kind: 'release_created', payload: { release: id } });
      return ok({ release: wire(release), event: event.id });
    },

    release_scope: (args) => {
      const release = findRelease(args.release);
      if (!release) return fail('RELEASE_NOT_FOUND', 'Релиз ' + args.release + ' не найден');
      for (const cardId of args.cards) {
        const card = findCard(cardId);
        if (!card) return notFound(cardId);
        if (card.releaseId && card.releaseId !== release.id) {
          return fail('RELEASE_SCOPE_BUSY', cardId + ' уже в релизе ' + card.releaseId, 'Сними карточку с прошлого релиза');
        }
      }
      for (const cardId of args.cards) {
        const card = findCard(cardId);
        if (!card) continue;
        card.releaseId = release.id;
        if (!release.cards.includes(cardId)) release.cards.push(cardId);
      }
      const event = pushEvent({ kind: 'release_add', payload: { release: release.id, cards: wire(args.cards) } });
      return ok({ release: wire(release), event: event.id });
    },

    release_show: (args) => {
      const release = args.release ? findRelease(args.release) : state.releases[0];
      if (!release) return fail('RELEASE_NOT_FOUND', 'Релизов пока нет', 'Создай: release_create({sourceBranch:"dev"})');
      return ok({ release: wire(release) });
    },

    release_checks: (args) => {
      const release = findRelease(args.release);
      if (!release) return fail('RELEASE_NOT_FOUND', 'Релиз ' + args.release + ' не найден');
      if (!release.scopeLockedAt) return fail('RELEASE_NOT_LOCKED', 'Скоуп релиза не закреплён', 'Все карточки релиза должны быть в Pre-release');
      if (release.blocked) return fail('RELEASE_BLOCKED', 'Мержи заблокированы: ' + (release.blockReason ?? 'без причины'));
      const checks: CheckRun[] = state.settings.release.checks.map((check) => ({
        name: check.name, ok: true, numbers: { passed: 120, failed: 0 }, at: nowIso(),
      }));
      release.checks = checks;
      const event = pushEvent({ kind: 'gate_run', payload: { release: release.id, checks: wire(checks) } });
      return ok({ checks: wire(checks), event: event.id });
    },

    release_push: (args) => {
      const release = findRelease(args.release);
      if (!release) return fail('RELEASE_NOT_FOUND', 'Релиз ' + args.release + ' не найден');
      if (args.confirm !== true) return fail('NEEDS_CONFIRM', 'Пуш релиза требует подтверждения', 'release_push({release:"' + args.release + '", confirm:true})');
      if (!release.checks.length || release.checks.some((check) => !check.ok)) return fail('RELEASE_CHECKS_RED', 'Проверки релиза не зелёные', 'Сначала release_checks');
      release.status = 'pushing';
      release.pushedAt = nowIso();
      release.prUrl = 'https://github.com/example/meal-provisioning/pull/' + release.id;
      const event = pushEvent({ kind: 'push', payload: { release: release.id } });
      return ok({ pushed: true, prUrl: wire(release.prUrl), event: event.id });
    },

    release_block: (args) => {
      const release = findRelease(args.release);
      if (!release) return fail('RELEASE_NOT_FOUND', 'Релиз ' + args.release + ' не найден');
      release.blocked = args.blocked;
      release.blockReason = args.blocked ? (args.reason ?? 'мержи заблокированы') : null;
      const event = pushEvent({ kind: 'release_block', payload: { release: release.id, blocked: args.blocked } });
      return ok({ release: wire(release), event: event.id });
    },

    release_cancel: (args) => {
      const release = findRelease(args.release);
      if (!release) return fail('RELEASE_NOT_FOUND', 'Релиз ' + args.release + ' не найден');
      if (args.confirm !== true) return fail('NEEDS_CONFIRM', 'Отмена релиза требует подтверждения', 'release_cancel({release:"' + args.release + '", confirm:true})');
      release.status = 'cancelled';
      const event = pushEvent({ kind: 'release_cancelled', payload: { release: release.id } });
      return ok({ release: wire(release), event: event.id });
    },

    pool_show: () => ok({ models: wire(state.pool) }),

    setting_show: (args) => {
      const settingsJson = wire(state.settings) as JsonObject;
      if (!args.key) return ok({ settings: wire(state.settings), key: null, value: null });
      const value = getAtPath(settingsJson, args.key);
      if (value === undefined) return fail('SETTING_UNKNOWN', 'Ключ ' + args.key + ' не найден', 'setting_show() покажет всё дерево');
      return ok({ settings: wire(state.settings), key: wire(args.key), value: wire(value) });
    },

    setting_change: (args) => {
      const settingsJson = wire(state.settings) as JsonObject;
      const old = getAtPath(settingsJson, args.key);
      if (old === undefined) return fail('SETTING_UNKNOWN', 'Ключ ' + args.key + ' не найден', 'setting_show() покажет всё дерево');
      if (typeof old !== typeof args.value) {
        return fail('VALIDATION', 'Тип значения не совпадает: ожидается ' + typeof old, 'Ключ ' + args.key + ' принимает ' + typeof old);
      }
      state.settings = setAtPath(state.settings, args.key, args.value);
      const event = pushEvent({ kind: 'settings_change', payload: { key: args.key, old: wire(old), new: wire(args.value), ownerInstruction: args.ownerInstruction ?? null } });
      return ok({ key: wire(args.key), old: wire(old), new: wire(args.value), event: event.id });
    },

    metric_show: (args) => {
      const metrics: MetricsSummary = { ...state.metrics };
      if (args.from) metrics.from = args.from;
      if (args.to) metrics.to = args.to;
      return ok({ metrics: wire(metrics) });
    },

    log_tail: (args) => {
      const events = state.events
        .filter((event) => args.since === undefined || event.id > args.since)
        .filter((event) => !args.kind || event.kind === args.kind)
        .filter((event) => !args.card || event.cardId === args.card)
        .sort((a, b) => a.id - b.id)
        .slice(0, args.limit ?? 50);
      return ok({ events: wire(events) });
    },

    tick_report: () => ok({ tick: wire(state.tick) }),
  };

  const call = async <K extends ToolName>(name: K, args: ToolArgs<K>): Promise<ToolEnvelope> => {
    log.push({ name, args });
    const queued = failures.get(name);
    const injected = queued?.shift();
    if (injected) throw injected;
    if (offline) throw offlineError();
    return handlers[name](args);
  };

  return {
    call,
    setOffline(value) { offline = value; },
    failNext(name, error) {
      const queue = failures.get(name) ?? [];
      queue.push(error);
      failures.set(name, queue);
    },
    pushEvent,
    snapshot() { return JSON.parse(JSON.stringify(state)) as FakePanelSeed; },
    calls() { return log; },
  };
}

function flowTarget(event: string, card: Card, decision?: boolean): ColumnId {
  switch (event) {
    case 'start':
      return 'in_progress';
    case 'accept':
      return decision === false ? 'in_progress' : 'review';
    case 'return':
      return 'in_progress';
    case 'block':
      return card.column;
    case 'push':
      return 'pre_release';
    case 'done':
      return 'done';
    default:
      return card.column;
  }
}