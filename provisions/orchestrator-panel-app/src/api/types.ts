/* Контракты данных панели оркестратора.
   Канон: tasks/orchestrator-plugin-epic.md (Приложение K - инструменты, O.2 - события)
   и UI-DATA-MODEL.md §2 (сущности, enum, связи). Здесь только форма - без логики. */

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

/* ---------- перечисления (UI-DATA-MODEL §1) ---------- */

export const COLUMN_IDS = [
  'triage',
  'todo',
  'in_progress',
  'review',
  'testing',
  'pre_release',
  'done',
  'archive',
] as const;

export type ColumnId = (typeof COLUMN_IDS)[number];

export const CARD_STATUSES = ['running', 'suspended', 'blocked', 'waiting', 'done', 'failed'] as const;
export type CardStatus = (typeof CARD_STATUSES)[number];

export type StatusReason = 'manual' | 'release_block' | 'prev' | 'stop' | null;
export type Priority = 'P0' | 'P1' | 'P2' | 'P3';
export type BoardMode = 'kanban' | 'release';
export type Theme = 'light' | 'dark' | 'system';
export type Actor = 'user' | 'lead' | 'agent' | 'system';
export type FlowEvent = 'start' | 'accept' | 'return' | 'block' | 'push' | 'done';
export type ReleaseStatus = 'preparing' | 'running' | 'blocked' | 'pushing' | 'done' | 'cancelled';
export type PoolModelStatus = 'active' | 'unregistered' | 'broken';

/* ---------- сущности (UI-DATA-MODEL §2) ---------- */

export interface Attachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  url: string;
  addedAt: string;
  addedBy: string;
}

export interface Comment {
  id: string;
  cardId: string;
  author: string;
  source: 'human' | 'agent';
  text: string;
  requiresAck: boolean;
  acks: string[];
  ackPending: string[];
  createdAt: string;
}

export interface EventEnvelope {
  id: number;
  ts: string;
  /** kind из реестра O.2; клиент не закрывает список - реестр растёт на сервере. */
  kind: string;
  cardId: string | null;
  agent: string | null;
  model: string | null;
  actor: Actor;
  expId: string | null;
  arm: 0 | 1 | null;
  payload: JsonObject;
  rulesVersion: string;
}

export interface Card {
  id: string;
  title: string;
  column: ColumnId;
  type: string;
  priority: Priority;
  status: CardStatus;
  statusReason: StatusReason;
  blockedReason: string | null;
  complexity: number | null;
  estimateMin: number | null;
  dueAt: string | null;
  needsImages: boolean;
  prUrl: string | null;
  commitRef: string | null;
  releaseId: string | null;
  parentId: string | null;
  prevId: string | null;
  orderNo: number | null;
  tags: string[];
  note: string;
  attachments: Attachment[];
  agent: string | null;
  model: string | null;
  createdAt: string;
  updatedAt: string;
  doneAt: string | null;
}

/** Краткая карточка для списков (card_find): без note/attachments/событий. */
export type CardSummary = Pick<
  Card,
  | 'id'
  | 'title'
  | 'column'
  | 'type'
  | 'priority'
  | 'status'
  | 'statusReason'
  | 'complexity'
  | 'estimateMin'
  | 'agent'
  | 'model'
  | 'releaseId'
  | 'parentId'
  | 'updatedAt'
> & { childrenCount?: number; ackPending?: number };

/** Карточка с раскрытыми связями (card_show). */
export interface CardDetail extends Card {
  comments: Comment[];
  children: CardSummary[];
  events: EventEnvelope[];
}

/** Ребёнок эпика в ордере (epic_stack / epic_reorder). */
export interface EpicChild {
  cardId: string;
  order: number;
  locked: boolean;
  lockReason?: string;
}

/* ---------- релизы ---------- */

export interface CheckRun {
  name: string;
  ok: boolean;
  numbers: Record<string, number>;
  at: string;
}

export interface Release {
  id: string;
  name: string;
  sourceBranch: string;
  releaseBranch: string;
  targetBranch: string;
  status: ReleaseStatus;
  cards: string[];
  checks: CheckRun[];
  prUrl: string | null;
  blocked: boolean;
  blockReason: string | null;
  scopeLockedAt: string | null;
  createdAt: string;
  pushedAt: string | null;
}

export interface ReleasePushResult {
  pushed: boolean;
  prUrl: string | null;
}

/* ---------- пул ---------- */

export interface PoolModel {
  model: string;
  count: number;
  maxWorkers: number;
  supportsImages: boolean;
  status: PoolModelStatus;
  busy: number;
  free: number;
}

/* ---------- настройки (UI-DATA-MODEL §2.7, подмножество панели) ---------- */

export interface BoardSettings {
  mode: BoardMode;
  intakeOpen: boolean;
  stop: boolean;
  doneLimit: number;
  archiveAfterDays: number;
  theme: Theme;
  density: 'comfortable' | 'compact';
}

export interface ReleaseCheckConfig {
  name: string;
  command: string;
  required: boolean;
  when: 'before-push' | 'before-pr' | 'before-merge';
}

export interface ReleaseSettings {
  sourceBranch: string;
  branchPattern: string;
  targetBranch: string;
  checks: ReleaseCheckConfig[];
  ciTimeoutMin: number;
  pushBy: 'owner' | 'orchestrator' | 'auto';
  autoPush: boolean;
  autoMergePr: boolean;
  blockRemindMin: number;
}

export interface AutomationSettings {
  autoRetry: boolean;
  failoverModels: boolean;
  sandboxWrite: 'full' | 'confirm' | 'readonly';
  agentCannotChangeSettings: boolean;
  leadCanChangeSettings: boolean;
  tickIntervalSec: number;
  suspendedRemindMin: number;
  errorBudgetWindowCards: number;
  errorBudgetMaxRedPct: number;
}

export interface PoolSettings {
  branch: string;
  slotSemantics: 'exclusive' | 'pair';
  maxSessionMinutes: number;
  maxContextTokens: number;
  warnAt: number;
  reviewWipLimit: number;
}

export interface FlowSettings {
  manualMode: boolean;
}

export interface PanelSettings {
  board: BoardSettings;
  release: ReleaseSettings;
  automation: AutomationSettings;
  pool: PoolSettings;
  flow: FlowSettings;
}

/* ---------- метрики и тик ---------- */

export interface MetricPoint {
  date: string;
  value: number;
}

export interface MetricsSummary {
  from: string;
  to: string;
  cards: { total: number; done: number; inProgress: number };
  measurements: { count: number; avgCodeMin: number | null; avgReviewMin: number | null; avgTotalMin: number | null };
  estimate: { measured: number; accuracyPct: number | null };
  pool: { busy: number; total: number };
  series: MetricPoint[];
}

export interface TickCheck {
  id: string;
  ok: boolean;
  note?: string;
}

export interface TickReport {
  at: string;
  durationMs: number;
  cards: { total: number; inProgress: number };
  pool: { busy: number; total: number };
  spawnDecisions: number;
  guardOk: boolean;
  errors: string[];
  checks: TickCheck[];
}
