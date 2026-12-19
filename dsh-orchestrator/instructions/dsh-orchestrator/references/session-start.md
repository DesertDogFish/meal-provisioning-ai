# Старт новой сессии оркестратора (передача без памяти чата)

Цель: за первые минуты понять «где мы», не спрашивая пользователя и не полагаясь на прошлую
переписку. Источники правды читаются в этом порядке, каждый следующий уточняет предыдущий.

## Порядок источников

1. **Доска** — store `.dsh/orchestrator.db` через `orchestrator_status` (сводка по колонкам;
   срез карточек — `card_find`, одна — `card_show`). JSON `.dsh-kanban.json` — архив, а не рантайм:
   в него не писать, обмен — `board_export`/`board_import`. Панель `@local/dsh-orchestrator`
   показывает тот же store (`/api/orchestrator/*`), CLI `node scripts/kanban.mjs list` — только
   когда инструментов доски нет.
2. **Файл задачи** активной карточки `tasks/<имя>.md`: цель, подзадачи, заметки, чекбоксы.
   Статус в шапке — производный от колонки (k4156), руками помеченную строку не править.
3. **Git**: `git status --short` (чужие незакоммиченные файлы не трогать), `git log --oneline -10`.
4. **Guard, дрейф и настройки**: `node scripts/guard-api.mjs --measure --strict`,
   `node scripts/drift.mjs`, `node scripts/process-settings.mjs --json` — что рассогласовано,
   какой пул/лимиты/ветка/ворота. Красное чини по `nextActions`.
5. **Журналы**: хвост `tasks/retro-log.md`, последние строки `tasks/metrics-log.md`,
   открытые гипотезы `tasks/improvement-cycle.md` (`node scripts/hypotheses.mjs`),
   практики `node scripts/practices.mjs list`, теории `node scripts/theories.mjs gate`;
   числа из store — `metric_show`, хвост событий — `log_tail`.
6. **Флоу активной карточки**: `node scripts/flow.mjs status --card <id>` (`tmp/flow/<id>.json`).
7. **Настройки процесса**: `scripts/process-config.json` (pool + workers + gates; в git) —
   `node scripts/process-settings.mjs --key pool.size`. **Рантайм `tmp/`**:
   `node scripts/stand-lock.mjs status` (замок стенда), `tmp/dispatch-*.json` (кому что отправлено),
   `node scripts/ci-status.mjs` → store `ci_status` (sha + упавшие job'ы; `--out` — файл), локальная очередь
   `tasks/local-queue.jsonl`, CI-резерв `tasks/ci-reserve.jsonl`.
8. **Worktree и lease**: `git worktree list`, `node scripts/worktree-lease.mjs ...` (живой lease
   после Done — нарушение); `node scripts/card-context.mjs --card <id>` для истории карточки.

## Чеклист (копировать в работу)

- [ ] `orchestrator_status`: есть ли In Progress? Если да — беру её первой; в работе не больше пула
      (сейчас 1×`sub/subq-savant-1.4` + 2×`opencode-go/deepseek-v4.1-flash` = 3 кодера + 3 ревьюера;
      значения — из `process-settings.mjs`, а не из памяти).
- [ ] PTC: помню, что напрямую вызывается только `run_code`, остальные инструменты — через
      `await tools.<имя>(args)` внутри программы; стартовые независимые проверки можно собрать в один
      `run_code` (`Promise.all`) и вернуть только сводку (`references/ptc.md`).
- [ ] Если In Progress нет, а Review переполнен (`reviewWipLimit`) — сначала ревью; локальная очередь
      снимает лимит явным `local-queue.mjs open`.
- [ ] Файл задачи открыт и обновлён до первой правки; `Status:` не править руками.
- [ ] `guard-api --measure --strict` зелёный; красное чинится по `nextActions`/`починить:`.
- [ ] `drift.mjs` не показывает расхождений (или они записаны в задачу).
- [ ] Пул/ветка/ворота прочитаны из `process-settings.mjs` (`pool_show` — фактический пул store);
      worktree под мою карточку свежий (`worktree.mjs add`/`sync`), lease взят, стенд поднят или
      замок свободен.
- [ ] Замер открыт ДО spawn-guard самим `spawn_request`/`spawn_assigned` (модель из `pool.models`,
      оценка из карточки; ручной `agent-timer start` не нужен), бриф с «Изоляция: worktree …»;
      после dispatch — живой субагент и `spawn-ack`.
- [ ] Ревью — по коммиту в read-only снимке (`review-checkout.mjs create`, approve с `--review-dir`);
      ревьюер не кодит и не совпадает с автором.
- [ ] Пуш/CI: `ci-status.mjs` свежий; при красном CI — не пушим, `ci-red` первым слотом.
- [ ] Гипотеза цикла выбрана (`node scripts/hypotheses.mjs`), она одна.
- [ ] Понятно, чем закончилась прошлая итерация (ретро/метрика/карточка), и что осталось.
- [ ] Оценка времени (C1–C5) и доклад по тику — по `skills/orchestrator.md` §«Тик каждые 3 минуты».

## Если доски нет

Работать строго по `tasks/*.md`: статус в шапке файла, всё для доски — в «Заметки» с `[BOARD]`.
Не выдумывать карточки и не писать в файл доски руками: JSON доски меняется только
`board_import` с `confirm`, store не редактируется в обход инструментов.

## Handoff в конце сессии

Перед завершением оставить состояние вне чата:
- комментарий в карточку с результатом и числами (`card_comment`);
- обновлённый файл задачи (чекбоксы, заметки, «Результаты»);
- закрытая итерация (`iteration-close`), если работа была;
- при незавершённом флоу — `flow.mjs status` и запись «следующий шаг» в карточку;
- пуш/CI-статус, worktree/lease и локальная очередь — в карточке; живой worktree не бросать без lease.
