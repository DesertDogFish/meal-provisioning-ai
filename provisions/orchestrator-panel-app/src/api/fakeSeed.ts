/* Демо-состояние фейкового транспорта: карточки, релизы, настройки, пул, журнал.
   Отдельно от транспорта - сид читается в тестах и в демо-панели. */

import type {
  Card, ColumnId, Comment, EventEnvelope, MetricsSummary, PanelSettings, PoolModel, Release,
  TickReport,
} from './types';

export interface FakePanelSeed {
  cards: Card[];
  releases: Release[];
  settings: PanelSettings;
  pool: PoolModel[];
  events: EventEnvelope[];
  metrics: MetricsSummary;
  tick: TickReport;
  comments: Record<string, Comment[]>;
  nextCardNo: number;
  nextEventId: number;
  nextCommentNo: number;
  nextReleaseNo: number;
}

const NOW_FIXTURE = '2026-12-17T20:00:00.000Z';

export function makeCard(id: string, column: ColumnId, overrides: Partial<Card> = {}): Card {
  return {
    id,
    title: 'Карточка ' + id,
    column,
    type: 'feat',
    priority: 'P2',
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
    parentId: null,
    prevId: null,
    orderNo: null,
    tags: [],
    note: '',
    attachments: [],
    agent: null,
    model: null,
    createdAt: NOW_FIXTURE,
    updatedAt: NOW_FIXTURE,
    doneAt: null,
    ...overrides,
  };
}

export function defaultSettings(): PanelSettings {
  return {
    board: { mode: 'kanban', intakeOpen: true, stop: false, doneLimit: 20, archiveAfterDays: 7, theme: 'light', density: 'comfortable' },
    release: {
      sourceBranch: 'dev',
      branchPattern: 'release/{name}',
      targetBranch: 'main',
      checks: [
        { name: 'tests', command: 'npm run test', required: true, when: 'before-push' },
        { name: 'guard', command: 'node scripts/guard.mjs --strict', required: true, when: 'before-push' },
      ],
      ciTimeoutMin: 10,
      pushBy: 'orchestrator',
      autoPush: false,
      autoMergePr: false,
      blockRemindMin: 30,
    },
    automation: {
      autoRetry: true,
      failoverModels: false,
      sandboxWrite: 'confirm',
      agentCannotChangeSettings: true,
      leadCanChangeSettings: true,
      tickIntervalSec: 60,
      suspendedRemindMin: 30,
      errorBudgetWindowCards: 20,
      errorBudgetMaxRedPct: 30,
    },
    pool: { branch: 'dev', slotSemantics: 'exclusive', maxSessionMinutes: 60, maxContextTokens: 200000, warnAt: 150000, reviewWipLimit: 4 },
    flow: { manualMode: false },
  };
}

export function createSeed(): FakePanelSeed {
  const cards: Card[] = [
    makeCard('k4702', 'triage', { type: 'bug', priority: 'P2', complexity: 2, estimateMin: 8, title: 'Поиск: падает на пустом запросе', agent: 'coder-3o' }),
    makeCard('k4705', 'todo', { type: 'docs', priority: 'P3', complexity: 1, estimateMin: 5, title: 'README: описать флоу карточки', agent: 'lead' }),
    makeCard('k4618', 'in_progress', { type: 'feat', priority: 'P1', complexity: 5, estimateMin: 40, title: 'EPIC: оркестратор как плагин', agent: 'lead', status: 'running' }),
    makeCard('k4687', 'in_progress', { type: 'feat', priority: 'P1', complexity: 3, estimateMin: 21, title: 'Флоу + store: событие двигает карточку', agent: 'coder-1m', status: 'running', parentId: 'k4618', orderNo: 1, releaseId: 'rel-1' }),
    makeCard('k4691', 'review', { type: 'tech', priority: 'P2', complexity: 1, estimateMin: 12, title: 'Pool: убрать MAX_POOL', agent: 'coder-2l', parentId: 'k4618', orderNo: 2, releaseId: 'rel-1' }),
    makeCard('k4700', 'pre_release', { type: 'feat', priority: 'P1', complexity: 4, estimateMin: 30, title: 'Релиз 1.4: выкладка панели', agent: 'lead', status: 'done', releaseId: 'rel-1' }),
    makeCard('k4690', 'done', { type: 'ci', priority: 'P2', complexity: 2, estimateMin: 10, title: 'CI: зелёный прогон после мержа', agent: 'lead', status: 'done', doneAt: NOW_FIXTURE }),
  ];
  const releases: Release[] = [
    {
      id: 'rel-1', name: 'rel-17.12', sourceBranch: 'dev', releaseBranch: 'release/rel-17.12',
      targetBranch: 'main', status: 'running', cards: ['k4687', 'k4691', 'k4700'], checks: [],
      prUrl: null, blocked: false, blockReason: null, scopeLockedAt: NOW_FIXTURE,
      createdAt: NOW_FIXTURE, pushedAt: null,
    },
  ];
  const events: EventEnvelope[] = [
    { id: 1, ts: NOW_FIXTURE, kind: 'card_created', cardId: 'k4702', agent: null, model: null, actor: 'user', expId: null, arm: null, payload: {}, rulesVersion: 'seed' },
    { id: 2, ts: NOW_FIXTURE, kind: 'column_enter', cardId: 'k4687', agent: 'coder-1m', model: 'sub/subq-savant-1.4', actor: 'system', expId: null, arm: null, payload: { column: 'in_progress' }, rulesVersion: 'seed' },
  ];
  return {
    cards,
    releases,
    settings: defaultSettings(),
    pool: [
      { model: 'sub/subq-savant-1.4', count: 2, maxWorkers: 2, supportsImages: false, status: 'active', busy: 1, free: 1 },
      { model: 'sub/subq-flash-4.1', count: 1, maxWorkers: 1, supportsImages: true, status: 'active', busy: 1, free: 0 },
    ],
    events,
    metrics: {
      from: '2026-11-17T00:00:00.000Z',
      to: NOW_FIXTURE,
      cards: { total: 7, done: 1, inProgress: 2 },
      measurements: { count: 3, avgCodeMin: 22, avgReviewMin: 9, avgTotalMin: 35 },
      estimate: { measured: 3, accuracyPct: 84 },
      pool: { busy: 2, total: 3 },
      series: [
        { date: '2026-12-15', value: 31 },
        { date: '2026-12-16', value: 35 },
        { date: '2026-12-17', value: 28 },
      ],
    },
    tick: {
      at: NOW_FIXTURE,
      durationMs: 410,
      cards: { total: 7, inProgress: 2 },
      pool: { busy: 2, total: 3 },
      spawnDecisions: 1,
      guardOk: true,
      errors: [],
      checks: [
        { id: 'reconcile', ok: true },
        { id: 'live-status', ok: true },
        { id: 'ci', ok: true, note: 'ветка dev зелёная' },
      ],
    },
    comments: {
      k4687: [
        { id: 'c1', cardId: 'k4687', author: 'lead', source: 'agent', text: 'Нужен отчёт с числами', requiresAck: true, acks: [], ackPending: ['coder-1m'], createdAt: NOW_FIXTURE },
      ],
    },
    nextCardNo: 4900,
    nextEventId: 100,
    nextCommentNo: 10,
    nextReleaseNo: 2,
  };
}
