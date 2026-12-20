/* Тонкая обёртка над инструментами плагина (Приложение K): конверт -> доменное значение.
   Бизнес-логики здесь нет - только разбор {ok:true,...} и имена полей контракта.
   Ошибка сервера превращается в ToolError с сохранённым кодом и подсказкой. */

import { errorFromEnvelope, malformedError } from './errors';
import type { ToolTransport } from './transport';
import type {
  CardAckArgs, CardChangeArgs, CardCommentArgs, CardCreateArgs, CardFindArgs, CardMoveArgs,
  CardStatusArgs, EpicReorderArgs, FlowEventArgs, FlowEventResult, LogTailArgs, MetricShowArgs,
  ReleaseBlockArgs, ReleaseCancelArgs, ReleaseChecksArgs, ReleaseCreateArgs, ReleasePushArgs,
  ReleaseScopeArgs, ReleaseShowArgs, SettingChangeArgs, SettingChangeResult, SettingShowArgs,
  SuccessEnvelope, ToolArgs, ToolEnvelope, ToolName,
} from './toolContract';
import {
  CARD_STATUSES,
  COLUMN_IDS,
  type Card,
  type CardDetail,
  type CardStatus,
  type CardSummary,
  type CheckRun,
  type ColumnId,
  type Comment,
  type EpicChild,
  type EventEnvelope,
  type JsonValue,
  type MetricsSummary,
  type PanelSettings,
  type PoolModel,
  type Release,
  type ReleasePushResult,
  type TickReport,
} from './types';

export interface Tools {
  cardFind(args?: CardFindArgs): Promise<CardSummary[]>;
  cardShow(args: { id: string }): Promise<CardDetail>;
  cardCreate(args: CardCreateArgs): Promise<Card>;
  cardChange(args: CardChangeArgs): Promise<Card>;
  cardComment(args: CardCommentArgs): Promise<{ commentId: string; eventId: number | null }>;
  cardAck(args: CardAckArgs): Promise<{ ackPending: string[] }>;
  cardMove(args: CardMoveArgs): Promise<{ from: ColumnId; to: ColumnId; eventId: number }>;
  cardStatus(args: CardStatusArgs): Promise<{ status: CardStatus; eventId: number }>;
  epicChildren(args: { parent: string }): Promise<CardSummary[]>;
  epicStack(args: { parent: string }): Promise<EpicChild[]>;
  epicReorder(args: EpicReorderArgs): Promise<EpicChild[]>;
  flowEvent(args: FlowEventArgs): Promise<FlowEventResult>;
  releaseCreate(args?: ReleaseCreateArgs): Promise<Release>;
  releaseScope(args: ReleaseScopeArgs): Promise<Release>;
  releaseShow(args?: ReleaseShowArgs): Promise<Release>;
  releaseChecks(args: ReleaseChecksArgs): Promise<CheckRun[]>;
  releasePush(args: ReleasePushArgs): Promise<ReleasePushResult>;
  releaseBlock(args: ReleaseBlockArgs): Promise<Release>;
  releaseCancel(args: ReleaseCancelArgs): Promise<Release>;
  poolShow(): Promise<PoolModel[]>;
  settingShow(args?: SettingShowArgs): Promise<{ settings: PanelSettings; key: string | null; value: JsonValue | null }>;
  settingChange(args: SettingChangeArgs): Promise<SettingChangeResult>;
  metricShow(args?: MetricShowArgs): Promise<MetricsSummary>;
  logTail(args?: LogTailArgs): Promise<EventEnvelope[]>;
  tickReport(): Promise<TickReport>;
}

function okOrThrow(envelope: ToolEnvelope): SuccessEnvelope {
  if (envelope.ok) return envelope;
  throw errorFromEnvelope(envelope);
}

function pick<T>(envelope: SuccessEnvelope, key: string): T {
  if (!(key in envelope)) throw malformedError('Ответ инструмента без поля ' + key);
  return envelope[key] as T;
}

function pickOr<T>(envelope: SuccessEnvelope, key: string, fallback: T): T {
  return key in envelope ? (envelope[key] as T) : fallback;
}

function numberField(envelope: SuccessEnvelope, key: string): number {
  const value = envelope[key];
  if (typeof value !== 'number') throw malformedError('Ответ инструмента без числового поля ' + key);
  return value;
}

function optionalNumber(envelope: SuccessEnvelope, key: string): number | null {
  const value = envelope[key];
  return typeof value === 'number' ? value : null;
}

function columnField(envelope: SuccessEnvelope, key: string): ColumnId {
  const value = envelope[key];
  if (typeof value !== 'string' || !(COLUMN_IDS as readonly string[]).includes(value)) {
    throw malformedError('Ответ инструмента с неизвестной колонкой в поле ' + key);
  }
  return value as ColumnId;
}

function statusField(envelope: SuccessEnvelope, key: string): CardStatus {
  const value = envelope[key];
  if (typeof value !== 'string' || !(CARD_STATUSES as readonly string[]).includes(value)) {
    throw malformedError('Ответ инструмента с неизвестным статусом в поле ' + key);
  }
  return value as CardStatus;
}

export function createTools(transport: ToolTransport): Tools {
  const call = <K extends ToolName>(name: K, args: ToolArgs<K>) => transport.call(name, args);

  return {
    async cardFind(args = {}) {
      return pick(okOrThrow(await call('card_find', args)), 'cards');
    },

    async cardShow(args) {
      const envelope = okOrThrow(await call('card_show', args));
      const card = pick<Card>(envelope, 'card');
      return {
        ...card,
        comments: pickOr<Comment[]>(envelope, 'comments', []),
        children: pickOr<CardSummary[]>(envelope, 'children', []),
        events: pickOr<EventEnvelope[]>(envelope, 'events', []),
      };
    },

    async cardCreate(args) {
      return pick(okOrThrow(await call('card_create', args)), 'card');
    },

    async cardChange(args) {
      return pick(okOrThrow(await call('card_change', args)), 'card');
    },

    async cardComment(args) {
      const envelope = okOrThrow(await call('card_comment', args));
      return { commentId: pick<string>(envelope, 'commentId'), eventId: optionalNumber(envelope, 'event') };
    },

    async cardAck(args) {
      const envelope = okOrThrow(await call('card_ack', args));
      return { ackPending: pickOr<string[]>(envelope, 'ackPending', []) };
    },

    async cardMove(args) {
      const envelope = okOrThrow(await call('card_move', args));
      return { from: columnField(envelope, 'from'), to: columnField(envelope, 'to'), eventId: numberField(envelope, 'event') };
    },

    async cardStatus(args) {
      const envelope = okOrThrow(await call('card_status', args));
      return { status: statusField(envelope, 'status'), eventId: numberField(envelope, 'event') };
    },

    async epicChildren(args) {
      return pick(okOrThrow(await call('epic_children', args)), 'children');
    },

    async epicStack(args) {
      return pick(okOrThrow(await call('epic_stack', args)), 'stack');
    },

    async epicReorder(args) {
      return pick(okOrThrow(await call('epic_reorder', args)), 'stack');
    },

    async flowEvent(args) {
      const envelope = okOrThrow(await call('flow_event', args));
      const from = pick<string>(envelope, 'from');
      const to = pick<string>(envelope, 'to');
      return { from, to, eventId: numberField(envelope, 'event') };
    },

    async releaseCreate(args = {}) {
      return pick(okOrThrow(await call('release_create', args)), 'release');
    },

    async releaseScope(args) {
      return pick(okOrThrow(await call('release_scope', args)), 'release');
    },

    async releaseShow(args = {}) {
      return pick(okOrThrow(await call('release_show', args)), 'release');
    },

    async releaseChecks(args) {
      return pick(okOrThrow(await call('release_checks', args)), 'checks');
    },

    async releasePush(args) {
      const envelope = okOrThrow(await call('release_push', args));
      return { pushed: envelope.pushed === true, prUrl: typeof envelope.prUrl === 'string' ? envelope.prUrl : null };
    },

    async releaseBlock(args) {
      return pick(okOrThrow(await call('release_block', args)), 'release');
    },

    async releaseCancel(args) {
      return pick(okOrThrow(await call('release_cancel', args)), 'release');
    },

    async poolShow() {
      return pick(okOrThrow(await call('pool_show', {})), 'models');
    },

    async settingShow(args = {}) {
      const envelope = okOrThrow(await call('setting_show', args));
      return {
        settings: pick<PanelSettings>(envelope, 'settings'),
        key: typeof envelope.key === 'string' ? envelope.key : null,
        value: envelope.value ?? null,
      };
    },

    async settingChange(args) {
      const envelope = okOrThrow(await call('setting_change', args));
      return { key: pick<string>(envelope, 'key'), oldValue: envelope.old ?? null, newValue: envelope.new ?? null };
    },

    async metricShow(args = {}) {
      return pick(okOrThrow(await call('metric_show', args)), 'metrics');
    },

    async logTail(args = {}) {
      return pick(okOrThrow(await call('log_tail', args)), 'events');
    },

    async tickReport() {
      return pick(okOrThrow(await call('tick_report', {})), 'tick');
    },
  };
}