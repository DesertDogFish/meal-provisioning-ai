/* D3 · данные мок-панели оркестратора.
   Бэкенда нет: состояние живёт в памяти браузера (см. panelStore.tsx).
   Источник демо-данных - макет D1 (provisions/orchestrator-panel/mock.js). */

export type ColumnId =
  | 'triage'
  | 'todo'
  | 'in_progress'
  | 'review'
  | 'testing'
  | 'pre_release'
  | 'done'
  | 'archive';

export type CardType = 'feat' | 'bug' | 'process' | 'ci' | 'docs' | 'tech';
export type Priority = 'P0' | 'P1' | 'P2' | 'P3';
export type CardSize = 'C1' | 'C2' | 'C3' | 'C4' | 'C5';
export type CardStatus = 'running' | 'suspended' | 'blocked' | 'waiting' | 'done' | 'failed';

export interface PanelColumn {
  id: ColumnId;
  /** ключ для чекбоксов свёртки: #col-<key> */
  key: string;
  title: string;
  wip: number | null;
}

export interface PanelCard {
  id: string;
  columnId: ColumnId;
  type: CardType;
  priority: Priority;
  size: CardSize;
  status: CardStatus;
  agent: string;
  estimate: number;
  title: string;
  /** цвет обводки эпика (ключ токена) */
  epic?: string;
  epicRole?: 'parent' | 'child';
  unread?: number;
  release?: string;
  reason?: string;
  tags?: string[];
  /** markdown-описание из формы создания (мок) */
  description?: string;
}

export const CARD_TYPES: CardType[] = ['feat', 'bug', 'process', 'ci', 'docs', 'tech'];
export const PRIORITIES: Priority[] = ['P0', 'P1', 'P2', 'P3'];
export const SIZES: CardSize[] = ['C1', 'C2', 'C3', 'C4', 'C5'];

export interface Release {
  id: string;
  label: string;
  locked: boolean;
  scope: number;
}

export interface EpicChild {
  cardId: string;
  order: number;
}

export interface PanelNotification {
  id: string;
  kind: 'danger' | 'warning' | 'success' | 'accent';
  text: string;
  time: string;
  read: boolean;
  /** карточка, к которой ведёт уведомление */
  cardId?: string;
}

export interface PoolModel {
  name: string;
  label: string;
  count: number;
  busy: number;
}

export const COLUMNS: PanelColumn[] = [
  { id: 'triage', key: 'triage', title: 'Triage', wip: null },
  { id: 'todo', key: 'todo', title: 'Todo', wip: 6 },
  { id: 'in_progress', key: 'inprogress', title: 'In Progress', wip: 3 },
  { id: 'review', key: 'review', title: 'Review', wip: 4 },
  { id: 'testing', key: 'testing', title: 'Testing', wip: 4 },
  { id: 'pre_release', key: 'prerelease', title: 'Pre-release', wip: 2 },
  { id: 'done', key: 'done', title: 'Done', wip: 20 },
  { id: 'archive', key: 'archive', title: 'Archive', wip: null },
];

/** Колонки, входящие в скоуп активного релиза. */
export const STAGE_COLUMNS: ColumnId[] = ['todo', 'in_progress', 'review', 'testing', 'pre_release'];

export const SIZE_ESTIMATE: Record<CardSize, number> = { C1: 8, C2: 12, C3: 21, C4: 30, C5: 40 };

export const STATUS_LABEL: Record<CardStatus, string> = {
  running: 'running',
  suspended: 'suspended',
  blocked: 'blocked',
  waiting: 'waiting',
  done: 'done',
  failed: 'failed',
};

export const INITIAL_CARDS: PanelCard[] = [
  /* Triage */
  { id: 'k4702', columnId: 'triage', type: 'bug', priority: 'P2', size: 'C2', status: 'waiting', agent: 'coder-3o', estimate: 8, title: 'Поиск: падает на пустом запросе' },
  { id: 'k4705', columnId: 'triage', type: 'docs', priority: 'P3', size: 'C1', status: 'waiting', agent: 'lead', estimate: 5, title: 'README: описать флоу карточки' },
  { id: 'k4708', columnId: 'triage', type: 'bug', priority: 'P1', size: 'C2', status: 'waiting', agent: 'coder-1m', estimate: 10, title: 'Drawer не открывается на 1024 px' },
  { id: 'k4710', columnId: 'triage', type: 'feat', priority: 'P2', size: 'C2', status: 'waiting', agent: 'coder-3o', estimate: 8, title: 'Тултип: не показывать на тач' },
  { id: 'k4712', columnId: 'triage', type: 'docs', priority: 'P3', size: 'C1', status: 'waiting', agent: 'lead', estimate: 6, title: 'Журнал: примеры событий' },

  /* Todo */
  { id: 'k4618', columnId: 'todo', type: 'feat', priority: 'P1', size: 'C5', status: 'suspended', agent: 'lead', estimate: 40, title: 'EPIC: оркестратор как плагин', epic: 'mint', epicRole: 'parent', release: 'rel-17.12', tags: ['ui', 'store', 'flow'] },
  { id: 'k4688', columnId: 'todo', type: 'feat', priority: 'P2', size: 'C2', status: 'waiting', agent: 'coder-1m', estimate: 14, title: 'Колонка Done: свёрнутый режим', release: 'rel-17.12' },
  { id: 'k4709', columnId: 'todo', type: 'feat', priority: 'P2', size: 'C2', status: 'waiting', agent: 'coder-1m', estimate: 18, title: 'Эпик: расписать срезы', release: 'rel-17.12' },

  /* In Progress */
  { id: 'k4687', columnId: 'in_progress', type: 'feat', priority: 'P1', size: 'C3', status: 'running', agent: 'coder-1m', estimate: 21, title: 'Флоу + store: событие двигает карточку', epic: 'mint', epicRole: 'child', unread: 2, release: 'rel-17.12', tags: ['ui', 'store', 'flow'] },
  { id: 'k4657', columnId: 'in_progress', type: 'process', priority: 'P0', size: 'C2', status: 'blocked', agent: 'coder-2j', estimate: 35, title: 'Ретраи и сбои провайдера', release: 'rel-17.11', reason: 'blocked — 3 сбоя провайдера подряд' },
  { id: 'k4691', columnId: 'in_progress', type: 'tech', priority: 'P2', size: 'C1', status: 'waiting', agent: 'coder-2l', estimate: 12, title: 'Pool: убрать MAX_POOL', epic: 'mint', epicRole: 'child', release: 'rel-17.12' },

  /* Review */
  { id: 'k4694', columnId: 'review', type: 'process', priority: 'P2', size: 'C2', status: 'done', agent: 'coder-3o', estimate: 18, title: 'Тестовые фикстуры: 30 падений', release: 'rel-17.12' },
  { id: 'k4696', columnId: 'review', type: 'docs', priority: 'P2', size: 'C1', status: 'done', agent: 'coder-1m', estimate: 9, title: 'ADR: владелец стека эпика', release: 'rel-17.12' },
  { id: 'k4692', columnId: 'review', type: 'docs', priority: 'P2', size: 'C1', status: 'done', agent: 'coder-2l', estimate: 11, title: 'ADR: пул и модели', release: 'rel-17.12' },

  /* Testing */
  { id: 'k4697', columnId: 'testing', type: 'ci', priority: 'P1', size: 'C3', status: 'running', agent: 'coder-2l', estimate: 26, title: 'E2E: сценарий эпика', release: 'rel-17.12' },
  { id: 'k4698', columnId: 'testing', type: 'process', priority: 'P2', size: 'C2', status: 'done', agent: 'coder-3o', estimate: 12, title: 'Проверка ретраев на стенде', release: 'rel-17.12' },
  { id: 'k4701', columnId: 'testing', type: 'ci', priority: 'P2', size: 'C2', status: 'running', agent: 'coder-2j', estimate: 19, title: 'E2E: пустой Triage', epic: 'mint', epicRole: 'child', release: 'rel-17.12' },

  /* Pre-release */
  { id: 'k4700', columnId: 'pre_release', type: 'feat', priority: 'P1', size: 'C4', status: 'done', agent: 'lead', estimate: 30, title: 'Релиз 1.4: выкладка панели', release: 'rel-17.12' },

  /* Done */
  { id: 'k4690', columnId: 'done', type: 'ci', priority: 'P2', size: 'C2', status: 'done', agent: 'lead', estimate: 10, title: 'CI: зелёный прогон после мержа' },
  { id: 'k4664', columnId: 'done', type: 'bug', priority: 'P2', size: 'C2', status: 'done', agent: 'coder-2j', estimate: 13, title: 'Метрики: округление k' },
  { id: 'k4576', columnId: 'done', type: 'process', priority: 'P3', size: 'C1', status: 'done', agent: 'coder-3o', estimate: 8, title: 'Скрипт: отчёт по итерациям' },
  { id: 'k4644', columnId: 'done', type: 'docs', priority: 'P3', size: 'C1', status: 'done', agent: 'coder-1m', estimate: 6, title: 'README: быстрый старт' },
  { id: 'k4638', columnId: 'done', type: 'feat', priority: 'P2', size: 'C2', status: 'done', agent: 'coder-2l', estimate: 16, title: 'Колонка Done: сворачивание' },
  { id: 'k4627', columnId: 'done', type: 'process', priority: 'P3', size: 'C1', status: 'done', agent: 'coder-3o', estimate: 5, title: 'Скрипт: чек-лист релиза' },
  { id: 'k4602', columnId: 'done', type: 'ci', priority: 'P2', size: 'C2', status: 'done', agent: 'coder-2l', estimate: 12, title: 'CI: кэш для playwright' },
  { id: 'k4596', columnId: 'done', type: 'bug', priority: 'P2', size: 'C2', status: 'done', agent: 'coder-2j', estimate: 14, title: 'Поиск: пустой запрос' },
  { id: 'k4589', columnId: 'done', type: 'feat', priority: 'P3', size: 'C1', status: 'done', agent: 'coder-1m', estimate: 9, title: 'Метрики: пустое состояние' },
  { id: 'k4581', columnId: 'done', type: 'docs', priority: 'P2', size: 'C1', status: 'done', agent: 'lead', estimate: 7, title: 'ADR: пул и лимиты' },

  /* Archive */
  { id: 'k4603', columnId: 'archive', type: 'bug', priority: 'P2', size: 'C2', status: 'done', agent: 'coder-2j', estimate: 9, title: 'Поиск: регистр в запросе' },
  { id: 'k4598', columnId: 'archive', type: 'feat', priority: 'P3', size: 'C1', status: 'done', agent: 'coder-1m', estimate: 11, title: 'Стрип Triage: подсветка' },
  { id: 'k4591', columnId: 'archive', type: 'docs', priority: 'P2', size: 'C1', status: 'done', agent: 'lead', estimate: 8, title: 'ADR: хранение метрик' },
  { id: 'k4587', columnId: 'archive', type: 'ci', priority: 'P2', size: 'C2', status: 'done', agent: 'coder-2l', estimate: 14, title: 'CI: кэш зависимостей' },
  { id: 'k4580', columnId: 'archive', type: 'process', priority: 'P1', size: 'C2', status: 'done', agent: 'coder-3o', estimate: 12, title: 'Пул: лимит на модель' },
  { id: 'k4574', columnId: 'archive', type: 'bug', priority: 'P3', size: 'C1', status: 'done', agent: 'coder-2j', estimate: 7, title: 'Drawer: фокус на заголовке' },
  { id: 'k4562', columnId: 'archive', type: 'feat', priority: 'P2', size: 'C2', status: 'done', agent: 'coder-1m', estimate: 15, title: 'Карточка: бейдж непрочитанных' },
  { id: 'k4555', columnId: 'archive', type: 'process', priority: 'P2', size: 'C2', status: 'done', agent: 'coder-2l', estimate: 10, title: 'Журнал: фильтр по агенту' },
  { id: 'k4549', columnId: 'archive', type: 'docs', priority: 'P3', size: 'C1', status: 'done', agent: 'lead', estimate: 6, title: 'Runbook: откат релиза' },
  { id: 'k4541', columnId: 'archive', type: 'ci', priority: 'P1', size: 'C3', status: 'done', agent: 'coder-3o', estimate: 20, title: 'CI: matrix по Node' },
];

export const INITIAL_RELEASES: Release[] = [
  { id: '', label: 'Канбан', locked: false, scope: 0 },
  { id: 'rel-17.12', label: 'rel-17.12', locked: true, scope: 6 },
  { id: 'rel-17.11', label: 'rel-17.11', locked: true, scope: 9 },
];

/** Дети эпика: order - позиция в ордере. Доступность выводится из колонки предыдущего ребёнка. */
export const INITIAL_EPIC_CHILDREN: Record<string, EpicChild[]> = {
  k4618: [
    { cardId: 'k4687', order: 1 },
    { cardId: 'k4691', order: 2 },
    { cardId: 'k4701', order: 3 },
  ],
};

export const INITIAL_NOTIFICATIONS: PanelNotification[] = [
  { id: 'n1', kind: 'danger', text: 'CI на ПР красный — k4687', time: '2 мин назад', read: false, cardId: 'k4687' },
  { id: 'n2', kind: 'warning', text: 'Нужно решение: k4618', time: '9 мин назад', read: false, cardId: 'k4618' },
  { id: 'n3', kind: 'success', text: 'k4694 завершена', time: '43 мин назад', read: false, cardId: 'k4694' },
  { id: 'n4', kind: 'accent', text: 'k4687 перешла в Review', time: '1 ч назад', read: true, cardId: 'k4687' },
  { id: 'n5', kind: 'accent', text: 'Пул: Flash 4.1 освободился', time: '2 ч назад', read: true },
];

export const POOL = {
  total: 3,
  busy: 2,
  models: [
    { name: 'Flash', label: 'Flash 4.1', count: 2, busy: 2 },
    { name: 'Savant', label: 'Savant 1.4', count: 1, busy: 0 },
  ] as PoolModel[],
};

export const AGENTS = ['lead', 'coder-1m', 'coder-3o', 'coder-2l', 'coder-2j', 'coder-2u', 'coder-2p', 'coder-2q'];

export function nextCardId(cards: PanelCard[]): string {
  const max = cards.reduce((acc, c) => {
    const n = Number(String(c.id).replace(/^k/, ''));
    return Number.isFinite(n) ? Math.max(acc, n) : acc;
  }, 0);
  return 'k' + (max + 1);
}
