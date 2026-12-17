/* Действия панели из Приложения J как оптимистичные операции: патч состояния,
   вызов инструмента, сверка с ответом. При ошибке runOptimistic откатывает патч.
   Действия, где решение принимает сервер (flow_event, release_push), не патчатся -
   их вызывает вызывающий код напрямую и ждёт ответа. */

import { setAtPath } from './jsonPath';
import type { OptimisticAction } from './optimistic';
import type { CardPatch, SettingChangeArgs, SettingChangeResult } from './toolContract';
import type { Tools } from './tools';
import type {
  Card, CardDetail, Comment, ColumnId, PanelSettings, Release, StatusReason, CardStatus,
} from './types';

export type CardList = Card[];
export type ReleaseList = Release[];

export interface ActionOptions {
  now?: () => string;
}

const isoNow = (): string => new Date().toISOString();

/* ---------- утилиты состояния ---------- */

/** Перенос карточки в списке: смена колонки и позиция перед beforeId. */
export function moveInList(cards: CardList, id: string, column: ColumnId, beforeId?: string): CardList {
  const card = cards.find((item) => item.id === id);
  if (!card) return cards;
  const rest = cards.filter((item) => item.id !== id);
  const moved: Card = { ...card, column };
  if (!beforeId) return [...rest, moved];
  const index = rest.findIndex((item) => item.id === beforeId);
  if (index < 0) return [...rest, moved];
  return [...rest.slice(0, index), moved, ...rest.slice(index)];
}

let pendingSeq = 0;

function pendingId(prefix: string): string {
  pendingSeq += 1;
  return 'pending-' + prefix + '-' + pendingSeq;
}

/* ---------- действия по карточкам ---------- */

export function moveCardAction(
  tools: Tools,
  input: { id: string; column: ColumnId; beforeId?: string },
): OptimisticAction<CardList, { from: ColumnId; to: ColumnId; eventId: number }> {
  return {
    id: 'card-move',
    patch: (cards) => moveInList(cards, input.id, input.column, input.beforeId),
    run: () => tools.cardMove(input),
    reconcile: (cards, result) => cards.map((card) => (card.id === input.id ? { ...card, column: result.to } : card)),
  };
}

export function setCardStatusAction(
  tools: Tools,
  input: { id: string; status: CardStatus; reason?: StatusReason },
): OptimisticAction<CardList, { status: CardStatus; eventId: number }> {
  return {
    id: 'card-status',
    patch: (cards) =>
      cards.map((card) =>
        card.id === input.id ? { ...card, status: input.status, statusReason: input.reason ?? card.statusReason } : card,
      ),
    run: () => tools.cardStatus(input),
    reconcile: (cards, result) =>
      cards.map((card) => (card.id === input.id ? { ...card, status: result.status } : card)),
  };
}

export function changeCardAction(
  tools: Tools,
  input: { id: string; patch: CardPatch },
): OptimisticAction<CardList, Card> {
  return {
    id: 'card-change',
    patch: (cards) =>
      cards.map((card) => (card.id === input.id ? { ...card, ...input.patch } : card)),
    run: () => tools.cardChange(input),
    reconcile: (cards, saved) => cards.map((card) => (card.id === saved.id ? saved : card)),
  };
}

export function createCardAction(
  tools: Tools,
  input: { title: string; type: string; column?: ColumnId; priority?: Card['priority']; note?: string; parent?: string },
  options: ActionOptions = {},
): OptimisticAction<CardList, Card> {
  const now = (options.now ?? isoNow)();
  const tempId = pendingId('card');
  const optimistic: Card = {
    id: tempId,
    title: input.title,
    column: input.column ?? 'triage',
    type: input.type,
    priority: input.priority ?? 'P2',
    status: 'waiting',
    statusReason: null,
    blockedReason: null,
    complexity: null,
    estimateMin: null,
    dueAt: null,
    needsImages: false,
    prUrl: null,
    commitRef: null,
    releaseId: null,
    parentId: input.parent ?? null,
    prevId: null,
    orderNo: null,
    tags: [],
    note: input.note ?? '',
    attachments: [],
    agent: null,
    model: null,
    createdAt: now,
    updatedAt: now,
    doneAt: null,
  };
  return {
    id: 'card-create',
    patch: (cards) => [optimistic, ...cards],
    run: () => tools.cardCreate(input),
    reconcile: (cards, created) => cards.map((card) => (card.id === tempId ? created : card)),
  };
}

/* ---------- действия по drawer ---------- */

export function addCommentAction(
  tools: Tools,
  input: { id: string; text: string; requiresAck?: boolean; author?: string },
  options: ActionOptions = {},
): OptimisticAction<CardDetail, { commentId: string; eventId: number | null }> {
  const now = (options.now ?? isoNow)();
  const tempId = pendingId('comment');
  const requiresAck = input.requiresAck === true;
  const optimistic: Comment = {
    id: tempId,
    cardId: input.id,
    author: input.author ?? 'lead',
    source: 'agent',
    text: input.text,
    requiresAck,
    acks: [],
    ackPending: requiresAck ? ['lead'] : [],
    createdAt: now,
  };
  return {
    id: 'card-comment',
    patch: (detail) => ({ ...detail, comments: [...detail.comments, optimistic] }),
    run: () => tools.cardComment({ id: input.id, text: input.text, requiresAck }),
    reconcile: (detail, result) => ({
      ...detail,
      comments: detail.comments.map((comment) =>
        comment.id === tempId ? { ...comment, id: result.commentId } : comment,
      ),
    }),
  };
}

export function ackCommentAction(
  tools: Tools,
  input: { id: string; commentId: string; me?: string },
): OptimisticAction<CardDetail, { ackPending: string[] }> {
  const me = input.me ?? 'lead';
  return {
    id: 'card-ack',
    patch: (detail) => ({
      ...detail,
      comments: detail.comments.map((comment) =>
        comment.id === input.commentId
          ? { ...comment, acks: [...comment.acks, me], ackPending: comment.ackPending.filter((name) => name !== me) }
          : comment,
      ),
    }),
    run: () => tools.cardAck({ id: input.id, commentId: input.commentId }),
    reconcile: (detail, result) => ({
      ...detail,
      comments: detail.comments.map((comment) =>
        comment.id === input.commentId ? { ...comment, ackPending: result.ackPending } : comment,
      ),
    }),
  };
}

/* ---------- настройки и релизы ---------- */

export function changeSettingAction(
  tools: Tools,
  input: SettingChangeArgs,
): OptimisticAction<PanelSettings, SettingChangeResult> {
  return {
    id: 'setting-change',
    patch: (settings) => setAtPath(settings, input.key, input.value),
    run: () => tools.settingChange(input),
    reconcile: (settings, result) => setAtPath(settings, result.key, result.newValue),
  };
}

export function blockReleaseAction(
  tools: Tools,
  input: { release: string; blocked: boolean; reason?: string },
): OptimisticAction<ReleaseList, Release> {
  return {
    id: 'release-block',
    patch: (releases) =>
      releases.map((release) =>
        release.id === input.release ? { ...release, blocked: input.blocked, blockReason: input.reason ?? null } : release,
      ),
    run: () => tools.releaseBlock(input),
    reconcile: (releases, saved) => releases.map((release) => (release.id === saved.id ? saved : release)),
  };
}