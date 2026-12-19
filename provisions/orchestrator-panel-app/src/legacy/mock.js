/* D1 · моковые данные панели оркестратора (k4734).
   Не бэкенд: всё живёт в памяти браузера, перезагрузка возвращает исходное. */
window.MOCK_PANEL = {
  project: 'meal-provisioning',
  notifications: 3,

  pool: {
    total: 3,
    busy: 2,
    models: [
      { name: 'Flash', label: 'Flash 4.1', count: 2, busy: 2 },
      { name: 'Savant', label: 'Savant 1.4', count: 1, busy: 0 },
    ],
  },

  releases: [
    { id: '', label: 'Канбан', locked: false, scope: 0 },
    { id: 'rel-17.12', label: 'rel-17.12', locked: true, scope: 6 },
    { id: 'rel-17.11', label: 'rel-17.11', locked: true, scope: 9 },
  ],

  columns: [
    { id: 'triage', title: 'Triage', wip: null },
    { id: 'todo', title: 'Todo', wip: 6 },
    { id: 'in_progress', title: 'In Progress', wip: 3 },
    { id: 'review', title: 'Review', wip: 4 },
    { id: 'testing', title: 'Testing', wip: 4 },
    { id: 'pre_release', title: 'Pre-release', wip: 2 },
    { id: 'done', title: 'Done', wip: 20 },
    { id: 'archive', title: 'Archive', wip: null },
  ],

  cards: [
    /* Triage */
    { id: 'k4702', columnId: 'triage', type: 'bug', priority: 'P2', size: 'C2', status: 'waiting', agent: 'coder-3o', estimate: 8, title: 'Поиск: падает на пустом запросе' },
    { id: 'k4705', columnId: 'triage', type: 'docs', priority: 'P3', size: 'C1', status: 'waiting', agent: 'lead', estimate: 5, title: 'README: описать флоу карточки' },
    { id: 'k4708', columnId: 'triage', type: 'bug', priority: 'P1', size: 'C2', status: 'waiting', agent: 'coder-1m', estimate: 10, title: 'Drawer не открывается на 1024 px' },
    { id: 'k4710', columnId: 'triage', type: 'feat', priority: 'P2', size: 'C2', status: 'waiting', agent: 'coder-3o', estimate: 8, title: 'Тултип: не показывать на тач' },
    { id: 'k4712', columnId: 'triage', type: 'docs', priority: 'P3', size: 'C1', status: 'waiting', agent: 'lead', estimate: 6, title: 'Журнал: примеры событий' },

    /* Todo */
    { id: 'k4618', columnId: 'todo', type: 'feat', priority: 'P1', size: 'C5', status: 'suspended', agent: 'lead', estimate: 40, title: 'EPIC: оркестратор как плагин', epic: 'mint', stack: 3, release: 'rel-17.12' },
    { id: 'k4688', columnId: 'todo', type: 'feat', priority: 'P2', size: 'C2', status: 'waiting', agent: 'coder-1m', estimate: 14, title: 'Колонка Done: свёрнутый режим', release: 'rel-17.12' },
    { id: 'k4709', columnId: 'todo', type: 'feat', priority: 'P2', size: 'C2', status: 'waiting', agent: 'coder-1m', estimate: 18, title: 'Эпик: расписать срезы', release: 'rel-17.12' },

    /* In Progress */
    { id: 'k4687', columnId: 'in_progress', type: 'feat', priority: 'P1', size: 'C3', status: 'running', agent: 'coder-1m', estimate: 21, title: 'Флоу + store: событие двигает карточку', epic: 'mint', unread: 2, release: 'rel-17.12' },
    { id: 'k4657', columnId: 'in_progress', type: 'process', priority: 'P0', size: 'C2', status: 'blocked', agent: 'coder-2j', estimate: 35, title: 'Ретраи и сбои провайдера', release: 'rel-17.11' },
    { id: 'k4691', columnId: 'in_progress', type: 'tech', priority: 'P2', size: 'C1', status: 'waiting', agent: 'coder-2l', estimate: 12, title: 'Pool: убрать MAX_POOL', epic: 'mint', release: 'rel-17.12' },

    /* Review */
    { id: 'k4694', columnId: 'review', type: 'process', priority: 'P2', size: 'C2', status: 'done', agent: 'coder-3o', estimate: 18, title: 'Тестовые фикстуры: 30 падений', release: 'rel-17.12' },
    { id: 'k4696', columnId: 'review', type: 'docs', priority: 'P2', size: 'C1', status: 'done', agent: 'coder-1m', estimate: 9, title: 'ADR: владелец стека эпика', release: 'rel-17.12' },
    { id: 'k4692', columnId: 'review', type: 'docs', priority: 'P2', size: 'C1', status: 'done', agent: 'coder-2l', estimate: 11, title: 'ADR: пул и модели', release: 'rel-17.12' },

    /* Testing */
    { id: 'k4697', columnId: 'testing', type: 'ci', priority: 'P1', size: 'C3', status: 'running', agent: 'coder-2l', estimate: 26, title: 'E2E: сценарий эпика', release: 'rel-17.12' },
    { id: 'k4698', columnId: 'testing', type: 'process', priority: 'P2', size: 'C2', status: 'done', agent: 'coder-3o', estimate: 12, title: 'Проверка ретраев на стенде', release: 'rel-17.12' },
    { id: 'k4701', columnId: 'testing', type: 'ci', priority: 'P2', size: 'C2', status: 'running', agent: 'coder-2j', estimate: 19, title: 'E2E: пустой Triage', release: 'rel-17.12' },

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
  ],

  /* Дети эпика: order - номер в ордере, locked - prev ещё не в Pre-release. */
  epicChildren: {
    k4618: [
      { cardId: 'k4687', order: 1, locked: false },
      { cardId: 'k4691', order: 2, locked: false },
      { cardId: 'k4701', order: 3, locked: true, lockReason: 'Доступно после перехода k4691 в Pre-release' },
    ],
  },
};
