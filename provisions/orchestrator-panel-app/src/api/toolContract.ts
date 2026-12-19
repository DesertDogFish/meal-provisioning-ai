/* Контракты инструментов панели: аргументы и результаты вызовов.
   Канон - tasks/orchestrator-plugin-epic.md Приложение K (список) и Приложение F
   (формат ответа: {ok:true, ...поля, event?, message?} | {ok:false, code, message, hint?}). */

import type {
  Card, CardDetail, CardSummary, CheckRun, EpicChild, EventEnvelope,
  FlowEvent, JsonValue, MetricsSummary, PanelSettings, PoolModel, Priority,
  CardStatus, StatusReason, Release, ReleasePushResult, TickReport, ColumnId,
} from './types';

/* ---------- аргументы инструментов (Приложение K, Приложение F) ---------- */

export interface CardFindArgs {
  query?: string;
  column?: ColumnId;
  status?: CardStatus;
  type?: string;
  agent?: string;
  model?: string;
  release?: string;
  tag?: string;
  parent?: string;
  limit?: number;
}

export interface CardCreateArgs {
  title: string;
  type: string;
  column?: ColumnId;
  priority?: Priority;
  note?: string;
  parent?: string;
  orderNo?: number;
}

export interface CardPatch {
  title?: string;
  column?: ColumnId;
  type?: string;
  priority?: Priority;
  status?: CardStatus;
  statusReason?: StatusReason;
  blockedReason?: string | null;
  complexity?: number | null;
  estimateMin?: number | null;
  dueAt?: string | null;
  needsImages?: boolean;
  note?: string;
  tags?: string[];
  agent?: string | null;
  model?: string | null;
  releaseId?: string | null;
  parentId?: string | null;
  orderNo?: number | null;
}

export interface CardChangeArgs {
  id: string;
  patch: CardPatch;
}

export interface CardCommentArgs {
  id: string;
  text: string;
  requiresAck?: boolean;
}

export interface CardAckArgs {
  id: string;
  commentId?: string;
}

export interface CardMoveArgs {
  id: string;
  column: ColumnId;
  beforeId?: string;
  reason?: string;
}

export interface CardStatusArgs {
  id: string;
  status: CardStatus;
  reason?: StatusReason;
}

export interface EpicReorderArgs {
  parent: string;
  order: string[];
}

export interface FlowEventArgs {
  card: string;
  event: FlowEvent;
  decision?: boolean;
}

export interface FlowEventResult {
  from: string;
  to: string;
  eventId: number;
}

export interface ReleaseCreateArgs {
  name?: string;
  sourceBranch?: string;
  releaseBranch?: string;
  targetBranch?: string;
}

export interface ReleaseScopeArgs {
  release: string;
  cards: string[];
}

export interface ReleaseShowArgs {
  release?: string;
}

export interface ReleaseChecksArgs {
  release: string;
}

export interface ReleasePushArgs {
  release: string;
  confirm?: boolean;
}

export interface ReleaseBlockArgs {
  release: string;
  blocked: boolean;
  reason?: string;
}

export interface ReleaseCancelArgs {
  release: string;
  confirm?: boolean;
}

export interface SettingShowArgs {
  key?: string;
}

export interface SettingChangeArgs {
  key: string;
  value: JsonValue;
  ownerInstruction?: string;
}

export interface SettingChangeResult {
  key: string;
  oldValue: JsonValue;
  newValue: JsonValue;
}

export interface MetricShowArgs {
  from?: string;
  to?: string;
  metrics?: string[];
}

export interface LogTailArgs {
  kind?: string;
  card?: string;
  since?: number;
  limit?: number;
}

/* ---------- карта контрактов: имя инструмента -> аргументы/результат ---------- */

export interface ToolContract {
  card_find: { args: CardFindArgs; result: CardSummary[] };
  card_show: { args: { id: string }; result: CardDetail };
  card_create: { args: CardCreateArgs; result: Card };
  card_change: { args: CardChangeArgs; result: Card };
  card_comment: { args: CardCommentArgs; result: { commentId: string; eventId: number | null } };
  card_ack: { args: CardAckArgs; result: { ackPending: string[] } };
  card_move: { args: CardMoveArgs; result: { from: ColumnId; to: ColumnId; eventId: number } };
  card_status: { args: CardStatusArgs; result: { status: CardStatus; eventId: number } };
  epic_children: { args: { parent: string }; result: CardSummary[] };
  epic_stack: { args: { parent: string }; result: EpicChild[] };
  epic_reorder: { args: EpicReorderArgs; result: EpicChild[] };
  flow_event: { args: FlowEventArgs; result: FlowEventResult };
  release_create: { args: ReleaseCreateArgs; result: Release };
  release_scope: { args: ReleaseScopeArgs; result: Release };
  release_show: { args: ReleaseShowArgs; result: Release };
  release_checks: { args: ReleaseChecksArgs; result: CheckRun[] };
  release_push: { args: ReleasePushArgs; result: ReleasePushResult };
  release_block: { args: ReleaseBlockArgs; result: Release };
  release_cancel: { args: ReleaseCancelArgs; result: Release };
  pool_show: { args: Record<string, never>; result: PoolModel[] };
  setting_show: { args: SettingShowArgs; result: { settings: PanelSettings; key: string | null; value: JsonValue | null } };
  setting_change: { args: SettingChangeArgs; result: SettingChangeResult };
  metric_show: { args: MetricShowArgs; result: MetricsSummary };
  log_tail: { args: LogTailArgs; result: EventEnvelope[] };
  tick_report: { args: Record<string, never>; result: TickReport };
}

export type ToolName = keyof ToolContract;
export type ToolArgs<K extends ToolName> = ToolContract[K]['args'];
export type ToolResult<K extends ToolName> = ToolContract[K]['result'];

export const TOOL_NAMES = [
  'card_find',
  'card_show',
  'card_create',
  'card_change',
  'card_comment',
  'card_ack',
  'card_move',
  'card_status',
  'epic_children',
  'epic_stack',
  'epic_reorder',
  'flow_event',
  'release_create',
  'release_scope',
  'release_show',
  'release_checks',
  'release_push',
  'release_block',
  'release_cancel',
  'pool_show',
  'setting_show',
  'setting_change',
  'metric_show',
  'log_tail',
  'tick_report',
] as const satisfies readonly ToolName[];

/* ---------- конверт ответа инструмента (Приложение F) ---------- */

export interface SuccessEnvelope {
  ok: true;
  message?: string;
  event?: number;
  [key: string]: JsonValue | undefined;
}

export interface ErrorEnvelope {
  ok: false;
  code: string;
  message: string;
  hint?: string;
  [key: string]: JsonValue | undefined;
}

export type ToolEnvelope = SuccessEnvelope | ErrorEnvelope;